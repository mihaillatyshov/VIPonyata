import re
import unittest
from unittest.mock import patch

from server.dictation import base_text, compare, feedback_readings, feedback_with_readings
from server.furigana import _kanji_ruby, add_readings


class DictationReadingsTest(unittest.TestCase):
    def test_saved_annotations_exclude_okurigana_in_feedback(self):
        for base, reading, expected in [
            ("知って", "しって", "<ruby>知<rt>し</rt></ruby>って"),
            ("三つ", "みっつ", "<ruby>三<rt>みっ</rt></ruby>つ"),
            ("取り戻す", "とりもどす", "<ruby>取<rt>と</rt></ruby>り<ruby>戻<rt>もど</rt></ruby>す"),
            ("お祝い", "おいわい", "お<ruby>祝<rt>いわ</rt></ruby>い"),
        ]:
            with self.subTest(base=base):
                script = f"<ruby>{base}<rt>{reading}</rt></ruby>"
                self.assertEqual(feedback_readings(script), expected)
                result = compare(base, script)
                self.assertTrue(result["correct"])
                self.assertEqual(result["target_script"], expected)
                # Existing results also normalize annotations when reopened.
                result["target_script"] = script
                self.assertEqual(feedback_with_readings(result, script)["target_script"], expected)
                self.assertTrue(compare(reading, script)["correct"])

    def test_plain_script_feedback_has_readings(self):
        text = "私は日本の車を三つ知っています。"
        result = compare("incorrect", text)
        self.assertEqual(base_text(result["target_script"]), text)
        for word in ["私", "日本", "車", "三", "知"]:
            self.assertIn(f"<ruby>{word}<rt>", result["target_script"])
        self.assertNotIn("<ruby>三つ", result["target_script"])

    def test_saved_teacher_reading_is_preserved(self):
        script = "<ruby>私<rt>わたくし</rt></ruby>は日本の車を知っています。"
        annotated = feedback_readings(script)
        self.assertIn("<ruby>私<rt>わたくし</rt></ruby>", annotated)
        self.assertIn("<ruby>車<rt>くるま</rt></ruby>", annotated)
        self.assertEqual(base_text(annotated), base_text(script))

    def test_old_feedback_is_enriched_without_regrading(self):
        script = "私【わたくし】は学生です。"
        saved = {**compare("incorrect", script), "answer": "incorrect"}
        saved.pop("target_script")
        saved["correction"] = {**compare("私は学生です", script), "answer": "私は学生です"}
        saved["correction"].pop("target_script")
        updated = feedback_with_readings(saved, script)
        self.assertIn("<ruby>私<rt>わたくし</rt></ruby>", updated["target_script"])
        self.assertIn("<ruby>学生<rt>がくせい</rt></ruby>", updated["correction"]["target_script"])
        for key in ["correct", "entered", "target", "answer", "mistakes_count"]:
            self.assertEqual(updated[key], saved[key])
        self.assertNotIn("target_script", saved)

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
