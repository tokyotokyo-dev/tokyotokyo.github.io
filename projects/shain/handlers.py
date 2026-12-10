import asyncio
import html

from aiogram import F, Router
from aiogram.exceptions import TelegramBadRequest
from aiogram.filters import Command
from aiogram.types import CallbackQuery, Message

from config import ADMIN_IDS, BOT_NAME, CHANNEL_URL
from database import add_user, get_all_user_ids, get_user_count
from keyboards import (
    build_admin_keyboard,
    build_back_keyboard,
    build_info_keyboard,
    build_start_keyboard,
    build_stats_keyboard,
    build_yt_info_keyboard,
    build_yt_stats_keyboard,
    build_yt_vid_info_keyboard,
    build_yt_vid_stats_keyboard,
)
from formatters import (
    format_info_text,
    format_main_stats,
    format_yt_info_text,
    format_yt_main_stats,
    format_yt_vid_info_text,
    format_yt_vid_main_stats,
)
from tiktok import fetch_tiktok_data
from youtube import fetch_youtube_data, fetch_youtube_video_data
from utils import extract_usernames, extract_youtube_channels, extract_youtube_videos

router = Router(name="tiktok_checker")
broadcast_state: dict[int, bool] = {}
checker_modes: dict[int, str] = {}

TIKTOK_PROMPT = (
    "📱 <b>Чекер TikTok</b>\n"
    "Отправьте @username или ссылку на профиль TikTok, чтобы получить доступные публичные данные:\n"
    "• 👁 Просмотры, ❤️ лайки, 💬 комментарии\n"
    "• 📹 Информация о видео\n"
    "• 🌍 Регион и язык аккаунта\n"
    "• 📅 Дата регистрации\n"
    "• 📉 Сравнение просмотров последних видео (эвристика, не статус TikTok)\n\n"
    "Можно отправить несколько имён или ссылок TikTok."
)

YOUTUBE_PROMPT = (
    "📺 <b>Парсер YouTube каналов</b>\n\n"
    "Отправьте @handle или ссылку на канал либо видео YouTube, чтобы получить доступные публичные данные:\n"
    "• 📈 Подписчики, 👁 Просмотры, 📹 Количество видео\n"
    "• 🌍 Страна канала\n"
    "• 🎬 Статистика отдельных видео (лайки, комментарии, теги)\n\n"
    "Можно отправить несколько ссылок на каналы или видео. Для @handle сначала выберите YouTube."
)


async def _safe_edit(callback: CallbackQuery, text: str, **kwargs) -> None:
    msg = callback.message
    if msg.photo or msg.video or msg.animation or msg.document:
        await msg.delete()
        await msg.answer(text, **kwargs)
        return
    try:
        await msg.edit_text(text, **kwargs)
    except Exception:
        pass


async def _safe_answer(callback: CallbackQuery) -> None:
    try:
        await callback.answer()
    except TelegramBadRequest:
        pass


async def _run_broadcast(message: Message, bot) -> None:
    if not broadcast_state.pop(message.from_user.id, None):
        return
    users = get_all_user_ids()
    success = 0
    fail = 0

    for uid in users:
        try:
            if message.photo:
                await bot.send_photo(uid, message.photo[-1].file_id, caption=html.escape(message.caption or ""))
            else:
                await bot.send_message(uid, html.escape(message.text or message.caption or ""))
            success += 1
        except Exception:
            fail += 1
        await asyncio.sleep(0.05)

    await message.answer(
        f"📢 <b>Рассылка завершена</b>\n\n✅ Успешно: {success}\n❌ Ошибок: {fail}"
    )


@router.message(Command("start"))
async def cmd_start(message: Message) -> None:
    checker_modes.pop(message.from_user.id, None)
    add_user(
        message.from_user.id,
        message.from_user.username,
        message.from_user.first_name,
        message.from_user.last_name,
    )
    caption = f"Добро пожаловать в Checker | {html.escape(BOT_NAME)}! 💜"
    await message.answer(caption, reply_markup=build_start_keyboard())


@router.message(Command("admin"))
async def cmd_admin(message: Message) -> None:
    if message.from_user.id not in ADMIN_IDS:
        return
    await message.answer("🔐 <b>Админ-панель</b>", reply_markup=build_admin_keyboard())


@router.message(Command("cancel"))
async def cmd_cancel(message: Message) -> None:
    if not broadcast_state.pop(message.from_user.id, None):
        return
    await message.answer("❌ Рассылка отменена.")


@router.message(F.photo)
async def handle_photo(message: Message, bot) -> None:
    if message.from_user.id not in broadcast_state:
        return
    await _run_broadcast(message, bot)


@router.message(F.text)
async def handle_message(message: Message, bot) -> None:
    add_user(
        message.from_user.id,
        message.from_user.username,
        message.from_user.first_name,
        message.from_user.last_name,
    )

    if message.from_user.id in broadcast_state:
        await _run_broadcast(message, bot)
        return

    text = message.text or ""

    if text == "Чекер TikTok 👀":
        checker_modes[message.from_user.id] = "tiktok"
        await message.answer(TIKTOK_PROMPT, reply_markup=build_back_keyboard())
        return

    if text == "Чекер YouTube 🔴":
        checker_modes[message.from_user.id] = "youtube"
        await message.answer(YOUTUBE_PROMPT, reply_markup=build_back_keyboard())
        return

    if text == "Наш канал 📢":
        await message.answer(f"📢 Наш канал: {html.escape(CHANNEL_URL)}" if CHANNEL_URL else "Ссылка на канал не настроена.")
        return

    mode = checker_modes.get(message.from_user.id)
    usernames = extract_usernames(text, include_bare=mode != "youtube")
    youtube_channels = extract_youtube_channels(text, include_bare=mode == "youtube")
    youtube_videos = extract_youtube_videos(text)
    usernames = [u for u in usernames if u not in youtube_channels]

    if not usernames and not youtube_channels and not youtube_videos:
        await message.answer(
            "❌ Не удалось найти юзернеймы.\nОтправь <b>@username</b>, <b>tiktok.com/@username</b> или <b>youtube.com/@handle</b>",
        )
        return

    for username in usernames:
        processing_msg = await message.answer("🔄 Обработка аккаунта(ов)...")
        data = await fetch_tiktok_data(username)

        if data is None:
            await processing_msg.edit_text(
                f"⚠️ Не удалось получить данные для @{username}.\nПопробуйте позже.",
        )
            await asyncio.sleep(0.5)
            continue

        text_result = format_main_stats(data, page=0)
        keyboard = build_stats_keyboard(username, 0, len(data.get("videos", [])))
        await processing_msg.edit_text(text_result, reply_markup=keyboard)
        await asyncio.sleep(0.5)

    for channel in youtube_channels:
        processing_msg = await message.answer("🔄 Обработка канала(ов)...")
        data = await fetch_youtube_data(channel)

        if data is None:
            await processing_msg.edit_text(
                f"⚠️ Не удалось получить данные для {channel}.\nПопробуйте позже.",
            )
            await asyncio.sleep(0.5)
            continue

        text_result = format_yt_main_stats(data)
        keyboard = build_yt_stats_keyboard(channel)
        await processing_msg.edit_text(text_result, reply_markup=keyboard)
        await asyncio.sleep(0.5)

    for video_id in youtube_videos:
        processing_msg = await message.answer("🔄 Обработка видео...")
        data = await fetch_youtube_video_data(video_id)

        if data is None:
            await processing_msg.edit_text(
                f"⚠️ Не удалось получить данные для видео {video_id}.\nПопробуйте позже.",
            )
            await asyncio.sleep(0.5)
            continue

        text_result = format_yt_vid_main_stats(data)
        keyboard = build_yt_vid_stats_keyboard(video_id)
        await processing_msg.edit_text(text_result, reply_markup=keyboard)
        await asyncio.sleep(0.5)


@router.callback_query(F.data.startswith("main:"))
async def show_main_stats(callback: CallbackQuery) -> None:
    username = callback.data.split(":", 1)[1]
    data = await fetch_tiktok_data(username)

    if data is None:
        await _safe_edit(callback,
            f"⚠️ Не удалось получить данные для @{username}.",
        )
        await _safe_answer(callback)
        return

    text = format_main_stats(data, page=0)
    keyboard = build_stats_keyboard(username, 0, len(data.get("videos", [])))
    await _safe_edit(callback, text, reply_markup=keyboard)
    await _safe_answer(callback)


@router.callback_query(F.data.startswith("info:"))
async def show_more_info(callback: CallbackQuery) -> None:
    username = callback.data.split(":", 1)[1]
    data = await fetch_tiktok_data(username)

    if data is None:
        await _safe_edit(callback,
            f"⚠️ Не удалось получить данные для @{username}.",
        )
        await _safe_answer(callback)
        return

    text = format_info_text(data)
    keyboard = build_info_keyboard(username)
    await _safe_edit(callback, text, reply_markup=keyboard)
    await _safe_answer(callback)


@router.callback_query(F.data.startswith("upd:"))
async def update_stats(callback: CallbackQuery) -> None:
    username = callback.data.split(":", 1)[1]
    await _safe_edit(callback, "🔄 Обновление...")
    await _safe_answer(callback)

    data = await fetch_tiktok_data(username)

    if data is None:
        await _safe_edit(callback,
            f"⚠️ Не удалось получить данные для @{username}.",
        )
        return

    text = format_main_stats(data, page=0)
    keyboard = build_stats_keyboard(username, 0, len(data.get("videos", [])))
    await _safe_edit(callback, text, reply_markup=keyboard)


@router.callback_query(F.data.startswith("vidpage:"))
async def video_page(callback: CallbackQuery) -> None:
    parts = callback.data.split(":")
    username = parts[1]
    page = int(parts[2]) if len(parts) > 2 else 0
    data = await fetch_tiktok_data(username)

    if data is None:
        await _safe_edit(callback,
            f"⚠️ Не удалось получить данные для @{username}.",
        )
        await _safe_answer(callback)
        return

    text = format_main_stats(data, page=page)
    keyboard = build_stats_keyboard(username, page, len(data.get("videos", [])))
    await _safe_edit(callback, text, reply_markup=keyboard)
    await _safe_answer(callback)


@router.callback_query(F.data == "noop")
async def noop_handler(callback: CallbackQuery) -> None:
    await _safe_answer(callback)


@router.callback_query(F.data == "check:tiktok")
async def check_tiktok_prompt(callback: CallbackQuery) -> None:
    checker_modes[callback.from_user.id] = "tiktok"
    await _safe_edit(callback, TIKTOK_PROMPT, reply_markup=build_back_keyboard())
    await _safe_answer(callback)


@router.callback_query(F.data == "check:youtube")
async def check_youtube_prompt(callback: CallbackQuery) -> None:
    checker_modes[callback.from_user.id] = "youtube"
    await _safe_edit(callback, YOUTUBE_PROMPT, reply_markup=build_back_keyboard())
    await _safe_answer(callback)


@router.callback_query(F.data == "menu:back")
async def menu_back(callback: CallbackQuery) -> None:
    checker_modes.pop(callback.from_user.id, None)
    caption = f"Добро пожаловать в Checker | {html.escape(BOT_NAME)}! 💜"
    await _safe_edit(callback, caption, reply_markup=build_start_keyboard())
    await _safe_answer(callback)


@router.callback_query(F.data.startswith("yt_main:"))
async def yt_show_main_stats(callback: CallbackQuery) -> None:
    channel = callback.data.split(":", 1)[1]
    data = await fetch_youtube_data(channel)

    if data is None:
        await _safe_edit(callback,
            f"⚠️ Не удалось получить данные для {channel}.",
        )
        await _safe_answer(callback)
        return

    text = format_yt_main_stats(data)
    keyboard = build_yt_stats_keyboard(channel)
    await _safe_edit(callback, text, reply_markup=keyboard)
    await _safe_answer(callback)


@router.callback_query(F.data.startswith("yt_info:"))
async def yt_show_more_info(callback: CallbackQuery) -> None:
    channel = callback.data.split(":", 1)[1]
    data = await fetch_youtube_data(channel)

    if data is None:
        await _safe_edit(callback,
            f"⚠️ Не удалось получить данные для {channel}.",
        )
        await _safe_answer(callback)
        return

    text = format_yt_info_text(data)
    keyboard = build_yt_info_keyboard(channel)
    await _safe_edit(callback, text, reply_markup=keyboard)
    await _safe_answer(callback)


@router.callback_query(F.data.startswith("yt_upd:"))
async def yt_update_stats(callback: CallbackQuery) -> None:
    channel = callback.data.split(":", 1)[1]
    await _safe_edit(callback, "🔄 Обновление...")
    await _safe_answer(callback)

    data = await fetch_youtube_data(channel)

    if data is None:
        await _safe_edit(callback,
            f"⚠️ Не удалось получить данные для {channel}.",
        )
        return

    text = format_yt_main_stats(data)
    keyboard = build_yt_stats_keyboard(channel)
    await _safe_edit(callback, text, reply_markup=keyboard)


@router.callback_query(F.data.startswith("yt_vid_main:"))
async def yt_vid_show_main_stats(callback: CallbackQuery) -> None:
    video_id = callback.data.split(":", 1)[1]
    data = await fetch_youtube_video_data(video_id)

    if data is None:
        await _safe_edit(callback,
            f"⚠️ Не удалось получить данные для видео {video_id}.",
        )
        await _safe_answer(callback)
        return

    text = format_yt_vid_main_stats(data)
    keyboard = build_yt_vid_stats_keyboard(video_id)
    await _safe_edit(callback, text, reply_markup=keyboard)
    await _safe_answer(callback)


@router.callback_query(F.data.startswith("yt_vid_info:"))
async def yt_vid_show_more_info(callback: CallbackQuery) -> None:
    video_id = callback.data.split(":", 1)[1]
    data = await fetch_youtube_video_data(video_id)

    if data is None:
        await _safe_edit(callback,
            f"⚠️ Не удалось получить данные для видео {video_id}.",
        )
        await _safe_answer(callback)
        return

    text = format_yt_vid_info_text(data)
    keyboard = build_yt_vid_info_keyboard(video_id)
    await _safe_edit(callback, text, reply_markup=keyboard)
    await _safe_answer(callback)


@router.callback_query(F.data.startswith("yt_vid_upd:"))
async def yt_vid_update_stats(callback: CallbackQuery) -> None:
    video_id = callback.data.split(":", 1)[1]
    await _safe_edit(callback, "🔄 Обновление...")
    await _safe_answer(callback)

    data = await fetch_youtube_video_data(video_id)

    if data is None:
        await _safe_edit(callback,
            f"⚠️ Не удалось получить данные для видео {video_id}.",
        )
        return

    text = format_yt_vid_main_stats(data)
    keyboard = build_yt_vid_stats_keyboard(video_id)
    await _safe_edit(callback, text, reply_markup=keyboard)


@router.callback_query(F.data == "admin:stats")
async def admin_stats(callback: CallbackQuery) -> None:
    if callback.from_user.id not in ADMIN_IDS:
        await callback.answer("Нет доступа", show_alert=True)
        return

    count = get_user_count()
    await _safe_edit(callback,
        f"📊 <b>Статистика бота</b>\n\n👥 Пользователей: <b>{count}</b>",
        reply_markup=build_admin_keyboard(),
    )
    await _safe_answer(callback)


@router.callback_query(F.data == "admin:broadcast")
async def admin_broadcast_prompt(callback: CallbackQuery) -> None:
    if callback.from_user.id not in ADMIN_IDS:
        await callback.answer("Нет доступа", show_alert=True)
        return

    broadcast_state[callback.from_user.id] = True
    await _safe_edit(callback,
        "📢 <b>Рассылка</b>\n\nОтправьте фото с подписью или просто текст.\n/cancel — отмена.",
        reply_markup=build_admin_keyboard(),
    )
    await _safe_answer(callback)
