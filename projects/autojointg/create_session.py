import asyncio
import json
import os
import sys

from telethon import TelegramClient


async def main():
    print("=" * 50)
    print("  Create a new Telegram session")
    print("=" * 50)
    print()

    name = input("Account name (e.g. acc1): ").strip()
    if not name:
        print("Account name required.")
        return

    api_id = int(input("api_id: ").strip())
    api_hash = input("api_hash: ").strip()
    phone = input("Phone (e.g. +79001234567): ").strip()

    device_model = input("device_model [Desktop]: ").strip() or "Desktop"
    system_version = input("system_version [Windows 10]: ").strip() or "Windows 10"
    app_version = input("app_version [4.16.30]: ").strip() or "4.16.30"

    base_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "accounts")
    os.makedirs(base_dir, exist_ok=True)

    session_path = os.path.join(base_dir, name)
    json_path = os.path.join(base_dir, f"{name}.json")

    json_data = {
        "api_id": api_id,
        "api_hash": api_hash,
        "device_model": device_model,
        "system_version": system_version,
        "app_version": app_version,
    }
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(json_data, f, indent=4, ensure_ascii=False)
    print(f"[OK] Saved {json_path}")

    client = TelegramClient(
        session_path, api_id, api_hash,
        device_model=device_model,
        system_version=system_version,
        app_version=app_version,
    )

    await client.start(phone=phone)
    me = await client.get_me()
    print(f"[OK] Logged in as @{me.username or me.first_name} (ID: {me.id})")
    print(f"[OK] Session saved: {session_path}.session")

    await client.disconnect()


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    asyncio.run(main())
