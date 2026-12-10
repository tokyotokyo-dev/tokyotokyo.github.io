import asyncio

from aiogram import Router, F, Bot
from aiogram.filters import Command
from aiogram.types import Message, CallbackQuery, InlineKeyboardMarkup, InlineKeyboardButton
from aiogram.fsm.context import FSMContext
from aiogram.utils.keyboard import InlineKeyboardBuilder
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings, get_admin_ids
from db_utils import get_bot_stats, create_promo_code, get_all_user_ids, get_promo_codes, delete_promo_code, update_promo_code
from keyboards import get_main_menu, BTN_BACK
from models import PromoCode
from states import BroadcastState, AdminPromoState, AdminEditPromoState

router = Router()

BTN_STATS = "\U0001f4ca Статистика"
BTN_BROADCAST = "\U0001f4e2 Рассылка"
BTN_CREATE_PROMO = "\U0001f381 Создать промокод"
BTN_PROMOS = "\U0001f4cb Промокоды"


def _is_admin(user_id: int) -> bool:
    return user_id in get_admin_ids()


def _get_admin_keyboard() -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    builder.button(text=BTN_STATS, callback_data="admin_stats")
    builder.button(text=BTN_BROADCAST, callback_data="admin_broadcast")
    builder.row()
    builder.button(text=BTN_CREATE_PROMO, callback_data="admin_create_promo")
    builder.button(text=BTN_PROMOS, callback_data="admin_promos")
    builder.row()
    builder.button(text=BTN_BACK, callback_data="back_to_menu")
    return builder.as_markup()


def _build_stats_text(stats: dict) -> str:
    return (
        f"\U0001f4ca Статистика бота\n\n"
        f"\U0001f465 Пользователей: {stats['total_users']}\n"
        f"\U0001f511 Активных ключей: {stats['active_keys']}\n"
        f"\U0001f4b3 Всего платежей: {stats['total_payments']}\n"
        f"\u2705 Завершённых: {stats['completed_payments']}\n"
        f"\U0001f381 Промокодов: {stats['promo_count']}\n\n"
        f"\U0001f4b0 Выручка:\n"
        f"\u2514 \u20bd СБП: {stats['revenue_rub']} руб.\n"
        f"\u2514 \u2b50 Звёзды: {stats['revenue_stars']}\n"
        f"\u2514 $ Крипта: {stats['revenue_crypto']}"
    )


@router.message(Command("admin"))
async def cmd_admin(message: Message, session: AsyncSession) -> None:
    if not _is_admin(message.from_user.id):
        await message.answer("\u26a0\ufe0f У вас нет доступа к админ-панели.")
        return

    stats = await get_bot_stats(session=session)
    text = (
        "\U0001f6e1 Админ-панель активирована\n\n"
        "Выберите функции:\n\n"
        + _build_stats_text(stats)
    )
    await message.answer(text, reply_markup=_get_admin_keyboard())


@router.callback_query(F.data == "admin_stats")
async def cb_admin_stats(callback: CallbackQuery, session: AsyncSession) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer()
    stats = await get_bot_stats(session=session)
    text = "Выберите функции:\n\n" + _build_stats_text(stats)
    await callback.message.edit_text(
        text,
        reply_markup=_get_admin_keyboard(),
    )


@router.callback_query(F.data == "admin_broadcast")
async def cb_admin_broadcast(
    callback: CallbackQuery,
    state: FSMContext,
    session: AsyncSession,
) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer()
    await state.set_state(BroadcastState.waiting_for_message)
    await callback.message.edit_text(
        "\U0001f4e2 Отправьте сообщение для рассылки.\n\n"
        "Поддерживаются: текст, фото, видео, документы.\n"
        "Для отмены нажмите Назад.",
        reply_markup=_get_back_only_keyboard(),
    )


@router.message(BroadcastState.waiting_for_message)
async def msg_broadcast_receive(
    message: Message,
    state: FSMContext,
    bot: Bot,
) -> None:
    if not _is_admin(message.from_user.id):
        return

    await state.update_data(
        broadcast_msg=message.model_dump(exclude_none=True),
    )
    await state.set_state(BroadcastState.confirm)

    text = "\u2705 Сообщение получено. Отправить эту рассылку всем пользователям?"
    await message.answer(text, reply_markup=_get_confirm_keyboard())


@router.callback_query(BroadcastState.confirm, F.data == "broadcast_send")
async def cb_broadcast_send(
    callback: CallbackQuery,
    state: FSMContext,
    bot: Bot,
    session: AsyncSession,
) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer("\u23f3 Идёт рассылка...")

    data = await state.get_data()
    raw_msg = data.get("broadcast_msg")
    await state.clear()

    if raw_msg is None:
        await callback.message.edit_text(
            "\u26a0\ufe0f Данные рассылки утеряны.",
            reply_markup=_get_admin_keyboard(),
        )
        return

    user_ids = await get_all_user_ids(session=session)
    success = 0
    failed = 0

    for uid in user_ids:
        try:
            await bot.copy_message(
                chat_id=uid,
                from_chat_id=callback.from_user.id,
                message_id=raw_msg["message_id"],
            )
            success += 1
        except Exception:
            failed += 1
        await asyncio.sleep(0.05)

    text = (
        f"\u2705 Рассылка завершена.\n\n"
        f"\u2705 Успешно: {success}\n"
        f"\u274c Ошибок: {failed}"
    )
    await callback.message.edit_text(text, reply_markup=_get_admin_keyboard())


@router.callback_query(BroadcastState.confirm, F.data == "broadcast_cancel")
async def cb_broadcast_cancel(callback: CallbackQuery, state: FSMContext) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer()
    await state.clear()
    await callback.message.edit_text(
        "\u274c Рассылка отменена.",
        reply_markup=_get_admin_keyboard(),
    )


@router.callback_query(F.data == "admin_create_promo")
async def cb_admin_create_promo(
    callback: CallbackQuery,
    state: FSMContext,
) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer()
    await state.set_state(AdminPromoState.waiting_for_code)
    await callback.message.edit_text(
        "\U0001f381 Введите код промокода (латинские буквы и цифры):\n\n"
        "Для отмены нажмите Назад.",
        reply_markup=_get_back_only_keyboard(),
    )


@router.message(AdminPromoState.waiting_for_code)
async def msg_promo_code_input(message: Message, state: FSMContext) -> None:
    if not _is_admin(message.from_user.id):
        return

    code = message.text.strip().upper() if message.text else ""
    if not code or not code.isalnum():
        await message.answer(
            "\u26a0\ufe0f Код должен содержать только латинские буквы и цифры. Попробуйте ещё раз:"
        )
        return

    await state.update_data(promo_code=code)
    await state.set_state(AdminPromoState.waiting_for_days)
    await message.answer(
        f"\u2705 Код: {code}\n\n"
        "\U0001f4c5 Введите количество дней подписки:",
        reply_markup=_get_back_only_keyboard(),
    )


@router.message(AdminPromoState.waiting_for_days)
async def msg_promo_days_input(message: Message, state: FSMContext) -> None:
    if not _is_admin(message.from_user.id):
        return

    try:
        days = int(message.text.strip())
        if days <= 0:
            raise ValueError
    except (ValueError, TypeError):
        await message.answer("\u26a0\ufe0f Введите целое число больше 0:")
        return

    await state.update_data(promo_days=days)
    await state.set_state(AdminPromoState.waiting_for_limit)
    await message.answer(
        f"\u2705 Дней: {days}\n\n"
        "\U0001f522 Введите лимит использований (0 — безлимитный):",
        reply_markup=_get_back_only_keyboard(),
    )


@router.message(AdminPromoState.waiting_for_limit)
async def msg_promo_limit_input(
    message: Message,
    state: FSMContext,
    session: AsyncSession,
) -> None:
    if not _is_admin(message.from_user.id):
        return

    try:
        limit_val = int(message.text.strip())
        limit = limit_val if limit_val > 0 else None
    except (ValueError, TypeError):
        await message.answer("\u26a0\ufe0f Введите целое число (0 — безлимитный):")
        return

    data = await state.get_data()
    code = data.get("promo_code")
    days = data.get("promo_days")
    await state.clear()

    if not code or days is None:
        await message.answer(
            "\u26a0\ufe0f Данные утеряны. Начните заново.",
            reply_markup=_get_admin_keyboard(),
        )
        return

    promo = await create_promo_code(
        code=code,
        plan_days=days,
        usage_limit=limit,
        session=session,
    )

    if promo is None:
        await message.answer(
            f"\u26a0\ufe0f Промокод \u00ab{code}\u00bb уже существует.",
            reply_markup=_get_admin_keyboard(),
        )
        return

    limit_text = str(limit) if limit else "безлимитный"
    await message.answer(
        f"\u2705 Промокод создан:\n\n"
        f"\U0001f381 Код: {code}\n"
        f"\U0001f4c5 Дней: {days}\n"
        f"\U0001f522 Лимит: {limit_text}",
        reply_markup=_get_admin_keyboard(),
    )


@router.callback_query(F.data == "admin_promos")
async def cb_admin_promos(callback: CallbackQuery, session: AsyncSession) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer()

    promos = await get_promo_codes(session=session)

    if not promos:
        await callback.message.edit_text(
            "\U0001f4cb Промокодов пока нет.",
            reply_markup=_get_admin_keyboard(),
        )
        return

    builder = InlineKeyboardBuilder()
    for p in promos:
        limit = str(p["usage_limit"]) if p["usage_limit"] else "∞"
        status = "\u2705" if p["is_active"] else "\u274c"
        builder.row(InlineKeyboardButton(
            text=f"{status} {p['code']} | {p['plan_days']}д | {p['usage_count']}/{limit}",
            callback_data=f"admin_promo_detail_{p['id']}",
        ))
    builder.row(InlineKeyboardButton(text=BTN_BACK, callback_data="back_to_menu"))

    await callback.message.edit_text(
        "\U0001f4cb Промокоды (нажмите для управления):",
        reply_markup=builder.as_markup(),
    )


@router.callback_query(F.data.startswith("admin_promo_detail_"))
async def cb_admin_promo_detail(callback: CallbackQuery, session: AsyncSession) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer()

    promo_id = int(callback.data.split("_")[-1])
    promo = await session.get(PromoCode, promo_id)

    if promo is None:
        await callback.message.edit_text(
            "\u26a0\ufe0f Промокод не найден.",
            reply_markup=_get_admin_keyboard(),
        )
        return

    limit = str(promo.usage_limit) if promo.usage_limit else "∞"
    status_text = "\u2705 Активен" if promo.is_active else "\u274c Выключен"
    created = promo.created_at.strftime("%d.%m.%Y %H:%M") if promo.created_at else "—"

    text = (
        f"\U0001f381 Промокод: <code>{promo.code}</code>\n\n"
        f"\U0001f4c5 Дней: {promo.plan_days}\n"
        f"\U0001f522 Использовано: {promo.usage_count}/{limit}\n"
        f"\U0001f4c6 Создан: {created}\n"
        f"Статус: {status_text}"
    )

    builder = InlineKeyboardBuilder()
    builder.row(InlineKeyboardButton(
        text="\u270f\ufe0f Изменить дни",
        callback_data=f"admin_promo_edit_days_{promo_id}",
    ))
    builder.row(InlineKeyboardButton(
        text="\U0001f522 Изменить лимит",
        callback_data=f"admin_promo_edit_limit_{promo_id}",
    ))
    builder.row(InlineKeyboardButton(
        text="\U0001f504 Включить" if not promo.is_active else "\U0001f6ab Выключить",
        callback_data=f"admin_promo_toggle_{promo_id}",
    ))
    builder.row(InlineKeyboardButton(
        text="\U0001f5d1 Удалить",
        callback_data=f"admin_promo_rm_{promo_id}",
    ))
    builder.row(InlineKeyboardButton(
        text=BTN_BACK,
        callback_data="admin_promos",
    ))

    await callback.message.edit_text(
        text,
        reply_markup=builder.as_markup(),
        parse_mode="HTML",
    )


@router.callback_query(F.data.startswith("admin_promo_toggle_"))
async def cb_admin_promo_toggle(callback: CallbackQuery, session: AsyncSession) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer()

    promo_id = int(callback.data.split("_")[-1])
    promo = await session.get(PromoCode, promo_id)

    if promo is None:
        await callback.message.edit_text(
            "\u26a0\ufe0f Промокод не найден.",
            reply_markup=_get_admin_keyboard(),
        )
        return

    await update_promo_code(
        promo_id=promo_id,
        is_active=not promo.is_active,
        session=session,
    )
    await session.commit()

    new_status = "\u2705 включен" if not promo.is_active else "\u274c выключен"
    await callback.answer(f"Промокод {new_status}.", show_alert=True)

    await cb_admin_promo_detail(callback, session)


@router.callback_query(F.data.startswith("admin_promo_rm_ok_"))
async def cb_admin_promo_delete_execute(callback: CallbackQuery, session: AsyncSession) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer()

    promo_id = int(callback.data.split("_")[-1])
    ok = await delete_promo_code(promo_id, session=session)
    await session.commit()

    if ok:
        await callback.message.edit_text(
            "\u2705 Промокод удалён.",
            reply_markup=_get_admin_keyboard(),
        )
    else:
        await callback.message.edit_text(
            "\u26a0\ufe0f Промокод не найден.",
            reply_markup=_get_admin_keyboard(),
        )


@router.callback_query(F.data.startswith("admin_promo_rm_"))
async def cb_admin_promo_delete_confirm(callback: CallbackQuery) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer()

    promo_id = int(callback.data.split("_")[-1])

    builder = InlineKeyboardBuilder()
    builder.row(InlineKeyboardButton(
        text="\u2705 Да, удалить",
        callback_data=f"admin_promo_rm_ok_{promo_id}",
    ))
    builder.row(InlineKeyboardButton(
        text=BTN_BACK,
        callback_data=f"admin_promo_detail_{promo_id}",
    ))

    await callback.message.edit_text(
        "\u26a0\ufe0f Уверены? Промокод будет удалён безвозвратно.",
        reply_markup=builder.as_markup(),
    )


@router.callback_query(F.data.startswith("admin_promo_edit_days_"))
async def cb_admin_promo_edit_days(callback: CallbackQuery, state: FSMContext) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer()

    promo_id = int(callback.data.split("_")[-1])
    await state.set_state(AdminEditPromoState.waiting_for_days)
    await state.update_data(edit_promo_id=promo_id)

    await callback.message.edit_text(
        "\U0001f4c5 Введите новое количество дней:",
        reply_markup=_get_back_only_keyboard(),
    )


@router.message(AdminEditPromoState.waiting_for_days)
async def msg_promo_edit_days(message: Message, state: FSMContext, session: AsyncSession) -> None:
    if not _is_admin(message.from_user.id):
        return

    try:
        days = int(message.text.strip())
        if days <= 0:
            raise ValueError
    except (ValueError, TypeError):
        await message.answer("\u26a0\ufe0f Введите целое число больше 0:")
        return

    data = await state.get_data()
    promo_id = data.get("edit_promo_id")
    await state.clear()

    if promo_id is None:
        await message.answer("\u26a0\ufe0f Ошибка.", reply_markup=_get_admin_keyboard())
        return

    await update_promo_code(promo_id=promo_id, plan_days=days, session=session)
    await session.commit()
    await message.answer(
        f"\u2705 Дни обновлены: {days}",
        reply_markup=_get_admin_keyboard(),
    )


@router.callback_query(F.data.startswith("admin_promo_edit_limit_"))
async def cb_admin_promo_edit_limit(callback: CallbackQuery, state: FSMContext) -> None:
    if not _is_admin(callback.from_user.id):
        await callback.answer("Нет доступа.", show_alert=True)
        return
    await callback.answer()

    promo_id = int(callback.data.split("_")[-1])
    await state.set_state(AdminEditPromoState.waiting_for_limit)
    await state.update_data(edit_promo_id=promo_id)

    await callback.message.edit_text(
        "\U0001f522 Введите новый лимит (0 = безлимитный):",
        reply_markup=_get_back_only_keyboard(),
    )


@router.message(AdminEditPromoState.waiting_for_limit)
async def msg_promo_edit_limit(message: Message, state: FSMContext, session: AsyncSession) -> None:
    if not _is_admin(message.from_user.id):
        return

    try:
        limit_val = int(message.text.strip())
        limit = limit_val if limit_val > 0 else None
    except (ValueError, TypeError):
        await message.answer("\u26a0\ufe0f Введите целое число (0 = безлимитный):")
        return

    data = await state.get_data()
    promo_id = data.get("edit_promo_id")
    await state.clear()

    if promo_id is None:
        await message.answer("\u26a0\ufe0f Ошибка.", reply_markup=_get_admin_keyboard())
        return

    await update_promo_code(promo_id=promo_id, usage_limit=limit, session=session)
    await session.commit()

    limit_text = str(limit) if limit else "безлимитный"
    await message.answer(
        f"\u2705 Лимит обновлён: {limit_text}",
        reply_markup=_get_admin_keyboard(),
    )


def _get_back_only_keyboard() -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    builder.button(text=BTN_BACK, callback_data="back_to_menu")
    return builder.as_markup()


def _get_confirm_keyboard() -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    builder.button(text="\u2705 Отправить", callback_data="broadcast_send")
    builder.button(text="\u274c Отмена", callback_data="broadcast_cancel")
    return builder.as_markup()