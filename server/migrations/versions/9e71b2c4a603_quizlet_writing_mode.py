"""Persist the prompt variant for Quizlet writing exercises."""
from alembic import op
import sqlalchemy as sa

revision = "9e71b2c4a603"
down_revision = "a4d8e2f610b3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("quizlet_sessions", "quizlet_assignments"):
        op.add_column(table, sa.Column("writing_mode", sa.String(32), nullable=False, server_default="translation_kana"))


def downgrade() -> None:
    for table in ("quizlet_sessions", "quizlet_assignments"):
        op.drop_column(table, "writing_mode")
