E = {
    "wave": "5461151367559141950",
    "shield": "5251203410396458957",
    "profile": "5443038326535759644",
    "book": "5282843764451195532",
    "invite": "5461151367559141950",
    "siren": "5395695537687123235",
    "link": "5271604874419647061",
    "card": "5402186569006210455",
    "star": "5438496463044752972",
    "chart": "5231200819986047254",
    "balance": "5409048419211682843",
    "keys": "5296369303661067030",
    "promo": "5460755126761312667",
    "lang": "5447410659077661506",
    "back": "5416117059207572332",
    "faq": "5447644880824181073",
    "support": "5424818078833715060",
    "crypto": "5402186569006210455",
    "sbp": "5427168083074628963",
    "check": "5231012545799666522",
    "pay": "5409048419211682843",
    "success": "5206607081334906820",
    "pending": "5386367538735104399",
    "expired": "5447644880824181073",
    "error": "5210952531676504517",
    "ios": "5282843764451195532",
    "android": "5282843764451195532",
    "windows": "5282843764451195532",
    "device": "5282843764451195532",
    "question": "5436113877181941026",
    "fire": "5424972470023104089",
    "sparkles": "5325547803936572038",
    "plus": "5397916757333654639",
    "crown": "5217822164362739968",
    "info": "5334544901428229844",
    "music": "5463107823946717464",
    "lightning": "5456140674028019486",
    "diamond": "5427168083074628963",
    "lock": "5296369303661067030",
    "megaphone": "5424818078833715060",
    "stop": "5240241223632954241",
    "download": "5406745015365943482",
    "settings": "5341715473882955310",
    "top": "5415655814079723871",
    "new": "5382357040008021292",
    "soon": "5440621591387980068",
    "pin": "5397782960512444700",
    "speech": "5443038326535759644",
    "thought": "5467538555158943525",
}


def emoji(name: str, fallback: str) -> str:
    eid = E.get(name)
    if eid:
        return f'<tg-emoji emoji-id="{eid}">{fallback}</tg-emoji>'
    return fallback


def e(name: str, fallback: str) -> str:
    return emoji(name, fallback)


MAIN_MENU_RU = (
    f"{e('wave', '👋')} Добро пожаловать в главное меню!\n\n"
    f"{e('link', '🔗')} Инструкция по подключению\n"
    "{{vpn_link}}\n"
    f"{e('link', '🔗')} Как пользоваться VPN?\n"
    "{{how_to_link}}\n\n"
    f"{e('book', '📖')}️ Выберите действие:"
)

MAIN_MENU_EN = (
    f"{e('wave', '👋')} Welcome to the main menu!\n\n"
    f"{e('link', '🔗')} Connection guide\n"
    "{{vpn_link}}\n"
    f"{e('link', '🔗')} How to use VPN?\n"
    "{{how_to_link}}\n\n"
    f"{e('book', '📖')}️ Choose an action:"
)

PROFILE_RU = (
    f"{e('profile', '👤')} Мой профиль\n\n"
    f"👥 Пользователь: {{username}}\n"
    f"{e('card', '💳')} Email: {{email}}\n"
    f"{e('balance', '💰')} Баланс: {{balance}}₽\n"
    f"🤝 Приглашено друзей: {{referrals}}\n"
    f"{e('keys', '🔑')} Активных ключей: {{keys}}"
)

PROFILE_EN = (
    f"{e('profile', '👤')} My Profile\n\n"
    f"👥 User: {{username}}\n"
    f"{e('card', '💳')} Email: {{email}}\n"
    f"{e('balance', '💰')} Balance: {{balance}}₽\n"
    f"🤝 Friends invited: {{referrals}}\n"
    f"{e('keys', '🔑')} Active keys: {{keys}}"
)

INVITE_FRIENDS_RU = (
    f"🤝 Реферальная программа\n\n"
    f"{e('megaphone', '📢')} Приглашайте друзей и получайте бонусы:\n"
    f"└ {{bonus_amount}}₽ за каждого нового пользователя\n"
    f"└ {{bonus_percent}}% от пополнений рефералов\n\n"
    f"{e('link', '🔗')} Ваша реферальная ссылка:\n"
    "{{ref_link}}\n\n"
    f"{e('chart', '📊')} Статистика:\n"
    f"└ Приглашено пользователей: {{referrals_count}}\n\n"
    "Бонусы начисляются автоматически при регистрации новых пользователей по вашей ссылке"
)

INVITE_FRIENDS_EN = (
    f"🤝 Referral Program\n\n"
    f"{e('megaphone', '📢')} Invite friends and earn bonuses:\n"
    f"└ {{bonus_amount}}₽ for each new user\n"
    f"└ {{bonus_percent}}% of referral top-ups\n\n"
    f"{e('link', '🔗')} Your referral link:\n"
    "{{ref_link}}\n\n"
    f"{e('chart', '📊')} Statistics:\n"
    f"└ Users invited: {{referrals_count}}\n\n"
    "Bonuses are credited automatically when new users register via your link"
)

VPN_NOT_WORKING_RU = (
    f"{e('siren', '🚨')} Решение проблем с VPN\n\n"
    "• Если перестал работать ключ, смените страну подключения "
    "— это можно сделать прямо в приложении v2raytun/happ.\n"
    "• На работу многих сайтов и приложений, например TikTok, "
    "влияет страна подключения, поэтому при нестабильной работе, "
    "поменяйте страну.\n\n"
    f"{e('question', '❓')} Если ничего не помогло, обратитесь в поддержку."
)

VPN_NOT_WORKING_EN = (
    f"{e('siren', '🚨')} VPN Troubleshooting\n\n"
    "• If your key stops working, change the connection country "
    "— this can be done directly in the v2raytun/happ app.\n"
    "• Many websites and apps, like TikTok, "
    "are affected by the connection country, so if unstable, "
    "switch the country.\n\n"
    f"{e('question', '❓')} If nothing helps, contact support."
)

FAQ_WHITELIST_RU = (
    f"📱 Обход белых списков:\n\n"
    "1) Основная подписка — выдается в виде ссылки. "
    "В нее включены 8 стран, для обычной работы VPN, "
    "а также 4 сервера «Моб операторов» для обхода белых списков.\n\n"
    "3) Дополнительная подписка — самое стабильное решение "
    "для обхода белых списков на данный момент. Подключается "
    "по кнопке «Белые списки», под основной подпиской.\n\n"
    "4) Дополнительная подписка оплачивается по гигабайтам "
    "(2 пробных гигабайта выдаются бесплатно).\n\n"
    "5) Следить за расходом гигабайтов дополнительной подписки "
    "можно прямо в приложении.\n\n"
    f"{e('question', '❓')} Если остались вопросы, обратитесь в поддержку."
)

FAQ_WHITELIST_EN = (
    f"📱 Bypassing whitelists:\n\n"
    "1) Main subscription — provided as a link. "
    "Includes 8 countries for normal VPN use, "
    "plus 4 «Mobile operators» servers for whitelist bypass.\n\n"
    "3) Additional subscription — the most stable solution "
    "for whitelist bypass currently. Activated "
    "via the «Whitelists» button under the main subscription.\n\n"
    "4) Additional subscription is billed per gigabyte "
    "(2 trial gigabytes are provided for free).\n\n"
    "5) Track additional subscription gigabyte usage "
    "directly in the app.\n\n"
    f"{e('question', '❓')} If you have questions, contact support."
)

DEVICE_INSTRUCTION_RU = (
    "{icon} {device}\n\n"
    f"{e('book', '📖')} Инструкция по подключению:\n"
    "{{link}}"
)

DEVICE_INSTRUCTION_EN = (
    "{icon} {device}\n\n"
    f"{e('book', '📖')} Connection guide:\n"
    "{{link}}"
)

SELECT_DEVICE_RU = f"{e('question', '❓')} Выберите ваше устройство для получения подробной инструкции:"
SELECT_DEVICE_EN = f"{e('question', '❓')} Select your device for detailed instructions:"

SELECT_PAYMENT_RU = f"{e('card', '💳')} Выберите метод оплаты:"
SELECT_PAYMENT_EN = f"{e('card', '💳')} Select payment method:"

SELECT_PLAN_RU = f"{e('card', '💳')} Выберите период подписки:"
SELECT_PLAN_EN = f"{e('card', '💳')} Select subscription period:"

MY_BALANCE_RU = f"{e('balance', '💰')} Ваш баланс: {{balance}}₽\n\nИстория пополнений пока пуста."
MY_BALANCE_EN = f"{e('balance', '💰')} Your balance: {{balance}}₽\n\nNo top-up history yet."

MY_BALANCE_HISTORY_RU = f"{e('balance', '💰')} Ваш баланс: {{balance}}₽\n"
MY_BALANCE_HISTORY_EN = f"{e('balance', '💰')} Your balance: {{balance}}₽\n"

MY_KEYS_EMPTY_RU = f"{e('keys', '🔑')} У вас пока нет активных ключей."
MY_KEYS_EMPTY_EN = f"{e('keys', '🔑')} You have no active keys yet."

MY_KEYS_HEADER_RU = f"{e('keys', '🔑')} Ваши ключи:\n"
MY_KEYS_HEADER_EN = f"{e('keys', '🔑')} Your keys:\n"

MY_KEYS_ITEM_RU = "• Подписка на {days} дн. | Истекает: {expires}"
MY_KEYS_ITEM_EN = "• {days}-day subscription | Expires: {expires}"

PROMO_PROMPT_RU = f"{e('promo', '🎁')} Введите промокод:"
PROMO_PROMPT_EN = f"{e('promo', '🎁')} Enter promo code:"

PROMO_SUCCESS_RU = (
    f"{e('invite', '🎉')} Промокод «{{code}}» активирован!\n\n"
    f"{e('keys', '🔑')} Вы получили подписку на {{days}} дн.\n"
    f"📅 Действует до: {{expires}}"
)

PROMO_SUCCESS_EN = (
    f"{e('invite', '🎉')} Promo code «{{code}}» activated!\n\n"
    f"{e('keys', '🔑')} You received a {{days}}-day subscription.\n"
    f"📅 Valid until: {{expires}}"
)

LANGUAGE_CHANGED_RU = f"{e('lang', '🌐')} Язык изменён на Русский 🇷🇺."
LANGUAGE_CHANGED_EN = f"{e('lang', '🌐')} Language changed to English 🇬🇧."

CRYPTO_INVOICE_RU = (
    f"{e('card', '💳')} Вы выбрали: {{plan_label}} за {{price}}{{currency}}\n\n"
    f"📄 Заказ #{{payment_id}}\n"
    f"{e('crypto', '💱')} Оплатите по ссылке ниже, затем нажмите «Проверить оплату»."
)

CRYPTO_INVOICE_EN = (
    f"{e('card', '💳')} You selected: {{plan_label}} for {{price}}{{currency}}\n\n"
    f"📄 Order #{{payment_id}}\n"
    f"{e('crypto', '💱')} Pay via the link below, then press «Check Payment»."
)

CRYPTO_UNAVAILABLE_RU = (
    f"{e('card', '💳')} Вы выбрали: {{plan_label}} за {{price}}{{currency}}\n\n"
    f"{e('error', '⚠️')}️ Крипто-шлюз временно недоступен. Попробуйте другой способ оплаты."
)

CRYPTO_UNAVAILABLE_EN = (
    f"{e('card', '💳')} You selected: {{plan_label}} for {{price}}{{currency}}\n\n"
    f"{e('error', '⚠️')}️ Crypto gateway temporarily unavailable. Try another payment method."
)

STARS_INVOICE_RU = (
    f"{e('star', '⭐️')}️ Вы выбрали: {{plan_label}} за {{price}}⭐\n\n"
    f"📄 Заказ #{{payment_id}}\n"
    f"{e('card', '💳')} Счёт выставлен — оплатите его в чате."
)

STARS_INVOICE_EN = (
    f"{e('star', '⭐️')}️ You selected: {{plan_label}} for {{price}}⭐\n\n"
    f"📄 Order #{{payment_id}}\n"
    f"{e('card', '💳')} Invoice sent — pay it in the chat."
)

SBP_STUB_RU = (
    f"{e('card', '💳')} Вы выбрали: {{plan_label}} за {{price}}{{currency}}\n\n"
    f"📄 Заказ #{{payment_id}} создан.\n"
    "Способ оплаты: СБП\n"
    f"{e('error', '⚠️')}️ Оплата через СБП временно недоступна."
)

SBP_STUB_EN = (
    f"{e('card', '💳')} You selected: {{plan_label}} for {{price}}{{currency}}\n\n"
    f"📄 Order #{{payment_id}} created.\n"
    "Payment method: SBP\n"
    f"{e('error', '⚠️')}️ SBP payments temporarily unavailable."
)

PAYMENT_ERROR_RU = f"{e('error', '⚠️')}️ Ошибка создания платежа. Попробуйте ещё раз."
PAYMENT_ERROR_EN = f"{e('error', '⚠️')}️ Payment creation error. Please try again."

STARS_SUCCESS_RU = (
    f"{e('success', '✅')} Оплата звёздами прошла успешно!\n\n"
    f"{e('keys', '🔑')} Подписка на {{days}} дн. активирована.\n"
    f"📅 Действует до: {{expires}}"
)

STARS_SUCCESS_EN = (
    f"{e('success', '✅')} Stars payment successful!\n\n"
    f"{e('keys', '🔑')} {{days}}-day subscription activated.\n"
    f"📅 Valid until: {{expires}}"
)

CRYPTO_SUCCESS_RU = (
    f"{e('success', '✅')} Оплата получена!\n\n"
    f"{e('keys', '🔑')} Подписка на {{days}} дн. активирована.\n"
    f"📅 Действует до: {{expires}}"
)

CRYPTO_SUCCESS_EN = (
    f"{e('success', '✅')} Payment received!\n\n"
    f"{e('keys', '🔑')} {{days}}-day subscription activated.\n"
    f"📅 Valid until: {{expires}}"
)

CHECK_PENDING_RU = f"{e('pending', '⏳')} Платёж ещё не поступил. Попробуйте позже."
CHECK_PENDING_EN = f"{e('pending', '⏳')} Payment not yet received. Try again later."

INVOICE_EXPIRED_RU = f"{e('expired', '⏰')} Счёт истёк. Создайте новый платёж."
INVOICE_EXPIRED_EN = f"{e('expired', '⏰')} Invoice expired. Create a new payment."


def t(key: str, lang: str = "ru") -> str:
    return globals().get(f"{key.upper()}_{lang.upper()}", key)