import asyncio
import tempfile
import unittest
from contextlib import asynccontextmanager
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from aiogram.client.default import DefaultBotProperties
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError, TelegramRetryAfter
from aiogram.methods import EditMessageText, SendVideo
from aiogram.types import FSInputFile

from video_bot.config import Settings
from video_bot.downloader import DownloadError
from video_bot.models import AdmissionError, DownloadArtifact
from video_bot.service import JobService, short_text
from video_bot.storage import Store


URL = "https://www.youtube.com/watch?v=test-video"
TITLE = '<b>Title & friends</b> *stars* _under_ [link](https://example.com) > "quote"'
DUMMY_TOKEN = "123456789:" + "A" * 32


class FakeDownloader:
    def __init__(self, root):
        self.root = root
        self.kind = "video"
        self.title = TITLE
        self.failure = None
        self.hold = None
        self.entered = asyncio.Event()
        self.exited = asyncio.Event()
        self.calls = []
        self.paths = []
        self.active = 0
        self.max_active = 0
        self.inspect = AsyncMock()

    @asynccontextmanager
    async def download(self, url, quality):
        self.calls.append((url, quality))
        suffix = ".mp3" if self.kind == "audio" else ".mp4"
        path = self.root / f"artifact-{len(self.calls)}{suffix}"
        path.write_bytes(b"fake-media")
        self.paths.append(path)
        self.active += 1
        self.max_active = max(self.max_active, self.active)
        self.entered.set()
        try:
            if self.hold is not None:
                await self.hold.wait()
            if self.failure is not None:
                raise self.failure
            yield DownloadArtifact(path, self.kind, self.title, 10, path.stat().st_size)
        finally:
            path.unlink(missing_ok=True)
            self.active -= 1
            self.exited.set()


class JobServiceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.settings = Settings(
            token=DUMMY_TOKEN,
            downloads_dir=self.root,
            database_path=Path(":memory:"),
            request_interval=0,
            workers=1,
            queue_capacity=3,
            metadata_concurrency=2,
        )
        self.store = Store(":memory:")
        self.addCleanup(self.store.close)
        self.downloader = FakeDownloader(self.root)
        self.bot = SimpleNamespace(
            default=DefaultBotProperties(),
            edit_message_text=AsyncMock(),
            send_video=AsyncMock(),
            send_audio=AsyncMock(),
            send_document=AsyncMock(),
        )
        self.jobs = JobService(self.settings, self.store, self.downloader, self.bot)
        self.addAsyncCleanup(self.jobs.stop)
        self.sequence = 0

    def configure(self, **changes):
        self.settings = replace(self.settings, **changes)
        self.jobs.settings = self.settings

    def selection(self, user_id=1, chat_id=None, **kwargs):
        return self.store.add_selection(
            URL, user_id, ("best", "720", "audio"), 300,
            chat_id=user_id if chat_id is None else chat_id, **kwargs,
        )

    def submit(self, user_id=1, selection=None, **kwargs):
        self.sequence += 1
        selection = selection or self.selection(user_id)
        arguments = dict(
            token=selection.id, quality="720", user_id=user_id,
            chat_id=user_id, message_id=100 + self.sequence,
            request_key=f"request-{self.sequence}",
        )
        arguments.update(kwargs)
        return self.jobs.submit(**arguments)

    def record(self, job):
        return self.store.db.execute("SELECT * FROM jobs WHERE id=?", (job.id,)).fetchone()

    async def run_claimed(self, **kwargs):
        queued = self.submit(**kwargs)
        job = self.store.claim()
        self.assertEqual(job.id, queued.id)
        await self.jobs._run_job(job)
        return job

    async def wait_finished(self, job):
        async def wait():
            while self.record(job)["state"] in {"queued", "running"}:
                workers = self.jobs._workers
                if workers and all(worker.done() for worker in workers):
                    self.fail("All workers exited while a job was still queued or running")
                await asyncio.sleep(0)
        await asyncio.wait_for(wait(), timeout=2)

    def assert_cleaned(self):
        self.assertEqual(self.downloader.active, 0)
        self.assertTrue(self.downloader.paths)
        self.assertTrue(all(not path.exists() for path in self.downloader.paths))

    async def test_submit_consumes_personal_selection_and_wakes_workers(self):
        selection = self.selection()
        job = self.submit(selection=selection)
        self.assertEqual((job.url, job.quality, job.state), (URL, "720", "queued"))
        self.assertTrue(self.store.get_selection(selection.id).consumed)
        self.assertTrue(self.jobs._wake.is_set())
        self.assertEqual(self.record(job)["state"], "queued")

    async def test_repeated_selection_and_request_key_do_not_add_jobs(self):
        selection = self.selection()
        job = self.submit(selection=selection, request_key="same-update")
        for token, key in ((selection.id, "another-update"), (self.selection().id, "same-update")):
            with self.subTest(key=key):
                with self.assertRaises(AdmissionError):
                    self.submit(token=token, request_key=key)
        self.assertEqual(self.store.db.execute("SELECT COUNT(*) FROM jobs").fetchone()[0], 1)
        self.assertEqual(self.record(job)["state"], "queued")

    async def test_foreign_user_chat_expired_selection_and_unoffered_quality_are_rejected(self):
        selection = self.selection()
        expired = self.selection()
        self.store.db.execute("UPDATE selections SET expires_at=0 WHERE id=?", (expired.id,))
        for arguments in (
            {"selection": selection, "user_id": 2},
            {"selection": selection, "chat_id": 2},
            {"selection": expired},
            {"selection": selection, "quality": "1080"},
        ):
            with self.subTest(arguments=arguments):
                with self.assertRaises(AdmissionError):
                    self.submit(**arguments)
        self.assertFalse(self.store.get_selection(selection.id).consumed)
        self.assertEqual(self.store.db.execute("SELECT COUNT(*) FROM jobs").fetchone()[0], 0)

    async def test_shared_selection_creates_independent_jobs_for_other_users(self):
        selection = self.selection(shared=True)
        first = self.submit(user_id=2, selection=selection)
        second = self.submit(user_id=3, selection=selection, quality="audio")
        self.assertNotEqual(first.id, second.id)
        self.assertFalse(self.store.get_selection(selection.id).consumed)

    async def test_queued_and_running_jobs_enforce_one_job_per_user(self):
        first = self.submit()
        selection = self.selection()
        for state in ("queued", "running"):
            with self.subTest(state=state):
                if state == "running":
                    self.assertEqual(self.store.claim().id, first.id)
                with self.assertRaises(AdmissionError):
                    self.submit(selection=selection)
                self.assertFalse(self.store.get_selection(selection.id).consumed)
        self.store.finish(first.id, error="download")
        self.assertEqual(self.submit(selection=selection).state, "queued")

    async def test_total_capacity_counts_running_jobs_and_releases_after_failure(self):
        self.configure(queue_capacity=2)
        first = self.submit(user_id=1)
        self.submit(user_id=2)
        self.store.claim()
        selection = self.selection(user_id=3)
        with self.assertRaises(AdmissionError):
            self.submit(user_id=3, selection=selection)
        self.assertFalse(self.store.get_selection(selection.id).consumed)
        self.store.finish(first.id, error="download")
        self.assertEqual(self.submit(user_id=3, selection=selection).state, "queued")

    async def test_allowlist_is_enforced_for_requests_and_submissions(self):
        self.configure(allowed_user_ids=frozenset({1}))
        with self.assertRaises(AdmissionError):
            self.jobs.allow_request(2)
        with self.assertRaises(AdmissionError):
            self.submit(user_id=2)
        self.jobs.allow_request(1)
        self.submit(user_id=1)

    async def test_request_rate_limit_expires_without_sleeping(self):
        self.configure(request_interval=5)
        with patch("video_bot.service.time.monotonic", return_value=100):
            self.jobs.allow_request(1)
        with patch("video_bot.service.time.monotonic", return_value=104.9):
            with self.assertRaises(AdmissionError):
                self.jobs.allow_request(1)
            self.jobs.allow_request(2)
        with patch("video_bot.service.time.monotonic", return_value=105):
            self.jobs.allow_request(1)

    async def test_metadata_slots_enforce_per_user_and_total_limit(self):
        async with self.jobs.inspection_slot(1):
            with self.assertRaises(AdmissionError):
                async with self.jobs.inspection_slot(1):
                    self.fail("A user acquired two metadata slots")
            async with self.jobs.inspection_slot(2):
                with self.assertRaises(AdmissionError):
                    async with self.jobs.inspection_slot(3):
                        self.fail("Metadata concurrency exceeded")
        async with self.jobs.inspection_slot(3):
            pass
        self.assertFalse(self.jobs._inspecting)

    async def test_metadata_slot_releases_after_error(self):
        self.configure(metadata_concurrency=1)
        with self.assertRaises(DownloadError):
            async with self.jobs.inspection_slot(1):
                raise DownloadError("Test metadata failure")
        async with self.jobs.inspection_slot(1):
            pass
        async with self.jobs.inspection_slot(2):
            pass
        self.assertFalse(self.jobs._inspecting)

    async def test_metadata_slot_releases_after_cancellation(self):
        entered = asyncio.Event()

        async def inspect():
            async with self.jobs.inspection_slot(1):
                entered.set()
                await asyncio.Event().wait()

        task = asyncio.create_task(inspect())
        self.addAsyncCleanup(self.cancel_task, task)
        await asyncio.wait_for(entered.wait(), 2)
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
        async with self.jobs.inspection_slot(1):
            pass
        self.assertFalse(self.jobs._inspecting)

    async def test_rejected_metadata_admission_does_not_hold_a_slot(self):
        self.configure(queue_capacity=1, metadata_concurrency=1)
        job = self.submit()
        for user_id in (1, 2):
            with self.subTest(user_id=user_id):
                with self.assertRaises(AdmissionError):
                    async with self.jobs.inspection_slot(user_id):
                        self.fail("Inspection started despite a full queue or active user job")
        self.assertFalse(self.jobs._inspecting)
        self.store.finish(job.id, error="download")
        async with self.jobs.inspection_slot(2):
            pass

    async def test_audio_uses_send_audio_with_plain_title_and_caption(self):
        self.downloader.kind = "audio"
        job = await self.run_claimed(quality="audio")
        self.bot.send_audio.assert_awaited_once()
        kwargs = self.bot.send_audio.await_args.kwargs
        self.assertIsInstance(kwargs["audio"], FSInputFile)
        self.assertEqual(kwargs["title"], TITLE)
        self.assertTrue(kwargs["caption"].startswith(TITLE + "\n"))
        self.assertIsNone(kwargs.get("parse_mode", self.bot.default.parse_mode))
        self.assertFalse(kwargs.get("caption_entities"))
        self.bot.send_video.assert_not_awaited()
        self.bot.send_document.assert_not_awaited()
        self.assertEqual(self.record(job)["state"], "succeeded")
        self.assert_cleaned()

    async def test_video_delivery_preserves_markup_symbols_as_plain_text(self):
        job = await self.run_claimed()
        self.bot.send_video.assert_awaited_once()
        kwargs = self.bot.send_video.await_args.kwargs
        self.assertEqual(kwargs["chat_id"], job.chat_id)
        self.assertEqual(kwargs["request_timeout"], self.settings.upload_timeout)
        self.assertTrue(kwargs["supports_streaming"])
        self.assertTrue(kwargs["caption"].startswith(TITLE + "\n"))
        self.assertIsNone(kwargs.get("parse_mode", self.bot.default.parse_mode))
        self.assertFalse(kwargs.get("caption_entities"))
        self.bot.send_document.assert_not_awaited()
        self.assertEqual(self.record(job)["state"], "succeeded")
        self.assert_cleaned()

    async def test_document_artifact_is_sent_as_document(self):
        self.downloader.kind = "document"
        job = await self.run_claimed()
        self.bot.send_document.assert_awaited_once()
        self.bot.send_video.assert_not_awaited()
        self.bot.send_audio.assert_not_awaited()
        self.assertEqual(self.record(job)["state"], "succeeded")

    async def test_definitive_video_media_bad_request_falls_back_to_document(self):
        self.bot.send_video.side_effect = TelegramBadRequest(
            method=SendVideo(chat_id=1, video="dummy"),
            message="Bad Request: VIDEO_CONTENT_TYPE_INVALID",
        )
        job = await self.run_claimed()
        self.bot.send_video.assert_awaited_once()
        self.bot.send_document.assert_awaited_once()
        self.assertEqual(self.record(job)["state"], "succeeded")
        self.assert_cleaned()

    async def test_unrelated_bad_request_does_not_fall_back(self):
        self.bot.send_video.side_effect = TelegramBadRequest(
            method=SendVideo(chat_id=1, video="dummy"), message="Bad Request: chat not found",
        )
        job = await self.run_claimed()
        self.bot.send_video.assert_awaited_once()
        self.bot.send_document.assert_not_awaited()
        self.assertEqual((self.record(job)["state"], self.record(job)["error"]), ("failed", "delivery"))
        self.assert_cleaned()

    async def test_network_timeout_is_not_retried_or_sent_as_document(self):
        self.bot.send_video.side_effect = TelegramNetworkError(
            method=SendVideo(chat_id=1, video="dummy"), message="Request timeout error",
        )
        job = await self.run_claimed()
        self.bot.send_video.assert_awaited_once()
        self.bot.send_document.assert_not_awaited()
        self.bot.send_audio.assert_not_awaited()
        self.assertEqual((self.record(job)["state"], self.record(job)["error"]), ("failed", "delivery"))
        final_text = self.bot.edit_message_text.await_args.args[0]
        self.assertIn("Проверь чат", final_text)
        self.assert_cleaned()

    async def test_raw_ambiguous_timeout_never_falls_back_or_retries(self):
        self.bot.send_video.side_effect = TimeoutError("Test upload timed out")
        job = await self.run_claimed()
        self.bot.send_video.assert_awaited_once()
        self.bot.send_document.assert_not_awaited()
        self.assertEqual(self.record(job)["state"], "failed")
        self.assert_cleaned()

    async def test_status_edit_failure_after_delivery_keeps_success(self):
        def status(text, **kwargs):
            if text == "Готово.":
                raise TelegramNetworkError(
                    method=EditMessageText(text=text, chat_id=1, message_id=101),
                    message="Request timeout error",
                )

        self.bot.edit_message_text.side_effect = status
        job = await self.run_claimed()
        self.assertEqual((self.record(job)["state"], self.record(job)["error"]), ("succeeded", None))
        self.bot.send_video.assert_awaited_once()
        self.assertEqual(self.bot.edit_message_text.await_args.args[0], "Готово.")
        self.assert_cleaned()

    async def test_missing_status_message_does_not_prevent_delivery(self):
        job = await self.run_claimed(message_id=None)
        self.bot.edit_message_text.assert_not_awaited()
        self.bot.send_video.assert_awaited_once()
        self.assertEqual(self.record(job)["state"], "succeeded")

    async def test_download_error_cleans_artifact_and_releases_queue_limits(self):
        self.configure(queue_capacity=1)
        self.downloader.failure = DownloadError("Test download failed")
        job = await self.run_claimed()
        self.assertEqual((self.record(job)["state"], self.record(job)["error"]), ("failed", "download"))
        self.bot.send_video.assert_not_awaited()
        self.assert_cleaned()
        self.assertEqual(self.submit().state, "queued")

    async def test_delivery_error_releases_upload_per_user_and_total_capacity(self):
        self.configure(queue_capacity=1)
        self.bot.send_video.side_effect = TelegramNetworkError(
            method=SendVideo(chat_id=1, video="dummy"), message="Test network failure",
        )
        await self.run_claimed()
        self.bot.send_video.side_effect = None
        job = await asyncio.wait_for(self.run_claimed(), 2)
        self.assertEqual(self.record(job)["state"], "succeeded")
        self.assertEqual(self.bot.send_video.await_count, 2)
        self.assert_cleaned()

    async def test_retry_after_retries_once_without_downloading_again(self):
        self.bot.send_video.side_effect = [
            TelegramRetryAfter(method=SendVideo(chat_id=1, video="dummy"), message="Flood control", retry_after=1),
            None,
        ]
        with patch("video_bot.service.asyncio.sleep", new_callable=AsyncMock) as delay:
            job = await self.run_claimed()
        delay.assert_awaited_once_with(1)
        self.assertEqual(self.bot.send_video.await_count, 2)
        self.assertEqual(len(self.downloader.calls), 1)
        self.assertEqual(self.record(job)["state"], "succeeded")

    async def test_long_retry_after_is_not_slept_or_retried(self):
        self.bot.send_video.side_effect = TelegramRetryAfter(
            method=SendVideo(chat_id=1, video="dummy"), message="Flood control", retry_after=61,
        )
        with patch("video_bot.service.asyncio.sleep", new_callable=AsyncMock) as delay:
            job = await self.run_claimed()
        delay.assert_not_awaited()
        self.bot.send_video.assert_awaited_once()
        self.bot.send_document.assert_not_awaited()
        self.assertEqual(self.record(job)["error"], "delivery")
        self.assert_cleaned()

    async def test_worker_wakes_for_new_jobs_and_survives_download_failure(self):
        self.jobs.start()
        self.downloader.failure = DownloadError("Test failure")
        first = self.submit()
        await self.wait_finished(first)
        self.assertEqual(self.record(first)["error"], "download")
        self.downloader.failure = None
        second = self.submit()
        await self.wait_finished(second)
        self.assertEqual(self.record(second)["state"], "succeeded")
        self.assertFalse(self.jobs._workers[0].done())
        self.assert_cleaned()

    async def test_worker_survives_unexpected_exception_and_processes_next_job(self):
        first = self.submit(user_id=1)
        second = self.submit(user_id=2)
        real_run = self.jobs._run_job
        attempted = []

        async def run(job):
            attempted.append(job.id)
            if job.id == first.id:
                raise RuntimeError("Test unexpected worker failure")
            await real_run(job)

        with patch.object(self.jobs, "_run_job", new=AsyncMock(side_effect=run)):
            self.jobs.start()
            await self.wait_finished(second)
        self.assertEqual(attempted, [first.id, second.id])
        self.assertEqual(self.record(first)["error"], "internal")
        self.assertEqual(self.record(second)["state"], "succeeded")

    async def test_stop_cancels_download_cleans_files_and_leaves_pending_work_queued(self):
        first = self.submit(user_id=1)
        pending = self.submit(user_id=2)
        self.downloader.hold = asyncio.Event()
        self.jobs.start()
        await asyncio.wait_for(self.downloader.entered.wait(), 2)
        self.assertEqual(self.record(first)["state"], "running")
        await asyncio.wait_for(self.jobs.stop(), 2)
        self.assertEqual((self.record(first)["state"], self.record(first)["error"]), ("failed", "interrupted"))
        self.assertEqual(self.record(pending)["state"], "queued")
        self.bot.send_video.assert_not_awaited()
        self.assertFalse(self.jobs._workers)
        self.assert_cleaned()

    async def test_stop_during_upload_cleans_artifact_and_releases_upload_slot(self):
        entered = asyncio.Event()

        async def uploading(**kwargs):
            entered.set()
            await asyncio.Event().wait()

        self.bot.send_video.side_effect = uploading
        first = self.submit()
        self.jobs.start()
        await asyncio.wait_for(entered.wait(), 2)
        await asyncio.wait_for(self.jobs.stop(), 2)
        self.assertEqual(self.record(first)["error"], "interrupted")
        self.assert_cleaned()
        self.bot.send_video.side_effect = None
        next_job = await asyncio.wait_for(self.run_claimed(), 2)
        self.assertEqual(self.record(next_job)["state"], "succeeded")

    async def test_multiple_workers_do_not_upload_simultaneously(self):
        self.configure(workers=2)
        entered = asyncio.Event()
        release = asyncio.Event()
        active = 0
        maximum = 0

        async def uploading(**kwargs):
            nonlocal active, maximum
            active += 1
            maximum = max(maximum, active)
            entered.set()
            try:
                await release.wait()
            finally:
                active -= 1

        self.bot.send_video.side_effect = uploading
        first = self.submit(user_id=1)
        second = self.submit(user_id=2)
        self.jobs.start()
        await asyncio.wait_for(entered.wait(), 2)
        try:
            self.assertEqual(self.bot.send_video.await_count, 1)
        finally:
            release.set()
        await self.wait_finished(first)
        await self.wait_finished(second)
        self.assertEqual(maximum, 1)
        self.assertEqual(self.bot.send_video.await_count, 2)
        self.assert_cleaned()

    async def test_idle_stop_is_idempotent(self):
        self.jobs.start()
        await asyncio.sleep(0)
        await asyncio.wait_for(self.jobs.stop(), 2)
        await asyncio.wait_for(self.jobs.stop(), 2)
        self.assertEqual(self.jobs._workers, [])

    @staticmethod
    async def cancel_task(task):
        if not task.done():
            task.cancel()
        await asyncio.gather(task, return_exceptions=True)


class ShortTextTests(unittest.TestCase):
    def test_short_text_limits_telegram_utf16_units_without_broken_surrogates(self):
        self.assertEqual(short_text("A😀B", 2), "A")
        self.assertEqual(short_text("A😀B", 3), "A😀")
        value = short_text("😀" * 1000)
        self.assertLessEqual(len(value.encode("utf-16-le")), 1200)
        self.assertNotIn("\ufffd", value)


if __name__ == "__main__":
    unittest.main()
