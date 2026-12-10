Telegram Video Downloader

РУССКИЙ

Telegram-бот на aiogram 3 и yt-dlp. Точка входа: python main.py.
Нужны Python 3.11+, FFmpeg и ffprobe в PATH. Для YouTube установите
Deno — поддерживаемый yt-dlp JavaScript runtime.

Установка в Windows PowerShell:

    python -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    Copy-Item .env.example .env

Укажите собственный BOT_TOKEN в .env. При необходимости включите inline-режим
бота через @BotFather. COOKIES_PATH можно указать для своего локального файла
cookies в формате Netscape. Этот файл в комплект не входит.

    .\.venv\Scripts\python.exe main.py --check
    .\.venv\Scripts\python.exe main.py

На macOS/Linux используйте .venv/bin/python и cp .env.example .env.
После активации окружения доступны python main.py и python -m video_bot.
--env-file позволяет задать другой путь к .env.

Возможности:
- В личном чате бот принимает одну ссылку и предлагает доступные разрешения и аудио.
- В inline-режиме создаётся временная ссылка в личный чат. Загрузка начинается
  после нажатия кнопки выбора качества; повторное нажатие не дублирует задание.
- SQLite хранит задания и временные варианты выбора. Очередь ограничена,
  загрузки выполняются несколькими worker-задачами, отправки — по одной.
- Есть лимиты длительности, размера файла, частоты запросов и времени выполнения.
- Плейлисты и прямые трансляции отклоняются. ALLOWED_HOSTS задаёт домены источников,
  ALLOWED_USER_IDS — доступ пользователей; пустое значение разрешает всех.
- Каждое задание использует отдельный временный каталог. При завершении или ошибке
  файлы очищаются; при таймауте или отмене останавливается дерево процессов yt-dlp.
- MP3 отправляется как аудио, MP4 — как видео, другие контейнеры — как документы.
- После перезапуска выполнявшиеся задания помечаются ошибкой, ожидающие остаются
  в очереди. Старые каталоги job-* очищаются. Прерванная отправка не повторяется.

По умолчанию используется обычный Telegram Bot API с лимитом файла 49 000 000 байт.
Для своего Local Bot API Server задайте BOT_API_BASE_URL=http://localhost:8081
без пути и токена. Сервер нужно запустить отдельно; лимит по умолчанию —
2 000 000 000 байт. Параметры очереди, таймаутов и лимитов есть в .env.example.

Проверки без Telegram и скачиваний:

    python -B -m unittest discover -s tests -v
    python -m compileall -q video_bot tests

--check проверяет настройки и наличие FFmpeg/ffprobe без обращения в Telegram.
Доступность отдельных сайтов и работа через реальный Telegram проверяются отдельно.

В этой копии только приложение и тесты. AI-компоненты, альтернативные старые
реализации, настройки редакторов, .env, реальные cookies, база и медиа не включены.

ENGLISH

An aiogram 3 / yt-dlp Telegram bot. Entry point: python main.py.
Requires Python 3.11+, FFmpeg and ffprobe in PATH. Install Deno, a JavaScript
runtime supported by yt-dlp, for YouTube downloads.

Windows PowerShell setup:

    python -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    Copy-Item .env.example .env

Set your own BOT_TOKEN in .env. Enable inline mode through @BotFather if needed.
COOKIES_PATH optionally points to your own local Netscape cookies file;
no cookies file is bundled.

    .\.venv\Scripts\python.exe main.py --check
    .\.venv\Scripts\python.exe main.py

On macOS/Linux use .venv/bin/python and cp .env.example .env.
After activating the environment, python main.py and python -m video_bot work.
Use --env-file to select another .env path.

Behaviour:
- Private chats accept one video URL and offer available resolutions and audio.
- Inline results open temporary private-chat links. A quality button starts the
  download; repeated clicks do not create duplicate jobs.
- SQLite stores jobs and temporary selections. The queue is bounded, download
  workers run concurrently, and uploads run one at a time.
- Duration, file size, request rate and execution time are limited.
- Playlists and live streams are rejected. ALLOWED_HOSTS controls source domains;
  ALLOWED_USER_IDS controls access, with an empty value allowing all users.
- Each job has a temporary directory that is cleaned on completion or failure.
  Timeout and cancellation terminate the yt-dlp process tree.
- MP3 is sent as audio, MP4 as video, and other containers as documents.
- Restart marks running jobs as failed, keeps queued jobs and removes stale
  job-* directories. Interrupted uploads are not retried automatically.

The regular Telegram Bot API is the default, with a 49,000,000-byte file limit.
For a self-hosted Local Bot API Server set BOT_API_BASE_URL=http://localhost:8081
without a path or token. Run that server separately; the default local file limit
is 2,000,000,000 bytes. Queue settings, timeouts and limits are in .env.example.

Offline checks:

    python -B -m unittest discover -s tests -v
    python -m compileall -q video_bot tests

--check validates settings and FFmpeg/ffprobe without contacting Telegram.
Source-site availability and real Telegram delivery require separate checks.

This copy includes the application and tests. AI components, older alternative
implementations, editor settings, .env, real cookies, database and media are omitted.
