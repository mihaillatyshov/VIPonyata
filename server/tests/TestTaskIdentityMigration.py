import importlib.util
import json
from pathlib import Path
import unittest

from alembic.migration import MigrationContext
from alembic.operations import Operations
import sqlalchemy as sa


class TestTaskIdentityMigration(unittest.TestCase):
    def test_upgrade_preserves_bank_ids_flags_content_and_homework_links_and_can_downgrade(self):
        engine = sa.create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        metadata = sa.MetaData()
        sources = []
        for name in ("assessments", "final_bosses"):
            sources.append(sa.Table(name, metadata, sa.Column("id", sa.Integer, primary_key=True),
                                    sa.Column("tasks", sa.Text, nullable=False)))
        bank = sa.Table("task_bank_items", metadata,
                        sa.Column("id", sa.Integer, primary_key=True),
                        sa.Column("source_assessment_id", sa.Integer, sa.ForeignKey("assessments.id")),
                        sa.Column("source_task_index", sa.Integer),
                        sa.Column("source_block_index", sa.Integer),
                        sa.Column("task_json", sa.Text),
                        sa.Column("is_hidden", sa.Boolean),
                        sa.Column("is_customized", sa.Boolean),
                        sa.UniqueConstraint("source_assessment_id", "source_task_index",
                                            name="idx_task_bank_source_task"))
        homework = sa.Table("homework_assignment_tasks", metadata,
                            sa.Column("id", sa.Integer, primary_key=True),
                            sa.Column("task_bank_item_id", sa.Integer, sa.ForeignKey("task_bank_items.id")),
                            sa.Column("task_json", sa.Text))
        metadata.create_all(engine)
        task = {"name": "text", "text": "Original"}
        with engine.begin() as connection:
            connection.execute(sources[0].insert(), {"id": 1, "tasks": json.dumps([
                {"name": "block_begin"}, task, {"name": "block_end"}])})
            connection.execute(sources[1].insert(), {"id": 1, "tasks": json.dumps([task])})
            connection.execute(bank.insert(), [
                {"id": 41, "source_assessment_id": 1, "source_task_index": 1, "source_block_index": 1,
                 "task_json": json.dumps(task), "is_hidden": True, "is_customized": True},
                {"id": 42, "source_assessment_id": 1, "source_task_index": 99, "source_block_index": None,
                 "task_json": json.dumps(task), "is_hidden": False, "is_customized": False}])
            connection.execute(homework.insert(), {"id": 7, "task_bank_item_id": 41, "task_json": json.dumps(task)})
            path = Path(__file__).parents[1] / "migrations/versions/e4a8f2c90173_stable_assessment_task_ids.py"
            spec = importlib.util.spec_from_file_location("identity_migration", path)
            migration = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(migration)
            migration.op = Operations(MigrationContext.configure(connection))
            before_bank = [dict(row) for row in connection.execute(sa.select(bank)).mappings()]
            before_homework = [dict(row) for row in connection.execute(sa.select(homework)).mappings()]
            migration.upgrade()
            upgraded_bank = sa.Table("task_bank_items", sa.MetaData(), autoload_with=connection)
            rows = {row["id"]: dict(row) for row in connection.execute(sa.select(upgraded_bank)).mappings()}
            upgraded_tasks = json.loads(connection.scalar(sa.select(sources[0].c.tasks)))
            self.assertEqual(len({task["meta_task_id"] for task in upgraded_tasks}), 3)
            self.assertEqual(rows[41]["source_task_id"], upgraded_tasks[1]["meta_task_id"])
            self.assertTrue(rows[41]["is_hidden"])
            self.assertTrue(rows[41]["is_customized"])
            self.assertEqual(rows[41]["task_json"], before_bank[0]["task_json"])
            self.assertIsNone(rows[42]["source_assessment_id"])
            self.assertIsNone(rows[42]["source_task_id"])
            self.assertEqual([dict(row) for row in connection.execute(sa.select(homework)).mappings()], before_homework)
            self.assertIn("meta_task_id", json.loads(connection.scalar(sa.select(sources[1].c.tasks)))[0])
            # The replacement unique constraint allows position swaps and rejects duplicate IDs.
            connection.execute(upgraded_bank.update().where(upgraded_bank.c.id == 41).values(source_task_index=0))
            migration.downgrade()
            columns = {column["name"] for column in sa.inspect(connection).get_columns("task_bank_items")}
            self.assertNotIn("source_task_id", columns)
            self.assertEqual(connection.scalar(sa.select(sa.func.count()).select_from(bank)), 2)
            self.assertEqual([dict(row) for row in connection.execute(sa.select(homework)).mappings()], before_homework)
