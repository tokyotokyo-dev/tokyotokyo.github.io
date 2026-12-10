import asyncio
import logging
import os
import random
import signal
import sys
import time

from telethon.errors import FloodWaitError

import config
from account_manager import AccountManager
from joiner import join_chat

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("main")

_shutdown_requested = False


def _handle_sigint(signum, frame):
    global _shutdown_requested
    if not _shutdown_requested:
        logger.info("\n[STOP] Graceful shutdown requested (Ctrl+C). Finishing current action...")
        _shutdown_requested = True
    else:
        logger.info("[STOP] Force exit.")
        sys.exit(1)


def load_links(path: str) -> list[str]:
    if not os.path.exists(path):
        raise FileNotFoundError(
            f"Links file not found: {path}\n"
            f"Create it with one Telegram link per line."
        )

    links = []
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            stripped = line.strip()
            if not stripped or stripped.startswith("#"):
                continue
            links.append(stripped)
    return links


def jitter(base: float) -> float:
    return base * (1.0 + random.uniform(-config.JITTER, config.JITTER))


def sleep_eta(seconds: float) -> str:
    if seconds >= 3600:
        return f"{seconds/3600:.1f}h"
    if seconds >= 60:
        return f"{seconds/60:.1f}m"
    return f"{seconds:.0f}s"


async def run_batch(acc, links, progress, batch_size):
    attempts = 0

    while attempts < batch_size and progress[acc.name] < len(links):
        if _shutdown_requested:
            return attempts

        link_idx = progress[acc.name]
        link = links[link_idx]

        display = link[:55] + ("..." if len(link) > 55 else "")

        logger.info(f"[{acc.name}] [{display}] → joining...")

        try:
            result = await join_chat(acc.client, link)
            logger.info(f"[{acc.name}] [{display}] {result}")
            progress[acc.name] += 1
            attempts += 1

        except FloodWaitError as e:
            wait_sec = float(e.seconds)
            logger.info(f"[{acc.name}] [{display}] FLOOD ({sleep_eta(wait_sec)})")

            if wait_sec >= config.FLOOD_THRESHOLD:
                acc.put_to_sleep(wait_sec)
                logger.info(
                    f"[{acc.name}] Sleeping for {sleep_eta(wait_sec)} "
                    f"(≥{config.FLOOD_THRESHOLD}s threshold)"
                )
                break
            else:
                logger.info(
                    f"[{acc.name}] Waiting {sleep_eta(wait_sec)} (short flood)..."
                )
                await asyncio.sleep(wait_sec)
                continue

        except Exception as e:
            logger.info(f"[{acc.name}] [{display}] ERROR:{type(e).__name__}")
            progress[acc.name] += 1
            attempts += 1

        if attempts < batch_size and progress[acc.name] < len(links):
            if _shutdown_requested:
                return attempts
            delay = random.uniform(config.JOIN_DELAY_MIN, config.JOIN_DELAY_MAX)
            delay = jitter(delay)
            logger.info(
                f"[{acc.name}] Delay {sleep_eta(delay)} before next join..."
            )
            await asyncio.sleep(delay)

    return attempts


async def main():
    print("=" * 60)
    print("  Telegram Mass Joiner")
    print("=" * 60)
    print()

    signal.signal(signal.SIGINT, _handle_sigint)

    links = load_links(config.LINKS_FILE)
    logger.info(f"Loaded {len(links)} links from {config.LINKS_FILE}")

    mgr = AccountManager()
    logger.info(f"Loaded {len(mgr.accounts)} account(s)")

    if not links:
        logger.error("No links to process. Exiting.")
        return

    progress = {acc.name: 0 for acc in mgr.accounts}

    for acc in mgr.accounts:
        ok = await acc.connect()
        if not ok:
            logger.error(f"[{acc.name}] Failed to connect!")
        else:
            logger.info(f"[{acc.name}] Connected")

    active = [a for a in mgr.accounts if a.connected]
    if not active:
        logger.error("No accounts connected. Exiting.")
        return

    logger.info("=" * 60)
    current_idx = -1

    try:
        while not _shutdown_requested:
            all_done = all(progress[acc.name] >= len(links) for acc in mgr.accounts if acc.connected)
            if all_done:
                logger.info("All accounts have processed all links. Done!")
                break

            current_idx, acc = mgr.get_next_active(current_idx)

            if acc is None:
                earliest = min(mgr.accounts, key=lambda a: a.sleep_until)
                wait = max(earliest.sleep_until - time.time(), 5)
                logger.info(
                    f"[WAIT] All accounts sleeping. "
                    f"Next: {earliest.name} wakes in {sleep_eta(wait)}"
                )
                await asyncio.sleep(min(wait, 60))
                continue

            if progress[acc.name] >= len(links):
                logger.info(f"[{acc.name}] Already done — skipping")
                current_idx = mgr.accounts.index(acc)
                continue

            batch_size = config.JOINS_PER_SESSION
            attempts = await run_batch(acc, links, progress, batch_size)

            if _shutdown_requested:
                break

            if progress[acc.name] < len(links):
                _, next_acc = mgr.get_next_active(current_idx)
                if next_acc is None or next_acc.name == acc.name:
                    long_sleep = random.uniform(
                        config.LONG_SLEEP_MIN, config.LONG_SLEEP_MAX
                    )
                    long_sleep = jitter(long_sleep)
                    acc.put_to_sleep(long_sleep)
                    logger.info(
                        f"[{acc.name}] Long sleep for {sleep_eta(long_sleep)} "
                        f"(no other active accounts)"
                    )
                else:
                    logger.info(
                        f"[{acc.name}] Batch done ({attempts} joins). Rotating to next account."
                    )

    finally:
        logger.info("Disconnecting accounts...")
        for acc in mgr.accounts:
            await acc.disconnect()
        logger.info("All accounts disconnected. Bye!")


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

    asyncio.run(main())
