"""Standalone lessons for the task bank, independent of course tests."""
from alembic import op
import sqlalchemy as sa

revision = "b7e920c14a63"
down_revision = "ca31b8d720f6"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("task_bank_lessons",
                    sa.Column("id", sa.Integer(), primary_key=True),
                    sa.Column("name", sa.String(256), nullable=False),
                    sa.Column("is_hidden", sa.Boolean(), nullable=False, server_default=sa.false()))
    for table in ("task_bank_items", "homework_assignment_tasks"):
        op.add_column(table, sa.Column("bank_lesson_id", sa.Integer(), nullable=True))
        op.create_foreign_key(f"fk_{table}_bank_lesson_id", table, "task_bank_lessons", ["bank_lesson_id"], ["id"])


def downgrade():
    for table in ("homework_assignment_tasks", "task_bank_items"):
        op.drop_constraint(f"fk_{table}_bank_lesson_id", table, type_="foreignkey")
        op.drop_column(table, "bank_lesson_id")
    op.drop_table("task_bank_lessons")
