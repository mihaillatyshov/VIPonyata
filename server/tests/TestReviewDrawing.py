"""Review drawing progression against isolated SQLite; no application database."""
import unittest

from pydantic import ValidationError

from tests import TestQuizletInstruction as fixtures
from server.common import DBsession
from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.models.db_models import ReviewDictionary, ReviewTopic, ReviewWord
from server.models.review import ReviewTrainingSessionResultsReq
from server.queries import ReviewDBqueries


class TestReviewDrawing(unittest.TestCase):
    setUp = fixtures.TestQuizletInstruction.setUp

    def create_word(self, status, stage):
        with DBsession.begin() as session:
            dictionary = ReviewDictionary(title="Review", owner_id=self.teacher.id)
            session.add(dictionary)
            session.flush()
            topic = ReviewTopic(title="Topic", dictionary_id=dictionary.id)
            session.add(topic)
            session.flush()
            word = ReviewWord(topic_id=topic.id, word_jp="日", ru="день",
                              status=status, stage=stage, is_frozen=False)
            session.add(word)
            session.flush()
            return word.id

    def apply(self, word_id, result="remember", mode="drawing", user_id=None):
        return ReviewDBqueries.apply_review_training_session_results(
            self.teacher.id if user_id is None else user_id,
            ReviewTrainingSessionResultsReq.model_validate({
                "mode": mode, "results": [{"word_id": word_id, "result": result}],
            }),
        )[0]

    def test_drawing_moves_three_steps_including_freeze_boundary(self):
        for status, stage, expected_status, expected_stage, frozen in [
            ("shaky", 1, "passive", 1, False),
            ("shaky", 3, "passive", 3, False),
            ("passive", 1, "active", 1, False),
            ("passive", 3, "active", 3, False),
            ("active", 1, "active", 3, True),
            ("active", 2, "active", 3, True),
            ("active", 3, "active", 3, True),
        ]:
            with self.subTest(status=status, stage=stage):
                word_id = self.create_word(status, stage)
                word = self.apply(word_id)
                self.assertEqual((word.status, word.stage, word.is_frozen),
                                 (expected_status, expected_stage, frozen))
                saved = next(w for w in ReviewDBqueries.get_review_catalog(self.teacher.id)["words"]
                             if w["id"] == word_id)
                self.assertEqual((saved["status"], saved["stage"], saved["is_frozen"]),
                                 (expected_status, expected_stage, frozen))

    def test_incorrect_answer_and_cards_keep_existing_steps(self):
        for mode, result, expected in [
            ("drawing", "forgot", ("shaky", 3)),
            ("drawing", "partial", ("passive", 1)),
            ("cards", "remember", ("passive", 2)),
        ]:
            with self.subTest(mode=mode, result=result):
                word = self.apply(self.create_word("passive", 1), result, mode)
                self.assertEqual((word.status, word.stage), expected)
                self.assertFalse(word.is_frozen)
        self.assertEqual(ReviewTrainingSessionResultsReq(results=[]).mode, "cards")

    def test_drawing_rejects_other_users_word_without_changing_it(self):
        word_id = self.create_word("passive", 1)
        with self.assertRaises(InvalidAPIUsage):
            self.apply(word_id, user_id=self.student.id)
        saved = ReviewDBqueries.get_review_catalog(self.teacher.id)["words"][0]
        self.assertEqual((saved["status"], saved["stage"]), ("passive", 1))

    def test_invalid_mode_is_rejected(self):
        with self.assertRaises(ValidationError):
            ReviewTrainingSessionResultsReq(results=[], mode="unknown")

    def test_listening_uses_drawing_progression_and_error_penalty(self):
        correct = self.apply(self.create_word("shaky", 1), mode="listening")
        self.assertEqual((correct.status, correct.stage), ("passive", 1))
        incorrect = self.apply(self.create_word("passive", 1), result="forgot", mode="listening")
        self.assertEqual((incorrect.status, incorrect.stage), ("shaky", 3))

    def test_typing_uses_first_answer_progression_and_error_penalty(self):
        correct = self.apply(self.create_word("shaky", 1), mode="typing")
        self.assertEqual((correct.status, correct.stage), ("passive", 1))
        incorrect = self.apply(self.create_word("passive", 1), result="forgot", mode="typing")
        self.assertEqual((incorrect.status, incorrect.stage), ("shaky", 3))
