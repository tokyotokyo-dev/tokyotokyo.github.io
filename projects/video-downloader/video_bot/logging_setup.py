import logging
import re


class SecretFilter(logging.Filter):
    def __init__(self, token: str):
        super().__init__()
        self.token = token

    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        if self.token:
            message = message.replace(self.token, "[token]")
        message = re.sub(r"\b\d{5,}:[A-Za-z0-9_-]{20,}", "[token]", message)
        message = re.sub(r"https?://\S+", "[url]", message, flags=re.IGNORECASE)
        record.msg, record.args = message, ()
        # Third-party tracebacks can contain API URLs or cookies.
        record.exc_info = None
        record.exc_text = None
        record.stack_info = None
        return True


def configure_logging(token: str, level: str) -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s %(message)s"))
    handler.addFilter(SecretFilter(token))
    logging.basicConfig(level=level, handlers=[handler], force=True)
