from flask import request
from pydantic import BaseModel, Field

from server.dictation import compare
from server.exceptions.ApiExceptions import InvalidRequestJson
from server.furigana import _converter, _converter_lock, KANJI
from server.models.utils import validate_req


class PreviewReq(BaseModel):
    script: str = Field(max_length=4000)
    answer: str = Field(min_length=1, max_length=2000)
    reveal: bool = False
    firstAnswer: str | None = Field(default=None, max_length=2000)


class ReadingsReq(BaseModel):
    text: str = Field(min_length=1, max_length=2000, pattern=r"^[^<>]+$")


def _payload():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise InvalidRequestJson()
    return payload


def preview_dictation():
    data = validate_req(PreviewReq, _payload(), validation_message="Проверьте текст скрипта и ответа")
    result = {**compare(data.answer, data.script), "answer": data.answer}
    if data.reveal and data.firstAnswer is not None and data.firstAnswer != data.answer:
        result = {**compare(data.firstAnswer, data.script), "answer": data.firstAnswer, "correction": result}
    return {"result": result} if data.reveal or result["correct"] else {"hint": {"answer": data.answer, "mistakes_count": result["mistakes_count"]}}


def dictation_readings():
    data = validate_req(ReadingsReq, _payload(), validation_message="Введите текст без HTML (до 2000 символов)")
    with _converter_lock:
        tokens = _converter().convert(data.text)
    return {"script": "".join(
        f'<ruby>{token["orig"]}<rt>{token["hira"]}</rt></ruby>'
        if KANJI.search(token["orig"]) and not KANJI.search(token["hira"]) else token["orig"]
        for token in tokens)}
