"""add kit_installations and kit_installation_components tables

Revision ID: 20261221_add_kit_installations_table
Revises: 20261219_add_inv_item_id_to_kit_bom_templates
Create Date: 2026-12-21 15:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261221_add_kit_installations_table"
down_revision: Union[str, None] = "20261219_add_inv_item_id_to_kit_bom_templates"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "kit_installations",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("installation_number", sa.String(length=60), nullable=False),
        sa.Column("status", sa.String(length=30), server_default="SCHEDULED", nullable=False),
        sa.Column("bom_id", sa.Integer(), nullable=True),
        sa.Column("invoice_number", sa.String(length=80), nullable=True),
        sa.Column("customer_name", sa.String(length=200), nullable=False),
        sa.Column("contact_number", sa.String(length=40), nullable=True),
        sa.Column("product_name", sa.String(length=200), nullable=True),
        sa.Column("vehicle_model", sa.String(length=120), nullable=True),
        sa.Column("vehicle_year", sa.String(length=20), nullable=True),
        sa.Column("installation_scheduled", sa.Date(), nullable=True),
        sa.Column("chassis_number", sa.String(length=100), nullable=True),
        sa.Column("engine_number", sa.String(length=100), nullable=True),
        sa.Column("kit_number", sa.String(length=100), nullable=True),
        sa.Column("retro_fitment_centre", sa.String(length=200), nullable=True),
        sa.Column("installation_completed_on", sa.Date(), nullable=True),
        sa.Column("odometer_reading", sa.String(length=60), nullable=True),
        sa.Column("prir_form_url", sa.String(length=500), nullable=True),
        sa.Column("prir_form_name", sa.String(length=255), nullable=True),
        sa.Column("final_qc_url", sa.String(length=500), nullable=True),
        sa.Column("final_qc_name", sa.String(length=255), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_by_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.ForeignKeyConstraint(["bom_id"], ["kit_bom_templates.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_kit_installations_installation_number"), "kit_installations", ["installation_number"], unique=True)
    op.create_index(op.f("ix_kit_installations_status"), "kit_installations", ["status"], unique=False)
    op.create_index(op.f("ix_kit_installations_bom_id"), "kit_installations", ["bom_id"], unique=False)
    op.create_index(op.f("ix_kit_installations_invoice_number"), "kit_installations", ["invoice_number"], unique=False)
    op.create_index(op.f("ix_kit_installations_chassis_number"), "kit_installations", ["chassis_number"], unique=False)
    op.create_index(op.f("ix_kit_installations_kit_number"), "kit_installations", ["kit_number"], unique=False)

    op.create_table(
        "kit_installation_components",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("installation_id", sa.Integer(), nullable=False),
        sa.Column("bom_line_id", sa.Integer(), nullable=True),
        sa.Column("part_number", sa.String(length=80), nullable=False),
        sa.Column("product_name", sa.String(length=200), nullable=False),
        sa.Column("serial_number", sa.String(length=120), nullable=True),
        sa.Column("quantity", sa.Numeric(precision=12, scale=3), server_default="1", nullable=False),
        sa.Column("uom", sa.String(length=30), nullable=False),
        sa.Column("is_serial_mandatory", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("sort_order", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(["installation_id"], ["kit_installations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["bom_line_id"], ["kit_bom_lines.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_kit_installation_components_installation_id"), "kit_installation_components", ["installation_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_kit_installation_components_installation_id"), table_name="kit_installation_components")
    op.drop_table("kit_installation_components")

    op.drop_index(op.f("ix_kit_installations_kit_number"), table_name="kit_installations")
    op.drop_index(op.f("ix_kit_installations_chassis_number"), table_name="kit_installations")
    op.drop_index(op.f("ix_kit_installations_invoice_number"), table_name="kit_installations")
    op.drop_index(op.f("ix_kit_installations_bom_id"), table_name="kit_installations")
    op.drop_index(op.f("ix_kit_installations_status"), table_name="kit_installations")
    op.drop_index(op.f("ix_kit_installations_installation_number"), table_name="kit_installations")
    op.drop_table("kit_installations")
