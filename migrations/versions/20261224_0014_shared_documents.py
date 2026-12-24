"""Add user roles and shared documents."""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "20261224_0014"
down_revision: Union[str, Sequence[str], None] = "20261224_0013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("role", sa.String(length=16), nullable=False, server_default="employee"))
    op.create_check_constraint("user_role_check", "users", "role IN ('employee', 'technician')")
    op.add_column("documents", sa.Column("is_shared", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column("documents", "is_shared")
    op.drop_constraint("user_role_check", "users", type_="check")
    op.drop_column("users", "role")
