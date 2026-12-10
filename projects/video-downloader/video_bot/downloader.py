"""Bounded yt-dlp subprocesses and short-lived download artifacts."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from dataclasses import dataclass
import json
import logging
import math
import os
from pathlib import Path
import signal
import stat
import subprocess
import sys
import tempfile
from typing import AsyncIterator
from urllib.parse import urlsplit

from .config import Settings
from .models import DownloadArtifact, MediaInfo


_logger = logging.getLogger(__name__)
_IS_WINDOWS = os.name == "nt"
_METADATA_LIMIT = 8 * 1024 * 1024
_PATH_OUTPUT_LIMIT = 64 * 1024
_IO_CHUNK = 64 * 1024
_SIZE_POLL_SECONDS = 0.1
_PROCESS_GRACE_SECONDS = 2.0


class DownloadError(Exception):
    public_message = "Не удалось загрузить медиа. Попробуйте другую ссылку."

    def __init__(self, public_message: str | None = None) -> None:
        self.public_message = public_message or type(self).public_message
        super().__init__(self.public_message)


class FileTooLarge(DownloadError):
    public_message = "Файл слишком большой. Выберите меньшее качество или другое видео."


class InvalidMedia(DownloadError):
    public_message = "По этой ссылке нет доступного видео или аудио."


@dataclass(frozen=True)
class _ProcessResult:
    stdout: bytes
    returncode: int


async def _finish_cleanup(task: asyncio.Future):
    """Let process cleanup finish even if the caller cancels a second time."""
    while not task.done():
        try:
            await asyncio.shield(task)
        except asyncio.CancelledError:
            continue
    return task.result()


class Downloader:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def inspect(self, url: str) -> MediaInfo:
        metadata = await self._inspect_metadata(url)
        return self._media_info(metadata)

    @asynccontextmanager
    async def download(
        self, url: str, quality: str
    ) -> AsyncIterator[DownloadArtifact]:
        selector = self._format_selector(quality)
        metadata = await self._inspect_metadata(url, quality=quality)
        info = self._media_info(metadata)
        try:
            self.settings.downloads_dir.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(
                prefix="job-", dir=self.settings.downloads_dir
            ) as temporary_dir:
                work_dir = Path(temporary_dir).resolve()
                args = self._common_args() + [
                    "--no-simulate",
                    "--no-progress",
                    "--quiet",
                    "--max-filesize", str(self.settings.max_file_size_bytes),
                    "--match-filters",
                    f"!is_live & !is_upcoming & duration <=? {self.settings.max_duration}",
                    *self._format_sort_args(),
                    "--format", selector,
                    "--paths", str(work_dir),
                    "--output", "media.%(ext)s",
                    "--print", "after_move:filepath",
                ]
                if quality == "audio":
                    args += ["--extract-audio", "--audio-format", "mp3",
                             "--audio-quality", "192K"]
                else:
                    args += ["--merge-output-format", "mp4/mkv/webm"]
                args += ["--", url]
                result = await self._run(
                    args,
                    timeout=self.settings.download_timeout,
                    work_dir=work_dir,
                    output_limit=_PATH_OUTPUT_LIMIT,
                )
                self._check_work_dir(work_dir)
                path = self._resolve_artifact(result.stdout, work_dir)
                size = path.stat().st_size
                if size > self.settings.max_file_size_bytes:
                    raise FileTooLarge()
                if size == 0:
                    raise InvalidMedia("Загруженный файл пуст. Попробуйте другую ссылку.")
                if quality == "audio":
                    if path.suffix.lower() != ".mp3":
                        raise DownloadError()
                    kind = "audio"
                else:
                    kind = "video" if path.suffix.lower() == ".mp4" else "document"
                artifact = DownloadArtifact(
                    path=path, kind=kind, title=info.title,
                    duration=info.duration, size=size,
                )
                # Errors from the consumer must retain their original type.
                yield artifact
        except (DownloadError, asyncio.CancelledError):
            raise
        except OSError as exc:
            self._log_failure(exc)
            raise DownloadError("Не удалось создать или прочитать файл загрузки.") from None

    async def _inspect_metadata(
        self, url: str, *, quality: str | None = None
    ) -> dict:
        self._validate_url(url)
        args = self._common_args() + [
            "--skip-download", "--dump-single-json", "--quiet",
        ]
        if quality is not None:
            args += [*self._format_sort_args(), "--format", self._format_selector(quality)]
        args += ["--", url]
        result = await self._run(args, timeout=self.settings.metadata_timeout)
        try:
            metadata = json.loads(result.stdout)
        except (ValueError, UnicodeError):
            raise InvalidMedia() from None
        if not isinstance(metadata, dict):
            raise InvalidMedia()
        self._validate_metadata(metadata, selected=quality is not None)
        return metadata

    def _common_args(self) -> list[str]:
        args = [
            "--ignore-config", "--no-playlist", "--no-warnings", "--no-colors",
            "--encoding", "utf-8", "--no-cache-dir",
            "--socket-timeout", str(self.settings.socket_timeout),
            "--retries", "2", "--fragment-retries", "2",
            "--extractor-retries", "2", "--file-access-retries", "2",
        ]
        if self.settings.cookies_path is not None:
            args += ["--cookies", str(self.settings.cookies_path)]
        if self.settings.ffmpeg_path is not None:
            args += ["--ffmpeg-location", self.settings.ffmpeg_path]
        return args

    @staticmethod
    def _validate_url(url: str) -> None:
        try:
            parsed = urlsplit(url)
            valid = parsed.scheme in {"https", "http"} and bool(parsed.hostname)
        except (ValueError, TypeError, AttributeError):
            valid = False
        if not valid:
            raise InvalidMedia("Нужна ссылка на видео, начинающаяся с https:// или http://.")

    @staticmethod
    def _format_selector(quality: str) -> str:
        if quality == "audio":
            return "ba/b"
        if quality == "best":
            height_filter = ""
        elif (isinstance(quality, str) and quality.isascii() and quality.isdigit()
              and 0 < len(quality) <= 5 and int(quality) > 0):
            height_filter = f"[height<={int(quality)}]"
        else:
            raise InvalidMedia("Это качество недоступно. Выберите один из вариантов снова.")
        # The explicit sort below makes resolution the first preference.  In
        # particular, ``best`` must not choose a smaller H264 stream merely
        # because a larger VP9/AV1 stream is not MP4-compatible.  MP4/H264 is
        # preferred only among formats with the same resolution; if the best
        # available stream is another container, it is deliberately returned
        # as a document by ``download``.
        video = f"bv{height_filter}"
        combined = f"b{height_filter}"
        return f"{video}+ba/{combined}"

    @staticmethod
    def _format_sort_args() -> list[str]:
        return [
            "--format-sort-force",
            "--format-sort", "res,vext:mp4,vcodec:h264,aext:m4a,acodec:aac",
        ]

    def _validate_metadata(self, metadata: dict, *, selected: bool) -> None:
        if (metadata.get("_type") in {"playlist", "multi_video", "compat_list"}
                or metadata.get("entries") is not None):
            raise InvalidMedia("Плейлисты не поддерживаются. Пришлите ссылку на одно видео.")
        if (metadata.get("is_live") or metadata.get("is_upcoming")
                or metadata.get("live_status") in {"is_live", "is_upcoming"}):
            raise InvalidMedia("Прямые эфиры и запланированные трансляции не поддерживаются.")
        duration = self._duration(metadata)
        if duration is not None and duration > self.settings.max_duration:
            raise InvalidMedia("Видео слишком длинное. Пришлите более короткое видео.")
        # Reject a known estimate during inspection as well as after a
        # selected format is resolved.  Unknown sizes remain guarded by the
        # per-file and cumulative checks in the download work directory.
        if self._selected_size(metadata) > self.settings.max_file_size_bytes:
            raise FileTooLarge()

    @classmethod
    def _selected_size(cls, metadata: dict) -> float:
        parts = metadata.get("requested_formats") or metadata.get("requested_downloads")
        if isinstance(parts, list) and parts:
            return sum(cls._selected_size(part) for part in parts if isinstance(part, dict))
        for field in ("filesize", "filesize_approx"):
            value = metadata.get(field)
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                if value >= 0 and math.isfinite(value):
                    return value
        return 0

    @staticmethod
    def _duration(metadata: dict) -> float | None:
        value = metadata.get("duration")
        if value is None:
            return None
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise InvalidMedia()
        duration = float(value)
        if duration < 0 or not math.isfinite(duration):
            raise InvalidMedia()
        return duration

    @classmethod
    def _media_info(cls, metadata: dict) -> MediaInfo:
        heights: set[int] = set()
        formats = metadata.get("formats")
        candidates = formats if isinstance(formats, list) else [metadata]
        for item in candidates:
            if not isinstance(item, dict) or item.get("vcodec") == "none":
                continue
            height = item.get("height")
            if (isinstance(height, (int, float)) and not isinstance(height, bool)
                    and math.isfinite(height) and height > 0 and int(height) == height):
                heights.add(int(height))
        title = metadata.get("title")
        if not isinstance(title, str) or not title.strip():
            title = "Медиа"
        return MediaInfo(title=title, heights=tuple(sorted(heights, reverse=True)),
                         duration=cls._duration(metadata))

    def _check_work_dir(self, work_dir: Path) -> None:
        total = 0
        maximum = self.settings.max_file_size_bytes
        for path in work_dir.rglob("*"):
            try:
                entry = path.lstat()
            except FileNotFoundError:
                continue  # yt-dlp and ffmpeg rename files while the guard runs.
            if stat.S_ISLNK(entry.st_mode):
                raise InvalidMedia()
            if not stat.S_ISREG(entry.st_mode):
                continue
            if entry.st_size > maximum:
                raise FileTooLarge()
            total += entry.st_size
            # Separate streams and their merged output can coexist temporarily.
            if total > 3 * maximum:
                raise FileTooLarge()

    async def _monitor_work_dir(self, work_dir: Path) -> None:
        while True:
            self._check_work_dir(work_dir)
            await asyncio.sleep(_SIZE_POLL_SECONDS)

    @staticmethod
    def _resolve_artifact(stdout: bytes, work_dir: Path) -> Path:
        try:
            lines = [line.strip() for line in stdout.decode("utf-8").splitlines()
                     if line.strip()]
            if not lines:
                raise InvalidMedia("Загрузчик не создал итоговый файл.")
            reported = Path(lines[-1])
            if not reported.is_absolute():
                reported = work_dir / reported
            if reported.is_symlink():
                raise InvalidMedia()
            resolved = reported.resolve(strict=True)
            resolved.relative_to(work_dir.resolve(strict=True))
            name = resolved.name.lower()
            if (not resolved.is_file() or resolved.suffix.lower() in {".part", ".ytdl", ".temp"}
                    or ".part-frag" in name):
                raise InvalidMedia("Загрузчик не создал итоговый файл.")
            return resolved
        except (OSError, ValueError, UnicodeError):
            raise InvalidMedia("Загрузчик не создал итоговый файл.") from None

    async def _run(
        self, args: list[str], *, timeout: float,
        work_dir: Path | None = None, output_limit: int = _METADATA_LIMIT,
    ) -> _ProcessResult:
        options = {"creationflags": getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x200)} \
            if _IS_WINDOWS else {"start_new_session": True}
        proc = None
        spawn_task = None
        tasks: list[asyncio.Task] = []
        try:
            spawn_task = asyncio.create_task(asyncio.create_subprocess_exec(
                sys.executable, "-m", "yt_dlp", *args,
                stdin=asyncio.subprocess.DEVNULL,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                **options,
            ))
            # Shield spawning so cancellation cannot lose the child PID.
            proc = await asyncio.shield(spawn_task)
            stdout_task = asyncio.create_task(self._read_stdout(proc.stdout, output_limit))
            stderr_task = asyncio.create_task(self._discard_stderr(proc.stderr))
            wait_task = asyncio.create_task(proc.wait())
            tasks = [stdout_task, stderr_task, wait_task]
            monitor = None
            if work_dir is not None:
                monitor = asyncio.create_task(self._monitor_work_dir(work_dir))
                tasks.append(monitor)

            async def collect() -> _ProcessResult:
                pending = {stdout_task, stderr_task, wait_task}
                while pending:
                    watched = pending | ({monitor} if monitor is not None else set())
                    done, _ = await asyncio.wait(watched, return_when=asyncio.FIRST_COMPLETED)
                    for task in done:
                        task.result()
                        pending.discard(task)
                return _ProcessResult(stdout_task.result(), wait_task.result())

            result = await asyncio.wait_for(collect(), timeout=timeout)
            if result.returncode != 0:
                raise DownloadError()
            return result
        except asyncio.CancelledError:
            if proc is None and spawn_task is not None:
                try:
                    proc = await _finish_cleanup(spawn_task)
                except Exception as exc:
                    self._log_failure(exc)
            if proc is not None:
                await _finish_cleanup(asyncio.create_task(self._stop_process(proc)))
            raise
        except asyncio.TimeoutError:
            if proc is not None:
                await _finish_cleanup(asyncio.create_task(self._stop_process(proc)))
            raise DownloadError("Загрузка заняла слишком много времени. Попробуйте ещё раз.") from None
        except DownloadError:
            if proc is not None:
                await _finish_cleanup(asyncio.create_task(self._stop_process(proc)))
            raise
        except Exception as exc:
            self._log_failure(exc)
            if proc is not None:
                await _finish_cleanup(asyncio.create_task(self._stop_process(proc)))
            raise DownloadError() from None
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            if tasks:
                await _finish_cleanup(asyncio.gather(*tasks, return_exceptions=True))

    @staticmethod
    async def _read_stdout(stream: asyncio.StreamReader, limit: int) -> bytes:
        output = bytearray()
        while True:
            chunk = await stream.read(_IO_CHUNK)
            if not chunk:
                return bytes(output)
            if len(output) + len(chunk) > limit:
                raise DownloadError("Загрузчик вернул слишком большой ответ.")
            output.extend(chunk)

    @staticmethod
    async def _discard_stderr(stream: asyncio.StreamReader) -> None:
        # Diagnostics may contain cookies or signed URLs; drain without retaining them.
        while await stream.read(_IO_CHUNK):
            pass

    async def _stop_process(self, proc) -> None:
        if _IS_WINDOWS:
            try:
                killer = await asyncio.create_subprocess_exec(
                    "taskkill", "/PID", str(proc.pid), "/T", "/F",
                    stdin=asyncio.subprocess.DEVNULL,
                    stdout=asyncio.subprocess.DEVNULL,
                    stderr=asyncio.subprocess.DEVNULL,
                )
                try:
                    await asyncio.wait_for(killer.wait(), timeout=5.0)
                except asyncio.TimeoutError:
                    killer.kill()
                    await asyncio.wait_for(killer.wait(), timeout=_PROCESS_GRACE_SECONDS)
            except (OSError, asyncio.TimeoutError) as exc:
                self._log_failure(exc)
        else:
            self._signal_group(proc.pid, signal.SIGTERM)
        try:
            await asyncio.wait_for(proc.wait(), timeout=_PROCESS_GRACE_SECONDS)
        except asyncio.TimeoutError:
            pass
        if not _IS_WINDOWS:
            # The parent can exit before a stubborn ffmpeg child does.
            self._signal_group(proc.pid, signal.SIGKILL)
        if proc.returncode is None:
            try:
                proc.kill()
            except ProcessLookupError:
                pass
        try:
            await asyncio.wait_for(proc.wait(), timeout=_PROCESS_GRACE_SECONDS)
        except (OSError, asyncio.TimeoutError) as exc:
            self._log_failure(exc)

    @staticmethod
    def _signal_group(pid: int, sig: int) -> None:
        try:
            os.killpg(pid, sig)
        except ProcessLookupError:
            pass
        except OSError as exc:
            Downloader._log_failure(exc)

    @staticmethod
    def _log_failure(exc: BaseException) -> None:
        _logger.warning("Media operation failed (%s)", type(exc).__name__)
