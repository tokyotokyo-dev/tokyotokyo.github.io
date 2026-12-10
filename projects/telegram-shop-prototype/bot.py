import os

from dotenv import load_dotenv
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup, BotCommand
from telegram.ext import Application, CommandHandler, CallbackQueryHandler, ContextTypes

load_dotenv()

TOKEN = os.getenv("BOT_TOKEN", "").strip()
SUPPORT_USERNAME = os.getenv("SUPPORT_USERNAME", "").strip().lstrip("@")


def back_keyboard(target: str = "back_main") -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("← Назад", callback_data=target)],
    ])


def main_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("VPN", callback_data="vpn")],
        [InlineKeyboardButton("Telegram Stars", callback_data="stars")],
        [InlineKeyboardButton("Telegram Premium", callback_data="premium")],
        [InlineKeyboardButton("Поддержка", callback_data="support")],
    ])


def vpn_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("Пробная подписка", callback_data="vpn_trial")],
        [InlineKeyboardButton("1 день | 11 ₽", callback_data="vpn_1d"), InlineKeyboardButton("7 дней | 65 ₽", callback_data="vpn_7d")],
        [InlineKeyboardButton("14 дней | 111 ₽", callback_data="vpn_14d"), InlineKeyboardButton("30 дней | 198 ₽", callback_data="vpn_30d")],
        [InlineKeyboardButton("90 дней | 533 ₽", callback_data="vpn_90d"), InlineKeyboardButton("365 дней | 1950 ₽", callback_data="vpn_365d")],
        [InlineKeyboardButton("Свое количество дней", callback_data="vpn_custom")],
        [InlineKeyboardButton("Подписка за друга", callback_data="vpn_friend")],
        [InlineKeyboardButton("← Вернуться назад", callback_data="back_main")],
    ])


def stars_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("Купить себе", callback_data="stars_self")],
        [InlineKeyboardButton("Подарить другу", callback_data="stars_friend")],
        [InlineKeyboardButton("← Вернуться назад", callback_data="back_main")],
    ])


def premium_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("Купить себе", callback_data="premium_self")],
        [InlineKeyboardButton("Подарить другу", callback_data="premium_friend")],
        [InlineKeyboardButton("← Вернуться назад", callback_data="back_main")],
    ])


def support_keyboard() -> InlineKeyboardMarkup:
    rows = []
    if SUPPORT_USERNAME:
        rows.append([InlineKeyboardButton("Связаться", url=f"https://t.me/{SUPPORT_USERNAME}")])
    rows.append([InlineKeyboardButton("← Назад", callback_data="back_main")])
    return InlineKeyboardMarkup(rows)


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await context.bot.send_message(
        chat_id=update.effective_chat.id,
        text="<b>Telegram Shop Prototype</b>\n\n"
             "Inline-меню для каталога VPN, Telegram Stars и Premium.\n\n"
             "Это демонстрационный интерфейс: платежи и выдача услуг не подключены.",
        parse_mode="HTML",
        reply_markup=main_keyboard(),
    )


async def button_handler(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    await query.answer()
    data = query.data

    if data == "back_main":
        await query.edit_message_text(
            "<b>Telegram Shop Prototype</b>\n\nВыберите раздел.",
            parse_mode="HTML",
            reply_markup=main_keyboard(),
        )
    elif data == "vpn":
        await query.edit_message_text(
            "<b>VPN</b>\n\nВыберите тариф или действие. Платежи в прототипе не подключены.",
            parse_mode="HTML",
            reply_markup=vpn_keyboard(),
        )
    elif data == "vpn_trial":
        await query.edit_message_text("VPN-серверы не подключены.", reply_markup=back_keyboard("vpn"))
    elif data in {"vpn_1d", "vpn_7d", "vpn_14d", "vpn_30d", "vpn_90d", "vpn_365d", "vpn_custom", "vpn_friend"}:
        await query.edit_message_text("Платежная система не подключена.", reply_markup=back_keyboard("vpn"))
    elif data == "stars":
        await query.edit_message_text(
            "<b>Telegram Stars</b>\n\nВыберите вариант покупки.",
            parse_mode="HTML",
            reply_markup=stars_keyboard(),
        )
    elif data in {"stars_self", "stars_friend"}:
        await query.edit_message_text("Платежная система не подключена.", reply_markup=back_keyboard("back_main"))
    elif data == "premium":
        await query.edit_message_text(
            "<b>Telegram Premium</b>\n\nВыберите вариант покупки.",
            parse_mode="HTML",
            reply_markup=premium_keyboard(),
        )
    elif data in {"premium_self", "premium_friend"}:
        await query.edit_message_text("Платежная система не подключена.", reply_markup=back_keyboard("back_main"))
    elif data == "support":
        support_text = "<b>Поддержка</b>\n\n"
        support_text += "Контакт поддержки не настроен." if not SUPPORT_USERNAME else "Откройте ссылку, чтобы связаться с поддержкой."
        await query.edit_message_text(support_text, parse_mode="HTML", reply_markup=support_keyboard())


def main() -> None:
    if not TOKEN:
        raise RuntimeError("BOT_TOKEN не задан. Заполни .env перед запуском.")

    app = Application.builder().token(TOKEN).build()
    app.add_handler(CommandHandler("start", start))
    app.add_handler(CallbackQueryHandler(button_handler))

    async def set_commands(application: Application) -> None:
        await application.bot.set_my_commands([BotCommand("start", "Открыть меню")])

    app.post_init = set_commands
    print("Telegram shop prototype started. Press Ctrl+C to stop.")
    app.run_polling()


if __name__ == "__main__":
    main()
