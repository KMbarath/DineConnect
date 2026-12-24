"""configure restaurant online order availability"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "restaurant_settings",
        sa.Column("online_orders_enabled", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    online_hours = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")
    op.add_column("restaurant_settings", sa.Column("online_hours", online_hours, nullable=True))


def downgrade() -> None:
    op.drop_column("restaurant_settings", "online_hours")
    op.drop_column("restaurant_settings", "online_orders_enabled")
