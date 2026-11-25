"""Student hub history and retry selection, using an isolated SQLite database."""
import datetime
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.schema import CreateTable

from server.common import DBsession
from server.models.db_models import (HomeworkAssignment, HomeworkAssignmentTarget, HomeworkAssignmentTask, HomeworkTry,
                                     QuizletAssignment, QuizletAssignmentResult, QuizletAssignmentTarget, QuizletSession)
from server.queries.StudentDBqueries import get_homework_assignments_for_student, start_quizlet_assignment_session


class TestAssignmentsHub(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        with engine.begin() as connection:
            for model in (HomeworkAssignment, HomeworkAssignmentTarget, HomeworkAssignmentTask, HomeworkTry,
                          QuizletAssignment, QuizletAssignmentResult, QuizletAssignmentTarget, QuizletSession):
                ddl = str(CreateTable(model.__table__).compile(engine)).replace("now()", "CURRENT_TIMESTAMP")
                connection.exec_driver_sql(ddl)
        self.sessions = sessionmaker(bind=engine, expire_on_commit=False)
        db_patch = patch.object(DBsession, "begin", side_effect=self.sessions.begin)
        db_patch.start()
        self.addCleanup(engine.dispose)
        self.addCleanup(db_patch.stop)

    def test_active_quizlet_retry_opens_before_original_result(self):
        with self.sessions.begin() as session:
            session.add(QuizletAssignment(id=1, title="Words", quiz_type="pair", translation_direction="jp_to_ru",
                                         created_by_id=20))
            session.add(QuizletAssignmentTarget(assignment_id=1, student_id=10, status="completed"))
            original = QuizletSession(id=1, user_id=10, assignment_id=1, quiz_type="pair",
                                      translation_direction="jp_to_ru", total_words=3, is_finished=True)
            retry = QuizletSession(id=2, user_id=10, assignment_id=1, quiz_type="pair",
                                   translation_direction="jp_to_ru", total_words=3, is_finished=False)
            session.add_all([original, retry])
            session.add(QuizletAssignmentResult(assignment_id=1, student_id=10, session_id=1, total_words=3,
                                               correct_answers=3, incorrect_answers=0, skipped_words=0,
                                               elapsed_seconds=60))
        self.assertEqual(start_quizlet_assignment_session(10, 1).id, 2)
        with self.sessions.begin() as session:
            session.get(QuizletSession, 2).is_finished = True
        self.assertEqual(start_quizlet_assignment_session(10, 1).id, 1)

    def test_homework_history_is_scoped_to_student_and_includes_attempt_id(self):
        with self.sessions.begin() as session:
            session.add(HomeworkAssignment(id=1, title="Tasks", created_by_id=20))
            session.add_all([
                HomeworkAssignmentTarget(id=1, assignment_id=1, student_id=10),
                HomeworkAssignmentTarget(id=2, assignment_id=1, student_id=11),
            ])
            for attempt_id in (1, 2):
                session.add(HomeworkTry(id=attempt_id, assignment_id=1, target_id=attempt_id,
                                        student_id=9 + attempt_id, start_datetime=datetime.datetime(2026, 11, 20),
                                        end_datetime=datetime.datetime(2026, 11, 20, 0, 1),
                                        done_tasks="[]", checked_tasks="[]"))
        records = get_homework_assignments_for_student(10)
        self.assertEqual(len(records), 1)
        self.assertEqual([attempt["id"] for attempt in records[0]["tries"]], [1])
        self.assertEqual(records[0]["try"]["id"], 1)
        self.assertIsNone(records[0]["active_try_id"])


if __name__ == "__main__":
    unittest.main()
