"""allocate one private session across multiple restaurant tables

Revision ID: 0006
Revises: 0005
"""
import uuid

from alembic import op
import sqlalchemy as sa

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("table_sessions", sa.Column("party_size", sa.Integer(), nullable=True))
    op.create_table(
        "session_table_allocations",
        sa.Column("seats_allocated", sa.Integer(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("restaurant_id", sa.Uuid(), nullable=False),
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("table_id", sa.Uuid(), nullable=False),
        sa.CheckConstraint("seats_allocated > 0", name="ck_session_table_allocation_seats"),
        sa.ForeignKeyConstraint(["restaurant_id"], ["restaurants.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["session_id"], ["table_sessions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["table_id"], ["restaurant_tables.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("session_id", "table_id", name="uq_session_table_allocation"),
    )
    op.create_index(
        "ix_session_table_allocations_restaurant_id",
        "session_table_allocations",
        ["restaurant_id"],
    )
    op.create_index(
        "ix_session_table_allocations_table_id",
        "session_table_allocations",
        ["table_id"],
    )

    bind = op.get_bind()
    session_rows = bind.execute(
        sa.text("SELECT id, restaurant_id, table_id FROM table_sessions")
    ).mappings().all()
    guest_counts = {
        uuid.UUID(str(session_id)): count
        for session_id, count in bind.execute(
            sa.text(
                "SELECT session_id, COUNT(*) FROM session_guests "
                "WHERE removed_at IS NULL GROUP BY session_id"
            )
        )
    }
    allocations = sa.table(
        "session_table_allocations",
        sa.column("id", sa.Uuid()),
        sa.column("restaurant_id", sa.Uuid()),
        sa.column("session_id", sa.Uuid()),
        sa.column("table_id", sa.Uuid()),
        sa.column("seats_allocated", sa.Integer()),
    )
    for row in session_rows:
        session_id = uuid.UUID(str(row["id"]))
        bind.execute(
            sa.insert(allocations).values(
                id=uuid.uuid4(),
                restaurant_id=uuid.UUID(str(row["restaurant_id"])),
                session_id=session_id,
                table_id=uuid.UUID(str(row["table_id"])),
                seats_allocated=max(1, guest_counts.get(session_id, 0)),
            )
        )


def downgrade() -> None:
    op.drop_index("ix_session_table_allocations_table_id", table_name="session_table_allocations")
    op.drop_index("ix_session_table_allocations_restaurant_id", table_name="session_table_allocations")
    op.drop_table("session_table_allocations")
    op.drop_column("table_sessions", "party_size")
