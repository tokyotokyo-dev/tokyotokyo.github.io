import argparse
import asyncio
import logging
import random
import re
from datetime import datetime
from pathlib import Path

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from pyrogram import Client
from rich.console import Console
from rich.live import Live
from rich.table import Table

import config
from database import Database
from orchestrator import WarmerOrchestrator

BASE_DIR = Path(__file__).resolve().parent
SESSIONS_DIR = BASE_DIR / "sessions"
console = Console()
logger = logging.getLogger(__name__)


def parse_proxy(proxy_str):
    if not proxy_str or not proxy_str.strip():
        return None
    parts = proxy_str.strip().split(":", 3)
    if len(parts) not in (2, 4) or not all(parts):
        raise ValueError("Proxy must use host:port or host:port:user:pass.")
    try:
        port = int(parts[1])
    except ValueError:
        raise ValueError("Proxy port must be an integer.") from None
    if not 1 <= port <= 65535:
        raise ValueError("Proxy port must be between 1 and 65535.")
    proxy = {"scheme": "socks5", "hostname": parts[0], "port": port}
    if len(parts) == 4:
        proxy.update(username=parts[2], password=parts[3])
    return proxy


def load_proxies(path=None):
    path = Path(path) if path is not None else BASE_DIR / "proxies.txt"
    if not path.exists():
        return []
    proxies = []
    for number, line in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        try:
            parse_proxy(line)
        except ValueError as error:
            raise ValueError(f"Invalid proxy on line {number}: {error}") from None
        proxies.append(line)
    return proxies


def is_night(hour):
    start, end = config.NIGHT_START, config.NIGHT_END
    if start == end:
        return False
    return start <= hour < end if start < end else hour >= start or hour < end


def validate_configuration():
    if isinstance(config.API_ID, bool) or not isinstance(config.API_ID, int) or config.API_ID <= 0:
        raise ValueError("Set your numeric API_ID in config.py.")
    if not isinstance(config.API_HASH, str) or not re.fullmatch(r"[a-fA-F0-9]{32}", config.API_HASH):
        raise ValueError("Set your 32-character API_HASH in config.py.")
    for name in ("KEYWORDS", "RANDOM_PHRASES", "REACTIONS"):
        values = getattr(config, name)
        if not isinstance(values, (list, tuple)) or not values or not all(isinstance(value, str) and value.strip() for value in values):
            raise ValueError(f"{name} must contain at least one non-empty string.")
    for low, high in ((config.START_DELAY_MIN, config.START_DELAY_MAX), (config.ACTION_DELAY_MIN, config.ACTION_DELAY_MAX)):
        if not isinstance(low, int) or not isinstance(high, int) or low < 0 or high < low:
            raise ValueError("Delay ranges must be non-negative integers with min <= max.")
    if not all(isinstance(hour, int) and 0 <= hour <= 23 for hour in (config.NIGHT_START, config.NIGHT_END)):
        raise ValueError("Night hours must be between 0 and 23.")
    if not isinstance(config.CHECK_INTERVAL_MINUTES, int) or config.CHECK_INTERVAL_MINUTES < 1:
        raise ValueError("CHECK_INTERVAL_MINUTES must be a positive integer.")
    load_proxies()


async def process_account(session_name, proxy_str, db):
    if db.has_run_today(session_name):
        return "Already completed today"
    if is_night(datetime.now().hour):
        return "Night pause"
    await asyncio.sleep(random.randint(config.START_DELAY_MIN, config.START_DELAY_MAX))
    if is_night(datetime.now().hour):
        return "Night pause"
    client = Client(
        name=session_name, api_id=config.API_ID, api_hash=config.API_HASH,
        proxy=parse_proxy(proxy_str), workdir=str(SESSIONS_DIR), no_updates=True,
    )
    started = False
    try:
        await client.start()
        started = True
        completed = await WarmerOrchestrator(client, db, session_name).run_daily_plan()
        return "Completed" if completed else "No eligible chat"
    except Exception as error:
        logger.error("Account %s: %s", session_name, error)
        return "Error; see console"
    finally:
        try:
            if started:
                await client.stop()
            elif client.is_connected:
                await client.disconnect()
        except Exception as error:
            logger.error("Account %s cleanup: %s", session_name, error)


async def scheduler_job(db):
    SESSIONS_DIR.mkdir(exist_ok=True)
    sessions = sorted(path.stem for path in SESSIONS_DIR.glob("*.session") if path.is_file())
    if not sessions:
        console.print("Put your .session files in the sessions folder.")
        return
    proxies = load_proxies()
    statuses = {session: "Waiting" for session in sessions}

    def table():
        result = Table(title="TG Warmer Live")
        result.add_column("Account")
        result.add_column("Status")
        for session, status in statuses.items():
            result.add_row(session, status)
        return result

    with Live(table(), console=console, refresh_per_second=1) as live:
        async def run(session, proxy):
            statuses[session] = "Running"
            live.update(table())
            db.add_account(session, proxy)
            statuses[session] = await process_account(session, proxy, db)
            live.update(table())

        await asyncio.gather(*(run(session, proxies[index % len(proxies)] if proxies else None) for index, session in enumerate(sessions)))


async def main():
    validate_configuration()
    logging.basicConfig(level=config.LOG_LEVEL, format="%(levelname)s: %(message)s")
    db = Database(BASE_DIR / "warmer.db")
    scheduler = AsyncIOScheduler()
    scheduler.add_job(scheduler_job, "interval", minutes=config.CHECK_INTERVAL_MINUTES, args=[db], max_instances=1, coalesce=True)
    try:
        await scheduler_job(db)
        scheduler.start()
        await asyncio.Event().wait()
    finally:
        if scheduler.running:
            scheduler.shutdown(wait=False)
            await asyncio.sleep(0)
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Telegram account activity scenarios")
    parser.add_argument("--check", action="store_true", help="Check local configuration without connecting to Telegram")
    args = parser.parse_args()
    try:
        if args.check:
            validate_configuration()
            console.print("Configuration OK. No Telegram connection was made.")
        else:
            asyncio.run(main())
    except ValueError as error:
        console.print(str(error), style="red", markup=False)
        raise SystemExit(1)
    except KeyboardInterrupt:
        pass
