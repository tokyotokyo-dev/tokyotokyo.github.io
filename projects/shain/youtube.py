import re
import httpx

from config import YT_HEADERS
from utils import extract_json_from_html, parse_sub_count, yt_get_text, yt_deep_get, resolve_yt_handle, extract_youtube_channels


async def _scrape_yt_video(video_id: str) -> dict | None:
    url = f"https://www.youtube.com/watch?v={video_id}"
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15), headers=YT_HEADERS, follow_redirects=True, trust_env=False) as client:
            r = await client.get(url)
            if r.status_code != 200:
                return None
            data = extract_json_from_html(r.text, "ytInitialData")
            if data is None:
                return None

            contents = yt_deep_get(data, "contents", "twoColumnWatchNextResults", "results", "results", "contents")
            if not contents:
                return None

            primary = next((item["videoPrimaryInfoRenderer"] for item in contents if "videoPrimaryInfoRenderer" in item), {})
            secondary = next((item["videoSecondaryInfoRenderer"] for item in contents if "videoSecondaryInfoRenderer" in item), {})

            title = yt_get_text(primary.get("title", {})) or video_id
            views_text = yt_get_text(yt_deep_get(primary, "viewCount", "videoViewCountRenderer", "viewCount") or {})
            views = parse_sub_count(views_text)
            upload_date = yt_get_text(primary.get("dateText", {})) or "Неизвестно"

            owner = secondary.get("owner", {}).get("videoOwnerRenderer", {})
            channel_name = yt_get_text(owner.get("title", {})) or "Неизвестно"

            likes = 0
            like_buttons = yt_deep_get(primary, "videoActions", "menuRenderer", "topLevelButtons")
            if like_buttons:
                for btn in like_buttons:
                    lb = yt_deep_get(btn, "segmentedLikeDislikeButtonViewModel", "likeButtonViewModel",
                                      "likeButtonViewModel", "toggleButtonViewModel", "toggleButtonViewModel",
                                      "defaultButtonViewModel", "buttonViewModel")
                    if lb:
                        likes = parse_sub_count(yt_get_text(lb.get("title", {})))
                        break

            duration = 0
            player_data = extract_json_from_html(r.text, "ytInitialPlayerResponse")
            if player_data:
                vd = player_data.get("videoDetails", {})
                if vd:
                    duration = int(vd.get("lengthSeconds", 0))
                if not duration:
                    mf = yt_deep_get(player_data, "microformat", "playerMicroformatRenderer")
                    if mf:
                        duration = int(mf.get("lengthSeconds", 0))
                if not duration:
                    fmt = yt_deep_get(player_data, "streamingData", "formats", 0)
                    if fmt:
                        ad = fmt.get("approxDurationMs")
                        if ad:
                            duration = int(int(ad) / 1000)

            if not duration:
                m = re.search(r'<meta\s+itemprop="duration"\s+content="PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?"', r.text)
                if m:
                    h = int(m.group(1)) if m.group(1) else 0
                    mins = int(m.group(2)) if m.group(2) else 0
                    s = int(m.group(3)) if m.group(3) else 0
                    duration = h * 3600 + mins * 60 + s
            keywords = player_data.get("videoDetails", {}).get("keywords", []) if player_data else []

            comments = 0
            panels = data.get("engagementPanels", [])
            for panel in panels:
                renderer = panel.get("engagementPanelSectionListRenderer", {})
                if renderer.get("targetId") != "engagement-panel-comments-section":
                    continue
                ctx_info = yt_deep_get(panel, "engagementPanelSectionListRenderer", "header",
                                        "engagementPanelTitleHeaderRenderer", "contextualInfo")
                if ctx_info:
                    comments = parse_sub_count(yt_get_text(ctx_info))
                    break

            return {
                "video_id": video_id,
                "title": title,
                "views": views,
                "likes": likes,
                "comments": comments,
                "duration": duration,
                "upload_date": upload_date,
                "channel_name": channel_name,
                "tags": keywords,
                "link_safety": None,
            }
    except Exception:
        return None


async def _scrape_yt_channel(raw: str) -> dict | None:
    channels = extract_youtube_channels(raw)
    handle = channels[0] if channels else resolve_yt_handle(raw)
    if handle.startswith(("user/", "c/")):
        base = f"https://www.youtube.com/{handle}"
    elif handle.startswith("UC"):
        base = f"https://www.youtube.com/channel/{handle}"
    else:
        base = f"https://www.youtube.com/@{handle}"

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15), headers=YT_HEADERS, follow_redirects=True, trust_env=False) as client:
            r = await client.get(f"{base}/about")
            if r.status_code != 200:
                return None
            data = extract_json_from_html(r.text, "ytInitialData")
            if data is None:
                return None

            metadata = data.get("metadata", {}).get("channelMetadataRenderer", {})
            header_root = data.get("header", {})
            page_header = header_root.get("pageHeaderRenderer", {})
            phvm = page_header.get("content", {}).get("pageHeaderViewModel", {})

            title = (
                page_header.get("pageTitle", "")
                or yt_get_text(phvm.get("title", {}))
                or yt_get_text(metadata.get("title", {}))
                or handle
            )

            content_meta = yt_deep_get(phvm, "metadata", "contentMetadataViewModel")
            subs = 0
            video_count = 0
            if content_meta:
                rows = content_meta.get("metadataRows", [])
                if len(rows) >= 2:
                    parts = rows[1].get("metadataParts", [])
                    if len(parts) >= 1:
                        subs = parse_sub_count(parts[0].get("text", {}).get("content", ""))
                    if len(parts) >= 2:
                        video_count = parse_sub_count(parts[1].get("text", {}).get("content", ""))

            description = yt_deep_get(phvm, "description", "descriptionPreviewViewModel", "description", "content") or ""

            views = 0
            country = "—"
            channel_id = ""

            about_vm = None
            endpoints = data.get("onResponseReceivedEndpoints", [])
            for ep in endpoints:
                about_vm = yt_deep_get(
                    ep, "showEngagementPanelEndpoint", "engagementPanel",
                    "engagementPanelSectionListRenderer", "content", "sectionListRenderer",
                    "contents", 0, "itemSectionRenderer", "contents", 0,
                    "aboutChannelRenderer", "metadata", "aboutChannelViewModel",
                )
                if about_vm:
                    break

            if about_vm:
                views = parse_sub_count(about_vm.get("viewCountText", ""))
                country = about_vm.get("country", "—") or "—"
                channel_id = about_vm.get("channelId", "")
                if not subs:
                    subs = parse_sub_count(about_vm.get("subscriberCountText", ""))
                if not video_count:
                    video_count = parse_sub_count(about_vm.get("videoCountText", ""))

            if not channel_id:
                channel_id = metadata.get("externalId", "")

            link_safety = None
            full_desc = about_vm.get("description", description) if about_vm else description
            for line in full_desc.split("\n"):
                if line.startswith("http"):
                    link_safety = line.strip()
                    break

            return {
                "channel": raw,
                "title": title,
                "has_posts": True,
                "subs": subs,
                "views": views,
                "video_count": video_count,
                "country": country,
                "link_safety": link_safety,
                "channel_id": channel_id,
            }
    except Exception:
        return None


async def fetch_youtube_data(channel: str) -> dict | None:
    return await _scrape_yt_channel(channel)


async def fetch_youtube_video_data(video_id: str) -> dict | None:
    return await _scrape_yt_video(video_id)
