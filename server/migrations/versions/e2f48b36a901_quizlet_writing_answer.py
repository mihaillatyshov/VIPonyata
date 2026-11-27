"""Persist the first entered answer for Quizlet writing results.

Revision ID: e2f48b36a901
Revises: d8a3f16b209c
"""
from alembic import op
import sqlalchemy as sa

revision = "e2f48b36a901"
down_revision = "d8a3f16b209c"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("quizlet_session_words", sa.Column("writing_answer", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("quizlet_session_words", "writing_answer")
