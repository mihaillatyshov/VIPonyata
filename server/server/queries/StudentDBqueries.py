from datetime import datetime
import json
import random
from typing import Generic, Literal, TypedDict

from sqlalchemy import delete, literal, select, union_all, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.sql.expression import func

from server.common import DBsession
from server.exceptions.ApiExceptions import (ActivityNotFoundException, CourseNotFoundException, InvalidAPIUsage,
                                             LessonNotFoundException)
from server.handlers.common.assessment_task_flow import check_task_req, parse_new_tasks, parse_student_req
from server.log_lib import LogI
from server.models.db_models import (
    ActivityTryType, ActivityType, Assessment, AssessmentTry, AssessmentTryType, AssessmentType, Course, Dictionary,
    Drilling, DrillingCard, DrillingTry, FinalBoss, FinalBossTry, Hieroglyph, HieroglyphCard, HieroglyphTry, Lesson,
    HomeworkAssignment, HomeworkAssignmentTask, HomeworkAssignmentTarget, HomeworkTry, LexisCardType, LexisTryType,
    LexisType, NotificationStudentToTeacher, NotificationTeacherToStudent, QuizletAssignment, QuizletAssignmentResult,
    QuizletAssignmentSubgroup, QuizletAssignmentTarget, QuizletAssignmentTargetSubgroup, QuizletDictionary,
    QuizletGroup, QuizletSession, QuizletSessionIncorrectWord, QuizletSessionWord, QuizletSubgroup, QuizletSubgroupWord,
    TaskBankItem, User, UserDictionary, UserQuizletLesson, UserQuizletSubgroup, UserQuizletWord)
from server.models.assessment import AssessmentTaskName
from server.models.dictionary import DictionaryAssociationReq, DictionaryImgReq
from server.models.quizlet import (QuizletEndSessionReq, QuizletFlashcardAnswerReq, QuizletPersonalLessonCreateReq,
                                   QuizletRetryIncorrectReq, QuizletSaveProgressReq, QuizletStartSessionReq,
                                   QuizletSubgroupCreateReq, QuizletWordCreateReq, QuizletWordUpdateReq,
                                   QuizletWritingAnswerReq)
from server.quizlet_pair import is_pair_word_eligible
from server.quizlet_drawing import drawing_fields, is_drawing_word_eligible
from server.quizlet_writing import is_writing_answer_correct, is_writing_word_eligible
from server.study_time import QUIZLET_IDLE_SECONDS, TEST_IDLE_SECONDS, elapsed_seconds


#########################################################################################################################
################ Course and Lesson ######################################################################################
#########################################################################################################################
def get_completed_tests_for_student(user_id: int) -> list[dict]:
    """Completion history is independent of teacher checks and result notifications."""
    result = []
    with DBsession.begin() as session:
        for try_type, activity_type, name in (
                (AssessmentTry, Assessment, "assessment_try"),
                (FinalBossTry, FinalBoss, "final_boss_try")):
            rows = session.execute(
                select(try_type, Lesson)
                .join(activity_type, activity_type.id == try_type.base_id)
                .join(Lesson, Lesson.id == activity_type.lesson_id)
                .join(Lesson.users)
                .where(User.id == user_id, try_type.user_id == user_id, try_type.end_datetime != None)
            ).all()
            for attempt, lesson in rows:
                checks = json.loads(attempt.checked_tasks or "[]")
                result.append({
                    "type": name,
                    "activity_try_id": attempt.id,
                    "lesson": {"id": lesson.id, "name": lesson.name},
                    "activity_try": {
                        "id": attempt.id,
                        "base_id": attempt.base_id,
                        "start_datetime": attempt.start_datetime,
                        "end_datetime": attempt.end_datetime,
                        "elapsed_seconds": attempt.elapsed_seconds,
                        "mistakes_count": sum(task.get("mistakes_count", 0) for task in checks),
                        "correct_answers": _get_correct_answers_count(
                            json.loads(attempt.done_tasks or "[]"), checks),
                    },
                })
    return result


def get_available_courses(user_id: int) -> list[Course]:
    with DBsession.begin() as session:
        return session.scalars(
            select(Course).join(Course.users).where(User.id == user_id).order_by(Course.sort).order_by(
                Course.id)).all()


def get_course_by_id_new(course_id: int, user_id: int) -> Course | None:
    with DBsession.begin() as session:
        return session.scalars(
            select(Course).where(Course.id == course_id).join(Course.users).where(User.id == user_id)).one_or_none()


def get_course_by_id(course_id: int, user_id: int) -> Course:
    with DBsession.begin() as session:
        course = session.scalars(
            select(Course).where(Course.id == course_id).join(Course.users).where(User.id == user_id)).one_or_none()

        # TODO move code after to Upper Layer
        if course is not None:
            return course

        if session.scalars(select(Course).where(Course.id == course_id)).one_or_none():
            raise InvalidAPIUsage("You do not have access to this course!", 403)

        raise CourseNotFoundException(course_id)


def get_lessons_by_course_id(course_id: int, user_id: int) -> list[Lesson]:
    with DBsession.begin() as session:
        return session.scalars(
            select(Lesson).where(Lesson.course_id == course_id).join(Lesson.users).where(User.id == user_id).order_by(
                Lesson.number).order_by(Lesson.id)).all()


def get_lesson_by_id_new(lesson_id: int, user_id: int) -> Lesson | None:
    with DBsession.begin() as session:
        return session.scalars(
            select(Lesson).where(Lesson.id == lesson_id).join(Lesson.users).where(User.id == user_id)).one_or_none()


def get_lesson_by_id(lesson_id: int, user_id: int) -> Lesson:
    with DBsession.begin() as session:
        lesson = session.scalars(
            select(Lesson).where(Lesson.id == lesson_id).join(Lesson.users).where(User.id == user_id)).one_or_none()

        # TODO move code after to Upper Layer
        if lesson is not None:
            return lesson

        lesson = session.scalars(select(Lesson).where(Lesson.id == lesson_id)).one_or_none()

        if lesson is not None:
            raise InvalidAPIUsage("You do not have access to this lesson!", 403, {"course_id": lesson.course_id})

        raise LessonNotFoundException(lesson_id)


#########################################################################################################################
################ Activity ###############################################################################################
#########################################################################################################################
class ActivityForNotificationType(TypedDict):
    id: int
    lesson_id: int


class ActivityTryForNotificationType(TypedDict):
    id: int
    base_id: int
    start_datetime: datetime
    end_datetime: datetime
    mistakes_count: int | None
    correct_answers: int | None
    elapsed_seconds: int | None


class UnfinishedLessonsSummaryType(TypedDict):
    has_unfinished_lessons: bool
    unfinished_lessons_count: int
    next_unfinished_course_name: str | None
    next_unfinished_lesson_id: int | None
    next_unfinished_lesson_name: str | None
    next_unfinished_activity_type: Literal["drilling", "hieroglyph", "assessment"] | None
    next_unfinished_activity_id: int | None
    next_unfinished_activity_started_at: datetime | None
    items: list["UnfinishedLessonItemType"]


class UnfinishedLessonItemType(TypedDict):
    course_name: str
    lesson_id: int
    lesson_name: str
    activity_type: Literal["drilling", "hieroglyph", "assessment"]
    activity_id: int
    activity_started_at: datetime


def _unfinished_lesson_ids_subquery(user_id: int):
    drilling_unfinished = select(Drilling.lesson_id.label("lesson_id")).join(
        DrillingTry, DrillingTry.base_id == Drilling.id).where(DrillingTry.user_id == user_id).where(
            DrillingTry.end_datetime == None)

    hieroglyph_unfinished = select(Hieroglyph.lesson_id.label("lesson_id")).join(
        HieroglyphTry, HieroglyphTry.base_id == Hieroglyph.id).where(HieroglyphTry.user_id == user_id).where(
            HieroglyphTry.end_datetime == None)

    assessment_unfinished = select(Assessment.lesson_id.label("lesson_id")).join(
        AssessmentTry, AssessmentTry.base_id == Assessment.id).where(AssessmentTry.user_id == user_id).where(
            AssessmentTry.end_datetime == None)

    return union_all(drilling_unfinished, hieroglyph_unfinished, assessment_unfinished).subquery()


NON_ANSWER_TASK_NAMES = {
    AssessmentTaskName.TEXT,
    AssessmentTaskName.IMG,
    AssessmentTaskName.AUDIO,
    AssessmentTaskName.BLOCK_BEGIN,
    AssessmentTaskName.BLOCK_END,
}


def _get_correct_answers_count(done_tasks: list[dict], checked_tasks: list[dict]) -> int:
    correct_answers = 0

    for done_task, checked_task in zip(done_tasks, checked_tasks):
        task_name = done_task.get("name")
        if task_name in NON_ANSWER_TASK_NAMES:
            continue

        if task_name == AssessmentTaskName.DICTATION.value:
            correct_answers += sum(bool(result.get("correct")) for result in done_task.get("results", {}).values())
            continue

        if checked_task.get("cheked", False) and checked_task.get("mistakes_count", 0) == 0:
            correct_answers += 1

    return correct_answers


def _unfinished_activities_subquery(user_id: int):
    drilling_unfinished = select(Drilling.lesson_id.label("lesson_id"), Drilling.id.label("activity_id"),
                                 DrillingTry.start_datetime.label("started_at"),
                                 literal("drilling").label("activity_type")).join(
                                     DrillingTry, DrillingTry.base_id == Drilling.id).where(
                                         DrillingTry.user_id == user_id).where(DrillingTry.end_datetime == None)

    hieroglyph_unfinished = select(Hieroglyph.lesson_id.label("lesson_id"), Hieroglyph.id.label("activity_id"),
                                   HieroglyphTry.start_datetime.label("started_at"),
                                   literal("hieroglyph").label("activity_type")).join(
                                       HieroglyphTry, HieroglyphTry.base_id == Hieroglyph.id).where(
                                           HieroglyphTry.user_id == user_id).where(HieroglyphTry.end_datetime == None)

    assessment_unfinished = select(Assessment.lesson_id.label("lesson_id"), Assessment.id.label("activity_id"),
                                   AssessmentTry.start_datetime.label("started_at"),
                                   literal("assessment").label("activity_type")).join(
                                       AssessmentTry, AssessmentTry.base_id == Assessment.id).where(
                                           AssessmentTry.user_id == user_id).where(AssessmentTry.end_datetime == None)

    return union_all(drilling_unfinished, hieroglyph_unfinished, assessment_unfinished).subquery()


def _build_unfinished_lessons_summary(user_id: int, course_id: int | None = None) -> UnfinishedLessonsSummaryType:
    with DBsession.begin() as session:
        unfinished_lesson_ids_subquery = _unfinished_lesson_ids_subquery(user_id)
        unfinished_lesson_ids = select(unfinished_lesson_ids_subquery.c.lesson_id).distinct()

        lessons_query = select(Lesson.id, Lesson.name,
                               Course.name).join(Lesson.course).join(Lesson.users).where(User.id == user_id).where(
                                   Lesson.id.in_(unfinished_lesson_ids))
        if course_id is not None:
            lessons_query = lessons_query.where(Lesson.course_id == course_id)

        unfinished_lessons = session.execute(lessons_query.order_by(Lesson.number).order_by(Lesson.id)).all()
        if not unfinished_lessons:
            return {
                "has_unfinished_lessons": False,
                "unfinished_lessons_count": 0,
                "next_unfinished_course_name": None,
                "next_unfinished_lesson_id": None,
                "next_unfinished_lesson_name": None,
                "next_unfinished_activity_type": None,
                "next_unfinished_activity_id": None,
                "next_unfinished_activity_started_at": None,
                "items": [],
            }

        unfinished_activities_subquery = _unfinished_activities_subquery(user_id)
        next_activity_query = select(
            unfinished_activities_subquery.c.activity_type,
            unfinished_activities_subquery.c.activity_id,
            unfinished_activities_subquery.c.started_at,
            Course.name,
            Lesson.id,
            Lesson.name,
        ).join(Lesson, Lesson.id == unfinished_activities_subquery.c.lesson_id).join(Lesson.course).join(
            Lesson.users).where(User.id == user_id)
        if course_id is not None:
            next_activity_query = next_activity_query.where(Lesson.course_id == course_id)

        all_activities = session.execute(
            next_activity_query.order_by(unfinished_activities_subquery.c.started_at.desc(), Lesson.number,
                                         Lesson.id)).all()

        unique_lessons_items: list[UnfinishedLessonItemType] = []
        used_lessons: set[int] = set()
        for activity in all_activities:
            lesson_id = activity[4]
            if lesson_id in used_lessons:
                continue

            used_lessons.add(lesson_id)
            unique_lessons_items.append({
                "course_name": activity[3],
                "lesson_id": lesson_id,
                "lesson_name": activity[5],
                "activity_type": activity[0],
                "activity_id": activity[1],
                "activity_started_at": activity[2],
            })

        next_activity = unique_lessons_items[0] if unique_lessons_items else None

        next_lesson_id, next_lesson_name, next_course_name = unfinished_lessons[0]
        if next_activity is not None:
            return {
                "has_unfinished_lessons": True,
                "unfinished_lessons_count": len(unique_lessons_items),
                "next_unfinished_course_name": next_activity["course_name"],
                "next_unfinished_lesson_id": next_activity["lesson_id"],
                "next_unfinished_lesson_name": next_activity["lesson_name"],
                "next_unfinished_activity_type": next_activity["activity_type"],
                "next_unfinished_activity_id": next_activity["activity_id"],
                "next_unfinished_activity_started_at": next_activity["activity_started_at"],
                "items": unique_lessons_items,
            }

        return {
            "has_unfinished_lessons": True,
            "unfinished_lessons_count": len(unfinished_lessons),
            "next_unfinished_course_name": next_course_name,
            "next_unfinished_lesson_id": next_lesson_id,
            "next_unfinished_lesson_name": next_lesson_name,
            "next_unfinished_activity_type": None,
            "next_unfinished_activity_id": None,
            "next_unfinished_activity_started_at": None,
            "items": [],
        }


def get_unfinished_lessons_summary_by_course_id(course_id: int, user_id: int) -> UnfinishedLessonsSummaryType:
    return _build_unfinished_lessons_summary(user_id=user_id, course_id=course_id)


def get_unfinished_lessons_summary(user_id: int) -> UnfinishedLessonsSummaryType:
    return _build_unfinished_lessons_summary(user_id=user_id)


def finish_unfinished_activity(user_id: int, activity_type: str, activity_id: int) -> None:
    activity_queries_by_type: dict[str, ActivityQueries] = {
        "drilling": DrillingQueries,
        "hieroglyph": HieroglyphQueries,
        "assessment": AssessmentQueries,
    }
    activity_queries = activity_queries_by_type.get(activity_type)
    if activity_queries is None:
        raise InvalidAPIUsage("Unsupported activity type", 400)

    activity_try = activity_queries.get_unfinished_try_by_activity_id(activity_id, user_id)
    activity_try_type = getattr(activity_queries, "_activity_try_type")
    with DBsession.begin() as session:
        attempt = session.scalars(select(activity_try_type).where(
            activity_try_type.id == activity_try.id).with_for_update()).one()
        if attempt.end_datetime is None:
            attempt.end_datetime = datetime.now()
            if isinstance(attempt, (AssessmentTry, FinalBossTry)):
                attempt.elapsed_seconds = elapsed_seconds(
                    attempt, attempt.start_datetime, attempt.end_datetime, TEST_IDLE_SECONDS)


class ActivityQueries(Generic[ActivityType, ActivityTryType]):
    _activity_type: type[ActivityType]
    _activity_try_type: type[ActivityTryType]

    def __init__(self, activity_type: type[ActivityType], activity_try_type: type[ActivityTryType]):
        self._activity_type = activity_type
        self._activity_try_type = activity_try_type

    def get_by_lesson_id(self, lesson_id: int, user_id: int) -> ActivityType | None:
        with DBsession.begin() as session:
            return session.scalars(
                select(self._activity_type).join(self._activity_type.lesson).where(Lesson.id == lesson_id).join(
                    Lesson.users).where(User.id == user_id)).one_or_none()

    def get_by_id_new(self, activity_id: int, user_id: int) -> ActivityType | None:
        with DBsession.begin() as session:
            return session.scalars(                                                                                     #
                select(self._activity_type)                                                                             #
                .where(self._activity_type.id == activity_id)                                                           #
                .join(self._activity_type.lesson)                                                                       #
                .join(Lesson.users)                                                                                     #
                .where(User.id == user_id)                                                                              #
            ).one_or_none()

    def get_for_notifications_by_id(self, activity_id: int, user_id: int) -> ActivityForNotificationType | None:
        with DBsession.begin() as session:
            result = session.execute(                                                                                   #
                select(self._activity_type.id, self._activity_type.lesson_id)                                           #
                .where(self._activity_type.id == activity_id)                                                           #
                .join(self._activity_type.lesson)                                                                       #
                .join(Lesson.users)                                                                                     #
                .where(User.id == user_id)                                                                              #
            ).one_or_none()

            if result is None:
                return None

            return {"id": result[0], "lesson_id": result[1]}

    def get_by_id(self, activity_id: int, user_id: int) -> ActivityType:
        with DBsession.begin() as session:
            activity = session.scalars(
                select(self._activity_type).where(self._activity_type.id == activity_id).join(
                    self._activity_type.lesson).join(Lesson.users).where(User.id == user_id)).one_or_none()

            # TODO move code after to Upper Layer
            if activity is not None:
                return activity

            activity = session.scalars(select(
                self._activity_type).where(self._activity_type.id == activity_id)).one_or_none()

            if activity is not None:
                raise InvalidAPIUsage(f"You do not have access to this {self._activity_type.__name__}!", 403,
                                      {"lesson_id": activity.lesson_id})

            raise ActivityNotFoundException(self._activity_type.__name__)

    def get_tries_by_activity_id(self, activity_id: int, user_id: int) -> list[ActivityTryType]:
        with DBsession.begin() as session:
            return session.scalars(
                select(self._activity_try_type).where(self._activity_try_type.user_id == user_id).join(
                    self._activity_try_type.base).where(self._activity_type.id == activity_id).order_by(
                        self._activity_try_type.try_number)).all()

    def get_unfinished_try_by_activity_id(self, activity_id: int, user_id: int) -> ActivityTryType:
        with DBsession.begin() as session:
            activity_try = session.scalars(
                select(self._activity_try_type).where(self._activity_try_type.end_datetime == None).where(
                    self._activity_try_type.user_id == user_id).join(
                        self._activity_try_type.base).where(self._activity_type.id == activity_id)).one_or_none()

            # TODO move code after to Upper Layer
            if activity_try is not None:
                return activity_try

            activity = session.scalars(select(
                self._activity_type).where(self._activity_type.id == activity_id)).one_or_none()

            if activity_try is not None:
                raise InvalidAPIUsage(f"{self._activity_type.__name__} not started!", 403,
                                      {"lesson_id": activity.lesson_id})

            raise ActivityNotFoundException(self._activity_type.__name__)


#########################################################################################################################
################ Lexis ##################################################################################################
#########################################################################################################################
class LexisQueries(ActivityQueries[LexisType, LexisTryType], Generic[LexisType, LexisTryType, LexisCardType]):
    _lexis_card_type: type[LexisCardType]

    def __init__(self, lexis_type: type[LexisType], lexis_try_type: type[LexisTryType],
                 lexis_card_type: type[LexisCardType]):
        super().__init__(lexis_type, lexis_try_type)
        self._lexis_card_type = lexis_card_type

    def add_new_try(self, try_number: int, activity_id: int, user_id: int) -> LexisTryType:
        with DBsession.begin() as session:
            new_activity_try = self._activity_try_type(try_number=try_number,
                                                       start_datetime=datetime.now(),
                                                       user_id=user_id,
                                                       base_id=activity_id)
            session.add(new_activity_try)
            return new_activity_try

    def set_done_tasks_in_try(self, activity_try_id: int, done_tasks: str) -> None:
        with DBsession.begin() as session:
            session.execute(
                update(self._activity_try_type).where(self._activity_try_type.id == activity_try_id).values(
                    done_tasks=done_tasks))

    def get_cards_by_activity_id(self, activity_id: int) -> list[LexisCardType]:
        with DBsession.begin() as session:
            return session.scalars(select(
                self._lexis_card_type).where(self._lexis_card_type.base_id == activity_id)).all()


#########################################################################################################################
################ Drilling and Hieroglyph ################################################################################
#########################################################################################################################
DrillingQueries = LexisQueries(Drilling, DrillingTry, DrillingCard)
HieroglyphQueries = LexisQueries(Hieroglyph, HieroglyphTry, HieroglyphCard)


#########################################################################################################################
################ Assessment #############################################################################################
#########################################################################################################################
class AssessmentQueriesClass(ActivityQueries[AssessmentType, AssessmentTryType]):
    def add_assessment_new_try(self,
                               try_number: int,
                               activity_id: int,
                               user_id: int,
                               tasks: str = "",
                               checked_tasks: str = "") -> AssessmentTryType | None:
        with DBsession.begin() as session:
            new_activity_try = self._activity_try_type(try_number=try_number,
                                                       start_datetime=datetime.now(),
                                                       user_id=user_id,
                                                       done_tasks=tasks,
                                                       checked_tasks=checked_tasks,
                                                       base_id=activity_id)
            session.add(new_activity_try)
            return new_activity_try

    def add_done_and_check_tasks(self, activity_try_id: int, done_tasks, checked_tasks):
        with DBsession.begin() as session:
            current = session.scalars(select(self._activity_try_type).where(
                self._activity_try_type.id == activity_try_id).with_for_update()).one()
            # A background save may have started before a sentence was checked.
            # Always retain the authoritative first-check results under the row lock.
            incoming = json.loads(done_tasks)
            stored = json.loads(current.done_tasks)
            for new, old in zip(incoming, stored):
                if new.get("name") == old.get("name") == "dictation":
                    new["results"] = old.get("results", {})
                    new["hints"] = old.get("hints", {})
            done_tasks = json.dumps(incoming, ensure_ascii=False)
            checked_tasks = json.dumps(check_task_req(incoming), ensure_ascii=False)
            session.execute(
                update(self._activity_try_type).where(self._activity_try_type.id == activity_try_id).values(
                    done_tasks=done_tasks, checked_tasks=checked_tasks))

    def get_done_tries_by_activity_id(self, activity_id: int, user_id: int) -> list[AssessmentTryType]:
        with DBsession.begin() as session:
            return session.scalars(
                select(self._activity_try_type).where(self._activity_try_type.end_datetime != None).where(
                    self._activity_try_type.user_id == user_id).join(
                        self._activity_try_type.base).where(self._activity_type.id == activity_id).order_by(
                            self._activity_try_type.try_number.desc())).all()

    def get_done_try_by_id(self, activity_try_id: int, user_id: int) -> AssessmentTryType:
        with DBsession.begin() as session:
            return session.scalars(
                select(self._activity_try_type)                                                                         #
                .where(self._activity_try_type.id == activity_try_id)                                                   #
                .where(self._activity_try_type.end_datetime != None)                                                    #
                .where(self._activity_try_type.user_id == user_id)                                                      #
            ).one_or_none()

    def get_done_try_for_notifications_by_id(self, activity_try_id: int,
                                             user_id: int) -> ActivityTryForNotificationType | None:
        with DBsession.begin() as session:
            result = session.execute(                                                                                   #
                select(self._activity_try_type.id, self._activity_try_type.base_id,
                       self._activity_try_type.start_datetime, self._activity_try_type.end_datetime,
                       self._activity_try_type.done_tasks, self._activity_try_type.checked_tasks, self._activity_try_type.elapsed_seconds)                       #
                .where(self._activity_try_type.id == activity_try_id)                                                   #
                .where(self._activity_try_type.end_datetime != None)                                                    #
                .where(self._activity_try_type.user_id == user_id)                                                      #
            ).one_or_none()

            if result is None:
                return None

            done_tasks = json.loads(result[4] or "[]")
            checked_tasks = json.loads(result[5] or "[]")
            mistakes_count = sum(task.get("mistakes_count", 0) for task in checked_tasks)
            correct_answers = _get_correct_answers_count(done_tasks, checked_tasks)
            return {
                "id": result[0],
                "base_id": result[1],
                "start_datetime": result[2],
                "end_datetime": result[3],
                "elapsed_seconds": result[6],
                "mistakes_count": mistakes_count,
                "correct_answers": correct_answers,
            }

    def get_viewed_notifications_by_try_ids(self, activity_try_ids: list[int]) -> set[int]:
        if len(activity_try_ids) == 0:
            return set()

        with DBsession.begin() as session:
            if self._activity_try_type == AssessmentTry:
                result = session.scalars(
                    select(NotificationStudentToTeacher.assessment_try_id).where(
                        NotificationStudentToTeacher.assessment_try_id.in_(activity_try_ids)).where(
                            NotificationStudentToTeacher.viewed == True)).all()
            elif self._activity_try_type == FinalBossTry:
                result = session.scalars(
                    select(NotificationStudentToTeacher.final_boss_try_id).where(
                        NotificationStudentToTeacher.final_boss_try_id.in_(activity_try_ids)).where(
                            NotificationStudentToTeacher.viewed == True)).all()
            else:
                result = []

            return set(try_id for try_id in result if try_id is not None)


AssessmentQueries = AssessmentQueriesClass[Assessment, AssessmentTry](Assessment, AssessmentTry)
FinalBossQueries = AssessmentQueriesClass[FinalBoss, FinalBossTry](FinalBoss, FinalBossTry)


#########################################################################################################################
################ Dictionary #############################################################################################
#########################################################################################################################
def add_user_dictionary_if_not_exists(dictionary_id: int, user_id: int) -> UserDictionary:
    with DBsession.begin() as session:
        dictinary = session.scalars(
            select(UserDictionary).where(UserDictionary.dictionary_id == dictionary_id).where(
                UserDictionary.user_id == user_id)).one_or_none()

        if dictinary is None:
            dictinary = UserDictionary(user_id=user_id, dictionary_id=dictionary_id)
            session.add(dictinary)

        return dictinary


def get_ditcionary_item(dictionary_id: int, user_id: int) -> tuple[Dictionary, UserDictionary]:
    with DBsession.begin() as session:
        result = session.execute(
            select(Dictionary, UserDictionary).join(UserDictionary.dictionary).where(
                Dictionary.id == dictionary_id).where(UserDictionary.user_id == user_id)).one_or_none()
        return result


def get_dictionary(user_id: int) -> list[tuple[Dictionary, UserDictionary]]:
    with DBsession.begin() as session:
        return session.execute(
            select(Dictionary,
                   UserDictionary).join(UserDictionary.dictionary).where(UserDictionary.user_id == user_id)).all()


def add_img_to_dictionary(dictionary_img_req: DictionaryImgReq, user_id: int):
    dictionary_item = add_user_dictionary_if_not_exists(dictionary_img_req.dictionary_id, user_id)

    with DBsession.begin() as session:
        session.execute(
            update(UserDictionary).where(UserDictionary.id == dictionary_item.id).values(img=dictionary_img_req.url))


def add_association_to_dictionary(dictionary_association_req: DictionaryAssociationReq, user_id: int):
    dictionary_item = add_user_dictionary_if_not_exists(dictionary_association_req.dictionary_id, user_id)

    with DBsession.begin() as session:
        session.execute(
            update(UserDictionary).where(UserDictionary.id == dictionary_item.id).values(
                association=dictionary_association_req.association))


def get_dictionary_count(user_id: int) -> int:
    with DBsession.begin() as session:
        return session.scalar(select(func.count()).select_from(UserDictionary).where(UserDictionary.user_id == user_id))


#########################################################################################################################
################ Quizlet ################################################################################################
#########################################################################################################################
def _dump_queue(queue: list[int]) -> str:
    return json.dumps(queue, ensure_ascii=False)


def _load_queue(queue_data: str) -> list[int]:
    try:
        parsed = json.loads(queue_data)
        if isinstance(parsed, list):
            return [int(item) for item in parsed]
    except (json.JSONDecodeError, TypeError, ValueError):
        return []

    return []


def _dump_ids_state(ids: list[int]) -> str:
    return json.dumps(list(dict.fromkeys(int(item) for item in ids)), ensure_ascii=False)


def _ensure_char(word_char_jp: str | None, word_jp: str) -> str:
    return word_char_jp if word_char_jp is not None and word_char_jp != "" else word_jp


def get_quizlet_groups() -> list[QuizletGroup]:
    with DBsession.begin() as session:
        return session.scalars(select(QuizletGroup).order_by(QuizletGroup.sort).order_by(QuizletGroup.id)).all()


def get_quizlet_subgroups(group_ids: list[int]) -> list[QuizletSubgroup]:
    if len(group_ids) == 0:
        return []

    with DBsession.begin() as session:
        return session.scalars(
            select(QuizletSubgroup).where(QuizletSubgroup.group_id.in_(group_ids)).order_by(
                QuizletSubgroup.sort).order_by(QuizletSubgroup.id)).all()


def get_quizlet_words(subgroup_ids: list[int]) -> list[tuple[QuizletSubgroupWord, QuizletDictionary]]:
    if len(subgroup_ids) == 0:
        return []

    with DBsession.begin() as session:
        return session.execute(
            select(QuizletSubgroupWord, QuizletDictionary).join(QuizletSubgroupWord.word).where(
                QuizletSubgroupWord.subgroup_id.in_(subgroup_ids))).all()


def get_personal_quizlet_lesson(user_id: int) -> UserQuizletLesson | None:
    with DBsession.begin() as session:
        return session.scalars(select(UserQuizletLesson).where(UserQuizletLesson.user_id == user_id)).one_or_none()


def create_personal_quizlet_lesson(user_id: int, data: QuizletPersonalLessonCreateReq) -> UserQuizletLesson:
    with DBsession.begin() as session:
        exists = session.scalars(select(UserQuizletLesson).where(UserQuizletLesson.user_id == user_id)).one_or_none()
        if exists is not None:
            raise InvalidAPIUsage("You already have a personal quizlet lesson", 400)

        lesson = UserQuizletLesson(user_id=user_id, title=data.title)
        session.add(lesson)
        return lesson


def update_personal_quizlet_lesson(user_id: int, data: QuizletPersonalLessonCreateReq):
    with DBsession.begin() as session:
        lesson = session.scalars(select(UserQuizletLesson).where(UserQuizletLesson.user_id == user_id)).one_or_none()
        if lesson is None:
            raise InvalidAPIUsage("Personal quizlet lesson not found", 404)
        lesson.title = data.title


def _get_personal_subgroup(subgroup_id: int, user_id: int) -> UserQuizletSubgroup:
    with DBsession.begin() as session:
        subgroup = session.scalars(
            select(UserQuizletSubgroup).join(UserQuizletSubgroup.lesson).where(
                UserQuizletSubgroup.id == subgroup_id).where(UserQuizletLesson.user_id == user_id)).one_or_none()
        if subgroup is None:
            raise InvalidAPIUsage("Personal subgroup not found", 404)
        return subgroup


def get_personal_quizlet_subgroups(user_id: int) -> list[UserQuizletSubgroup]:
    with DBsession.begin() as session:
        return session.scalars(
            select(UserQuizletSubgroup).join(
                UserQuizletSubgroup.lesson).where(UserQuizletLesson.user_id == user_id).order_by(
                    UserQuizletSubgroup.sort).order_by(UserQuizletSubgroup.id)).all()


def create_personal_quizlet_subgroup(user_id: int, data: QuizletSubgroupCreateReq) -> UserQuizletSubgroup:
    with DBsession.begin() as session:
        lesson = session.scalars(select(UserQuizletLesson).where(UserQuizletLesson.user_id == user_id)).one_or_none()
        if lesson is None:
            raise InvalidAPIUsage("Create personal lesson first", 400)

        subgroup = UserQuizletSubgroup(lesson_id=lesson.id, title=data.title, sort=data.sort)
        session.add(subgroup)
        return subgroup


def update_personal_quizlet_subgroup(user_id: int, subgroup_id: int, data: QuizletSubgroupCreateReq):
    subgroup = _get_personal_subgroup(subgroup_id, user_id)
    with DBsession.begin() as session:
        session.execute(
            update(UserQuizletSubgroup).where(UserQuizletSubgroup.id == subgroup.id).values(**data.model_dump()))


def delete_personal_quizlet_subgroup(user_id: int, subgroup_id: int):
    subgroup = _get_personal_subgroup(subgroup_id, user_id)
    with DBsession.begin() as session:
        session.execute(delete(UserQuizletWord).where(UserQuizletWord.subgroup_id == subgroup.id))
        session.execute(delete(UserQuizletSubgroup).where(UserQuizletSubgroup.id == subgroup.id))


def get_personal_quizlet_words(user_id: int) -> list[UserQuizletWord]:
    with DBsession.begin() as session:
        return session.scalars(
            select(UserQuizletWord).join(UserQuizletWord.subgroup).join(UserQuizletSubgroup.lesson).where(
                UserQuizletLesson.user_id == user_id).order_by(UserQuizletWord.id)).all()


def add_personal_quizlet_word(user_id: int, data: QuizletWordCreateReq) -> UserQuizletWord:
    subgroup = _get_personal_subgroup(data.subgroup_id, user_id)

    with DBsession.begin() as session:
        word = UserQuizletWord(subgroup_id=subgroup.id,
                               ru=data.ru,
                               word_jp=data.word_jp,
                               char_jp=data.char_jp,
                               img=data.img)
        session.add(word)
        return word


def update_personal_quizlet_word(user_id: int, word_id: int, data: QuizletWordUpdateReq):
    with DBsession.begin() as session:
        word = session.scalars(
            select(UserQuizletWord).join(UserQuizletWord.subgroup).join(UserQuizletSubgroup.lesson).where(
                UserQuizletLesson.user_id == user_id).where(UserQuizletWord.id == word_id)).one_or_none()
        if word is None:
            raise InvalidAPIUsage("Personal word not found", 404)

        session.execute(update(UserQuizletWord).where(UserQuizletWord.id == word.id).values(**data.model_dump()))


def delete_personal_quizlet_word(user_id: int, word_id: int):
    with DBsession.begin() as session:
        word = session.scalars(
            select(UserQuizletWord).join(UserQuizletWord.subgroup).join(UserQuizletSubgroup.lesson).where(
                UserQuizletLesson.user_id == user_id).where(UserQuizletWord.id == word_id)).one_or_none()
        if word is None:
            raise InvalidAPIUsage("Personal word not found", 404)

        session.execute(delete(UserQuizletWord).where(UserQuizletWord.id == word.id))


def _collect_words_for_session(
        session, user_id: int,
        start_data: QuizletStartSessionReq) -> list[tuple[str, int, str | None, str, str, str | None]]:
    result: list[tuple[str, int, str | None, str, str, str | None]] = []

    if len(start_data.subgroup_ids) > 0:
        teacher_words = session.execute(
            select(QuizletSubgroupWord, QuizletDictionary).join(QuizletSubgroupWord.word).where(
                QuizletSubgroupWord.subgroup_id.in_(start_data.subgroup_ids))).all()

        for _, word in teacher_words:
            result.append(("teacher", word.id, word.char_jp, word.word_jp, word.ru, word.img))

    if len(start_data.user_subgroup_ids) > 0:
        user_words = session.scalars(
            select(UserQuizletWord).join(UserQuizletWord.subgroup).join(
                UserQuizletSubgroup.lesson).where(UserQuizletLesson.user_id == user_id).where(
                    UserQuizletWord.subgroup_id.in_(start_data.user_subgroup_ids))).all()

        for word in user_words:
            result.append(("user", word.id, word.char_jp, word.word_jp, word.ru, word.img))

    unique_result: list[tuple[str, int, str | None, str, str, str | None]] = []
    seen: set[tuple[str, str, str]] = set()
    for _, source_word_id, char_jp, word_jp, ru, img in result:
        dedupe_key = (_ensure_char(char_jp, word_jp), word_jp, ru)
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)
        unique_result.append(("combined", source_word_id, _ensure_char(char_jp, word_jp), word_jp, ru, img))

    return unique_result


def _create_quizlet_session(session,
                            user_id: int,
                            words_data: list[tuple[str, int, str | None, str, str, str | None]],
                            data: QuizletStartSessionReq,
                            assignment_id: int | None = None,
                            enforce_limit: bool = True) -> QuizletSession:
    if data.quiz_type == "pair" and data.pair_mode:
        words_data = [word for word in words_data
                      if is_pair_word_eligible(data.pair_mode, word[2], word[3], word[4])]
    if data.quiz_type == "writing":
        words_data = [word for word in words_data
                      if is_writing_word_eligible(data.writing_mode, word[2], word[3], word[4])]
    if data.quiz_type == "drawing":
        words_data = [
            word for word in words_data
            if is_drawing_word_eligible(data.drawing_mode, word[2], word[3], word[4])
        ]
        if not words_data:
            raise InvalidAPIUsage("В выбранных темах нет слов для этого варианта «Нарисуй»", 400)
    if len(words_data) < (1 if data.quiz_type == "drawing" else 2):
        raise InvalidAPIUsage("At least 2 words are required", 400)

    if enforce_limit and data.max_words is not None and len(words_data) > data.max_words:
        raise InvalidAPIUsage(f"Selected words exceed the allowed limit ({data.max_words})", 400)

    quiz_session = QuizletSession(quiz_type=data.quiz_type,
                                  instruction=data.instruction or "переведи",
                                  show_hints=data.show_hints,
                                  translation_direction=data.translation_direction,
                                  total_words=len(words_data),
                                  user_id=user_id,
                                  assignment_id=assignment_id,
                                  queue_state="[]",
                                  subgroup_ids=_dump_ids_state(data.subgroup_ids),
                                  user_subgroup_ids=_dump_ids_state(data.user_subgroup_ids))
    quiz_session.pair_mode = data.pair_mode if data.quiz_type == "pair" else None
    quiz_session.writing_mode = data.writing_mode
    quiz_session.drawing_mode = data.drawing_mode
    session.add(quiz_session)
    session.flush()

    session_words: list[QuizletSessionWord] = []
    for source_type, source_word_id, char_jp, word_jp, ru, img in words_data:
        session_word = QuizletSessionWord(source_type=source_type,
                                          source_word_id=source_word_id,
                                          char_jp=char_jp,
                                          word_jp=word_jp,
                                          ru=ru,
                                          img=img,
                                          session_id=quiz_session.id)
        session.add(session_word)
        session_words.append(session_word)

    session.flush()

    queue = [word.id for word in session_words]
    random.shuffle(queue)
    quiz_session.queue_state = _dump_queue(queue)

    return quiz_session


def start_quizlet_session(user_id: int, data: QuizletStartSessionReq) -> QuizletSession:
    with DBsession.begin() as session:
        words_data = _collect_words_for_session(session, user_id, data)
        return _create_quizlet_session(session, user_id, words_data, data)


def _collect_teacher_words_for_assignment(
        session, subgroup_ids: list[int]) -> list[tuple[str, int, str | None, str, str, str | None]]:
    teacher_words = session.execute(
        select(QuizletSubgroupWord, QuizletDictionary).join(QuizletSubgroupWord.word).where(
            QuizletSubgroupWord.subgroup_id.in_(subgroup_ids))).all()

    result: list[tuple[str, int, str | None, str, str, str | None]] = []
    unique_result: list[tuple[str, int, str | None, str, str, str | None]] = []
    seen: set[tuple[str, str, str]] = set()

    for _, word in teacher_words:
        result.append(("teacher", word.id, word.char_jp, word.word_jp, word.ru, word.img))

    for _, source_word_id, char_jp, word_jp, ru, img in result:
        dedupe_key = (_ensure_char(char_jp, word_jp), word_jp, ru)
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)
        unique_result.append(("combined", source_word_id, _ensure_char(char_jp, word_jp), word_jp, ru, img))

    return unique_result


def get_quizlet_assignments_for_student(user_id: int) -> list[dict]:
    with DBsession.begin() as session:
        targets = session.scalars(
            select(QuizletAssignmentTarget).where(QuizletAssignmentTarget.student_id == user_id).where(
                QuizletAssignmentTarget.status != QuizletAssignmentTarget.Status.CANCELLED).order_by(
                    QuizletAssignmentTarget.assigned_at.desc())).all()

        result: list[dict] = []
        for target in targets:
            assignment = session.scalars(
                select(QuizletAssignment).where(QuizletAssignment.id == target.assignment_id)).one_or_none()
            if assignment is None:
                continue

            subgroup_ids = session.scalars(
                select(QuizletAssignmentSubgroup.subgroup_id).where(
                    QuizletAssignmentSubgroup.assignment_id == assignment.id)).all()
            subgroups = session.scalars(select(QuizletSubgroup).where(QuizletSubgroup.id.in_(subgroup_ids))).all()
            personal_subgroup_ids = session.scalars(
                select(QuizletAssignmentTargetSubgroup.subgroup_id).where(
                    QuizletAssignmentTargetSubgroup.target_id == target.id)).all()
            personal_subgroups = session.scalars(
                select(UserQuizletSubgroup).where(UserQuizletSubgroup.id.in_(personal_subgroup_ids))).all()
            result_row = session.scalars(
                select(QuizletAssignmentResult).where(QuizletAssignmentResult.assignment_id == assignment.id).where(
                    QuizletAssignmentResult.student_id == user_id)).one_or_none()

            active_session = session.scalars(
                select(QuizletSession).where(QuizletSession.assignment_id == assignment.id).where(
                    QuizletSession.user_id == user_id).where(QuizletSession.is_finished == False).order_by(
                        QuizletSession.id.desc())).first()

            result.append({
                "assignment":
                assignment.__json__(),
                "target": {
                    "id": target.id,
                    "status": target.status,
                    "assigned_at": target.assigned_at,
                    "completed_at": target.completed_at,
                },
                "subgroups": [subgroup.__json__()
                              for subgroup in subgroups] + [subgroup.__json__() for subgroup in personal_subgroups],
                "result":
                None if result_row is None else result_row.__json__(),
                "active_session_id":
                None if active_session is None else active_session.id,
            })

        return result


def get_quizlet_assignment_by_id_for_student(assignment_id: int, user_id: int) -> QuizletAssignment | None:
    with DBsession.begin() as session:
        return session.scalars(
            select(QuizletAssignment).where(QuizletAssignment.id == assignment_id).join(
                QuizletAssignmentTarget, QuizletAssignmentTarget.assignment_id == QuizletAssignment.id).where(
                    QuizletAssignmentTarget.student_id == user_id).where(
                        QuizletAssignmentTarget.status != QuizletAssignmentTarget.Status.CANCELLED)).one_or_none()


def get_task_bank_items_for_student(task_bank_item_ids: list[int]) -> list[TaskBankItem]:
    if len(task_bank_item_ids) == 0:
        return []

    with DBsession.begin() as session:
        return session.scalars(select(TaskBankItem).where(TaskBankItem.id.in_(task_bank_item_ids))).all()


def get_homework_assignments_for_student(user_id: int) -> list[dict]:
    with DBsession.begin() as session:
        targets = session.scalars(
            select(HomeworkAssignmentTarget).where(HomeworkAssignmentTarget.student_id == user_id).where(
                HomeworkAssignmentTarget.status != HomeworkAssignmentTarget.Status.CANCELLED).order_by(
                    HomeworkAssignmentTarget.assigned_at.desc()).order_by(HomeworkAssignmentTarget.id.desc())).all()

        result: list[dict] = []
        for target in targets:
            assignment = session.scalars(
                select(HomeworkAssignment).where(HomeworkAssignment.id == target.assignment_id)).one_or_none()
            if assignment is None:
                continue

            assignment_tasks = session.scalars(
                select(HomeworkAssignmentTask).where(HomeworkAssignmentTask.assignment_id == assignment.id).order_by(
                    HomeworkAssignmentTask.sort).order_by(HomeworkAssignmentTask.id)).all()
            homework_tries = session.scalars(
                select(HomeworkTry).where(HomeworkTry.target_id == target.id).order_by(HomeworkTry.id.desc())).all()
            homework_try = homework_tries[0] if homework_tries else None

            result.append({
                "assignment":
                assignment.__json__(),
                "target": {
                    "id": target.id,
                    "status": target.status,
                    "assigned_at": target.assigned_at,
                    "completed_at": target.completed_at,
                },
                "tasks": [task.__json__() for task in assignment_tasks],
                "tries": [attempt.__json__() for attempt in homework_tries],
                "try":
                None if homework_try is None else homework_try.__json__(),
                "active_try_id":
                None if homework_try is None or homework_try.end_datetime is not None else homework_try.id,
            })

        return result


def get_homework_assignment_by_id_for_student(assignment_id: int, user_id: int) -> HomeworkAssignment | None:
    with DBsession.begin() as session:
        return session.scalars(
            select(HomeworkAssignment).where(HomeworkAssignment.id == assignment_id).join(
                HomeworkAssignmentTarget, HomeworkAssignmentTarget.assignment_id == HomeworkAssignment.id).where(
                    HomeworkAssignmentTarget.student_id == user_id).where(
                        HomeworkAssignmentTarget.status != HomeworkAssignmentTarget.Status.CANCELLED)).one_or_none()


def start_homework_assignment(user_id: int, assignment_id: int) -> HomeworkTry:
    def get_existing_try(session, target_id: int) -> HomeworkTry | None:
        return session.scalars(
            select(HomeworkTry).where(HomeworkTry.target_id == target_id).order_by(HomeworkTry.id.desc())).first()

    with DBsession.begin() as session:
        assignment = session.scalars(
            select(HomeworkAssignment).where(HomeworkAssignment.id == assignment_id)).one_or_none()
        if assignment is None:
            raise InvalidAPIUsage("Homework assignment not found", 404)

        target = session.scalars(
            select(HomeworkAssignmentTarget).where(HomeworkAssignmentTarget.assignment_id == assignment_id).where(
                HomeworkAssignmentTarget.student_id == user_id)).one_or_none()
        if target is None:
            raise InvalidAPIUsage("You do not have access to this homework assignment", 403)
        if target.status == HomeworkAssignmentTarget.Status.CANCELLED:
            raise InvalidAPIUsage("Assignment was cancelled", 403)

        existing_try = get_existing_try(session, target.id)
        if existing_try is not None:
            return existing_try

        assignment_tasks = session.scalars(
            select(HomeworkAssignmentTask).where(HomeworkAssignmentTask.assignment_id == assignment_id).order_by(
                HomeworkAssignmentTask.sort).order_by(HomeworkAssignmentTask.id)).all()
        if len(assignment_tasks) == 0:
            raise InvalidAPIUsage("Assignment has no tasks", 400)

        teacher_tasks = [json.loads(task.task_json) for task in assignment_tasks]
        new_tasks = parse_new_tasks(json.dumps(teacher_tasks, ensure_ascii=False))
        checked_tasks = check_task_req(new_tasks)

        homework_try = HomeworkTry(assignment_id=assignment_id,
                                   target_id=target.id,
                                   student_id=user_id,
                                   start_datetime=datetime.now(),
                                   done_tasks=json.dumps(new_tasks, ensure_ascii=False),
                                   checked_tasks=json.dumps(checked_tasks, ensure_ascii=False))
        session.add(homework_try)
        try:
            session.flush()
        except IntegrityError:
            session.rollback()

            with DBsession.begin() as retry_session:
                existing_try = get_existing_try(retry_session, target.id)
                if existing_try is not None:
                    return existing_try

            raise

        return homework_try


def get_homework_try(homework_try_id: int, user_id: int) -> HomeworkTry:
    with DBsession.begin() as session:
        homework_try = session.scalars(
            select(HomeworkTry).where(HomeworkTry.id == homework_try_id).where(
                HomeworkTry.student_id == user_id)).one_or_none()
        if homework_try is None:
            raise InvalidAPIUsage("Homework try not found", 404)
        return homework_try


def _save_homework_try_state(session, user_id: int, assignment_id: int, done_tasks_json: list[dict]) -> HomeworkTry:
    target = session.scalars(
        select(HomeworkAssignmentTarget).where(HomeworkAssignmentTarget.assignment_id == assignment_id).where(
            HomeworkAssignmentTarget.student_id == user_id)).one_or_none()
    if target is None:
        raise InvalidAPIUsage("Homework assignment target not found", 404)
    if target.status == HomeworkAssignmentTarget.Status.CANCELLED:
        raise InvalidAPIUsage("Assignment was cancelled", 403)

    homework_try = session.scalars(
        select(HomeworkTry).where(HomeworkTry.target_id == target.id).order_by(HomeworkTry.id.desc()).with_for_update()).first()
    if homework_try is None:
        raise InvalidAPIUsage("Homework try not found", 404)
    if homework_try.end_datetime is not None:
        return homework_try

    db_done_tasks = json.loads(homework_try.done_tasks)
    done_tasks_list = parse_student_req(done_tasks_json, db_done_tasks)
    checked_tasks_list = check_task_req(done_tasks_list)
    homework_try.done_tasks = json.dumps(done_tasks_list, ensure_ascii=False)
    homework_try.checked_tasks = json.dumps(checked_tasks_list, ensure_ascii=False)
    return homework_try


def save_homework_assignment_progress(user_id: int, assignment_id: int, done_tasks_json: list[dict]) -> HomeworkTry:
    with DBsession.begin() as session:
        return _save_homework_try_state(session, user_id, assignment_id, done_tasks_json)


def end_homework_assignment(user_id: int, assignment_id: int, done_tasks_json: list[dict]) -> HomeworkTry:
    with DBsession.begin() as session:
        homework_try = _save_homework_try_state(session, user_id, assignment_id, done_tasks_json)
        if homework_try.end_datetime is None:
            homework_try.end_datetime = datetime.now()
            homework_try.elapsed_seconds = elapsed_seconds(
                homework_try, homework_try.start_datetime, homework_try.end_datetime, TEST_IDLE_SECONDS)

            target = session.scalars(
                select(HomeworkAssignmentTarget).where(
                    HomeworkAssignmentTarget.id == homework_try.target_id)).one_or_none()
            if target is not None:
                target.status = HomeworkAssignmentTarget.Status.COMPLETED
                target.completed_at = homework_try.end_datetime

            session.add(NotificationStudentToTeacher(homework_try_id=homework_try.id, viewed=False))

        return homework_try


def start_quizlet_assignment_session(user_id: int, assignment_id: int) -> QuizletSession:
    with DBsession.begin() as session:
        assignment = session.scalars(
            select(QuizletAssignment).where(QuizletAssignment.id == assignment_id)).one_or_none()
        if assignment is None:
            raise InvalidAPIUsage("Assignment not found", 404)

        target = session.scalars(
            select(QuizletAssignmentTarget).where(QuizletAssignmentTarget.assignment_id == assignment_id).where(
                QuizletAssignmentTarget.student_id == user_id)).one_or_none()
        if target is None:
            raise InvalidAPIUsage("You do not have access to this assignment", 403)
        if target.status == QuizletAssignmentTarget.Status.CANCELLED:
            raise InvalidAPIUsage("Assignment was cancelled", 403)

        active_session = session.scalars(
            select(QuizletSession).where(QuizletSession.assignment_id == assignment_id).where(
                QuizletSession.user_id == user_id).where(QuizletSession.is_finished == False).order_by(
                    QuizletSession.id.desc())).first()
        if active_session is not None:
            return active_session

        existing_result = session.scalars(
            select(QuizletAssignmentResult).where(QuizletAssignmentResult.assignment_id == assignment_id).where(
                QuizletAssignmentResult.student_id == user_id)).one_or_none()
        if existing_result is not None:
            done_session = session.scalars(
                select(QuizletSession).where(QuizletSession.id == existing_result.session_id).where(
                    QuizletSession.user_id == user_id)).one_or_none()
            if done_session is None:
                raise InvalidAPIUsage("Assignment completed session not found", 404)
            return done_session

        subgroup_ids = session.scalars(
            select(QuizletAssignmentSubgroup.subgroup_id).where(
                QuizletAssignmentSubgroup.assignment_id == assignment_id)).all()
        personal_subgroup_ids = session.scalars(
            select(QuizletAssignmentTargetSubgroup.subgroup_id).where(
                QuizletAssignmentTargetSubgroup.target_id == target.id)).all()
        if len(subgroup_ids) == 0 and len(personal_subgroup_ids) == 0:
            raise InvalidAPIUsage("Assignment has no dictionaries", 400)

        start_data = QuizletStartSessionReq(quiz_type=assignment.quiz_type,
                                            writing_mode=assignment.writing_mode,
                                            drawing_mode=assignment.drawing_mode,
                                            pair_mode=assignment.pair_mode,
                                            instruction=assignment.instruction,
                                            subgroup_ids=subgroup_ids,
                                            user_subgroup_ids=personal_subgroup_ids,
                                            show_hints=assignment.show_hints,
                                            translation_direction=assignment.translation_direction)
        words_data = _collect_words_for_session(session, user_id, start_data)

        return _create_quizlet_session(session,
                                       user_id,
                                       words_data,
                                       start_data,
                                       assignment_id=assignment_id,
                                       enforce_limit=False)


def get_quizlet_session(session_id: int, user_id: int | None) -> QuizletSession:
    with DBsession.begin() as session:
        query = select(QuizletSession).where(QuizletSession.id == session_id)
        if user_id is not None:
            query = query.where(QuizletSession.user_id == user_id)
        result = session.scalars(query).one_or_none()
        if result is None:
            raise InvalidAPIUsage("Quizlet session not found", 404)
        return result


def get_active_quizlet_session(user_id: int) -> QuizletSession | None:
    with DBsession.begin() as session:
        return session.scalars(
            select(QuizletSession).where(QuizletSession.user_id == user_id).where(
                QuizletSession.is_finished == False).order_by(QuizletSession.updated_at.desc()).order_by(
                    QuizletSession.id.desc())).first()


def get_quizlet_session_mistakes(session_id: int, user_id: int | None) -> list[dict]:
    """Teachers may inspect any finished session; students only their own."""
    with DBsession.begin() as session:
        query = select(QuizletSession).where(QuizletSession.id == session_id)
        if user_id is not None:
            query = query.where(QuizletSession.user_id == user_id)
        quiz_session = session.scalars(query).one_or_none()
        if quiz_session is None:
            raise InvalidAPIUsage("Quizlet session not found", 404)
        if not quiz_session.is_finished:
            raise InvalidAPIUsage("Quizlet session is not finished", 400)

        # The existing unique index starts with session_id, so this reads only this session's mistakes.
        words = session.scalars(select(QuizletSessionWord).join(
            QuizletSessionIncorrectWord,
            QuizletSessionIncorrectWord.session_word_id == QuizletSessionWord.id).where(
                QuizletSessionIncorrectWord.session_id == session_id,
                QuizletSessionWord.session_id == session_id,
                QuizletSessionWord.incorrect_attempts > 0).order_by(QuizletSessionWord.id)).all()
        return [{"id": word.id, "char_jp": word.char_jp, "word_jp": word.word_jp, "ru": word.ru}
                for word in words]


def get_quizlet_session_words(session_id: int) -> list[QuizletSessionWord]:
    with DBsession.begin() as session:
        return session.scalars(select(QuizletSessionWord).where(QuizletSessionWord.session_id == session_id)).all()


def _mark_incorrect_word(session, session_id: int, session_word_id: int):
    exists = session.scalars(
        select(QuizletSessionIncorrectWord).where(QuizletSessionIncorrectWord.session_id == session_id).where(
            QuizletSessionIncorrectWord.session_word_id == session_word_id)).one_or_none()
    if exists is None:
        session.add(QuizletSessionIncorrectWord(session_id=session_id, session_word_id=session_word_id))


def _insert_word_later_in_queue(queue: list[int], word_id: int):
    """
    Insert word back into the queue at a random position.
    - Minimum distance of 4 cards ahead (if possible)
    - If queue has < 4 cards, append at end
    """
    if len(queue) == 0:
        queue.append(word_id)
        return

    # If queue has fewer than 4 cards, just append at the end
    if len(queue) < 4:
        queue.append(word_id)
        return

    # Insert at a random position starting at index 4
    min_insert_pos = 4
    max_insert_pos = len(queue)
    insert_pos = random.randint(min_insert_pos, max_insert_pos)
    queue.insert(insert_pos, word_id)


def mark_quizlet_pair_attempt(user_id: int, session_id: int, left_word_id: int, right_word_id: int) -> bool:
    with DBsession.begin() as session:
        quiz_session = session.scalars(
            select(QuizletSession).where(QuizletSession.id == session_id).where(
                QuizletSession.user_id == user_id)).one_or_none()
        if quiz_session is None:
            raise InvalidAPIUsage("Quizlet session not found", 404)

        left_word = session.scalars(
            select(QuizletSessionWord).where(QuizletSessionWord.id == left_word_id).where(
                QuizletSessionWord.session_id == session_id)).one_or_none()
        right_word = session.scalars(
            select(QuizletSessionWord).where(QuizletSessionWord.id == right_word_id).where(
                QuizletSessionWord.session_id == session_id)).one_or_none()

        if left_word is None or right_word is None:
            raise InvalidAPIUsage("Session word not found", 404)

        is_correct = left_word.id == right_word.id
        queue = _load_queue(quiz_session.queue_state)

        if is_correct:
            left_word.correct_attempts = left_word.correct_attempts + 1
            if not left_word.is_correct:
                left_word.is_correct = True
                quiz_session.correct_answers = quiz_session.correct_answers + 1
            queue = [item for item in queue if item != left_word.id]
        else:
            left_word.incorrect_attempts = left_word.incorrect_attempts + 1
            quiz_session.incorrect_answers = quiz_session.incorrect_answers + 1
            _mark_incorrect_word(session, session_id, left_word.id)

        quiz_session.queue_state = _dump_queue(queue)
        quiz_session.updated_at = datetime.now()

        return is_correct


def _get_quizlet_session_with_word(session, user_id: int, session_id: int,
                                   session_word_id: int) -> tuple[QuizletSession, QuizletSessionWord]:
    quiz_session = session.scalars(
        select(QuizletSession).where(QuizletSession.id == session_id).where(
            QuizletSession.user_id == user_id)).one_or_none()
    if quiz_session is None:
        raise InvalidAPIUsage("Quizlet session not found", 404)

    word = session.scalars(
        select(QuizletSessionWord).where(QuizletSessionWord.id == session_word_id).where(
            QuizletSessionWord.session_id == session_id)).one_or_none()
    if word is None:
        raise InvalidAPIUsage("Session word not found", 404)

    return quiz_session, word


def _apply_quizlet_card_answer(session, quiz_session: QuizletSession, word: QuizletSessionWord, is_correct: bool):
    """Ответ на карточку (флешкарточки, «Вспомни и напечатай»): слово уходит из очереди, ошибочное возвращается позже."""
    queue = _load_queue(quiz_session.queue_state)
    queue = [item for item in queue if item != word.id]

    if is_correct:
        word.correct_attempts = word.correct_attempts + 1
        if not word.is_correct:
            word.is_correct = True
            quiz_session.correct_answers = quiz_session.correct_answers + 1
    else:
        word.incorrect_attempts = word.incorrect_attempts + 1
        quiz_session.incorrect_answers = quiz_session.incorrect_answers + 1
        _mark_incorrect_word(session, quiz_session.id, word.id)
        # Only requeue if there are other words in the queue
        # (if queue is empty, it's the last word and will be counted as error)
        if queue:
            _insert_word_later_in_queue(queue, word.id)

    quiz_session.queue_state = _dump_queue(queue)
    quiz_session.updated_at = datetime.now()


def mark_quizlet_flashcard_answer(user_id: int, session_id: int, data: QuizletFlashcardAnswerReq):
    with DBsession.begin() as session:
        quiz_session, word = _get_quizlet_session_with_word(session, user_id, session_id, data.session_word_id)
        _apply_quizlet_card_answer(session, quiz_session, word, data.recognized)


def mark_quizlet_writing_answer(user_id: int, session_id: int, data: QuizletWritingAnswerReq) -> dict:
    with DBsession.begin() as session:
        quiz_session, word = _get_quizlet_session_with_word(session, user_id, session_id, data.session_word_id)
        if quiz_session.quiz_type not in (QuizletSession.Type.WRITING, QuizletSession.Type.DRAWING):
            raise InvalidAPIUsage("Сессия не в режиме «Вспомни и напечатай»", 400)
        if quiz_session.is_finished:
            raise InvalidAPIUsage("Тренировка уже завершена", 400)

        target, alternative = word.word_jp, word.char_jp
        if quiz_session.quiz_type == QuizletSession.Type.DRAWING:
            target, _ = drawing_fields(quiz_session.drawing_mode, word.char_jp, word.word_jp, word.ru)
            alternative = None
        is_correct = is_writing_answer_correct(data.answer, target, alternative)
        # Keep the first answer: results report words answered correctly on the first attempt.
        if word.correct_attempts + word.incorrect_attempts == 0:
            word.writing_answer = data.answer
        _apply_quizlet_card_answer(session, quiz_session, word, is_correct)

        return {"is_correct": is_correct, "word_jp": target, "char_jp": alternative}


def mark_quizlet_flashcard_viewed(user_id: int, session_id: int, session_word_id: int):
    with DBsession.begin() as session:
        quiz_session = session.scalars(
            select(QuizletSession).where(QuizletSession.id == session_id).where(
                QuizletSession.user_id == user_id)).one_or_none()
        if quiz_session is None:
            raise InvalidAPIUsage("Quizlet session not found", 404)

        word = session.scalars(
            select(QuizletSessionWord).where(QuizletSessionWord.id == session_word_id).where(
                QuizletSessionWord.session_id == session_id)).one_or_none()
        if word is None:
            raise InvalidAPIUsage("Session word not found", 404)

        word.is_skipped = True
        quiz_session.updated_at = datetime.now()


def save_quizlet_progress(user_id: int, session_id: int, data: QuizletSaveProgressReq):
    with DBsession.begin() as session:
        quiz_session = session.scalars(
            select(QuizletSession).where(QuizletSession.id == session_id).where(
                QuizletSession.user_id == user_id)).one_or_none()
        if quiz_session is None:
            raise InvalidAPIUsage("Quizlet session not found", 404)

        valid_word_ids = set(
            session.scalars(select(QuizletSessionWord.id).where(QuizletSessionWord.session_id == session_id)).all())
        queue = [word_id for word_id in data.queue if word_id in valid_word_ids]

        quiz_session.queue_state = _dump_queue(queue)
        quiz_session.updated_at = datetime.now()


def end_quizlet_session(user_id: int, session_id: int, _data: QuizletEndSessionReq) -> QuizletSession:
    with DBsession.begin() as session:
        quiz_session = session.scalars(
            select(QuizletSession).where(QuizletSession.id == session_id).where(
                QuizletSession.user_id == user_id).with_for_update()).one_or_none()
        if quiz_session is None:
            raise InvalidAPIUsage("Quizlet session not found", 404)

        if not quiz_session.is_finished:
            words = session.scalars(select(QuizletSessionWord).where(QuizletSessionWord.session_id == session_id)).all()
            quiz_session.skipped_words = len([
                word for word in words if (word.correct_attempts + word.incorrect_attempts) == 0 and not word.is_skipped
            ])

            quiz_session.is_finished = True
            quiz_session.ended_at = datetime.now()
            quiz_session.updated_at = datetime.now()
            quiz_session.elapsed_seconds = elapsed_seconds(
                quiz_session, quiz_session.started_at, quiz_session.ended_at, QUIZLET_IDLE_SECONDS)

            viewed_cards_count = quiz_session.correct_answers + quiz_session.incorrect_answers
            is_assignment_first_result = False

            if quiz_session.assignment_id is not None and viewed_cards_count > 0:
                assignment_id = quiz_session.assignment_id
                existing_result = session.scalars(
                    select(QuizletAssignmentResult).where(QuizletAssignmentResult.assignment_id == assignment_id).where(
                        QuizletAssignmentResult.student_id == user_id)).one_or_none()

                if existing_result is None:
                    assignment_result = QuizletAssignmentResult(assignment_id=assignment_id,
                                                                student_id=user_id,
                                                                session_id=quiz_session.id,
                                                                total_words=quiz_session.total_words,
                                                                correct_answers=quiz_session.correct_answers,
                                                                incorrect_answers=quiz_session.incorrect_answers,
                                                                skipped_words=quiz_session.skipped_words,
                                                                elapsed_seconds=quiz_session.elapsed_seconds)
                    session.add(assignment_result)
                    session.flush()

                    target = session.scalars(
                        select(QuizletAssignmentTarget).where(
                            QuizletAssignmentTarget.assignment_id == assignment_id).where(
                                QuizletAssignmentTarget.student_id == user_id)).one_or_none()
                    if target is not None:
                        target.status = QuizletAssignmentTarget.Status.COMPLETED
                        target.completed_at = assignment_result.completed_at

                    session.add(
                        NotificationStudentToTeacher(quizlet_assignment_result_id=assignment_result.id, viewed=False))
                    is_assignment_first_result = True

            # Самостоятельная тренировка или повтор задания (первый результат задания уже уведомил учителя выше).
            if viewed_cards_count > 0 and not is_assignment_first_result:
                session.add(NotificationStudentToTeacher(quizlet_session_id=quiz_session.id, viewed=False))

        return quiz_session


def retry_quizlet_incorrect_words(user_id: int, data: QuizletRetryIncorrectReq) -> QuizletSession:
    with DBsession.begin() as session:
        source_session = session.scalars(
            select(QuizletSession).where(QuizletSession.id == data.source_session_id).where(
                QuizletSession.user_id == user_id)).one_or_none()
        if source_session is None:
            raise InvalidAPIUsage("Source session not found", 404)

        retry_words = session.scalars(
            select(QuizletSessionWord).where(QuizletSessionWord.session_id == source_session.id)).all()
        retry_words = [
            word for word in retry_words
            if (word.correct_attempts + word.incorrect_attempts) == 0
            or (not data.only_unanswered and word.incorrect_attempts > 0)
        ]

        if len(retry_words) == 0:
            raise InvalidAPIUsage("No incorrect or unviewed words to retry", 400)

        retry_session = QuizletSession(quiz_type=source_session.quiz_type,
                                       instruction=(source_session.assignment.instruction if source_session.assignment
                                                    else source_session.instruction),
                                       show_hints=source_session.show_hints,
                                       translation_direction=source_session.translation_direction,
                                       total_words=len(retry_words),
                                       user_id=user_id,
                                       assignment_id=source_session.assignment_id,
                                       queue_state="[]",
                                       subgroup_ids=source_session.subgroup_ids,
                                       user_subgroup_ids=source_session.user_subgroup_ids)
        retry_session.pair_mode = source_session.pair_mode
        retry_session.writing_mode = source_session.writing_mode
        retry_session.drawing_mode = source_session.drawing_mode
        session.add(retry_session)
        session.flush()

        created_words: list[QuizletSessionWord] = []
        for retry_word in retry_words:
            session_word = QuizletSessionWord(source_type=retry_word.source_type,
                                              source_word_id=retry_word.source_word_id,
                                              char_jp=retry_word.char_jp,
                                              word_jp=retry_word.word_jp,
                                              ru=retry_word.ru,
                                              img=retry_word.img,
                                              session_id=retry_session.id)
            session.add(session_word)
            created_words.append(session_word)

        session.flush()
        queue = [word.id for word in created_words]
        random.shuffle(queue)
        retry_session.queue_state = _dump_queue(queue)

        return retry_session


def retry_quizlet_all_words(user_id: int, data: QuizletRetryIncorrectReq) -> QuizletSession:
    with DBsession.begin() as session:
        source_session = session.scalars(
            select(QuizletSession).where(QuizletSession.id == data.source_session_id).where(
                QuizletSession.user_id == user_id)).one_or_none()
        if source_session is None:
            raise InvalidAPIUsage("Source session not found", 404)

        if source_session.assignment_id is not None:
            assignment = session.scalars(
                select(QuizletAssignment).where(QuizletAssignment.id == source_session.assignment_id)).one_or_none()
            if assignment is None:
                raise InvalidAPIUsage("Assignment not found", 404)

            subgroup_ids = session.scalars(
                select(QuizletAssignmentSubgroup.subgroup_id).where(
                    QuizletAssignmentSubgroup.assignment_id == assignment.id)).all()
            target = session.scalars(
                select(QuizletAssignmentTarget).where(QuizletAssignmentTarget.assignment_id == assignment.id).where(
                    QuizletAssignmentTarget.student_id == user_id)).one_or_none()
            if target is None:
                raise InvalidAPIUsage("You do not have access to this assignment", 403)

            personal_subgroup_ids = session.scalars(
                select(QuizletAssignmentTargetSubgroup.subgroup_id).where(
                    QuizletAssignmentTargetSubgroup.target_id == target.id)).all()
            if len(subgroup_ids) == 0 and len(personal_subgroup_ids) == 0:
                raise InvalidAPIUsage("Assignment has no dictionaries", 400)

            start_data = QuizletStartSessionReq(quiz_type=assignment.quiz_type,
                                                writing_mode=assignment.writing_mode,
                                                drawing_mode=assignment.drawing_mode,
                                                pair_mode=assignment.pair_mode,
                                                instruction=assignment.instruction,
                                                subgroup_ids=subgroup_ids,
                                                user_subgroup_ids=personal_subgroup_ids,
                                                show_hints=assignment.show_hints,
                                                translation_direction=assignment.translation_direction)
            words_data = _collect_words_for_session(session, user_id, start_data)

            return _create_quizlet_session(session,
                                           user_id,
                                           words_data,
                                           start_data,
                                           assignment_id=assignment.id,
                                           enforce_limit=False)

        retry_words = session.scalars(
            select(QuizletSessionWord).where(QuizletSessionWord.session_id == source_session.id)).all()

        if len(retry_words) == 0:
            raise InvalidAPIUsage("No words to retry", 400)

        retry_session = QuizletSession(quiz_type=source_session.quiz_type,
                                       instruction=source_session.instruction,
                                       show_hints=source_session.show_hints,
                                       translation_direction=source_session.translation_direction,
                                       total_words=len(retry_words),
                                       user_id=user_id,
                                       queue_state="[]",
                                       subgroup_ids=source_session.subgroup_ids,
                                       user_subgroup_ids=source_session.user_subgroup_ids)
        retry_session.pair_mode = source_session.pair_mode
        retry_session.writing_mode = source_session.writing_mode
        retry_session.drawing_mode = source_session.drawing_mode
        session.add(retry_session)
        session.flush()

        created_words: list[QuizletSessionWord] = []
        for retry_word in retry_words:
            session_word = QuizletSessionWord(source_type=retry_word.source_type,
                                              source_word_id=retry_word.source_word_id,
                                              char_jp=retry_word.char_jp,
                                              word_jp=retry_word.word_jp,
                                              ru=retry_word.ru,
                                              img=retry_word.img,
                                              session_id=retry_session.id)
            session.add(session_word)
            created_words.append(session_word)

        session.flush()
        queue = [word.id for word in created_words]
        random.shuffle(queue)
        retry_session.queue_state = _dump_queue(queue)

        return retry_session


def get_quizlet_sessions_stats(user_id: int) -> list[QuizletSession]:
    with DBsession.begin() as session:
        return session.scalars(
            select(QuizletSession).where(QuizletSession.user_id == user_id).where(
                QuizletSession.is_finished == True).where((QuizletSession.correct_answers > 0)
                                                          | (QuizletSession.incorrect_answers > 0)).order_by(
                                                              QuizletSession.id.desc())).all()


#########################################################################################################################
################ Notifications ##########################################################################################
#########################################################################################################################


def add_final_boss_notification(final_boss_try_id: int):
    with DBsession.begin() as session:
        session.add(NotificationStudentToTeacher(final_boss_try_id=final_boss_try_id))


def add_assessment_notification(assessment_try_id: int):
    with DBsession.begin() as session:
        session.add(NotificationStudentToTeacher(assessment_try_id=assessment_try_id))


def add_drilling_notification(drilling_try_id: int):
    with DBsession.begin() as session:
        session.add(NotificationStudentToTeacher(drilling_try_id=drilling_try_id))


def add_hieroglyph_notification(hieroglyph_try_id: int):
    with DBsession.begin() as session:
        session.add(NotificationStudentToTeacher(hieroglyph_try_id=hieroglyph_try_id))


def mark_notifications_as_read(notification_ids: list[int]):
    with DBsession.begin() as session:
        # TODO: add check for user_id
        session.execute(                                                                                                #
            update(NotificationTeacherToStudent)                                                                        #
            .where(NotificationTeacherToStudent.id.in_(notification_ids))                                               #
            .values(viewed=True)                                                                                        #
        )
