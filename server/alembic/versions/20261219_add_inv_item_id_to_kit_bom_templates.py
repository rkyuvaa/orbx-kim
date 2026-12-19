"""add inv_item_id to kit_bom_templates

Revision ID: 20261219_add_inv_item_id_to_kit_bom_templates
Revises: 20261219_add_kit_installation_bom_tables
Create Date: 2026-12-19 16:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261219_add_inv_item_id_to_kit_bom_templates"
down_revision: Union[str, None] = "20261219_add_kit_installation_bom_tables"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("kit_bom_templates", schema=None) as batch_op:
        batch_op.add_column(sa.Column("inv_item_id", sa.Integer(), nullable=True))
        batch_op.create_index(op.f("ix_kit_bom_templates_inv_item_id"), ["inv_item_id"], unique=False)
        batch_op.create_foreign_key(
            "fk_kit_bom_templates_inv_item_id",
            "inv_items",
            ["inv_item_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("kit_bom_templates", schema=None) as batch_op:
        batch_op.drop_constraint("fk_kit_bom_templates_inv_item_id", type_="foreignkey")
        batch_op.drop_index(op.f("ix_kit_bom_templates_inv_item_id"))
        batch_op.drop_column("inv_item_id")
