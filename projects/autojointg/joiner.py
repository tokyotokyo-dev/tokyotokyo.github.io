import re

from telethon import TelegramClient
from telethon.tl.functions.channels import JoinChannelRequest
from telethon.tl.functions.messages import ImportChatInviteRequest
from telethon.errors import (
    FloodWaitError,
    UserAlreadyParticipantError,
    InviteHashInvalidError,
    InviteHashExpiredError,
    ChatAdminRequiredError,
)


def parse_link(raw: str) -> tuple[str, str | None, str | None]:
    raw = raw.strip()
    if not raw or raw.startswith("#"):
        return ("comment", None, None)

    cleaned = re.sub(r"^https?://", "", raw)

    m = re.match(r"t\.me/\+?joinchat/([A-Za-z0-9_\-+/=]+)", cleaned)
    if m:
        return ("private", None, m.group(1))

    m = re.match(r"t\.me/([A-Za-z0-9_]+)", cleaned)
    if m:
        return ("public", m.group(1), None)

    m = re.match(r"@([A-Za-z0-9_]+)", cleaned)
    if m:
        return ("public", m.group(1), None)

    if re.match(r"^[A-Za-z0-9_]{5,}$", cleaned):
        return ("public", cleaned, None)

    return ("unknown", None, None)


async def join_chat(client: TelegramClient, link: str) -> str:
    link_type, username, invite_hash = parse_link(link)

    if link_type == "comment":
        return "SKIP_COMMENT"

    if link_type == "unknown":
        return "INVALID_LINK"

    try:
        if link_type == "public":
            entity = await client.get_entity(username)
            await client(JoinChannelRequest(entity))
            return "SUCCESS"

        elif link_type == "private":
            await client(ImportChatInviteRequest(invite_hash))
            return "SUCCESS"

    except UserAlreadyParticipantError:
        return "ALREADY_JOINED"

    except FloodWaitError as e:
        raise

    except (InviteHashInvalidError, InviteHashExpiredError):
        return "INVALID"

    except ChatAdminRequiredError:
        return "BANNED"

    except Exception as e:
        return f"ERROR:{type(e).__name__}"

    return "SUCCESS"
