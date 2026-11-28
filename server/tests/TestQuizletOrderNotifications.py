"""Run with .venv/Scripts/python.exe -m unittest tests.TestQuizletOrderNotifications.

Handler tests use mocked database calls and never connect to the application DB.
"""
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from flask import Flask

from server.handlers.teacher import quizlet_handlers as handlers


class TestQuizletOrderNotifications(unittest.TestCase):
    def test_order_changes_are_silent_but_renames_notify(self):
        app = Flask(__name__)
        for title, sort, should_notify in (
            ("Words", 10, False),
            ("Words", 500, False),
            ("Renamed", 500, True),
            ("Renamed", 10, True),
        ):
            with self.subTest(title=title, sort=sort):
                with (app.test_request_context(json={"title": title, "sort": sort}),
                      patch.object(handlers, "_ensure_student_exists"),
                      patch.object(handlers.DBQS, "get_personal_quizlet_subgroups",
                                   return_value=[SimpleNamespace(id=7, title="Words", sort=500)]),
                      patch.object(handlers.DBQS, "update_personal_quizlet_subgroup") as update,
                      patch.object(handlers, "_notify_personal_quizlet_updated") as notify):
                    result = handlers.update_student_personal_quizlet_subgroup(3, 7)
                    self.assertEqual(result, {"message": "ok"})
                    update.assert_called_once()
                    args = update.call_args.args
                    self.assertEqual(args[:2], (3, 7))
                    self.assertEqual((args[2].title, args[2].sort), (title, sort))
                    if should_notify:
                        notify.assert_called_once_with(3, title, "/quizlet/my-dictionary/topics/7")
                    else:
                        notify.assert_not_called()
