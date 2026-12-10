CHECKER TIKTOK + YOUTUBE

Что делает
Telegram-бот получает публичные сведения о профилях TikTok, каналах и
отдельных видео YouTube. Для TikTok используется TikTokApi и Playwright;
YouTube-страницы разбираются через HTTP-запросы. Это не официальная интеграция,
а извлечение данных со страниц. Разметка сайтов и доступность сведений меняются.

Возможности
- Публичные просмотры, отметки «Нравится», подписчики и список последних видео
  TikTok; статистика показанных видео и дополнительные доступные поля профиля.
- Статистика YouTube-канала и видео, пагинационные сведения и кнопка обновления.
- Администратор может посмотреть число зарегистрированных пользователей и
  отправить им текстовое сообщение либо фото. /cancel отменяет ожидание рассылки.
- Список Telegram ID, usernames и имена сохраняются в локальной SQLite-базе для
  работы функций регистрации и рассылки. Храните базу с ограниченным доступом.

Проверка низких просмотров TikTok является простой эвристикой по последним
полученным видео. Это не статус «теневого бана» и не подтверждение ограничения
со стороны TikTok. Гео берётся только из доступных полей видео. Дата профиля
показывается только если она присутствует в ответе сервиса.

Установка (Python 3.11 или 3.12)
1. Установите зависимости: python -m pip install -r requirements.txt
2. Установите браузер: playwright install chromium
3. Скопируйте .env.example в .env.
4. Создайте бота через @BotFather и впишите BOT_TOKEN в .env.
5. Укажите собственный Telegram ID в ADMIN_IDS. Несколько ID разделяйте запятыми.
6. При желании задайте CHANNEL_URL и BOT_DISPLAY_NAME. Для сервера оставьте
   TIKTOK_HEADLESS=true.
7. Запустите: python main.py

Команды
/start — открыть меню и выбрать TikTok либо YouTube.
/admin — статистика пользователей и рассылка, только для ADMIN_IDS.
/cancel — отменить ожидающее сообщение рассылки.

После выбора TikTok отправьте @username или ссылку на профиль. Доступны несколько
имён или ссылок в одном сообщении. После выбора YouTube можно отправить @handle,
ссылку на канал или видео. Распознаются ссылки /watch, /shorts, /live, /embed и
youtu.be. Для одного @handle выберите нужную платформу до отправки.

В архив не включены пользовательская база, настоящий .env, исходная картинка,
кэш Python и настройки прокси. Шаблон .env.example включён; BOT_TOKEN,
ADMIN_IDS и CHANNEL_URL в нём пустые. Прокси в этой версии не используются.
Бот выполняет сетевые запросы к TikTok и YouTube. Используйте его с учётом
актуальных правил платформ и не отправляйте массовые сообщения без согласия
получателей. Надёжность парсинга текущих страниц и работа с реальными аккаунтами
отдельно не подтверждены.

--- English ---

This Telegram bot fetches publicly available TikTok profile information and
YouTube channel/video details. TikTok uses TikTokApi with Playwright; YouTube
pages are parsed over HTTP. This is page scraping, not an official API
integration. Page changes and access limits can break the parsers.

Install Python 3.11 or 3.12, run `python -m pip install -r requirements.txt`,
then `playwright install chromium`. Copy `.env.example` to `.env`, set your
BotFather token, and put your own Telegram ID(s) in ADMIN_IDS. Start with
`python main.py`. Set TIKTOK_HEADLESS=true on a headless host.

`/start` opens the checker menu. `/admin` provides a user count and a text/photo
broadcast for configured administrators. `/cancel` cancels a pending broadcast.
The SQLite database stores Telegram IDs, usernames and names for registration
and broadcasts. Keep it private and protect access to it.

TikTok low-view output is only a simple heuristic over fetched recent videos. It
does not establish a shadow-ban or account restriction. Proxies are not used.
The archive excludes databases, the actual .env file, caches, the original banner,
and proxy settings. It includes .env.example with empty BOT_TOKEN, ADMIN_IDS,
and CHANNEL_URL values. Scraping behavior and real-account operation have not been
verified. Follow the platforms' current rules and do not send unsolicited bulk
messages.
