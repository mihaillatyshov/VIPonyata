"""Use persistent task IDs instead of assessment positions in the task bank."""
import json
from uuid import uuid4

from alembic import op
import sqlalchemy as sa

revision = "e4a8f2c90173"
down_revision = "d2e6a5b83091"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("task_bank_items", sa.Column("source_task_id", sa.String(36), nullable=True))
    # Create the new supporting index before removing the old one (MySQL FK).
    with op.batch_alter_table("task_bank_items") as batch:
        batch.create_unique_constraint("idx_task_bank_source_identity", ["source_assessment_id", "source_task_id"])
        batch.drop_constraint("idx_task_bank_source_task", type_="unique")

    connection = op.get_bind()
    task_ids = {}
    for table_name in ("assessments", "final_bosses"):
        table = sa.table(table_name, sa.column("id", sa.Integer()), sa.column("tasks", sa.Text()))
        for row in connection.execute(sa.select(table.c.id, table.c.tasks)).mappings().all():
            tasks = json.loads(row["tasks"] or "[]")
            seen = set()
            for index, task in enumerate(tasks):
                task_id = task.get("meta_task_id")
                if not task_id or task_id in seen:
                    task_id = str(uuid4())
                seen.add(task_id)
                task["meta_task_id"] = task_id
                if table_name == "assessments" and task.get("name") not in ("block_begin", "block_end"):
                    task_ids[(row["id"], index)] = task_id
            connection.execute(table.update().where(table.c.id == row["id"]).values(
                tasks=json.dumps(tasks, ensure_ascii=False)))

    bank = sa.table("task_bank_items", sa.column("id", sa.Integer()),
                    sa.column("source_assessment_id", sa.Integer()), sa.column("source_task_index", sa.Integer()),
                    sa.column("source_task_id", sa.String(36)), sa.column("source_block_index", sa.Integer()))
    for row in connection.execute(sa.select(bank).where(bank.c.source_assessment_id.is_not(None))).mappings().all():
        task_id = task_ids.get((row["source_assessment_id"], row["source_task_index"]))
        values = {"source_task_id": task_id} if task_id else {
            "source_assessment_id": None, "source_task_id": None,
            "source_task_index": None, "source_block_index": None}
        connection.execute(bank.update().where(bank.c.id == row["id"]).values(**values))


def downgrade():
    with op.batch_alter_table("task_bank_items") as batch:
        batch.create_unique_constraint("idx_task_bank_source_task", ["source_assessment_id", "source_task_index"])
        batch.drop_constraint("idx_task_bank_source_identity", type_="unique")
    op.drop_column("task_bank_items", "source_task_id")
    # Keep harmless JSON IDs so that an upgrade can reuse them.
