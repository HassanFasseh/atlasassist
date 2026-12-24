"""Add support tickets with a human confirmation step."""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "20261224_0015"
down_revision: Union[str, Sequence[str], None] = "20261224_0014"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "tickets",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=16), nullable=False),
        sa.Column("priority", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="draft"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("status IN ('draft', 'created')", name="ticket_status_check"),
        sa.CheckConstraint(
            "category IN ('account', 'hardware', 'software', 'network', 'security', 'other')",
            name="ticket_category_check",
        ),
        sa.CheckConstraint("priority IN ('low', 'medium', 'high')", name="ticket_priority_check"),
        sa.CheckConstraint(
            "(status = 'created') = (confirmed_at IS NOT NULL)", name="ticket_confirmation_check"
        ),
    )
    op.create_index("ix_tickets_user_id", "tickets", ["user_id"])


def downgrade() -> None:
    op.drop_table("tickets")
