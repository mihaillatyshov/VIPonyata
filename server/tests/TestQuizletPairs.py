"""Pair configuration persistence and filtering using isolated SQLite."""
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
from server.models.quizlet import QuizletAssignmentCreateReq, QuizletRetryIncorrectReq, QuizletStartSessionReq
from server.queries import StudentDBqueries, TeacherDBqueries
from server.quizlet_pair import is_pair_word_eligible


class TestQuizletPairs(unittest.TestCase):
    setUp = fixtures.TestQuizletInstruction.setUp

    def test_teacher_modes_reach_student_sessions_and_retries(self):
        for mode in ("kana_translation", "kanji_translation", "kanji_kana"):
            with self.subTest(mode=mode):
                assignment = TeacherDBqueries.create_quizlet_assignment(self.teacher.id, QuizletAssignmentCreateReq(
                    title="Pairs", quiz_type="pair", pair_mode=mode, subgroup_ids=[self.subgroup.id],
                    student_ids=[self.student.id], show_hints=True))
                self.assertEqual(assignment.__json__()["pair_mode"], mode)
                self.assertEqual(assignment.show_hints, mode == "kanji_translation")
                training = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
                self.assertEqual(training.pair_mode, mode)
                self.assertEqual(training.total_words, 2)
                resumed = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
                self.assertEqual(resumed.id, training.id)
                retry = StudentDBqueries.retry_quizlet_all_words(self.student.id,
                    QuizletRetryIncorrectReq(source_session_id=training.id))
                self.assertEqual(retry.pair_mode, mode)

    def test_teacher_rejects_insufficient_eligible_words(self):
        with DBsession.begin() as session:
            session.query(QuizletDictionary).first().char_jp = None
        with self.assertRaises(InvalidAPIUsage):
            TeacherDBqueries.create_quizlet_assignment(self.teacher.id, QuizletAssignmentCreateReq(
                title="Pairs", quiz_type="pair", pair_mode="kanji_kana", subgroup_ids=[self.subgroup.id],
                student_ids=[self.student.id]))

    def test_modes_survive_resume_and_both_retries(self):
        for mode in ("kana_translation", "kanji_translation", "kanji_kana"):
            with self.subTest(mode=mode):
                training = StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
                    quiz_type="pair", pair_mode=mode, subgroup_ids=[self.subgroup.id], show_hints=True))
                saved = StudentDBqueries.get_quizlet_session(training.id, self.student.id)
                self.assertEqual(saved.__json__()["pair_mode"], mode)
                self.assertEqual(saved.show_hints, mode == "kanji_translation")
                words = StudentDBqueries.get_quizlet_session_words(training.id)
                self.assertFalse(StudentDBqueries.mark_quizlet_pair_attempt(
                    self.student.id, training.id, words[0].id, words[1].id))
                for retry_fn in (StudentDBqueries.retry_quizlet_incorrect_words,
                                 StudentDBqueries.retry_quizlet_all_words):
                    retry = retry_fn(self.student.id, QuizletRetryIncorrectReq(source_session_id=training.id))
                    self.assertEqual(retry.pair_mode, mode)
                for word in words:
                    self.assertTrue(StudentDBqueries.mark_quizlet_pair_attempt(
                        self.student.id, training.id, word.id, word.id))

    def test_missing_fields_are_filtered_before_minimum_count_validation(self):
        with DBsession.begin() as session:
            session.query(QuizletDictionary).first().char_jp = None
        for mode in ("kanji_translation", "kanji_kana"):
            with self.assertRaises(InvalidAPIUsage):
                StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
                    quiz_type="pair", pair_mode=mode, subgroup_ids=[self.subgroup.id]))
        training = StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
            quiz_type="pair", pair_mode="kana_translation", subgroup_ids=[self.subgroup.id]))
        self.assertEqual(training.total_words, 2)
        legacy = StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
            quiz_type="pair", subgroup_ids=[self.subgroup.id]))
        self.assertIsNone(legacy.pair_mode)

    def test_field_eligibility_and_validation(self):
        self.assertTrue(is_pair_word_eligible("kanji_kana", "猫", "ねこ", ""))
        self.assertTrue(is_pair_word_eligible("kana_translation", None, "ねこ", "кошка"))
        self.assertFalse(is_pair_word_eligible("kanji_translation", "ねこ", "ねこ", "кошка"))
        self.assertFalse(is_pair_word_eligible("kanji_kana", "猫", "猫", "кошка"))
        self.assertFalse(is_pair_word_eligible("kana_translation", "猫", "ねこ", " "))
        with self.assertRaises(ValidationError):
            QuizletStartSessionReq(quiz_type="pair", pair_mode="invalid", subgroup_ids=[1])

    def test_migration_keeps_existing_sessions(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        migration = importlib.import_module("migrations.versions.f3b7c2d901a4_quizlet_pair_mode")
        with engine.begin() as connection:
            connection.execute(text("CREATE TABLE quizlet_sessions (id INTEGER PRIMARY KEY)"))
            connection.execute(text("INSERT INTO quizlet_sessions (id) VALUES (1)"))
            with Operations.context(MigrationContext.configure(connection)):
                migration.upgrade()
                self.assertEqual(connection.execute(text("SELECT id, pair_mode FROM quizlet_sessions")).one(), (1, None))
                migration.downgrade()
