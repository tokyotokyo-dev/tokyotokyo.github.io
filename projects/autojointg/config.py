import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ACCOUNTS_DIR = os.path.join(BASE_DIR, "accounts")
LINKS_FILE = os.path.join(BASE_DIR, "links.txt")

JOIN_DELAY_MIN = 300
JOIN_DELAY_MAX = 900
JITTER = 0.125

JOINS_PER_SESSION = 3

LONG_SLEEP_MIN = 1800
LONG_SLEEP_MAX = 3600

FLOOD_THRESHOLD = 300
