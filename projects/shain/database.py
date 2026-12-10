import sqlite3

from config import DB_PATH


def init_db() -> None:
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        "CREATE TABLE IF NOT EXISTS users ("
        "  user_id INTEGER PRIMARY KEY,"
        "  username TEXT,"
        "  first_name TEXT,"
        "  last_name TEXT,"
        "  joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
        ")"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS stats ("
        "  key TEXT PRIMARY KEY,"
        "  value INTEGER NOT NULL DEFAULT 0"
        ")"
    )
    conn.execute("INSERT OR IGNORE INTO stats (key, value) VALUES ('checks_count', 0)")
    conn.commit()
    conn.close()


def add_user(uid: int, username: str | None, first_name: str | None, last_name: str | None) -> None:
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        "INSERT OR IGNORE INTO users (user_id, username, first_name, last_name) VALUES (?, ?, ?, ?)",
        (uid, username or "", first_name or "", last_name or ""),
    )
    conn.commit()
    conn.close()


def get_user_count() -> int:
    conn = sqlite3.connect(DB_PATH)
    count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    conn.close()
    return count


def get_all_user_ids() -> list[int]:
    conn = sqlite3.connect(DB_PATH)
    users = conn.execute("SELECT user_id FROM users").fetchall()
    conn.close()
    return [u[0] for u in users]


def increment_checks(count: int = 1) -> None:
    conn = sqlite3.connect(DB_PATH)
    conn.execute("UPDATE stats SET value = value + ? WHERE key = 'checks_count'", (count,))
    conn.commit()
    conn.close()


