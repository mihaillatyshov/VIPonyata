"""Personal, two-level review categories and word assignments."""
from alembic import op
import sqlalchemy as sa

revision = "ca31b8d720f6"
down_revision = "9e71b2c4a603"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "review_categories",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("parent_id", sa.Integer(), sa.ForeignKey("review_categories.id"), nullable=True),
        sa.Column("title", sa.String(128), nullable=False),
        sa.Column("sort", sa.Integer(), nullable=False),
    )
    op.create_index("ix_review_categories_owner_id", "review_categories", ["owner_id"])
    op.create_index("ix_review_categories_parent_id", "review_categories", ["parent_id"])
    op.create_table(
        "review_word_categories",
        sa.Column("word_id", sa.Integer(), sa.ForeignKey("review_words.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("category_id", sa.Integer(), sa.ForeignKey("review_categories.id", ondelete="CASCADE"), primary_key=True),
    )
    op.create_index("ix_review_word_categories_category_id", "review_word_categories", ["category_id"])


def downgrade():
    op.drop_table("review_word_categories")
    op.drop_table("review_categories")
