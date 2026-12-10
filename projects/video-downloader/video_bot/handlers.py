import logging
import re
from urllib.parse import quote

from aiogram import F, Router
from aiogram.exceptions import TelegramAPIError
from aiogram.filters import Command, CommandStart
from aiogram.types import (
    CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, InlineQuery,
    InlineQueryResultArticle, InlineQueryResultsButton, InputTextMessageContent, Message,
)

from .config import Settings
from .downloader import DownloadError, Downloader
from .models import AdmissionError
from .service import JobService, short_text
from .storage import Store
from .urls import InvalidURL, extract_url

logger = logging.getLogger(__name__)
INLINE_QUALITIES = ("best", "1080", "720", "480", "360", "audio")


def quality_label(quality: str) -> str:
    return {"best": "Максимальное", "audio": "Только аудио"}.get(quality, f"{quality}p")


def build_router(settings: Settings, store: Store, downloader: Downloader, jobs: JobService, username: str) -> Router:
    router = Router(name="video-download")

    def allowed(user_id: int) -> bool:
        return not settings.allowed_user_ids or user_id in settings.allowed_user_ids

    async def safe_edit(message: Message, text: str, **kwargs) -> None:
        try:
            await message.edit_text(text, **kwargs)
        except Exception:
            logger.info("Status edit unavailable")

    @router.message(CommandStart())
    async def start(message: Message) -> None:
        if not message.from_user or not allowed(message.from_user.id):
            await message.answer("Доступ к этому боту ограничен.")
            return
        args = (message.text or "").split(maxsplit=1)
        if len(args) == 2 and args[1].startswith("dl_"):
            match = re.fullmatch(r"dl_([A-Za-z0-9_-]{12})_(best|audio|[0-9]{2,5})", args[1])
            if not match or message.chat.type != "private":
                await message.answer("Открой ссылку на скачивание в личном чате с ботом.")
                return
            token, quality = match.groups()
            status = await message.answer("В очереди…")
            try:
                jobs.submit(token=token, quality=quality, user_id=message.from_user.id,
                            chat_id=message.chat.id, message_id=status.message_id,
                            request_key=f"start:{message.chat.id}:{message.message_id}")
            except AdmissionError as error:
                await safe_edit(status, str(error))
            return
        await message.answer(
            "Отправь ссылку на видео — я предложу качество или аудио.\n"
            f"Лимит файла: {settings.max_file_size_bytes / 1_000_000:g} МБ.\n\n"
            f"Inline: @{username} ссылка. Выбери вариант и нажми «Скачать»; файл придёт в личный чат."
        )

    @router.message(Command("help"))
    async def help_message(message: Message) -> None:
        await start(message)

    @router.message(F.text & ~F.text.startswith("/"))
    async def link(message: Message) -> None:
        if not message.from_user:
            return
        status = None
        try:
            url = extract_url(message.text or "", settings.allowed_hosts)
            async with jobs.inspection_slot(message.from_user.id):
                jobs.allow_request(message.from_user.id)
                status = await message.answer("Получаю информацию о видео…")
                info = await downloader.inspect(url)
            qualities = ("best",) + tuple(str(height) for height in info.heights[:16]) + ("audio",)
            selection = store.add_selection(url, message.from_user.id, qualities,
                                            settings.selection_ttl, chat_id=message.chat.id)
            buttons = [
                InlineKeyboardButton(text=quality_label(q), callback_data=f"q:{selection.id}:{q}")
                for q in qualities
            ]
            markup = InlineKeyboardMarkup(inline_keyboard=[buttons[i:i + 2] for i in range(0, len(buttons), 2)])
            await status.edit_text(f"{short_text(info.title, 1000)}\nВыбери качество:",
                                   reply_markup=markup)
        except (InvalidURL, AdmissionError) as error:
            if status:
                await safe_edit(status, str(error))
            else:
                await message.answer(str(error))
        except DownloadError as error:
            if status:
                await safe_edit(status, error.public_message)
            else:
                await message.answer(error.public_message)

    @router.callback_query(F.data.startswith("q:"))
    async def quality(query: CallbackQuery) -> None:
        match = re.fullmatch(r"q:([A-Za-z0-9_-]{12}):(best|audio|[0-9]{2,5})", query.data or "")
        if not match or not isinstance(query.message, Message):
            await query.answer("Некорректный запрос.", show_alert=True)
            return
        token, choice = match.groups()
        try:
            jobs.submit(token=token, quality=choice, user_id=query.from_user.id,
                        chat_id=query.message.chat.id, message_id=query.message.message_id,
                        request_key=f"callback:{query.id}")
        except AdmissionError as error:
            await query.answer(str(error), show_alert=True)
            return
        await query.answer("Задание принято.")

    @router.inline_query()
    async def inline(query: InlineQuery) -> None:
        try:
            url = extract_url(query.query, settings.allowed_hosts)
            jobs.allow_request(query.from_user.id)
            selection = store.add_selection(url, query.from_user.id, INLINE_QUALITIES,
                                            settings.selection_ttl, shared=True)
        except (InvalidURL, AdmissionError):
            await query.answer([], cache_time=0, is_personal=True,
                               button=InlineQueryResultsButton(text="Открыть бота", start_parameter="help"))
            return

        results = []
        for quality in INLINE_QUALITIES:
            payload = f"dl_{selection.id}_{quality}"
            results.append(InlineQueryResultArticle(
                id=f"{selection.id}_{quality}",
                title=quality_label(quality),
                description="Скачать в личном чате",
                input_message_content=InputTextMessageContent(message_text=url),
                reply_markup=InlineKeyboardMarkup(inline_keyboard=[[
                    InlineKeyboardButton(text=f"Скачать · {quality_label(quality)}",
                                         url=f"https://t.me/{quote(username)}?start={payload}")
                ]]),
            ))
        # Cache must never outlive the server-side selection.
        await query.answer(results, cache_time=0, is_personal=True,
                           button=InlineQueryResultsButton(text="Открыть бота", start_parameter="help"))

    @router.errors()
    async def errors(event) -> bool:
        logger.error("Update failed type=%s", type(event.exception).__name__)
        message = event.update.message
        if message:
            try:
                await message.answer("Не удалось обработать запрос. Попробуй ещё раз.")
            except Exception:
                pass
        elif event.update.callback_query:
            try:
                await event.update.callback_query.answer("Не удалось обработать запрос.", show_alert=True)
            except Exception:
                pass
        return True

    return router
