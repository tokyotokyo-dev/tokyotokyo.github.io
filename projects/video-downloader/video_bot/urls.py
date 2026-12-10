import re
from urllib.parse import urlsplit, urlunsplit


class InvalidURL(ValueError):
    pass


def extract_url(text: str, allowed_hosts: tuple[str, ...]) -> str:
    matches = re.findall(r"https?://[^\s<>]+", text, flags=re.IGNORECASE)
    if len(matches) != 1 or len(re.findall(r"https?://", text, flags=re.IGNORECASE)) != 1:
        raise InvalidURL("Отправь одну ссылку на видео.")
    url = matches[0].rstrip(".,!?)\"]}")
    if len(url) > 2048 or any(ord(char) < 32 for char in url) or "\\" in url:
        raise InvalidURL("Некорректная ссылка.")
    try:
        parsed = urlsplit(url)
        host = (parsed.hostname or "").encode("idna").decode("ascii").lower().rstrip(".")
        port = parsed.port
    except (ValueError, UnicodeError):
        raise InvalidURL("Некорректная ссылка.") from None
    if (parsed.scheme.lower() not in {"http", "https"} or not host
            or "@" in parsed.netloc or parsed.username is not None
            or parsed.password is not None or port not in {None, 80, 443}):
        raise InvalidURL("Нужна обычная HTTP/HTTPS ссылка без логина и пароля.")
    if not any(host == domain or host.endswith("." + domain) for domain in allowed_hosts):
        raise InvalidURL("Этот сайт не разрешён в настройках бота.")
    return urlunsplit((parsed.scheme.lower(), parsed.netloc, parsed.path, parsed.query, ""))
