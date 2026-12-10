from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from aiogram.utils.keyboard import InlineKeyboardBuilder
from aiogram.filters.callback_data import CallbackData

from config import settings, PLANS


class PlanCallback(CallbackData, prefix="plan"):
    days: int
    method: str


BTN = {
    "get_vpn": {"ru": "\U0001f6e1 Получить VPN", "en": "\U0001f6e1 Get VPN"},
    "profile": {"ru": "\U0001f464 Мой профиль", "en": "\U0001f464 My Profile"},
    "how_to": {"ru": "\U0001f4d6 Как подключить VPN", "en": "\U0001f4d6 How to Connect"},
    "invite": {"ru": "\U0001f389 Пригласить друзей", "en": "\U0001f389 Invite Friends"},
    "support": {"ru": "\U0001f6a8 Не работает VPN?", "en": "\U0001f6a8 VPN Not Working?"},
    "ios": {"ru": "\U0001f34e iOS", "en": "\U0001f34e iOS"},
    "android": {"ru": "\U0001f916 Android", "en": "\U0001f916 Android"},
    "windows": {"ru": "\U0001fa9f Windows", "en": "\U0001fa9f Windows"},
    "balance": {"ru": "\U0001f4b0 Мой баланс", "en": "\U0001f4b0 My Balance"},
    "keys": {"ru": "\U0001f511 Мои ключи", "en": "\U0001f511 My Keys"},
    "promo": {"ru": "\U0001f381 Активировать промокод", "en": "\U0001f381 Activate Promo"},
    "language": {"ru": "\U0001f310 Сменить язык", "en": "\U0001f310 Change Language"},
    "back": {"ru": "\u2b05\ufe0f Назад", "en": "\u2b05\ufe0f Back"},
    "faq": {"ru": "\U0001f4cb FAQ белые списки", "en": "\U0001f4cb FAQ Whitelists"},
    "support_ch": {"ru": "\U0001f4de Поддержка", "en": "\U0001f4de Support"},
    "cryptobot": {"ru": "\U0001f4b1 CryptoBOT", "en": "\U0001f4b1 CryptoBOT"},
    "stars": {"ru": "\u2b50\ufe0f Звезды", "en": "\u2b50\ufe0f Stars"},
    "sbp": {"ru": "\U0001f3e6 СБП", "en": "\U0001f3e6 SBP"},
    "lang_ru": {"ru": "\U0001f1f7\U0001f1fa Русский", "en": "\U0001f1f7\U0001f1fa Russian"},
    "lang_en": {"ru": "\U0001f1ec\U0001f1e7 English", "en": "\U0001f1ec\U0001f1e7 English"},
    "get_vpn_t": {"ru": "Получить VPN", "en": "Get VPN"},
    "invite_t": {"ru": "Пригласить друзей", "en": "Invite Friends"},
    "support_t": {"ru": "Не работает VPN?", "en": "VPN Not Working?"},
    "cryptobot_t": {"ru": "CryptoBOT", "en": "CryptoBOT"},
    "stars_t": {"ru": "Звезды", "en": "Stars"},
    "pay_crypto": {"ru": "\U0001f4b3 Оплатить криптой", "en": "\U0001f4b3 Pay with Crypto"},
    "check_pay": {"ru": "\U0001f50d Проверить оплату", "en": "\U0001f50d Check Payment"},
}

BTN_BACK = "\u2b05\ufe0f Назад"

EMOJI_SHIELD = "5251203410396458957"
EMOJI_CELEBRATION = "5461151367559141950"
EMOJI_SIREN = "5395695537687123235"
EMOJI_CURRENCY = "5402186569006210455"
EMOJI_STAR = "5438496463044752972"


def btn(key: str, lang: str = "ru") -> str:
    return BTN.get(key, {}).get(lang, key)


def get_main_menu(lang: str = "ru") -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    builder.row(InlineKeyboardButton(
        text=btn("get_vpn_t", lang),
        callback_data="get_vpn",
        icon_custom_emoji_id=EMOJI_SHIELD,
        style="primary",
    ))
    builder.row(
        InlineKeyboardButton(text=btn("profile", lang), callback_data="profile"),
        InlineKeyboardButton(text=btn("how_to", lang), callback_data="how_to_connect"),
    )
    builder.row(InlineKeyboardButton(
        text=btn("invite_t", lang),
        callback_data="invite_friends",
        icon_custom_emoji_id=EMOJI_CELEBRATION,
    ))
    builder.row(InlineKeyboardButton(
        text=btn("support_t", lang),
        callback_data="vpn_not_working",
        icon_custom_emoji_id=EMOJI_SIREN,
        style="danger",
    ))
    return builder.as_markup()


def get_device_keyboard(lang: str = "ru") -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    builder.row(InlineKeyboardButton(text=btn("ios", lang), callback_data="device_ios"))
    builder.row(InlineKeyboardButton(text=btn("android", lang), callback_data="device_android"))
    builder.row(InlineKeyboardButton(text=btn("windows", lang), callback_data="device_windows"))
    builder.row(InlineKeyboardButton(text=btn("back", lang), callback_data="back_to_menu"))
    return builder.as_markup()


def get_profile_keyboard(lang: str = "ru") -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    builder.row(InlineKeyboardButton(text=btn("balance", lang), callback_data="my_balance"))
    builder.row(InlineKeyboardButton(text=btn("keys", lang), callback_data="my_keys"))
    builder.row(InlineKeyboardButton(text=btn("promo", lang), callback_data="activate_promo"))
    builder.row(InlineKeyboardButton(text=btn("language", lang), callback_data="change_language"))
    builder.row(InlineKeyboardButton(text=btn("back", lang), callback_data="back_to_menu"))
    return builder.as_markup()


def get_back_keyboard(lang: str = "ru") -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    builder.row(InlineKeyboardButton(text=btn("back", lang), callback_data="back_to_menu"))
    return builder.as_markup()


def get_support_keyboard(lang: str = "ru") -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    builder.row(InlineKeyboardButton(text=btn("faq", lang), callback_data="faq_whitelist"))
    builder.row(InlineKeyboardButton(text=btn("support_ch", lang), url=settings.SUPPORT_LINK))
    builder.row(InlineKeyboardButton(text=btn("back", lang), callback_data="back_to_menu"))
    return builder.as_markup()


def get_faq_keyboard(lang: str = "ru") -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    builder.row(InlineKeyboardButton(text=btn("support_ch", lang), url=settings.SUPPORT_LINK))
    builder.row(InlineKeyboardButton(text=btn("back", lang), callback_data="back_to_menu"))
    return builder.as_markup()


def get_payment_keyboard(lang: str = "ru") -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    builder.row(InlineKeyboardButton(
        text=btn("cryptobot_t", lang),
        callback_data="pay_cryptobot",
        icon_custom_emoji_id=EMOJI_CURRENCY,
    ))
    builder.row(InlineKeyboardButton(
        text=btn("stars_t", lang),
        callback_data="pay_stars",
        icon_custom_emoji_id=EMOJI_STAR,
    ))
    builder.row(InlineKeyboardButton(text=btn("sbp", lang), callback_data="pay_sbp"))
    builder.row(InlineKeyboardButton(text=btn("back", lang), callback_data="back_to_menu"))
    return builder.as_markup()


PRICE_CURRENCY = {
    "cryptobot": ("price_crypto", "$"),
    "stars": ("price_stars", "\u2b50"),
    "sbp": ("price_rub", "\u20bd"),
}


def get_plan_keyboard(payment_method: str, lang: str = "ru") -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    price_field, currency = PRICE_CURRENCY.get(payment_method, ("price_rub", "\u20bd"))
    for plan in PLANS:
        price = getattr(plan, price_field)
        if isinstance(price, float) and price == int(price):
            price = int(price)
        builder.row(InlineKeyboardButton(
            text=f"{plan.label} = {price}{currency}",
            callback_data=PlanCallback(days=plan.days, method=payment_method).pack(),
        ))
    builder.row(InlineKeyboardButton(text=btn("back", lang), callback_data="back_to_menu"))
    return builder.as_markup()


def get_language_keyboard(lang: str = "ru") -> InlineKeyboardMarkup:
    builder = InlineKeyboardBuilder()
    builder.row(InlineKeyboardButton(text=btn("lang_ru", lang), callback_data="set_lang_ru"))
    builder.row(InlineKeyboardButton(text=btn("lang_en", lang), callback_data="set_lang_en"))
    builder.row(InlineKeyboardButton(text=btn("back", lang), callback_data="back_to_menu"))
    return builder.as_markup()