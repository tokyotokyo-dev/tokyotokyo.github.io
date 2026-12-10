import json
import re
from urllib.parse import parse_qs, urlsplit


_YOUTUBE_URL_RE = re.compile(
    r"(?<![\w./-])(?:https?://)?(?:(?:www\.|m\.|music\.)?youtube\.com|(?:www\.)?youtu\.be)/[^\s<>]+",
    re.IGNORECASE,
)
_YOUTUBE_HANDLE_RE = re.compile(r"[\w.-]+")


def _clean_url_token(value: str) -> str:
    return value.rstrip(".,!?;:)]}>'\"")


def _iter_youtube_urls(text: str):
    for match in _YOUTUBE_URL_RE.finditer(text):
        raw = _clean_url_token(match.group(0))
        candidate = raw if re.match(r"https?://", raw, re.IGNORECASE) else f"https://{raw}"
        parsed = urlsplit(candidate)
        host = (parsed.hostname or "").lower().removeprefix("www.")
        if host in {"m.youtube.com", "music.youtube.com"}:
            host = "youtube.com"
        if host in {"youtube.com", "youtu.be"}:
            yield parsed, host


def extract_json_from_html(html_text: str, var_name: str) -> dict | None:
    pattern = rf'{var_name}\s*=\s*'
    match = re.search(pattern, html_text)
    if not match:
        return None
    start = match.end()
    while start < len(html_text) and html_text[start] != '{':
        start += 1
    if start >= len(html_text):
        return None
    depth = 0
    end = start
    in_string = False
    escape = False
    for i in range(start, len(html_text)):
        c = html_text[i]
        if escape:
            escape = False
            continue
        if c == '\\' and in_string:
            escape = True
            continue
        if c == '"':
            in_string = not in_string
            continue
        if in_string:
            continue
        if c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                end = i + 1
                break
    try:
        return json.loads(html_text[start:end])
    except json.JSONDecodeError:
        return None


def parse_sub_count(text: str) -> int:
    if not text:
        return 0
    match = re.search(r"(\d[\d\s.,]*)(?:\s*(млрд\.?|млн\.?|тыс\.?|[KMB]))?", text, re.IGNORECASE)
    if not match:
        return 0
    multipliers = {"K": 1000, "ТЫС": 1000, "M": 1000000, "МЛН": 1000000, "B": 1000000000, "МЛРД": 1000000000}
    num_str = re.sub(r"[\s\u00a0\u2009\u202f]", "", match.group(1))
    suffix = (match.group(2) or "").upper().rstrip(".")
    if suffix:
        if "," in num_str and "." in num_str:
            decimal_mark = "," if num_str.rfind(",") > num_str.rfind(".") else "."
            grouping_mark = "." if decimal_mark == "," else ","
            num_str = num_str.replace(grouping_mark, "").replace(decimal_mark, ".")
        elif "," in num_str:
            groups = num_str.split(",")
            num_str = "".join(groups) if len(groups) > 1 and len(groups[-1]) == 3 else ".".join(groups)
        try:
            return int(float(num_str) * multipliers[suffix])
        except ValueError:
            return 0
    if "," in num_str and "." in num_str:
        decimal_mark = "," if num_str.rfind(",") > num_str.rfind(".") else "."
        grouping_mark = "." if decimal_mark == "," else ","
        parts = num_str.split(decimal_mark)
        if len(parts) == 2 and 0 < len(parts[1]) <= 2:
            num_str = parts[0].replace(grouping_mark, "") + "." + parts[1]
        else:
            num_str = num_str.replace(",", "").replace(".", "")
    elif "," in num_str or "." in num_str:
        mark = "," if "," in num_str else "."
        parts = num_str.split(mark)
        if len(parts) > 1 and all(len(part) == 3 for part in parts[1:]):
            num_str = "".join(parts)
        elif len(parts) == 2 and len(parts[1]) <= 2:
            num_str = parts[0] + "." + parts[1]
        else:
            num_str = "".join(parts)
    try:
        return int(float(num_str))
    except ValueError:
        return 0


def fmt_num(n: int) -> str:
    if n >= 1_000_000_000:
        return f"{n / 1_000_000_000:.1f}B"
    if n >= 1_000_000:
        return f"{n / 1_000_000:.1f}M"
    if n >= 10_000:
        return f"{n / 1_000:.1f}K"
    if n >= 1_000:
        return f"{n:,}"
    return str(n)


def yt_get_text(obj) -> str:
    if isinstance(obj, str):
        return obj
    if isinstance(obj, dict):
        if "simpleText" in obj:
            return obj["simpleText"]
        if "runs" in obj:
            return "".join(r.get("text", "") for r in obj["runs"])
        if "commandRuns" in obj:
            return "".join(r.get("text", "") for r in obj["commandRuns"])
        if "content" in obj:
            return obj["content"]
        if "dynamicTextViewModel" in obj:
            dvm = obj["dynamicTextViewModel"]
            text_obj = dvm.get("text", {})
            if isinstance(text_obj, dict) and "content" in text_obj:
                return text_obj["content"]
    return ""


def yt_deep_get(d, *keys):
    for k in keys:
        if isinstance(d, dict):
            d = d.get(k)
        elif isinstance(d, list) and isinstance(k, int) and 0 <= k < len(d):
            d = d[k]
        else:
            return None
    return d


def extract_usernames(text: str, include_bare: bool = True) -> list[str]:
    usernames: list[str] = []
    for match in re.finditer(
        r"(?<![\w./-])(?:(?:https?://)?(?:www\.)?)tiktok\.com/@([\w.]+)(?![\w.-])",
        text,
        re.IGNORECASE,
    ):
        usernames.append(match.group(1))
    if include_bare:
        without_urls = _YOUTUBE_URL_RE.sub(" ", text)
        without_urls = re.sub(r"https?://[^\s<>]+", " ", without_urls, flags=re.IGNORECASE)
        for match in re.finditer(r"(?<![\w./])@([\w.]+)(?![\w.-])", without_urls):
            usernames.append(match.group(1))
    return list(dict.fromkeys(usernames))


def extract_youtube_channels(text: str, include_bare: bool = False) -> list[str]:
    channels: list[str] = []
    for parsed, host in _iter_youtube_urls(text):
        if host != "youtube.com":
            continue
        path = parsed.path.strip("/").split("/")
        if len(path) >= 2 and path[0].lower() in {"user", "c"} and _YOUTUBE_HANDLE_RE.fullmatch(path[1]):
            channels.append(f"{path[0].lower()}/{path[1]}")
        elif len(path) >= 2 and path[0].lower() == "channel" and re.fullmatch(r"UC[\w-]+", path[1], re.IGNORECASE):
            channels.append(path[1])
        elif path[0].startswith("@") and _YOUTUBE_HANDLE_RE.fullmatch(path[0][1:]):
            channels.append(path[0][1:])
    if include_bare:
        without_urls = _YOUTUBE_URL_RE.sub(" ", text)
        without_urls = re.sub(r"https?://[^\s<>]+", " ", without_urls, flags=re.IGNORECASE)
        channels.extend(match.group(1) for match in re.finditer(r"(?<![\w./])@([\w.-]+)", without_urls))
    return list(dict.fromkeys(channels))


def extract_youtube_videos(text: str) -> list[str]:
    videos: list[str] = []
    for parsed, host in _iter_youtube_urls(text):
        if host == "youtu.be":
            path = parsed.path.strip("/").split("/")
            if len(path) == 1 and re.fullmatch(r"[A-Za-z0-9_-]{11}", path[0]):
                videos.append(path[0])
            continue
        path = parsed.path.strip("/").split("/")
        video_id = ""
        if len(path) == 1 and path[0].lower() == "watch":
            values = parse_qs(parsed.query).get("v", [])
            video_id = values[0] if values else ""
        elif len(path) == 2 and path[0].lower() in {"shorts", "live", "embed"}:
            video_id = path[1]
        if re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
            videos.append(video_id)
    return list(dict.fromkeys(videos))


def resolve_yt_handle(raw: str) -> str:
    value = raw.strip()
    if not re.match(r"https?://", value, re.IGNORECASE):
        return value.lstrip("@").split("?", 1)[0].split("#", 1)[0].strip("/")

    parsed = urlsplit(value)
    path = parsed.path.strip("/").split("/")
    if len(path) >= 2 and path[0].lower() in {"channel", "user", "c"}:
        return path[1]
    if path and path[0].startswith("@"):
        return path[0][1:]
    return parsed.path.strip("/")


def country_to_flag(code: str) -> str:
    if not code or len(code) != 2:
        return ""
    return chr(0x1F1E6 + ord(code[0].upper()) - ord("A")) + chr(0x1F1E6 + ord(code[1].upper()) - ord("A"))


LANG_TO_COUNTRY = {
    "ru": "RU", "en": "US", "de": "DE", "fr": "FR", "es": "ES",
    "pt": "BR", "it": "IT", "ja": "JP", "ko": "KR", "zh": "CN",
    "ar": "SA", "tr": "TR", "pl": "PL", "nl": "NL", "sv": "SE",
    "th": "TH", "vi": "VN", "id": "ID", "ms": "MY", "hi": "IN",
    "uk": "UA", "be": "BY", "kk": "KZ", "uz": "UZ", "cs": "CZ",
    "ro": "RO", "hu": "HU", "bg": "BG", "el": "GR", "fi": "FI",
    "no": "NO", "da": "DK", "he": "IL", "fa": "IR", "bn": "BD",
    "ta": "LK", "ur": "PK", "tl": "PH", "sr": "RS", "hr": "HR",
}


def lang_to_region(lang: str) -> str:
    if not lang or lang == "un":
        return ""
    return LANG_TO_COUNTRY.get(lang, lang.upper())
