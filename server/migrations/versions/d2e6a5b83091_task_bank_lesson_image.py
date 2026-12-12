"""Images for standalone task bank lessons."""
from alembic import op
import sqlalchemy as sa

revision = "d2e6a5b83091"
down_revision = "b7e920c14a63"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("task_bank_lessons", sa.Column("img", sa.String(1024), nullable=True))


def downgrade():
    op.drop_column("task_bank_lessons", "img")
