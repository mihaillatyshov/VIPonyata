"""Local reading lookup; saved ruby remains independent of this dictionary."""
import re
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
