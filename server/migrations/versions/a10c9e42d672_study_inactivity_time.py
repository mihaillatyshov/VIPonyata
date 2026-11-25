"""Exclude inactivity pauses from study duration."""
from alembic import op
import sqlalchemy as sa

revision = "a10c9e42d672"
down_revision = "81d6a0b24f93"
branch_labels = None
depends_on = None

TEST_TABLES = ("assessment_tries", "final_boss_tries", "homework_tries")


def upgrade():
    for table in (*TEST_TABLES, "quizlet_sessions"):
        op.add_column(table, sa.Column("last_activity_at", sa.DateTime(), nullable=True))
        op.add_column(table, sa.Column("paused_seconds", sa.Float(), nullable=False, server_default="0"))
        if table in TEST_TABLES:
            op.add_column(table, sa.Column("elapsed_seconds", sa.Integer(), nullable=True))


def downgrade():
    for table in (*TEST_TABLES, "quizlet_sessions"):
        if table in TEST_TABLES:
            op.drop_column(table, "elapsed_seconds")
        op.drop_column(table, "paused_seconds")
        op.drop_column(table, "last_activity_at")
