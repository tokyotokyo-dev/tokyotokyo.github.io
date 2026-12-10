from aiogram import Router, F
from aiogram.types import Message
from aiogram.filters import CommandStart, CommandObject
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from db_utils import get_or_create_user, get_user_language
from keyboards import get_main_menu
from texts import t


router = Router()


@router.message(CommandStart(deep_link=True))
async def cmd_start_deep_link(message: Message, command: CommandObject, session: AsyncSession) -> None:
    referrer_telegram_id = None
    raw_arg = command.args
    if raw_arg:
        try:
            referrer_telegram_id = int(raw_arg.strip())
        except (ValueError, TypeError):
            pass
    if referrer_telegram_id == message.from_user.id:
        referrer_telegram_id = None

    await get_or_create_user(
        telegram_id=message.from_user.id,
        username=message.from_user.username,
        referrer_telegram_id=referrer_telegram_id,
        session=session,
    )

    lang = await get_user_language(message.from_user.id, session=session)
    text = t("main_menu", lang).format(
        vpn_link=settings.VPN_INSTRUCTION_LINK,
        how_to_link=settings.HOW_TO_USE_LINK,
    )
    await message.answer(text, reply_markup=get_main_menu(lang), parse_mode="HTML")


@router.message(CommandStart(deep_link=False))
async def cmd_start(message: Message, session: AsyncSession) -> None:
    await get_or_create_user(
        telegram_id=message.from_user.id,
        username=message.from_user.username,
        referrer_telegram_id=None,
        session=session,
    )

    lang = await get_user_language(message.from_user.id, session=session)
    text = t("main_menu", lang).format(
        vpn_link=settings.VPN_INSTRUCTION_LINK,
        how_to_link=settings.HOW_TO_USE_LINK,
    )
    await message.answer(text, reply_markup=get_main_menu(lang), parse_mode="HTML")