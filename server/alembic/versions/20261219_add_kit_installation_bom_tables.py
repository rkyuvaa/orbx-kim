"""add kit installation products and bom templates tables

Revision ID: 20261219_add_kit_installation_bom_tables
Revises: 20261219_add_area_to_applications
Create Date: 2026-12-19 15:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261219_add_kit_installation_bom_tables"
down_revision: Union[str, None] = "20261219_add_area_to_applications"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "kit_products",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("part_number", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("serial_number", sa.String(length=120), nullable=True),
        sa.Column("uom", sa.String(length=30), server_default="PCS", nullable=False),
        sa.Column("is_serial_mandatory", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("inv_item_id", sa.Integer(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="1", nullable=False),
        sa.Column("created_by_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.ForeignKeyConstraint(["inv_item_id"], ["inv_items.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_kit_products_part_number"), "kit_products", ["part_number"], unique=True)
    op.create_index(op.f("ix_kit_products_inv_item_id"), "kit_products", ["inv_item_id"], unique=False)

    op.create_table(
        "kit_bom_templates",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("bom_code", sa.String(length=60), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("uom", sa.String(length=30), server_default="KIT", nullable=False),
        sa.Column("version", sa.String(length=20), server_default="1.0", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="1", nullable=False),
        sa.Column("created_by_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_kit_bom_templates_bom_code"), "kit_bom_templates", ["bom_code"], unique=True)

    op.create_table(
        "kit_bom_lines",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("bom_id", sa.Integer(), nullable=False),
        sa.Column("product_id", sa.Integer(), nullable=True),
        sa.Column("part_number", sa.String(length=80), nullable=False),
        sa.Column("product_name", sa.String(length=200), nullable=False),
        sa.Column("serial_number", sa.String(length=120), nullable=True),
        sa.Column("quantity", sa.Numeric(precision=12, scale=3), server_default="1", nullable=False),
        sa.Column("uom", sa.String(length=30), server_default="PCS", nullable=False),
        sa.Column("is_serial_mandatory", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("sort_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.ForeignKeyConstraint(["bom_id"], ["kit_bom_templates.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["product_id"], ["kit_products.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_kit_bom_lines_bom_id"), "kit_bom_lines", ["bom_id"], unique=False)
    op.create_index(op.f("ix_kit_bom_lines_product_id"), "kit_bom_lines", ["product_id"], unique=False)
    op.create_index(op.f("ix_kit_bom_lines_part_number"), "kit_bom_lines", ["part_number"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_kit_bom_lines_part_number"), table_name="kit_bom_lines")
    op.drop_index(op.f("ix_kit_bom_lines_product_id"), table_name="kit_bom_lines")
    op.drop_index(op.f("ix_kit_bom_lines_bom_id"), table_name="kit_bom_lines")
    op.drop_table("kit_bom_lines")

    op.drop_index(op.f("ix_kit_bom_templates_bom_code"), table_name="kit_bom_templates")
    op.drop_table("kit_bom_templates")

    op.drop_index(op.f("ix_kit_products_inv_item_id"), table_name="kit_products")
    op.drop_index(op.f("ix_kit_products_part_number"), table_name="kit_products")
    op.drop_table("kit_products")
