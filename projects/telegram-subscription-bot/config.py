from pydantic import BaseModel
from pydantic_settings import BaseSettings, SettingsConfigDict


class Plan(BaseModel):
    days: int
    label: str
    price_rub: int
    price_stars: int
    price_crypto: float


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    BOT_TOKEN: str
    DATABASE_URL: str = "sqlite+aiosqlite:///data/bot.db"
    PROXY_URL: str = ""
    ADMIN_IDS: str = ""
    CRYPTOBOT_API_TOKEN: str = ""
    VPN_INSTRUCTION_LINK: str = ""
    HOW_TO_USE_LINK: str = ""
    SUPPORT_LINK: str = ""

    REFERRAL_BONUS_AMOUNT: float = 50.0
    REFERRAL_BONUS_PERCENT: float = 30.0


settings = Settings()


def get_admin_ids() -> list[int]:
    raw = settings.ADMIN_IDS.strip().strip('"').strip("'")
    if not raw:
        return []
    result = []
    for x in raw.split(","):
        x = x.strip().strip('"').strip("'")
        if x:
            try:
                result.append(int(x))
            except ValueError:
                pass
    return result

PLANS: list[Plan] = [
    Plan(days=30, label="30 дней", price_rub=199, price_stars=250, price_crypto=2.0),
    Plan(days=90, label="3 месяца", price_rub=449, price_stars=560, price_crypto=4.5),
    Plan(days=180, label="6 месяцев", price_rub=899, price_stars=1120, price_crypto=9.0),
    Plan(days=365, label="12 месяцев", price_rub=1249, price_stars=1560, price_crypto=12.5),
]