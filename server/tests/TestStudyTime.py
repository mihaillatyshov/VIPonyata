"""Isolated unit and SQLite integration tests; no application DB connections."""
import datetime
import importlib
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from alembic.migration import MigrationContext
from alembic.operations import Operations
from flask import Flask
from sqlalchemy import MetaData, create_engine, inspect, text

from server.common import DBsession
from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.handlers.student.study_time_handlers import save_study_activity
from server.models.db_models import (AssessmentTry, HomeworkAssignment, HomeworkAssignmentTarget, HomeworkTry,
                                     QuizletAssignmentResult, QuizletSession)
from server.models.quizlet import (QuizletAssignmentCreateReq, QuizletEndSessionReq, QuizletSaveProgressReq,
                                   QuizletStartSessionReq)
from server.handlers.teacher.notifications_handlers import _get_homework_try_metrics
from server.queries import OtherDBqueries, StudentDBqueries, TeacherDBqueries
from server.study_time import QUIZLET_IDLE_SECONDS, TEST_IDLE_SECONDS, elapsed_seconds, record_activity
from tests import TestQuizletInstruction as quizlet_fixture


class TestStudyTimeMath(unittest.TestCase):
    def setUp(self):
        self.start = datetime.datetime(2026, 11, 25, 12)
        self.attempt = SimpleNamespace(last_activity_at=None, paused_seconds=0)

    def at(self, seconds):
        return self.start + datetime.timedelta(seconds=seconds)

    def test_pause_starts_at_threshold_and_resume_excludes_the_gap(self):
        for limit in (QUIZLET_IDLE_SECONDS, TEST_IDLE_SECONDS):
            with self.subTest(limit=limit):
                attempt = SimpleNamespace(last_activity_at=None, paused_seconds=0)
                self.assertEqual(elapsed_seconds(attempt, self.start, self.at(limit - 1), limit), limit - 1)
                self.assertEqual(elapsed_seconds(attempt, self.start, self.at(3600), limit), limit)
                record_activity(attempt, self.start, self.at(3600), limit)
                self.assertEqual(elapsed_seconds(attempt, self.start, self.at(3630), limit), limit + 30)

    def test_multiple_pauses_and_duplicate_events(self):
        for offset in (30, 1800, 1830, 3500, 3500, 1800):
            record_activity(self.attempt, self.start, self.at(offset), QUIZLET_IDLE_SECONDS)
        self.assertEqual(elapsed_seconds(self.attempt, self.start, self.at(3600), QUIZLET_IDLE_SECONDS), 400)

    def test_continuous_work_and_fractional_seconds(self):
        for offset in (0.5, 60.5, 120.5, 180.5):
            record_activity(self.attempt, self.start, self.at(offset), QUIZLET_IDLE_SECONDS)
        self.assertEqual(elapsed_seconds(self.attempt, self.start, self.at(200.9), QUIZLET_IDLE_SECONDS), 200)


class TestStudyTimePersistence(unittest.TestCase):
    create_assignment = quizlet_fixture.TestQuizletInstruction.create_assignment

    def setUp(self):
        create_all = MetaData.create_all

        def create_test_schema(metadata, *args, **kwargs):
            # Match the nullable links/message from the real migrations; the legacy
            # notification ORM annotations otherwise infer NOT NULL in SQLite.
            table = metadata.tables["notifications_student_to_teacher"]
            for column in table.columns:
                if column.name == "message" or column.name.endswith("_id"):
                    column.nullable = True
            return create_all(metadata, *args, **kwargs)

        with patch.object(MetaData, "create_all", create_test_schema):
            quizlet_fixture.TestQuizletInstruction.setUp(self)

    def start_quizlet(self, quiz_type="writing"):
        attempt = StudentDBqueries.start_quizlet_session(self.student.id, QuizletStartSessionReq(
            quiz_type=quiz_type, subgroup_ids=[self.subgroup.id]))
        start = datetime.datetime.now() - datetime.timedelta(hours=1)
        with DBsession.begin() as session:
            saved = session.get(QuizletSession, attempt.id)
            saved.started_at = start
        return attempt.id, start

    def post_activity(self, kind, attempt_id, timestamps, user_id=None, sent_at=None):
        app = Flask(__name__)
        with app.test_request_context(json={"timestamps": timestamps, "sent_at": sent_at}), patch(
                "server.handlers.student.study_time_handlers.get_current_user_id",
                return_value=user_id or self.student.id):
            return save_study_activity(kind, attempt_id)

    def test_all_quizlet_modes_finalize_without_pauses_and_keep_result_on_retry(self):
        for mode in ("writing", "pair", "flashcards"):
            with self.subTest(mode=mode):
                attempt_id, start = self.start_quizlet(mode)
                events = [(start + datetime.timedelta(seconds=offset)).timestamp() for offset in (30, 1800)]
                self.post_activity("quizlet", attempt_id, events)
                self.post_activity("quizlet", attempt_id, events)  # network retry / second tab
                result = StudentDBqueries.end_quizlet_session(
                    self.student.id, attempt_id, QuizletEndSessionReq())
                self.assertEqual(result.elapsed_seconds, 270)
                self.post_activity("quizlet", attempt_id, [datetime.datetime.now().timestamp()])
                repeated = StudentDBqueries.end_quizlet_session(
                    self.student.id, attempt_id, QuizletEndSessionReq())
                self.assertEqual(repeated.elapsed_seconds, 270)

    def test_autosave_does_not_extend_active_window(self):
        attempt_id, _ = self.start_quizlet()
        StudentDBqueries.save_quizlet_progress(self.student.id, attempt_id, QuizletSaveProgressReq(queue=[]))
        saved = StudentDBqueries.get_quizlet_session(attempt_id, self.student.id)
        self.assertEqual(saved.__json__()["elapsed_seconds"], 120)
        result = StudentDBqueries.end_quizlet_session(self.student.id, attempt_id, QuizletEndSessionReq())
        self.assertEqual(result.elapsed_seconds, 120)

    def test_student_clock_does_not_need_to_match_server_clock(self):
        attempt_id, start = self.start_quizlet()
        clock_difference = 2 * 24 * 3600
        self.post_activity("quizlet", attempt_id, [
            (start + datetime.timedelta(seconds=offset)).timestamp() + clock_difference for offset in (30, 1800)],
            sent_at=datetime.datetime.now().timestamp() + clock_difference)
        result = StudentDBqueries.end_quizlet_session(self.student.id, attempt_id, QuizletEndSessionReq())
        self.assertAlmostEqual(result.elapsed_seconds, 270, delta=1)

    def test_activity_endpoint_checks_ownership_and_ignores_impossible_dates(self):
        attempt_id, start = self.start_quizlet()
        with self.assertRaises(InvalidAPIUsage) as error:
            self.post_activity("quizlet", attempt_id, [start.timestamp()], self.teacher.id)
        self.assertEqual(error.exception.status_code, 404)
        self.post_activity("quizlet", attempt_id, [0, (datetime.datetime.now() + datetime.timedelta(days=10)).timestamp()])
        self.assertIsNone(StudentDBqueries.get_quizlet_session(attempt_id, self.student.id).last_activity_at)

    def test_quizlet_assignment_result_stores_active_duration(self):
        assignment = TeacherDBqueries.create_quizlet_assignment(self.teacher.id, QuizletAssignmentCreateReq(
            title="Pairs", quiz_type="pair", subgroup_ids=[self.subgroup.id], student_ids=[self.student.id]))
        attempt = StudentDBqueries.start_quizlet_assignment_session(self.student.id, assignment.id)
        start = datetime.datetime.now() - datetime.timedelta(hours=1)
        with DBsession.begin() as session:
            session.get(QuizletSession, attempt.id).started_at = start
        self.post_activity("quizlet", attempt.id, [
            (start + datetime.timedelta(seconds=offset)).timestamp() for offset in (30, 1800)])
        word = StudentDBqueries.get_quizlet_session_words(attempt.id)[0]
        StudentDBqueries.mark_quizlet_pair_attempt(self.student.id, attempt.id, word.id, word.id)
        StudentDBqueries.end_quizlet_session(self.student.id, attempt.id, QuizletEndSessionReq())
        with DBsession.begin() as session:
            result = session.query(QuizletAssignmentResult).filter_by(assignment_id=assignment.id).one()
            self.assertEqual(result.elapsed_seconds, 270)

    def test_homework_finalization_and_statistics_exclude_pauses(self):
        start = datetime.datetime.now() - datetime.timedelta(hours=1)
        with DBsession.begin() as session:
            assignment = HomeworkAssignment(title="Test", created_by_id=self.teacher.id)
            session.add(assignment)
            session.flush()
            target = HomeworkAssignmentTarget(assignment_id=assignment.id, student_id=self.student.id,
                                               status=HomeworkAssignmentTarget.Status.PENDING)
            session.add(target)
            session.flush()
            attempt = HomeworkTry(assignment_id=assignment.id, target_id=target.id, student_id=self.student.id,
                                  start_datetime=start, done_tasks="[]", checked_tasks="[]")
            session.add(attempt)
            session.flush()
            attempt_id, assignment_id = attempt.id, assignment.id
        self.post_activity("homework", attempt_id, [(start + datetime.timedelta(seconds=1800)).timestamp()])
        # Reloading/saving answers is not activity.
        StudentDBqueries.save_homework_assignment_progress(self.student.id, assignment_id, [])
        result = StudentDBqueries.end_homework_assignment(self.student.id, assignment_id, [])
        self.assertEqual(result.elapsed_seconds, 1800)
        self.assertEqual(result.__json__()["elapsed_seconds"], 1800)
        self.assertEqual(_get_homework_try_metrics(result)["elapsed_seconds"], 1800)
        result.elapsed_seconds = None  # Results completed before the migration keep their old duration.
        self.assertGreaterEqual(_get_homework_try_metrics(result)["elapsed_seconds"], 3600)

    def test_assessment_timer_finalization_and_notification_queries_use_active_duration(self):
        start = datetime.datetime.now() - datetime.timedelta(hours=1)
        with DBsession.begin() as session:
            attempt = AssessmentTry(base_id=1, user_id=self.student.id, try_number=1,
                                    start_datetime=start, done_tasks="[]", checked_tasks="[]")
            session.add(attempt)
            session.flush()
            attempt_id = attempt.id
        self.post_activity("assessment", attempt_id, [(start + datetime.timedelta(seconds=1800)).timestamp()])
        # Notifications are outside this test's scope; inspect duration before their dispatch.
        with patch.object(StudentDBqueries, "add_assessment_notification"), patch.object(
                OtherDBqueries.TAH.AssessmentHandlers, "is_try_checked", return_value=False):
            OtherDBqueries.update_activity_try_end_time(attempt_id, start + datetime.timedelta(hours=1), AssessmentTry)
        saved = OtherDBqueries.get_activity_try_by_id(attempt_id, AssessmentTry)
        self.assertEqual(saved.elapsed_seconds, 1800)
        self.assertEqual(saved.end_datetime, start + datetime.timedelta(hours=1))
        self.assertEqual(StudentDBqueries.AssessmentQueries.get_done_try_for_notifications_by_id(
            attempt_id, self.student.id)["elapsed_seconds"], 1800)
        self.assertEqual(TeacherDBqueries.AssessmentQueries.get_try_for_notifications_by_id(
            attempt_id)["elapsed_seconds"], 1800)


class TestStudyTimeMigration(unittest.TestCase):
    def test_upgrade_and_downgrade_preserve_existing_results(self):
        migration = importlib.import_module("migrations.versions.a10c9e42d672_study_inactivity_time")
        engine = create_engine("sqlite:///:memory:")
        self.addCleanup(engine.dispose)
        with engine.begin() as connection:
            for table in (*migration.TEST_TABLES, "quizlet_sessions"):
                extra = ", elapsed_seconds INTEGER NOT NULL" if table == "quizlet_sessions" else ""
                connection.execute(text(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY{extra})"))
            connection.execute(text("INSERT INTO assessment_tries (id) VALUES (1)"))
            connection.execute(text("INSERT INTO quizlet_sessions (id, elapsed_seconds) VALUES (1, 3600)"))
            with patch.object(migration, "op", Operations(MigrationContext.configure(connection))):
                migration.upgrade()
                self.assertEqual(connection.execute(text(
                    "SELECT paused_seconds, elapsed_seconds FROM assessment_tries")).one(), (0, None))
                self.assertEqual(connection.scalar(text("SELECT elapsed_seconds FROM quizlet_sessions")), 3600)
                migration.downgrade()
                self.assertEqual([column["name"] for column in inspect(connection).get_columns("assessment_tries")], ["id"])


if __name__ == "__main__":
    unittest.main()
