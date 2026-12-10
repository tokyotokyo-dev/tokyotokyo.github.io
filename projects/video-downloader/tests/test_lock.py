import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from video_bot.lock import InstanceLock


class InstanceLockTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "instance.lock"

    def acquire(self, path=None):
        lock = InstanceLock(self.path if path is None else path)
        self.addCleanup(lock.close)
        return lock

    def test_second_handle_for_same_path_is_rejected(self):
        first = self.acquire()
        actual_open = Path.open

        def tracked_open(path, *args, **kwargs):
            handle = actual_open(path, *args, **kwargs)
            self.addCleanup(handle.close)
            return handle

        with patch("video_bot.lock.Path.open", new=tracked_open):
            with self.assertRaises(RuntimeError):
                self.acquire()
        self.assertFalse(first.file.closed)

    def test_rejected_handle_is_closed(self):
        first = self.acquire()
        handle = self.path.open("a+b")
        self.addCleanup(handle.close)
        with patch("video_bot.lock.Path.open", return_value=handle):
            with self.assertRaises((RuntimeError, OSError)):
                InstanceLock(self.path)
        self.assertTrue(handle.closed, "Failed lock acquisition must close its file")
        self.assertFalse(first.file.closed)

    def test_close_releases_lock_for_new_handle(self):
        first = self.acquire()
        first.close()
        self.assertTrue(first.file.closed)
        second = self.acquire()
        self.assertFalse(second.file.closed)
        second.close()
        third = self.acquire()
        self.assertFalse(third.file.closed)

    def test_close_is_idempotent_and_does_not_release_another_handle(self):
        first = self.acquire()
        first.close()
        first.close()
        second = self.acquire()
        first.close()
        self.assertFalse(second.file.closed)
        second.close()
        self.acquire()

    def test_distinct_lock_paths_are_independent(self):
        first = self.acquire()
        second_path = self.path.with_name("other.lock")
        second = self.acquire(second_path)
        first.close()
        self.acquire()
        self.assertFalse(second.file.closed)


if __name__ == "__main__":
    unittest.main()
