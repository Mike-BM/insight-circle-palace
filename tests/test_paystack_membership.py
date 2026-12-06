import hashlib
import hmac
import json
import uuid

import pytest
import pytest_asyncio
from sqlalchemy.future import select

from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import sessionmaker

from app.models import Base, Membership, StripeTransaction, User, utcnow
from app.services import paystack_service as ps


def test_to_subunit_and_config(monkeypatch):
    monkeypatch.delenv("PAYSTACK_MEMBERSHIP_PRICE_KES", raising=False)
    assert ps.to_subunit(250) == 25000
    cfg = ps.get_public_config()
    assert cfg["currency"] == "KES" and cfg["membership_price_kes"] == 250.0


def test_webhook_signature(monkeypatch):
    monkeypatch.setenv("PAYSTACK_SECRET_KEY", "sk_test_abc")
    body = b'{"event":"charge.success"}'
    good = hmac.new(b"sk_test_abc", body, hashlib.sha512).hexdigest()
    assert ps.verify_webhook_signature(body, good)
    assert not ps.verify_webhook_signature(body, "0" * 128)
    assert not ps.verify_webhook_signature(body, None)
    monkeypatch.delenv("PAYSTACK_SECRET_KEY")
    assert not ps.verify_webhook_signature(body, good)


@pytest_asyncio.fixture
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    async with maker() as session:
        yield session
    await engine.dispose()


async def _user_and_tx(db, reference, amount=250.0):
    user = User(id=str(uuid.uuid4()), email=f"{uuid.uuid4().hex[:8]}@example.com",
                full_name="Test Member", password_hash="x-not-a-real-hash",
                role="member", status="active", created_at=utcnow())
    db.add(user)
    db.add(StripeTransaction(id=str(uuid.uuid4()), user_id=user.id, session_id=reference,
                             amount=amount, currency="KES", status="initiated",
                             purpose="membership", customer_email=user.email))
    await db.commit()
    return user


@pytest.mark.asyncio
async def test_verify_activates_only_when_paystack_confirms(db_session, monkeypatch):
    monkeypatch.setenv("PAYSTACK_SECRET_KEY", "sk_test_abc")
    ref = "ICP-MEM-TESTREF00000000000001"
    user = await _user_and_tx(db_session, ref)

    async def unpaid(path):
        return {"data": {"status": "abandoned", "amount": 25000, "currency": "KES"}}
    monkeypatch.setattr(ps, "_api_get", unpaid)
    res = await ps.verify_and_fulfill(ref, db_session)
    assert res["success"] is False and res["status"] == "unpaid"

    async def wrong_amount(path):
        return {"data": {"status": "success", "amount": 100, "currency": "KES"}}
    monkeypatch.setattr(ps, "_api_get", wrong_amount)
    assert (await ps.verify_and_fulfill(ref, db_session))["success"] is False

    async def paid(path):
        return {"data": {"status": "success", "amount": 25000, "currency": "KES", "channel": "mobile_money"}}
    monkeypatch.setattr(ps, "_api_get", paid)
    sent = []
    import app.services.email as email_mod
    monkeypatch.setattr(email_mod, "send_email", lambda to, subject, html_content: sent.append((to, subject)))
    res = await ps.verify_and_fulfill(ref, db_session)
    assert res["success"] is True
    mem = (await db_session.execute(select(Membership).where(Membership.user_id == user.id))).scalars().first()
    assert mem.status == "active" and mem.currency == "KES"

    assert len(sent) == 2 and sent[0][0] == user.email  # member receipt + admin notice
    again = await ps.verify_and_fulfill(ref, db_session)
    assert again["success"] is True and again.get("already_fulfilled")
    assert len(sent) == 2  # no duplicate emails on repeat verification


@pytest.mark.asyncio
async def test_unknown_reference_is_never_fulfilled(db_session, monkeypatch):
    monkeypatch.setenv("PAYSTACK_SECRET_KEY", "sk_test_abc")
    res = await ps.verify_and_fulfill("ICP-MEM-DOESNOTEXIST", db_session)
    assert res["success"] is False and res["status"] == "unknown_reference"
