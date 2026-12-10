import asyncio
import logging
import time
from collections import OrderedDict
from contextlib import asynccontextmanager

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramRetryAfter
from aiogram.types import FSInputFile

from .config import Settings
from .downloader import DownloadError, Downloader
from .models import AdmissionError, Job
from .storage import Store

logger = logging.getLogger(__name__)


def short_text(value: str, units: int = 600) -> str:
    return value.encode("utf-16-le", errors="replace")[:units * 2].decode("utf-16-le", errors="ignore")


class JobService:
    def __init__(self, settings: Settings, store: Store, downloader: Downloader, bot: Bot):
        self.settings, self.store, self.downloader, self.bot = settings, store, downloader, bot
        self._wake = asyncio.Event()
        self._workers: list[asyncio.Task] = []
        self._uploads = asyncio.Semaphore(1)
        self._inspecting: set[int] = set()
        self._request_times: OrderedDict[int, float] = OrderedDict()

    def allow_request(self, user_id: int) -> None:
        if self.settings.allowed_user_ids and user_id not in self.settings.allowed_user_ids:
            raise AdmissionError("Доступ к этому боту ограничен.")
        now = time.monotonic()
        previous = self._request_times.get(user_id)
        if previous is not None and now - previous < self.settings.request_interval:
            raise AdmissionError("Подожди несколько секунд перед следующим запросом.")
        self._request_times[user_id] = now
        self._request_times.move_to_end(user_id)
        while len(self._request_times) > 10_000:
            self._request_times.popitem(last=False)

    @asynccontextmanager
    async def inspection_slot(self, user_id: int):
        if user_id in self._inspecting:
            raise AdmissionError("Предыдущая ссылка ещё обрабатывается.")
        if len(self._inspecting) >= self.settings.metadata_concurrency:
            raise AdmissionError("Сейчас обрабатываются другие ссылки. Попробуй чуть позже.")
        self.store.can_accept(user_id, self.settings.queue_capacity, self.settings.request_interval)
        self._inspecting.add(user_id)
        try:
            yield
        finally:
            self._inspecting.discard(user_id)

    def submit(self, **kwargs) -> Job:
        if self.settings.allowed_user_ids and kwargs["user_id"] not in self.settings.allowed_user_ids:
            raise AdmissionError("Доступ к этому боту ограничен.")
        job = self.store.enqueue(capacity=self.settings.queue_capacity, interval=self.settings.request_interval, **kwargs)
        self._wake.set()
        return job

    def start(self) -> None:
        if any(not worker.done() for worker in self._workers):
            return
        self._workers = [asyncio.create_task(self._worker(), name=f"download-worker-{i}") for i in range(self.settings.workers)]

    async def stop(self) -> None:
        for worker in self._workers:
            worker.cancel()
        await asyncio.gather(*self._workers, return_exceptions=True)
        self._workers.clear()

    async def status(self, job: Job, text: str) -> None:
        try:
            if job.message_id is not None:
                await self.bot.edit_message_text(text, chat_id=job.chat_id, message_id=job.message_id)
        except Exception:
            logger.info("Status unavailable job=%s", job.id)

    async def _worker(self) -> None:
        while True:
            job = self.store.claim()
            if job is None:
                # Re-check after clearing to avoid a lost wakeup when submit()
                # runs between the first claim and the clear operation.
                self._wake.clear()
                job = self.store.claim()
            if job is not None:
                try:
                    await self._run_job(job)
                except asyncio.CancelledError:
                    self.store.finish(job.id, error="interrupted")
                    raise
                except Exception as error:
                    self.store.finish(job.id, error="internal")
                    logger.error("Worker failed job=%s type=%s", job.id, type(error).__name__)
                continue
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=30)
            except TimeoutError:
                self.store.cleanup()

    async def _send(self, job: Job, artifact) -> None:
        caption = f"{short_text(artifact.title)}\n{artifact.size / 1_000_000:.1f} МБ"
        kwargs = dict(chat_id=job.chat_id, caption=caption, request_timeout=self.settings.upload_timeout)
        path = FSInputFile(artifact.path, filename=artifact.path.name)
        if artifact.kind == "audio":
            await self.bot.send_audio(audio=path, title=short_text(artifact.title, 100), **kwargs)
        elif artifact.kind == "video":
            try:
                await self.bot.send_video(video=path, supports_streaming=True, **kwargs)
            except TelegramBadRequest as error:
                message = error.message.lower()
                if "video" not in message or not any(word in message for word in ("invalid", "wrong", "failed to process")):
                    raise
                await self.bot.send_document(document=FSInputFile(artifact.path), **kwargs)
        else:
            await self.bot.send_document(document=path, **kwargs)

    async def _run_job(self, job: Job) -> None:
        logger.info("Download started job=%s user=%s quality=%s", job.id, job.user_id, job.quality)
        try:
            await self.status(job, "Скачиваю…")
            async with self.downloader.download(job.url, job.quality) as artifact:
                async with self._uploads:
                    await self.status(job, "Отправляю файл…")
                    try:
                        await self._send(job, artifact)
                    except TelegramRetryAfter as error:
                        if error.retry_after > 60:
                            raise
                        await asyncio.sleep(error.retry_after)
                        await self._send(job, artifact)
                self.store.finish(job.id)
                await self.status(job, "Готово.")
                logger.info("Delivered job=%s bytes=%s", job.id, artifact.size)
        except DownloadError as error:
            self.store.finish(job.id, error="download")
            await self.status(job, error.public_message)
            logger.warning("Download failed job=%s type=%s", job.id, type(error).__name__)
        except TelegramAPIError as error:
            self.store.finish(job.id, error="delivery")
            await self.status(job, "Не удалось подтвердить отправку. Проверь чат перед повторной попыткой.")
            logger.warning("Delivery failed job=%s type=%s", job.id, type(error).__name__)
        except asyncio.CancelledError:
            raise
        except Exception as error:
            self.store.finish(job.id, error="internal")
            await self.status(job, f"Не удалось обработать видео. Можно отправить ссылку ещё раз. Код: {job.id}")
            logger.error("Job failed job=%s type=%s", job.id, type(error).__name__)
