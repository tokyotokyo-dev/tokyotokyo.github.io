import asyncio
import json
import logging
import re
from datetime import datetime, timezone

logger = logging.getLogger(__name__)

import httpx
from TikTokApi import TikTokApi

from config import TIKTOK_HEADLESS
from database import increment_checks

tiktok: TikTokApi | None = None


def _format_timestamp(value: object) -> tuple[str, str]:
    try:
        timestamp = float(value)
        if timestamp > 10_000_000_000:
            timestamp /= 1000
        moment = datetime.fromtimestamp(timestamp, timezone.utc)
    except (OverflowError, OSError, TypeError, ValueError):
        return "??:?? UTC", "??.??.??"
    return moment.strftime("%H:%M UTC"), moment.strftime("%d.%m.%y")


async def init_tiktok() -> None:
    global tiktok
    if tiktok is not None:
        return
    api = None
    try:
        api = TikTokApi()
        await api.create_sessions(
            num_sessions=1,
            headless=TIKTOK_HEADLESS,
            browser="chromium",
            timeout=120000,
            suppress_resource_load_types=["image", "media", "font"],
            context_options={
                "viewport": {"width": 800, "height": 600},
                "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            },
        )
        tiktok = api
    except Exception:
        logger.exception("Failed to init TikTok sessions")
        if api is not None:
            try:
                await api.close_sessions()
            except Exception:
                logger.exception("Failed to close incomplete TikTok sessions")
        tiktok = None


async def shutdown_tiktok() -> None:
    global tiktok
    api, tiktok = tiktok, None
    if api is not None:
        try:
            await api.close_sessions()
        except Exception:
            logger.exception("Failed to close TikTok sessions")


async def _scrape_video_regions(video_ids: list[str], username: str) -> dict[str, str]:
    if not video_ids:
        return {}

    async def fetch_one(client: httpx.AsyncClient, vid: str) -> tuple[str, str]:
        try:
            url = f"https://www.tiktok.com/@{username}/video/{vid}"
            resp = await client.get(url, follow_redirects=True)
            if resp.status_code != 200:
                return (vid, "")
            html = resp.text
            marker = '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'
            start = html.find(marker)
            if start == -1:
                marker = '<script id="SIGI_STATE" type="application/json">'
                start = html.find(marker)
            if start == -1:
                return (vid, "")
            start += len(marker)
            end = html.find("</script>", start)
            if end == -1:
                return (vid, "")
            data = json.loads(html[start:end])
            if "__DEFAULT_SCOPE__" in data:
                item_struct = data.get("__DEFAULT_SCOPE__", {}).get("webapp.video-detail", {}).get("itemInfo", {}).get("itemStruct", {})
            else:
                item_struct = data.get("ItemModule", {}).get(vid, {})
            return (vid, item_struct.get("locationCreated", "") or "")
        except Exception:
            return (vid, "")

    async with httpx.AsyncClient(
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        },
        timeout=httpx.Timeout(15.0),
        limits=httpx.Limits(max_connections=10),
        trust_env=False,
    ) as client:
        tasks = [fetch_one(client, vid) for vid in video_ids]
        raw_results = await asyncio.gather(*tasks)
        return {vid: region for vid, region in raw_results if region}


async def fetch_tiktok_data(username: str) -> dict | None:
    global tiktok
    if tiktok is None:
        return None

    try:
        user = tiktok.user(username=username)
        data = await user.info()

        user_info = data.get("userInfo", {})
        user_obj = user_info.get("user") if isinstance(user_info, dict) else None
        if user_obj is None:
            user_obj = data
        stats = user_info.get("stats") if isinstance(user_info, dict) else None
        if not isinstance(stats, dict):
            stats = user_obj.get("stats", {})
        if not isinstance(stats, dict):
            stats = {}

        has_posts = bool(stats.get("videoCount", 0))
        views = stats.get("playCount", 0) or 0
        likes = stats.get("heart", 0) or stats.get("heartCount", 0) or stats.get("diggCount", 0) or 0
        video_count = stats.get("videoCount", 0) or 0
        followers = stats.get("followerCount", 0) or 0
        language = user_obj.get("language", "N/A")

        videos = []
        total_comments = 0
        total_shares = 0
        total_saves = 0
        video_ids: list[str] = []
        try:
            async for video in user.videos(count=20):
                if len(videos) >= 20:
                    break
                raw = video.as_dict
                vstats = raw.get("stats") or {}
                v_views = vstats.get("playCount", 0)
                v_comments = vstats.get("commentCount", 0)
                v_shares = vstats.get("shareCount", 0)
                v_saves = vstats.get("collectCount", 0)
                total_comments += v_comments
                total_shares += v_shares
                total_saves += v_saves

                v_time_str, v_date_str = _format_timestamp(raw.get("createTime"))

                vid = raw.get("id", "")
                if vid:
                    video_ids.append(vid)

                videos.append({
                    "id": vid,
                    "views": v_views,
                    "likes": vstats.get("diggCount", 0),
                    "comments": v_comments,
                    "shares": v_shares,
                    "saves": v_saves,
                    "create_time": v_time_str,
                    "create_date": v_date_str,
                    "region": "",
                })
        except Exception:
            logger.exception("Failed to iterate videos for %s", username)

        video_regions = await _scrape_video_regions(video_ids, username)
        for v in videos:
            v["region"] = video_regions.get(v["id"], "")

        if not views and videos:
            views = sum(v["views"] for v in videos)
        if not likes and videos:
            likes = sum(v["likes"] for v in videos)
        has_posts = bool(has_posts or videos)

        regions = [v["region"] for v in videos if v["region"]]
        region = max(set(regions), key=regions.count) if regions else "N/A"

        uid = str(user_obj.get("id", ""))
        reg_time, reg_date = _format_timestamp(user_obj.get("createTime"))

        acc_id = "#" + uid[:12] if uid else "#—"

        commerce = user_obj.get("commerceUserInfo") or {}
        is_biz = commerce.get("commerceUser", False) if isinstance(commerce, dict) else False

        flags = []
        if user_obj.get("privateAccount"):
            flags.append("🔒")
        if user_obj.get("secret"):
            flags.append("👻")
        if user_obj.get("isEmbedBanned"):
            flags.append("🚫")
        profile_flags = ", ".join(flags) if flags else "—"

        bio_link = user_obj.get("bioLink")
        signature = user_obj.get("signature", "")
        if isinstance(bio_link, dict):
            link_safety = bio_link.get("link")
        elif isinstance(bio_link, str):
            link_safety = bio_link
        else:
            link_safety = None
        if not link_safety and signature:
            urls = re.findall(r"https?://[^\s]+", signature)
            link_safety = urls[0] if urls else None

        increment_checks()
        return {
            "username": username,
            "has_posts": has_posts,
            "views": views,
            "likes": likes,
            "comments": total_comments,
            "shares": total_shares,
            "saves": total_saves,
            "video_count": video_count,
            "followers": followers,
            "videos": videos,
            "region": region,
            "language": language,
            "profile_flags": profile_flags,
            "link_safety": link_safety,
            "account_id": acc_id,
            "reg_date": reg_date,
            "reg_time": reg_time,
            "is_business": bool(is_biz),
            "verified": bool(user_obj.get("verified", False)),
            "tt_seller": bool(user_obj.get("ttSeller", False)),
            "is_ad_virtual": bool(user_obj.get("isADVirtual", False)),
        }
    except Exception:
        logger.exception("Failed to fetch TikTok data for %s", username)
        return None
