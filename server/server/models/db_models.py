import datetime
import json
from typing import Any, Optional, Type, TypeVar, Union

from sqlalchemy import (Boolean, Column, Date, DateTime, Float, ForeignKey, Integer, String, Table, Text, Time, text,
                        UniqueConstraint, create_engine)
from sqlalchemy.engine import URL
from sqlalchemy.ext.declarative import declarative_base, declared_attr
from sqlalchemy.orm import Mapped, mapped_column, relationship, sessionmaker
from sqlalchemy.sql import func

from server.load_config import load_config
from server.models.dictionary import DictionaryItemDict
from server.study_time import QUIZLET_IDLE_SECONDS, elapsed_seconds

Base: Type = declarative_base()

USERS_ID = "users.id"
COURSES_ID = "courses.id"
LESSONS_ID = "lessons.id"

a_users_courses = Table("users_courses", Base.metadata, Column("id", Integer, primary_key=True),
                        Column("user_id", Integer, ForeignKey(USERS_ID), nullable=False),
                        Column("course_id", Integer, ForeignKey(COURSES_ID), nullable=False),
                        UniqueConstraint('user_id', 'course_id', name='idx_user_course'))

a_users_lessons = Table("users_lessons", Base.metadata, Column("id", Integer, primary_key=True),
                        Column("user_id", Integer, ForeignKey(USERS_ID), nullable=False),
                        Column("lesson_id", Integer, ForeignKey(LESSONS_ID), nullable=False),
                        UniqueConstraint('user_id', 'lesson_id', name='idx_user_lesson'))


#########################################################################################################################
################ User ###################################################################################################
#########################################################################################################################
class User(Base):
    class Level:
        STUDENT = 0
        TEACHER = 1

    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    name: Mapped[str] = mapped_column(String(128), nullable=False)
    nickname: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    password: Mapped[str] = mapped_column(String(512), nullable=False)
    birthday: Mapped[datetime.date] = mapped_column(Date, nullable=False)
    theme: Mapped[Optional[str]] = mapped_column(String(128))
    level: Mapped[int] = mapped_column(Integer, nullable=False)
    avatar: Mapped[Optional[str]] = mapped_column(String(1024))
    form: Mapped[Optional[str]] = mapped_column(Text)

    registration_date: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)   # pylint: disable=not-callable

    courses: Mapped[list["Course"]] = relationship("Course", secondary=a_users_courses, overlaps="courses,user")
    lessons: Mapped[list["Lesson"]] = relationship("Lesson", secondary=a_users_lessons, overlaps="lessons,user")

    users_dictionary: Mapped[list["UserDictionary"]] = relationship("UserDictionary", back_populates="user")
    quizlet_personal_lesson: Mapped[Optional["UserQuizletLesson"]] = relationship("UserQuizletLesson",
                                                                                  back_populates="user",
                                                                                  uselist=False)
    quizlet_sessions: Mapped[list["QuizletSession"]] = relationship("QuizletSession", back_populates="user")
    quizlet_assignments_created: Mapped[list["QuizletAssignment"]] = relationship("QuizletAssignment",
                                                                                  back_populates="created_by")
    quizlet_assignment_targets: Mapped[list["QuizletAssignmentTarget"]] = relationship("QuizletAssignmentTarget",
                                                                                       back_populates="student")
    quizlet_assignment_results: Mapped[list["QuizletAssignmentResult"]] = relationship("QuizletAssignmentResult",
                                                                                       back_populates="student")
    homework_assignments_created: Mapped[list["HomeworkAssignment"]] = relationship("HomeworkAssignment",
                                                                                    back_populates="created_by")
    homework_assignment_targets: Mapped[list["HomeworkAssignmentTarget"]] = relationship("HomeworkAssignmentTarget",
                                                                                         back_populates="student")
    homework_tries: Mapped[list["HomeworkTry"]] = relationship("HomeworkTry", back_populates="student")
    review_dictionaries: Mapped[list["ReviewDictionary"]] = relationship("ReviewDictionary", back_populates="owner")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "name": self.name,
            "nickname": self.nickname,
            "birthday": self.birthday,
            "theme": self.theme,
            "level": self.level,
            "avatar": self.avatar,
            "form": self.form,
        }

    def __repr__(self):
        return f"<User: (id={self.id}, nickname={self.nickname}, level={self.level})>"


#########################################################################################################################
################ Course #################################################################################################
#########################################################################################################################
class Course(Base):
    __tablename__ = "courses"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    name: Mapped[str] = mapped_column(String(128), nullable=False)
    difficulty: Mapped[str] = mapped_column(String(128), nullable=False)
    difficulty_color: Mapped[Optional[str]] = mapped_column(String(64))
    sort: Mapped[int] = mapped_column(Integer, default=500, nullable=False)
    description: Mapped[Optional[str]] = mapped_column(String(2048))
    img: Mapped[Optional[str]] = mapped_column(String(1024))

    creation_datetime: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)   # pylint: disable=not-callable

    users: Mapped[list["User"]] = relationship("User", secondary=a_users_courses, overlaps="courses,user")
    lessons: Mapped[list["Lesson"]] = relationship("Lesson", back_populates="course")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        data = {}
        for column in self.__table__.columns:
            data[column.name] = getattr(self, column.name)

        return data

    def __repr__(self):
        return f"<Course: (id={self.id}, name={self.name})>"


#########################################################################################################################
################ Lesson #################################################################################################
#########################################################################################################################
class Lesson(Base):
    __tablename__ = "lessons"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    name: Mapped[str] = mapped_column(String(128), nullable=False)
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    description: Mapped[Optional[str]] = mapped_column(String(2048))
    img: Mapped[Optional[str]] = mapped_column(String(1024))

    creation_datetime: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)   # pylint: disable=not-callable

    users: Mapped[list["User"]] = relationship("User", secondary=a_users_lessons, overlaps="lessons,user")

    course_id: Mapped[int] = mapped_column(Integer, ForeignKey(COURSES_ID), nullable=False)
    course: Mapped["Course"] = relationship("Course", back_populates="lessons", uselist=False)

    drilling: Mapped[Optional["Drilling"]] = relationship("Drilling", uselist=False)
    hieroglyph: Mapped[Optional["Hieroglyph"]] = relationship("Hieroglyph", uselist=False)

    assessment: Mapped[Optional["Assessment"]] = relationship("Assessment", uselist=False)
    final_boss: Mapped[Optional["FinalBoss"]] = relationship("FinalBoss", uselist=False)

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        data = {}
        for column in self.__table__.columns:
            data[column.name] = getattr(self, column.name)
        return data

    def __repr__(self):
        return f"<Lesson: (id={self.id}, name={self.name})>"


#########################################################################################################################
################ Dictionary #############################################################################################
#########################################################################################################################
class Dictionary(Base):
    __tablename__ = "dictionary"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    char_jp: Mapped[Optional[str]] = mapped_column(String(128))
    word_jp: Mapped[Optional[str]] = mapped_column(String(128))
    ru: Mapped[str] = mapped_column(String(128), nullable=False)
    img: Mapped[Optional[str]] = mapped_column(String(1024))

    users_dictionary: Mapped[list["UserDictionary"]] = relationship("UserDictionary", back_populates="dictionary")

    def __json__(self):
        data = {}
        for column in self.__table__.columns:
            data[column.name] = getattr(self, column.name)
        return data

    def __repr__(self):
        return f"<Dictionary: (id={self.id}, char_jp={self.char_jp}, word_jp={self.char_jp}, ru={self.ru})>"


class UserDictionary(Base):
    __tablename__ = "users_dictionary"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    img: Mapped[Optional[str]] = mapped_column(String(1024))
    association: Mapped[Optional[str]] = mapped_column(String(1024))

    user_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False)
    user: Mapped[list["User"]] = relationship("User", back_populates="users_dictionary")

    dictionary_id: Mapped[int] = mapped_column(Integer, ForeignKey("dictionary.id"), nullable=False)
    dictionary: Mapped[list["Dictionary"]] = relationship("Dictionary", back_populates="users_dictionary")

    __table_args__ = (UniqueConstraint('user_id', 'dictionary_id', name='idx_user_dictionary'), )

    def __json__(self):
        data = {}
        for column in self.__table__.columns:
            data[column.name] = getattr(self, column.name)
        return data


#########################################################################################################################
################ Activity ###############################################################################################
#########################################################################################################################
class AbstractActivity(Base):
    __abstract__ = True
    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    description: Mapped[Optional[str]] = mapped_column(String(2048))

    time_limit: Mapped[Optional[datetime.time]] = mapped_column(Time)

    @declared_attr
    @classmethod
    def lesson_id(cls) -> Mapped[int]:
        return mapped_column(Integer, ForeignKey(LESSONS_ID), nullable=False)

    # @NoSelf
    @declared_attr
    @classmethod
    def lesson(cls) -> Mapped["Lesson"]:
        return relationship("Lesson", overlaps="drilling,hieroglyph,assessment,final_boss")

    tries: list = []                                                                                                    # TODO : fix type
    now_try: Any | None = None                                                                                          # TODO : fix type

    def calc_deadline(self) -> datetime.datetime | None:
        if not self.time_limit:
            return None

        if self.now_try:
            return self.now_try.start_datetime + time_limit_to_timedelta(self.time_limit)
        if self.tries and not self.tries[-1].end_datetime:
            return self.tries[-1].start_datetime + time_limit_to_timedelta(self.time_limit)

        return None

    def __json__(self):
        data = {"tries": self.tries, "deadline": self.calc_deadline(), "try": self.now_try}
        for column in self.__table__.columns:
            data[column.name] = getattr(self, column.name)
        return data


class AbstractActivityTry(Base):
    __abstract__ = True

    def __init__(self, *args, **kwargs):                                                                                # pylint: disable=useless-parent-delegation
        super().__init__(*args, **kwargs)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    try_number: Mapped[int] = mapped_column(Integer, nullable=False)
    start_datetime: Mapped[datetime.datetime] = mapped_column(DateTime, nullable=False)
    end_datetime: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime)

    @declared_attr
    @classmethod
    def user_id(cls) -> Mapped[int]:
        return mapped_column(Integer, ForeignKey(USERS_ID), nullable=False)

    @declared_attr
    @classmethod
    def user(cls) -> Mapped[list["User"]]:
        return relationship("User")

    base_id: Mapped[int]
    base: Mapped[Union["Drilling", "Hieroglyph", "Assessment", "FinalBoss"]]

    def __json__(self):
        data = {}
        for column in self.__table__.columns:
            data[column.name] = getattr(self, column.name)
        return data


#########################################################################################################################
################ Lexis ##################################################################################################
#########################################################################################################################
class AbstractLexis(AbstractActivity):
    __abstract__ = True

    def __init__(self, *args, **kwargs):                                                                                # pylint: disable=useless-parent-delegation
        super().__init__(*args, **kwargs)

    tasks: Mapped[str] = mapped_column(String(2048), nullable=False)

    cards: Mapped[list["AbstractLexisCard"]]

    def get_tasks_names(self):
        return self.tasks.split(",")


class AbstractLexisCard(Base):
    __abstract__ = True

    def __init__(self, *args, **kwargs):                                                                                # pylint: disable=useless-parent-delegation
        super().__init__(*args, **kwargs)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    sentence: Mapped[str] = mapped_column(String(256), nullable=False)
    answer: Mapped[str] = mapped_column(String(256), nullable=False)

    @declared_attr
    @classmethod
    def dictionary_id(cls) -> Mapped[int]:
        return mapped_column(Integer, ForeignKey("dictionary.id"), nullable=False)

    @declared_attr
    @classmethod
    def dictionary(cls) -> Mapped["Dictionary"]:
        return relationship("Dictionary")

    base_id: Mapped[int]
    base: Mapped[Union["Drilling", "Hieroglyph", "Assessment", "FinalBoss"]]

    word: Optional[DictionaryItemDict] = None

    def __json__(self):
        data = {"word": self.word}
        for column in self.__table__.columns:
            data[column.name] = getattr(self, column.name)
        return data


class AbstractLexisTry(AbstractActivityTry):
    __abstract__ = True
    done_tasks: Mapped[str] = mapped_column(String(2048))

    def get_done_tasks_dict(self) -> dict:
        res = {}
        if self.done_tasks:
            for task in self.done_tasks.split(","):
                key, val = task.split(":")
                res[key] = val
        return res

    base: Mapped[Union["Drilling", "Hieroglyph"]]

    def __json__(self):
        data = super().__json__()
        data["done_tasks"] = self.get_done_tasks_dict()
        return data


#########################################################################################################################
################ Drilling ###############################################################################################
#########################################################################################################################
class Drilling(AbstractLexis):
    __tablename__ = "drillings"

    cards: Mapped[list["DrillingCard"]] = relationship("DrillingCard")


class DrillingTry(AbstractLexisTry):
    __tablename__ = "drilling_tries"

    base_id: Mapped[int] = mapped_column(Integer, ForeignKey("drillings.id"), nullable=False)
    base: Mapped["Drilling"] = relationship("Drilling", uselist=False)


class DrillingCard(AbstractLexisCard):
    __tablename__ = "drilling_cards"

    base_id: Mapped[int] = mapped_column(Integer, ForeignKey("drillings.id"), nullable=False)
    base: Mapped["Drilling"] = relationship("Drilling", back_populates="cards", uselist=False)


#########################################################################################################################
################ Hieroglyph #############################################################################################
#########################################################################################################################
class Hieroglyph(AbstractLexis):
    __tablename__ = "hieroglyphs"

    cards: Mapped[list["HieroglyphCard"]] = relationship("HieroglyphCard")


class HieroglyphTry(AbstractLexisTry):
    __tablename__ = "hieroglyph_tries"

    base_id: Mapped[int] = mapped_column(Integer, ForeignKey("hieroglyphs.id"), nullable=False)
    base: Mapped["Hieroglyph"] = relationship("Hieroglyph", uselist=False)


class HieroglyphCard(AbstractLexisCard):
    __tablename__ = "hieroglyph_cards"

    base_id: Mapped[int] = mapped_column(Integer, ForeignKey("hieroglyphs.id"), nullable=False)
    base: Mapped["Hieroglyph"] = relationship("Hieroglyph", back_populates="cards", uselist=False)


#########################################################################################################################
################ AbstractAssessment #####################################################################################
#########################################################################################################################
class AbstractAssessment(AbstractActivity):
    __abstract__ = True

    def __init__(self, *args, **kwargs):                                                                                # pylint: disable=useless-parent-delegation
        super().__init__(*args, **kwargs)

    tasks: Mapped[str] = mapped_column(Text, nullable=False)

    def __json__(self):
        data = super().__json__()
        del data["tasks"]
        return data


class StudyTimeMixin:
    last_activity_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime)
    paused_seconds: Mapped[float] = mapped_column(Float, nullable=False, default=0, server_default="0")
    # NULL preserves the wall-clock duration of results completed before this feature.
    elapsed_seconds: Mapped[Optional[int]] = mapped_column(Integer)


class AbstractAssessmentTry(StudyTimeMixin, AbstractActivityTry):
    __abstract__ = True

    done_tasks: Mapped[str] = mapped_column(Text, nullable=False)
    checked_tasks: Mapped[Optional[str]] = mapped_column(Text)                                                          # TODO : check type

    base: Mapped[Union["Assessment", "FinalBoss"]]

    def __json__(self):
        data = super().__json__()
        from server.dictation import tasks_with_feedback_readings
        data["done_tasks"] = tasks_with_feedback_readings(json.loads(self.done_tasks))
        data["checked_tasks"] = json.loads(self.checked_tasks)
        return data


#########################################################################################################################
################ Assessment #############################################################################################
#########################################################################################################################
class Assessment(AbstractAssessment):
    __tablename__ = "assessments"


class AssessmentTry(AbstractAssessmentTry):
    __tablename__ = "assessment_tries"

    base_id: Mapped[int] = mapped_column(Integer, ForeignKey("assessments.id"), nullable=False)
    base: Mapped["Assessment"] = relationship("Assessment", uselist=False)


#########################################################################################################################
################ FinalBoss ##############################################################################################
#########################################################################################################################
class FinalBoss(AbstractAssessment):
    __tablename__ = "final_bosses"


class FinalBossTry(AbstractAssessmentTry):
    __tablename__ = "final_boss_tries"

    base_id: Mapped[int] = mapped_column(Integer, ForeignKey("final_bosses.id"), nullable=False)
    base: Mapped["FinalBoss"] = relationship("FinalBoss", uselist=False)


#########################################################################################################################
################ Notifications ##########################################################################################
#########################################################################################################################
class NotificationStudentToTeacher(Base):
    __tablename__ = "notifications_student_to_teacher"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    message: Mapped[str] = mapped_column(Text)

    viewed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    deleted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    drilling_try_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("drilling_tries.id"))
    drilling_try: Mapped["DrillingTry"] = relationship("DrillingTry", uselist=False)

    hieroglyph_try_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("hieroglyph_tries.id"))
    hieroglyph_try: Mapped["HieroglyphTry"] = relationship("HieroglyphTry", uselist=False)

    assessment_try_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("assessment_tries.id"))
    assessment_try: Mapped["AssessmentTry"] = relationship("AssessmentTry", uselist=False)

    final_boss_try_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("final_boss_tries.id"))
    final_boss_try: Mapped["FinalBossTry"] = relationship("FinalBossTry", uselist=False)

    quizlet_assignment_result_id: Mapped[Optional[int]] = mapped_column(Integer,
                                                                        ForeignKey("quizlet_assignment_results.id"))
    quizlet_assignment_result: Mapped[Optional["QuizletAssignmentResult"]] = relationship("QuizletAssignmentResult",
                                                                                          uselist=False)

    homework_try_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("homework_tries.id"))
    homework_try: Mapped[Optional["HomeworkTry"]] = relationship("HomeworkTry", uselist=False)

    # Самостоятельная тренировка Quizlet или повтор уже выполненного задания Quizlet.
    quizlet_session_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("quizlet_sessions.id", name="fk_notifications_student_to_teacher_quizlet_session_id"))
    quizlet_session: Mapped[Optional["QuizletSession"]] = relationship("QuizletSession", uselist=False)

    creation_datetime: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)   # pylint: disable=not-callable

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        data = {
            "id": self.id,
            "message": self.message,
            "type": None,
            "creation_datetime": self.creation_datetime,
            "viewed": self.viewed,
            "deleted": self.deleted
        }
        for activity_try_name in ["drilling_try", "hieroglyph_try", "assessment_try", "final_boss_try"]:
            if activity_try_id := getattr(self, f"{activity_try_name}_id"):
                data["type"] = activity_try_name
                data["activity_try_id"] = activity_try_id

                break

        if self.quizlet_assignment_result_id is not None:
            data["type"] = "quizlet_assignment_result"
            data["assignment_result_id"] = self.quizlet_assignment_result_id

        if self.homework_try_id is not None:
            data["type"] = "homework_try"
            data["homework_try_id"] = self.homework_try_id

        if self.quizlet_session_id is not None:
            data["type"] = "quizlet_session"
            data["quizlet_session_id"] = self.quizlet_session_id

        return data


class NotificationTeacherToStudent(Base):
    __tablename__ = "notifications_teacher_to_student"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    message: Mapped[str] = mapped_column(Text)

    viewed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    deleted: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    course_id: Mapped[int] = mapped_column(Integer, ForeignKey(COURSES_ID))
    course: Mapped["Course"] = relationship("Course", uselist=False)

    lesson_id: Mapped[int] = mapped_column(Integer, ForeignKey(LESSONS_ID))
    lesson: Mapped["Lesson"] = relationship("Lesson", uselist=False)

    assessment_try_id: Mapped[int] = mapped_column(Integer, ForeignKey("assessment_tries.id"))
    assessment_try: Mapped["AssessmentTry"] = relationship("AssessmentTry", uselist=False)

    final_boss_try_id: Mapped[int] = mapped_column(Integer, ForeignKey("final_boss_tries.id"))
    final_boss_try: Mapped["FinalBossTry"] = relationship("FinalBossTry", uselist=False)

    quizlet_assignment_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("quizlet_assignments.id"))
    quizlet_assignment: Mapped[Optional["QuizletAssignment"]] = relationship("QuizletAssignment", uselist=False)

    homework_assignment_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("homework_assignments.id"))
    homework_assignment: Mapped[Optional["HomeworkAssignment"]] = relationship("HomeworkAssignment", uselist=False)

    student_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"))
    student: Mapped["User"] = relationship("User", uselist=False)

    creation_datetime: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)   # pylint: disable=not-callable

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        data = {
            "id": self.id,
            "message": self.message,
            "type": None,
            "creation_datetime": self.creation_datetime,
            "viewed": self.viewed,
            "deleted": self.deleted
        }
        for activity_try_name in ["assessment_try", "final_boss_try"]:
            if activity_try_id := getattr(self, f"{activity_try_name}_id"):
                data["type"] = activity_try_name
                data["activity_try_id"] = activity_try_id
                break

        if self.course_id is not None:
            data["type"] = "course"
            data["course_id"] = self.course_id

        if self.lesson_id is not None:
            data["type"] = "lesson"
            data["lesson_id"] = self.lesson_id

        if self.quizlet_assignment_id is not None:
            data["type"] = "quizlet_assignment"
            data["assignment_id"] = self.quizlet_assignment_id

        if self.homework_assignment_id is not None:
            data["type"] = "homework_assignment"
            data["assignment_id"] = self.homework_assignment_id

        return data


#########################################################################################################################
################ Quizlet ################################################################################################
#########################################################################################################################
class QuizletGroup(Base):
    __tablename__ = "quizlet_groups"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    title: Mapped[str] = mapped_column(String(128), nullable=False)
    sort: Mapped[int] = mapped_column(Integer, default=500, nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    subgroups: Mapped[list["QuizletSubgroup"]] = relationship("QuizletSubgroup",
                                                              back_populates="group",
                                                              cascade="all, delete-orphan")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "title": self.title,
            "sort": self.sort,
            "created_at": self.created_at,
        }


class QuizletSubgroup(Base):
    __tablename__ = "quizlet_subgroups"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    title: Mapped[str] = mapped_column(String(128), nullable=False)
    sort: Mapped[int] = mapped_column(Integer, default=500, nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    group_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_groups.id"), nullable=False)
    group: Mapped["QuizletGroup"] = relationship("QuizletGroup", back_populates="subgroups")

    words_links: Mapped[list["QuizletSubgroupWord"]] = relationship("QuizletSubgroupWord",
                                                                    back_populates="subgroup",
                                                                    cascade="all, delete-orphan")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "title": self.title,
            "sort": self.sort,
            "group_id": self.group_id,
            "created_at": self.created_at,
        }


class QuizletDictionary(Base):
    __tablename__ = "quizlet_dictionary"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    char_jp: Mapped[Optional[str]] = mapped_column(String(128))
    word_jp: Mapped[str] = mapped_column(String(128), nullable=False)
    ru: Mapped[str] = mapped_column(String(128), nullable=False)
    img: Mapped[Optional[str]] = mapped_column(String(1024))

    owner_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey(USERS_ID))
    owner: Mapped[Optional["User"]] = relationship("User")

    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    subgroup_links: Mapped[list["QuizletSubgroupWord"]] = relationship("QuizletSubgroupWord",
                                                                       back_populates="word",
                                                                       cascade="all, delete-orphan")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "char_jp": self.char_jp,
            "word_jp": self.word_jp,
            "ru": self.ru,
            "img": self.img,
            "owner_id": self.owner_id,
            "created_at": self.created_at,
        }


class QuizletSubgroupWord(Base):
    __tablename__ = "quizlet_subgroup_words"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    subgroup_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_subgroups.id"), nullable=False)
    subgroup: Mapped["QuizletSubgroup"] = relationship("QuizletSubgroup", back_populates="words_links")

    word_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_dictionary.id"), nullable=False)
    word: Mapped["QuizletDictionary"] = relationship("QuizletDictionary", back_populates="subgroup_links")

    __table_args__ = (UniqueConstraint('subgroup_id', 'word_id', name='idx_quizlet_subgroup_word'), )


class UserQuizletLesson(Base):
    __tablename__ = "user_quizlet_lessons"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    title: Mapped[str] = mapped_column(String(128), nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    user_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False, unique=True)
    user: Mapped["User"] = relationship("User", back_populates="quizlet_personal_lesson")

    subgroups: Mapped[list["UserQuizletSubgroup"]] = relationship("UserQuizletSubgroup",
                                                                  back_populates="lesson",
                                                                  cascade="all, delete-orphan")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "title": self.title,
            "user_id": self.user_id,
            "created_at": self.created_at,
        }


class UserQuizletSubgroup(Base):
    __tablename__ = "user_quizlet_subgroups"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    title: Mapped[str] = mapped_column(String(128), nullable=False)
    sort: Mapped[int] = mapped_column(Integer, default=500, nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    lesson_id: Mapped[int] = mapped_column(Integer, ForeignKey("user_quizlet_lessons.id"), nullable=False)
    lesson: Mapped["UserQuizletLesson"] = relationship("UserQuizletLesson", back_populates="subgroups")

    words: Mapped[list["UserQuizletWord"]] = relationship("UserQuizletWord",
                                                          back_populates="subgroup",
                                                          cascade="all, delete-orphan")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "title": self.title,
            "sort": self.sort,
            "lesson_id": self.lesson_id,
            "created_at": self.created_at,
        }


class UserQuizletWord(Base):
    __tablename__ = "user_quizlet_words"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    char_jp: Mapped[Optional[str]] = mapped_column(String(128))
    word_jp: Mapped[str] = mapped_column(String(128), nullable=False)
    ru: Mapped[str] = mapped_column(String(128), nullable=False)
    img: Mapped[Optional[str]] = mapped_column(String(1024))
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    subgroup_id: Mapped[int] = mapped_column(Integer, ForeignKey("user_quizlet_subgroups.id"), nullable=False)
    subgroup: Mapped["UserQuizletSubgroup"] = relationship("UserQuizletSubgroup", back_populates="words")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "char_jp": self.char_jp,
            "word_jp": self.word_jp,
            "ru": self.ru,
            "img": self.img,
            "subgroup_id": self.subgroup_id,
            "created_at": self.created_at,
        }


class QuizletSession(Base):
    __tablename__ = "quizlet_sessions"

    class Type:
        PAIR = "pair"
        FLASHCARDS = "flashcards"
        WRITING = "writing"
        DRAWING = "drawing"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    quiz_type: Mapped[str] = mapped_column(String(32), nullable=False)
    pair_mode: Mapped[str | None] = mapped_column(String(32), nullable=True)
    writing_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="translation_kana", server_default="translation_kana")
    drawing_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="kanji_kana", server_default="kanji_kana")
    instruction: Mapped[str] = mapped_column(Text, nullable=False, default="переведи")
    show_hints: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    translation_direction: Mapped[str] = mapped_column(String(32), nullable=False)

    is_finished: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    started_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)
    updated_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)
    ended_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime)

    elapsed_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_activity_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime)
    paused_seconds: Mapped[float] = mapped_column(Float, nullable=False, default=0, server_default="0")

    total_words: Mapped[int] = mapped_column(Integer, nullable=False)
    correct_answers: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    incorrect_answers: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    skipped_words: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    queue_state: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    subgroup_ids: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    user_subgroup_ids: Mapped[str] = mapped_column(Text, nullable=False, default="[]")

    user_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False)
    user: Mapped["User"] = relationship("User", back_populates="quizlet_sessions")

    assignment_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("quizlet_assignments.id"))
    assignment: Mapped[Optional["QuizletAssignment"]] = relationship("QuizletAssignment", back_populates="sessions")

    words: Mapped[list["QuizletSessionWord"]] = relationship("QuizletSessionWord",
                                                             back_populates="session",
                                                             cascade="all, delete-orphan")
    incorrect_words: Mapped[list["QuizletSessionIncorrectWord"]] = relationship("QuizletSessionIncorrectWord",
                                                                                back_populates="session",
                                                                                cascade="all, delete-orphan")

    __mapper_args__ = {'eager_defaults': True}

    @staticmethod
    def _load_id_state(value: str | None) -> list[int]:
        try:
            parsed = json.loads(value or "[]")
            if isinstance(parsed, list):
                return list(dict.fromkeys(int(item) for item in parsed))
        except (json.JSONDecodeError, TypeError, ValueError):
            return []

        return []

    def get_subgroup_ids(self) -> list[int]:
        return self._load_id_state(self.subgroup_ids)

    def get_user_subgroup_ids(self) -> list[int]:
        return self._load_id_state(self.user_subgroup_ids)

    def __json__(self):
        return {
            "id": self.id,
            "quiz_type": self.quiz_type,
            "instruction": self.instruction,
            "writing_mode": self.writing_mode,
            "drawing_mode": self.drawing_mode,
            "pair_mode": self.pair_mode,
            "show_hints": self.show_hints,
            "translation_direction": self.translation_direction,
            "is_finished": self.is_finished,
            "started_at": self.started_at,
            "updated_at": self.updated_at,
            "ended_at": self.ended_at,
            "elapsed_seconds": (self.elapsed_seconds if self.is_finished else
                                elapsed_seconds(self, self.started_at, datetime.datetime.now(), QUIZLET_IDLE_SECONDS)),
            "total_words": self.total_words,
            "correct_answers": self.correct_answers,
            "incorrect_answers": self.incorrect_answers,
            "skipped_words": self.skipped_words,
            "queue_state": self.queue_state,
            "subgroup_ids": self.get_subgroup_ids(),
            "user_subgroup_ids": self.get_user_subgroup_ids(),
            "user_id": self.user_id,
            "assignment_id": self.assignment_id,
        }


class QuizletSessionWord(Base):
    __tablename__ = "quizlet_session_words"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    source_type: Mapped[str] = mapped_column(String(16), nullable=False)
    source_word_id: Mapped[int] = mapped_column(Integer, nullable=False)

    char_jp: Mapped[Optional[str]] = mapped_column(String(128))
    word_jp: Mapped[str] = mapped_column(String(128), nullable=False)
    ru: Mapped[str] = mapped_column(String(128), nullable=False)
    img: Mapped[Optional[str]] = mapped_column(String(1024))

    is_correct: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_skipped: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    incorrect_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    correct_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    writing_answer: Mapped[Optional[str]] = mapped_column(Text)

    session_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_sessions.id"), nullable=False)
    session: Mapped["QuizletSession"] = relationship("QuizletSession", back_populates="words")

    def __json__(self):
        return {
            "id": self.id,
            "source_type": self.source_type,
            "source_word_id": self.source_word_id,
            "char_jp": self.char_jp,
            "word_jp": self.word_jp,
            "ru": self.ru,
            "img": self.img,
            "is_correct": self.is_correct,
            "is_skipped": self.is_skipped,
            "incorrect_attempts": self.incorrect_attempts,
            "correct_attempts": self.correct_attempts,
            "writing_answer": self.writing_answer,
            "session_id": self.session_id,
        }


class QuizletSessionIncorrectWord(Base):
    __tablename__ = "quizlet_session_incorrect_words"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    session_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_sessions.id"), nullable=False)
    session: Mapped["QuizletSession"] = relationship("QuizletSession", back_populates="incorrect_words")

    session_word_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_session_words.id"), nullable=False)
    session_word: Mapped["QuizletSessionWord"] = relationship("QuizletSessionWord")

    __table_args__ = (UniqueConstraint('session_id', 'session_word_id', name='idx_quizlet_session_incorrect_word'), )


class QuizletAssignment(Base):
    __tablename__ = "quizlet_assignments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    title: Mapped[str] = mapped_column(String(256), nullable=False)
    quiz_type: Mapped[str] = mapped_column(String(32), nullable=False)
    pair_mode: Mapped[str | None] = mapped_column(String(32), nullable=True)
    writing_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="translation_kana", server_default="translation_kana")
    drawing_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="kanji_kana", server_default="kanji_kana")
    instruction: Mapped[str] = mapped_column(Text, nullable=False, default="переведи")
    show_hints: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    translation_direction: Mapped[str] = mapped_column(String(32), nullable=False)
    max_words: Mapped[int] = mapped_column(Integer, nullable=False, default=100)

    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    created_by_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False)
    created_by: Mapped["User"] = relationship("User", back_populates="quizlet_assignments_created")

    subgroups: Mapped[list["QuizletAssignmentSubgroup"]] = relationship("QuizletAssignmentSubgroup",
                                                                        back_populates="assignment",
                                                                        cascade="all, delete-orphan")
    targets: Mapped[list["QuizletAssignmentTarget"]] = relationship("QuizletAssignmentTarget",
                                                                    back_populates="assignment",
                                                                    cascade="all, delete-orphan")
    results: Mapped[list["QuizletAssignmentResult"]] = relationship("QuizletAssignmentResult",
                                                                    back_populates="assignment",
                                                                    cascade="all, delete-orphan")
    sessions: Mapped[list["QuizletSession"]] = relationship("QuizletSession", back_populates="assignment")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "title": self.title,
            "quiz_type": self.quiz_type,
            "instruction": self.instruction,
            "writing_mode": self.writing_mode,
            "drawing_mode": self.drawing_mode,
            "pair_mode": self.pair_mode,
            "show_hints": self.show_hints,
            "translation_direction": self.translation_direction,
            "max_words": self.max_words,
            "created_at": self.created_at,
            "created_by_id": self.created_by_id,
        }


class QuizletAssignmentSubgroup(Base):
    __tablename__ = "quizlet_assignment_subgroups"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    assignment_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_assignments.id"), nullable=False)
    assignment: Mapped["QuizletAssignment"] = relationship("QuizletAssignment", back_populates="subgroups")

    subgroup_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_subgroups.id"), nullable=False)
    subgroup: Mapped["QuizletSubgroup"] = relationship("QuizletSubgroup")

    __table_args__ = (UniqueConstraint('assignment_id', 'subgroup_id', name='idx_quizlet_assignment_subgroup'), )


class QuizletAssignmentTarget(Base):
    __tablename__ = "quizlet_assignment_targets"

    class Status:
        PENDING = "pending"
        COMPLETED = "completed"
        CANCELLED = "cancelled"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    assignment_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_assignments.id"), nullable=False)
    assignment: Mapped["QuizletAssignment"] = relationship("QuizletAssignment", back_populates="targets")

    student_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False)
    student: Mapped["User"] = relationship("User", back_populates="quizlet_assignment_targets")

    personal_subgroups: Mapped[list["QuizletAssignmentTargetSubgroup"]] = relationship(
        "QuizletAssignmentTargetSubgroup", back_populates="target", cascade="all, delete-orphan")

    status: Mapped[str] = mapped_column(String(32), nullable=False, default=Status.PENDING)
    assigned_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)
    completed_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime)

    __table_args__ = (UniqueConstraint('assignment_id', 'student_id', name='idx_quizlet_assignment_target'), )

    __mapper_args__ = {'eager_defaults': True}


class QuizletAssignmentTargetSubgroup(Base):
    __tablename__ = "quizlet_assignment_target_subgroups"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    target_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_assignment_targets.id"), nullable=False)
    target: Mapped["QuizletAssignmentTarget"] = relationship("QuizletAssignmentTarget",
                                                             back_populates="personal_subgroups")

    subgroup_id: Mapped[int] = mapped_column(Integer, ForeignKey("user_quizlet_subgroups.id"), nullable=False)
    subgroup: Mapped["UserQuizletSubgroup"] = relationship("UserQuizletSubgroup")

    __table_args__ = (UniqueConstraint('target_id', 'subgroup_id', name='idx_quizlet_assignment_target_subgroup'), )


class QuizletAssignmentResult(Base):
    __tablename__ = "quizlet_assignment_results"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    assignment_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_assignments.id"), nullable=False)
    assignment: Mapped["QuizletAssignment"] = relationship("QuizletAssignment", back_populates="results")

    student_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False)
    student: Mapped["User"] = relationship("User", back_populates="quizlet_assignment_results")

    session_id: Mapped[int] = mapped_column(Integer, ForeignKey("quizlet_sessions.id"), nullable=False, unique=True)
    session: Mapped["QuizletSession"] = relationship("QuizletSession")

    completed_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    total_words: Mapped[int] = mapped_column(Integer, nullable=False)
    correct_answers: Mapped[int] = mapped_column(Integer, nullable=False)
    incorrect_answers: Mapped[int] = mapped_column(Integer, nullable=False)
    skipped_words: Mapped[int] = mapped_column(Integer, nullable=False)
    elapsed_seconds: Mapped[int] = mapped_column(Integer, nullable=False)

    __table_args__ = (UniqueConstraint('assignment_id', 'student_id', name='idx_quizlet_assignment_result'), )

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "assignment_id": self.assignment_id,
            "student_id": self.student_id,
            "session_id": self.session_id,
            "completed_at": self.completed_at,
            "total_words": self.total_words,
            "correct_answers": self.correct_answers,
            "incorrect_answers": self.incorrect_answers,
            "skipped_words": self.skipped_words,
            "elapsed_seconds": self.elapsed_seconds,
        }


class TaskBankLesson(Base):
    __tablename__ = "task_bank_lessons"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(256), nullable=False)
    img: Mapped[Optional[str]] = mapped_column(String(1024), nullable=True)
    is_hidden: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    def __json__(self):
        # A disjoint public lesson key keeps existing selection/grouping contracts.
        # Positive keys refer to course lessons; -1 is reserved for unsorted tasks.
        return {"id": -(self.id + 1), "name": self.name, "number": 0,
                "course_id": 0, "source": "standalone", "img": self.img}


class TaskBankItem(Base):
    __tablename__ = "task_bank_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    title: Mapped[str] = mapped_column(String(256), nullable=False)
    sort: Mapped[int] = mapped_column(Integer, default=500, nullable=False)
    task_name: Mapped[str] = mapped_column(String(64), nullable=False)
    task_json: Mapped[str] = mapped_column(Text, nullable=False)
    is_hidden: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_customized: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    lesson_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey(LESSONS_ID))
    lesson: Mapped[Optional["Lesson"]] = relationship("Lesson", uselist=False)

    source_assessment_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("assessments.id"))
    bank_lesson_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("task_bank_lessons.id"))
    source_assessment: Mapped[Optional["Assessment"]] = relationship("Assessment", uselist=False)

    source_task_index: Mapped[Optional[int]] = mapped_column(Integer)
    source_task_id: Mapped[Optional[str]] = mapped_column(String(36))
    source_block_index: Mapped[Optional[int]] = mapped_column(Integer)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)
    updated_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    assignment_tasks: Mapped[list["HomeworkAssignmentTask"]] = relationship("HomeworkAssignmentTask",
                                                                            back_populates="task_bank_item")

    __table_args__ = (UniqueConstraint('source_assessment_id', 'source_task_id', name='idx_task_bank_source_identity'), )
    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "title": self.title,
            "sort": self.sort,
            "task_name": self.task_name,
            "task": json.loads(self.task_json),
            "is_hidden": self.is_hidden,
            "is_customized": self.is_customized,
            "lesson_id": -(self.bank_lesson_id + 1) if self.bank_lesson_id is not None else self.lesson_id,
            "source_assessment_id": self.source_assessment_id,
            "source_task_index": self.source_task_index,
            "source_task_id": self.source_task_id,
            "source_block_index": self.source_block_index,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }


class HomeworkAssignment(Base):
    __tablename__ = "homework_assignments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    title: Mapped[str] = mapped_column(String(256), nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    created_by_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False)
    created_by: Mapped["User"] = relationship("User", back_populates="homework_assignments_created")

    tasks: Mapped[list["HomeworkAssignmentTask"]] = relationship("HomeworkAssignmentTask",
                                                                 back_populates="assignment",
                                                                 cascade="all, delete-orphan")
    targets: Mapped[list["HomeworkAssignmentTarget"]] = relationship("HomeworkAssignmentTarget",
                                                                     back_populates="assignment",
                                                                     cascade="all, delete-orphan")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "title": self.title,
            "created_at": self.created_at,
            "created_by_id": self.created_by_id,
        }


class TaskBankHiddenLesson(Base):
    __tablename__ = "task_bank_hidden_lessons"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    lesson_id: Mapped[int] = mapped_column(Integer, ForeignKey(LESSONS_ID), nullable=False, unique=True)
    lesson: Mapped["Lesson"] = relationship("Lesson", uselist=False)

    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "lesson_id": self.lesson_id,
            "created_at": self.created_at,
        }


class QuizletHiddenStudent(Base):
    __tablename__ = "quizlet_hidden_students"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    student_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False, unique=True)
    student: Mapped["User"] = relationship("User", uselist=False)

    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "student_id": self.student_id,
            "created_at": self.created_at,
        }


class HomeworkAssignmentTask(Base):
    __tablename__ = "homework_assignment_tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    assignment_id: Mapped[int] = mapped_column(Integer, ForeignKey("homework_assignments.id"), nullable=False)
    assignment: Mapped["HomeworkAssignment"] = relationship("HomeworkAssignment", back_populates="tasks")

    task_bank_item_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("task_bank_items.id"))
    bank_lesson_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("task_bank_lessons.id"))
    task_bank_item: Mapped[Optional["TaskBankItem"]] = relationship("TaskBankItem", back_populates="assignment_tasks")

    lesson_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey(LESSONS_ID))
    lesson: Mapped[Optional["Lesson"]] = relationship("Lesson", uselist=False)

    title: Mapped[str] = mapped_column(String(256), nullable=False)
    task_name: Mapped[str] = mapped_column(String(64), nullable=False)
    task_json: Mapped[str] = mapped_column(Text, nullable=False)
    sort: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    def __json__(self):
        return {
            "id": self.id,
            "assignment_id": self.assignment_id,
            "task_bank_item_id": self.task_bank_item_id,
            "lesson_id": -(self.bank_lesson_id + 1) if self.bank_lesson_id is not None else self.lesson_id,
            "title": self.title,
            "task_name": self.task_name,
            "task": json.loads(self.task_json),
            "sort": self.sort,
        }


class HomeworkAssignmentTarget(Base):
    __tablename__ = "homework_assignment_targets"

    class Status:
        PENDING = "pending"
        COMPLETED = "completed"
        CANCELLED = "cancelled"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    assignment_id: Mapped[int] = mapped_column(Integer, ForeignKey("homework_assignments.id"), nullable=False)
    assignment: Mapped["HomeworkAssignment"] = relationship("HomeworkAssignment", back_populates="targets")

    student_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False)
    student: Mapped["User"] = relationship("User", back_populates="homework_assignment_targets")

    status: Mapped[str] = mapped_column(String(32), nullable=False, default=Status.PENDING)
    assigned_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)
    completed_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime)

    tries: Mapped[list["HomeworkTry"]] = relationship("HomeworkTry",
                                                      back_populates="target",
                                                      cascade="all, delete-orphan")

    __table_args__ = (UniqueConstraint('assignment_id', 'student_id', name='idx_homework_assignment_target'), )
    __mapper_args__ = {'eager_defaults': True}


class HomeworkTry(StudyTimeMixin, Base):
    __tablename__ = "homework_tries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    assignment_id: Mapped[int] = mapped_column(Integer, ForeignKey("homework_assignments.id"), nullable=False)
    assignment: Mapped["HomeworkAssignment"] = relationship("HomeworkAssignment", uselist=False)

    target_id: Mapped[int] = mapped_column(Integer, ForeignKey("homework_assignment_targets.id"), nullable=False)
    target: Mapped["HomeworkAssignmentTarget"] = relationship("HomeworkAssignmentTarget", back_populates="tries")

    student_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False)
    student: Mapped["User"] = relationship("User", back_populates="homework_tries")

    start_datetime: Mapped[datetime.datetime] = mapped_column(DateTime, nullable=False)
    end_datetime: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime)
    done_tasks: Mapped[str] = mapped_column(Text, nullable=False)
    checked_tasks: Mapped[str] = mapped_column(Text, nullable=False)

    __table_args__ = (UniqueConstraint('target_id', name='idx_homework_try_target'), )
    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        from server.dictation import tasks_with_feedback_readings
        return {
            "id": self.id,
            "assignment_id": self.assignment_id,
            "target_id": self.target_id,
            "student_id": self.student_id,
            "start_datetime": self.start_datetime,
            "end_datetime": self.end_datetime,
            "elapsed_seconds": self.elapsed_seconds,
            "done_tasks": tasks_with_feedback_readings(json.loads(self.done_tasks)),
            "checked_tasks": json.loads(self.checked_tasks),
        }


#########################################################################################################################
################ Review #################################################################################################
#########################################################################################################################
class ReviewDictionary(Base):
    __tablename__ = "review_dictionaries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    title: Mapped[str] = mapped_column(String(128), nullable=False)
    language: Mapped[str] = mapped_column(String(2), default="ja", server_default="ja", nullable=False)
    sort: Mapped[int] = mapped_column(Integer, default=500, nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    owner_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False)
    owner: Mapped["User"] = relationship("User", back_populates="review_dictionaries")

    topics: Mapped[list["ReviewTopic"]] = relationship("ReviewTopic",
                                                       back_populates="dictionary",
                                                       cascade="all, delete-orphan")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "title": self.title,
            "language": self.language,
            "sort": self.sort,
            "owner_id": self.owner_id,
            "created_at": self.created_at,
        }


class ReviewTopic(Base):
    __tablename__ = "review_topics"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    title: Mapped[str] = mapped_column(String(128), nullable=False)
    hidden_columns: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    sort: Mapped[int] = mapped_column(Integer, default=500, nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    dictionary_id: Mapped[int] = mapped_column(Integer, ForeignKey("review_dictionaries.id"), nullable=False)
    dictionary: Mapped["ReviewDictionary"] = relationship("ReviewDictionary", back_populates="topics")

    words: Mapped[list["ReviewWord"]] = relationship("ReviewWord", back_populates="topic", cascade="all, delete-orphan")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "title": self.title,
            "sort": self.sort,
            "dictionary_id": self.dictionary_id,
            "hidden_columns": json.loads(self.hidden_columns) if self.hidden_columns is not None else None,
            "created_at": self.created_at,
        }


a_review_word_categories = Table(
    "review_word_categories", Base.metadata,
    Column("word_id", Integer, ForeignKey("review_words.id", ondelete="CASCADE"), primary_key=True),
    Column("category_id", Integer, ForeignKey("review_categories.id", ondelete="CASCADE"), primary_key=True, index=True),
)


class ReviewCategory(Base):
    __tablename__ = "review_categories"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    owner_id: Mapped[int] = mapped_column(Integer, ForeignKey(USERS_ID), nullable=False, index=True)
    parent_id: Mapped[Optional[int]] = mapped_column(Integer, ForeignKey("review_categories.id"), index=True)
    title: Mapped[str] = mapped_column(String(128), nullable=False)
    sort: Mapped[int] = mapped_column(Integer, default=500, nullable=False)

    def __json__(self):
        return {"id": self.id, "parent_id": self.parent_id, "title": self.title, "sort": self.sort}


class ReviewWord(Base):
    __tablename__ = "review_words"

    class Status:
        SHAKY = "shaky"
        PASSIVE = "passive"
        ACTIVE = "active"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    source: Mapped[Optional[str]] = mapped_column(String(256))
    word_jp: Mapped[str] = mapped_column(String(256), nullable=False)
    ru: Mapped[str] = mapped_column(String(256), nullable=False)
    note: Mapped[Optional[str]] = mapped_column(Text)
    examples: Mapped[Optional[str]] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(32),
                                        nullable=False,
                                        default=Status.PASSIVE,
                                        server_default=Status.PASSIVE)
    stage: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default=text("1"))
    is_frozen: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=text("false"))
    created_at: Mapped[datetime.datetime] = mapped_column(DateTime, server_default=text("now()"), nullable=False)

    topic_id: Mapped[int] = mapped_column(Integer, ForeignKey("review_topics.id"), nullable=False)
    topic: Mapped["ReviewTopic"] = relationship("ReviewTopic", back_populates="words")

    categories: Mapped[list["ReviewCategory"]] = relationship(
        "ReviewCategory", secondary=a_review_word_categories, lazy="selectin")

    __mapper_args__ = {'eager_defaults': True}

    def __json__(self):
        return {
            "id": self.id,
            "source": self.source,
            "word_jp": self.word_jp,
            "ru": self.ru,
            "note": self.note,
            "examples": self.examples,
            "status": self.status,
            "stage": self.stage,
            "is_frozen": self.is_frozen,
            "category_ids": [category.id for category in self.categories],
            "topic_id": self.topic_id,
            "created_at": self.created_at,
        }


#########################################################################################################################
################ Utils ##################################################################################################
#########################################################################################################################
def time_limit_to_timedelta(time_limit: datetime.time) -> datetime.timedelta:
    return datetime.timedelta(hours=time_limit.hour,
                              minutes=time_limit.minute,
                              seconds=time_limit.second,
                              microseconds=time_limit.microsecond)


LexisType = TypeVar("LexisType", bound=AbstractLexis)                                                                   # pylint: disable=invalid-name
LexisTryType = TypeVar("LexisTryType", bound=AbstractLexisTry)                                                          # pylint: disable=invalid-name
LexisCardType = TypeVar("LexisCardType", bound=AbstractLexisCard)                                                       # pylint: disable=invalid-name

AssessmentType = TypeVar("AssessmentType", bound=AbstractAssessment)                                                    # pylint: disable=invalid-name
AssessmentTryType = TypeVar("AssessmentTryType", bound=AbstractAssessmentTry)                                           # pylint: disable=invalid-name

ActivityType = TypeVar("ActivityType", bound=AbstractActivity)                                                          # pylint: disable=invalid-name
ActivityTryType = TypeVar("ActivityTryType", bound=AbstractActivityTry)                                                 # pylint: disable=invalid-name


def create_db_engine(db_config: URL):
    return create_engine(db_config,
                         pool_recycle=3600,
                         pool_size=20,
                         max_overflow=30,
                         pool_timeout=5,
                         pool_pre_ping=True)


def create_db_session(url, username, password, host, database):
    db_config = URL.create(
        url,
        username=username,
        password=password,
        host=host,
        database=database,
    )

    engine = create_db_engine(db_config)

    session_factory = sessionmaker(bind=engine, expire_on_commit=False)
    print("session created succesfully")
    return session_factory


def create_db_session_from_json_config_file():
    config = load_config("config.json")["db"]
    return create_db_session(config["url"], config["username"], config["password"], config["host"], config["database"])


def get_db_url_from_json_config_file():
    config = load_config("config.json")["db"]
    return f"{config['url']}://{config['username']}:{config['password']}@{config['host']}/{config['database']}"
