from aiogram import Router, F, Bot
from aiogram.types import PreCheckoutQuery, Message, CallbackQuery
from sqlalchemy.ext.asyncio import AsyncSession

from db_utils import get_user_language
from models import Payment
from payment_service import complete_payment, check_cryptobot_invoice
from keyboards import get_main_menu
from texts import t

router = Router()


@router.pre_checkout_query()
async def on_pre_checkout(pre_checkout_query: PreCheckoutQuery) -> None:
    await pre_checkout_query.answer(ok=True)


@router.message(F.successful_payment)
async def on_successful_payment(
    message: Message,
    bot: Bot,
    session: AsyncSession,
) -> None:
    payload = message.successful_payment.invoice_payload

    try:
        payment_id = int(payload)
    except (ValueError, TypeError):
        return

    payment = await session.get(Payment, payment_id)
    if payment is None or payment.status != "pending":
        return

    key = await complete_payment(payment, session)
    await session.commit()

    lang = await get_user_language(message.from_user.id, session=session)
    expires = key.expires_at.strftime("%d.%m.%Y")
    text = t("stars_success", lang).format(days=payment.plan_days, expires=expires)
    await message.answer(text, reply_markup=get_main_menu(lang), parse_mode="HTML")


@router.callback_query(F.data.startswith("check_payment_"))
async def cb_check_cryptobot_payment(
    callback: CallbackQuery,
    session: AsyncSession,
) -> None:
    await callback.answer()

    try:
        payment_id = int(callback.data.split("_")[2])
    except (ValueError, IndexError):
        return

    lang = await get_user_language(callback.from_user.id, session=session)

    payment = await session.get(Payment, payment_id)
    if payment is None or payment.status != "pending":
        await callback.message.edit_text(
            text="⚠️",
            reply_markup=get_main_menu(lang),
            parse_mode="HTML",
        )
        return

    if not payment.external_id:
        return

    try:
        invoice_id = int(payment.external_id)
    except (ValueError, TypeError):
        return

    invoice = await check_cryptobot_invoice(invoice_id)

    if invoice is None:
        await callback.message.edit_text(
            t("check_pending", lang),
            reply_markup=get_main_menu(lang),
            parse_mode="HTML",
        )
        return

    status = invoice.get("status", "")
    if status == "paid":
        key = await complete_payment(payment, session)
        await session.commit()

        expires = key.expires_at.strftime("%d.%m.%Y")
        text = t("crypto_success", lang).format(days=payment.plan_days, expires=expires)
        await callback.message.edit_text(text, reply_markup=get_main_menu(lang), parse_mode="HTML")
    elif status == "expired":
        payment.status = "expired"
        await session.commit()
        await callback.message.edit_text(
            t("invoice_expired", lang),
            reply_markup=get_main_menu(lang),
            parse_mode="HTML",
        )
    else:
        await callback.message.edit_text(
            t("check_pending", lang),
            reply_markup=get_main_menu(lang),
            parse_mode="HTML",
        )