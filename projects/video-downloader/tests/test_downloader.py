import asyncio
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import AsyncMock, patch

from video_bot.config import Settings
from video_bot.downloader import (
    DownloadError,
    Downloader,
    FileTooLarge,
    InvalidMedia,
    _ProcessResult,
)


URL = "https://example.test/watch/one"


class _BlockingStream:
    def __init__(self):
        self.started = asyncio.Event()
        self.release = asyncio.Event()

    async def read(self, _size):
        self.started.set()
        await self.release.wait()
        return b""


class _BlockingProcess:
    pid = 12345

    def __init__(self):
        self.stdout = _BlockingStream()
        self.stderr = _BlockingStream()
        self.returncode = None
        self.reaped = asyncio.Event()

    async def wait(self):
        await self.reaped.wait()
        return self.returncode

    def kill(self):
        self.returncode = -9
        self.reaped.set()


class DownloaderTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.settings = Settings(
            token="123456789:" + "A" * 32,
            downloads_dir=self.root,
            database_path=self.root / "bot.sqlite3",
            max_file_size_bytes=100,
            max_duration=60,
            metadata_timeout=1,
            download_timeout=1,
            socket_timeout=2,
        )
        self.downloader = Downloader(self.settings)

    @staticmethod
    def metadata(**overrides):
        value = {
            "title": "Example title",
            "duration": 12.5,
            "formats": [
                {"height": 360, "vcodec": "avc1", "acodec": "none"},
                {"height": 1080, "vcodec": "vp9", "acodec": "none"},
                {"height": 720, "vcodec": "avc1", "acodec": "none"},
                {"height": 128, "vcodec": "none", "acodec": "opus"},
            ],
        }
        value.update(overrides)
        return value

    async def test_inspect_returns_descending_video_heights(self):
        async def run(_args, **_kwargs):
            return _ProcessResult(json.dumps(self.metadata()).encode(), 0)

        with patch.object(self.downloader, "_run", side_effect=run) as runner:
            info = await self.downloader.inspect(URL)

        self.assertEqual(info.title, "Example title")
        self.assertEqual(info.heights, (1080, 720, 360))
        self.assertEqual(info.duration, 12.5)
        runner.assert_awaited_once()

    async def test_metadata_rejects_playlists_live_and_too_long(self):
        cases = (
            {"_type": "playlist", "entries": []},
            {"_type": "multi_video", "entries": [{"id": "a"}]},
            {"is_live": True},
            {"duration": 61},
        )
        for extra in cases:
            with self.subTest(extra=extra):
                async def run(_args, extra=extra, **_kwargs):
                    return _ProcessResult(
                        json.dumps(self.metadata(**extra)).encode(), 0
                    )

                with patch.object(self.downloader, "_run", side_effect=run):
                    with self.assertRaises(InvalidMedia):
                        await self.downloader.inspect(URL)

    async def test_download_uses_job_directory_and_resolves_after_move_path(self):
        calls = []

        async def run(args, **kwargs):
            calls.append((args, kwargs))
            if kwargs.get("work_dir") is None:
                return _ProcessResult(json.dumps(self.metadata()).encode(), 0)
            work_dir = kwargs["work_dir"]
            part = work_dir / "media.mp4.part"
            final = work_dir / "media.mp4"
            part.write_bytes(b"partial")
            final.write_bytes(b"complete")
            return _ProcessResult((str(final) + "\n").encode(), 0)

        with patch.object(self.downloader, "_run", side_effect=run):
            async with self.downloader.download(URL, "720") as artifact:
                self.assertEqual(artifact.kind, "video")
                self.assertEqual(artifact.path.suffix, ".mp4")
                self.assertEqual(artifact.size, len(b"complete"))
                self.assertTrue(artifact.path.is_file())
                self.assertTrue(artifact.path.parent.name.startswith("job-"))

        self.assertFalse(any(self.root.glob("job-*")))
        download_args = calls[1][0]
        self.assertNotIn("--max-downloads", download_args)
        self.assertIn("--no-playlist", download_args)
        self.assertIn("--print", download_args)
        self.assertIn("after_move:filepath", download_args)
        self.assertIn("[height<=720]", download_args[download_args.index("--format") + 1])
        self.assertIn("mp4/mkv/webm", download_args)

    async def test_audio_requires_final_mp3_and_is_cleaned_after_context(self):
        async def run(_args, **kwargs):
            if kwargs.get("work_dir") is None:
                return _ProcessResult(json.dumps(self.metadata()).encode(), 0)
            final = kwargs["work_dir"] / "media.mp3"
            final.write_bytes(b"audio")
            return _ProcessResult(str(final).encode(), 0)

        with patch.object(self.downloader, "_run", side_effect=run):
            async with self.downloader.download(URL, "audio") as artifact:
                self.assertEqual(artifact.kind, "audio")
                self.assertEqual(artifact.path.suffix, ".mp3")
                self.assertEqual(artifact.size, 5)

        self.assertFalse(any(self.root.glob("job-*")))

    async def test_oversized_final_file_is_rejected_and_directory_removed(self):
        async def run(_args, **kwargs):
            if kwargs.get("work_dir") is None:
                return _ProcessResult(json.dumps(self.metadata()).encode(), 0)
            final = kwargs["work_dir"] / "media.mp4"
            final.write_bytes(b"x" * 101)
            return _ProcessResult(str(final).encode(), 0)

        with patch.object(self.downloader, "_run", side_effect=run):
            with self.assertRaises(FileTooLarge):
                async with self.downloader.download(URL, "best"):
                    pass
        self.assertFalse(any(self.root.glob("job-*")))

    async def test_reported_part_file_is_not_accepted(self):
        work_dir = self.root / "job-test"
        work_dir.mkdir()
        (work_dir / "media.mp4.part").write_bytes(b"partial")
        with self.assertRaises(InvalidMedia):
            Downloader._resolve_artifact(str(work_dir / "media.mp4.part").encode(), work_dir)

    async def test_timeout_stops_child_and_cleans_job_directory(self):
        process = _BlockingProcess()
        self.settings = Settings(
            token=self.settings.token,
            downloads_dir=self.root,
            database_path=self.settings.database_path,
            max_file_size_bytes=100,
            max_duration=60,
            metadata_timeout=1,
            download_timeout=0.01,
            socket_timeout=2,
        )
        downloader = Downloader(self.settings)
        metadata = self.metadata()
        stop = AsyncMock()
        with patch.object(downloader, "_inspect_metadata", new=AsyncMock(return_value=metadata)), \
                patch.object(downloader, "_stop_process", new=stop), \
                patch("video_bot.downloader.asyncio.create_subprocess_exec", new=AsyncMock(return_value=process)):
            with self.assertRaises(DownloadError):
                async with downloader.download(URL, "best"):
                    pass

        stop.assert_awaited_once_with(process)
        self.assertFalse(any(self.root.glob("job-*")))

    async def test_cancellation_stops_child_and_cleans_job_directory(self):
        process = _BlockingProcess()
        stop = AsyncMock()
        metadata = self.metadata()
        with patch.object(self.downloader, "_inspect_metadata", new=AsyncMock(return_value=metadata)), \
                patch.object(self.downloader, "_stop_process", new=stop), \
                patch("video_bot.downloader.asyncio.create_subprocess_exec", new=AsyncMock(return_value=process)):
            async def consume():
                async with self.downloader.download(URL, "best"):
                    await asyncio.sleep(60)

            task = asyncio.create_task(consume())
            await asyncio.wait_for(process.stdout.started.wait(), timeout=1)
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task

        stop.assert_awaited_once_with(process)
        self.assertFalse(any(self.root.glob("job-*")))


class DownloaderSelectorTests(unittest.TestCase):
    def test_best_selector_does_not_make_h264_resolution_a_hard_cap(self):
        selector = Downloader._format_selector("best")
        self.assertEqual(selector, "bv+ba/b")
        self.assertNotIn("[ext=mp4]", selector)

    def test_numeric_selector_enforces_height_in_every_fallback(self):
        selector = Downloader._format_selector("720")
        self.assertEqual(selector, "bv[height<=720]+ba/b[height<=720]")

    def test_invalid_quality_is_safe_public_error(self):
        with self.assertRaises(InvalidMedia) as error:
            Downloader._format_selector("best-1080")
        self.assertNotIn(URL, error.exception.public_message)


if __name__ == "__main__":
    unittest.main()
