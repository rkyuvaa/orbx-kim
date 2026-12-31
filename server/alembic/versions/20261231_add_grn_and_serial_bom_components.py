"""add grn and serial bom component snapshot tables

Revision ID: 20261231_bom_serials
Revises: 20261229_add_tracking_cols_to_vs_component_history, 20261230_sales_snapshots
Create Date: 2026-12-31
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261231_bom_serials"
down_revision: Union[str, Sequence[str], None] = (
    "20261229_add_tracking_cols_to_vs_component_history",
    "20261230_sales_snapshots",
)
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table("inv_goods_receipt_line_bom_serials"):
        op.create_table(
            "inv_goods_receipt_line_bom_serials",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "gr_line_id",
                sa.Integer(),
                sa.ForeignKey("inv_goods_receipt_lines.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "bom_id",
                sa.Integer(),
                sa.ForeignKey("kit_bom_templates.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column(
                "bom_line_id",
                sa.Integer(),
                sa.ForeignKey("kit_bom_lines.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("bom_code", sa.String(length=60), nullable=True),
            sa.Column("bom_name", sa.String(length=200), nullable=True),
            sa.Column("bom_version", sa.String(length=20), nullable=True),
            sa.Column("part_number", sa.String(length=80), nullable=False),
            sa.Column("product_name", sa.String(length=200), nullable=False),
            sa.Column("uom", sa.String(length=30), server_default="PCS", nullable=False),
            sa.Column("unit_index", sa.Integer(), server_default="1", nullable=False),
            sa.Column("serial_no", sa.String(length=120), nullable=True),
            sa.Column(
                "is_serial_mandatory",
                sa.Boolean(),
                server_default=sa.text("false") if bind.dialect.name != "sqlite" else sa.text("0"),
                nullable=False,
            ),
        )
        op.create_index(
            "ix_inv_gr_line_bom_serials_gr_line_id",
            "inv_goods_receipt_line_bom_serials",
            ["gr_line_id"],
        )

    if not inspector.has_table("inv_serial_bom_components"):
        op.create_table(
            "inv_serial_bom_components",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "inv_serial_id",
                sa.Integer(),
                sa.ForeignKey("inv_serials.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "bom_id",
                sa.Integer(),
                sa.ForeignKey("kit_bom_templates.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column(
                "bom_line_id",
                sa.Integer(),
                sa.ForeignKey("kit_bom_lines.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("bom_code", sa.String(length=60), nullable=True),
            sa.Column("bom_name", sa.String(length=200), nullable=True),
            sa.Column("bom_version", sa.String(length=20), nullable=True),
            sa.Column("part_number", sa.String(length=80), nullable=False),
            sa.Column("product_name", sa.String(length=200), nullable=False),
            sa.Column("uom", sa.String(length=30), server_default="PCS", nullable=False),
            sa.Column("unit_index", sa.Integer(), server_default="1", nullable=False),
            sa.Column("serial_no", sa.String(length=120), nullable=True),
            sa.Column(
                "is_serial_mandatory",
                sa.Boolean(),
                server_default=sa.text("false") if bind.dialect.name != "sqlite" else sa.text("0"),
                nullable=False,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index(
            "ix_inv_serial_bom_components_inv_serial_id",
            "inv_serial_bom_components",
            ["inv_serial_id"],
        )
        op.create_index(
            "ix_inv_serial_bom_components_serial_no",
            "inv_serial_bom_components",
            ["serial_no"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("inv_serial_bom_components"):
        op.drop_table("inv_serial_bom_components")
    if inspector.has_table("inv_goods_receipt_line_bom_serials"):
        op.drop_table("inv_goods_receipt_line_bom_serials")
