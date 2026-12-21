import { useLocale } from '../mini-apps/shared/preferences'
import './other-projects.css'

export function TelegramBots() {
  const locale = useLocale()
  const text = (ru: string, en: string) => locale === 'ru' ? ru : en
  return <section className="other-projects telegram-bots" aria-label={text('Telegram-боты', 'Telegram bots')}>
    <article className="download-project" id="shain" aria-labelledby="shain-title">
      <div className="download-project-intro">
        <h2 id="shain-title">{text('Ютуб-тикток парсер.', 'Youtube-tiktok parser.')}</h2>
        <p>{text('Telegram-бот для публичной статистики TikTok и YouTube.', 'A Telegram bot for public TikTok and YouTube statistics.')}</p>
        <p className="project-stack"><span>{text('Стек', 'Stack')}:</span> Python, aiogram, TikTokApi, Playwright</p>
        <a className="project-download" href="/downloads/youtube-tiktok-parser.zip" download="youtube-tiktok-parser.zip">{text('Скачать ZIP', 'Download ZIP')}</a>
      </div>
      <div className="download-project-details">
        <details open>
          <summary>{text('Возможности', 'Features')}</summary>
          <ul>
            <li>{text('Публичная статистика профилей TikTok: подписчики, лайки, просмотры и последние видео.', 'Public TikTok profile statistics: followers, likes, views, and recent videos.')}</li>
            <li>{text('Публичная статистика каналов и видео YouTube: подписчики, просмотры и данные видео.', 'Public YouTube channel and video statistics: subscribers, views, and video data.')}</li>
            <li>{text('Меню Telegram-бота принимает идентификаторы и ссылки.', 'The Telegram bot menu accepts identifiers and links.')}</li>
          </ul>
        </details>
        <details>
          <summary>{text('Запуск', 'Setup')}</summary>
          <ol>
            <li>{text('Создать виртуальное окружение Python 3.11+ и установить requirements.txt.', 'Create a Python 3.11+ virtual environment and install requirements.txt.')}</li>
            <li>{text('Установить Chromium командой playwright install chromium.', 'Install Chromium with playwright install chromium.')}</li>
            <li>{text('Скопировать .env.example в .env, указать BOT_TOKEN и свой Telegram ID в ADMIN_IDS, затем запустить python main.py.', 'Copy .env.example to .env, set BOT_TOKEN and your Telegram ID in ADMIN_IDS, then run python main.py.')}</li>
          </ol>
        </details>
      </div>
    </article>
    <article className="download-project" id="video-downloader" aria-labelledby="video-downloader-title">
      <div className="download-project-intro">
        <h2 id="video-downloader-title">{text('Загрузчик видео', 'Video Downloader')}</h2>
        <p>{text('Telegram-бот для скачивания видео по ссылке с выбором качества.', 'A Telegram bot that downloads linked videos with a quality choice.')}</p>
        <p className="project-stack"><span>{text('Стек', 'Stack')}:</span> Python, aiogram, yt-dlp, SQLite</p>
        <a className="project-download" href="/downloads/video-downloader.zip" download="video-downloader.zip">{text('Скачать ZIP', 'Download ZIP')}</a>
      </div>
      <div className="download-project-details">
        <details open>
          <summary>{text('Возможности', 'Features')}</summary>
          <ul>
            <li>{text('Ссылка из личного чата или inline-режима Telegram.', 'Links from a private chat or Telegram inline mode.')}</li>
            <li>{text('Выбор качества и отдельная отправка аудио.', 'Quality selection and separate audio delivery.')}</li>
            <li>{text('Очередь SQLite с лимитом заданий и параллельных загрузок.', 'A SQLite queue with job and concurrent download limits.')}</li>
            <li>{text('Ограничения размера и длительности, очистка временных файлов.', 'Size and duration limits, with temporary file cleanup.')}</li>
          </ul>
        </details>
        <details>
          <summary>{text('Запуск', 'Setup')}</summary>
          <ol>
            <li>{text('Создать виртуальное окружение Python 3.11+ и установить requirements.txt.', 'Create a Python 3.11+ virtual environment and install requirements.txt.')}</li>
            <li>{text('Установить FFmpeg и Deno для загрузок с YouTube.', 'Install FFmpeg and Deno for YouTube downloads.')}</li>
            <li>{text('Скопировать .env.example в .env, указать свой BOT_TOKEN. Проверить настройки: python main.py --check. Запустить: python main.py.', 'Copy .env.example to .env and set your BOT_TOKEN. Check settings: python main.py --check. Start: python main.py.')}</li>
          </ol>
        </details>
      </div>
    </article>
    <article className="download-project" id="telegram-shop-prototype" aria-labelledby="telegram-shop-prototype-title">
      <div className="download-project-intro">
        <h2 id="telegram-shop-prototype-title">{text('Прототип магазина телеграм', 'Telegram Shop Prototype')}</h2>
        <p>{text('Прототип Telegram-магазина с inline-меню для VPN, Telegram Stars и Premium.', 'A Telegram shop prototype with inline menus for VPN, Telegram Stars, and Premium.')}</p>
        <p className="project-stack"><span>{text('Стек', 'Stack')}:</span> Python, python-telegram-bot</p>
        <a className="project-download" href="/downloads/telegram-shop-prototype.zip" download="telegram-shop-prototype.zip">{text('Скачать ZIP', 'Download ZIP')}</a>
      </div>
      <div className="download-project-details">
        <details open>
          <summary>{text('Возможности', 'Features')}</summary>
          <ul>
            <li>{text('Inline-меню для разделов VPN, Telegram Stars, Premium и поддержки.', 'Inline menus for VPN, Telegram Stars, Premium, and support.')}</li>
            <li>{text('VPN-тарифы на 1, 7, 14, 30, 90 и 365 дней, пробный вариант и подписка для друга.', 'VPN options for 1, 7, 14, 30, 90, and 365 days, plus trial and gift flows.')}</li>
            <li>{text('Навигация назад между экранами через callback-кнопки.', 'Back navigation between screens through callback buttons.')}</li>
            <li>{text('Платежи, VPN-серверы и выдача ключей не реализованы.', 'Payments, VPN servers, and key delivery are not implemented.')}</li>
          </ul>
        </details>
        <details>
          <summary>{text('Запуск', 'Setup')}</summary>
          <ol>
            <li>{text('Создать окружение Python 3.11+ и установить requirements.txt.', 'Create a Python 3.11+ environment and install requirements.txt.')}</li>
            <li>{text('Скопировать .env.example в .env, создать бота через @BotFather и указать собственный BOT_TOKEN.', 'Copy .env.example to .env, create a bot through @BotFather, and set your own BOT_TOKEN.')}</li>
            <li>{text('Запустить python bot.py. Платежи, VPN-серверы и выдача ключей в прототипе не подключены.', 'Run python bot.py. Payments, VPN servers, and key delivery are not connected in the prototype.')}</li>
          </ol>
        </details>
      </div>
    </article>
    <article className="download-project" id="telegram-subscription-bot" aria-labelledby="telegram-subscription-bot-title">
      <div className="download-project-intro">
        <h2 id="telegram-subscription-bot-title">{text('Telegram-бот подписок', 'Telegram Subscription Bot')}</h2>
        <p>{text('Шаблон Telegram-бота подписок на aiogram с профилем, админ-панелью, SQLite и интеграциями Telegram Stars и CryptoBot. СБП: заглушка; выдача VPN-доступа не подключена.', 'An aiogram subscription bot template with profiles, an admin panel, SQLite, and Telegram Stars and CryptoBot integrations. SBP is a stub; VPN provisioning is not connected.')}</p>
        <p className="project-stack"><span>{text('Стек', 'Stack')}:</span> Python, aiogram, SQLAlchemy, SQLite</p>
        <a className="project-download" href="/downloads/telegram-subscription-bot.zip" download="telegram-subscription-bot.zip">{text('Скачать ZIP', 'Download ZIP')}</a>
      </div>
      <div className="download-project-details">
        <details open>
          <summary>{text('Возможности', 'Features')}</summary>
          <ul>
            <li>{text('Четыре срока подписки: 30, 90, 180 и 365 дней; данные пользователей и платежей хранятся в SQLite.', 'Four subscription periods: 30, 90, 180, and 365 days; user and payment records use SQLite.')}</li>
            <li>{text('Команда /start, профиль, выбор языка, реферальные ссылки и активация промокодов.', 'The /start command, profiles, language selection, referral links, and promo-code activation.')}</li>
            <li>{text('Команда /admin: статистика, управление промокодами и рассылка пользователям из базы.', '/admin: statistics, promo-code management, and broadcasts to database users.')}</li>
            <li>{text('Счета Telegram Stars и обработка подтверждённой оплаты через Telegram.', 'Telegram Stars invoices and successful-payment handling through Telegram.')}</li>
            <li>{text('Создание счетов CryptoBot и проверка их статуса; для API нужен собственный токен.', 'CryptoBot invoice creation and status checks; the API requires your own token.')}</li>
            <li>{text('СБП: заглушка. После оплаты создаётся запись VPN-ключа в базе, но подключение к VPN-панели и выдача доступа отсутствуют.', 'SBP is a stub. A VPN-key record is created after payment, but VPN-panel integration and access provisioning are absent.')}</li>
          </ul>
        </details>
        <details>
          <summary>{text('Запуск', 'Setup')}</summary>
          <ol>
            <li>{text('Нужен Python 3.10+; приведённые команды Windows используют Python 3.11.', 'Python 3.10+ is required; the Windows commands below use Python 3.11.')}</li>
            <li>{text('Создать окружение:', 'Create a virtual environment:')} <code>py -3.11 -m venv .venv</code></li>
            <li>{text('Активировать его в PowerShell:', 'Activate it in PowerShell:')} <code>.\.venv\Scripts\Activate.ps1</code></li>
            <li>{text('Установить зависимости:', 'Install dependencies:')} <code>python -m pip install -r requirements.txt</code></li>
            <li>{text('Скопировать .env.example в .env и задать BOT_TOKEN, ADMIN_IDS; для CryptoBot и ссылок заполнить соответствующие параметры.', 'Copy .env.example to .env and set BOT_TOKEN and ADMIN_IDS; configure the relevant values for CryptoBot and links.')}</li>
            <li>{text('Запустить:', 'Start:')} <code>python main.py</code>. {text('Команда запускает Telegram polling и использует сеть.', 'This starts Telegram polling and uses the network.')}</li>
          </ol>
        </details>
      </div>
    </article>
  </section>
}
