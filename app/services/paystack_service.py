"""Paystack card + M-Pesa checkout for the lifetime membership.

Money flow: the visitor pays on Paystack's hosted page (card, M-Pesa, bank transfer) and
Paystack settles the funds to the bank account on the merchant's Paystack dashboard.

Safety rules (same spirit as the Stripe service):
  * Only references created by this server can ever be fulfilled.
  * A payment is trusted only after Paystack's own verify API says it succeeded, for the
    expected amount and currency. A browser redirect alone never unlocks anything.
  * Fulfilment is idempotent, so the redirect and the webhook can both run safely.
  * In production a missing secret key fails loudly; simulation is for dev and CI only.
"""
import asyncio
import hashlib
import html
import hmac
import json
import logging
import os
import uuid
from typing import Any, Dict, Optional

import httpx
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from app.models import (AuditLog, Membership, PaymentSubmission,
                        StripeTransaction, User, utcnow)
from app.security import payment_simulation_allowed, safe_redirect_url
from app.services.membership import check_user_membership

logger = logging.getLogger("paystack_service")

PAYSTACK_API_BASE = "https://api.paystack.co"
DEFAULT_MEMBERSHIP_PRICE_KES = 250.0
REFERENCE_PREFIX = "ICP-MEM-"
SIM_PREFIX = "ICP-MEM-SIM-"
CURRENCY = "KES"


def get_secret_key() -> str:
    return os.getenv("PAYSTACK_SECRET_KEY", "").strip()


def is_configured() -> bool:
    return bool(get_secret_key())


async def _send_payment_emails(user: User, reference: str, amount: float) -> None:
    """Receipt for the member and a notice for the admin. Never lets an email problem
    break the payment: the membership is already active by the time this runs."""
    try:
        from app.services.email import send_email, wrap_email_layout

        base = get_base_url()
        name = html.escape(user.full_name or "Member")
        ref = html.escape(reference)
        member_html = wrap_email_layout(
            "Payment received",
            f"<p>Hi {name},</p>"
            f"<p>Thank you. We have received your payment of <strong>KES {amount:,.0f}</strong> "
            "and your Insight Circle Palace membership is now <strong>active</strong>.</p>"
            f"<p>Payment reference: <strong>{ref}</strong></p>"
            f'<p><a href="{base}/static/recordings.html">Watch the session recordings</a></p>'
            "<p>If you have any question about this payment, just reply to this email.</p>",
            base,
        )
        await asyncio.to_thread(send_email, user.email, "Your membership is active - payment received", member_html)

        admin_to = os.getenv("ADMIN_EMAIL", "Insightcirclepalace@gmail.com")
        admin_html = wrap_email_layout(
            "New membership payment",
            f"<p><strong>{name}</strong> ({html.escape(user.email)}) paid "
            f"<strong>KES {amount:,.0f}</strong> through Paystack.</p><p>Reference: {ref}</p>",
            base,
        )
        await asyncio.to_thread(send_email, admin_to, f"New membership payment: {user.full_name or user.email}", admin_html)
    except Exception as e:
        logger.error(f"Could not send payment emails for {reference}: {e}")


def get_base_url() -> str:
    return os.getenv("BASE_URL", "https://www.insightcirclepalace.com").rstrip("/")


def membership_price_kes() -> float:
    try:
        return float(os.getenv("PAYSTACK_MEMBERSHIP_PRICE_KES", str(DEFAULT_MEMBERSHIP_PRICE_KES)))
    except ValueError:
        return DEFAULT_MEMBERSHIP_PRICE_KES


def get_public_config() -> Dict[str, Any]:
    return {
        "is_configured": is_configured(),
        "provider": "paystack",
        "currency": CURRENCY,
        "membership_price_kes": membership_price_kes(),
    }


def to_subunit(amount: float) -> int:
    """Paystack takes amounts in the smallest unit (KES 250 -> 25000)."""
    return int(round(float(amount) * 100))


def verify_webhook_signature(payload: bytes, signature: Optional[str]) -> bool:
    """Paystack signs the raw body with HMAC SHA512 using the secret key (hex digest)."""
    key = get_secret_key()
    if not key or not signature:
        return False
    expected = hmac.new(key.encode("utf-8"), payload, hashlib.sha512).hexdigest()
    return hmac.compare_digest(expected, signature.strip())


# --- thin API helpers (tests replace these) ---
async def _api_post(path: str, body: Dict[str, Any]) -> Dict[str, Any]:
    headers = {"Authorization": f"Bearer {get_secret_key()}", "Content-Type": "application/json"}
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(f"{PAYSTACK_API_BASE}{path}", json=body, headers=headers)
            data = resp.json()
    except httpx.RequestError as e:
        logger.error(f"Network error contacting Paystack: {e}")
        raise RuntimeError("Unable to connect to the payment gateway. Please try again.")
    if resp.status_code != 200 or not data.get("status"):
        msg = data.get("message") or "Payment gateway error"
        logger.error(f"Paystack error on {path}: {msg}")
        raise RuntimeError(f"Payment gateway error: {msg}")
    return data


async def _api_get(path: str) -> Optional[Dict[str, Any]]:
    headers = {"Authorization": f"Bearer {get_secret_key()}"}
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(f"{PAYSTACK_API_BASE}{path}", headers=headers)
            if resp.status_code != 200:
                logger.error(f"Paystack GET {path} failed: {resp.status_code} {resp.text[:200]}")
                return None
            return resp.json()
    except Exception as e:
        logger.error(f"Error querying Paystack {path}: {e}")
        return None


async def create_membership_checkout(
    user: User, db: AsyncSession, callback_url: Optional[str] = None
) -> Dict[str, Any]:
    """Start a Paystack checkout for the membership and return the hosted payment page URL."""
    mem_status = await check_user_membership(user, db)
    if mem_status.get("has_access") and mem_status.get("status") == "active":
        return {
            "success": True,
            "already_active": True,
            "status": "already_active",
            "message": "Your membership is already active! You do not need to pay again.",
        }

    base_url = get_base_url()
    default_cb = f"{base_url}/static/recordings.html?payment=paystack"
    final_cb = safe_redirect_url(callback_url, default_cb, base_url)
    price = membership_price_kes()

    if is_configured():
        reference = f"{REFERENCE_PREFIX}{uuid.uuid4().hex[:20].upper()}"
        data = await _api_post(
            "/transaction/initialize",
            {
                "email": user.email,
                "amount": to_subunit(price),
                "currency": CURRENCY,
                "reference": reference,
                "callback_url": final_cb,
                "metadata": {"user_id": user.id, "purpose": "membership"},
            },
        )
        info = data.get("data") or {}
        checkout_url = info.get("authorization_url")
        reference = info.get("reference") or reference
        if not checkout_url:
            raise RuntimeError("Payment gateway did not return a checkout page.")
    else:
        if not payment_simulation_allowed():
            logger.error("Paystack is not configured in production.")
            raise RuntimeError("Online payments are temporarily unavailable. Please try again later.")
        reference = f"{SIM_PREFIX}{uuid.uuid4().hex[:12].upper()}"
        sep = "&" if "?" in final_cb else "?"
        checkout_url = f"{final_cb}{sep}reference={reference}&simulated=true"

    tx = StripeTransaction(
        id=str(uuid.uuid4()),
        user_id=user.id,
        order_number=None,
        session_id=reference,
        amount=price,
        currency=CURRENCY,
        status="initiated",
        purpose="membership",
        customer_email=user.email,
        raw_event=json.dumps({"provider": "paystack"}),
        created_at=utcnow(),
        updated_at=utcnow(),
    )
    db.add(tx)
    await db.commit()

    return {
        "success": True,
        "reference": reference,
        "checkout_url": checkout_url,
        "amount_kes": price,
        "currency": CURRENCY,
    }


async def verify_and_fulfill(reference: str, db: AsyncSession) -> Dict[str, Any]:
    """Confirm a payment with Paystack and activate the membership. Safe to call repeatedly."""
    ref = (reference or "").strip()
    res = await db.execute(select(StripeTransaction).where(StripeTransaction.session_id == ref))
    tx = res.scalars().first()

    if not tx or not ref.startswith(REFERENCE_PREFIX):
        logger.warning(f"Refusing to fulfil unknown Paystack reference {ref[:40]}")
        return {"success": False, "status": "unknown_reference", "message": "This payment was not found."}

    if tx.status == "completed":
        return {"success": True, "status": "completed", "already_fulfilled": True,
                "message": "Payment verified and membership already active."}

    paid = False
    channel = None
    if ref.startswith(SIM_PREFIX):
        # Simulated references are only ever accepted outside production.
        paid = payment_simulation_allowed()
        if not paid:
            logger.error("Blocked simulated Paystack reference in production.")
    elif is_configured():
        body = await _api_get(f"/transaction/verify/{ref}")
        data = (body or {}).get("data") or {}
        if data.get("status") == "success":
            amount_ok = int(data.get("amount") or 0) == to_subunit(tx.amount or 0)
            currency_ok = str(data.get("currency") or "").upper() == CURRENCY
            if amount_ok and currency_ok:
                paid = True
                channel = data.get("channel")
            else:
                logger.error(f"Paystack amount/currency mismatch for {ref}: "
                             f"{data.get('amount')} {data.get('currency')}")

    if not paid:
        return {"success": False, "status": "unpaid",
                "message": "Payment has not been confirmed yet."}

    now = utcnow()
    user = None
    if tx.user_id:
        user = (await db.execute(select(User).where(User.id == tx.user_id))).scalars().first()
    if user:
        note = f"Paystack payment verified. Ref: {ref}"
        mem = (await db.execute(select(Membership).where(Membership.user_id == user.id))).scalars().first()
        if not mem:
            mem = Membership(id=str(uuid.uuid4()), user_id=user.id, status="active",
                             fee_paid=tx.amount, currency=CURRENCY, activated_at=now,
                             notes=note, created_at=now, updated_at=now)
            db.add(mem)
        else:
            mem.status = "active"
            mem.fee_paid = tx.amount
            mem.currency = CURRENCY
            mem.activated_at = now
            mem.notes = note
            mem.updated_at = now

        existing = await db.execute(
            select(PaymentSubmission).where(PaymentSubmission.transaction_reference == ref))
        if not existing.scalars().first():
            db.add(PaymentSubmission(
                id=str(uuid.uuid4()), user_id=user.id, membership_id=mem.id,
                transaction_reference=ref, payment_method="paystack", amount=tx.amount,
                currency=CURRENCY, payer_name=user.full_name, status="approved",
                submitted_at=now, verified_at=now,
                admin_notes=f"Auto-verified via Paystack ({channel or 'unknown channel'})."))
        db.add(AuditLog(
            id=str(uuid.uuid4()), admin_id=user.id, action="paystack_membership_activated",
            target_resource="memberships", target_id=mem.id,
            details=f"User {user.email} membership activated via Paystack ref {ref}",
            created_at=now))

    tx.status = "completed"
    tx.updated_at = now
    await db.commit()
    if user:
        await _send_payment_emails(user, ref, float(tx.amount or 0))
    return {"success": True, "status": "completed", "message": "Payment verified. Membership activated."}
