"""Category behavior against an isolated database; run with unittest (no external DB)."""
import datetime
import importlib
import unittest
from unittest.mock import patch

from sqlalchemy import DefaultClause, MetaData, create_engine, event, inspect, select, text
from sqlalchemy.orm import sessionmaker

from server.common import DBsession
from server.exceptions.ApiExceptions import InvalidAPIUsage
from server.models.db_models import Base, User, a_review_word_categories
from server.models.review import (ReviewCategoryCreateReq, ReviewCategoryUpdateReq, ReviewDictionaryCreateReq,
                                  ReviewTopicCreateReq, ReviewWordCategoriesReq, ReviewWordCreateReq,
                                  ReviewWordUpdateReq)
from server.queries import ReviewDBqueries as queries


class ReviewCategoriesTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")

        @event.listens_for(self.engine, "connect")
        def enable_foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

        metadata = MetaData()
        for name in ("users", "review_dictionaries", "review_topics", "review_words",
                     "review_categories", "review_word_categories"):
            table = Base.metadata.tables[name].to_metadata(metadata)
            # Adapt textual now() defaults only in the isolated SQLite schema.
            for column in table.columns:
                if column.server_default is not None and str(column.server_default.arg) == "now()":
                    column.server_default = DefaultClause(text("CURRENT_TIMESTAMP"))
        metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine, expire_on_commit=False)
        self.session_patch = patch.object(DBsession, "session", self.sessions, create=True)
        self.session_patch.start()
        self.addCleanup(self.session_patch.stop)
        self.addCleanup(self.engine.dispose)
        with DBsession.begin() as session:
            session.add_all([User(id=i, name=f"Owner {i}", nickname=f"owner{i}", password="test",
                                  birthday=datetime.date(1990, 1, 1), level=User.Level.TEACHER) for i in (1, 2)])
        self.dictionary = queries.create_review_dictionary(1, ReviewDictionaryCreateReq(title="Dictionary"))
        self.topic = queries.create_review_topic(1, ReviewTopicCreateReq(dictionary_id=self.dictionary.id, title="Topic"))

    def category(self, title, parent=None, owner=1):
        return queries.create_review_category(owner, ReviewCategoryCreateReq(title=title, parent_id=parent))

    def word(self, ids=(), topic=None):
        return queries.create_review_word(1, ReviewWordCreateReq(
            topic_id=topic or self.topic.id, word_jp="word", ru="translation", category_ids=list(ids)))

    def assign(self, word, ids, owner=1):
        return queries.update_review_word_categories(owner, word.id, ReviewWordCategoriesReq(category_ids=ids))

    def test_multiple_categories_are_shared_across_dictionaries_and_deduplicated(self):
        health = self.category("Health")
        drugs = self.category("Drugs", health.id)
        food = self.category("Food")
        first = self.word([health.id, drugs.id, food.id, food.id])
        other_dictionary = queries.create_review_dictionary(1, ReviewDictionaryCreateReq(title="Other"))
        other_topic = queries.create_review_topic(1, ReviewTopicCreateReq(dictionary_id=other_dictionary.id, title="Other"))
        second = self.word([drugs.id], other_topic.id)
        catalog = queries.get_review_catalog(1)
        words = {word["id"]: word for word in catalog["words"]}
        self.assertEqual(set(words[first.id]["category_ids"]), {health.id, drugs.id, food.id})
        self.assertEqual(words[second.id]["category_ids"], [drugs.id])
        self.assertEqual(words[first.id]["topic_id"], self.topic.id)

    def test_delete_parent_removes_descendants_and_keeps_words_and_other_assignments(self):
        health = self.category("Health")
        drugs = self.category("Drugs", health.id)
        illness = self.category("Illness", health.id)
        food = self.category("Food")
        first = self.word([health.id, drugs.id, food.id])
        second = self.word([illness.id])
        queries.delete_review_category(1, health.id)
        catalog = queries.get_review_catalog(1)
        self.assertEqual([item["id"] for item in catalog["categories"]], [food.id])
        words = {word["id"]: word for word in catalog["words"]}
        self.assertEqual(words[first.id]["category_ids"], [food.id])
        self.assertEqual(words[second.id]["category_ids"], [])
        self.assertEqual(words[second.id]["topic_id"], self.topic.id)

    def test_delete_subfolder_keeps_parent_and_its_direct_words(self):
        health = self.category("Health")
        drugs = self.category("Drugs", health.id)
        word = self.word([health.id, drugs.id])
        queries.delete_review_category(1, drugs.id)
        self.assertEqual(queries.get_review_catalog(1)["words"][0]["category_ids"], [health.id])
        self.assertEqual(self.assign(word, []).__json__()["category_ids"], [])

    def test_two_levels_and_owner_boundaries_are_enforced_atomically(self):
        health = self.category("Health")
        drugs = self.category("Drugs", health.id)
        foreign = self.category("Private", owner=2)
        word = self.word([health.id])
        with self.assertRaises(InvalidAPIUsage):
            self.category("Third level", drugs.id)
        with self.assertRaises(InvalidAPIUsage):
            self.category("Foreign parent", foreign.id)
        for action in (
            lambda: self.assign(word, [drugs.id, foreign.id]),
            lambda: self.assign(word, [health.id], owner=2),
            lambda: queries.delete_review_category(2, health.id),
            lambda: queries.update_review_category(2, health.id, ReviewCategoryUpdateReq(title="Stolen", sort=10)),
            lambda: self.word([foreign.id]),
        ):
            with self.assertRaises(InvalidAPIUsage):
                action()
        catalog = queries.get_review_catalog(1)
        self.assertEqual(catalog["words"][0]["category_ids"], [health.id])
        self.assertEqual(len(catalog["words"]), 1)
        self.assertNotIn(foreign.id, [item["id"] for item in catalog["categories"]])

    def test_category_assignment_and_text_updates_are_independent(self):
        category = self.category("Health")
        word = self.word()
        assigned = self.assign(word, [category.id])
        self.assertEqual(assigned.word_jp, "word")
        queries.update_review_word(1, word.id, ReviewWordUpdateReq(word_jp="edited", ru="new translation"))
        saved = queries.get_review_catalog(1)["words"][0]
        self.assertEqual(saved["word_jp"], "edited")
        self.assertEqual(saved["category_ids"], [category.id])
        renamed = "New name"
        queries.update_review_category(1, category.id, ReviewCategoryUpdateReq(title=renamed, sort=99))
        catalog = queries.get_review_catalog(1)
        self.assertEqual(catalog["categories"][0]["title"], renamed)
        self.assertEqual(catalog["categories"][0]["sort"], 99)
        self.assertEqual(catalog["words"][0]["category_ids"], [category.id])

    def test_word_and_dictionary_deletion_preserve_shared_categories(self):
        category = self.category("Health")
        word = self.word([category.id])
        queries.delete_review_word(1, word.id)
        with DBsession.begin() as session:
            self.assertEqual(list(session.execute(select(a_review_word_categories)).all()), [])
        self.word([category.id])
        queries.delete_review_dictionary(1, self.dictionary.id)
        catalog = queries.get_review_catalog(1)
        self.assertEqual(catalog["words"], [])
        self.assertEqual(catalog["dictionaries"], [])
        self.assertEqual(catalog["categories"][0]["id"], category.id)

    def test_whitespace_titles_are_rejected(self):
        with self.assertRaises(InvalidAPIUsage):
            self.category("   ")

    def test_create_folder_at_top_preserves_the_requested_order(self):
        first = self.category("First")
        second = self.category("Second")
        newest = queries.create_review_category(1, ReviewCategoryCreateReq(title="Newest", sort=first.sort - 10))
        catalog = queries.get_review_catalog(1)
        self.assertEqual([item["id"] for item in catalog["categories"]], [newest.id, first.id, second.id])

    def test_migration_upgrade_and_downgrade(self):
        from alembic.migration import MigrationContext
        from alembic.operations import Operations

        migration = importlib.import_module("migrations.versions.ca31b8d720f6_review_categories")
        engine = create_engine("sqlite:///:memory:")
        try:
            with engine.begin() as connection:
                connection.exec_driver_sql("CREATE TABLE users (id INTEGER PRIMARY KEY)")
                connection.exec_driver_sql("CREATE TABLE review_words (id INTEGER PRIMARY KEY)")
                with patch.object(migration, "op", Operations(MigrationContext.configure(connection))):
                    migration.upgrade()
                    self.assertIn("review_categories", inspect(connection).get_table_names())
                    self.assertIn("review_word_categories", inspect(connection).get_table_names())
                    migration.downgrade()
                    self.assertEqual(set(inspect(connection).get_table_names()), {"users", "review_words"})
        finally:
            engine.dispose()


if __name__ == "__main__":
    unittest.main()
