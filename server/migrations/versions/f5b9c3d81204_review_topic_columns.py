"""Persist optional Review topic columns for the dictionary owner."""
from alembic import op
import sqlalchemy as sa

revision = "f5b9c3d81204"
down_revision = "e4a8f2c90173"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("review_topics", sa.Column("hidden_columns", sa.Text(), nullable=True))


def downgrade():
    op.drop_column("review_topics", "hidden_columns")
