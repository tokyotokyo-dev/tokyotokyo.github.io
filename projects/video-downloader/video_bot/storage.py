import json
import secrets
import sqlite3
import time
from pathlib import Path

from .models import AdmissionError, Job, Selection


class Store:
    """Small SQLite transactions run on the application's event-loop thread."""

    def __init__(self, path: Path | str):
        self.db = sqlite3.connect(str(path), timeout=2, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA busy_timeout=2000")
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS selections (
                id TEXT PRIMARY KEY, url TEXT NOT NULL, creator_id INTEGER NOT NULL,
                owner_id INTEGER, chat_id INTEGER, qualities TEXT NOT NULL,
                expires_at REAL NOT NULL, consumed INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS selection_expiry ON selections(expires_at);
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY, request_key TEXT UNIQUE NOT NULL,
                user_id INTEGER NOT NULL, chat_id INTEGER NOT NULL, message_id INTEGER,
                url TEXT NOT NULL, quality TEXT NOT NULL, state TEXT NOT NULL,
                error TEXT, created_at REAL NOT NULL, updated_at REAL NOT NULL
            );
            CREATE INDEX IF NOT EXISTS jobs_state ON jobs(state, created_at);
            CREATE INDEX IF NOT EXISTS jobs_user ON jobs(user_id, state);
        """)

    def close(self) -> None:
        self.db.close()

    def cleanup(self) -> None:
        now = time.time()
        self.db.execute("DELETE FROM selections WHERE expires_at <= ?", (now,))
        self.db.execute("DELETE FROM jobs WHERE state IN ('succeeded', 'failed') AND updated_at < ?", (now - 7 * 86400,))

    def recover(self) -> int:
        cursor = self.db.execute(
            "UPDATE jobs SET state='failed', error='interrupted', updated_at=? WHERE state='running'",
            (time.time(),),
        )
        return cursor.rowcount

    def add_selection(self, url: str, creator_id: int, qualities: tuple[str, ...],
                      ttl: int, chat_id: int | None = None, *, shared: bool = False) -> Selection:
        self.cleanup()
        self.db.execute(
            "DELETE FROM selections WHERE id IN (SELECT id FROM selections WHERE creator_id=? ORDER BY expires_at DESC LIMIT -1 OFFSET 19)",
            (creator_id,),
        )
        if self.db.execute("SELECT COUNT(*) FROM selections").fetchone()[0] >= 2000:
            raise AdmissionError("Слишком много запросов. Попробуй позже.")
        token = secrets.token_urlsafe(9)
        expires = time.time() + ttl
        owner = None if shared else creator_id
        self.db.execute(
            "INSERT INTO selections (id,url,creator_id,owner_id,chat_id,qualities,expires_at) VALUES (?,?,?,?,?,?,?)",
            (token, url, creator_id, owner, chat_id, json.dumps(qualities), expires),
        )
        return Selection(token, url, owner, chat_id, qualities, expires, False)

    def get_selection(self, token: str) -> Selection | None:
        row = self.db.execute("SELECT * FROM selections WHERE id=?", (token,)).fetchone()
        if row is None or row["expires_at"] <= time.time():
            return None
        return Selection(row["id"], row["url"], row["owner_id"], row["chat_id"],
                         tuple(json.loads(row["qualities"])), row["expires_at"], bool(row["consumed"]))

    def can_accept(self, user_id: int, capacity: int, interval: float) -> None:
        if self.db.execute("SELECT 1 FROM jobs WHERE user_id=? AND state IN ('queued','running') LIMIT 1", (user_id,)).fetchone():
            raise AdmissionError("У тебя уже есть задание в очереди или на загрузке.")
        if self.db.execute("SELECT COUNT(*) FROM jobs WHERE state IN ('queued','running')").fetchone()[0] >= capacity:
            raise AdmissionError("Очередь заполнена. Попробуй позже.")
        row = self.db.execute("SELECT MAX(created_at) FROM jobs WHERE user_id=?", (user_id,)).fetchone()
        if row[0] is not None and time.time() - row[0] < interval:
            raise AdmissionError("Подожди несколько секунд перед следующим запросом.")

    def enqueue(self, *, token: str, quality: str, user_id: int, chat_id: int,
                message_id: int | None, request_key: str, capacity: int, interval: float) -> Job:
        self.db.execute("BEGIN IMMEDIATE")
        try:
            existing = self.db.execute("SELECT * FROM jobs WHERE request_key=?", (request_key,)).fetchone()
            if existing:
                raise AdmissionError("Этот запрос уже принят.")
            selection = self.get_selection(token)
            if selection is None:
                raise AdmissionError("Время выбора истекло. Отправь ссылку ещё раз.")
            if selection.owner_id is not None and (selection.owner_id != user_id or selection.chat_id != chat_id):
                raise AdmissionError("Этот выбор принадлежит другому пользователю.")
            if selection.consumed:
                raise AdmissionError("Этот запрос уже принят.")
            if quality not in selection.qualities:
                raise AdmissionError("Недоступное качество.")
            self.can_accept(user_id, capacity, interval)
            now = time.time()
            job_id = secrets.token_hex(6)
            self.db.execute(
                "INSERT INTO jobs (id,request_key,user_id,chat_id,message_id,url,quality,state,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'queued',?,?)",
                (job_id, request_key, user_id, chat_id, message_id, selection.url, quality, now, now),
            )
            if selection.owner_id is not None:
                self.db.execute("UPDATE selections SET consumed=1 WHERE id=?", (token,))
            self.db.execute("COMMIT")
            return Job(job_id, user_id, chat_id, message_id, selection.url, quality, "queued")
        except BaseException:
            self.db.execute("ROLLBACK")
            raise

    def set_message(self, job_id: str, message_id: int) -> None:
        self.db.execute("UPDATE jobs SET message_id=?, updated_at=? WHERE id=?", (message_id, time.time(), job_id))

    def claim(self) -> Job | None:
        self.db.execute("BEGIN IMMEDIATE")
        try:
            row = self.db.execute("SELECT * FROM jobs WHERE state='queued' ORDER BY created_at, rowid LIMIT 1").fetchone()
            if row is None:
                self.db.execute("COMMIT")
                return None
            self.db.execute("UPDATE jobs SET state='running', updated_at=? WHERE id=?", (time.time(), row["id"]))
            self.db.execute("COMMIT")
            return Job(row["id"], row["user_id"], row["chat_id"], row["message_id"], row["url"], row["quality"], "running")
        except BaseException:
            self.db.execute("ROLLBACK")
            raise

    def finish(self, job_id: str, *, error: str | None = None) -> None:
        self.db.execute("UPDATE jobs SET state=?, error=?, updated_at=? WHERE id=?",
                        ("failed" if error else "succeeded", error, time.time(), job_id))
