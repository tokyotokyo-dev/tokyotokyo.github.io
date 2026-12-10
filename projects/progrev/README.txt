Прогрев Telegram-аккаунтов

Python 3.11 или 3.12. Исходники распространяются бесплатно.

Запуск:
1. Откройте терминал в папке progrev.
2. Установите зависимости: python -m pip install -r requirements.txt
3. В config.py заполните API_ID числом и API_HASH строкой из my.telegram.org.
4. Создайте рядом с main.py папку sessions и положите в неё свои .session файлы Pyrogram.
5. При необходимости создайте proxies.txt: одна SOCKS5-прокси на строку,
   host:port:user:pass. Также поддерживается host:port без авторизации.
   Если файла нет или он пустой, используется прямое подключение.
6. Проверьте настройки без подключения: python main.py --check
7. Запустите: python main.py

При первом запуске выбранный сценарий выполняется сразу. Затем планировщик
проверяет аккаунты раз в 15 минут; успешно завершённый план повторно в тот же
календарный день не выполняется. Время берётся из локального часового пояса.
С 01:00 до 08:00 действует ночная пауза. NIGHT_START / NIGHT_END можно изменить;
переход через полночь поддерживается, одинаковые значения отключают паузу.

В config.py также задаются ключевые слова, сообщения, реакции и задержки.
Состояние аккаунтов и найденные чаты сохраняются в warmer.db рядом с main.py.
Остановка: Ctrl+C. Сетевое поведение на реальных аккаунтах не проверялось.

Сценарии:
День 1: поиск публичной супергруппы, вступление, чтение истории, реакция.
День 2: вступление в группу, сообщение из списка, просмотр профиля.
С дня 3: история, реакция и профиль в сохранённой группе.
С дня 4: также сообщение. Сценарий дня 7 повторяется в следующие дни.

Telegram account activity scenarios

Use Python 3.11 or 3.12. Install: python -m pip install -r requirements.txt
Set API_ID and API_HASH in config.py. Put existing Pyrogram .session files in
the sessions folder next to main.py. Optional proxies.txt accepts one SOCKS5
host:port:user:pass or host:port per line. Missing/empty file means direct access.
Run python main.py --check for a local-only configuration check, then
python main.py to start. Paths resolve relative to the project folder.

The scheduler checks every 15 minutes and skips plans already completed on the
same local calendar day. Default night pause: 01:00-08:00. Overnight ranges are
supported; equal start/end disables the pause. Progress is stored in warmer.db.
Stop with Ctrl+C. Behavior on real Telegram accounts has not been verified.
