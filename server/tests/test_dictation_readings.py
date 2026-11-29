import re
import unittest
from unittest.mock import patch

from server.dictation import base_text, compare
from server.furigana import _kanji_ruby, add_readings


class DictationReadingsTest(unittest.TestCase):
    def test_screenshot_sentences(self):
        for text, expected in [
            ("今週３つのカフェに行きます。", "<ruby>行<rt>い</rt></ruby>きます"),
            ("今日は授業が六つありました。", "<ruby>六<rt>む</rt></ruby>つ"),
        ]:
            with self.subTest(text=text):
                script = add_readings(text)
                self.assertIn(expected, script)
                self.assertEqual(base_text(script), text)
                for base in re.findall(r"<ruby>(.*?)<rt>", script):
                    self.assertNotRegex(base, r"[ぁ-ゖァ-ヶ]")
                self.assertTrue(compare(text, script)["correct"])

    def test_kana_anchors(self):
        for text, reading, expected in [
            ("行きます", "いきます", "<ruby>行<rt>い</rt></ruby>きます"),
            ("六つ", "むつ", "<ruby>六<rt>む</rt></ruby>つ"),
            ("お祝い", "おいわい", "お<ruby>祝<rt>いわ</rt></ruby>い"),
            ("取り戻す", "とりもどす", "<ruby>取<rt>と</rt></ruby>り<ruby>戻<rt>もど</rt></ruby>す"),
            ("申し込む", "もうしこむ", "<ruby>申<rt>もう</rt></ruby>し<ruby>込<rt>こ</rt></ruby>む"),
            ("食べる", "タベル", "<ruby>食<rt>タ</rt></ruby>べる"),
            ("学校", "がっこう", "<ruby>学校<rt>がっこう</rt></ruby>"),
        ]:
            with self.subTest(text=text):
                self.assertEqual(_kanji_ruby(text, reading), expected)

    def test_unsafe_alignments_leave_original_text(self):
        for text, reading in [("買う", "かえる"), ("学あ校", "かああこう"), ("未知", "未知"), ("学", ""), ("カフェ。", "かふぇ。")]:
            with self.subTest(text=text):
                self.assertEqual(_kanji_ruby(text, reading), text)

    def test_ambiguous_token_does_not_block_other_readings(self):
        with patch("server.furigana._converter") as converter:
            converter.return_value.convert.return_value = [
                {"orig": "学あ校", "hira": "かああこう"},
                {"orig": "六つ", "hira": "むつ"},
            ]
            self.assertEqual(add_readings("学あ校六つ"), "学あ校<ruby>六<rt>む</rt></ruby>つ")

    def test_kana_answers_keep_okurigana_exactly_once(self):
        script = add_readings("六つ")
        self.assertTrue(compare("むつ", script)["correct"])
        self.assertFalse(compare("むつつ", script)["correct"])


if __name__ == "__main__":
    unittest.main()
