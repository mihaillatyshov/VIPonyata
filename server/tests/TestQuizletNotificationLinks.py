"""Notification dictionary metadata; database calls are mocked."""
import unittest
from datetime import datetime
from types import SimpleNamespace as NS
from unittest.mock import MagicMock, patch

from server.queries import NotificationsDBqueries as queries
from server.handlers.teacher import notifications_handlers as handlers


class TestQuizletNotificationLinks(unittest.TestCase):
    def test_selected_topics_keep_distinct_shared_and_personal_links_with_same_title(self):
        training = NS(id=5, user_id=9, assignment_id=None,
                      get_subgroup_ids=lambda: [1, 2, 404], get_user_subgroup_ids=lambda: [1])
        db = MagicMock()
        db.scalars.side_effect = [[NS(id=1, title="Same", sort=2), NS(id=2, title="Other", sort=1)],
                                  [NS(id=1, title="Same", sort=0)]]
        with patch.object(queries.DBsession, "begin") as begin:
            begin.return_value.__enter__.return_value = db
            topics = queries.get_quizlet_sessions_topics([training])[5]
        self.assertEqual(topics, [
            {"id": 2, "title": "Other", "student_id": None},
            {"id": 1, "title": "Same", "student_id": None},
            {"id": 1, "title": "Same", "student_id": 9},
        ])

    def test_assignment_fallback_uses_only_the_students_personal_topics(self):
        training = NS(id=5, user_id=9, assignment_id=8,
                      get_subgroup_ids=lambda: [], get_user_subgroup_ids=lambda: [])
        db = MagicMock()
        db.execute.return_value.all.side_effect = [
            [(8, NS(id=1, title="Shared"))], [(77, 8, 9)], [(77, NS(id=2, title="Personal"))],
        ]
        with patch.object(queries.DBsession, "begin") as begin:
            begin.return_value.__enter__.return_value = db
            topics = queries.get_quizlet_sessions_topics([training])[5]
        self.assertEqual(topics, [{"id": 1, "title": "Shared", "student_id": None},
                                  {"id": 2, "title": "Personal", "student_id": 9}])

    def test_completion_and_retry_notifications_include_their_session_dictionaries(self):
        student = NS(__json__=lambda: {"id": 9})
        training = NS(id=5, user_id=9, assignment_id=8, started_at=datetime(2026, 12, 12),
                      ended_at=datetime(2026, 12, 12), incorrect_answers=1, correct_answers=4,
                      skipped_words=0, elapsed_seconds=30, total_words=5, quiz_type="writing",
                      pair_mode=None, writing_mode=None, drawing_mode=None, translation_direction="ru_to_jp")
        result = NS(id=4, session_id=5, completed_at=training.ended_at, elapsed_seconds=30,
                    incorrect_answers=1, correct_answers=4, skipped_words=0, total_words=5)
        assignment = NS(id=8, title="Assignment", quiz_type="writing", pair_mode=None,
                        writing_mode=None, drawing_mode=None, translation_direction="ru_to_jp")
        topics = [{"id": 1, "title": "Personal", "student_id": 9}]
        notifications = [NS(__json__=lambda: {"type": "quizlet_assignment_result", "assignment_result_id": 4}),
                         NS(__json__=lambda: {"type": "quizlet_session", "quizlet_session_id": 5})]
        with (patch.object(queries, "get_activity_tries_details", return_value={}),
              patch.object(queries, "get_homework_tries_details", return_value={}),
              patch.object(queries, "get_quizlet_assignment_results_details", return_value={4: (result, assignment, student)}),
              patch.object(queries, "get_quizlet_sessions_details", return_value={5: (training, student)}) as sessions,
              patch.object(queries, "get_quizlet_assignment_titles", return_value={8: "Assignment"}),
              patch.object(queries, "get_quizlet_sessions_topics", return_value={5: topics})):
            items = handlers._build_notifications(notifications)
            sessions.assert_called_once_with({5})
        self.assertEqual(len(items), 2)
        for item in items:
            self.assertEqual(item["activity_try"]["dictionaries"], topics)
