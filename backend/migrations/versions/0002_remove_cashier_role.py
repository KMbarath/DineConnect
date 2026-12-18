"""replace cashier memberships with manager role

Revision ID: 0002
Revises: 0001
"""
import uuid

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    cashier_id = bind.execute(
        sa.text("SELECT id FROM roles WHERE name = :name"), {"name": "cashier"}
    ).scalar_one_or_none()
    if cashier_id is None:
        return

    manager_id = bind.execute(
        sa.text("SELECT id FROM roles WHERE name = :name"), {"name": "manager"}
    ).scalar_one_or_none()
    if manager_id is None:
        raise RuntimeError("Cannot migrate cashier memberships: manager role is missing.")

    bind.execute(
        sa.text("UPDATE restaurant_staff SET role_id = :manager_id WHERE role_id = :cashier_id"),
        {"manager_id": manager_id, "cashier_id": cashier_id},
    )
    bind.execute(sa.text("DELETE FROM user_roles WHERE role_id = :cashier_id"), {"cashier_id": cashier_id})
    bind.execute(sa.text("DELETE FROM roles WHERE id = :cashier_id"), {"cashier_id": cashier_id})


def downgrade() -> None:
    bind = op.get_bind()
    exists = bind.execute(
        sa.text("SELECT id FROM roles WHERE name = :name"), {"name": "cashier"}
    ).scalar_one_or_none()
    if exists is None:
        roles = sa.table(
            "roles",
            sa.column("id", sa.Uuid()),
            sa.column("name", sa.String()),
            sa.column("description", sa.String()),
        )
        op.bulk_insert(
            roles,
            [{"id": uuid.uuid4(), "name": "cashier", "description": "Cashier"}],
        )
