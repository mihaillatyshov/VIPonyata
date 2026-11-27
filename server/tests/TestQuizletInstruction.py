"""Run with .venv/Scripts/python.exe -m unittest tests.TestQuizletInstruction.

Uses an isolated in-memory SQLite database; never connects to the application DB.
"""
import datetime
import importlib
import json
import unittest
from unittest.mock import patch

from alembic.migration import MigrationContext
from alembic.operations import Operations
from pydantic import ValidationError
from sqlalchemy import DefaultClause, MetaData, create_engine, text
from sqlalchemy.orm import sessionmaker

from server.common import DBsession
from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.models.db_models import (Base, QuizletAssignment, QuizletDictionary, QuizletGroup, QuizletSession, QuizletSessionWord,
                                     QuizletSubgroup, QuizletSubgroupWord, User)
from server.models.quizlet import (QuizletAssignmentCreateReq, QuizletAssignmentInstructionReq,
                                   QuizletRetryIncorrectReq, QuizletStartSessionReq, QuizletWritingAnswerReq)
from server.queries import StudentDBqueries, TeacherDBqueries


class TestQuizletInstruction(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        metadata = MetaData()
        for table in Base.metadata.sorted_tables:
            table.to_metadata(metadata)
        # PostgreSQL's bare DEFAULT now() is not SQLite DDL. Adapt only the
        # copied test schema, leaving application models and defaults intact.
        for table in metadata.tables.values():
            for column in table.columns:
                if column.server_default is not None and str(column.server_default.arg) == "now()":
                    column.server_default = DefaultClause(text("CURRENT_TIMESTAMP"))
        # Match the nullable polymorphic links in migration d21b95be8798;
        # the legacy ORM annotations incorrectly infer NOT NULL for these.
        for name in ("course_id", "lesson_id", "assessment_try_id", "final_boss_try_id"):
            metadata.tables["notifications_teacher_to_student"].c[name].nullable = True
        for name in ("message", "drilling_try_id", "hieroglyph_try_id", "assessment_try_id", "final_boss_try_id"):
            metadata.tables["notifications_student_to_teacher"].c[name].nullable = True
        metadata.create_all(self.engine)
        self.db = sessionmaker(bind=self.engine, expire_on_commit=False)
        self.db_patch = patch.object(DBsession, "session", self.db, create=True)
        self.db_patch.start()
        self.addCleanup(self.db_patch.stop)
        self.addCleanup(self.engine.dispose)
        with DBsession.begin() as session:
            self.teacher = User(name="Teacher", nickname="teacher", password="test",
                                birthday=datetime.date(1990, 1, 1), level=User.Level.TEACHER)
            self.student = User(name="Student", nickname="student", password="test",
                                birthday=datetime.date(2000, 1, 1), level=User.Level.STUDENT)
            group = QuizletGroup(title="Lesson")
            session.add_all([self.teacher, self.student, group])
            session.flush()
            self.subgroup = QuizletSubgroup(title="Words", group_id=group.id)
            session.add(self.subgroup)
            words = [QuizletDictionary(word_jp="あって", char_jp="会う", ru="あう"),
                     QuizletDictionary(word_jp="かって", char_jp="買う", ru="かう")]
            session.add_all(words)
            session.flush()
            session.add_all([QuizletSubgroupWord(subgroup_id=self.subgroup.id, word_id=word.id) for word in words])

    def create_assignment(self, **kwargs):
        return TeacherDBqueries.create_quizlet_assignment(self.teacher.id, QuizletAssignmentCreateReq(
            title="Writing", quiz_type="writing", subgroup_ids=[self.subgroup.id],
            student_ids=[self.student.id], **kwargs))

    def test_student_can_start_training_with_more_than_100_words(self):
        with DBsession.begin() as session:
            words = [QuizletDictionary(word_jp=f"word{index}", ru=f"translation{index}") for index in range(99)]
            session.add_all(words)
            session.flush()
            session.add_all([QuizletSubgroupWord(subgroup_id=self.subgroup.id, word_id=word.id) for word in words])

        for quiz_type in ("pair", "flashcards"):
            for max_words in (101, None):
                with self.subTest(quiz_type=quiz_type, max_words=max_words):
                    quiz_session = StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
                        quiz_type=quiz_type, subgroup_ids=[self.subgroup.id], max_words=max_words))
                    saved = StudentDBqueries.get_quizlet_session(quiz_session.id, self.student.id)
                    self.assertEqual(saved.total_words, 101)
                    self.assertEqual(len(json.loads(saved.queue_state)), 101)
                    with DBsession.begin() as session:
                        self.assertEqual(session.query(QuizletSessionWord).filter_by(session_id=saved.id).count(), 101)

    def test_default_instruction_reaches_assignment_and_session_json(self):
        assignment = self.create_assignment()
        self.assertEqual(assignment.__json__()["instruction"], "переведи")
        quiz_session = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
        self.assertEqual(quiz_session.__json__()["instruction"], "переведи")
        self.assertFalse(quiz_session.show_hints)
        self.assertEqual(quiz_session.translation_direction, "ru_to_jp")

    def test_writing_results_preserve_first_entered_answer_after_correction(self):
        assignment = self.create_assignment()
        quiz_session = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
        word = StudentDBqueries.get_quizlet_session_words(quiz_session.id)[0]
        wrong_answer = "あいうえお"
        result = StudentDBqueries.mark_quizlet_writing_answer(
            self.student.id, quiz_session.id,
            QuizletWritingAnswerReq(session_word_id=word.id, answer=wrong_answer))
        self.assertFalse(result["is_correct"])
        StudentDBqueries.mark_quizlet_writing_answer(
            self.student.id, quiz_session.id,
            QuizletWritingAnswerReq(session_word_id=word.id, answer=word.word_jp))
        saved = next(item for item in StudentDBqueries.get_quizlet_session_words(quiz_session.id) if item.id == word.id)
        self.assertEqual(saved.__json__()["writing_answer"], wrong_answer)
        self.assertEqual(saved.incorrect_attempts, 1)
        self.assertEqual(saved.correct_attempts, 1)

        retry = StudentDBqueries.retry_quizlet_incorrect_words(
            self.student.id, QuizletRetryIncorrectReq(source_session_id=quiz_session.id))
        self.assertTrue(all(item.writing_answer is None
                            for item in StudentDBqueries.get_quizlet_session_words(retry.id)))

    def test_writing_answer_migration_round_trip(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        migration = importlib.import_module("migrations.versions.e2f48b36a901_quizlet_writing_answer")
        with engine.begin() as connection:
            connection.execute(text("CREATE TABLE quizlet_session_words (id INTEGER PRIMARY KEY)"))
            connection.execute(text("INSERT INTO quizlet_session_words (id) VALUES (1)"))
            with Operations.context(MigrationContext.configure(connection)):
                migration.upgrade()
                self.assertIsNone(connection.execute(text("SELECT writing_answer FROM quizlet_session_words")).scalar())
                migration.downgrade()
                self.assertEqual(connection.execute(text("SELECT id FROM quizlet_session_words")).scalar(), 1)

    def test_custom_multiline_instruction_persists_when_session_resumed(self):
        instruction = "Напиши て-форму.\nОбрати внимание на っ."
        assignment = self.create_assignment(instruction=f"  {instruction}  ")
        self.assertEqual(assignment.instruction, instruction)
        first = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
        resumed = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
        self.assertEqual(resumed.id, first.id)
        self.assertEqual(resumed.instruction, instruction)

    def test_edit_updates_assignment_and_active_sessions(self):
        assignment = self.create_assignment()
        quiz_session = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
        updated = TeacherDBqueries.update_quizlet_assignment_instruction(self.teacher.id, assignment.id, "Напиши て-форму")
        self.assertEqual(updated.__json__()["instruction"], "Напиши て-форму")
        saved = StudentDBqueries.get_quizlet_session(quiz_session.id, self.student.id)
        self.assertEqual(saved.instruction, updated.instruction)

    def test_retries_use_latest_instruction_without_rewriting_finished_session(self):
        assignment = self.create_assignment(instruction="Старая инструкция")
        source = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
        with DBsession.begin() as session:
            session.get(QuizletSession, source.id).is_finished = True
        TeacherDBqueries.update_quizlet_assignment_instruction(self.teacher.id, assignment.id, "Новая инструкция")
        saved = StudentDBqueries.get_quizlet_session(source.id, self.student.id)
        self.assertEqual(saved.instruction, "Старая инструкция")
        req = QuizletRetryIncorrectReq(source_session_id=source.id)
        for retry in (StudentDBqueries.retry_quizlet_all_words, StudentDBqueries.retry_quizlet_incorrect_words):
            with self.subTest(retry=retry.__name__):
                self.assertEqual(retry(self.student.id, req).instruction, "Новая инструкция")

    def test_only_owner_can_edit_writing_assignment(self):
        assignment = self.create_assignment()
        with self.assertRaises(InvalidAPIUsage):
            TeacherDBqueries.update_quizlet_assignment_instruction(self.teacher.id + 100, assignment.id, "Изменено")
        with self.assertRaises(InvalidAPIUsage):
            TeacherDBqueries.update_quizlet_assignment_instruction(self.teacher.id, assignment.id + 100, "Изменено")
        with DBsession.begin() as session:
            session.get(QuizletAssignment, assignment.id).quiz_type = "flashcards"
        with self.assertRaises(InvalidAPIUsage):
            TeacherDBqueries.update_quizlet_assignment_instruction(self.teacher.id, assignment.id, "Изменено")

    def test_blank_instruction_falls_back_to_default(self):
        assignment = self.create_assignment(instruction="   ")
        self.assertEqual(assignment.instruction, "переведи")
        updated = TeacherDBqueries.update_quizlet_assignment_instruction(self.teacher.id, assignment.id,
            QuizletAssignmentInstructionReq(instruction="  ").instruction)
        self.assertEqual(updated.instruction, "переведи")

    def test_instruction_validation(self):
        self.assertEqual(QuizletStartSessionReq(quiz_type="writing", subgroup_ids=[1]).instruction, "переведи")
        for req in (lambda: self.create_assignment(instruction="я" * 1001),
                    lambda: QuizletAssignmentInstructionReq(instruction="я" * 1001),
                    lambda: QuizletAssignmentInstructionReq(instruction=None)):
            with self.assertRaises(ValidationError):
                req()


class TestQuizletInstructionMigration(unittest.TestCase):
    def test_existing_rows_receive_default_and_downgrade_preserves_rows(self):
        migration = importlib.import_module("migrations.versions.81d6a0b24f93_quizlet_writing_instruction")
        engine = create_engine("sqlite:///:memory:")
        self.addCleanup(engine.dispose)
        with engine.begin() as connection:
            for table in ("quizlet_assignments", "quizlet_sessions"):
                connection.execute(text(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY)"))
                connection.execute(text(f"INSERT INTO {table} (id) VALUES (1)"))
            with patch.object(migration, "op", Operations(MigrationContext.configure(connection))):
                migration.upgrade()
                for table in ("quizlet_assignments", "quizlet_sessions"):
                    self.assertEqual(connection.execute(text(f"SELECT instruction FROM {table}")).scalar_one(), "переведи")
                migration.downgrade()
                for table in ("quizlet_assignments", "quizlet_sessions"):
                    self.assertEqual(connection.execute(text(f"SELECT id FROM {table}")).scalar_one(), 1)


if __name__ == "__main__":
    unittest.main()
