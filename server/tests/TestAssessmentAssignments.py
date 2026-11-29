"""Assessment access and latest attempts, using only an in-memory SQLite DB."""
import datetime
import json
import unittest
from unittest.mock import patch

from sqlalchemy import DefaultClause, MetaData, create_engine, text
from sqlalchemy.orm import sessionmaker

from server.common import DBsession
from server.handlers.teacher.assessment_handlers import get_assessment_assignments
from server.models.db_models import (Assessment, AssessmentTry, Base, Course, Lesson, NotificationTeacherToStudent,
                                     User, a_users_lessons)
from server.queries.StudentDBqueries import get_completed_tests_for_student


class TestAssessmentAssignments(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite:///:memory:")
        metadata = MetaData()
        for table in Base.metadata.sorted_tables:
            table.to_metadata(metadata)
        for table in metadata.tables.values():
            for column in table.columns:
                if column.server_default is not None and str(column.server_default.arg) == "now()":
                    column.server_default = DefaultClause(text("CURRENT_TIMESTAMP"))
        for name in ("course_id", "lesson_id", "assessment_try_id", "final_boss_try_id", "student_id", "message"):
            metadata.tables["notifications_teacher_to_student"].c[name].nullable = True
        metadata.create_all(engine)
        self.addCleanup(engine.dispose)
        db_patch = patch.object(DBsession, "session", sessionmaker(bind=engine, expire_on_commit=False), create=True)
        db_patch.start()
        self.addCleanup(db_patch.stop)
        with DBsession.begin() as session:
            session.add_all([
                User(id=1, name="Pending", nickname="pending", password="test", birthday=datetime.date(2000, 1, 1), level=0),
                User(id=2, name="Active", nickname="active", password="test", birthday=datetime.date(2000, 1, 1), level=0),
                User(id=3, name="No access", nickname="no-access", password="test", birthday=datetime.date(2000, 1, 1), level=0),
                User(id=4, name="Teacher", nickname="teacher", password="test", birthday=datetime.date(2000, 1, 1), level=1),
                Course(id=1, name="Course", difficulty="N5"),
                Lesson(id=1, name="Assigned", number=1, course_id=1),
                Lesson(id=2, name="Unassigned", number=2, course_id=1),
                Assessment(id=1, lesson_id=1, tasks='[{"name":"text","text":"secret"}]'),
                Assessment(id=2, lesson_id=2, tasks="[]"),
            ])
            session.flush()
            session.execute(a_users_lessons.insert(), [
                {"lesson_id": 1, "user_id": 1}, {"lesson_id": 1, "user_id": 2}, {"lesson_id": 1, "user_id": 4},
            ])
            session.add_all([
                AssessmentTry(id=1, base_id=1, user_id=2, try_number=1,
                              start_datetime=datetime.datetime(2026, 1, 1), end_datetime=datetime.datetime(2026, 1, 1, 1),
                              done_tasks="[]", checked_tasks='[{"cheked":true,"mistakes_count":2}]'),
                AssessmentTry(id=2, base_id=1, user_id=2, try_number=2,
                              start_datetime=datetime.datetime(2026, 1, 2), done_tasks="[]"),
                AssessmentTry(id=3, base_id=1, user_id=3, try_number=1,
                              start_datetime=datetime.datetime(2026, 1, 3), done_tasks="[]"),
            ])

    def test_only_students_with_lesson_access_and_latest_attempt(self):
        assignments = get_assessment_assignments()["assignments"]
        self.assertEqual([item["id"] for item in assignments], [1])
        targets = {item["student"]["id"]: item for item in assignments[0]["targets"]}
        self.assertEqual(set(targets), {1, 2})
        self.assertEqual(targets[1]["status"], "pending")
        self.assertIsNone(targets[1]["latest_try"])
        self.assertEqual(targets[2]["status"], "in_progress")
        self.assertEqual(targets[2]["latest_try"]["id"], 2)
        self.assertNotIn("secret", json.dumps(assignments, default=str))

    def test_completion_and_check_result(self):
        with DBsession.begin() as session:
            attempt = session.get(AssessmentTry, 2)
            attempt.end_datetime = datetime.datetime(2026, 1, 2, 1)
            attempt.checked_tasks = '[{"cheked":true,"mistakes_count":3}]'
        target = next(item for item in get_assessment_assignments()["assignments"][0]["targets"] if item["student"]["id"] == 2)
        self.assertEqual(target["status"], "completed")
        self.assertTrue(target["latest_try"]["is_checked"])
        self.assertEqual(target["latest_try"]["mistakes_count"], 3)

    def test_student_history_includes_unchecked_completion_without_notification(self):
        with DBsession.begin() as session:
            attempt = session.get(AssessmentTry, 1)
            attempt.checked_tasks = '[{"cheked":false,"mistakes_count":2}]'
        history = get_completed_tests_for_student(2)
        self.assertEqual([item["activity_try_id"] for item in history], [1])
        self.assertEqual(history[0]["lesson"], {"id": 1, "name": "Assigned"})
        self.assertIsNotNone(history[0]["activity_try"]["end_datetime"])
        self.assertEqual(history[0]["activity_try"]["mistakes_count"], 2)
        self.assertEqual(history[0]["activity_try"]["correct_answers"], 0)
        self.assertEqual(get_completed_tests_for_student(1), [])
        self.assertEqual(get_completed_tests_for_student(3), [])

    def test_revoking_access_removes_assignment_even_with_attempts(self):
        with DBsession.begin() as session:
            session.execute(a_users_lessons.delete())
        self.assertEqual(get_assessment_assignments(), {"assignments": []})

    def test_assignment_date_uses_latest_lesson_notification_for_each_student(self):
        older = datetime.datetime(2025, 12, 1, 10, 30)
        latest = datetime.datetime(2025, 12, 20, 15, 45)
        with DBsession.begin() as session:
            session.add_all([
                NotificationTeacherToStudent(lesson_id=1, student_id=1, creation_datetime=older),
                NotificationTeacherToStudent(lesson_id=1, student_id=1, creation_datetime=latest, deleted=True),
                NotificationTeacherToStudent(lesson_id=2, student_id=2, creation_datetime=latest),
            ])
        targets = {item["student"]["id"]: item for item in get_assessment_assignments()["assignments"][0]["targets"]}
        self.assertEqual(targets[1]["assigned_at"], latest)
        self.assertIsNone(targets[2]["assigned_at"])
