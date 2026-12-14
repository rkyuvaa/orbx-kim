"""remove inventory bins

Revision ID: 20261213_remove_inv_bins
Revises: 20261212_sales_numbering
Create Date: 2026-12-13
"""

from alembic import op
import sqlalchemy as sa


revision = "20261213_remove_inv_bins"
down_revision = "20261212_sales_numbering"
branch_labels = None
depends_on = None

_BIN_COLUMNS = [
    ("inv_stock_balances", "bin_id"),
    ("inv_stock_moves", "bin_id"),
    ("inv_goods_receipt_lines", "bin_id"),
    ("inv_issue_lines", "bin_id"),
    ("inv_return_lines", "bin_id"),
    ("inv_transfer_lines", "from_bin_id"),
    ("inv_transfer_lines", "to_bin_id"),
    ("inv_adjustment_lines", "bin_id"),
    ("vs_part_reservations", "bin_id"),
]


def upgrade() -> None:
    op.drop_constraint("uq_inv_stock_balance_key", "inv_stock_balances", type_="unique")
    for table, column in _BIN_COLUMNS:
        op.drop_column(table, column)
    op.create_unique_constraint(
        "uq_inv_stock_balance_key",
        "inv_stock_balances",
        ["item_id", "store_id", "location_id", "batch_no", "serial_no", "expiry_date"],
    )
    op.drop_table("inv_bins")


def downgrade() -> None:
    op.create_table(
        "inv_bins",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "location_id",
            sa.Integer(),
            sa.ForeignKey("inv_locations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("code", sa.String(40), nullable=False),
        sa.Column("is_default", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="1", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_inv_bins_location_id", "inv_bins", ["location_id"])
    op.create_index("ix_inv_bins_code", "inv_bins", ["code"])
    op.drop_constraint("uq_inv_stock_balance_key", "inv_stock_balances", type_="unique")
    for table, column in _BIN_COLUMNS:
        op.add_column(
            table,
            sa.Column(
                column,
                sa.Integer(),
                sa.ForeignKey("inv_bins.id", ondelete="RESTRICT"),
                nullable=True,
            ),
        )
    op.create_unique_constraint(
        "uq_inv_stock_balance_key",
        "inv_stock_balances",
        ["item_id", "store_id", "location_id", "bin_id", "batch_no", "serial_no", "expiry_date"],
    )
