from flask import request

from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.furigana import get_reading
from server.models.furigana import FuriganaReadingReq
from server.models.utils import validate_req


def get_furigana_reading() -> dict:
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise InvalidAPIUsage("Передайте слово для подбора фуриганы", 400)
    data = validate_req(FuriganaReadingReq,
                        payload,
                        validation_message="Выделите японское слово с иероглифами (до 200 символов)")
    return {"reading": get_reading(data.text)}
