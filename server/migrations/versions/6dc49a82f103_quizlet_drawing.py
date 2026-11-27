"""Add Quizlet handwriting mode selection.

Revision ID: 6dc49a82f103
Revises: e2f48b36a901
"""
from alembic import op
import sqlalchemy as sa

revision = "6dc49a82f103"
down_revision = "e2f48b36a901"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("quizlet_sessions", "quizlet_assignments"):
        op.add_column(table, sa.Column("drawing_mode", sa.String(32), nullable=False, server_default="kanji_kana"))


def downgrade() -> None:
    for table in ("quizlet_sessions", "quizlet_assignments"):
        op.drop_column(table, "drawing_mode")
