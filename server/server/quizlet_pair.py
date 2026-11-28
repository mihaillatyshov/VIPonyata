"""Eligibility for explicit Quizlet pair modes."""
import re

_KANJI = re.compile(r"[㐀-䶿一-鿿豈-﫿々]")


def is_pair_word_eligible(mode: str, char_jp: str | None, word_jp: str, ru: str) -> bool:
    left = word_jp if mode == "kana_translation" else char_jp or ""
    right = word_jp if mode == "kanji_kana" else ru
    return (bool(left.strip() and right.strip())
            and (not _KANJI.search(left) if mode == "kana_translation" else bool(_KANJI.search(left)))
            and (mode != "kanji_kana" or not _KANJI.search(right)))
