"""Local reading lookup; saved ruby remains independent of this dictionary."""
import re
import unicodedata
from functools import lru_cache
from threading import Lock

from pykakasi import kakasi

KANJI = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\U00020000-\U0002fa1f々〆]")
_converter_lock = Lock()


@lru_cache(maxsize=1)
def _converter():
    return kakasi()


@lru_cache(maxsize=2048)
def get_reading(text: str) -> str | None:
    with _converter_lock:
        reading = "".join(item["hira"] for item in _converter().convert(text))
    # Unknown characters must never be presented as a successful reading.
    return None if KANJI.search(reading) else reading


def _hiragana(text: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c
                   for c in unicodedata.normalize("NFC", text))


def _kanji_ruby(text: str, reading: str) -> str:
    """Use literal kana as anchors; skip unknown or ambiguous alignments."""
    if not KANJI.search(text) or not reading or KANJI.search(reading):
        return text
    parts = [part for part in re.split(f"({KANJI.pattern}+)", text) if part]
    normalized = _hiragana(reading)

    @lru_cache(maxsize=None)
    def align(part_index: int, reading_index: int) -> tuple[str, ...]:
        if part_index == len(parts):
            return ("",) if reading_index == len(reading) else ()
        part = parts[part_index]
        if not KANJI.fullmatch(part[0]):
            anchor = _hiragana(part)
            if normalized.startswith(anchor, reading_index):
                return tuple(part + tail for tail in align(part_index + 1, reading_index + len(anchor)))
            return ()
        results = []
        for end in range(reading_index + 1, len(reading) + 1):
            for tail in align(part_index + 1, end):
                results.append(f"<ruby>{part}<rt>{reading[reading_index:end]}</rt></ruby>" + tail)
                if len(results) == 2:
                    return tuple(results)
        return tuple(results)

    results = align(0, 0)
    return results[0] if len(results) == 1 else text


def add_readings(text: str) -> str:
    with _converter_lock:
        tokens = _converter().convert(text)
    return "".join(_kanji_ruby(token["orig"], token["hira"]) for token in tokens)
