import asyncio
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "projects" / "progrev"))

import config
import main
from actions import TelegramActions
from database import Database
from orchestrator import WarmerOrchestrator
from pyrogram.enums import ChatType
from pyrogram.errors import FloodWait


class ConfigurationTests(unittest.TestCase):
    def test_config_imports_and_has_separate_phrases(self):
        self.assertEqual(len(config.RANDOM_PHRASES), 3)
        with self.assertRaisesRegex(ValueError, "API_ID"):
            main.validate_configuration()

    def test_proxy_optional_empty_invalid_and_password_colon(self):
        self.assertIsNone(main.parse_proxy(None))
        self.assertIsNone(main.parse_proxy(" "))
        self.assertEqual(main.parse_proxy("host:1080")["port"], 1080)
        self.assertEqual(main.parse_proxy("host:1080:user:pass:word")["password"], "pass:word")
        for value in ("host", "host:0", "host:65536", "host:bad", "host:80:user", "host:80:user:"):
            with self.assertRaises(ValueError):
                main.parse_proxy(value)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "proxies.txt"
            self.assertEqual(main.load_proxies(path), [])
            path.write_text("\ufeff# optional\n\n", encoding="utf-8")
            self.assertEqual(main.load_proxies(path), [])
            path.write_text("host:1080:u:p\n", encoding="utf-8")
            self.assertEqual(main.load_proxies(path), ["host:1080:u:p"])
            path.write_text("host:wrong:private:password", encoding="utf-8")
            with self.assertRaises(ValueError) as failure:
                main.load_proxies(path)
            self.assertNotIn("private", str(failure.exception))

    def test_configuration_validation(self):
        with patch.object(config, "API_ID", 12345), patch.object(config, "API_HASH", "a" * 32), patch.object(main, "load_proxies", return_value=[]):
            main.validate_configuration()
            with patch.object(config, "RANDOM_PHRASES", []):
                with self.assertRaisesRegex(ValueError, "RANDOM_PHRASES"):
                    main.validate_configuration()

    def test_normal_overnight_and_disabled_night_ranges(self):
        with patch.object(config, "NIGHT_START", 1), patch.object(config, "NIGHT_END", 8):
            self.assertTrue(main.is_night(1))
            self.assertTrue(main.is_night(7))
            self.assertFalse(main.is_night(8))
        with patch.object(config, "NIGHT_START", 22), patch.object(config, "NIGHT_END", 6):
            self.assertTrue(main.is_night(23))
            self.assertTrue(main.is_night(0))
            self.assertFalse(main.is_night(12))
        with patch.object(config, "NIGHT_START", 0), patch.object(config, "NIGHT_END", 0):
            self.assertFalse(any(main.is_night(hour) for hour in range(24)))


class ActionTests(unittest.IsolatedAsyncioTestCase):
    async def test_search_iterates_messages_filters_enum_and_joins_username(self):
        group = SimpleNamespace(id=-1001, type=ChatType.SUPERGROUP, username="example_group", title="Example")
        channel = SimpleNamespace(id=-1002, type=ChatType.CHANNEL, username="channel")
        private = SimpleNamespace(id=-1003, type=ChatType.SUPERGROUP, username=None)

        async def search(query, limit):
            for chat in (group, group, channel, private, None):
                yield SimpleNamespace(chat=chat)

        client = SimpleNamespace(search_global=search, join_chat=AsyncMock(return_value=group))
        actions = TelegramActions(client)
        self.assertEqual(len(await actions._search_chats("example")), 1)
        self.assertEqual(await actions.join_random_chat("example"), (-1001, "Example"))
        client.join_chat.assert_awaited_once_with("example_group")

    async def test_floodwait_retries_after_requested_delay_and_other_errors_surface(self):
        actions = TelegramActions(None)
        request = AsyncMock(side_effect=[FloodWait(3), "ok"])
        with patch("actions.asyncio.sleep", new_callable=AsyncMock) as sleep:
            self.assertEqual(await actions.safe_execute(request), "ok")
            sleep.assert_awaited_once_with(3)
        with self.assertRaisesRegex(RuntimeError, "failed"):
            await actions.safe_execute(AsyncMock(side_effect=RuntimeError("failed")))

    async def test_history_and_reaction_use_retry_wrapper(self):
        async def history(chat_id, limit):
            yield SimpleNamespace(text=None, id=1)
            yield SimpleNamespace(text="message", id=2)

        client = SimpleNamespace(get_chat_history=history, send_reaction=AsyncMock())
        await TelegramActions(client).send_reaction(-1001)
        self.assertEqual(client.send_reaction.await_args.args[:2], (-1001, 2))


class PlanTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.db = Database(":memory:")
        self.db.add_account("account", None)
        self.addCleanup(self.db.close)
        self.orch = WarmerOrchestrator(None, self.db, "account")
        self.orch.jitter = AsyncMock()
        self.orch.actions = SimpleNamespace(
            join_random_chat=AsyncMock(return_value=(-1001, "Example")),
            simulate_reading=AsyncMock(), send_reaction=AsyncMock(),
            send_random_msg=AsyncMock(), visit_profile=AsyncMock(),
        )

    async def test_progress_persists_and_same_day_is_not_repeated(self):
        self.assertTrue(await self.orch.run_daily_plan())
        self.assertEqual(self.db.get_account("account")[2], 2)
        self.assertTrue(self.db.has_run_today("account"))
        self.assertFalse(await self.orch.run_daily_plan())
        self.orch.actions.join_random_chat.assert_awaited_once()
        self.db.add_account("account", "new-proxy")
        self.assertEqual(self.db.get_account("account")[2], 2)
        self.assertEqual(self.db.get_account("account")[1], "new-proxy")

    async def test_day_seven_repeats_without_advancing_past_seven(self):
        self.db.conn.execute("UPDATE accounts SET current_day = 7, last_activity = NULL")
        self.db.add_chat("account", -1001, "Example")
        self.assertTrue(await self.orch.run_daily_plan())
        self.assertEqual(self.db.get_account("account")[2], 7)
        self.orch.actions.send_random_msg.assert_awaited_once_with(-1001)

    async def test_no_result_and_failure_do_not_mark_plan_completed(self):
        self.orch.actions.join_random_chat.return_value = (None, None)
        self.assertFalse(await self.orch.run_daily_plan())
        self.assertEqual(self.db.get_account("account")[2], 1)
        self.assertFalse(self.db.has_run_today("account"))
        self.orch.actions.join_random_chat.return_value = (-1001, "Example")
        self.orch.actions.send_reaction.side_effect = RuntimeError("failed")
        with self.assertRaises(RuntimeError):
            await self.orch.run_daily_plan()
        self.assertFalse(self.db.has_run_today("account"))

    async def test_client_uses_sessions_directory_and_is_closed(self):
        client = SimpleNamespace(start=AsyncMock(), stop=AsyncMock(), disconnect=AsyncMock(), is_connected=True)
        with patch.object(main, "Client", return_value=client) as factory, patch.object(main, "is_night", return_value=False), patch.object(main.asyncio, "sleep", new_callable=AsyncMock), patch.object(main, "WarmerOrchestrator", return_value=SimpleNamespace(run_daily_plan=AsyncMock(return_value=True))):
            self.assertEqual(await main.process_account("account", None, self.db), "Completed")
            self.assertEqual(factory.call_args.kwargs["workdir"], str(main.SESSIONS_DIR))
            self.assertIsNone(factory.call_args.kwargs["proxy"])
            client.stop.assert_awaited_once()

    async def test_scheduler_handles_missing_proxies_and_arbitrary_working_directory(self):
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            (directory / "account.session").touch()
            with patch.object(main, "SESSIONS_DIR", directory), patch.object(main, "load_proxies", return_value=[]), patch.object(main, "process_account", new_callable=AsyncMock, return_value="Completed") as process:
                await main.scheduler_job(self.db)
                process.assert_awaited_once_with("account", None, self.db)


if __name__ == "__main__":
    unittest.main(verbosity=2)
