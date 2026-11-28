import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.schema import CreateTable

from server.common import DBsession
from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.models.db_models import QuizletSession, QuizletSessionIncorrectWord, QuizletSessionWord
from server.models.quizlet import QuizletRetryIncorrectReq
from server.queries.StudentDBqueries import get_quizlet_session, get_quizlet_session_mistakes, retry_quizlet_incorrect_words


class TestQuizletMistakes(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        # Only these tables are needed. Adapt PostgreSQL's timestamp default for SQLite.
        with self.engine.begin() as connection:
            for model in (QuizletSession, QuizletSessionWord, QuizletSessionIncorrectWord):
                ddl = str(CreateTable(model.__table__).compile(self.engine)).replace("now()", "CURRENT_TIMESTAMP")
                connection.exec_driver_sql(ddl)
        self.sessions = sessionmaker(bind=self.engine, expire_on_commit=False)
        self.db_patch = patch.object(DBsession, "begin", side_effect=self.sessions.begin)
        self.db_patch.start()
        self.addCleanup(self.engine.dispose)
        self.addCleanup(self.db_patch.stop)

        with self.sessions.begin() as session:
            completed = QuizletSession(user_id=10, quiz_type="pair", translation_direction="jp_to_ru",
                                       total_words=3, is_finished=True)
            other = QuizletSession(user_id=20, quiz_type="writing", translation_direction="ru_to_jp",
                                   total_words=1, is_finished=True)
            active = QuizletSession(user_id=10, quiz_type="flashcards", translation_direction="jp_to_ru",
                                    total_words=1, is_finished=False)
            empty = QuizletSession(user_id=10, quiz_type="pair", translation_direction="jp_to_ru",
                                   total_words=0, is_finished=True)
            session.add_all([completed, other, active, empty])
            session.flush()
            self.completed_id, self.other_id = completed.id, other.id
            self.active_id, self.empty_id = active.id, empty.id
            for quiz_session, count, correct, skipped in (
                (completed, 3, True, False),  # Later correct answers must not erase earlier errors.
                (completed, 0, True, False),
                (completed, 0, False, True),
                (other, 1, False, False),
            ):
                word = QuizletSessionWord(session_id=quiz_session.id, source_type="shared", source_word_id=1,
                                          char_jp="食べる", word_jp="たべる", ru="есть",
                                          incorrect_attempts=count, correct_attempts=int(correct),
                                          is_correct=correct, is_skipped=skipped)
                session.add(word)
                session.flush()
                if count:
                    session.add(QuizletSessionIncorrectWord(session_id=quiz_session.id, session_word_id=word.id))

    def test_errors_once_including_words_later_answered_correctly(self):
        words = get_quizlet_session_mistakes(self.completed_id, 10)
        self.assertEqual(len(words), 1)
        self.assertEqual({key: words[0][key] for key in ("char_jp", "word_jp", "ru")},
                         {"char_jp": "食べる", "word_jp": "たべる", "ru": "есть"})

    def test_teacher_can_read_finished_session(self):
        self.assertEqual(len(get_quizlet_session_mistakes(self.other_id, None)), 1)

    def test_session_details_allow_teacher_and_preserve_student_ownership(self):
        self.assertEqual(get_quizlet_session(self.other_id, None).user_id, 20)
        self.assertEqual(get_quizlet_session(self.completed_id, 10).user_id, 10)
        with self.assertRaises(InvalidAPIUsage) as error:
            get_quizlet_session(self.other_id, 10)
        self.assertEqual(error.exception.status_code, 404)

    def test_teacher_results_include_all_words_and_reject_unfinished_sessions(self):
        from server.handlers.teacher.quizlet_handlers import get_quizlet_session as get_results

        results = get_results(self.completed_id)
        self.assertEqual(len(results["words"]), 3)
        self.assertEqual(results["words"][0].incorrect_attempts, 3)
        with self.assertRaises(InvalidAPIUsage) as error:
            get_results(self.active_id)
        self.assertEqual(error.exception.status_code, 400)

    def test_history_exposes_results_only_for_finished_quizlet_sessions(self):
        from server.handlers.teacher.history_handlers import _HistoryItemsBuilder

        builder = _HistoryItemsBuilder.__new__(_HistoryItemsBuilder)
        builder.students_by_id = {10: {"id": 10}}
        builder.quizlet_assignment_titles = {}
        builder.quizlet_topic_titles = {}
        for session_id, expected in ((self.completed_id, self.completed_id), (self.active_id, None)):
            with self.subTest(session_id=session_id):
                item = builder._quizlet_session(get_quizlet_session(session_id, None))
                self.assertEqual(item["session_id"], expected)

    def test_student_cannot_read_another_students_session(self):
        with self.assertRaises(InvalidAPIUsage) as error:
            get_quizlet_session_mistakes(self.other_id, 10)
        self.assertEqual(error.exception.status_code, 404)

    def test_unfinished_session_is_rejected(self):
        with self.assertRaises(InvalidAPIUsage) as error:
            get_quizlet_session_mistakes(self.active_id, 10)
        self.assertEqual(error.exception.status_code, 400)

    def test_missing_session_is_rejected(self):
        with self.assertRaises(InvalidAPIUsage) as error:
            get_quizlet_session_mistakes(99999, None)
        self.assertEqual(error.exception.status_code, 404)

    def test_session_without_errors_returns_empty_list(self):
        self.assertEqual(get_quizlet_session_mistakes(self.empty_id, 10), [])

    def test_retry_remaining_excludes_errors_even_if_later_corrected(self):
        for only_unanswered, expected_count in ((True, 1), (False, 2)):
            with self.subTest(only_unanswered=only_unanswered):
                retry = retry_quizlet_incorrect_words(
                    10, QuizletRetryIncorrectReq(source_session_id=self.completed_id,
                                                only_unanswered=only_unanswered))
                self.assertEqual(retry.total_words, expected_count)
                with self.sessions.begin() as session:
                    words = session.scalars(select(QuizletSessionWord).where(
                        QuizletSessionWord.session_id == retry.id)).all()
                    self.assertEqual(len(words), expected_count)
                    self.assertTrue(all(word.correct_attempts == word.incorrect_attempts == 0 for word in words))

    def test_retry_remaining_checks_session_ownership(self):
        with self.assertRaises(InvalidAPIUsage) as error:
            retry_quizlet_incorrect_words(
                10, QuizletRetryIncorrectReq(source_session_id=self.other_id, only_unanswered=True))
        self.assertEqual(error.exception.status_code, 404)

    def test_retry_remaining_rejects_empty_selection(self):
        with self.assertRaises(InvalidAPIUsage) as error:
            retry_quizlet_incorrect_words(
                10, QuizletRetryIncorrectReq(source_session_id=self.empty_id, only_unanswered=True))
        self.assertEqual(error.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
