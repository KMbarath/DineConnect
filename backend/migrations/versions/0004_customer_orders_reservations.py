"""add separate customer orders and table reservations

Revision ID: 0004
Revises: 0003
"""
from alembic import op
import sqlalchemy as sa
import app.models.base
from sqlalchemy.dialects import postgresql

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    json_type = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")
    op.create_table(
        "customer_accounts",
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("full_name", sa.String(200), nullable=False),
        sa.Column("phone", sa.String(30), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("last_login_at", app.models.base.UTCDateTime(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", app.models.base.UTCDateTime(), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", app.models.base.UTCDateTime(), server_default=sa.text("now()"), nullable=False),
        sa.Column("restaurant_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["restaurant_id"], ["restaurants.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("restaurant_id", "email", name="uq_customer_restaurant_email"),
    )
    op.create_index("ix_customer_accounts_restaurant_id", "customer_accounts", ["restaurant_id"])

    op.create_table(
        "customer_orders",
        sa.Column("customer_id", sa.Uuid(), nullable=False),
        sa.Column("order_number", sa.String(30), nullable=False),
        sa.Column("idempotency_key", sa.String(100), nullable=True),
        sa.Column("fulfillment", sa.String(12), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("customer_name", sa.String(200), nullable=False),
        sa.Column("customer_email", sa.String(320), nullable=False),
        sa.Column("customer_phone", sa.String(30), nullable=False),
        sa.Column("delivery_address", sa.Text(), nullable=True),
        sa.Column("note", sa.String(500), nullable=True),
        sa.Column("subtotal", sa.Numeric(10, 2), nullable=False),
        sa.Column("tax_amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("service_charge", sa.Numeric(10, 2), nullable=False),
        sa.Column("discount_amount", sa.Numeric(10, 2), nullable=False),
        sa.Column("total", sa.Numeric(10, 2), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", app.models.base.UTCDateTime(), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", app.models.base.UTCDateTime(), server_default=sa.text("now()"), nullable=False),
        sa.Column("restaurant_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["customer_id"], ["customer_accounts.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["restaurant_id"], ["restaurants.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("restaurant_id", "order_number", name="uq_customer_order_number"),
        sa.UniqueConstraint("customer_id", "idempotency_key", name="uq_customer_order_idempotency"),
    )
    op.create_index("ix_customer_orders_customer_id", "customer_orders", ["customer_id"])
    op.create_index("ix_customer_orders_restaurant_id", "customer_orders", ["restaurant_id"])
    op.create_index("ix_customer_orders_status", "customer_orders", ["status"])
    op.create_index("ix_customer_order_customer_status", "customer_orders", ["customer_id", "status"])

    op.create_table(
        "customer_order_items",
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("menu_item_id", sa.Uuid(), nullable=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("variant_name", sa.String(100), nullable=True),
        sa.Column("addons", json_type, nullable=True),
        sa.Column("unit_price", sa.Numeric(10, 2), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("line_total", sa.Numeric(10, 2), nullable=False),
        sa.Column("instructions", sa.String(300), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", app.models.base.UTCDateTime(), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", app.models.base.UTCDateTime(), server_default=sa.text("now()"), nullable=False),
        sa.Column("restaurant_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["menu_item_id"], ["menu_items.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["order_id"], ["customer_orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["restaurant_id"], ["restaurants.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_customer_order_items_order_id", "customer_order_items", ["order_id"])
    op.create_index("ix_customer_order_items_menu_item_id", "customer_order_items", ["menu_item_id"])
    op.create_index("ix_customer_order_items_restaurant_id", "customer_order_items", ["restaurant_id"])

    op.create_table(
        "restaurant_reservations",
        sa.Column("customer_id", sa.Uuid(), nullable=False),
        sa.Column("table_id", sa.Uuid(), nullable=False),
        sa.Column("customer_name", sa.String(200), nullable=False),
        sa.Column("customer_email", sa.String(320), nullable=False),
        sa.Column("customer_phone", sa.String(30), nullable=False),
        sa.Column("party_size", sa.Integer(), nullable=False),
        sa.Column("starts_at", app.models.base.UTCDateTime(), nullable=False),
        sa.Column("ends_at", app.models.base.UTCDateTime(), nullable=False),
        sa.Column("status", sa.String(30), nullable=False),
        sa.Column("note", sa.String(500), nullable=True),
        sa.Column("reminder_sent_at", app.models.base.UTCDateTime(), nullable=True),
        sa.Column("confirmed_at", app.models.base.UTCDateTime(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", app.models.base.UTCDateTime(), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", app.models.base.UTCDateTime(), server_default=sa.text("now()"), nullable=False),
        sa.Column("restaurant_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["customer_id"], ["customer_accounts.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["restaurant_id"], ["restaurants.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["table_id"], ["restaurant_tables.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_restaurant_reservations_customer_id", "restaurant_reservations", ["customer_id"])
    op.create_index("ix_restaurant_reservations_table_id", "restaurant_reservations", ["table_id"])
    op.create_index("ix_restaurant_reservations_restaurant_id", "restaurant_reservations", ["restaurant_id"])
    op.create_index("ix_restaurant_reservations_status", "restaurant_reservations", ["status"])
    op.create_index("ix_reservation_table_time", "restaurant_reservations", ["table_id", "starts_at", "ends_at"])
    op.create_index("ix_reservation_status_time", "restaurant_reservations", ["status", "starts_at"])


def downgrade() -> None:
    op.drop_table("restaurant_reservations")
    op.drop_table("customer_order_items")
    op.drop_table("customer_orders")
    op.drop_table("customer_accounts")
