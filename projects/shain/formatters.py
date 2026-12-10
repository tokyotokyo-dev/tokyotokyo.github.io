import html

from utils import country_to_flag, fmt_num


def _escape(value) -> str:
    return html.escape(str(value), quote=True)


def format_main_stats(data: dict, page: int = 0, per_page: int = 5) -> str:
    username = _escape(data["username"])
    if not data["has_posts"]:
        return f"💊 На аккаунте @{username}\n└ нет публичных постов"

    videos = data.get("videos", [])
    lines = [
        "🌼 <b>Общая стата аккаунта:</b>",
        f" @{username} (https://www.tiktok.com/@{username}) | {_escape(data['account_id'])}",
        f"├ 👁 {fmt_num(data['views'])}  ❤️ {fmt_num(data['likes'])}",
        f"├ 📹 Видео: {_escape(data['video_count'])}  🫂 Подписчики: {fmt_num(data['followers'])}",
        f"├ ГЕО в последних видео: {_escape(data['region'])}",
        f"├ Язык профиля: {_escape(data['language'])}",
        f"└ Дата профиля: {_escape(data['reg_date'])} {_escape(data['reg_time'])}",
    ]
    if videos:
        sample_size = len(videos)
        lines.insert(4, f"├ 💬/📢/💾 В последних {sample_size} загруженных видео (максимум 20): {fmt_num(data['comments'])} / {fmt_num(data['shares'])} / {fmt_num(data['saves'])}")
    followers = data.get("followers", 0)
    if videos:
        total_videos = len(videos)
        total_pages = max(1, (total_videos + per_page - 1) // per_page)
        page = max(0, min(page, total_pages - 1))
        start = page * per_page
        end = min(start + per_page, total_videos)
        page_videos = videos[start:end]

        sorted_views = sorted(v["views"] for v in videos)
        n = len(sorted_views)
        median_views = sorted_views[n // 2] if n > 0 else 0

        lines.append("")
        lines.append(f"📹 <b>Последние видео ({start + 1}-{end} из {total_videos}):</b>")
        for i, v in enumerate(page_videos, start + 1):
            vid_url = _escape(f"https://www.tiktok.com/@{data['username']}/video/{v['id']}")
            lines.append(f"📹 🎞 Видео: {i} (<a href='{vid_url}'>ссылка</a>)")
            lines.append(f"├ Загружено в: {_escape(v['create_time'])} {_escape(v['create_date'])}")
            flag = country_to_flag(v.get("region", ""))
            v_region = v.get("region", "")
            geo_str = f"{_escape(v_region)} {flag}" if v_region and flag else (_escape(v_region) or "—")
            lines.append(f"├ ГЕО видео: {geo_str}")
            sb = (
                (v["views"] < 100 and followers > 500)
                or (median_views > 100 and v["views"] < median_views * 0.1)
            )
            if sb:
                lines.append("├ Низкие просмотры (эвристика): да")
            else:
                lines.append("├ Низкие просмотры (эвристика): нет")
            lines.append(f"└ 👁 : {fmt_num(v['views'])}  ❤️ : {fmt_num(v['likes'])}  💬 : {fmt_num(v['comments'])}  📢 : {fmt_num(v['shares'])}  💾 : {fmt_num(v['saves'])}")

    return "\n".join(lines)


def format_info_text(data: dict) -> str:
    username = _escape(data["username"])
    link_info = _escape(data["link_safety"]) if data["link_safety"] else "нет ссылки"
    biz_status = "Вкл ✅" if data["is_business"] else "Выкл ❌"
    verified = "Да ✅" if data["verified"] else "Нет ❌"
    seller = "Да ✅" if data["tt_seller"] else "Нет ❌"
    ad_virtual = "Да ⚠️" if data["is_ad_virtual"] else "Нет"

    return (
        f"ℹ️ <b>Информация:</b>\n"
        f"├ Метки в данных профиля: {_escape(data['profile_flags'])}\n"
        f"└ Ссылка в профиле: {link_info}\n\n"
        f"<b>Доп. инфа аккаунта:</b>\n"
        f"@{username} (https://www.tiktok.com/@{username}) | {_escape(data['account_id'])}\n"
        f"├ Дата профиля: {_escape(data['reg_date'])}\n"
        f"├ Время профиля: {_escape(data['reg_time'])}\n"
        f"├ 💼 Бизнес аккаунт: {biz_status}\n"
        f"├ 🛒 TikTok Shop: {seller}\n"
        f"├ 🏅 Верификация: {verified}\n"
        f"└ 🤖 Ad Virtual: {ad_virtual}"
    )


def format_yt_main_stats(data: dict) -> str:
    title = _escape(data["title"])
    if not data["has_posts"]:
        return f"💊 На канале {title}\n└ нет публичных видео"

    return (
        f"📊 <b>YouTube: {title}</b>\n\n"
        f"👀 Просмотры: {data['views']:,}\n"
        f"👥 Подписчики: {data['subs']:,}\n"
        f"📽 Видео: {_escape(data['video_count'])}\n"
        f"🌍 Страна: {_escape(data['country'])}"
    )


def format_yt_info_text(data: dict) -> str:
    title = _escape(data["title"])
    channel = _escape(data["channel"])
    link_info = _escape(data["link_safety"]) if data["link_safety"] else "нет ссылки"
    cid = data["channel_id"]
    acc_id = "#" + cid[:12] if cid else "#—"

    return (
        f"ℹ️ <b>Информация:</b>\n"
        f"└ Ссылка в описании: {link_info}\n\n"
        f"<b>Доп. инфа канала:</b>\n"
        f"{title} | {_escape(acc_id)}\n"
        f"├ 🆔 {_escape(channel)}"
    )


def format_yt_vid_main_stats(data: dict) -> str:
    title = _escape(data["title"])
    dur = "—"
    if data["duration"]:
        mins, secs = divmod(data["duration"], 60)
        hours, mins = divmod(mins, 60)
        if hours:
            dur = f"{hours}:{mins:02d}:{secs:02d}"
        else:
            dur = f"{mins}:{secs:02d}"

    return (
        f"📹 <b>{title}</b>\n\n"
        f"👁 Просмотры: {data['views']:,}\n"
        f"❤️ Лайки: {data['likes']:,}\n"
        f"💬 Комментарии: {data['comments']:,}\n"
        f"⏱ Длительность: {dur}\n"
        f"📅 Загружено: {_escape(data['upload_date'])}\n"
        f"📺 Канал: {_escape(data['channel_name'])}"
    )


def format_yt_vid_info_text(data: dict) -> str:
    link_info = _escape(data["link_safety"]) if data["link_safety"] else "нет ссылки"
    tags_str = ", ".join(str(tag) for tag in data["tags"][:10]) if data["tags"] else "—"

    return (
        f"ℹ️ <b>Информация о видео:</b>\n"
        f"├ 🏷 Теги: {_escape(tags_str)}\n"
        f"└ Ссылка в описании: {link_info}\n\n"
        f"<b>Детали:</b>\n"
        f"🎬 {_escape(data['title'])}\n"
        f"├ 🆔 {_escape(data['video_id'])}"
    )
