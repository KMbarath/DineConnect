"""store optional restaurant registration identifiers

Revision ID: 0007
Revises: 0006
"""
from alembic import op
import sqlalchemy as sa

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("restaurants", sa.Column("fssai_number", sa.String(length=14), nullable=True))
    op.add_column("restaurants", sa.Column("gstin", sa.String(length=15), nullable=True))


def downgrade() -> None:
    op.drop_column("restaurants", "gstin")
    op.drop_column("restaurants", "fssai_number")
