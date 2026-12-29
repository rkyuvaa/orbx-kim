"""add tracking columns to vs_component_history

Revision ID: 20261229_add_tracking_cols_to_vs_component_history
Revises: 20261218_add_service_location_and_varchar_service_type
Create Date: 2026-12-29 13:15:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "20261229_add_tracking_cols_to_vs_component_history"
down_revision = "20261228_sales_indent_serials"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {col["name"] for col in inspector.get_columns("vs_component_history")}

    if "item_id" not in cols:
        op.add_column("vs_component_history", sa.Column("item_id", sa.Integer(), nullable=True))
    if "vehicle_id" not in cols:
        op.add_column("vs_component_history", sa.Column("vehicle_id", sa.Integer(), nullable=True))
    if "component_name" not in cols:
        op.add_column("vs_component_history", sa.Column("component_name", sa.String(length=160), nullable=True))
    if "work_order_no" not in cols:
        op.add_column("vs_component_history", sa.Column("work_order_no", sa.String(length=64), nullable=True))
    if "vehicle_number" not in cols:
        op.add_column("vs_component_history", sa.Column("vehicle_number", sa.String(length=40), nullable=True))
    if "quantity" not in cols:
        op.add_column(
            "vs_component_history",
            sa.Column("quantity", sa.Float(), server_default="1", nullable=False),
        )


def downgrade() -> None:
    op.drop_column("vs_component_history", "quantity")
    op.drop_column("vs_component_history", "vehicle_number")
    op.drop_column("vs_component_history", "work_order_no")
    op.drop_column("vs_component_history", "component_name")
    op.drop_column("vs_component_history", "vehicle_id")
    op.drop_column("vs_component_history", "item_id")
