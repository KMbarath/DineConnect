"""allow multiple independent guest sessions at each table

Revision ID: 0003
Revises: 0002
"""
from alembic import op
import sqlalchemy as sa

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_index("uq_one_open_session_per_table", table_name="table_sessions")


def downgrade() -> None:
    op.create_index(
        "uq_one_open_session_per_table",
        "table_sessions",
        ["table_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('pending','active','bill_requested')"),
        sqlite_where=sa.text("status IN ('pending','active','bill_requested')"),
    )
