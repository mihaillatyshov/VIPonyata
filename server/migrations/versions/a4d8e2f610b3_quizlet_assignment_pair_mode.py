"""Persist the teacher's Quizlet pair mode."""
from alembic import op
import sqlalchemy as sa

revision = "a4d8e2f610b3"
down_revision = "f3b7c2d901a4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("quizlet_assignments", sa.Column("pair_mode", sa.String(32), nullable=True))


def downgrade() -> None:
    op.drop_column("quizlet_assignments", "pair_mode")
