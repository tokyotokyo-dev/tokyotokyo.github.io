from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup

from config import CHANNEL_URL


def build_start_keyboard() -> InlineKeyboardMarkup:
    buttons = [[
        InlineKeyboardButton(text="Чекер TikTok 👀", callback_data="check:tiktok", style="primary"),
        InlineKeyboardButton(text="Чекер YouTube 🔴", callback_data="check:youtube", style="danger"),
    ]]
    if CHANNEL_URL:
        buttons.append([InlineKeyboardButton(text="Наш канал 📢", url=CHANNEL_URL)])
    return InlineKeyboardMarkup(inline_keyboard=buttons)


def build_back_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="⬅️ Назад в меню", callback_data="menu:back")],
        ]
    )


def build_admin_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="📊 Статистика", callback_data="admin:stats")],
            [InlineKeyboardButton(text="📢 Рассылка", callback_data="admin:broadcast")],
        ]
    )


def build_stats_keyboard(username: str, page: int = 0, total_videos: int = 0, per_page: int = 5) -> InlineKeyboardMarkup:
    total_pages = max(1, (total_videos + per_page - 1) // per_page) if total_videos else 1
    buttons = [
        [
            InlineKeyboardButton(text="🔄 Обновить", callback_data=f"upd:{username}"),
            InlineKeyboardButton(text="Доп. Инфа ℹ️", callback_data=f"info:{username}"),
        ],
    ]
    if total_pages > 1:
        nav = []
        if page > 0:
            nav.append(InlineKeyboardButton(text="◀️ Назад", callback_data=f"vidpage:{username}:{page - 1}"))
        nav.append(InlineKeyboardButton(text=f"{page + 1}/{total_pages}", callback_data="noop"))
        if page < total_pages - 1:
            nav.append(InlineKeyboardButton(text="Далее ▶️", callback_data=f"vidpage:{username}:{page + 1}"))
        buttons.append(nav)
    return InlineKeyboardMarkup(inline_keyboard=buttons)


def build_info_keyboard(username: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="⬅️ Статистика", callback_data=f"main:{username}"),
                InlineKeyboardButton(text="Обновить 🔄", callback_data=f"upd:{username}"),
            ]
        ]
    )


def build_yt_stats_keyboard(channel: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="🔄 Обновить", callback_data=f"yt_upd:{channel}"),
                InlineKeyboardButton(text="Доп. Инфа ℹ️", callback_data=f"yt_info:{channel}"),
            ]
        ]
    )


def build_yt_info_keyboard(channel: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="⬅️ Статистика", callback_data=f"yt_main:{channel}"),
                InlineKeyboardButton(text="Обновить 🔄", callback_data=f"yt_upd:{channel}"),
            ]
        ]
    )


def build_yt_vid_stats_keyboard(video_id: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="🔄 Обновить", callback_data=f"yt_vid_upd:{video_id}"),
                InlineKeyboardButton(text="Доп. Инфа ℹ️", callback_data=f"yt_vid_info:{video_id}"),
            ]
        ]
    )


def build_yt_vid_info_keyboard(video_id: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="⬅️ Статистика", callback_data=f"yt_vid_main:{video_id}"),
                InlineKeyboardButton(text="Обновить 🔄", callback_data=f"yt_vid_upd:{video_id}"),
            ]
        ]
    )
