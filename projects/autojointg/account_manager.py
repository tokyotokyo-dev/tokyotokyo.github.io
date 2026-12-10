import json
import os
import time
import glob

from telethon import TelegramClient

import config


class Account:

    def __init__(self, name: str, session_path: str, json_path: str):
        self.name = name
        self.session_path = session_path
        self.json_path = json_path

        with open(json_path, "r", encoding="utf-8") as f:
            data = json.load(f)

        self.api_id = data["api_id"]
        self.api_hash = data["api_hash"]
        self.device_model = data.get("device_model", "Desktop")
        self.system_version = data.get("system_version", "Windows 10")
        self.app_version = data.get("app_version", "4.16.30")

        self.client: TelegramClient | None = None
        self.connected: bool = False

        self.sleep_until: float = 0.0

    async def connect(self) -> bool:
        self.client = TelegramClient(
            self.session_path,
            self.api_id,
            self.api_hash,
            device_model=self.device_model,
            system_version=self.system_version,
            app_version=self.app_version,
        )
        try:
            await self.client.connect()
            self.connected = True
            return True
        except Exception as e:
            print(f"[ERROR] {self.name}: connect failed — {type(e).__name__}: {e}")
            return False

    async def disconnect(self):
        if self.client and self.client.is_connected():
            await self.client.disconnect()

    @property
    def is_sleeping(self) -> bool:
        return time.time() < self.sleep_until

    def put_to_sleep(self, seconds: float):
        self.sleep_until = time.time() + seconds

    def __repr__(self) -> str:
        return f"Account({self.name!r})"


class AccountManager:

    def __init__(self):
        self.accounts: list[Account] = []
        self._load_accounts()

    def _load_accounts(self):
        os.makedirs(config.ACCOUNTS_DIR, exist_ok=True)

        pattern = os.path.join(config.ACCOUNTS_DIR, "*.session")
        for session_path in glob.glob(pattern):
            name = os.path.splitext(os.path.basename(session_path))[0]
            json_path = os.path.join(config.ACCOUNTS_DIR, f"{name}.json")

            if not os.path.isfile(json_path):
                print(f"[WARN] No .json found for session: {name}, skipping")
                continue

            self.accounts.append(Account(name, session_path, json_path))
            print(f"[LOADED] {name}")

        if not self.accounts:
            raise RuntimeError(
                f"No valid .session+.json pairs found in {config.ACCOUNTS_DIR}"
            )

    def get_next_active(self, last_index: int) -> tuple[int, "Account | None"]:
        n = len(self.accounts)
        for offset in range(1, n + 1):
            idx = (last_index + offset) % n
            acc = self.accounts[idx]
            if acc.connected and not acc.is_sleeping:
                return idx, acc

        return last_index, None
