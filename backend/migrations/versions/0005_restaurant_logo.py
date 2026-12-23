"""store restaurant logos in the database

Revision ID: 0005
Revises: 0004
"""
from alembic import op
import sqlalchemy as sa
import app.models.base

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "restaurant_logos",
        sa.Column("content_type", sa.String(32), nullable=False),
        sa.Column("image_data", sa.LargeBinary(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", app.models.base.UTCDateTime(), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", app.models.base.UTCDateTime(), server_default=sa.text("now()"), nullable=False),
        sa.Column("restaurant_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["restaurant_id"], ["restaurants.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("restaurant_id", name="uq_restaurant_logo_restaurant"),
    )
    op.create_index("ix_restaurant_logos_restaurant_id", "restaurant_logos", ["restaurant_id"])


def downgrade() -> None:
    op.drop_table("restaurant_logos")
