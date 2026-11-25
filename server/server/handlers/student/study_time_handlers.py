from datetime import datetime
from typing import Annotated

from flask import request
from pydantic import BaseModel, Field
from sqlalchemy import select

from server.common import DBsession
from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.models.db_models import AssessmentTry, FinalBossTry, HomeworkTry, QuizletSession
from server.models.utils import validate_req
from server.routes.routes_utils import get_current_user_id
from server.study_time import QUIZLET_IDLE_SECONDS, TEST_IDLE_SECONDS, record_activity


class StudyActivityReq(BaseModel):
    timestamps: list[Annotated[float, Field(ge=0, allow_inf_nan=False)]] = Field(min_length=1, max_length=1000)
    sent_at: Annotated[float, Field(ge=0, allow_inf_nan=False)] | None = None


def save_study_activity(kind: str, attempt_id: int):
    models = {"assessment": AssessmentTry, "final_boss": FinalBossTry,
              "homework": HomeworkTry, "quizlet": QuizletSession}
    model = models.get(kind)
    if model is None:
        raise InvalidAPIUsage("Unknown study activity", 404)
    data = validate_req(StudyActivityReq, request.json)
    now = datetime.now()
    # Align the batch to server time, independently of the student's system clock.
    clock_offset = now.timestamp() - data.sent_at if data.sent_at is not None else 0
    owner = model.student_id if model is HomeworkTry else model.user_id
    with DBsession.begin() as session:
        attempt = session.scalars(select(model).where(model.id == attempt_id, owner == get_current_user_id())
                                  .with_for_update()).one_or_none()
        if attempt is None:
            raise InvalidAPIUsage("Study attempt not found", 404)
        finished = attempt.is_finished if kind == "quizlet" else attempt.end_datetime is not None
        if not finished:
            start = attempt.started_at if kind == "quizlet" else attempt.start_datetime
            threshold = QUIZLET_IDLE_SECONDS if kind == "quizlet" else TEST_IDLE_SECONDS
            for timestamp in sorted(set(data.timestamps)):
                timestamp += clock_offset
                if timestamp > now.timestamp() + 5 or timestamp < start.timestamp():
                    continue
                record_activity(attempt, start, min(now, datetime.fromtimestamp(timestamp)), threshold)
    return {"message": "ok"}
