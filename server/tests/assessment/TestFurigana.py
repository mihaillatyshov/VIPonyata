import unittest

from flask import Flask
from flask_login import LoginManager, UserMixin
from pydantic import ValidationError

from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.furigana import get_reading
from server.handlers.common.assessment_auto_checks import (fill_spaces_by_hand_task_check, open_question_task_check)
from server.models.assessment import FillSpacesByHandTaskRes, OpenQuestionTaskRes
from server.models.furigana import FuriganaReadingReq
from server.routes.routes import routes_bp
from server.ruby_text import ruby_base_text


class TestFurigana(unittest.TestCase):
    def test_reading_includes_okurigana(self):
        for word, reading in [("食べる", "たべる"), ("学校", "がっこう"), ("取り戻す", "とりもどす"), ("食べました", "たべました")]:
            with self.subTest(word=word):
                self.assertEqual(get_reading(word), reading)

    def test_invalid_lookup(self):
        for text in ["", "a" * 201, "かな", "<ruby>食べる</ruby>", "学校<script>", 123, None]:
            with self.subTest(text=text):
                self.assertRaises(ValidationError, FuriganaReadingReq, text=text)

    def test_base_text_preserves_word_and_okurigana(self):
        self.assertEqual(ruby_base_text("私は<ruby>食べる<rt>たべる</rt></ruby>。"), "私は食べる。")
        self.assertEqual(ruby_base_text('<RUBY class="manual"><rb>学校</rb><rp>(</rp><rt>がっこう</rt><rp>)</rp></RUBY>'),
                         "学校")
        self.assertEqual(ruby_base_text("обычный ответ"), "обычный ответ")

    def test_typed_answers_ignore_ruby_reading(self):
        ruby = "<ruby>食べる<rt>たべる</rt></ruby>"
        task = FillSpacesByHandTaskRes(name="fill_spaces_by_hand",
                                       separates=["", ""],
                                       meta_answers=[ruby],
                                       answers=["食べる"])
        self.assertEqual(fill_spaces_by_hand_task_check(task).mistakes_count, 0)
        task.answers = ["たべる"]
        self.assertEqual(fill_spaces_by_hand_task_check(task).mistakes_count, 1)
        open_task = OpenQuestionTaskRes(name="open_question", question="?", meta_answer=ruby, answer="食べる")
        self.assertEqual(open_question_task_check(open_task).mistakes_count, 0)
        open_task.answer = "飲む"
        self.assertEqual(open_question_task_check(open_task).mistakes_count, 1)

    def test_typed_answers_ignore_bold_without_breaking_literal_legacy_answers(self):
        for expected in ["<strong>食べる</strong>", "<b>食べる</b>", "<strong><ruby>食<rt>た</rt></ruby>べる</strong>"]:
            task = FillSpacesByHandTaskRes(name="fill_spaces_by_hand", separates=["", ""], meta_answers=[expected], answers=["食べる"])
            self.assertEqual(fill_spaces_by_hand_task_check(task).mistakes_count, 0)
            task.answers = [expected]
            self.assertEqual(fill_spaces_by_hand_task_check(task).mistakes_count, 0)
            open_task = OpenQuestionTaskRes(name="open_question", question="?", meta_answer=expected, answer="食べる")
            self.assertEqual(open_question_task_check(open_task).mistakes_count, 0)
            open_task.answer = "飲む"
            self.assertEqual(open_question_task_check(open_task).mistakes_count, 1)


class _User(UserMixin):
    def __init__(self, role):
        self.id = role

    def IsTeacher(self):
        return self.id == "teacher"

    def IsStudent(self):
        return self.id == "student"


class TestFuriganaRoute(unittest.TestCase):
    def setUp(self):
        app = Flask(__name__)
        app.config.update(SECRET_KEY="unit-test", TESTING=True)
        login = LoginManager(app)

        @login.request_loader
        def load_user(request):
            role = request.headers.get("X-Test-Role")
            return _User(role) if role in ("teacher", "student") else None

        @app.errorhandler(InvalidAPIUsage)
        def handle_error(error):
            return error.to_dict(), error.status_code

        app.register_blueprint(routes_bp, url_prefix="/api")
        self.client = app.test_client()

    def test_teacher_lookup(self):
        response = self.client.post("/api/furigana/reading", json={"text": "食べる"}, headers={"X-Test-Role": "teacher"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, {"reading": "たべる"})

    def test_requires_teacher(self):
        self.assertEqual(self.client.post("/api/furigana/reading", json={"text": "学校"}).status_code, 401)
        self.assertEqual(
            self.client.post("/api/furigana/reading", json={
                "text": "学校"
            }, headers={
                "X-Test-Role": "student"
            }).status_code, 403)

    def test_rejects_invalid_payload(self):
        for payload in [{"text": "<ruby>学校</ruby>"}, {"text": ""}, {"text": None}, {}, ["学校"]]:
            response = self.client.post("/api/furigana/reading", json=payload, headers={"X-Test-Role": "teacher"})
            self.assertEqual(response.status_code, 400)
