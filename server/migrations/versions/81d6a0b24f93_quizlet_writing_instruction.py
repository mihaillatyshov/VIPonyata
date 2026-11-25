"""Add teacher instructions to Quizlet assignments and sessions.

Revision ID: 81d6a0b24f93
Revises: 7c4e2b9a1d63
"""
from alembic import op
import sqlalchemy as sa

revision = "81d6a0b24f93"
down_revision = "7c4e2b9a1d63"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("quizlet_assignments", "quizlet_sessions"):
        op.add_column(table, sa.Column("instruction", sa.Text(), nullable=False, server_default="переведи"))


def downgrade() -> None:
    for table in ("quizlet_sessions", "quizlet_assignments"):
        op.drop_column(table, "instruction")
