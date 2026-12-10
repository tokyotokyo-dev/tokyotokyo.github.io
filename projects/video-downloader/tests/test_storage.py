import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from itertools import count
from pathlib import Path
from unittest.mock import patch

from video_bot.models import AdmissionError, Job
from video_bot.storage import Store


class StoreTests(unittest.TestCase):
    NOW = 1_700_000_000.0
    URL = "https://example.invalid/video"
    QUALITIES = ("360", "720", "audio")

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "storage.sqlite3"
        clock_patch = patch("video_bot.storage.time.time", return_value=self.NOW)
        self.clock = clock_patch.start()
        self.addCleanup(clock_patch.stop)
        self.store = self.open_store()
        self.request_numbers = count()

    def open_store(self):
        store = Store(self.path)
        self.addCleanup(store.close)
        return store

    def selection(self, user_id=1, chat_id=100, *, ttl=300, shared=False):
        return self.store.add_selection(
            self.URL, user_id, self.QUALITIES, ttl, chat_id, shared=shared
        )

    def enqueue(
        self, selection, *, user_id=1, chat_id=100, quality="720",
        request_key=None, capacity=10, interval=0, message_id=501
    ):
        if request_key is None:
            request_key = f"request-{next(self.request_numbers)}"
        return self.store.enqueue(
            token=selection.id, quality=quality, user_id=user_id,
            chat_id=chat_id, message_id=message_id, request_key=request_key,
            capacity=capacity, interval=interval
        )

    def job_rows(self):
        return self.store.db.execute("SELECT * FROM jobs ORDER BY rowid").fetchall()

    def assert_unconsumed(self, selection):
        current = self.store.get_selection(selection.id)
        self.assertIsNotNone(current)
        self.assertFalse(current.consumed)

    def test_selection_expires_at_read_time_without_cleanup(self):
        selection = self.selection(ttl=30)
        self.assertEqual(selection, self.store.get_selection(selection.id))
        self.clock.return_value = self.NOW + 29.999
        self.assertIsNotNone(self.store.get_selection(selection.id))
        self.clock.return_value = self.NOW + 30
        self.assertIsNone(self.store.get_selection(selection.id))
        row = self.store.db.execute(
            "SELECT consumed FROM selections WHERE id=?", (selection.id,)
        ).fetchone()
        self.assertIsNotNone(row)
        self.assertEqual(0, row["consumed"])

    def test_expired_selection_cannot_enqueue_without_cleanup(self):
        selection = self.selection(ttl=30)
        self.clock.return_value = self.NOW + 30
        with self.assertRaises(AdmissionError):
            self.enqueue(selection, request_key="expired-request")
        self.assertEqual([], self.job_rows())
        self.assertEqual(
            0, self.store.db.execute(
                "SELECT consumed FROM selections WHERE id=?", (selection.id,)
            ).fetchone()["consumed"]
        )
        fresh = self.selection()
        self.enqueue(fresh, request_key="expired-request")

    def test_missing_selection_does_not_reserve_request_key(self):
        with self.assertRaises(AdmissionError):
            self.store.enqueue(
                token="missing", quality="720", user_id=1, chat_id=100,
                message_id=None, request_key="missing-request", capacity=1,
                interval=0
            )
        self.assertEqual([], self.job_rows())
        self.enqueue(self.selection(), request_key="missing-request")

    def test_other_user_cannot_consume_button_or_reserve_request_key(self):
        selection = self.selection()
        with self.assertRaises(AdmissionError):
            self.enqueue(selection, user_id=2, request_key="button-request")
        self.assert_unconsumed(selection)
        self.assertEqual([], self.job_rows())
        job = self.enqueue(selection, request_key="button-request")
        self.assertEqual(1, job.user_id)
        self.assertTrue(self.store.get_selection(selection.id).consumed)

    def test_private_selection_is_bound_to_chat_as_well_as_user(self):
        selection = self.selection(chat_id=100)
        with self.assertRaises(AdmissionError):
            self.enqueue(selection, chat_id=200, request_key="chat-request")
        self.assert_unconsumed(selection)
        self.assertEqual([], self.job_rows())
        job = self.enqueue(selection, chat_id=100, request_key="chat-request")
        self.assertEqual(100, job.chat_id)

    def test_wrong_quality_does_not_consume_button_or_request_key(self):
        selection = self.selection()
        with self.assertRaises(AdmissionError):
            self.enqueue(selection, quality="1080", request_key="quality-request")
        self.assert_unconsumed(selection)
        self.assertEqual([], self.job_rows())
        job = self.enqueue(selection, quality="audio", request_key="quality-request")
        self.assertEqual("audio", job.quality)

    def test_private_button_is_single_use_even_after_job_finishes(self):
        selection = self.selection()
        job = self.enqueue(selection)
        self.assertEqual(job.id, self.store.claim().id)
        self.store.finish(job.id)
        with self.assertRaises(AdmissionError):
            self.enqueue(selection)
        self.assertEqual(1, len(self.job_rows()))

    def test_request_key_is_idempotent_across_tokens_and_finished_jobs(self):
        first = self.enqueue(self.selection(), request_key="same-request")
        self.assertEqual(first.id, self.store.claim().id)
        self.store.finish(first.id)
        second_selection = self.selection()
        with self.assertRaises(AdmissionError):
            self.enqueue(second_selection, request_key="same-request")
        self.assertEqual(1, len(self.job_rows()))
        self.assert_unconsumed(second_selection)
        second = self.enqueue(second_selection, request_key="new-request")
        self.assertNotEqual(first.id, second.id)

    def test_duplicate_request_cannot_be_replayed_by_another_user(self):
        selection = self.selection(shared=True)
        self.enqueue(selection, request_key="shared-request")
        with self.assertRaises(AdmissionError):
            self.enqueue(selection, user_id=2, chat_id=200, request_key="shared-request")
        self.assertEqual(1, len(self.job_rows()))
        self.assert_unconsumed(selection)
        self.enqueue(selection, user_id=2, chat_id=200, request_key="other-request")

    def test_zero_capacity_rejects_without_consuming_selection(self):
        selection = self.selection()
        with self.assertRaises(AdmissionError):
            self.enqueue(selection, capacity=0, request_key="capacity-request")
        self.assert_unconsumed(selection)
        self.assertEqual([], self.job_rows())
        self.enqueue(selection, capacity=1, request_key="capacity-request")

    def test_capacity_counts_queued_and_running_jobs_and_releases_on_finish(self):
        first = self.enqueue(self.selection(), capacity=2)
        self.enqueue(self.selection(user_id=2), user_id=2, capacity=2)
        self.assertEqual(first.id, self.store.claim().id)
        selection = self.selection(user_id=3)
        with self.assertRaises(AdmissionError):
            self.enqueue(selection, user_id=3, capacity=2, request_key="waiting")
        self.assert_unconsumed(selection)
        self.assertEqual({"queued", "running"}, {row["state"] for row in self.job_rows()})
        self.store.finish(first.id)
        self.enqueue(selection, user_id=3, capacity=2, request_key="waiting")
        self.assertEqual(
            2, sum(row["state"] in ("queued", "running") for row in self.job_rows())
        )

    def test_active_limit_is_per_user_across_chats_in_both_active_states(self):
        first = self.enqueue(self.selection())
        other_chat = self.selection(chat_id=200)
        with self.assertRaises(AdmissionError):
            self.enqueue(other_chat, chat_id=200, request_key="other-chat")
        self.assert_unconsumed(other_chat)
        self.assertEqual(first.id, self.store.claim().id)
        with self.assertRaises(AdmissionError):
            self.enqueue(other_chat, chat_id=200, request_key="other-chat")
        self.assert_unconsumed(other_chat)
        self.store.finish(first.id)
        self.enqueue(other_chat, chat_id=200, request_key="other-chat")

    def test_different_users_in_same_chat_can_have_active_jobs(self):
        first = self.enqueue(self.selection())
        second = self.enqueue(self.selection(user_id=2), user_id=2)
        self.assertNotEqual(first.id, second.id)
        self.assertEqual(2, len(self.job_rows()))

    def test_failed_job_allows_immediate_retry_with_zero_interval(self):
        first = self.enqueue(self.selection(), request_key="first-attempt", interval=0)
        self.assertEqual(first.id, self.store.claim().id)
        self.store.finish(first.id, error="download failed")
        retry = self.enqueue(self.selection(), request_key="retry-attempt", interval=0)
        self.assertNotEqual(first.id, retry.id)
        self.assertEqual((first.url, first.quality), (retry.url, retry.quality))
        self.assertEqual(["failed", "queued"], [row["state"] for row in self.job_rows()])

    def test_failed_request_key_stays_idempotent_without_blocking_new_request(self):
        first = self.enqueue(self.selection(), request_key="failed-request")
        self.assertEqual(first.id, self.store.claim().id)
        self.store.finish(first.id, error="download failed")
        retry_selection = self.selection()
        with self.assertRaises(AdmissionError):
            self.enqueue(retry_selection, request_key="failed-request")
        self.assert_unconsumed(retry_selection)
        self.enqueue(retry_selection, request_key="retry-request")
        self.assertEqual(2, len(self.job_rows()))

    def test_failed_job_allows_retry_at_interval_boundary(self):
        first = self.enqueue(self.selection(), interval=5)
        self.assertEqual(first.id, self.store.claim().id)
        self.store.finish(first.id, error="download failed")
        selection = self.selection()
        self.clock.return_value = self.NOW + 4.999
        with self.assertRaises(AdmissionError):
            self.enqueue(selection, request_key="after-interval", interval=5)
        self.assert_unconsumed(selection)
        self.clock.return_value = self.NOW + 5
        self.enqueue(selection, request_key="after-interval", interval=5)

    def test_shared_inline_token_is_reusable_by_other_users_and_chats(self):
        selection = self.selection(shared=True, chat_id=None)
        self.assertIsNone(selection.owner_id)
        first = self.enqueue(selection)
        second = self.enqueue(selection, user_id=2, chat_id=-200, message_id=None)
        self.assertNotEqual(first.id, second.id)
        self.assertIsNone(second.message_id)
        self.assert_unconsumed(selection)
        with self.assertRaises(AdmissionError):
            self.enqueue(selection, user_id=1, chat_id=300)
        self.assert_unconsumed(selection)
        self.assertEqual(first.id, self.store.claim().id)
        self.store.finish(first.id, error="download failed")
        self.enqueue(selection, user_id=1, chat_id=300)
        self.assert_unconsumed(selection)

    def test_selection_count_is_bounded_per_creator(self):
        other = self.selection(user_id=2)
        for _ in range(35):
            self.selection(user_id=1)
        count_for_creator = self.store.db.execute(
            "SELECT COUNT(*) FROM selections WHERE creator_id=1"
        ).fetchone()[0]
        self.assertEqual(20, count_for_creator)
        self.assertIsNotNone(self.store.get_selection(other.id))

    def test_global_selection_limit_and_expired_capacity_reclamation(self):
        for user_id in range(100):
            for _ in range(20):
                self.selection(user_id=user_id, ttl=30)
        with self.assertRaises(AdmissionError):
            self.selection(user_id=100)
        self.assertEqual(2000, self.store.db.execute("SELECT COUNT(*) FROM selections").fetchone()[0])
        self.clock.return_value = self.NOW + 30
        selection = self.selection(user_id=100)
        self.assertIsNotNone(self.store.get_selection(selection.id))
        self.assertEqual(1, self.store.db.execute("SELECT COUNT(*) FROM selections").fetchone()[0])

    def test_claim_is_fifo_and_empty_claim_releases_transaction(self):
        queued = [
            self.enqueue(self.selection(user_id=user_id), user_id=user_id)
            for user_id in range(1, 4)
        ]
        claimed = [self.store.claim() for _ in queued]
        self.assertEqual([job.id for job in queued], [job.id for job in claimed])
        self.assertTrue(all(job.state == "running" for job in claimed))
        self.assertIsNone(self.store.claim())
        other_store = self.open_store()
        self.assertIsNone(other_store.claim())
        selection = other_store.add_selection(self.URL, 4, self.QUALITIES, 300, 100)
        job = other_store.enqueue(
            token=selection.id, quality="720", user_id=4, chat_id=100,
            message_id=None, request_key="after-empty-claim", capacity=4, interval=0
        )
        self.assertEqual(job.id, self.store.claim().id)

    def test_recovery_fails_running_retains_queued_and_terminal_jobs(self):
        jobs = [
            self.enqueue(self.selection(user_id=user_id), user_id=user_id)
            for user_id in range(1, 5)
        ]
        self.store.finish(self.store.claim().id)
        self.store.finish(self.store.claim().id, error="original failure")
        self.assertEqual(jobs[2].id, self.store.claim().id)
        self.clock.return_value = self.NOW + 20
        self.assertEqual(1, self.store.recover())
        rows = self.job_rows()
        self.assertEqual(
            ["succeeded", "failed", "failed", "queued"],
            [row["state"] for row in rows]
        )
        self.assertEqual("original failure", rows[1]["error"])
        self.assertEqual("interrupted", rows[2]["error"])
        self.assertEqual(self.NOW + 20, rows[2]["updated_at"])
        self.assertEqual(0, self.store.recover())
        self.assertEqual(jobs[3].id, self.store.claim().id)

    def test_selections_and_queued_job_persist_after_connection_reopens(self):
        untouched = self.selection(user_id=2)
        selected = self.selection()
        job = self.enqueue(selected, message_id=None)
        self.store.set_message(job.id, 999)
        self.store.close()
        self.store = self.open_store()
        self.assertEqual(untouched, self.store.get_selection(untouched.id))
        self.assertTrue(self.store.get_selection(selected.id).consumed)
        self.assertEqual(
            Job(job.id, 1, 100, 999, self.URL, "720", "running"),
            self.store.claim()
        )
        self.assertIsNone(self.store.claim())

    def test_failed_state_and_request_dedup_persist_after_connection_reopens(self):
        job = self.enqueue(self.selection(), request_key="persisted-request")
        self.assertEqual(job.id, self.store.claim().id)
        self.store.finish(job.id, error="persisted failure")
        retry = self.selection()
        self.store.close()
        self.store = self.open_store()
        row = self.job_rows()[0]
        self.assertEqual(("failed", "persisted failure"), (row["state"], row["error"]))
        with self.assertRaises(AdmissionError):
            self.enqueue(retry, request_key="persisted-request")
        self.assert_unconsumed(retry)
        self.enqueue(retry, request_key="fresh-request")

    def test_cleanup_removes_old_terminal_jobs_but_preserves_old_active_jobs(self):
        long_lived = self.selection(user_id=99, ttl=14 * 86400)
        expired = self.selection(user_id=100)
        jobs = [
            self.enqueue(self.selection(user_id=user_id), user_id=user_id)
            for user_id in range(1, 5)
        ]
        self.store.finish(self.store.claim().id)
        self.store.finish(self.store.claim().id, error="download failed")
        self.assertEqual(jobs[2].id, self.store.claim().id)
        self.clock.return_value = self.NOW + 7 * 86400 + 1
        self.store.cleanup()
        self.assertEqual(
            [(jobs[2].id, "running"), (jobs[3].id, "queued")],
            [(row["id"], row["state"]) for row in self.job_rows()]
        )
        self.assertIsNotNone(self.store.get_selection(long_lived.id))
        self.assertIsNone(self.store.db.execute(
            "SELECT id FROM selections WHERE id=?", (expired.id,)
        ).fetchone())
        self.assertEqual(jobs[3].id, self.store.claim().id)
        with self.assertRaises(AdmissionError):
            self.store.can_accept(user_id=3, capacity=10, interval=0)

    def test_cleanup_preserves_recent_successful_and_failed_jobs(self):
        for user_id, error in ((1, None), (2, "download failed")):
            job = self.enqueue(self.selection(user_id=user_id), user_id=user_id)
            self.assertEqual(job.id, self.store.claim().id)
            self.store.finish(job.id, error=error)
        self.clock.return_value = self.NOW + 7 * 86400 - 1
        self.store.cleanup()
        self.assertEqual(["succeeded", "failed"], [row["state"] for row in self.job_rows()])
        self.clock.return_value = self.NOW + 7 * 86400 + 1
        self.store.cleanup()
        self.assertEqual([], self.job_rows())

    def test_multiple_connections_claim_each_job_exactly_once(self):
        jobs = [
            self.enqueue(self.selection(user_id=user_id), user_id=user_id, capacity=12)
            for user_id in range(1, 13)
        ]
        barrier = threading.Barrier(4)

        def claim_jobs():
            store = Store(self.path)
            try:
                barrier.wait(timeout=10)
                claimed = []
                while True:
                    job = store.claim()
                    if job is None:
                        return claimed
                    claimed.append(job)
            finally:
                store.close()

        with ThreadPoolExecutor(max_workers=4) as executor:
            futures = [executor.submit(claim_jobs) for _ in range(4)]
            claimed = [job for future in futures for job in future.result(timeout=15)]
        self.assertEqual(len(jobs), len(claimed))
        self.assertEqual({job.id for job in jobs}, {job.id for job in claimed})
        self.assertTrue(all(job.state == "running" for job in claimed))
        self.assertTrue(all(row["state"] == "running" for row in self.job_rows()))
        self.assertIsNone(self.store.claim())

    def concurrent_enqueue(self, selections, users, chats, capacity):
        barrier = threading.Barrier(len(selections))

        def enqueue_one(index):
            store = Store(self.path)
            try:
                barrier.wait(timeout=10)
                try:
                    job = store.enqueue(
                        token=selections[index].id, quality="720", user_id=users[index],
                        chat_id=chats[index], message_id=None,
                        request_key=f"concurrent-{index}", capacity=capacity, interval=0
                    )
                except AdmissionError:
                    return index, None
                return index, job
            finally:
                store.close()

        with ThreadPoolExecutor(max_workers=len(selections)) as executor:
            futures = [executor.submit(enqueue_one, index) for index in range(len(selections))]
            return [future.result(timeout=15) for future in futures]

    def test_capacity_cannot_be_exceeded_by_concurrent_connections(self):
        selections = [self.selection(user_id=user_id) for user_id in range(1, 5)]
        results = self.concurrent_enqueue(selections, [1, 2, 3, 4], [100] * 4, capacity=1)
        self.assertEqual(1, sum(job is not None for _, job in results))
        self.assertEqual(1, len(self.job_rows()))
        for index, job in results:
            with self.subTest(index=index):
                self.assertEqual(job is not None, self.store.get_selection(selections[index].id).consumed)
        rejected = next(index for index, job in results if job is None)
        winner = next(job for _, job in results if job is not None)
        self.store.finish(winner.id, error="download failed")
        self.enqueue(
            selections[rejected], user_id=rejected + 1,
            request_key=f"concurrent-{rejected}", capacity=1
        )

    def test_per_user_active_limit_is_atomic_across_connections(self):
        selections = [self.selection(chat_id=chat_id) for chat_id in (100, 200)]
        results = self.concurrent_enqueue(selections, [1, 1], [100, 200], capacity=10)
        self.assertEqual(1, sum(job is not None for _, job in results))
        self.assertEqual(1, len(self.job_rows()))
        for index, job in results:
            with self.subTest(index=index):
                self.assertEqual(job is not None, self.store.get_selection(selections[index].id).consumed)


if __name__ == "__main__":
    unittest.main()
