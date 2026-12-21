"""add vehicle_number and sales_order_id to kit_installations

Revision ID: 20261221_add_vehicle_number_and_sales_order_to_installations
Revises: 20261221_add_kit_installation_stages
Create Date: 2026-12-21 17:32:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261221_add_vehicle_number_and_sales_order_to_installations"
down_revision: Union[str, None] = "20261221_add_kit_installation_stages"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("kit_installations", schema=None) as batch_op:
        batch_op.add_column(sa.Column("sales_order_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("vehicle_number", sa.String(length=60), nullable=True))
        batch_op.create_index(op.f("ix_kit_installations_sales_order_id"), ["sales_order_id"], unique=False)
        batch_op.create_index(op.f("ix_kit_installations_vehicle_number"), ["vehicle_number"], unique=False)
        batch_op.create_foreign_key(
            "fk_kit_installations_sales_order_id",
            "sales_quotations",
            ["sales_order_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("kit_installations", schema=None) as batch_op:
        batch_op.drop_constraint("fk_kit_installations_sales_order_id", type_="foreignkey")
        batch_op.drop_index(op.f("ix_kit_installations_vehicle_number"))
        batch_op.drop_index(op.f("ix_kit_installations_sales_order_id"))
        batch_op.drop_column("vehicle_number")
        batch_op.drop_column("sales_order_id")
