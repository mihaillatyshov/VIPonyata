"""Quizlet handwriting integration against isolated SQLite (no application DB)."""
import importlib
import json
import unittest

from alembic.migration import MigrationContext
from alembic.operations import Operations
from pydantic import ValidationError
from sqlalchemy import create_engine, text

from tests import TestQuizletInstruction as fixtures
from server.common import DBsession
from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.models.db_models import QuizletDictionary, UserQuizletLesson, UserQuizletSubgroup, UserQuizletWord
from server.models.quizlet import (QuizletAssignmentCreateReq, QuizletEndSessionReq, QuizletRetryIncorrectReq,
                                  QuizletStartSessionReq, QuizletWritingAnswerReq)
from server.queries import StudentDBqueries, TeacherDBqueries
from server.quizlet_drawing import drawing_fields, is_drawing_word_eligible


class TestQuizletDrawing(unittest.TestCase):
    setUp = fixtures.TestQuizletInstruction.setUp

    def test_all_modes_assignment_resume_answers_results_and_retries(self):
        for mode in ("kanji_kana", "kana_translation", "kanji_translation"):
            with self.subTest(mode=mode):
                assignment = TeacherDBqueries.create_quizlet_assignment(self.teacher.id, QuizletAssignmentCreateReq(
                    title="Нарисуй", quiz_type="drawing", drawing_mode=mode, subgroup_ids=[self.subgroup.id],
                    student_ids=[self.student.id], show_hints=True))
                self.assertEqual(assignment.__json__()["drawing_mode"], mode)
                training = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
                self.assertEqual(training.__json__()["drawing_mode"], mode)
                self.assertFalse(training.show_hints)
                resumed = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
                self.assertEqual(resumed.id, training.id)
                words = StudentDBqueries.get_quizlet_session_words(training.id)
                first = next(word for word in words if word.id == json.loads(training.queue_state)[0])
                wrong = first.word_jp if mode != "kana_translation" else first.char_jp
                result = StudentDBqueries.mark_quizlet_writing_answer(self.student.id, training.id,
                    QuizletWritingAnswerReq(session_word_id=first.id, answer=wrong))
                self.assertFalse(result["is_correct"])
                expected, _ = drawing_fields(mode, first.char_jp, first.word_jp, first.ru)
                self.assertEqual(result["word_jp"], expected)
                self.assertIsNone(result["char_jp"])
                retry = StudentDBqueries.retry_quizlet_incorrect_words(self.student.id,
                    QuizletRetryIncorrectReq(source_session_id=training.id))
                self.assertEqual(retry.drawing_mode, mode)
                self.assertTrue(all(w.writing_answer is None for w in StudentDBqueries.get_quizlet_session_words(retry.id)))
                # Correction uses the same server comparison, preserving the first answer in results.
                for word in words:
                    answer, _ = drawing_fields(mode, word.char_jp, word.word_jp, word.ru)
                    result = StudentDBqueries.mark_quizlet_writing_answer(self.student.id, training.id,
                        QuizletWritingAnswerReq(session_word_id=word.id, answer=answer))
                    self.assertTrue(result["is_correct"])
                saved = next(w for w in StudentDBqueries.get_quizlet_session_words(training.id) if w.id == first.id)
                self.assertEqual(saved.writing_answer, wrong)
                StudentDBqueries.end_quizlet_session(self.student.id, training.id, QuizletEndSessionReq())
                all_retry = StudentDBqueries.retry_quizlet_all_words(self.student.id,
                    QuizletRetryIncorrectReq(source_session_id=training.id))
                self.assertEqual(all_retry.drawing_mode, mode)

    def test_self_training_filters_missing_fields_and_allows_one_word(self):
        with DBsession.begin() as session:
            words = session.query(QuizletDictionary).all()
            words[0].char_jp = None
        training = StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
            quiz_type="drawing", drawing_mode="kanji_kana", subgroup_ids=[self.subgroup.id], max_words=1))
        self.assertEqual(training.total_words, 1)
        self.assertEqual(len(StudentDBqueries.get_quizlet_session_words(training.id)), 1)
        retry = StudentDBqueries.retry_quizlet_all_words(self.student.id,
            QuizletRetryIncorrectReq(source_session_id=training.id))
        self.assertEqual(retry.drawing_mode, "kanji_kana")
        with self.assertRaises(InvalidAPIUsage):
            StudentDBqueries.mark_quizlet_writing_answer(self.student.id + 1000, training.id,
                QuizletWritingAnswerReq(session_word_id=json.loads(training.queue_state)[0], answer="買う"))

    def test_empty_selection_is_rejected_for_teacher_and_student(self):
        with DBsession.begin() as session:
            for word in session.query(QuizletDictionary).all():
                word.char_jp = None
        with self.assertRaises(InvalidAPIUsage):
            StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
                quiz_type="drawing", subgroup_ids=[self.subgroup.id]))
        with self.assertRaises(InvalidAPIUsage):
            TeacherDBqueries.create_quizlet_assignment(self.teacher.id, QuizletAssignmentCreateReq(
                title="Нарисуй", quiz_type="drawing", subgroup_ids=[self.subgroup.id], student_ids=[self.student.id]))

    def test_personal_dictionary_can_be_assigned_and_trained_independently(self):
        with DBsession.begin() as session:
            lesson = UserQuizletLesson(title="Мой словарь", user_id=self.student.id)
            session.add(lesson)
            session.flush()
            topic = UserQuizletSubgroup(title="Животные", lesson_id=lesson.id)
            session.add(topic)
            session.flush()
            session.add(UserQuizletWord(subgroup_id=topic.id, char_jp="猫", word_jp="ねこ", ru="кошка"))
        own = StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
            quiz_type="drawing", drawing_mode="kanji_translation", user_subgroup_ids=[topic.id]))
        self.assertEqual(own.total_words, 1)
        assignment = TeacherDBqueries.create_quizlet_assignment(self.teacher.id, QuizletAssignmentCreateReq(
            title="Личный словарь", quiz_type="drawing", drawing_mode="kana_translation",
            personal_targets=[{"student_id": self.student.id, "subgroup_ids": [topic.id]}],
            student_ids=[self.student.id]))
        training = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
        self.assertEqual(training.drawing_mode, "kana_translation")
        self.assertEqual(training.total_words, 1)
        word = StudentDBqueries.get_quizlet_session_words(training.id)[0]
        self.assertEqual(word.char_jp, "猫")
        result = StudentDBqueries.mark_quizlet_writing_answer(self.student.id, training.id,
            QuizletWritingAnswerReq(session_word_id=word.id, answer="ねこ"))
        self.assertTrue(result["is_correct"])

    def test_modes_and_field_selection(self):
        self.assertEqual(drawing_fields("kanji_kana", "猫", "ねこ", "кошка"), ("猫", "ねこ"))
        self.assertEqual(drawing_fields("kana_translation", "猫", "ねこ", "кошка"), ("ねこ", "кошка"))
        self.assertEqual(drawing_fields("kanji_translation", "猫", "ねこ", "кошка"), ("猫", "кошка"))
        self.assertFalse(is_drawing_word_eligible("kanji_kana", "ねこ", "ねこ", "кошка"))
        self.assertFalse(is_drawing_word_eligible("kana_translation", "猫", "猫", "кошка"))
        self.assertFalse(is_drawing_word_eligible("kanji_translation", "猫", "ねこ", " "))
        with self.assertRaises(ValidationError):
            QuizletStartSessionReq(quiz_type="drawing", drawing_mode="invalid", subgroup_ids=[1])

    def test_migration_preserves_old_rows(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        migration = importlib.import_module("migrations.versions.6dc49a82f103_quizlet_drawing")
        with engine.begin() as connection:
            for table in ("quizlet_sessions", "quizlet_assignments"):
                connection.execute(text(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY)"))
                connection.execute(text(f"INSERT INTO {table} (id) VALUES (1)"))
            with Operations.context(MigrationContext.configure(connection)):
                migration.upgrade()
                for table in ("quizlet_sessions", "quizlet_assignments"):
                    self.assertEqual(connection.execute(text(f"SELECT drawing_mode FROM {table}")).scalar(), "kanji_kana")
                migration.downgrade()
                for table in ("quizlet_sessions", "quizlet_assignments"):
                    self.assertEqual(connection.execute(text(f"SELECT id FROM {table}")).scalar(), 1)
