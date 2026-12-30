"""add snapshot names to sales_quotations

Revision ID: 20261230_sales_snapshots
Revises: 20261221_sales_vehicle_year
Create Date: 2026-12-30
"""

from alembic import op
import sqlalchemy as sa


revision = "20261230_sales_snapshots"
down_revision = "20261221_sales_vehicle_year"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("sales_quotations") as batch_op:
        batch_op.add_column(sa.Column("template_name", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("finance_company_name", sa.String(length=120), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("sales_quotations") as batch_op:
        batch_op.drop_column("finance_company_name")
        batch_op.drop_column("template_name")
