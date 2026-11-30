import json
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from flask import Flask
from flask_login import LoginManager, UserMixin
from pydantic import ValidationError

from server.dictation import compare, normalize, redact_scripts
from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.handlers.common.assessment_task_flow import parse_new_tasks, parse_student_req, parse_student_tasks
from server.handlers.common.assessment_auto_checks import dictation_task_check
from server.handlers.student.dictation_handlers import check_dictation
from server.models.assessment import DictationTaskRes, DictationTaskTeacherReq
from server.models.db_models import AssessmentTry, FinalBossTry, HomeworkTry
from server.routes.routes import routes_bp
from server.queries import StudentDBqueries as DBQS


SCRIPT = "<ruby>私<rt>わたし</rt></ruby>は<ruby>学生<rt>がくせい</rt></ruby>です。"


def task_data():
    return {"name": "dictation", "url": "/api/uploads/test.mp3",
            "segments": [{"id": "one", "startMs": 0, "endMs": 1000},
                         {"id": "two", "startMs": 1000, "endMs": 2000}],
            "meta_scripts": {"one": SCRIPT, "two": "コーヒーです。"}}


class TestDictationComparison(unittest.TestCase):
    def test_feedback_preserves_readings_for_selected_kanji(self):
        for answer, target_script in [
            ("私は学生です", SCRIPT),
            ("わたしは学生です", "わたしは<ruby>学生<rt>がくせい</rt></ruby>です。"),
            ("わたしはがくせいです", "わたしはがくせいです。"),
        ]:
            with self.subTest(answer=answer):
                self.assertEqual(compare(answer, SCRIPT)["target_script"], target_script)
        self.assertEqual(compare("猫", "猫【ねこ】")["target_script"], "<ruby>猫<rt>ねこ</rt></ruby>")

    def test_original_reading_and_mixed_spelling(self):
        for answer in ["私は学生です。", "わたしはがくせいです", "私はがくせいです", "わたしは学生です", "ワタシハガクセイデス"]:
            with self.subTest(answer=answer):
                result = compare(answer, SCRIPT)
                self.assertTrue(result["correct"])
                self.assertFalse(any(symbol["status"] == "error" for symbol in result["entered"] + result["target"]))

    def test_homophone_kanji_not_in_script_is_wrong(self):
        self.assertFalse(compare("橋です", "<ruby>箸<rt>はし</rt></ruby>です")["correct"])

    def test_significant_kana_and_order(self):
        for answer, target in [("きや", "きゃ"), ("きゃ", "きゃー"), ("がこ", "がっこ"), ("はし", "はじ"), ("がくせいはわたしです", SCRIPT), ("", SCRIPT), ("。　", SCRIPT)]:
            with self.subTest(answer=answer):
                self.assertFalse(compare(answer, target)["correct"])

    def test_punctuation_and_spaces_are_preserved_as_warnings(self):
        result = compare("私 は、学生です！", SCRIPT)
        self.assertTrue(result["correct"])
        self.assertEqual("".join(s["text"] for s in result["entered"]), "私 は、学生です!")
        self.assertTrue(any(s["status"] == "warning" for s in result["entered"]))
        self.assertFalse(any(s["status"] == "error" for s in result["entered"] + result["target"]))

    def test_katakana_and_halfwidth(self):
        self.assertTrue(compare("こーひー", "コーヒー。")["correct"])
        self.assertTrue(compare("ｺｰﾋｰ", "コーヒー")["correct"])
        self.assertNotEqual(normalize("こひ"), normalize("コーヒー"))

    def test_missing_symbols_are_marked_at_their_positions(self):
        for answer, target, expected in [("あう", "あいう", "あ＿う"),
                                         ("う", "あいう", "＿＿う"),
                                         ("あ", "あいう", "あ＿＿"),
                                         ("あえう", "あいおう", "あえ＿う")]:
            with self.subTest(answer=answer, target=target):
                result = compare(answer, target)
                self.assertEqual("".join("＿" if s.get("missing") else s["text"] for s in result["entered"]), expected)
                self.assertTrue(all(s["status"] == "error" for s in result["entered"] if s.get("missing")))
                self.assertEqual("".join(s["text"] for s in result["entered"]), answer)

    def test_missing_punctuation_does_not_add_red_gaps(self):
        result = compare("あいう", "あいう。")
        self.assertTrue(result["correct"])
        self.assertFalse(any(s.get("missing") for s in result["entered"]))
        self.assertEqual(result["target"][-1]["status"], "warning")

    def test_extra_symbols_are_distinguished_from_replacements(self):
        for answer, target, extra in [("あいう", "あう", "い"),
                                      ("えあう", "あう", "え"),
                                      ("あうえ", "あう", "え"),
                                      ("あえおう", "あいう", "お"),
                                      ("あえう", "あいう", "")]:
            with self.subTest(answer=answer, target=target):
                result = compare(answer, target)
                self.assertEqual("".join(s["text"] for s in result["entered"] if s.get("extra")), extra)
                self.assertEqual("".join(s["text"] for s in result["entered"]), answer)
                self.assertFalse(any(s.get("extra") for s in result["target"]))

    def test_extra_punctuation_stays_a_warning(self):
        result = compare("あ、いう", "あいう")
        self.assertTrue(result["correct"])
        extra = [s for s in result["entered"] if s.get("extra")]
        self.assertEqual(extra, [{"text": "、", "status": "warning", "extra": True}])

    def test_annotations_do_not_generate_exponential_variants(self):
        script = "<ruby>猫<rt>ねこ</rt></ruby>" * 50
        self.assertTrue(compare("猫ねこ" * 25, script)["correct"])

    def test_manual_readings(self):
        self.assertTrue(compare("私はがくせいです", "私【わたし】は学生【がくせい】です")["correct"])

    def test_empty_reading_does_not_allow_omitting_a_word(self):
        self.assertFalse(compare("です", "<ruby>猫<rt></rt></ruby>です")["correct"])


class TestDictationModel(unittest.TestCase):
    def test_completed_attempt_serialization_adds_readings_to_old_results(self):
        data = DictationTaskRes(**task_data()).model_dump()
        saved = {**compare("wrong", SCRIPT), "answer": "wrong"}
        saved.pop("target_script")
        data["results"] = {"one": saved}
        for model in [AssessmentTry, FinalBossTry, HomeworkTry]:
            with self.subTest(model=model.__name__):
                attempt = model(done_tasks=json.dumps([data]), checked_tasks="[]")
                result = attempt.__json__()["done_tasks"][0]["results"]["one"]
                self.assertIn("<ruby>私<rt>わたし</rt></ruby>", result["target_script"])
                self.assertEqual(result["target"], saved["target"])
                self.assertNotIn("target_script", json.loads(attempt.done_tasks)[0]["results"]["one"])

    def test_saved_results_get_readings_when_loaded_for_student(self):
        data = DictationTaskRes(**task_data()).model_dump()
        saved = {**compare("wrong", SCRIPT), "answer": "wrong"}
        saved.pop("target_script")
        data["results"] = {"one": saved}
        student = parse_student_tasks(json.dumps([data]))[0]
        self.assertIn("<ruby>私<rt>わたし</rt></ruby>", student["results"]["one"]["target_script"])
        self.assertEqual(student["results"]["one"]["target"], saved["target"])
        self.assertNotIn("meta_scripts", student)

    def test_task_round_trip_and_redaction(self):
        created = parse_new_tasks(json.dumps([task_data()]))[0]
        self.assertEqual(created["results"], {})
        student = parse_student_tasks(json.dumps([created]))[0]
        self.assertNotIn("meta_scripts", student)
        # Client-provided grading and scripts must never override the server.
        student.update(results={"one": {"correct": True}}, meta_scripts={"one": "forged"})
        combined = parse_student_req([student], [created])[0]
        self.assertEqual(combined["results"], {})
        self.assertEqual(combined["meta_scripts"]["one"], SCRIPT)
        self.assertNotIn("meta_scripts", redact_scripts({"done_tasks": [created]})["done_tasks"][0])

    def test_invalid_boundaries_and_scripts(self):
        for change in [lambda t: t["segments"][1].update(startMs=500),
                       lambda t: t["segments"][0].update(endMs=0),
                       lambda t: t["segments"][1].update(id="one"),
                       lambda t: t["meta_scripts"].update(one="。　")]:
            data = task_data(); change(data)
            self.assertRaises(ValidationError, DictationTaskTeacherReq, **data)

    def test_score_is_per_sentence(self):
        task = DictationTaskRes(**task_data())
        self.assertEqual(dictation_task_check(task).mistakes_count, 2)
        task.results = {"one": {"correct": True}, "two": {"correct": False}}
        self.assertEqual(dictation_task_check(task).mistakes_count, 1)


class TestDictationCheck(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.attempt = SimpleNamespace(done_tasks=json.dumps([DictationTaskRes(**task_data()).model_dump()]), checked_tasks="[]")

    def check(self, **overrides):
        if "reveal" not in overrides:
            self.check(**overrides, reveal=False)
            overrides["reveal"] = True
        payload = {"kind": "assessment", "activityId": 10, "taskId": 0, "segmentId": "one", "answer": "私はがくせいです"}
        payload.update(overrides)
        session = MagicMock()
        session.scalars.return_value.first.return_value = self.attempt
        with self.app.test_request_context(json=payload), \
                patch("server.handlers.student.dictation_handlers.get_current_user_id", return_value=7), \
                patch("server.handlers.student.dictation_handlers.DBQS.AssessmentQueries.get_by_id"), \
                patch("server.handlers.student.dictation_handlers.DBsession.begin") as begin:
            begin.return_value.__enter__.return_value = session
            return check_dictation()

    def test_first_answer_is_locked_and_saved(self):
        result = self.check()["result"]
        self.assertTrue(result["correct"])
        self.assertEqual(self.check(answer="incorrect")["result"], result)
        saved = json.loads(self.attempt.done_tasks)[0]
        self.assertEqual(saved["results"]["one"], result)

    def test_first_check_hides_script_and_allows_correction(self):
        first = self.check(answer="私は学生で", reveal=False)
        self.assertEqual(set(first), {"hint"})
        self.assertEqual(first["hint"]["mistakes_count"], 1)
        saved = json.loads(self.attempt.done_tasks)[0]
        self.assertEqual(saved["results"], {})
        student = parse_student_tasks(self.attempt.done_tasks)[0]
        self.assertNotIn("expected", json.dumps(student))
        self.assertNotIn("meta_scripts", student)
        final = self.check(answer="私は学生です", reveal=True)["result"]
        self.assertFalse(final["correct"])
        self.assertTrue(final["correction"]["correct"])
        self.assertEqual(final["answer"], "私は学生で")

    def test_reveal_requires_first_check(self):
        self.assertRaises(InvalidAPIUsage, self.check, reveal=True)

    def test_punctuation_does_not_increase_hint_count(self):
        result = self.check(answer="私 は、学生です！", reveal=False)["result"]
        self.assertTrue(result["correct"])
        self.assertEqual(result["mistakes_count"], 0)

    def test_correct_first_answer_completes_without_reveal(self):
        result = self.check(reveal=False)["result"]
        self.assertTrue(result["correct"])
        saved = json.loads(self.attempt.done_tasks)[0]
        self.assertEqual(saved["results"]["one"], result)
        self.assertNotEqual(self.attempt.checked_tasks, "[]")

    def test_cannot_skip_sentences(self):
        self.assertRaises(InvalidAPIUsage, self.check, segmentId="two")

    def test_retry_does_not_change_initial_score(self):
        self.check(answer="incorrect")
        self.check(segmentId="two", answer="こーひーです")
        initial = self.attempt.done_tasks
        self.assertTrue(self.check(retry=True)["result"]["correct"])
        self.assertEqual(self.attempt.done_tasks, initial)

    def test_retry_requires_finished_dictation(self):
        self.check(answer="incorrect")
        self.assertRaises(InvalidAPIUsage, self.check, retry=True)

    def test_closed_attempt_cannot_be_checked(self):
        self.attempt = None
        self.assertRaises(InvalidAPIUsage, self.check)

    def test_homework_requires_assignment_access(self):
        with patch("server.handlers.student.dictation_handlers.DBQS.get_homework_assignment_by_id_for_student", return_value=None):
            self.assertRaises(InvalidAPIUsage, self.check, kind="homework")

    def test_outdated_autosave_preserves_server_results(self):
        stale = self.attempt.done_tasks
        self.check()
        authoritative = json.loads(self.attempt.done_tasks)[0]["results"]
        session = MagicMock()
        session.scalars.return_value.one.return_value = self.attempt
        with patch("server.queries.StudentDBqueries.DBsession.begin") as begin:
            begin.return_value.__enter__.return_value = session
            DBQS.AssessmentQueries.add_done_and_check_tasks(1, stale, "[]")
        statement = session.execute.call_args.args[0]
        saved = json.loads(statement.compile().params["done_tasks"])
        self.assertEqual(saved[0]["results"], authoritative)
        self.assertEqual(DBQS._get_correct_answers_count(saved, [{"cheked": True, "mistakes_count": 1}]), 1)


class _User(UserMixin):
    def __init__(self, role):
        self.id = role

    def IsTeacher(self):
        return self.id == "teacher"

    def IsStudent(self):
        return self.id == "student"


class TestDictationRoutes(unittest.TestCase):
    def setUp(self):
        app = Flask(__name__)
        app.config.update(SECRET_KEY="test", TESTING=True)
        login = LoginManager(app)

        @login.request_loader
        def load_user(request):
            role = request.headers.get("X-Role")
            return _User(role) if role in ("teacher", "student") else None

        @app.errorhandler(InvalidAPIUsage)
        def error_handler(error):
            return error.to_dict(), error.status_code

        app.register_blueprint(routes_bp, url_prefix="/api")
        self.client = app.test_client()

    def test_preview_and_readings_are_teacher_only(self):
        for path, payload in [("preview", {"script": SCRIPT, "reveal": True, "answer": "私は学生です"}),
                              ("readings", {"text": "私は学生です。"})]:
            self.assertEqual(self.client.post(f"/api/dictation/{path}", json=payload).status_code, 401)
            self.assertEqual(self.client.post(f"/api/dictation/{path}", json=payload, headers={"X-Role": "student"}).status_code, 403)
            response = self.client.post(f"/api/dictation/{path}", json=payload, headers={"X-Role": "teacher"})
            self.assertEqual(response.status_code, 200)
            if path == "preview":
                self.assertTrue(response.json["result"]["correct"])
            else:
                self.assertTrue(compare("わたしは学生です", response.json["script"])["correct"])

    def test_readings_reject_invalid_payload(self):
        for payload in [{}, {"text": ""}, {"text": 123}, {"text": "<ruby>学校</ruby>"}, ["学校"]]:
            self.assertEqual(self.client.post("/api/dictation/readings", json=payload, headers={"X-Role": "teacher"}).status_code, 400)


if __name__ == "__main__":
    unittest.main()
