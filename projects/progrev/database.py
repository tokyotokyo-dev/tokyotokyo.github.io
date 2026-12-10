import sqlite3
from datetime import datetime

class Database:
    def __init__(self, db_path="warmer.db"):
        self.conn = sqlite3.connect(db_path, check_same_thread=False)
        self.create_tables()

    def create_tables(self):
        with self.conn:
            self.conn.execute("""
                CREATE TABLE IF NOT EXISTS accounts (
                    session_name TEXT PRIMARY KEY,
                    proxy TEXT,
                    current_day INTEGER DEFAULT 1,
                    last_activity DATE,
                    status TEXT DEFAULT 'active'
                )
            """)
            self.conn.execute("""
                CREATE TABLE IF NOT EXISTS account_chats (
                    session_name TEXT,
                    chat_id INTEGER,
                    chat_title TEXT,
                    PRIMARY KEY (session_name, chat_id)
                )
            """)

    def get_account(self, session_name):
        cursor = self.conn.cursor()
        cursor.execute("SELECT * FROM accounts WHERE session_name = ?", (session_name,))
        return cursor.fetchone()

    def update_day(self, session_name, day):
        with self.conn:
            self.conn.execute("UPDATE accounts SET current_day = ?, last_activity = ? WHERE session_name = ?", 
                             (day, datetime.now().date().isoformat(), session_name))

    def add_account(self, session_name, proxy):
        with self.conn:
            self.conn.execute("INSERT INTO accounts (session_name, proxy) VALUES (?, ?) "
                              "ON CONFLICT(session_name) DO UPDATE SET proxy = excluded.proxy",
                             (session_name, proxy))

    def add_chat(self, session_name, chat_id, chat_title):
        with self.conn:
            self.conn.execute("INSERT OR IGNORE INTO account_chats VALUES (?, ?, ?)", 
                             (session_name, chat_id, chat_title))

    def get_random_chat(self, session_name):
        cursor = self.conn.cursor()
        cursor.execute("SELECT chat_id FROM account_chats WHERE session_name = ? ORDER BY RANDOM() LIMIT 1", (session_name,))
        res = cursor.fetchone()
        return res[0] if res else None

    def has_run_today(self, session_name):
        account = self.get_account(session_name)
        return bool(account and account[3] == datetime.now().date().isoformat())

    def close(self):
        self.conn.close()
