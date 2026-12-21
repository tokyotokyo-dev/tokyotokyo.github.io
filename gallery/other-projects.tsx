import { useLocale } from '../mini-apps/shared/preferences'
import './other-projects.css'

export function OtherProjects() {
  const locale = useLocale()
  const text = (ru: string, en: string) => locale === 'ru' ? ru : en
  return <section className="other-projects" aria-label={text('Другие проекты', 'Other projects')}>
    <article className="download-project" id="progrev" aria-labelledby="progrev-title">
      <div className="download-project-intro">
        <h2 id="progrev-title">{text('Прогрев Telegram-аккаунтов', 'Telegram account warmer')}</h2>
        <p>{text('Утилита для прогрева аккаунтов Телеграм.', 'A utility for warming up Telegram accounts.')}</p>
        <p className="project-stack"><span>{text('Стек', 'Stack')}:</span> Python, Pyrogram, SQLite, APScheduler</p>
        <a className="project-download" href="/downloads/telegram-account-warmer.zip" download="telegram-account-warmer.zip">{text('Скачать ZIP', 'Download ZIP')}</a>
      </div>
      <div className="download-project-details">
        <details open>
          <summary>{text('Возможности', 'Features')}</summary>
          <ul>
            <li>{text('Работа с несколькими аккаунтами через файлы .session Pyrogram.', 'Multiple accounts using Pyrogram .session files.')}</li>
            <li>{text('Сценарии по дням: вступление в публичные группы, чтение истории, реакции, сообщения и просмотр профилей.', 'Daily scenarios: joining public groups, reading history, reactions, messages, and profile visits.')}</li>
            <li>{text('SOCKS5-прокси или прямое подключение.', 'SOCKS5 proxies or a direct connection.')}</li>
            <li>{text('Настраиваемые задержки, ночная пауза и проверка планов каждые 15 минут.', 'Configurable delays, a night pause, and scheduled checks every 15 minutes.')}</li>
            <li>{text('Прогресс в SQLite и статусы аккаунтов в консоли.', 'SQLite progress storage and account statuses in the console.')}</li>
          </ul>
        </details>
        <details>
          <summary>{text('Запуск', 'Setup')}</summary>
          <p>{text('Python 3.11–3.12. Зависимости:', 'Python 3.11–3.12. Dependencies:')} <span>pyrogram, tgcrypto, rich, apscheduler</span>.</p>
          <ol>
            <li>{text('Установить зависимости:', 'Install the dependencies:')} <code>python -m pip install -r requirements.txt</code></li>
            <li>{text('Создать папку sessions рядом с main.py и положить туда свои .session файлы.', 'Create a sessions folder next to main.py and add your .session files.')}</li>
            <li>{text('При необходимости создать proxies.txt с прокси в формате ip:port:user:pass. Без файла подключение прямое.', 'Optionally create proxies.txt using ip:port:user:pass. Without this file, the connection is direct.')}</li>
            <li>{text('Вписать свои API_ID и API_HASH в config.py.', 'Set your API_ID and API_HASH in config.py.')}</li>
            <li>{text('Проверить настройки:', 'Check the configuration:')} <code>python main.py --check</code></li>
            <li>{text('Запустить:', 'Start:')} <code>python main.py</code></li>
          </ol>
        </details>
      </div>
    </article>
    <article className="download-project" id="kwork-parser" aria-labelledby="kwork-parser-title">
      <div className="download-project-intro">
        <h2 id="kwork-parser-title">Kwork Parser</h2>
        <p>{text('Парсер Kwork с уведомлениями в Telegram: сообщения, просмотры, заказы и сводка.', 'A Kwork parser with Telegram alerts for messages, views, orders, and summaries.')}</p>
        <p className="project-stack"><span>{text('Стек', 'Stack')}:</span> Python, Playwright, aiogram, SQLite, APScheduler</p>
        <a className="project-download" href="/downloads/kwork-parser.zip" download="kwork-parser.zip">{text('Скачать ZIP', 'Download ZIP')}</a>
      </div>
      <div className="download-project-details">
        <details open>
          <summary>{text('Возможности', 'Features')}</summary>
          <ul>
            <li>{text('Проверка входящих сообщений Kwork и уведомления в личный Telegram-бот.', 'Kwork inbox checks with notifications to a personal Telegram bot.')}</li>
            <li>{text('Сравнение просмотров и заказов по каждому кворку.', 'View and order tracking for each Kwork service.')}</li>
            <li>{text('Команды /stats, /inbox и /summary.', 'Telegram commands: /stats, /inbox, and /summary.')}</li>
            <li>{text('Периодический планировщик, локальная SQLite-база и сохранённая браузерная сессия.', 'A scheduler, local SQLite storage, and a persisted browser session.')}</li>
          </ul>
        </details>
        <details>
          <summary>{text('Запуск', 'Setup')}</summary>
          <ol>
            <li>{text('Создать окружение Python 3.12+ и установить requirements.txt.', 'Create a Python 3.12+ environment and install requirements.txt.')}</li>
            <li>{text('Выполнить playwright install chromium.', 'Run playwright install chromium.')}</li>
            <li>{text('Скопировать .env.example в .env, указать TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID, затем запустить python main.py.', 'Copy .env.example to .env, set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID, then run python main.py.')}</li>
          </ol>
        </details>
      </div>
    </article>
    <article className="download-project" id="youtube-parser" aria-labelledby="youtube-parser-title">
      <div className="download-project-intro">
        <h2 id="youtube-parser-title">{text('Парсер ютуб-каналов', 'YouTube Channel Parser')}</h2>
        <p>{text('Поиск игровых YouTube-каналов, фильтрация по географии и статистике, поиск email и экспорт XLSX.', 'Finds gaming YouTube channels, filters them by geography and statistics, extracts emails, and exports XLSX.')}</p>
        <p className="project-stack"><span>{text('Стек', 'Stack')}:</span> Python, YouTube Data API, Playwright, openpyxl</p>
        <a className="project-download" href="/downloads/youtube-parser.zip" download="youtube-parser.zip">{text('Скачать ZIP', 'Download ZIP')}</a>
      </div>
      <div className="download-project-details">
        <details open>
          <summary>{text('Возможности', 'Features')}</summary>
          <ul>
            <li>{text('Поиск каналов по названиям игр через YouTube Data API v3.', 'Searches channels by game names through YouTube Data API v3.')}</li>
            <li>{text('Фильтры стран, подписчиков, количества видео и давности публикации.', 'Country, subscriber, video count, and recent upload filters.')}</li>
            <li>{text('Извлечение email со страницы /about через Playwright.', 'Email extraction from the /about page with Playwright.')}</li>
            <li>{text('Чекпоинты и экспорт найденных данных в results.xlsx.', 'Checkpoints and export to results.xlsx.')}</li>
          </ul>
        </details>
        <details>
          <summary>{text('Запуск', 'Setup')}</summary>
          <ol>
            <li>{text('Создать окружение Python 3.11+ и установить requirements.txt.', 'Create a Python 3.11+ environment and install requirements.txt.')}</li>
            <li>{text('Выполнить playwright install chromium.', 'Run playwright install chromium.')}</li>
            <li>{text('Указать собственный ключ YouTube Data API в settings.json, проверить games.txt и запустить python main.py.', 'Set your own YouTube Data API key in settings.json, check games.txt, and run python main.py.')}</li>
          </ol>
        </details>
      </div>
    </article>
    <article className="download-project" id="autojointg" aria-labelledby="autojointg-title">
      <div className="download-project-intro">
        <h2 id="autojointg-title">{text('Автовступление в телеграм-каналы', 'Autojointg')}</h2>
        <p>{text('CLI-утилита на Python для последовательного вступления нескольких аккаунтов Telegram в каналы.', 'A Python CLI utility for sequentially joining channels with multiple Telegram user accounts.')}</p>
        <p className="project-stack"><span>{text('Стек', 'Stack')}:</span> Python, Telethon</p>
        <a className="project-download" href="/downloads/telegram-channel-joiner.zip" download="telegram-channel-joiner.zip">{text('Скачать ZIP', 'Download ZIP')}</a>
      </div>
      <div className="download-project-details">
        <details open>
          <summary>{text('Возможности', 'Features')}</summary>
          <ul>
            <li>{text('Работа с несколькими аккаунтами Telegram через пары файлов .session и .json в папке accounts.', 'Works with .session and .json file pairs in the accounts folder for multiple Telegram user accounts.')}</li>
            <li>{text('Читает публичные адреса каналов и пригласительные ссылки из links.txt.', 'Reads public channel links and invite links from links.txt.')}</li>
            <li>{text('Обрабатывает аккаунты по очереди, пакетами до трёх ссылок.', 'Processes accounts in turn, up to three links per batch.')}</li>
            <li>{text('Задержки 5-15 минут со случайным разбросом; паузы 30-60 минут, когда другие аккаунты недоступны.', 'Delays of 5-15 minutes with jitter; pauses of 30-60 minutes when no other accounts are available.')}</li>
            <li>{text('После FloodWait ждёт или переключает очередь на другой доступный аккаунт.', 'After FloodWait, it waits or switches the queue to another available account.')}</li>
            <li>{text('Корректная остановка через Ctrl+C.', 'Graceful shutdown with Ctrl+C.')}</li>
          </ul>
        </details>
        <details>
          <summary>{text('Запуск', 'Setup')}</summary>
          <ol>
            <li>{text('Создать и активировать виртуальное окружение Python 3.10+.', 'Create and activate a Python 3.10+ virtual environment.')}</li>
            <li>{text('Установить зависимость Telethon:', 'Install the Telethon dependency:')} <code>python -m pip install -r requirements.txt</code></li>
            <li>{text('Подготовить собственные аккаунты и сессии командой:', 'Prepare your own accounts and sessions with:')} <code>python create_session.py</code></li>
            <li>{text('Поместить собственные пары .session и .json в accounts, а разрешённые ссылки, включая private invite links, в links.txt.', 'Put your own .session and .json pairs in accounts, and allowed links, including private invite links, in links.txt.')}</li>
            <li>{text('Запустить:', 'Start:')} <code>python main.py</code>. {text('Для остановки нажать Ctrl+C.', 'Press Ctrl+C to stop.')}</li>
          </ol>
        </details>
      </div>
    </article>
  </section>
}
