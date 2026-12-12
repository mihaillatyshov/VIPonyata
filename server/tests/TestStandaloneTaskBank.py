"""Standalone task lessons and homework snapshots, using an isolated in-memory DB.

Run: .venv/Scripts/python.exe -m unittest tests.TestStandaloneTaskBank
"""
import unittest
import json
import io
import tempfile
from datetime import date
from unittest.mock import patch

from flask import Flask
from PIL import Image
from pydantic import ValidationError
from sqlalchemy import MetaData, create_engine, event, select, text, DefaultClause
from sqlalchemy.orm import sessionmaker

from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.handlers.teacher import tasks_handlers as handlers
import server.handlers.common.upload_files as uploads
from server.models.db_models import Base, User, Course, Lesson, Assessment, TaskBankItem, HomeworkAssignmentTask
from server.models.tasks import TaskBankItemCreateReq, TaskBankItemUpdateReq, TaskBankLessonReq, TaskBankLessonImageReq, HomeworkAssignmentCreateReq
from server.queries import TeacherDBqueries as queries


class TestStandaloneTaskBank(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://")
        @event.listens_for(self.engine, "connect")
        def configure_sqlite(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")
        metadata = MetaData()
        for table in Base.metadata.tables.values():
            clone = table.to_metadata(metadata)
            for column in clone.columns:
                # The initial migration makes these notification variants nullable;
                # their legacy ORM annotations still mark them as required.
                if clone.name == "notifications_teacher_to_student" and column.name in (
                        "course_id", "lesson_id", "assessment_try_id", "final_boss_try_id"):
                    column.nullable = True
                if column.server_default is not None and str(column.server_default.arg) == "now()":
                    column.server_default = DefaultClause(text("CURRENT_TIMESTAMP"))
        metadata.create_all(self.engine)
        self.sessions = sessionmaker(self.engine, expire_on_commit=False)
        self.patch = patch.object(queries, "DBsession", self.sessions)
        self.patch.start()
        self.addCleanup(self.patch.stop)
        self.addCleanup(self.engine.dispose)
        self.app = Flask(__name__)
        with self.sessions.begin() as session:
            session.add_all([User(id=1, name="Teacher", nickname="teacher", password="test", birthday=date(2000, 1, 1), level=1),
                             User(id=2, name="Student", nickname="student", password="test", birthday=date(2000, 1, 1), level=0)])
            session.add(Course(id=1, name="Course", difficulty="1"))
            session.flush()
            session.add(Lesson(id=1, name="Test lesson", number=1, course_id=1))

    def create_lesson(self):
        with self.app.test_request_context(json={"name": "  Standalone   lesson  "}):
            return handlers.create_standalone_task_bank_lesson()["lesson"]

    def create_item(self, lesson_id):
        return queries.create_task_bank_item(TaskBankItemCreateReq.model_validate({
            "title": "Task", "lesson_id": lesson_id, "task": {"name": "text", "text": "Original"},
        }))

    def test_create_empty_lesson_does_not_create_course_lesson_or_assessment(self):
        lesson = self.create_lesson()
        self.assertEqual(lesson["name"], "Standalone lesson")
        self.assertEqual(lesson["source"], "standalone")
        self.assertLess(lesson["id"], -1)
        options = handlers.get_tasks_options()
        self.assertEqual([item["source"] for item in options["lessons"]], ["assessment", "standalone"])
        with self.sessions() as session:
            self.assertEqual(len(session.scalars(select(Lesson)).all()), 1)
            self.assertEqual(session.scalars(select(Assessment)).all(), [])
        with self.app.test_request_context():
            bank = handlers.get_task_bank()
        self.assertEqual(len(bank["lessons"]), 2)
        self.assertEqual(bank["items"], [])

    def test_create_edit_and_move_task_keeps_database_references_separate(self):
        lesson = self.create_lesson()
        item = self.create_item(lesson["id"])
        self.assertIsNone(item.lesson_id)
        self.assertIsNone(item.source_assessment_id)
        self.assertEqual(item.__json__()["lesson_id"], lesson["id"])
        updated = queries.update_task_bank_item(item.id, TaskBankItemUpdateReq.model_validate({
            "title": "Updated", "lesson_id": 1, "task": {"name": "text", "text": "Edited"},
        }))
        self.assertIsNone(updated.bank_lesson_id)
        self.assertEqual(updated.lesson_id, 1)
        updated = queries.update_task_bank_item(item.id, TaskBankItemUpdateReq.model_validate({
            "title": "Updated", "lesson_id": lesson["id"], "task": {"name": "text", "text": "Edited"},
        }))
        self.assertIsNone(updated.lesson_id)
        self.assertEqual(updated.__json__()["lesson_id"], lesson["id"])
        with self.app.test_request_context():
            self.assertEqual(handlers.get_task_bank()["items"][0]["task"]["text"], "Edited")

    def test_rename_hide_restore_lesson_preserves_its_tasks(self):
        lesson = self.create_lesson()
        item = self.create_item(lesson["id"])
        with self.app.test_request_context(json={"name": "Renamed"}):
            renamed = handlers.rename_standalone_task_bank_lesson(lesson["id"])["lesson"]
        self.assertEqual(renamed["id"], lesson["id"])
        self.assertEqual(renamed["name"], "Renamed")
        queries.hide_task_bank_lesson(lesson["id"])
        self.assertIn(lesson["id"], queries.get_hidden_task_bank_lesson_ids())
        queries.show_task_bank_lesson(lesson["id"])
        self.assertNotIn(lesson["id"], queries.get_hidden_task_bank_lesson_ids())
        self.assertIsNotNone(queries.get_task_bank_item_by_id(item.id))

    def test_mixed_homework_keeps_lesson_identity_and_immutable_task_snapshots(self):
        lesson = self.create_lesson()
        standalone = self.create_item(lesson["id"])
        existing = self.create_item(1)
        payload = HomeworkAssignmentCreateReq.model_validate({
            "title": "Homework", "student_ids": [2],
            "tasks": [{"title": item.title, "task_bank_item_id": item.id,
                       "lesson_id": item.__json__()["lesson_id"], "task": item.__json__()["task"]}
                      for item in (standalone, existing)],
        })
        assignment = queries.create_homework_assignment(1, payload)
        tasks = queries.get_homework_assignment_tasks(assignment.id)
        self.assertEqual([task.__json__()["lesson_id"] for task in tasks], [lesson["id"], 1])
        self.assertIsNone(tasks[0].lesson_id)
        self.assertEqual(tasks[0].bank_lesson_id, standalone.bank_lesson_id)
        queries.update_task_bank_item(standalone.id, TaskBankItemUpdateReq.model_validate({
            "title": "Changed", "lesson_id": lesson["id"], "task": {"name": "text", "text": "Later"},
        }))
        self.assertEqual(queries.get_homework_assignment_tasks(assignment.id)[0].__json__()["task"]["text"], "Original")
        with self.sessions() as session:
            self.assertEqual(len(session.scalars(select(HomeworkAssignmentTask)).all()), 2)

    def test_image_is_saved_returned_in_bank_and_preserved_on_rename(self):
        lesson = self.create_lesson()
        self.assertIsNone(lesson["img"])
        for img in ("/uploads/img/aa/bb/cover.webp", "/uploads/img/cc/dd/replaced.webp"):
            with self.app.test_request_context(json={"img": img}):
                updated = handlers.set_standalone_task_bank_lesson_image(lesson["id"])["lesson"]
            self.assertEqual(updated["img"], img)
            self.assertEqual(updated["name"], lesson["name"])
            options_lesson = next(item for item in handlers.get_tasks_options()["lessons"] if item["id"] == lesson["id"])
            self.assertEqual(options_lesson["img"], img)
            with self.app.test_request_context():
                bank_lesson = next(item for item in handlers.get_task_bank()["lessons"] if item["id"] == lesson["id"])
            self.assertEqual(bank_lesson["img"], img)
        with self.app.test_request_context(json={"name": "Renamed"}):
            renamed = handlers.rename_standalone_task_bank_lesson(lesson["id"])["lesson"]
        self.assertEqual(renamed["img"], "/uploads/img/cc/dd/replaced.webp")

    def test_uploaded_image_path_can_be_saved_as_lesson_cover(self):
        lesson = self.create_lesson()
        file = io.BytesIO()
        Image.new("RGB", (4, 4), "red").save(file, format="PNG")
        file.seek(0)
        with tempfile.TemporaryDirectory() as folder, patch.object(uploads, "UPLOAD_FOLDER", folder):
            with self.app.test_request_context(data={"file": (file, "cover.png")}, content_type="multipart/form-data"):
                result = uploads.upload_file(uploads.UPLOAD_IMG_FOLDER, ".webp", uploads.ALLOWED_IMG_EXTENSIONS, uploads.save_img)
            self.assertTrue(result["filename"].startswith("/uploads/img/"), result["filename"])
            self.assertNotIn(chr(92), result["filename"])
            with self.app.test_request_context(json={"img": result["filename"]}):
                saved = handlers.set_standalone_task_bank_lesson_image(lesson["id"])["lesson"]
            self.assertEqual(saved["img"], result["filename"])

    def test_image_rejects_missing_or_course_lesson_and_invalid_upload_path(self):
        for lesson_id in (1, -1, -999):
            with self.subTest(lesson_id=lesson_id), self.assertRaises(InvalidAPIUsage):
                queries.set_standalone_task_bank_lesson_image(lesson_id, "/uploads/img/aa/bb/cover.webp")
        for img in ("", "https://example.com/image.webp", "/uploads/mp3/audio.webp", "/uploads/img/test.png"):
            with self.subTest(img=img), self.assertRaises(ValidationError):
                TaskBankLessonImageReq.model_validate({"img": img})

    def test_hidden_source_tasks_are_listed_separately_and_stay_hidden_after_sync(self):
        with self.sessions.begin() as session:
            session.add(Assessment(lesson_id=1, tasks=json.dumps([
                {"name": "text", "text": "Visible"},
                {"name": "text", "text": "Hidden"},
            ])))
        items = queries.get_task_bank_items()
        hidden_id = next(item.id for item in items if item.source_task_index == 1)
        queries.delete_task_bank_item(hidden_id)
        for _ in range(2):
            with self.app.test_request_context():
                bank = handlers.get_task_bank()
            self.assertEqual(len(bank["items"]), 1)
            self.assertEqual([item["id"] for item in bank["hidden_items"]], [hidden_id])
            self.assertTrue(bank["hidden_items"][0]["is_hidden"])
            self.assertEqual(bank["hidden_items"][0]["lesson_id"], 1)
            self.assertNotIn(hidden_id, [item.id for item in queries.get_task_bank_items()])
        before = queries.get_task_bank_item_by_id(hidden_id).__json__()
        handlers.restore_task_bank_item(hidden_id)
        with self.app.test_request_context():
            restored_bank = handlers.get_task_bank()
        self.assertEqual(restored_bank["hidden_items"], [])
        self.assertEqual(len(restored_bank["items"]), 2)
        restored = next(item for item in restored_bank["items"] if item["id"] == hidden_id)
        self.assertFalse(restored["is_hidden"])
        for field in ("task", "title", "lesson_id", "source_assessment_id", "source_task_index"):
            self.assertEqual(restored[field], before[field])
        handlers.restore_task_bank_item(hidden_id)
        with self.assertRaises(InvalidAPIUsage):
            handlers.restore_task_bank_item(999999)

    def test_missing_lesson_and_blank_name_are_rejected(self):
        with self.assertRaises(InvalidAPIUsage):
            self.create_item(-999)
        with self.assertRaises(InvalidAPIUsage):
            queries.save_standalone_task_bank_lesson("Wrong", 1)
        for name in ("", "   ", "x" * 257):
            with self.subTest(name=name), self.assertRaises(ValidationError):
                TaskBankLessonReq.model_validate({"name": name})
