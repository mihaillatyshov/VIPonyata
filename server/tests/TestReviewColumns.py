"""Column preferences in isolated SQLite, including migration and ownership."""
import importlib
import unittest
from unittest.mock import patch

from alembic.migration import MigrationContext
from alembic.operations import Operations
from pydantic import ValidationError
from sqlalchemy import create_engine, text

from tests import TestQuizletInstruction as fixtures
from server.common import DBsession
from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.models.db_models import ReviewDictionary, ReviewTopic
from server.models.review import ReviewTopicColumnsReq
from server.queries import ReviewDBqueries


class TestReviewColumns(unittest.TestCase):
    setUp = fixtures.TestQuizletInstruction.setUp

    def create_topic(self):
        with DBsession.begin() as session:
            dictionary = ReviewDictionary(title="Dictionary", owner_id=self.teacher.id)
            session.add(dictionary)
            session.flush()
            topic = ReviewTopic(title="Topic", dictionary_id=dictionary.id)
            session.add(topic)
            session.flush()
            return topic.id

    def save(self, topic_id, columns, only_if_unset=False, user_id=None):
        topic = ReviewDBqueries.update_review_topic_columns(
            self.teacher.id if user_id is None else user_id,
            topic_id, ReviewTopicColumnsReq(hidden_columns=columns, only_if_unset=only_if_unset))
        return topic.__json__()["hidden_columns"]

    def test_preferences_roundtrip_in_catalog_and_are_independent_per_topic(self):
        first, second = self.create_topic(), self.create_topic()
        self.assertIsNone(ReviewDBqueries.get_review_catalog(self.teacher.id)["topics"][0]["hidden_columns"])
        self.assertEqual(self.save(first, ["categories", "source", "note"]), ["categories", "source", "note"])
        self.save(second, ["examples"])
        topics = {topic["id"]: topic for topic in ReviewDBqueries.get_review_catalog(self.teacher.id)["topics"]}
        self.assertEqual(topics[first]["hidden_columns"], ["categories", "source", "note"])
        self.assertEqual(topics[second]["hidden_columns"], ["examples"])
        self.save(first, [])
        topics = {topic["id"]: topic for topic in ReviewDBqueries.get_review_catalog(self.teacher.id)["topics"]}
        self.assertEqual(topics[first]["hidden_columns"], [])
        self.assertEqual(topics[second]["hidden_columns"], ["examples"])

    def test_local_import_never_overwrites_an_existing_server_choice_even_when_empty(self):
        topic_id = self.create_topic()
        self.assertEqual(self.save(topic_id, ["note"], True), ["note"])
        self.assertEqual(self.save(topic_id, ["source"], True), ["note"])
        self.save(topic_id, [])
        self.assertEqual(self.save(topic_id, ["examples"], True), [])

    def test_other_accounts_cannot_update_or_import_preferences(self):
        topic_id = self.create_topic()
        self.save(topic_id, ["note"])
        for only_if_unset in (False, True):
            with self.assertRaises(InvalidAPIUsage):
                self.save(topic_id, [], only_if_unset, self.student.id)
        self.assertEqual(ReviewDBqueries.get_review_catalog(self.student.id)["topics"], [])
        self.assertEqual(ReviewDBqueries.get_review_catalog(self.teacher.id)["topics"][0]["hidden_columns"], ["note"])

    def test_required_and_unknown_columns_cannot_be_hidden(self):
        for columns in (["word_jp"], ["ru"], ["unknown"], ["source"] * 5):
            with self.assertRaises(ValidationError):
                ReviewTopicColumnsReq(hidden_columns=columns)
        self.assertEqual(self.save(self.create_topic(), ["source", "source"]), ["source"])


class TestReviewColumnsMigration(unittest.TestCase):
    def test_upgrade_preserves_topics_and_downgrade_removes_only_the_preference(self):
        engine = create_engine("sqlite:///:memory:")
        self.addCleanup(engine.dispose)
        migration = importlib.import_module("migrations.versions.f5b9c3d81204_review_topic_columns")
        with engine.begin() as connection:
            connection.execute(text("CREATE TABLE review_topics (id INTEGER PRIMARY KEY, title TEXT NOT NULL)"))
            connection.execute(text("INSERT INTO review_topics VALUES (1, 'Existing topic')"))
            with patch.object(migration, "op", Operations(MigrationContext.configure(connection))):
                migration.upgrade()
                self.assertEqual(connection.execute(text("SELECT title, hidden_columns FROM review_topics")).one(),
                                 ("Existing topic", None))
                migration.downgrade()
                self.assertEqual(connection.execute(text("SELECT title FROM review_topics")).scalar_one(), "Existing topic")
