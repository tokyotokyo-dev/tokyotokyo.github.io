import argparse
import asyncio
import logging
import shutil
from pathlib import Path

from aiogram import Bot, Dispatcher
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.client.telegram import TelegramAPIServer

from .config import ConfigurationError, Settings, load_settings
from .downloader import Downloader
from .handlers import build_router
from .lock import InstanceLock
from .logging_setup import configure_logging
from .service import JobService
from .storage import Store

logger = logging.getLogger(__name__)


async def run(settings: Settings) -> None:
    settings.prepare()
    lock = InstanceLock(settings.database_path.with_suffix(".lock"))
    store = None
    session = None
    jobs = None
    try:
        store = Store(settings.database_path)
        interrupted = store.recover()
        store.cleanup()
        if interrupted:
            logger.warning("Interrupted jobs marked failed count=%s", interrupted)
        for folder in settings.downloads_dir.glob("job-*"):
            if folder.is_dir() and not folder.is_symlink():
                shutil.rmtree(folder)

        session_options = {"timeout": settings.upload_timeout}
        if settings.local_api:
            session_options["api"] = TelegramAPIServer.from_base(settings.api_base_url, is_local=True)
        session = AiohttpSession(**session_options)
        bot = Bot(settings.token, session=session)
        me = await bot.get_me()
        if not me.username:
            raise RuntimeError("Telegram не вернул имя бота.")
        downloader = Downloader(settings)
        jobs = JobService(settings, store, downloader, bot)
        dispatcher = Dispatcher()
        dispatcher.include_router(build_router(settings, store, downloader, jobs, me.username))
        await bot.delete_webhook(drop_pending_updates=False)
        jobs.start()
        logger.info("Bot started mode=%s workers=%s", "local" if settings.local_api else "cloud", settings.workers)
        await dispatcher.start_polling(
            bot,
            allowed_updates=dispatcher.resolve_used_update_types(),
            close_bot_session=False,
            tasks_concurrency_limit=settings.metadata_concurrency + 8,
        )
    finally:
        try:
            if jobs is not None:
                await jobs.stop()
        finally:
            try:
                if session is not None:
                    await session.close()
            finally:
                try:
                    if store is not None:
                        store.close()
                finally:
                    lock.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Telegram video downloader")
    parser.add_argument("--env-file", type=Path, help="Путь к .env (по умолчанию рядом с main.py)")
    parser.add_argument("--check", action="store_true", help="Проверить настройки и FFmpeg без подключения к Telegram")
    args = parser.parse_args()
    try:
        settings = load_settings(args.env_file)
        configure_logging(settings.token, settings.log_level)
        if args.check:
            settings.prepare()
            print("Настройки и системные зависимости проверены. Telegram не подключался.")
            return
        asyncio.run(run(settings))
    except (ConfigurationError, RuntimeError) as error:
        parser.exit(2, f"{error}\n")
    except KeyboardInterrupt:
        pass
    except Exception as error:
        logger.error("Startup failed type=%s", type(error).__name__)
        parser.exit(1, "Не удалось запустить бота. Проверь доступ к Bot API и настройки.\n")
