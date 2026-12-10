TELEGRAM SUBSCRIPTION BOT TEMPLATE | ШАБЛОН TELEGRAM-БОТА ПОДПИСОК
===================================================================

РУССКИЙ
-------

Это шаблон Telegram-бота подписок на Python с aiogram 3, SQLAlchemy и SQLite.
В проекте сохранены исходная структура обработчиков, меню, административные
функции и интеграции платежей.

Возможности исходного шаблона
- /start, меню пользователя, профиль, язык, реферальная ссылка и промокоды.
- Админ-команда /admin: статистика, создание/редактирование промокодов,
  рассылка пользователям из базы.
- Создание и проверка счетов CryptoBot.
- Счета Telegram Stars и обработка успешной оплаты.
- SQLAlchemy-модели и асинхронная работа с SQLite.

Запуск (Windows PowerShell)
Требуется Python 3.10 или новее. В корне проекта выполните:

    py -3.11 -m venv .venv
    .\.venv\Scripts\Activate.ps1
    python -m pip install --upgrade pip
    python -m pip install -r requirements.txt
    Copy-Item .env.example .env

Заполните .env и только затем запускайте:

    python main.py

Для запуска нужен BOT_TOKEN. Укажите ADMIN_IDS как список Telegram ID через
запятую. CRYPTOBOT_API_TOKEN нужен для счетов CryptoBot; PROXY_URL необязателен.
VPN_INSTRUCTION_LINK, HOW_TO_USE_LINK и SUPPORT_LINK оставлены пустыми — задайте
свои адреса. DATABASE_URL по умолчанию указывает на data/bot.db.
При запуске приложение создаёт каталог базы и таблицы; база данных в копию
проекта не включена.

Примечания по реальной работе
Запуск main.py начинает Telegram polling и использует сеть. Обработчики
CryptoBot и Telegram Stars работают с реальными API при соответствующей
конфигурации. Не указывайте настоящие ключи в публичном репозитории.

В исходном проекте СБП показан как заглушка, а автоматическая выдача VPN-доступа
не реализована: модель хранит запись ключа, но код не подключает VPN-панель и не
создаёт конфигурацию доступа. Перед эксплуатацией проверьте бизнес-логику,
безопасность, миграции и обработку повторных/неподтверждённых платежей. Команда
рассылки отправляет сообщение пользователям из базы; используйте её только в
своём развертывании с разрешёнными получателями.

ENGLISH
-------

A Python subscription Telegram bot template using aiogram 3, SQLAlchemy and
SQLite. The source project structure is retained, including its user/admin
handlers, menu flows and payment integrations.

Included source features
- /start, user menu, profile, language selection, referrals and promo codes.
- /admin: statistics, promo-code management and a broadcast to database users.
- CryptoBot invoice creation and status checks.
- Telegram Stars invoices and successful-payment handling.
- SQLAlchemy models and asynchronous SQLite access.

Run (Windows PowerShell)
Python 3.10 or newer is required. From this directory:

    py -3.11 -m venv .venv
    .\.venv\Scripts\Activate.ps1
    python -m pip install --upgrade pip
    python -m pip install -r requirements.txt
    Copy-Item .env.example .env

Edit .env, then start the bot:

    python main.py

BOT_TOKEN is required. Set ADMIN_IDS to comma-separated Telegram IDs.
CRYPTOBOT_API_TOKEN is needed for CryptoBot invoices; PROXY_URL is optional.
VPN_INSTRUCTION_LINK, HOW_TO_USE_LINK and SUPPORT_LINK are blank and should be
set to your own URLs. DATABASE_URL defaults to data/bot.db. At startup the app
creates the database directory and tables; no database is included in this copy.

Live-operation notes
Running main.py starts Telegram polling and uses the network. CryptoBot and
Telegram Stars handlers use real provider APIs when configured. Never commit
real credentials to a public repository.

In the source project, SBP is a placeholder and automatic VPN provisioning is
not implemented: the model stores a key record, but the code does not connect to
a VPN control panel or create access configurations. Review business logic,
security, migrations and duplicate/unconfirmed payment handling before
production use. The broadcast command sends to users in the database; use it
only in your own deployment and with appropriate recipients.
