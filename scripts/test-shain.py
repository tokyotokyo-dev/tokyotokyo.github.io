import ast
import importlib.util
import json
import sys
import unittest
from pathlib import Path
from types import ModuleType, SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / "projects" / "shain"
sys.path.insert(0, str(PROJECT))

import utils
import formatters


def load_runtime(name, dependencies):
    spec = importlib.util.spec_from_file_location(f"_shain_test_{name}", PROJECT / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    with patch.dict(sys.modules, dependencies):
        spec.loader.exec_module(module)
    return module


def fake_httpx(responses):
    module = ModuleType("httpx")
    module.requests = []
    module.options = []
    module.Timeout = lambda *args, **kwargs: None
    module.Limits = lambda *args, **kwargs: None

    class Client:
        def __init__(self, **kwargs):
            module.options.append(kwargs)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, **kwargs):
            module.requests.append(url)
            if url not in responses:
                raise AssertionError(f"Unstubbed HTTP request: {url}")
            return SimpleNamespace(status_code=200, text=responses[url])

    module.AsyncClient = Client
    return module


def youtube_fixture(responses):
    client = fake_httpx(responses)
    config = ModuleType("config")
    config.YT_HEADERS = {}
    return load_runtime("youtube", {"httpx": client, "config": config}), client


def tiktok_fixture(responses=None, session_error=None, close_error=None):
    client = fake_httpx(responses or {})
    config = ModuleType("config")
    config.TIKTOK_HEADLESS = True
    database = ModuleType("database")
    database.increment_checks = Mock()
    instances = []

    class FakeTikTokApi:
        def __init__(self):
            self.create_sessions = AsyncMock(side_effect=session_error)
            self.close_sessions = AsyncMock(side_effect=close_error)
            instances.append(self)

    class Page:
        async def wait_for_load_state(self, *args, **kwargs):
            raise AssertionError("A local test must not open a browser page")

    api = ModuleType("TikTokApi")
    api.TikTokApi = FakeTikTokApi
    playwright = ModuleType("playwright")
    playwright.__path__ = []
    async_api = ModuleType("playwright.async_api")
    async_api.Page = Page
    playwright.async_api = async_api
    wait_for_load_state = Page.wait_for_load_state
    dependencies = {
        "httpx": client, "config": config, "database": database,
        "TikTokApi": api, "playwright": playwright, "playwright.async_api": async_api,
    }
    module = load_runtime("tiktok", dependencies)
    return module, SimpleNamespace(
        client=client, database=database, instances=instances,
        Page=Page, wait_for_load_state=wait_for_load_state,
        dependencies=dependencies,
    )


class ParsingTests(unittest.TestCase):
    def test_counts_support_grouping_and_decimal_suffixes(self):
        cases = {
            "1 234 567 views": 1_234_567,
            "1,234,567 views": 1_234_567,
            "1.234.567 views": 1_234_567,
            "1,2M subscribers": 1_200_000,
            "1.2K views": 1_200,
            "1,234K views": 1_234_000,
            "1.234,5": 1_234,
            "1,2 млн. подписчиков": 1_200_000,
            "1 тыс. подписчиков": 1_000,
            "no count": 0,
            "": 0,
        }
        for value, expected in cases.items():
            with self.subTest(value=value):
                self.assertEqual(utils.parse_sub_count(value), expected)

    def test_tiktok_and_youtube_urls_are_not_cross_classified(self):
        youtube = "https://www.youtube.com/@example-channel"
        self.assertEqual(utils.extract_usernames(youtube), [])
        self.assertEqual(utils.extract_youtube_channels(youtube), ["example-channel"])
        self.assertEqual(utils.extract_usernames("https://www.tiktok.com/@creator.name"), ["creator.name"])
        self.assertEqual(utils.extract_youtube_channels("https://youtube.com/user/OldChannel"), ["user/OldChannel"])
        self.assertEqual(utils.extract_youtube_channels("https://youtube.com/c/CustomChannel"), ["c/CustomChannel"])
        self.assertEqual(utils.extract_youtube_channels("https://youtube.com/channel/UCabcdefghijk"), ["UCabcdefghijk"])

    def test_bare_handle_interpretation_depends_on_selected_checker(self):
        text = "@my-channel"
        self.assertEqual(utils.extract_usernames(text, include_bare=True), [])
        self.assertEqual(utils.extract_usernames(text, include_bare=False), [])
        self.assertEqual(utils.extract_youtube_channels(text, include_bare=True), ["my-channel"])
        self.assertEqual(utils.extract_youtube_channels(text), [])

    def test_youtube_video_formats_and_order(self):
        text = "https://youtu.be/abcdefghijk https://youtube.com/watch?feature=share&v=ABCDEFGHIJK https://youtube.com/shorts/lmnopqrstuv https://youtube.com/live/12345678901 https://youtube.com/embed/zyxwvutsrqp"
        self.assertEqual(utils.extract_youtube_videos(text), ["abcdefghijk", "ABCDEFGHIJK", "lmnopqrstuv", "12345678901", "zyxwvutsrqp"])

    def test_resolve_youtube_handle_strips_query_and_fragment(self):
        self.assertEqual(utils.resolve_yt_handle("https://youtube.com/@example-channel?sub=1#top"), "example-channel")
        self.assertEqual(utils.resolve_yt_handle("@example-channel"), "example-channel")
        self.assertEqual(utils.resolve_yt_handle("https://youtube.com/user/old-channel"), "old-channel")
        self.assertEqual(utils.resolve_yt_handle("user/old-channel"), "user/old-channel")

    def test_timestamp_json_helpers_handle_boundaries(self):
        source = 'window.ytInitialData = {"title":"brace } and quote \\"", "items":[1,2]}; tail'
        self.assertEqual(utils.extract_json_from_html(source, "ytInitialData"), {"title": 'brace } and quote "', "items": [1, 2]})
        self.assertEqual(utils.extract_json_from_html("nothing", "ytInitialData"), None)
        self.assertEqual(utils.yt_get_text({"runs": [{"text": "A"}, {"text": "B"}]}), "AB")
        self.assertEqual(utils.yt_deep_get({"items": [1]}, "items", 0), 1)

    def test_youtube_lookalike_hosts_and_embedded_paths_are_rejected(self):
        for value in [
            "https://notyoutube.com/@wrong", "notyoutube.com/@wrong",
            "https://example.com/youtube.com/@wrong", "example.com/youtube.com/@wrong",
            "https://notyoutu.be/abcdefghijk", "notyoutu.be/abcdefghijk",
            "https://youtube.com.example.com/@wrong",
        ]:
            with self.subTest(url=value):
                self.assertEqual(utils.extract_youtube_channels(value), [])
                self.assertEqual(utils.extract_youtube_videos(value), [])

    def test_youtube_video_ids_require_exact_length_in_every_format(self):
        for template in [
            "https://youtu.be/{}", "https://youtube.com/watch?v={}",
            "https://m.youtube.com/watch?v={}", "https://music.youtube.com/watch?v={}",
            "https://youtube.com/shorts/{}", "https://youtube.com/live/{}",
            "https://youtube.com/embed/{}",
        ]:
            for video_id in ["abcdefghijkx", "abcdefghij", "\u0430" * 11]:
                with self.subTest(url=template.format(video_id)):
                    self.assertEqual(utils.extract_youtube_videos(template.format(video_id)), [])

    def test_youtube_watch_requires_the_v_query_parameter(self):
        for query in ["not-v=abcdefghijk", "feature=share&not-v=abcdefghijk", "video=abcdefghijk"]:
            with self.subTest(query=query):
                self.assertEqual(utils.extract_youtube_videos(f"https://youtube.com/watch?{query}"), [])
        self.assertEqual(utils.extract_youtube_videos("https://youtube.com/watch?not-v=ABCDEFGHIJK&v=abcdefghijk"), ["abcdefghijk"])

    def test_mobile_music_and_channel_tabs_preserve_mixed_input_order(self):
        text = " ".join([
            "https://m.youtube.com/watch?v=abcdefghijk",
            "https://www.youtube.com/@creator/videos",
            "https://youtube.com/user/OldChannel/videos",
            "https://m.youtube.com/c/CustomChannel/shorts",
            "https://youtube.com/channel/UCabcdefghijk/streams?view=0#top",
            "https://music.youtube.com/watch?v=ABCDEFGHIJK",
            "https://youtu.be/lmnopqrstuv",
            "https://youtube.com/watch?feature=share&v=abcdefghijk",
            "https://youtube.com/@creator/streams",
        ])
        self.assertEqual(utils.extract_youtube_videos(text), ["abcdefghijk", "ABCDEFGHIJK", "lmnopqrstuv"])
        self.assertEqual(utils.extract_youtube_channels(text), ["creator", "user/OldChannel", "c/CustomChannel", "UCabcdefghijk"])


class YouTubeRuntimeTests(unittest.IsolatedAsyncioTestCase):
    async def test_legacy_channel_paths_fetch_the_matching_about_route(self):
        initial = {"metadata": {"channelMetadataRenderer": {"title": "Legacy channel", "externalId": "UC1234567890"}}}
        html = "var ytInitialData = " + json.dumps(initial) + ";"
        for prefix in ["user", "c"]:
            url = f"https://www.youtube.com/{prefix}/OldChannel/about"
            for raw in [
                f"/{prefix}/OldChannel", f"{prefix}/OldChannel",
                f"https://youtube.com/{prefix}/OldChannel",
                f"youtube.com/{prefix}/OldChannel/videos",
                f"https://m.youtube.com/{prefix}/OldChannel/videos?view=0#top",
            ]:
                with self.subTest(channel=raw):
                    youtube, client = youtube_fixture({url: html})
                    result = await youtube.fetch_youtube_data(raw)
                    self.assertIsNotNone(result)
                    self.assertEqual(client.requests, [url])
                    self.assertEqual(result["title"], "Legacy channel")
                    self.assertEqual(result["channel_id"], "UC1234567890")
                    self.assertFalse(client.options[0]["trust_env"])

    async def test_advertisements_do_not_replace_the_video_title_and_owner(self):
        contents = [
            {"adSlotRenderer": {"title": {"simpleText": "Advertisement"}}},
            {"videoPrimaryInfoRenderer": {"title": {"simpleText": "Actual video"}, "viewCount": {"videoViewCountRenderer": {"viewCount": {"simpleText": "1,234 views"}}}}},
            {"videoSecondaryInfoRenderer": {"owner": {"videoOwnerRenderer": {"title": {"runs": [{"text": "Actual owner"}]}}}}},
        ]
        youtube, _ = youtube_fixture({"https://www.youtube.com/watch?v=abcdefghijk": "var ytInitialData = " + json.dumps({
            "contents": {"twoColumnWatchNextResults": {"results": {"results": {"contents": contents}}}},
        }) + ";"})
        result = await youtube.fetch_youtube_video_data("abcdefghijk")
        self.assertIsNotNone(result)
        self.assertEqual(result["title"], "Actual video")
        self.assertEqual(result["channel_name"], "Actual owner")
        self.assertEqual(result["views"], 1234)

    async def test_comment_count_comes_from_the_comments_panel(self):
        def panel(target, count):
            return {"engagementPanelSectionListRenderer": {
                "targetId": target,
                "header": {"engagementPanelTitleHeaderRenderer": {"contextualInfo": {"simpleText": str(count)}}},
            }}

        for has_comments, expected in [(True, 88), (False, 0)]:
            with self.subTest(has_comments=has_comments):
                panels = [panel("engagement-panel-structured-description", 999)]
                if has_comments:
                    panels.append(panel("engagement-panel-comments-section", 88))
                initial = {
                    "contents": {"twoColumnWatchNextResults": {"results": {"results": {"contents": [
                        {"videoPrimaryInfoRenderer": {"title": {"simpleText": "Sample"}}},
                    ]}}}},
                    "engagementPanels": panels,
                }
                youtube, _ = youtube_fixture({"https://www.youtube.com/watch?v=abcdefghijk": "var ytInitialData = " + json.dumps(initial) + ";"})
                result = await youtube.fetch_youtube_video_data("abcdefghijk")
                self.assertIsNotNone(result)
                self.assertEqual(result["comments"], expected)


class TikTokRuntimeTests(unittest.IsolatedAsyncioTestCase):
    def load_fixture(self, **kwargs):
        module, fixture = tiktok_fixture(**kwargs)
        self.enterContext(patch.dict(sys.modules, fixture.dependencies))
        return module, fixture

    async def test_flat_and_nested_profiles_preserve_followers_and_limit_video_totals(self):
        stats = {"followerCount": 42, "videoCount": 30}
        user = {"id": "1234567890", "language": "en"}
        region_html = '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">' + json.dumps({
            "__DEFAULT_SCOPE__": {"webapp.video-detail": {"itemInfo": {"itemStruct": {"locationCreated": "US"}}}},
        }) + "</script>"
        responses = {f"https://www.tiktok.com/@sample/video/{i}": region_html for i in range(20)}
        for profile in [{**user, "stats": stats}, {"userInfo": {"user": user, "stats": stats}}]:
            with self.subTest(nested="userInfo" in profile):
                tiktok, fixture = self.load_fixture(responses=responses)
                requested_counts = []

                async def videos(count):
                    requested_counts.append(count)
                    for i in range(30):
                        yield SimpleNamespace(as_dict={
                            "id": str(i), "createTime": 1735689600,
                            "stats": {"playCount": 1, "diggCount": 2, "commentCount": 3, "shareCount": 4, "collectCount": 5},
                        })

                account = SimpleNamespace(info=AsyncMock(return_value=profile), videos=videos)
                api = SimpleNamespace(user=Mock(return_value=account))
                tiktok.tiktok = api
                result = await tiktok.fetch_tiktok_data("sample")
                self.assertIsNotNone(result)
                self.assertEqual(result["followers"], 42)
                self.assertEqual(result["video_count"], 30)
                self.assertEqual([video["id"] for video in result["videos"]], [str(i) for i in range(20)])
                self.assertEqual([result[key] for key in ["views", "likes", "comments", "shares", "saves"]], [20, 40, 60, 80, 100])
                self.assertEqual(requested_counts, [20])
                self.assertEqual(len(fixture.client.requests), 20)
                self.assertTrue(all(video["region"] == "US" for video in result["videos"]))
                fixture.database.increment_checks.assert_called_once_with()
                api.user.assert_called_once_with(username="sample")

    async def test_fetched_videos_confirm_posts_when_profile_stats_are_missing(self):
        tiktok, fixture = self.load_fixture()

        async def videos(count):
            yield SimpleNamespace(as_dict={
                "id": "123", "createTime": 1735689600,
                "stats": {"playCount": 7, "diggCount": 2},
            })

        account = SimpleNamespace(info=AsyncMock(return_value={"id": "123"}), videos=videos)
        tiktok.tiktok = SimpleNamespace(user=Mock(return_value=account))
        tiktok._scrape_video_regions = AsyncMock(return_value={})
        result = await tiktok.fetch_tiktok_data("sample")
        self.assertIsNotNone(result)
        self.assertTrue(result["has_posts"])
        self.assertEqual(result["video_count"], 0)
        self.assertEqual(result["views"], 7)
        self.assertEqual(len(result["videos"]), 1)
        fixture.database.increment_checks.assert_called_once_with()
        self.assertEqual(fixture.client.requests, [])

    async def test_initialization_is_idempotent_and_preserves_the_page_method(self):
        tiktok, fixture = self.load_fixture()
        self.assertIs(fixture.Page.wait_for_load_state, fixture.wait_for_load_state)
        await tiktok.init_tiktok()
        await tiktok.init_tiktok()
        self.assertEqual(len(fixture.instances), 1)
        api = fixture.instances[0]
        api.create_sessions.assert_awaited_once()
        self.assertEqual(api.create_sessions.call_args.kwargs["browser"], "chromium")
        self.assertIs(tiktok.tiktok, api)
        self.assertIs(fixture.Page.wait_for_load_state, fixture.wait_for_load_state)
        self.assertEqual(fixture.client.requests, [])

    async def test_shutdown_closes_once_and_clears_the_session(self):
        tiktok, fixture = self.load_fixture()
        await tiktok.init_tiktok()
        api = fixture.instances[0]
        await tiktok.shutdown_tiktok()
        await tiktok.shutdown_tiktok()
        api.close_sessions.assert_awaited_once_with()
        self.assertIsNone(tiktok.tiktok)

    async def test_failed_initialization_closes_partial_sessions(self):
        tiktok, fixture = self.load_fixture(session_error=RuntimeError("Fixture session creation failed"))
        with self.assertLogs(tiktok.logger, level="ERROR"):
            await tiktok.init_tiktok()
        self.assertEqual(len(fixture.instances), 1)
        api = fixture.instances[0]
        api.create_sessions.assert_awaited_once()
        api.close_sessions.assert_awaited_once_with()
        self.assertIsNone(tiktok.tiktok)
        self.assertIs(fixture.Page.wait_for_load_state, fixture.wait_for_load_state)
        await tiktok.shutdown_tiktok()
        api.close_sessions.assert_awaited_once_with()

    async def test_shutdown_failure_still_clears_the_session(self):
        tiktok, fixture = self.load_fixture(close_error=RuntimeError("Fixture cleanup failed"))
        await tiktok.init_tiktok()
        api = fixture.instances[0]
        with self.assertLogs(tiktok.logger, level="ERROR"):
            await tiktok.shutdown_tiktok()
        self.assertIsNone(tiktok.tiktok)
        await tiktok.shutdown_tiktok()
        api.close_sessions.assert_awaited_once_with()
        self.assertIs(fixture.Page.wait_for_load_state, fixture.wait_for_load_state)


class FormattingTests(unittest.TestCase):
    def test_tiktok_dynamic_values_are_escaped_and_heuristic_is_named(self):
        sample = {
            "username": "creator", "has_posts": True, "account_id": "#123", "views": 10,
            "likes": 2, "video_count": 1, "followers": 1000, "language": "<b>xx</b>",
            "region": "<img src=x>", "reg_date": "01.01.25", "reg_time": "12:00 UTC",
            "comments": 3, "shares": 4, "saves": 5,
            "videos": [{"id": "123", "views": 2, "likes": 1, "comments": 0, "shares": 0,
                        "saves": 0, "create_time": "12:00 UTC", "create_date": "01.01.25", "region": "<i>X</i>"}],
        }
        result = formatters.format_main_stats(sample)
        self.assertIn("&lt;b&gt;xx&lt;/b&gt;", result)
        self.assertIn("&lt;img src=x&gt;", result)
        self.assertIn("Низкие просмотры (эвристика)", result)
        self.assertIn("последних 1 загруженных видео", result)
        self.assertNotIn("<img", result)
        self.assertNotIn("Теневой бан", result)

    def test_youtube_untrusted_titles_dates_and_tags_are_escaped(self):
        channel = formatters.format_yt_main_stats({"title": "A & B <channel>", "has_posts": True, "views": 1, "subs": 2, "video_count": 3, "country": "<b>here</b>"})
        video = formatters.format_yt_vid_main_stats({"title": "<script>X</script>", "duration": 60, "views": 1, "likes": 2, "comments": 3, "upload_date": "<date>", "channel_name": "<owner>"})
        details = formatters.format_yt_vid_info_text({"link_safety": None, "tags": ["<tag>"], "title": "<title>", "video_id": "abc"})
        self.assertIn("A &amp; B &lt;channel&gt;", channel)
        self.assertNotIn("<channel>", channel)
        self.assertNotIn("<script>", video)
        self.assertNotIn("<date>", video)
        self.assertNotIn("<tag>", details)

    def test_youtube_channel_id_is_escaped_in_channel_details(self):
        channel_id = "<b>&'\"ABC"
        result = formatters.format_yt_info_text({
            "title": "Sample", "channel": "sample", "link_safety": None,
            "channel_id": channel_id,
        })
        self.assertIn("#&lt;b&gt;&amp;&#x27;&quot;ABC", result)
        self.assertNotIn("| #<b", result)
        message = ElementTree.fromstring(f"<message>{result}</message>")
        self.assertIn(f"Sample | #{channel_id}", "".join(message.itertext()))
        self.assertEqual([child.tag for child in message], ["b", "b"])

    def test_video_counts_are_escaped_on_both_platforms(self):
        video_count = "<b>7</b>&"
        cases = [
            (formatters.format_main_stats, {
                "username": "sample", "has_posts": True, "account_id": "#123",
                "views": 10, "likes": 2, "video_count": video_count,
                "followers": 5, "region": "US", "language": "en",
                "reg_date": "01.01.25", "reg_time": "12:00 UTC", "videos": [],
            }),
            (formatters.format_yt_main_stats, {
                "title": "Sample", "has_posts": True, "views": 10,
                "subs": 5, "video_count": video_count, "country": "US",
            }),
        ]
        for formatter, data in cases:
            with self.subTest(formatter=formatter.__name__):
                result = formatter(data)
                self.assertIn("&lt;b&gt;7&lt;/b&gt;&amp;", result)
                self.assertNotIn(video_count, result)
                message = ElementTree.fromstring(f"<message>{result}</message>")
                self.assertIn(video_count, "".join(message.itertext()))
                self.assertEqual([child.tag for child in message], ["b"])

    def test_youtube_channel_id_shortening_and_empty_placeholder_are_preserved(self):
        for channel_id, expected in [("UC123456789012345", "#UC1234567890"), ("", "#—")]:
            with self.subTest(channel_id=channel_id):
                result = formatters.format_yt_info_text({
                    "title": "Sample", "channel": "sample", "link_safety": None,
                    "channel_id": channel_id,
                })
                self.assertIn(f"Sample | {expected}\n", result)


class CleanCopyTests(unittest.TestCase):
    def test_every_python_file_parses_without_importing_or_connecting(self):
        for source in PROJECT.glob("*.py"):
            with self.subTest(file=source.name):
                ast.parse(source.read_text(encoding="utf-8"), filename=source.name)

    def test_no_proxy_configuration_or_session_cookie_in_runtime_source(self):
        source = "\n".join(path.read_text(encoding="utf-8") for path in PROJECT.glob("*.py"))
        self.assertNotRegex(source, r"(?i)\bproxies?\s*=")
        self.assertNotRegex(source, r"(?i)\bproxy\s*:")
        self.assertNotRegex(source, r"https?://[^/\s:@]+:[^/\s@]+@")
        self.assertNotIn("YT_COOKIES", source)
        self.assertNotIn("ctypes.windll", source)

    def test_database_path_is_project_relative_and_has_no_user_database(self):
        import config
        self.assertTrue(config.DB_PATH.is_absolute())
        self.assertEqual(config.DB_PATH.parent, PROJECT.resolve())
        self.assertFalse(config.DB_PATH.exists())

    def test_environment_template_has_no_credentials_or_demo_admin_ids(self):
        values = dict(line.split("=", 1) for line in (PROJECT / ".env.example").read_text(encoding="utf-8").splitlines() if "=" in line)
        self.assertEqual(values["BOT_TOKEN"], "")
        self.assertEqual(values["ADMIN_IDS"], "")
        self.assertNotIn("MENU_PHOTO_PATH", values)
        self.assertEqual(values["DB_PATH"], "")


if __name__ == "__main__":
    unittest.main(verbosity=2)
