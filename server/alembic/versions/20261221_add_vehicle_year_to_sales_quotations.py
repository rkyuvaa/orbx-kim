"""add vehicle_year to sales_quotations

Revision ID: 20261221_sales_vehicle_year
Revises: 20261212_sales_quotations
Create Date: 2026-12-21
"""

from alembic import op
import sqlalchemy as sa


revision = "20261221_sales_vehicle_year"
down_revision = "20261219_add_inv_item_id_to_kit_bom_templates"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("sales_quotations") as batch_op:
        batch_op.add_column(sa.Column("vehicle_year", sa.String(length=20), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("sales_quotations") as batch_op:
        batch_op.drop_column("vehicle_year")
