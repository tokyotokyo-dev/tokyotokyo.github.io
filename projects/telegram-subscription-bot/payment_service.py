from datetime import datetime, timedelta, timezone
from typing import Optional

import aiohttp
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from models import Payment, VpnKey, ReferralBonus, User


CRYPTOBOT_API = "https://pay.crypt.bot/api"


async def create_cryptobot_invoice(
    amount: float,
    payment_id: int,
    description: str,
) -> Optional[dict]:
    if not settings.CRYPTOBOT_API_TOKEN:
        return None

    headers = {"Crypto-Pay-API-Token": settings.CRYPTOBOT_API_TOKEN}
    body = {
        "asset": "USDT",
        "amount": str(amount),
        "description": description,
        "payload": str(payment_id),
        "expires_in": 3600,
    }

    async with aiohttp.ClientSession() as http:
        async with http.post(
            f"{CRYPTOBOT_API}/createInvoice", json=body, headers=headers
        ) as resp:
            data = await resp.json()
            if data.get("ok") and data.get("result"):
                return data["result"]
            return None


async def check_cryptobot_invoice(invoice_id: int) -> Optional[dict]:
    if not settings.CRYPTOBOT_API_TOKEN:
        return None

    headers = {"Crypto-Pay-API-Token": settings.CRYPTOBOT_API_TOKEN}

    async with aiohttp.ClientSession() as http:
        async with http.get(
            f"{CRYPTOBOT_API}/getInvoices",
            params={"invoice_ids": str(invoice_id)},
            headers=headers,
        ) as resp:
            data = await resp.json()
            if data.get("ok") and data.get("result", {}).get("items"):
                return data["result"]["items"][0]
            return None


async def complete_payment(
    payment: Payment,
    session: AsyncSession,
) -> VpnKey:
    payment.status = "completed"

    expires_at = datetime.now(timezone.utc) + timedelta(days=payment.plan_days)
    key = VpnKey(
        user_id=payment.user_id,
        plan_days=payment.plan_days,
        status="active",
        expires_at=expires_at,
    )
    session.add(key)

    user = await session.get(User, payment.user_id)
    if user is not None and user.referrer_id is not None:
        referrer = await session.get(User, user.referrer_id)
        if referrer is not None:
            bonus_amount = round(payment.amount * settings.REFERRAL_BONUS_PERCENT / 100, 2)
            referrer.balance += bonus_amount
            bonus = ReferralBonus(
                referrer_id=referrer.id,
                referred_user_id=user.id,
                bonus_type="payment",
                amount=bonus_amount,
                source_payment_id=payment.id,
            )
            session.add(bonus)

    await session.flush()
    return key