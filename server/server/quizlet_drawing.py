"""Field selection for handwriting; answer comparison stays shared with writing."""
import re

DRAWING_MODES = ("kanji_kana", "kana_translation", "kanji_translation", "kana_kanji")
_KANJI = re.compile(r"[㐀-䶿一-鿿豈-﫿々]")


def drawing_fields(mode: str, char_jp: str | None, word_jp: str, ru: str) -> tuple[str, str]:
    target = word_jp if mode in ("kana_translation", "kana_kanji") else char_jp or ""
    prompt = (char_jp or "") if mode == "kana_kanji" else word_jp if mode == "kanji_kana" else ru
    return target, prompt


def is_drawing_word_eligible(mode: str, char_jp: str | None, word_jp: str, ru: str) -> bool:
    target, prompt = drawing_fields(mode, char_jp, word_jp, ru)
    if not target.strip() or not prompt.strip():
        return False
    if mode == "kana_kanji":
        return not _KANJI.search(target) and bool(_KANJI.search(prompt))
    return not _KANJI.search(target) if mode == "kana_translation" else bool(_KANJI.search(target))
