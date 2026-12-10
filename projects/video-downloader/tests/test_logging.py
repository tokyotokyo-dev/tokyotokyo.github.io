import io
import logging
import sys
import unittest
from unittest.mock import patch

from video_bot.logging_setup import SecretFilter, configure_logging


DUMMY_TOKEN = "123456789:" + "A" * 32
OTHER_DUMMY_TOKEN = "987654321:" + "B" * 32


class SecretFilterTests(unittest.TestCase):
    def record(self, message, args=(), exc_info=None):
        return logging.LogRecord("test.video_bot", logging.ERROR, __file__, 1, message, args, exc_info)

    def filtered_text(self, record, token=DUMMY_TOKEN):
        self.assertTrue(SecretFilter(token).filter(record))
        return logging.Formatter("%(message)s").format(record)

    def test_configured_token_is_redacted_in_plain_and_repeated_messages(self):
        record = self.record("token=" + DUMMY_TOKEN + " repeated=" + DUMMY_TOKEN)
        text = self.filtered_text(record)
        self.assertNotIn(DUMMY_TOKEN, text)
        self.assertEqual(text.count("[token]"), 2)

    def test_token_shaped_values_are_redacted_without_configuration(self):
        for token in (DUMMY_TOKEN, OTHER_DUMMY_TOKEN):
            with self.subTest(token=token):
                text = self.filtered_text(self.record("token=" + token), token="")
                self.assertNotIn(token, text)
                self.assertIn("[token]", text)

    def test_configured_token_is_redacted_even_if_it_does_not_match_generic_pattern(self):
        token = "dummy-configured-secret"
        text = self.filtered_text(self.record("secret=" + token), token=token)
        self.assertEqual(text, "secret=[token]")

    def test_positional_and_mapping_arguments_are_formatted_before_redaction(self):
        records = (
            self.record("token=%s url=%s", (DUMMY_TOKEN, "https://example.com/private?key=dummy")),
            self.record("token=%(token)s url=%(url)s", ({
                "token": DUMMY_TOKEN, "url": "https://example.com/private?key=dummy",
            },)),
        )
        for record in records:
            with self.subTest(message=record.msg):
                text = self.filtered_text(record)
                self.assertEqual(text, "token=[token] url=[url]")
                self.assertEqual(record.args, ())
                self.assertEqual(record.msg, text)

    def test_http_urls_with_credentials_queries_and_fragments_are_redacted(self):
        for url in (
            "https://example.com/private?key=dummy#fragment",
            "http://dummy:password@example.com/private",
            "https://api.telegram.org/bot" + DUMMY_TOKEN + "/sendVideo",
            "https://пример.рф/видео?ключ=значение",
        ):
            with self.subTest(url=url):
                text = self.filtered_text(self.record("Download failed: " + url))
                self.assertEqual(text, "Download failed: [url]")

    def test_url_redaction_is_case_insensitive(self):
        for scheme in ("HTTP", "HTTPS", "HtTpS"):
            url = scheme + "://example.com/private?password=dummy"
            with self.subTest(scheme=scheme):
                text = self.filtered_text(self.record("Download failed: " + url))
                self.assertNotIn(url, text)
                self.assertEqual(text, "Download failed: [url]")

    def test_multiple_urls_and_tokens_across_lines_are_redacted(self):
        message = (
            "first https://example.com/first?key=dummy " + DUMMY_TOKEN
            + "\nsecond http://example.com/second " + OTHER_DUMMY_TOKEN
        )
        text = self.filtered_text(self.record(message))
        self.assertEqual(text.count("[url]"), 2)
        self.assertEqual(text.count("[token]"), 2)
        self.assertNotIn("example.com", text)
        self.assertNotIn(DUMMY_TOKEN, text)
        self.assertNotIn(OTHER_DUMMY_TOKEN, text)

    def test_unicode_nonsecret_messages_are_preserved(self):
        message = "Ошибка загрузки: видео недоступно 🎵 — файл №42"
        self.assertEqual(self.filtered_text(self.record(message)), message)

    def test_exception_details_and_preformatted_traceback_are_removed(self):
        private_details = "dummy-cookie-secret"
        try:
            raise RuntimeError(private_details + " https://example.com/private " + DUMMY_TOKEN)
        except RuntimeError:
            record = self.record("Upload failed", exc_info=sys.exc_info())
        record.exc_text = "Traceback: " + private_details + " " + DUMMY_TOKEN
        text = self.filtered_text(record)
        self.assertEqual(text, "Upload failed")
        self.assertIsNone(record.exc_info)
        self.assertIsNone(record.exc_text)
        self.assertNotIn(private_details, text)
        self.assertNotIn(DUMMY_TOKEN, text)

    def test_exception_as_message_argument_is_redacted(self):
        exception = RuntimeError("failed " + DUMMY_TOKEN + " https://example.com/private")
        text = self.filtered_text(self.record("Download: %s", (exception,)))
        self.assertEqual(text, "Download: failed [token] [url]")

    def test_stack_info_does_not_leak_tokens_or_urls(self):
        record = self.record("Download failed")
        record.stack_info = "Stack: " + DUMMY_TOKEN + " https://example.com/private"
        text = self.filtered_text(record)
        self.assertNotIn(DUMMY_TOKEN, text)
        self.assertNotIn("https://example.com/private", text)

    def test_filter_can_be_applied_repeatedly(self):
        record = self.record("%s %s", (DUMMY_TOKEN, "https://example.com/private"))
        first = self.filtered_text(record)
        second = self.filtered_text(record)
        self.assertEqual(first, second)


class ConfigureLoggingTests(unittest.TestCase):
    def setUp(self):
        self.root = logging.getLogger()
        old_handlers = self.root.handlers[:]
        old_level = self.root.level
        old_disable = self.root.manager.disable
        self.root.handlers = []
        logging.disable(logging.NOTSET)
        self.addCleanup(self.restore_logging, old_handlers, old_level, old_disable)

    def restore_logging(self, old_handlers, old_level, old_disable):
        for handler in self.root.handlers[:]:
            self.root.removeHandler(handler)
            handler.close()
        self.root.handlers = old_handlers
        self.root.setLevel(old_level)
        logging.disable(old_disable)

    def test_configured_handler_redacts_child_logger_and_exception_output(self):
        stream = io.StringIO()
        with patch("sys.stderr", stream):
            configure_logging(DUMMY_TOKEN, "INFO")
            child = logging.Logger("test.video_bot.child", logging.NOTSET)
            child.parent = self.root
            child.warning("token=%s url=%s", DUMMY_TOKEN, "https://example.com/private")
            try:
                raise RuntimeError("dummy-cookie-secret " + OTHER_DUMMY_TOKEN)
            except RuntimeError:
                child.exception("Download failed")
        output = stream.getvalue()
        self.assertIn("WARNING test.video_bot.child token=[token] url=[url]", output)
        self.assertIn("ERROR test.video_bot.child Download failed", output)
        self.assertNotIn(DUMMY_TOKEN, output)
        self.assertNotIn(OTHER_DUMMY_TOKEN, output)
        self.assertNotIn("example.com", output)
        self.assertNotIn("dummy-cookie-secret", output)
        self.assertNotIn("Traceback", output)

    def test_configure_logging_applies_level(self):
        stream = io.StringIO()
        with patch("sys.stderr", stream):
            configure_logging(DUMMY_TOKEN, "WARNING")
            self.root.info("filtered-info-message")
            self.root.warning("visible-warning-message")
        self.assertEqual(self.root.level, logging.WARNING)
        self.assertNotIn("filtered-info-message", stream.getvalue())
        self.assertIn("visible-warning-message", stream.getvalue())

    def test_reconfiguration_replaces_handlers_without_duplicate_messages(self):
        stream = io.StringIO()
        with patch("sys.stderr", stream):
            configure_logging(DUMMY_TOKEN, "INFO")
            configure_logging(DUMMY_TOKEN, "DEBUG")
            self.root.info("one-message")
        self.assertEqual(len(self.root.handlers), 1)
        self.assertEqual(self.root.level, logging.DEBUG)
        self.assertEqual(stream.getvalue().count("one-message"), 1)


if __name__ == "__main__":
    unittest.main()
