import unittest

from video_bot.config import DEFAULT_HOSTS
from video_bot.urls import InvalidURL, extract_url


class ExtractURLTests(unittest.TestCase):
    def extract(self, text):
        return extract_url(text, DEFAULT_HOSTS)

    def test_allowed_hosts_and_subdomains(self):
        for host in DEFAULT_HOSTS:
            for prefix in ("", "www.", "nested.media."):
                url = "https://" + prefix + host + "/watch?v=dummy"
                with self.subTest(host=host, prefix=prefix):
                    self.assertEqual(self.extract(url), url)

    def test_http_and_https_are_allowed_and_scheme_is_normalized(self):
        for scheme in ("http", "https", "HTTP", "HTTPS"):
            with self.subTest(scheme=scheme):
                self.assertEqual(
                    self.extract(scheme + "://youtube.com/watch?v=dummy"),
                    scheme.lower() + "://youtube.com/watch?v=dummy",
                )

    def test_host_matching_is_case_insensitive_and_allows_trailing_dns_dot(self):
        for host in ("YouTube.COM", "WWW.YouTube.COM."):
            url = "https://" + host + "/watch?v=dummy"
            with self.subTest(host=host):
                self.assertEqual(self.extract(url), url)

    def test_text_and_punctuation_can_surround_one_url(self):
        url = "https://youtu.be/dummy"
        for text in (
            "Watch " + url + " now", "(" + url + ")", "<" + url + ">",
            '"' + url + '"', "[" + url + "]", url + ".", url + ",", url + "!",
        ):
            with self.subTest(text=text):
                self.assertEqual(self.extract(text), url)

    def test_fragment_is_removed_but_path_and_query_are_preserved(self):
        self.assertEqual(
            self.extract("https://youtube.com/watch?v=dummy&t=12#private-fragment"),
            "https://youtube.com/watch?v=dummy&t=12",
        )

    def test_unicode_surrounding_text_and_video_paths(self):
        url = "https://youtube.com/видео/猫?title=музыка&emoji=🎵"
        self.assertEqual(self.extract("Скачай, пожалуйста: " + url + " Спасибо 🙏"), url)

    def test_idn_host_is_compared_using_ascii_idna(self):
        url = "https://пример.рф/видео"
        self.assertEqual(extract_url(url, ("xn--e1afmkfd.xn--p1ai",)), url)

    def test_empty_or_missing_http_url_is_rejected(self):
        for text in ("", " ", "Видео 🎵", "youtube.com/watch?v=dummy", "ftp://youtube.com/a",
                     "javascript:alert(1)", "https://", "https:///watch"):
            with self.subTest(text=text):
                with self.assertRaises(InvalidURL):
                    self.extract(text)

    def test_multiple_urls_are_rejected_even_when_identical(self):
        for text in (
            "https://youtu.be/first https://youtube.com/second",
            "https://youtu.be/first\nhttps://youtu.be/first",
            "<https://youtu.be/first><https://youtube.com/second>",
            "https://youtu.be/first https://untrusted.example/second",
        ):
            with self.subTest(text=text):
                with self.assertRaises(InvalidURL):
                    self.extract(text)

    def test_multiple_urls_separated_only_by_punctuation_are_rejected(self):
        for separator in (",", ";", ")("):
            text = "https://youtu.be/first" + separator + "https://youtube.com/second"
            with self.subTest(separator=separator):
                with self.assertRaises(InvalidURL):
                    self.extract(text)

    def test_credentials_are_rejected_including_empty_credentials(self):
        for credentials in ("dummy@", "dummy:password@", ":password@", "@", ":@"):
            with self.subTest(credentials=credentials):
                with self.assertRaises(InvalidURL):
                    self.extract("https://" + credentials + "youtube.com/watch?v=dummy")

    def test_local_and_private_hosts_are_rejected(self):
        for host in (
            "localhost", "localhost.localdomain", "127.0.0.1", "127.1", "0.0.0.0",
            "10.0.0.1", "172.16.0.1", "192.168.1.1", "169.254.169.254", "[::1]",
            "[fe80::1]", "[::ffff:127.0.0.1]", "2130706433", "0x7f000001",
        ):
            with self.subTest(host=host):
                with self.assertRaises(InvalidURL):
                    self.extract("http://" + host + "/video")

    def test_untrusted_hosts_and_suffix_bypasses_are_rejected(self):
        for host in (
            "untrusted.example", "evilyoutube.com", "youtube.com.evil.example",
            "youtube.comevil.example", "youtube-com.example", "youtu.be.evil.example",
            "youtube.com%2eevil.example", "youtube%2ecom", "youtube.com%00.evil.example",
            "youtube.com..evil.example",
        ):
            with self.subTest(host=host):
                with self.assertRaises(InvalidURL):
                    self.extract("https://" + host + "/watch?v=dummy")

    def test_unicode_confusable_hosts_are_rejected(self):
        for host in ("yоutube.com", "youtube.cоm", "уoutube.com", "пример.рф"):
            with self.subTest(host=host):
                with self.assertRaises(InvalidURL):
                    self.extract("https://" + host + "/video")

    def test_custom_allowlist_does_not_fall_back_to_defaults(self):
        self.assertEqual(
            extract_url("https://media.example.com/video", ("example.com",)),
            "https://media.example.com/video",
        )
        with self.assertRaises(InvalidURL):
            extract_url("https://youtube.com/video", ("example.com",))
        with self.assertRaises(InvalidURL):
            extract_url("https://youtube.com/video", ())

    def test_standard_ports_are_allowed(self):
        for port in (80, 443):
            url = "https://youtube.com:" + str(port) + "/video"
            with self.subTest(port=port):
                self.assertEqual(self.extract(url), url)

    def test_nonstandard_or_malformed_ports_are_rejected(self):
        for port in ("0", "22", "8080", "65535", "65536", "-1", "invalid", "443:80"):
            with self.subTest(port=port):
                with self.assertRaises(InvalidURL):
                    self.extract("https://youtube.com:" + port + "/video")

    def test_malformed_ipv6_and_invalid_unicode_hosts_raise_invalid_url(self):
        for url in (
            "https://[::1/video", "https://[invalid]/video",
            "https://youtube.com／evil.example/video", "https://\ud800.example/video",
        ):
            with self.subTest(url=repr(url)):
                with self.assertRaises(InvalidURL):
                    self.extract(url)

    def test_backslashes_and_control_characters_are_rejected(self):
        for url in (
            "https://youtube.com\\@evil.example/video",
            "https://youtube.com/video\\dummy",
            "https://youtube.com/video\x00dummy",
            "https://youtube.com/\x01dummy",
        ):
            with self.subTest(url=repr(url)):
                with self.assertRaises(InvalidURL):
                    self.extract(url)

    def test_length_limit_is_inclusive(self):
        prefix = "https://youtube.com/"
        exact_limit = prefix + "a" * (2048 - len(prefix))
        self.assertEqual(self.extract(exact_limit), exact_limit)
        with self.assertRaises(InvalidURL):
            self.extract(exact_limit + "a")


if __name__ == "__main__":
    unittest.main()
