import asyncio
import logging
import sys

import aiohttp
from aiogram import Bot, Dispatcher

import models  # noqa: F401
from config import settings, get_admin_ids
from database import init_db
from handlers import main_router
from middleware import DatabaseMiddleware

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    stream=sys.stdout,
)


def _build_bot_kwargs() -> dict:
    kwargs = {"token": settings.BOT_TOKEN}
    if settings.PROXY_URL:
        connector = aiohttp.TCPConnector(limit=50)
        session = aiohttp.ClientSession(
            connector=connector,
            proxy=settings.PROXY_URL,
        )
        kwargs["session"] = session
        logging.info("Bot using proxy: %s", settings.PROXY_URL)
    return kwargs


async def main() -> None:
    await init_db()

    logging.info("ADMIN_IDS loaded: %s", get_admin_ids())

    bot = Bot(**_build_bot_kwargs())
    dp = Dispatcher()
    dp.update.middleware(DatabaseMiddleware())
    dp.include_router(main_router)

    @dp.errors()
    async def on_error(exception: Exception) -> bool:
        logging.exception("Unhandled error: %s", exception)
        return True

    try:
        await dp.start_polling(bot)
    finally:
        await bot.session.close()


if __name__ == "__main__":
    asyncio.run(main())