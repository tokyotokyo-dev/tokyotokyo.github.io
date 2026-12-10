import asyncio
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from urllib.parse import parse_qs, urlsplit

from aiogram.client.default import DefaultBotProperties
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError
from aiogram.methods import EditMessageText
from aiogram.types import Message

from video_bot.config import Settings
from video_bot.downloader import DownloadError
from video_bot.handlers import INLINE_QUALITIES, build_router
from video_bot.models import MediaInfo
from video_bot.service import JobService
from video_bot.storage import Store


URL = "https://www.youtube.com/watch?v=test-video"
TITLE = '<b>Title & friends</b> *stars* _under_ [link](https://example.com) > "quote"'
DUMMY_TOKEN = "123456789:" + "A" * 32


class HandlerTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.settings = Settings(
            token=DUMMY_TOKEN,
            downloads_dir=Path(temporary.name),
            database_path=Path(":memory:"),
            request_interval=0,
            metadata_concurrency=1,
            queue_capacity=2,
        )
        self.store = Store(":memory:")
        self.addCleanup(self.store.close)
        self.bot = SimpleNamespace(
            default=DefaultBotProperties(),
            send_video=AsyncMock(), send_audio=AsyncMock(), send_document=AsyncMock(),
            edit_message_text=AsyncMock(),
        )
        self.downloader = SimpleNamespace(
            inspect=AsyncMock(return_value=MediaInfo(TITLE, (1080, 720, 360), 30)),
            download=MagicMock(side_effect=AssertionError("Handlers must only enqueue downloads")),
        )
        self.jobs = JobService(self.settings, self.store, self.downloader, self.bot)
        self.router = build_router(self.settings, self.store, self.downloader, self.jobs, "test_video_bot")
        self.sequence = 0

    def configure(self, **changes):
        self.settings = replace(self.settings, **changes)
        self.jobs.settings = self.settings
        self.router = build_router(self.settings, self.store, self.downloader, self.jobs, "test_video_bot")

    def handler(self, observer, name):
        return next(
            item.callback for item in self.router.observers[observer].handlers
            if item.callback.__name__ == name
        )

    def message(self, text=URL, user_id=1, chat_id=None, chat_type="private"):
        self.sequence += 1
        message = MagicMock(spec=Message)
        message.text = text
        message.message_id = self.sequence
        message.from_user = SimpleNamespace(id=user_id) if user_id is not None else None
        message.chat = SimpleNamespace(id=user_id if chat_id is None else chat_id, type=chat_type)
        status = MagicMock(spec=Message)
        status.message_id = 1000 + self.sequence
        status.chat = message.chat
        status.edit_text = AsyncMock()
        message.answer = AsyncMock(return_value=status)
        message.edit_text = AsyncMock()
        return message, status

    def callback(self, token, quality="720", user_id=1, chat_id=None, callback_id=None):
        message, _ = self.message(user_id=user_id, chat_id=chat_id)
        return SimpleNamespace(
            id=callback_id or f"callback-{self.sequence}",
            data=f"q:{token}:{quality}",
            from_user=SimpleNamespace(id=user_id), message=message, answer=AsyncMock(),
        )

    def inline_query(self, user_id=1, text=URL):
        return SimpleNamespace(
            query=text, from_user=SimpleNamespace(id=user_id), answer=AsyncMock(),
        )

    def selection(self, user_id=1, chat_id=None, shared=False):
        return self.store.add_selection(
            URL, user_id, ("best", "720", "audio"), 300,
            chat_id=user_id if chat_id is None else chat_id, shared=shared,
        )

    def records(self):
        return self.store.db.execute("SELECT * FROM jobs ORDER BY rowid").fetchall()

    def choices(self, status):
        markup = status.edit_text.await_args.kwargs["reply_markup"]
        return [button for row in markup.inline_keyboard for button in row]

    async def test_link_shows_offered_qualities_and_does_not_enqueue(self):
        message, status = self.message()
        await self.handler("message", "link")(message)
        self.downloader.inspect.assert_awaited_once_with(URL)
        buttons = self.choices(status)
        self.assertEqual([button.callback_data.rsplit(":", 1)[1] for button in buttons],
                         ["best", "1080", "720", "360", "audio"])
        token = buttons[0].callback_data.split(":")[1]
        selection = self.store.get_selection(token)
        self.assertEqual((selection.url, selection.owner_id, selection.chat_id), (URL, 1, 1))
        self.assertEqual(self.records(), [])
        self.downloader.download.assert_not_called()

    async def test_title_with_markup_symbols_is_rendered_as_plain_text(self):
        message, status = self.message()
        await self.handler("message", "link")(message)
        args, kwargs = status.edit_text.await_args
        self.assertEqual(args[0], TITLE + "\nВыбери качество:")
        self.assertIsNone(kwargs.get("parse_mode", self.bot.default.parse_mode))
        self.assertFalse(kwargs.get("entities"))

    async def test_audio_only_metadata_still_offers_audio(self):
        self.downloader.inspect.return_value = MediaInfo("Audio <&> _title_", (), 30)
        message, status = self.message()
        await self.handler("message", "link")(message)
        self.assertIn("audio", [button.callback_data.rsplit(":", 1)[1] for button in self.choices(status)])

    async def test_quality_callback_creates_one_job_and_repeated_clicks_are_rejected(self):
        selection = self.selection()
        query = self.callback(selection.id, callback_id="same-callback")
        await self.handler("callback_query", "quality")(query)
        query.answer.assert_awaited_once_with("Задание принято.")
        self.assertEqual(len(self.records()), 1)
        self.assertEqual(self.records()[0]["quality"], "720")
        self.assertTrue(self.store.get_selection(selection.id).consumed)

        query.answer.reset_mock()
        await self.handler("callback_query", "quality")(query)
        self.assertTrue(query.answer.await_args.kwargs["show_alert"])
        another = self.callback(selection.id, callback_id="different-callback")
        await self.handler("callback_query", "quality")(another)
        self.assertTrue(another.answer.await_args.kwargs["show_alert"])
        self.assertEqual(len(self.records()), 1)
        self.downloader.inspect.assert_not_awaited()
        self.downloader.download.assert_not_called()

    async def test_foreign_user_and_foreign_chat_cannot_consume_selection(self):
        selection = self.selection()
        for user_id, chat_id in ((2, 1), (1, 2)):
            with self.subTest(user_id=user_id, chat_id=chat_id):
                query = self.callback(selection.id, user_id=user_id, chat_id=chat_id)
                await self.handler("callback_query", "quality")(query)
                self.assertTrue(query.answer.await_args.kwargs["show_alert"])
                self.assertEqual(self.records(), [])
                self.assertFalse(self.store.get_selection(selection.id).consumed)
        owner = self.callback(selection.id)
        await self.handler("callback_query", "quality")(owner)
        self.assertEqual(len(self.records()), 1)

    async def test_expired_callback_is_rejected_even_before_cleanup_runs(self):
        selection = self.selection()
        self.store.db.execute("UPDATE selections SET expires_at=0 WHERE id=?", (selection.id,))
        query = self.callback(selection.id)
        await self.handler("callback_query", "quality")(query)
        self.assertTrue(query.answer.await_args.kwargs["show_alert"])
        self.assertIn("истекло", query.answer.await_args.args[0])
        self.assertEqual(self.records(), [])

    async def test_unoffered_and_malformed_quality_are_rejected_without_consuming_selection(self):
        selection = self.selection()
        for choice in ("1080", "../../720", "720;echo", "", "123456"):
            with self.subTest(choice=choice):
                query = self.callback(selection.id, quality=choice)
                await self.handler("callback_query", "quality")(query)
                self.assertTrue(query.answer.await_args.kwargs["show_alert"])
                self.assertEqual(self.records(), [])
                self.assertFalse(self.store.get_selection(selection.id).consumed)

    async def test_inaccessible_callback_message_is_rejected(self):
        query = self.callback(self.selection().id)
        query.message = SimpleNamespace(chat=SimpleNamespace(id=1), message_id=1)
        await self.handler("callback_query", "quality")(query)
        query.answer.assert_awaited_once_with("Некорректный запрос.", show_alert=True)
        self.assertEqual(self.records(), [])

    async def test_inline_creates_deep_links_but_only_start_enqueues(self):
        query = self.inline_query()
        await self.handler("inline_query", "inline")(query)
        self.assertEqual(self.records(), [])
        self.downloader.inspect.assert_not_awaited()
        self.downloader.download.assert_not_called()
        self.assertEqual(self.router.observers["chosen_inline_result"].handlers, [])

        results = query.answer.await_args.args[0]
        self.assertEqual(len(results), len(INLINE_QUALITIES))
        self.assertEqual(query.answer.await_args.kwargs["cache_time"], 0)
        self.assertTrue(query.answer.await_args.kwargs["is_personal"])
        payloads = []
        for result, quality in zip(results, INLINE_QUALITIES):
            self.assertEqual(result.input_message_content.message_text, URL)
            link = result.reply_markup.inline_keyboard[0][0].url
            parsed = urlsplit(link)
            self.assertEqual((parsed.scheme, parsed.netloc, parsed.path),
                             ("https", "t.me", "/test_video_bot"))
            payload = parse_qs(parsed.query)["start"][0]
            self.assertLessEqual(len(payload.encode("ascii")), 64)
            self.assertTrue(payload.endswith("_" + quality))
            payloads.append(payload)

        message, status = self.message(text="/start " + payloads[-1], user_id=2)
        await self.handler("message", "start")(message)
        record, = self.records()
        self.assertEqual((record["user_id"], record["chat_id"], record["quality"]), (2, 2, "audio"))
        self.assertEqual(record["message_id"], status.message_id)
        self.downloader.inspect.assert_not_awaited()
        self.downloader.download.assert_not_called()

    async def test_repeated_start_update_does_not_duplicate_shared_inline_job(self):
        selection = self.selection(shared=True)
        message, _ = self.message(text=f"/start dl_{selection.id}_720")
        start = self.handler("message", "start")
        await start(message)
        await start(message)
        self.assertEqual(len(self.records()), 1)
        self.assertFalse(self.store.get_selection(selection.id).consumed)

    async def test_expired_start_link_does_not_create_job(self):
        selection = self.selection(shared=True)
        self.store.db.execute("UPDATE selections SET expires_at=0 WHERE id=?", (selection.id,))
        message, status = self.message(text=f"/start dl_{selection.id}_720")
        await self.handler("message", "start")(message)
        self.assertEqual(self.records(), [])
        self.assertIn("истекло", status.edit_text.await_args.args[0])

    async def test_start_link_in_group_is_rejected(self):
        selection = self.selection(shared=True)
        message, _ = self.message(text=f"/start dl_{selection.id}_720", chat_id=-100, chat_type="group")
        await self.handler("message", "start")(message)
        self.assertEqual(self.records(), [])
        self.assertIn("личном чате", message.answer.await_args.args[0])

    async def test_malformed_start_payload_is_rejected(self):
        message, _ = self.message(text="/start dl_not-a-valid-token_720")
        await self.handler("message", "start")(message)
        self.assertEqual(self.records(), [])
        self.downloader.inspect.assert_not_awaited()

    async def test_regular_start_and_help_do_not_enqueue(self):
        for text, name in (("/start", "start"), ("/help", "help_message")):
            with self.subTest(text=text):
                message, _ = self.message(text=text)
                await self.handler("message", name)(message)
                message.answer.assert_awaited_once()
        self.assertEqual(self.records(), [])
        self.downloader.inspect.assert_not_awaited()

    async def test_invalid_link_and_inline_query_never_inspect_or_enqueue(self):
        for text in ("hello", "https://evil.example/video", URL + " https://youtu.be/other"):
            with self.subTest(text=text):
                message, _ = self.message(text=text)
                await self.handler("message", "link")(message)
                message.answer.assert_awaited_once()
                query = self.inline_query(text=text)
                await self.handler("inline_query", "inline")(query)
                self.assertEqual(query.answer.await_args.args[0], [])
        self.assertEqual(self.records(), [])
        self.downloader.inspect.assert_not_awaited()

    async def test_metadata_error_releases_slot_for_same_user_and_other_users(self):
        self.downloader.inspect.side_effect = [DownloadError("Test metadata failure"), MediaInfo(TITLE, (720,), 30)]
        message, status = self.message()
        await self.handler("message", "link")(message)
        status.edit_text.assert_awaited_once_with("Test metadata failure")
        self.assertFalse(self.jobs._inspecting)
        self.assertEqual(self.store.db.execute("SELECT COUNT(*) FROM selections").fetchone()[0], 0)
        next_message, next_status = self.message()
        await self.handler("message", "link")(next_message)
        self.assertTrue(self.choices(next_status))
        self.assertFalse(self.jobs._inspecting)

    async def test_status_creation_error_releases_metadata_slot(self):
        message, _ = self.message()
        message.answer.side_effect = TelegramNetworkError(
            method=EditMessageText(text="status", chat_id=1, message_id=1), message="Test network failure",
        )
        with self.assertRaises(TelegramNetworkError):
            await self.handler("message", "link")(message)
        self.assertFalse(self.jobs._inspecting)
        self.downloader.inspect.assert_not_awaited()

    async def test_metadata_cancellation_releases_slot_and_creates_no_selection(self):
        entered = asyncio.Event()

        async def inspect(url):
            entered.set()
            await asyncio.Event().wait()

        self.downloader.inspect.side_effect = inspect
        message, _ = self.message()
        task = asyncio.create_task(self.handler("message", "link")(message))
        self.addAsyncCleanup(self.cancel_task, task)
        await asyncio.wait_for(entered.wait(), 2)
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
        self.assertFalse(self.jobs._inspecting)
        self.assertEqual(self.store.db.execute("SELECT COUNT(*) FROM selections").fetchone()[0], 0)

    async def test_per_user_and_total_queue_limits_reject_metadata_before_network_work(self):
        self.configure(queue_capacity=1)
        selection = self.selection()
        self.jobs.submit(token=selection.id, quality="720", user_id=1, chat_id=1,
                         message_id=1, request_key="queued-job")
        for user_id in (1, 2):
            with self.subTest(user_id=user_id):
                message, _ = self.message(user_id=user_id)
                await self.handler("message", "link")(message)
                message.answer.assert_awaited_once()
        self.downloader.inspect.assert_not_awaited()
        self.assertFalse(self.jobs._inspecting)

    async def test_disallowed_user_cannot_use_message_callback_start_or_inline(self):
        self.configure(allowed_user_ids=frozenset({1}))
        message, _ = self.message(user_id=2)
        await self.handler("message", "link")(message)
        message.answer.assert_awaited_once()
        selection = self.selection(user_id=2, shared=True)
        query = self.callback(selection.id, user_id=2)
        await self.handler("callback_query", "quality")(query)
        self.assertTrue(query.answer.await_args.kwargs["show_alert"])
        start, _ = self.message(user_id=2, text=f"/start dl_{selection.id}_720")
        await self.handler("message", "start")(start)
        inline = self.inline_query(user_id=2)
        await self.handler("inline_query", "inline")(inline)
        self.assertEqual(inline.answer.await_args.args[0], [])
        self.assertEqual(self.records(), [])
        self.downloader.inspect.assert_not_awaited()

    async def test_missing_message_author_does_not_inspect(self):
        message, _ = self.message(user_id=None, chat_id=1)
        await self.handler("message", "link")(message)
        self.downloader.inspect.assert_not_awaited()
        self.assertEqual(self.records(), [])

    async def test_safe_edit_failure_for_expired_start_is_contained(self):
        selection = self.selection(shared=True)
        self.store.db.execute("UPDATE selections SET expires_at=0 WHERE id=?", (selection.id,))
        message, status = self.message(text=f"/start dl_{selection.id}_720")
        status.edit_text.side_effect = TelegramBadRequest(
            method=EditMessageText(text="status", chat_id=1, message_id=1),
            message="Bad Request: message to edit not found",
        )
        await self.handler("message", "start")(message)
        self.assertEqual(self.records(), [])

    @staticmethod
    async def cancel_task(task):
        if not task.done():
            task.cancel()
        await asyncio.gather(task, return_exceptions=True)


if __name__ == "__main__":
    unittest.main()
