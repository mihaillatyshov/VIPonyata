import json
from typing import Literal

from flask import request
from pydantic import BaseModel, Field
from sqlalchemy import select

from server.common import DBsession
from server.dictation import compare, feedback_with_readings
from server.exceptions.ApiExceptions import InvalidAPIUsage, InvalidRequestJson
from server.handlers.common.assessment_task_flow import check_task_req
from server.models.assessment import DictationTaskRes
from server.models.db_models import AssessmentTry, FinalBossTry, HomeworkTry, HomeworkAssignmentTarget
from server.models.utils import validate_req
from server.queries import StudentDBqueries as DBQS
from server.routes.routes_utils import get_current_user_id


class CheckReq(BaseModel):
    kind: Literal["assessment", "final_boss", "homework"]
    activityId: int = Field(gt=0)
    taskId: int = Field(ge=0)
    segmentId: str
    answer: str = Field(min_length=1, max_length=2000)
    retry: bool = False
    reveal: bool = False


def check_dictation():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        raise InvalidRequestJson()
    data = validate_req(CheckReq, payload, validation_message="Проверьте ответ и параметры диктанта")
    user_id = get_current_user_id()
    if data.kind == "homework":
        if DBQS.get_homework_assignment_by_id_for_student(data.activityId, user_id) is None:
            raise InvalidAPIUsage("Задание недоступно", 403)
        model = HomeworkTry
        query = select(model).join(HomeworkAssignmentTarget, model.target_id == HomeworkAssignmentTarget.id).where(
            HomeworkAssignmentTarget.assignment_id == data.activityId, model.student_id == user_id)
    else:
        queries = DBQS.AssessmentQueries if data.kind == "assessment" else DBQS.FinalBossQueries
        queries.get_by_id(data.activityId, user_id)
        model = AssessmentTry if data.kind == "assessment" else FinalBossTry
        query = select(model).where(model.base_id == data.activityId, model.user_id == user_id)
    with DBsession.begin() as session:
        attempt = session.scalars(query.where(model.end_datetime == None).with_for_update()).first()
        if attempt is None:
            raise InvalidAPIUsage("Попытка уже завершена или не начата", 409)
        tasks = json.loads(attempt.done_tasks)
        if data.taskId >= len(tasks) or tasks[data.taskId].get("name") != "dictation":
            raise InvalidAPIUsage("Диктант не найден", 404)
        task = DictationTaskRes(**tasks[data.taskId])
        ids = [segment.id for segment in task.segments]
        if data.segmentId not in ids:
            raise InvalidAPIUsage("Предложение не найдено", 404)
        if any(segment_id not in task.results for segment_id in ids[:ids.index(data.segmentId)]):
            raise InvalidAPIUsage("Сначала проверьте предыдущее предложение", 409)
        previous = task.results.get(data.segmentId)
        if previous is not None and not data.retry:
            return {"result": feedback_with_readings(previous, task.meta_scripts[data.segmentId])}
        if data.retry and (previous is None or len(task.results) != len(ids)):
            raise InvalidAPIUsage("Повтор доступен после завершения диктанта", 409)
        comparison = compare(data.answer, task.meta_scripts[data.segmentId])
        hint = task.hints.get(data.segmentId)
        if not data.reveal and not comparison["correct"]:
            summary = {"answer": data.answer, "mistakes_count": comparison["mistakes_count"]}
            if not data.retry:
                if hint is None:
                    task.hints[data.segmentId] = summary
                    task.drafts[data.segmentId] = data.answer
                    tasks[data.taskId] = task.model_dump()
                    attempt.done_tasks = json.dumps(tasks, ensure_ascii=False)
                else:
                    summary = hint
            return {"hint": summary}
        if not data.retry and hint is None and data.reveal:
            raise InvalidAPIUsage("Сначала проверьте количество ошибок", 409)
        result = {**comparison, "answer": data.answer}
        if not data.retry:
            first_answer = hint["answer"] if hint is not None else data.answer
            if first_answer != data.answer:
                result = {**compare(first_answer, task.meta_scripts[data.segmentId]), "answer": first_answer,
                          "correction": result}
            task.results[data.segmentId] = result
            task.drafts[data.segmentId] = data.answer
            tasks[data.taskId] = task.model_dump()
            attempt.done_tasks = json.dumps(tasks, ensure_ascii=False)
            attempt.checked_tasks = json.dumps(check_task_req(tasks), ensure_ascii=False)
        return {"result": result}
