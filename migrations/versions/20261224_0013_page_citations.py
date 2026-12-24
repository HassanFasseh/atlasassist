"""Add PDF page ranges to chunks and readable metadata to query sources."""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "20261224_0013"
down_revision: Union[str, Sequence[str], None] = "20260901_0012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("chunks", sa.Column("page_start", sa.Integer(), nullable=True))
    op.add_column("chunks", sa.Column("page_end", sa.Integer(), nullable=True))
    op.add_column("query_sources", sa.Column("document_name", sa.String(length=255), nullable=True))
    op.add_column("query_sources", sa.Column("page_start", sa.Integer(), nullable=True))
    op.add_column("query_sources", sa.Column("page_end", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("query_sources", "page_end")
    op.drop_column("query_sources", "page_start")
    op.drop_column("query_sources", "document_name")
    op.drop_column("chunks", "page_end")
    op.drop_column("chunks", "page_start")
