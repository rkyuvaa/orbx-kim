"""add inv_serials table for strict serial number tracking

Revision ID: 20261228_add_inv_serials_table
Revises: 20261221_add_kit_vehicle_models, 20261221_sales_vehicle_year
Create Date: 2026-12-28
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "20261228_add_inv_serials_table"
down_revision: Union[str, Sequence[str], None] = (
    "20261221_add_kit_vehicle_models",
    "20261221_sales_vehicle_year",
)
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("inv_serials"):
        return

    status_enum = postgresql.ENUM(
        "IN_STOCK",
        "ISSUED_TO_JOB",
        "SOLD",
        "RETURNED_TO_SUPPLIER",
        "WRITTEN_OFF",
        name="invserialstatus",
        create_type=False,
    )
    status_enum.create(bind, checkfirst=True)

    op.create_table(
        "inv_serials",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("item_id", sa.Integer(), sa.ForeignKey("inv_items.id", ondelete="CASCADE"), nullable=False),
        sa.Column("serial_no", sa.String(length=80), nullable=False),
        sa.Column(
            "status",
            status_enum,
            nullable=False,
            server_default="IN_STOCK",
        ),
        sa.Column("store_id", sa.Integer(), sa.ForeignKey("inv_stores.id", ondelete="SET NULL"), nullable=True),
        sa.Column("location_id", sa.Integer(), sa.ForeignKey("inv_locations.id", ondelete="SET NULL"), nullable=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="SET NULL"), nullable=True),
        sa.Column("vehicle_id", sa.Integer(), sa.ForeignKey("vs_vehicles.id", ondelete="SET NULL"), nullable=True),
        sa.Column("sales_order_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("item_id", "serial_no", name="uq_inv_serial_item_serial"),
    )
    op.create_index("ix_inv_serials_item_id", "inv_serials", ["item_id"])
    op.create_index("ix_inv_serials_serial_no", "inv_serials", ["serial_no"])
    op.create_index("ix_inv_serials_status", "inv_serials", ["status"])
    op.create_index("ix_inv_serials_store_id", "inv_serials", ["store_id"])
    op.create_index("ix_inv_serials_location_id", "inv_serials", ["location_id"])
    op.create_index("ix_inv_serials_complaint_id", "inv_serials", ["complaint_id"])
    op.create_index("ix_inv_serials_vehicle_id", "inv_serials", ["vehicle_id"])


def downgrade() -> None:
    op.drop_table("inv_serials")
