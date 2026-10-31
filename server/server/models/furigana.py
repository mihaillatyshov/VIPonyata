import re

from pydantic import BaseModel, Field, field_validator

from server.furigana import KANJI


class FuriganaReadingReq(BaseModel):
    text: str = Field(min_length=1, max_length=200, strict=True)

    @field_validator("text")
    @classmethod
    def validate_text(cls, value: str) -> str:
        if not KANJI.search(value) or not re.fullmatch(
                r"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\U00020000-\U0002fa1f々〆\s、。！？「」『』（）]+", value):
            raise ValueError("Выделите японское слово с иероглифами, включая окуригану")
        return value
