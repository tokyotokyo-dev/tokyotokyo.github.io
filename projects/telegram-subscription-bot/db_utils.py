from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from database import async_session
from models import User, VpnKey, ReferralBonus, PromoCode, PromoActivation, Payment


async def get_or_create_user(
    telegram_id: int,
    username: Optional[str] = None,
    referrer_telegram_id: int | None = None,
    session: AsyncSession | None = None,
) -> User:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        user = await session.scalar(
            select(User).where(User.telegram_id == telegram_id)
        )

        if user is not None:
            if username and user.username != username:
                user.username = username
                if own_session:
                    await session.commit()
                    await session.refresh(user)
            return user

        referrer_id = None
        if referrer_telegram_id is not None:
            referrer = await session.scalar(
                select(User).where(User.telegram_id == referrer_telegram_id)
            )
            if referrer is not None:
                referrer_id = referrer.id

        user = User(
            telegram_id=telegram_id,
            username=username,
            referrer_id=referrer_id,
        )
        session.add(user)
        await session.flush()

        if referrer_id is not None:
            referrer = await session.get(User, referrer_id)
            if referrer is not None:
                referrer.balance += settings.REFERRAL_BONUS_AMOUNT
                bonus = ReferralBonus(
                    referrer_id=referrer.id,
                    referred_user_id=user.id,
                    bonus_type="registration",
                    amount=settings.REFERRAL_BONUS_AMOUNT,
                )
                session.add(bonus)

        if own_session:
            await session.commit()

        return user
    finally:
        if own_session:
            await session.close()


async def get_user_profile(
    telegram_id: int,
    session: AsyncSession | None = None,
) -> dict:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        user = await session.scalar(
            select(User).where(User.telegram_id == telegram_id)
        )
        if user is None:
            return {}

        active_keys_count = await session.scalar(
            select(func.count(VpnKey.id)).where(
                VpnKey.user_id == user.id,
                VpnKey.status == "active",
            )
        )

        referrals_count = await session.scalar(
            select(func.count(User.id)).where(User.referrer_id == user.id)
        )

        return {
            "username": user.username,
            "email": user.email,
            "balance": user.balance,
            "referrals_count": referrals_count or 0,
            "active_keys": active_keys_count or 0,
        }
    finally:
        if own_session:
            await session.close()


async def get_user_referrals_count(
    telegram_id: int,
    session: AsyncSession | None = None,
) -> int:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        user = await session.scalar(
            select(User).where(User.telegram_id == telegram_id)
        )
        if user is None:
            return 0

        count = await session.scalar(
            select(func.count(User.id)).where(User.referrer_id == user.id)
        )
        return count or 0
    finally:
        if own_session:
            await session.close()


async def get_user_keys(
    telegram_id: int,
    status: str = "active",
    session: AsyncSession | None = None,
) -> list[VpnKey]:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        user = await session.scalar(
            select(User).where(User.telegram_id == telegram_id)
        )
        if user is None:
            return []

        result = await session.scalars(
            select(VpnKey)
            .where(VpnKey.user_id == user.id, VpnKey.status == status)
            .order_by(VpnKey.created_at.desc())
        )
        return list(result.all())
    finally:
        if own_session:
            await session.close()


async def update_user_language(
    telegram_id: int,
    language: str,
    session: AsyncSession | None = None,
) -> bool:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        user = await session.scalar(
            select(User).where(User.telegram_id == telegram_id)
        )
        if user is None:
            return False
        user.language = language
        if own_session:
            await session.commit()
        return True
    finally:
        if own_session:
            await session.close()


async def get_user_language(
    telegram_id: int,
    session: AsyncSession | None = None,
) -> str:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        user = await session.scalar(
            select(User).where(User.telegram_id == telegram_id)
        )
        return user.language if user else "ru"
    finally:
        if own_session:
            await session.close()


async def activate_promo(
    telegram_id: int,
    code: str,
    session: AsyncSession | None = None,
) -> dict:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        user = await session.scalar(
            select(User).where(User.telegram_id == telegram_id)
        )
        if user is None:
            return {"success": False, "error": "Пользователь не найден."}

        promo = await session.scalar(
            select(PromoCode).where(PromoCode.code == code)
        )
        if promo is None:
            return {"success": False, "error": "Промокод не найден."}

        if not promo.is_active:
            return {"success": False, "error": "Промокод больше не действует."}

        if promo.usage_limit is not None and promo.usage_count >= promo.usage_limit:
            return {"success": False, "error": "Лимит использований промокода исчерпан."}

        already_used = await session.scalar(
            select(PromoActivation).where(
                PromoActivation.user_id == user.id,
                PromoActivation.promo_code_id == promo.id,
            )
        )
        if already_used is not None:
            return {"success": False, "error": "Вы уже активировали этот промокод."}

        expires_at = datetime.now(timezone.utc) + timedelta(days=promo.plan_days)
        key = VpnKey(
            user_id=user.id,
            plan_days=promo.plan_days,
            status="active",
            expires_at=expires_at,
        )
        session.add(key)

        promo.usage_count += 1

        activation = PromoActivation(
            user_id=user.id,
            promo_code_id=promo.id,
        )
        session.add(activation)

        if own_session:
            await session.commit()
            await session.refresh(key)

        return {
            "success": True,
            "days": promo.plan_days,
            "expires_at": expires_at,
        }
    finally:
        if own_session:
            await session.close()


async def create_payment(
    telegram_id: int,
    plan_days: int,
    amount: float,
    currency: str,
    payment_method: str,
    session: AsyncSession | None = None,
) -> Payment | None:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        user = await session.scalar(
            select(User).where(User.telegram_id == telegram_id)
        )
        if user is None:
            return None

        payment = Payment(
            user_id=user.id,
            plan_days=plan_days,
            amount=amount,
            currency=currency,
            payment_method=payment_method,
            status="pending",
        )
        session.add(payment)

        if own_session:
            await session.commit()
            await session.refresh(payment)
        else:
            await session.flush()

        return payment
    finally:
        if own_session:
            await session.close()


async def get_balance_history(
    telegram_id: int,
    session: AsyncSession | None = None,
) -> list[dict]:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        user = await session.scalar(
            select(User).where(User.telegram_id == telegram_id)
        )
        if user is None:
            return []

        payments = (
            await session.scalars(
                select(Payment)
                .where(Payment.user_id == user.id)
                .order_by(Payment.created_at.desc())
            )
        ).all()

        bonuses = (
            await session.scalars(
                select(ReferralBonus)
                .where(ReferralBonus.referrer_id == user.id)
                .order_by(ReferralBonus.created_at.desc())
            )
        ).all()

        entries: list[dict] = []

        for p in payments:
            currency_map = {"rub": "\u20bd", "stars": "\u2b50", "crypto": "$"}
            cur = currency_map.get(p.currency, p.currency)
            entries.append({
                "type": "payment",
                "date": p.created_at,
                "amount": p.amount,
                "description": f"\U0001f4b3 Пополнение: {p.amount}{cur} ({p.payment_method})",
                "status": p.status,
            })

        for b in bonuses:
            entries.append({
                "type": "bonus",
                "date": b.created_at,
                "amount": b.amount,
                "description": f"\U0001f381 Реферальный бонус: +{b.amount}\u20bd",
                "status": "completed",
            })

        entries.sort(key=lambda e: e["date"], reverse=True)
        return entries
    finally:
        if own_session:
            await session.close()


async def get_bot_stats(session: AsyncSession | None = None) -> dict:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        total_users = await session.scalar(select(func.count(User.id)))
        active_keys = await session.scalar(
            select(func.count(VpnKey.id)).where(VpnKey.status == "active")
        )
        total_payments = await session.scalar(select(func.count(Payment.id)))
        completed_payments = await session.scalar(
            select(func.count(Payment.id)).where(Payment.status == "completed")
        )
        total_revenue_rub = await session.scalar(
            select(func.coalesce(func.sum(Payment.amount), 0)).where(
                Payment.status == "completed", Payment.currency == "rub"
            )
        )
        total_revenue_stars = await session.scalar(
            select(func.coalesce(func.sum(Payment.amount), 0)).where(
                Payment.status == "completed", Payment.currency == "stars"
            )
        )
        total_revenue_crypto = await session.scalar(
            select(func.coalesce(func.sum(Payment.amount), 0)).where(
                Payment.status == "completed", Payment.currency == "crypto"
            )
        )
        promo_count = await session.scalar(select(func.count(PromoCode.id)))

        return {
            "total_users": total_users or 0,
            "active_keys": active_keys or 0,
            "total_payments": total_payments or 0,
            "completed_payments": completed_payments or 0,
            "revenue_rub": round(total_revenue_rub or 0, 2),
            "revenue_stars": int(total_revenue_stars or 0),
            "revenue_crypto": round(total_revenue_crypto or 0, 2),
            "promo_count": promo_count or 0,
        }
    finally:
        if own_session:
            await session.close()


async def create_promo_code(
    code: str,
    plan_days: int,
    usage_limit: int | None,
    session: AsyncSession | None = None,
) -> PromoCode | None:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        existing = await session.scalar(
            select(PromoCode).where(PromoCode.code == code)
        )
        if existing is not None:
            return None

        promo = PromoCode(
            code=code,
            plan_days=plan_days,
            usage_limit=usage_limit,
            is_active=True,
        )
        session.add(promo)

        if own_session:
            await session.commit()

        return promo
    finally:
        if own_session:
            await session.close()


async def get_all_user_ids(session: AsyncSession | None = None) -> list[int]:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        result = await session.scalars(select(User.telegram_id))
        return list(result.all())
    finally:
        if own_session:
            await session.close()


async def get_promo_codes(session: AsyncSession | None = None) -> list[dict]:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        result = await session.scalars(
            select(PromoCode).order_by(PromoCode.created_at.desc())
        )
        promos = result.all()
        return [
            {
                "id": p.id,
                "code": p.code,
                "plan_days": p.plan_days,
                "usage_limit": p.usage_limit,
                "usage_count": p.usage_count,
                "is_active": p.is_active,
                "created_at": p.created_at,
            }
            for p in promos
        ]
    finally:
        if own_session:
            await session.close()


async def delete_promo_code(
    promo_id: int,
    session: AsyncSession | None = None,
) -> bool:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        promo = await session.get(PromoCode, promo_id)
        if promo is None:
            return False
        await session.delete(promo)
        if own_session:
            await session.commit()
        return True
    finally:
        if own_session:
            await session.close()


async def update_promo_code(
    promo_id: int,
    plan_days: int | None = None,
    usage_limit: int | None = None,
    is_active: bool | None = None,
    session: AsyncSession | None = None,
) -> bool:
    own_session = session is None
    if own_session:
        session = async_session()

    try:
        promo = await session.get(PromoCode, promo_id)
        if promo is None:
            return False
        if plan_days is not None:
            promo.plan_days = plan_days
        if usage_limit is not None:
            promo.usage_limit = usage_limit
        if is_active is not None:
            promo.is_active = is_active
        if own_session:
            await session.commit()
        return True
    finally:
        if own_session:
            await session.close()