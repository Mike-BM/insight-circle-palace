import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import get_current_user
from app.database import get_db
from app.models import User
from app.ratelimit import limiter
from app.security import is_production
from app.services import paystack_service as ps

logger = logging.getLogger("paystack_router")

router = APIRouter(prefix="/api/payments/paystack", tags=["paystack"])


class CheckoutPayload(BaseModel):
    callback_url: Optional[str] = None


@router.get("/config")
async def paystack_config():
    """Public: whether online payment is set up, and the membership price in KES."""
    return ps.get_public_config()


@router.post("/checkout/membership")
@limiter.limit("10/minute;40/hour")
async def start_membership_checkout(
    request: Request,
    payload: Optional[CheckoutPayload] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        return await ps.create_membership_checkout(
            current_user, db, payload.callback_url if payload else None
        )
    except RuntimeError as e:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(e))
    except Exception:
        logger.error("Error starting Paystack membership checkout", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to start checkout. Please try again.",
        )


@router.get("/verify/{reference}")
@limiter.limit("30/minute")
async def verify_payment(request: Request, reference: str, db: AsyncSession = Depends(get_db)):
    try:
        return await ps.verify_and_fulfill(reference, db)
    except Exception:
        logger.error("Error verifying Paystack payment", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Error verifying payment.",
        )


@router.post("/webhook")
async def paystack_webhook(
    request: Request,
    x_paystack_signature: Optional[str] = Header(None, alias="x-paystack-signature"),
    db: AsyncSession = Depends(get_db),
):
    """Paystack calls this when a payment succeeds, even if the visitor closed the page."""
    body = await request.body()
    if not ps.verify_webhook_signature(body, x_paystack_signature):
        logger.warning("Rejected Paystack webhook: bad or missing signature.")
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid signature")
    try:
        event = json.loads(body.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    if event.get("event") == "charge.success":
        reference = (event.get("data") or {}).get("reference")
        if reference and str(reference).startswith(ps.REFERENCE_PREFIX):
            await ps.verify_and_fulfill(str(reference), db)
    return {"status": "success", "received": True}
