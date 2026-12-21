"""add kit_installation_stages table

Revision ID: 20261221_add_kit_installation_stages
Revises: 20261221_add_kit_installations_table
Create Date: 2026-12-21 15:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261221_add_kit_installation_stages"
down_revision: Union[str, None] = "20261221_add_kit_installations_table"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "kit_installation_stages",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("key", sa.String(length=60), nullable=False),
        sa.Column("label", sa.String(length=120), nullable=False),
        sa.Column("color", sa.String(length=20), nullable=True),
        sa.Column("order_index", sa.Integer(), server_default="0", nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default="1", nullable=False),
        sa.Column("is_completed", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_kit_installation_stages_key"), "kit_installation_stages", ["key"], unique=True)


def downgrade() -> None:
    op.drop_index(op.f("ix_kit_installation_stages_key"), table_name="kit_installation_stages")
    op.drop_table("kit_installation_stages")
