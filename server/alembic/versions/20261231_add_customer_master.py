"""add customer_masters and customer_vehicles tables and sales_quotations.customer_id

Revision ID: 20261231_customer_master
Revises: 20261231_bom_serials
Create Date: 2026-12-31
"""

from alembic import op
import sqlalchemy as sa


revision = "20261231_customer_master"
down_revision = "20261231_bom_serials"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "customer_masters",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("customer_code", sa.String(length=40), nullable=False),
        sa.Column("customer_name", sa.String(length=200), nullable=False),
        sa.Column("phone_number", sa.String(length=30), nullable=True),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("city", sa.String(length=100), nullable=True),
        sa.Column("pin_code", sa.String(length=20), nullable=True),
        sa.Column("vehicle_number", sa.String(length=60), nullable=True),
        sa.Column("chassis_number", sa.String(length=80), nullable=True),
        sa.Column("vehicle_year", sa.String(length=20), nullable=True),
        sa.Column("latest_invoice_no", sa.String(length=64), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="1", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_customer_masters_customer_code", "customer_masters", ["customer_code"], unique=True)
    op.create_index("ix_customer_masters_customer_name", "customer_masters", ["customer_name"])
    op.create_index("ix_customer_masters_phone_number", "customer_masters", ["phone_number"])
    op.create_index("ix_customer_masters_vehicle_number", "customer_masters", ["vehicle_number"])
    op.create_index("ix_customer_masters_chassis_number", "customer_masters", ["chassis_number"])
    op.create_index("ix_customer_masters_latest_invoice_no", "customer_masters", ["latest_invoice_no"])

    op.create_table(
        "customer_vehicles",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "customer_id",
            sa.Integer(),
            sa.ForeignKey("customer_masters.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("vehicle_number", sa.String(length=60), nullable=True),
        sa.Column("chassis_number", sa.String(length=80), nullable=True),
        sa.Column("vehicle_year", sa.String(length=20), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_customer_vehicles_customer_id", "customer_vehicles", ["customer_id"])
    op.create_index("ix_customer_vehicles_vehicle_number", "customer_vehicles", ["vehicle_number"])
    op.create_index("ix_customer_vehicles_chassis_number", "customer_vehicles", ["chassis_number"])

    with op.batch_alter_table("sales_quotations") as batch_op:
        batch_op.add_column(sa.Column("customer_id", sa.Integer(), nullable=True))
        batch_op.create_index("ix_sales_quotations_customer_id", ["customer_id"])
        batch_op.create_foreign_key(
            "fk_sales_quotations_customer_id",
            "customer_masters",
            ["customer_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("sales_quotations") as batch_op:
        batch_op.drop_constraint("fk_sales_quotations_customer_id", type_="foreignkey")
        batch_op.drop_index("ix_sales_quotations_customer_id")
        batch_op.drop_column("customer_id")

    op.drop_table("customer_vehicles")
    op.drop_table("customer_masters")
