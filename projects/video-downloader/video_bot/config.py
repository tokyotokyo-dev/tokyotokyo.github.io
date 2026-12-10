import os
import re
import shutil
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv


PROJECT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_HOSTS = (
    "youtube.com", "youtu.be", "youtube-nocookie.com", "tiktok.com",
    "instagram.com", "twitter.com", "x.com", "vk.com", "vkvideo.ru",
    "vimeo.com", "twitch.tv", "clips.twitch.tv",
)


class ConfigurationError(ValueError):
    pass


@dataclass(frozen=True)
class Settings:
    token: str
    downloads_dir: Path
    database_path: Path
    cookies_path: Path | None = None
    ffmpeg_path: str | None = None
    api_base_url: str | None = None
    max_file_size_bytes: int = 49_000_000
    max_duration: int = 3600
    workers: int = 2
    queue_capacity: int = 20
    metadata_concurrency: int = 2
    metadata_timeout: float = 30
    download_timeout: float = 600
    upload_timeout: float = 600
    socket_timeout: float = 20
    selection_ttl: int = 300
    request_interval: float = 5
    allowed_hosts: tuple[str, ...] = DEFAULT_HOSTS
    allowed_user_ids: frozenset[int] = frozenset()
    log_level: str = "INFO"

    @property
    def local_api(self) -> bool:
        return self.api_base_url is not None

    def prepare(self) -> None:
        self.downloads_dir.mkdir(parents=True, exist_ok=True)
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        if self.cookies_path and not self.cookies_path.is_file():
            raise ConfigurationError("COOKIES_PATH: файл не найден.")
        location = self.ffmpeg_path
        if location:
            folder = Path(location)
            ffmpeg = (folder / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg")) if folder.is_dir() else folder
            ffprobe = ffmpeg.with_name("ffprobe.exe" if os.name == "nt" else "ffprobe")
            available = ffmpeg.is_file() and ffprobe.is_file()
        else:
            available = bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))
        if not available:
            raise ConfigurationError("Установи FFmpeg и ffprobe в PATH или задай FFMPEG_PATH.")


def load_settings(env_file: Path | None = None) -> Settings:
    load_dotenv(env_file or PROJECT_DIR / ".env", override=False)

    def number(name: str, default: float, *, integer: bool = False, minimum: float = 1) -> int | float:
        raw = os.getenv(name, str(default))
        try:
            value = int(raw) if integer else float(raw)
        except ValueError:
            raise ConfigurationError(f"{name}: требуется число.") from None
        if not minimum <= value < float("inf"):
            raise ConfigurationError(f"{name}: недопустимое значение.")
        return value

    def path(name: str, default: str) -> Path:
        value = Path(os.getenv(name, default)).expanduser()
        return (PROJECT_DIR / value).resolve() if not value.is_absolute() else value.resolve()

    token = os.getenv("BOT_TOKEN", "").strip()
    if not re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]{20,}", token):
        raise ConfigurationError("Укажи действующий BOT_TOKEN в .env или окружении.")

    api_base = os.getenv("BOT_API_BASE_URL", "").strip().rstrip("/") or None
    if api_base:
        try:
            parsed = urlsplit(api_base)
            valid = (
                parsed.scheme in {"http", "https"}
                and bool(parsed.hostname)
                and "@" not in parsed.netloc
                and parsed.username is None
                and parsed.password is None
                and parsed.port != 0
                and not any(char.isspace() or ord(char) < 32 for char in api_base)
                and "\\" not in api_base
                and not any((parsed.query, parsed.fragment, parsed.path))
            )
        except ValueError:
            valid = False
        if not valid:
            raise ConfigurationError("BOT_API_BASE_URL: ожидается адрес сервера без /bot и токена.")

    max_bytes = int(number("MAX_FILE_SIZE_BYTES", 2_000_000_000 if api_base else 49_000_000, integer=True))
    if max_bytes > (2_000_000_000 if api_base else 50_000_000):
        raise ConfigurationError("MAX_FILE_SIZE_BYTES превышает лимит выбранного Bot API.")

    cookies = os.getenv("COOKIES_PATH", "").strip()
    user_ids = os.getenv("ALLOWED_USER_IDS", "").strip()
    try:
        allowed_ids = frozenset(int(item.strip()) for item in user_ids.split(",") if item.strip())
    except ValueError:
        raise ConfigurationError("ALLOWED_USER_IDS: ожидаются числовые ID через запятую.") from None
    if any(value <= 0 for value in allowed_ids):
        raise ConfigurationError("ALLOWED_USER_IDS: ID должны быть положительными.")

    hosts = tuple(item.strip().lower().rstrip(".") for item in os.getenv("ALLOWED_HOSTS", ",".join(DEFAULT_HOSTS)).split(",") if item.strip())
    if not hosts or any(not re.fullmatch(r"[a-z0-9]+(?:[.-][a-z0-9]+)*\.[a-z]{2,}", host) for host in hosts):
        raise ConfigurationError("ALLOWED_HOSTS: укажи домены через запятую, без схем и путей.")
    level = os.getenv("LOG_LEVEL", "INFO").upper()
    if level not in {"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"}:
        raise ConfigurationError("Некорректный LOG_LEVEL.")

    return Settings(
        token=token,
        downloads_dir=path("DOWNLOAD_DIR", "downloads"),
        database_path=path("DATABASE_PATH", "data/bot.sqlite3"),
        cookies_path=path("COOKIES_PATH", cookies) if cookies else None,
        ffmpeg_path=str(path("FFMPEG_PATH", "")) if os.getenv("FFMPEG_PATH", "").strip() else None,
        api_base_url=api_base,
        max_file_size_bytes=max_bytes,
        max_duration=int(number("MAX_DURATION_SEC", 3600, integer=True)),
        workers=int(number("DOWNLOAD_WORKERS", 2, integer=True)),
        queue_capacity=int(number("QUEUE_CAPACITY", 20, integer=True)),
        metadata_concurrency=int(number("METADATA_CONCURRENCY", 2, integer=True)),
        metadata_timeout=float(number("METADATA_TIMEOUT_SEC", 30)),
        download_timeout=float(number("DOWNLOAD_TIMEOUT_SEC", 600)),
        upload_timeout=float(number("UPLOAD_TIMEOUT_SEC", 600)),
        socket_timeout=float(number("SOCKET_TIMEOUT_SEC", 20)),
        selection_ttl=int(number("SELECTION_TTL_SEC", 300, integer=True)),
        request_interval=float(number("REQUEST_INTERVAL_SEC", 5, minimum=0)),
        allowed_hosts=hosts,
        allowed_user_ids=allowed_ids,
        log_level=level,
    )
