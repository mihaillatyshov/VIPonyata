"""Writing prompt persistence and filtering against isolated SQLite."""
import importlib
import unittest

from alembic.migration import MigrationContext
from alembic.operations import Operations
from pydantic import ValidationError
from sqlalchemy import create_engine, text

from tests import TestQuizletInstruction as fixtures
from server.common import DBsession
from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.models.db_models import QuizletDictionary
from server.models.quizlet import (QuizletAssignmentCreateReq, QuizletRetryIncorrectReq,
                                  QuizletStartSessionReq, QuizletWritingAnswerReq)
from server.queries import StudentDBqueries, TeacherDBqueries
from server.quizlet_writing import is_writing_word_eligible


class TestQuizletWritingModes(unittest.TestCase):
    setUp = fixtures.TestQuizletInstruction.setUp

    def test_assignment_variant_reaches_session_resume_and_retries(self):
        for mode in ("translation_kana", "kanji_kana"):
            with self.subTest(mode=mode):
                assignment = TeacherDBqueries.create_quizlet_assignment(self.teacher.id, QuizletAssignmentCreateReq(
                    title="Writing", quiz_type="writing", writing_mode=mode, subgroup_ids=[self.subgroup.id],
                    student_ids=[self.student.id]))
                self.assertEqual(assignment.__json__()["writing_mode"], mode)
                training = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
                self.assertEqual(training.__json__()["writing_mode"], mode)
                resumed = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
                self.assertEqual(resumed.id, training.id)
                self.assertEqual(resumed.writing_mode, mode)
                word = StudentDBqueries.get_quizlet_session_words(training.id)[0]
                result = StudentDBqueries.mark_quizlet_writing_answer(self.student.id, training.id,
                    QuizletWritingAnswerReq(session_word_id=word.id, answer="wrong"))
                self.assertFalse(result["is_correct"])
                for retry_fn in (StudentDBqueries.retry_quizlet_incorrect_words, StudentDBqueries.retry_quizlet_all_words):
                    retry = retry_fn(self.student.id, QuizletRetryIncorrectReq(source_session_id=training.id))
                    self.assertEqual(retry.writing_mode, mode)
                correct = StudentDBqueries.mark_quizlet_writing_answer(self.student.id, training.id,
                    QuizletWritingAnswerReq(session_word_id=word.id, answer=word.word_jp))
                self.assertTrue(correct["is_correct"])

    def test_setup_variant_survives_fetch_and_retry(self):
        for mode in ("translation_kana", "kanji_kana"):
            training = StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
                quiz_type="writing", writing_mode=mode, subgroup_ids=[self.subgroup.id], show_hints=True))
            saved = StudentDBqueries.get_quizlet_session(training.id, self.student.id)
            self.assertEqual(saved.writing_mode, mode)
            self.assertFalse(saved.show_hints)
            retry = StudentDBqueries.retry_quizlet_all_words(self.student.id,
                QuizletRetryIncorrectReq(source_session_id=training.id))
            self.assertEqual(retry.writing_mode, mode)

    def test_kanji_variant_filters_words_before_count_validation(self):
        with DBsession.begin() as session:
            session.query(QuizletDictionary).first().char_jp = None
        with self.assertRaises(InvalidAPIUsage):
            StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
                quiz_type="writing", writing_mode="kanji_kana", subgroup_ids=[self.subgroup.id]))
        with self.assertRaises(InvalidAPIUsage):
            TeacherDBqueries.create_quizlet_assignment(self.teacher.id, QuizletAssignmentCreateReq(
                title="Writing", quiz_type="writing", writing_mode="kanji_kana", subgroup_ids=[self.subgroup.id],
                student_ids=[self.student.id]))
        legacy = StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
            quiz_type="writing", subgroup_ids=[self.subgroup.id]))
        self.assertEqual(legacy.writing_mode, "translation_kana")
        self.assertEqual(legacy.total_words, 2)

    def test_validation_and_eligibility(self):
        self.assertTrue(is_writing_word_eligible("translation_kana", None, "\u30cd\u30b3", "cat"))
        self.assertFalse(is_writing_word_eligible("kanji_kana", None, "\u306d\u3053", "cat"))
        self.assertTrue(is_writing_word_eligible("kanji_kana", "\u732b", "\u306d\u3053", ""))
        self.assertFalse(is_writing_word_eligible("kanji_kana", "\u306d\u3053", "\u306d\u3053", "cat"))
        self.assertFalse(is_writing_word_eligible("kanji_kana", "\u732b", "\u732b", "cat"))
        for request in (QuizletStartSessionReq, QuizletAssignmentCreateReq):
            with self.assertRaises(ValidationError):
                request(quiz_type="writing", writing_mode="invalid", subgroup_ids=[1], title="Writing", student_ids=[1])

    def test_migration_preserves_existing_records(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        migration = importlib.import_module("migrations.versions.9e71b2c4a603_quizlet_writing_mode")
        with engine.begin() as connection:
            for table in ("quizlet_sessions", "quizlet_assignments"):
                connection.execute(text(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY)"))
                connection.execute(text(f"INSERT INTO {table} (id) VALUES (1)"))
            with Operations.context(MigrationContext.configure(connection)):
                migration.upgrade()
                for table in ("quizlet_sessions", "quizlet_assignments"):
                    self.assertEqual(connection.execute(text(f"SELECT writing_mode FROM {table}")).scalar(),
                                     "translation_kana")
                migration.downgrade()
                for table in ("quizlet_sessions", "quizlet_assignments"):
                    self.assertEqual(connection.execute(text(f"SELECT id FROM {table}")).scalar(), 1)
