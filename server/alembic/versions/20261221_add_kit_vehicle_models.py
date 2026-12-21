"""add kit_vehicle_models table

Revision ID: 20261221_add_kit_vehicle_models
Revises: 20261221_add_vehicle_number_and_sales_order_to_installations
Create Date: 2026-12-21 17:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261221_add_kit_vehicle_models"
down_revision: Union[str, None] = "20261221_add_vehicle_number_and_sales_order_to_installations"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "kit_vehicle_models",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("make", sa.String(length=120), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="1", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_kit_vehicle_models_name"), "kit_vehicle_models", ["name"], unique=True)


def downgrade() -> None:
    op.drop_index(op.f("ix_kit_vehicle_models_name"), table_name="kit_vehicle_models")
    op.drop_table("kit_vehicle_models")
