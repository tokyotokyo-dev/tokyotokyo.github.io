from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class MediaInfo:
    title: str
    heights: tuple[int, ...]
    duration: float | None


@dataclass(frozen=True)
class DownloadArtifact:
    path: Path
    kind: str
    title: str
    duration: float | None
    size: int


@dataclass(frozen=True)
class Selection:
    id: str
    url: str
    owner_id: int | None
    chat_id: int | None
    qualities: tuple[str, ...]
    expires_at: float
    consumed: bool


@dataclass(frozen=True)
class Job:
    id: str
    user_id: int
    chat_id: int
    message_id: int | None
    url: str
    quality: str
    state: str


class AdmissionError(Exception):
    """A request that cannot be accepted now."""
