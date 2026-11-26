"""Add language to review dictionaries.

Revision ID: d8a3f16b209c
Revises: a10c9e42d672
"""
from alembic import op
import sqlalchemy as sa

revision = "d8a3f16b209c"
down_revision = "a10c9e42d672"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("review_dictionaries", sa.Column("language", sa.String(length=2), nullable=False, server_default="ja"))


def downgrade() -> None:
    op.drop_column("review_dictionaries", "language")
