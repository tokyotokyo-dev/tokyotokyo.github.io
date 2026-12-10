from aiogram import Router, F, Bot
from aiogram.types import CallbackQuery, Message, LabeledPrice
from aiogram.fsm.context import FSMContext
from aiogram.utils.keyboard import InlineKeyboardBuilder
from html import escape
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings, PLANS
from db_utils import get_user_profile, get_user_referrals_count, get_user_keys, update_user_language, get_user_language, activate_promo, create_payment, get_balance_history
from keyboards import get_profile_keyboard, get_main_menu, get_back_keyboard, get_support_keyboard, get_faq_keyboard, get_payment_keyboard, get_plan_keyboard, get_language_keyboard, get_device_keyboard, PlanCallback, btn, BTN_BACK
from payment_service import create_cryptobot_invoice
from states import PromoState
from texts import t, emoji


router = Router()

_bot_username_cache: str | None = None


async def _get_bot_username(bot: Bot) -> str:
    global _bot_username_cache
    if _bot_username_cache is None:
        bot_info = await bot.get_me()
        _bot_username_cache = bot_info.username
    return _bot_username_cache


async def _lang(callback: CallbackQuery, session: AsyncSession) -> str:
    return await get_user_language(callback.from_user.id, session=session)


@router.callback_query(F.data == "get_vpn")
async def cb_get_vpn(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    await callback.message.edit_text(
        t("select_payment", lang),
        reply_markup=get_payment_keyboard(lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "profile")
async def cb_profile(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    profile = await get_user_profile(callback.from_user.id, session=session)
    username = f"@{escape(profile.get('username', ''))}" if profile.get("username") else "не указан"
    email = escape(str(profile.get("email") or "None"))
    balance = profile.get("balance", 0.0)
    referrals = profile.get("referrals_count", 0)
    active_keys = profile.get("active_keys", 0)

    text = t("profile", lang).format(
        username=username,
        email=email,
        balance=balance,
        referrals=referrals,
        keys=active_keys,
    )
    await callback.message.edit_text(text, reply_markup=get_profile_keyboard(lang), parse_mode="HTML")


@router.callback_query(F.data == "how_to_connect")
async def cb_how_to_connect(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    await callback.message.edit_text(
        t("select_device", lang),
        reply_markup=get_device_keyboard(lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "invite_friends")
async def cb_invite_friends(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    bot_username = await _get_bot_username(callback.bot)
    user_id = callback.from_user.id
    ref_link = f"https://t.me/{bot_username}?start={user_id}"
    referrals_count = await get_user_referrals_count(user_id, session=session)
    text = t("invite_friends", lang).format(
        bonus_amount=settings.REFERRAL_BONUS_AMOUNT,
        bonus_percent=settings.REFERRAL_BONUS_PERCENT,
        ref_link=ref_link,
        referrals_count=referrals_count,
    )
    await callback.message.edit_text(text, reply_markup=get_back_keyboard(lang), parse_mode="HTML")


@router.callback_query(F.data == "vpn_not_working")
async def cb_vpn_not_working(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    await callback.message.edit_text(
        t("vpn_not_working", lang),
        reply_markup=get_support_keyboard(lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "faq_whitelist")
async def cb_faq_whitelist(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    await callback.message.edit_text(
        t("faq_whitelist", lang),
        reply_markup=get_faq_keyboard(lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "device_ios")
async def cb_device_ios(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    icon = emoji("ios", "🍎")
    await callback.message.edit_text(
        t("device_instruction", lang).format(icon=icon, device="iOS", link=settings.VPN_INSTRUCTION_LINK),
        reply_markup=get_back_keyboard(lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "device_android")
async def cb_device_android(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    icon = emoji("android", "🤖")
    await callback.message.edit_text(
        t("device_instruction", lang).format(icon=icon, device="Android", link=settings.VPN_INSTRUCTION_LINK),
        reply_markup=get_back_keyboard(lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "device_windows")
async def cb_device_windows(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    icon = emoji("windows", "🪟")
    await callback.message.edit_text(
        t("device_instruction", lang).format(icon=icon, device="Windows", link=settings.VPN_INSTRUCTION_LINK),
        reply_markup=get_back_keyboard(lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "my_balance")
async def cb_my_balance(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    profile = await get_user_profile(callback.from_user.id, session=session)
    balance = profile.get("balance", 0.0)
    history = await get_balance_history(callback.from_user.id, session=session)

    if not history:
        await callback.message.edit_text(
            t("my_balance", lang).format(balance=balance),
            reply_markup=get_profile_keyboard(lang),
            parse_mode="HTML",
        )
        return

    lines = [t("my_balance_history", lang).format(balance=balance)]
    for entry in history[:20]:
        date_str = entry["date"].strftime("%d.%m.%Y %H:%M") if entry["date"] else "—"
        status_icon = "✅" if entry["status"] == "completed" else "⏳"
        lines.append(f"{status_icon} {escape(entry['description'])} | {date_str}")

    await callback.message.edit_text(
        "\n".join(lines),
        reply_markup=get_profile_keyboard(lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "my_keys")
async def cb_my_keys(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    keys = await get_user_keys(callback.from_user.id, session=session)
    if not keys:
        await callback.message.edit_text(
            t("my_keys_empty", lang),
            reply_markup=get_profile_keyboard(lang),
            parse_mode="HTML",
        )
        return

    lines = [t("my_keys_header", lang)]
    for key in keys:
        expires = key.expires_at.strftime("%d.%m.%Y") if key.expires_at else "—"
        lines.append(t("my_keys_item", lang).format(days=key.plan_days, expires=expires))
    await callback.message.edit_text(
        "\n".join(lines),
        reply_markup=get_profile_keyboard(lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "activate_promo")
async def cb_activate_promo(callback: CallbackQuery, state: FSMContext, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    await state.set_state(PromoState.waiting_for_code)
    await callback.message.edit_text(
        t("promo_prompt", lang),
        reply_markup=get_back_keyboard(lang),
        parse_mode="HTML",
    )


@router.message(PromoState.waiting_for_code)
async def msg_promo_code(message: Message, state: FSMContext, session: AsyncSession) -> None:
    code = escape(message.text.strip()) if message.text else ""
    try:
        await message.delete()
    except Exception:
        pass
    await state.clear()

    lang = await get_user_language(message.from_user.id, session=session)
    result = await activate_promo(telegram_id=message.from_user.id, code=code, session=session)

    if result["success"]:
        days = result["days"]
        expires = result["expires_at"].strftime("%d.%m.%Y")
        text = t("promo_success", lang).format(code=code, days=days, expires=expires)
    else:
        text = f"⚠️ {escape(result['error'])}"

    await message.answer(text, reply_markup=get_main_menu(lang), parse_mode="HTML")


@router.callback_query(F.data == "change_language")
async def cb_change_language(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    await callback.message.edit_text(
        "🌐 Выберите язык / Select language:",
        reply_markup=get_language_keyboard(lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data.in_({"set_lang_ru", "set_lang_en"}))
async def cb_set_language(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang_code = "ru" if callback.data == "set_lang_ru" else "en"
    await update_user_language(callback.from_user.id, lang_code, session=session)
    await callback.message.edit_text(
        t("language_changed", lang_code),
        reply_markup=get_back_keyboard(lang_code),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "back_to_menu")
async def cb_back_to_menu(callback: CallbackQuery, state: FSMContext, session: AsyncSession) -> None:
    await callback.answer()
    await state.clear()
    lang = await _lang(callback, session)
    text = t("main_menu", lang).format(
        vpn_link=settings.VPN_INSTRUCTION_LINK,
        how_to_link=settings.HOW_TO_USE_LINK,
    )
    await callback.message.edit_text(text, reply_markup=get_main_menu(lang), parse_mode="HTML")


@router.callback_query(F.data == "pay_cryptobot")
async def cb_pay_cryptobot(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    await callback.message.edit_text(
        t("select_plan", lang),
        reply_markup=get_plan_keyboard("cryptobot", lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "pay_stars")
async def cb_pay_stars(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    await callback.message.edit_text(
        t("select_plan", lang),
        reply_markup=get_plan_keyboard("stars", lang),
        parse_mode="HTML",
    )


@router.callback_query(F.data == "pay_sbp")
async def cb_pay_sbp(callback: CallbackQuery, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    await callback.message.edit_text(
        t("select_plan", lang),
        reply_markup=get_plan_keyboard("sbp", lang),
        parse_mode="HTML",
    )


@router.callback_query(PlanCallback.filter())
async def cb_select_plan(callback: CallbackQuery, callback_data: PlanCallback, session: AsyncSession) -> None:
    await callback.answer()
    lang = await _lang(callback, session)
    days = callback_data.days
    method = callback_data.method

    plan = next((p for p in PLANS if p.days == days), None)
    if plan is None:
        return

    price_field, currency = {
        "cryptobot": ("price_crypto", "$"),
        "stars": ("price_stars", "⭐"),
        "sbp": ("price_rub", "₽"),
    }.get(method, ("price_rub", "₽"))

    price = getattr(plan, price_field)
    if isinstance(price, float) and price == int(price):
        price = int(price)

    currency_code_map = {"cryptobot": "crypto", "stars": "stars", "sbp": "rub"}
    curr_code = currency_code_map.get(method, "rub")

    payment = await create_payment(
        telegram_id=callback.from_user.id,
        plan_days=plan.days,
        amount=float(price),
        currency=curr_code,
        payment_method=method,
        session=session,
    )

    if payment is None:
        await callback.message.edit_text(
            t("payment_error", lang),
            reply_markup=get_back_keyboard(lang),
            parse_mode="HTML",
        )
        return

    if method == "cryptobot":
        description = f"VPN {plan.days} days"
        invoice = await create_cryptobot_invoice(
            amount=float(price),
            payment_id=payment.id,
            description=description,
        )

        if invoice is None:
            await callback.message.edit_text(
                t("crypto_unavailable", lang).format(plan_label=plan.label, price=price, currency=currency),
                reply_markup=get_back_keyboard(lang),
                parse_mode="HTML",
            )
            return

        payment.external_id = str(invoice["invoice_id"])
        await session.flush()

        pay_url = invoice.get("pay_url", "")

        builder = InlineKeyboardBuilder()
        builder.button(text=btn("pay_crypto", lang), url=pay_url)
        builder.button(text=btn("check_pay", lang), callback_data=f"check_payment_{payment.id}")
        builder.row()
        builder.button(text=btn("back", lang), callback_data="back_to_menu")

        await callback.message.edit_text(
            t("crypto_invoice", lang).format(plan_label=plan.label, price=price, currency=currency, payment_id=payment.id),
            reply_markup=builder.as_markup(),
            parse_mode="HTML",
        )

    elif method == "stars":
        await callback.bot.send_invoice(
            chat_id=callback.from_user.id,
            title=f"VPN — {plan.label}",
            description=f"Подписка на VPN на {plan.days} дней",
            payload=str(payment.id),
            currency="XTR",
            prices=[LabeledPrice(label=f"VPN {plan.days} дн.", amount=int(price))],
        )

        await callback.message.edit_text(
            t("stars_invoice", lang).format(plan_label=plan.label, price=price, payment_id=payment.id),
            reply_markup=get_back_keyboard(lang),
            parse_mode="HTML",
        )

    else:
        await callback.message.edit_text(
            t("sbp_stub", lang).format(plan_label=plan.label, price=price, currency=currency, payment_id=payment.id),
            reply_markup=get_back_keyboard(lang),
            parse_mode="HTML",
        )