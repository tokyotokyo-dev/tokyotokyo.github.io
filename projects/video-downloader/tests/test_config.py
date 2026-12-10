import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from video_bot import config


DUMMY_TOKEN = "123456789:" + "A" * 32


class LoadSettingsTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.project_dir = Path(temporary.name).resolve()
        self.env_file = self.project_dir / ".env"
        project_patch = patch.object(config, "PROJECT_DIR", self.project_dir)
        project_patch.start()
        self.addCleanup(project_patch.stop)
        environment_patch = patch.dict(os.environ, {"BOT_TOKEN": DUMMY_TOKEN}, clear=True)
        environment_patch.start()
        self.addCleanup(environment_patch.stop)

    def load(self, **overrides):
        with patch.dict(os.environ, overrides):
            return config.load_settings(self.env_file)

    def test_token_is_required(self):
        del os.environ["BOT_TOKEN"]
        with self.assertRaises(config.ConfigurationError):
            self.load()

    def test_invalid_tokens_are_rejected(self):
        for value in ("", " ", "dummy", "123:short", "abc:" + "A" * 32,
                      "123:" + "A" * 19, DUMMY_TOKEN + "!"):
            with self.subTest(value=value):
                with self.assertRaises(config.ConfigurationError):
                    self.load(BOT_TOKEN=value)

    def test_valid_dummy_token_is_trimmed(self):
        self.assertEqual(self.load(BOT_TOKEN="  " + DUMMY_TOKEN + "\n").token, DUMMY_TOKEN)

    def test_missing_token_can_be_read_from_default_project_dotenv(self):
        self.env_file.write_text("BOT_TOKEN=" + DUMMY_TOKEN + "\n", encoding="utf-8")
        del os.environ["BOT_TOKEN"]
        self.assertEqual(config.load_settings().token, DUMMY_TOKEN)

    def test_environment_takes_precedence_over_dotenv_and_dotenv_fills_missing_values(self):
        dotenv_token = "987654321:" + "B" * 32
        self.env_file.write_text(
            "BOT_TOKEN=" + dotenv_token + "\n"
            "DOWNLOAD_WORKERS=7\n"
            "QUEUE_CAPACITY=8\n"
            "REQUEST_INTERVAL_SEC=0\n",
            encoding="utf-8",
        )
        settings = self.load(DOWNLOAD_WORKERS="3")
        self.assertEqual(settings.token, DUMMY_TOKEN)
        self.assertEqual(settings.workers, 3)
        self.assertEqual(settings.queue_capacity, 8)
        self.assertEqual(settings.request_interval, 0)

    def test_empty_environment_token_does_not_fall_back_to_dotenv(self):
        self.env_file.write_text("BOT_TOKEN=" + DUMMY_TOKEN + "\n", encoding="utf-8")
        with self.assertRaises(config.ConfigurationError):
            self.load(BOT_TOKEN="")

    def test_cloud_defaults_and_limits(self):
        settings = self.load()
        self.assertFalse(settings.local_api)
        self.assertIsNone(settings.api_base_url)
        self.assertEqual(settings.max_file_size_bytes, 49_000_000)
        self.assertEqual(self.load(MAX_FILE_SIZE_BYTES="50000000").max_file_size_bytes, 50_000_000)
        with self.assertRaises(config.ConfigurationError):
            self.load(MAX_FILE_SIZE_BYTES="50000001")

    def test_local_api_defaults_and_limits(self):
        settings = self.load(BOT_API_BASE_URL="http://localhost:8081/")
        self.assertTrue(settings.local_api)
        self.assertEqual(settings.api_base_url, "http://localhost:8081")
        self.assertEqual(settings.max_file_size_bytes, 2_000_000_000)
        self.assertEqual(
            self.load(BOT_API_BASE_URL="http://localhost:8081", MAX_FILE_SIZE_BYTES="2000000000")
            .max_file_size_bytes,
            2_000_000_000,
        )
        with self.assertRaises(config.ConfigurationError):
            self.load(BOT_API_BASE_URL="http://localhost:8081", MAX_FILE_SIZE_BYTES="2000000001")

    def test_empty_base_url_keeps_cloud_limits(self):
        self.assertFalse(self.load(BOT_API_BASE_URL="  ").local_api)
        with self.assertRaises(config.ConfigurationError):
            self.load(BOT_API_BASE_URL="", MAX_FILE_SIZE_BYTES="2000000000")

    def test_valid_base_urls(self):
        for value in ("http://127.0.0.1:8081", "http://[::1]:8081", "https://api.example.com"):
            with self.subTest(value=value):
                self.assertEqual(self.load(BOT_API_BASE_URL=value).api_base_url, value)

    def test_base_url_rejects_unsupported_schemes_credentials_and_extra_components(self):
        for value in (
            "localhost:8081", "//localhost:8081", "ftp://localhost:8081", "http://",
            "http://user@localhost:8081", "http://user:pass@localhost:8081",
            "http://localhost:8081/bot", "http://localhost:8081/token",
            "http://localhost:8081?token=dummy", "http://localhost:8081#token",
        ):
            with self.subTest(value=value):
                with self.assertRaises(config.ConfigurationError):
                    self.load(BOT_API_BASE_URL=value)

    def test_base_url_rejects_invalid_ports(self):
        for value in ("http://localhost:invalid", "http://localhost:65536", "http://localhost:-1"):
            with self.subTest(value=value):
                with self.assertRaises(config.ConfigurationError):
                    self.load(BOT_API_BASE_URL=value)

    def test_malformed_ipv6_base_url_raises_configuration_error(self):
        with self.assertRaises(config.ConfigurationError):
            self.load(BOT_API_BASE_URL="http://[::1")

    def test_base_url_rejects_empty_credentials(self):
        for value in ("http://@localhost:8081", "http://:@localhost:8081"):
            with self.subTest(value=value):
                with self.assertRaises(config.ConfigurationError):
                    self.load(BOT_API_BASE_URL=value)

    def test_base_url_rejects_whitespace_and_control_characters_inside_authority(self):
        for value in ("http://local host:8081", "http://local\nhost:8081", "http://local\thost:8081"):
            with self.subTest(value=value):
                with self.assertRaises(config.ConfigurationError):
                    self.load(BOT_API_BASE_URL=value)

    def test_default_paths_are_resolved_from_project_directory(self):
        settings = self.load()
        self.assertEqual(settings.downloads_dir, self.project_dir / "downloads")
        self.assertEqual(settings.database_path, self.project_dir / "data" / "bot.sqlite3")
        self.assertIsNone(settings.cookies_path)
        self.assertIsNone(settings.ffmpeg_path)
        self.assertFalse(settings.downloads_dir.exists())
        self.assertFalse(settings.database_path.parent.exists())

    def test_relative_paths_are_normalized_from_project_directory(self):
        settings = self.load(
            DOWNLOAD_DIR="cache/../downloads",
            DATABASE_PATH="state/../data/bot.sqlite3",
            COOKIES_PATH="secrets/../cookies.txt",
        )
        self.assertEqual(settings.downloads_dir, self.project_dir / "downloads")
        self.assertEqual(settings.database_path, self.project_dir / "data" / "bot.sqlite3")
        self.assertEqual(settings.cookies_path, self.project_dir / "cookies.txt")

    def test_absolute_paths_remain_absolute(self):
        absolute = self.project_dir / "external"
        settings = self.load(
            DOWNLOAD_DIR=str(absolute / "downloads"),
            DATABASE_PATH=str(absolute / "state.sqlite3"),
            COOKIES_PATH=str(absolute / "cookies.txt"),
        )
        self.assertEqual(settings.downloads_dir, absolute / "downloads")
        self.assertEqual(settings.database_path, absolute / "state.sqlite3")
        self.assertEqual(settings.cookies_path, absolute / "cookies.txt")

    def test_home_relative_paths_are_expanded(self):
        expanded = self.project_dir / "expanded-home" / "downloads"
        with patch.object(Path, "expanduser", return_value=expanded):
            self.assertEqual(self.load(DOWNLOAD_DIR="~/downloads").downloads_dir, expanded)

    def test_relative_ffmpeg_path_is_resolved_from_project_directory(self):
        settings = self.load(FFMPEG_PATH="tools/ffmpeg")
        self.assertEqual(Path(settings.ffmpeg_path), self.project_dir / "tools" / "ffmpeg")

    def test_numeric_overrides_are_parsed(self):
        settings = self.load(
            MAX_FILE_SIZE_BYTES="1", MAX_DURATION_SEC="60", DOWNLOAD_WORKERS="3",
            QUEUE_CAPACITY="8", METADATA_CONCURRENCY="4", METADATA_TIMEOUT_SEC="1.5",
            DOWNLOAD_TIMEOUT_SEC="20.5", UPLOAD_TIMEOUT_SEC="30.5", SOCKET_TIMEOUT_SEC="2.5",
            SELECTION_TTL_SEC="15", REQUEST_INTERVAL_SEC="0.25",
        )
        self.assertEqual(
            (settings.max_file_size_bytes, settings.max_duration, settings.workers,
             settings.queue_capacity, settings.metadata_concurrency, settings.metadata_timeout,
             settings.download_timeout, settings.upload_timeout, settings.socket_timeout,
             settings.selection_ttl, settings.request_interval),
            (1, 60, 3, 8, 4, 1.5, 20.5, 30.5, 2.5, 15, 0.25),
        )

    def test_nonpositive_and_nonfinite_numeric_values_are_rejected(self):
        names = (
            "MAX_FILE_SIZE_BYTES", "MAX_DURATION_SEC", "DOWNLOAD_WORKERS", "QUEUE_CAPACITY",
            "METADATA_CONCURRENCY", "METADATA_TIMEOUT_SEC", "DOWNLOAD_TIMEOUT_SEC",
            "UPLOAD_TIMEOUT_SEC", "SOCKET_TIMEOUT_SEC", "SELECTION_TTL_SEC",
        )
        for name in names:
            for value in ("0", "-1", "true", "false", "NaN", "Infinity", "-inf", "1e309", ""):
                with self.subTest(name=name, value=value):
                    with self.assertRaises(config.ConfigurationError):
                        self.load(**{name: value})

    def test_fractional_values_are_rejected_for_integer_settings(self):
        for name in ("MAX_FILE_SIZE_BYTES", "MAX_DURATION_SEC", "DOWNLOAD_WORKERS",
                     "QUEUE_CAPACITY", "METADATA_CONCURRENCY", "SELECTION_TTL_SEC"):
            with self.subTest(name=name):
                with self.assertRaises(config.ConfigurationError):
                    self.load(**{name: "1.5"})

    def test_request_interval_can_be_zero_but_not_negative_boolean_or_nonfinite(self):
        self.assertEqual(self.load(REQUEST_INTERVAL_SEC="0").request_interval, 0)
        for value in ("-0.01", "true", "false", "nan", "inf", "-inf", "1e309", ""):
            with self.subTest(value=value):
                with self.assertRaises(config.ConfigurationError):
                    self.load(REQUEST_INTERVAL_SEC=value)

    def test_user_ids_are_positive_deduplicated_and_trimmed(self):
        self.assertEqual(self.load(ALLOWED_USER_IDS=" 42, 7,42,, ").allowed_user_ids, frozenset({7, 42}))
        self.assertEqual(self.load(ALLOWED_USER_IDS="").allowed_user_ids, frozenset())

    def test_invalid_user_ids_are_rejected(self):
        for value in ("0", "-1", "42,0", "42,-7", "42,abc", "true", "1.5", "nan", "inf"):
            with self.subTest(value=value):
                with self.assertRaises(config.ConfigurationError):
                    self.load(ALLOWED_USER_IDS=value)

    def test_default_and_custom_allowed_hosts(self):
        self.assertEqual(self.load().allowed_hosts, config.DEFAULT_HOSTS)
        self.assertEqual(
            self.load(ALLOWED_HOSTS=" YouTube.COM., youtu.be, video.example.com, ").allowed_hosts,
            ("youtube.com", "youtu.be", "video.example.com"),
        )

    def test_invalid_allowed_hosts_are_rejected(self):
        for value in ("", " , ", "https://youtube.com", "youtube.com/path", "*.youtube.com",
                      "youtube.com:443", "youtube.com@evil.test", "localhost", "127.0.0.1",
                      "youtube..com", "-youtube.com", "youtube.com, invalid"):
            with self.subTest(value=value):
                with self.assertRaises(config.ConfigurationError):
                    self.load(ALLOWED_HOSTS=value)

    def test_logging_level_is_validated_and_case_normalized(self):
        for level in ("DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"):
            with self.subTest(level=level):
                self.assertEqual(self.load(LOG_LEVEL=level.lower()).log_level, level)
        for level in ("", "TRACE", "WARN", "42"):
            with self.subTest(level=level):
                with self.assertRaises(config.ConfigurationError):
                    self.load(LOG_LEVEL=level)


class PrepareSettingsTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.project_dir = Path(temporary.name).resolve()

    def settings(self, **overrides):
        return config.Settings(
            token=DUMMY_TOKEN,
            downloads_dir=self.project_dir / "downloads" / "nested",
            database_path=self.project_dir / "state" / "bot.sqlite3",
            **overrides,
        )

    def test_prepare_creates_directories_and_is_idempotent(self):
        settings = self.settings()
        with patch.object(config.shutil, "which", return_value="dummy-executable"):
            settings.prepare()
            settings.prepare()
        self.assertTrue(settings.downloads_dir.is_dir())
        self.assertTrue(settings.database_path.parent.is_dir())
        self.assertFalse(settings.database_path.exists())

    def test_both_ffmpeg_and_ffprobe_must_be_available_on_path(self):
        for missing in ("ffmpeg", "ffprobe"):
            with self.subTest(missing=missing):
                with patch.object(config.shutil, "which", side_effect=lambda name: None if name == missing else "dummy"):
                    with self.assertRaises(config.ConfigurationError):
                        self.settings().prepare()

    def test_missing_cookies_file_is_rejected(self):
        with patch.object(config.shutil, "which", return_value="dummy"):
            with self.assertRaises(config.ConfigurationError):
                self.settings(cookies_path=self.project_dir / "missing-cookies.txt").prepare()
            with self.assertRaises(config.ConfigurationError):
                self.settings(cookies_path=self.project_dir).prepare()

    def test_existing_cookie_file_is_preserved(self):
        cookies = self.project_dir / "cookies.txt"
        cookies.write_text("dummy-cookie-content", encoding="utf-8")
        with patch.object(config.shutil, "which", return_value="dummy"):
            self.settings(cookies_path=cookies).prepare()
        self.assertEqual(cookies.read_text(encoding="utf-8"), "dummy-cookie-content")

    def test_explicit_ffmpeg_file_and_directory_require_sibling_ffprobe(self):
        tools_dir = self.project_dir / "tools"
        tools_dir.mkdir()
        suffix = ".exe" if os.name == "nt" else ""
        ffmpeg = tools_dir / ("ffmpeg" + suffix)
        ffprobe = tools_dir / ("ffprobe" + suffix)
        ffmpeg.touch()
        for location in (tools_dir, ffmpeg):
            with self.subTest(location=location):
                with self.assertRaises(config.ConfigurationError):
                    self.settings(ffmpeg_path=str(location)).prepare()
        ffprobe.touch()
        with patch.object(config.shutil, "which", side_effect=AssertionError("Explicit path must not search PATH")):
            for location in (tools_dir, ffmpeg):
                with self.subTest(location=location):
                    self.settings(ffmpeg_path=str(location)).prepare()


if __name__ == "__main__":
    unittest.main()
