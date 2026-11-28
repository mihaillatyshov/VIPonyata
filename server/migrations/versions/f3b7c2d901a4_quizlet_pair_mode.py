"""Persist Quizlet pair mode; existing sessions keep their original presentation."""
from alembic import op
import sqlalchemy as sa

revision = "f3b7c2d901a4"
down_revision = "6dc49a82f103"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("quizlet_sessions", sa.Column("pair_mode", sa.String(32), nullable=True))


def downgrade() -> None:
    op.drop_column("quizlet_sessions", "pair_mode")
