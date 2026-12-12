"""add PR/PO detail fields and inv_approval_rules table

Revision ID: 20261212_po_pr_details
Revises: 20261211_vs_invoice_no
Create Date: 2026-12-12
"""

from alembic import op
import sqlalchemy as sa


revision = "20261212_po_pr_details"
down_revision = "20261211_vs_invoice_no"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "inv_approval_rules",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("doc_type", sa.String(length=10), nullable=False),
        sa.Column("min_amount", sa.Numeric(14, 2), server_default="0", nullable=False),
        sa.Column("max_amount", sa.Numeric(14, 2), nullable=True),
        sa.Column("auto_approve", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("approver_role_id", sa.Integer(), sa.ForeignKey("roles.id", ondelete="SET NULL"), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="1", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_inv_approval_rules_doc_type", "inv_approval_rules", ["doc_type"])

    with op.batch_alter_table("inv_purchase_requests") as batch_op:
        batch_op.add_column(sa.Column("ship_to_location_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("vendor_reference", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("request_date", sa.Date(), nullable=True))
        batch_op.add_column(sa.Column("expected_date", sa.Date(), nullable=True))
        batch_op.create_index("ix_inv_purchase_requests_ship_to_location_id", ["ship_to_location_id"])
        batch_op.create_foreign_key(
            "fk_inv_pr_ship_to_location", "inv_locations", ["ship_to_location_id"], ["id"], ondelete="SET NULL"
        )

    with op.batch_alter_table("inv_purchase_request_lines") as batch_op:
        batch_op.add_column(sa.Column("unit_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("tax_rate_id", sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            "fk_inv_pr_line_unit", "inv_units", ["unit_id"], ["id"], ondelete="SET NULL"
        )
        batch_op.create_foreign_key(
            "fk_inv_pr_line_tax_rate", "inv_tax_rates", ["tax_rate_id"], ["id"], ondelete="SET NULL"
        )

    with op.batch_alter_table("inv_purchase_orders") as batch_op:
        batch_op.add_column(sa.Column("ship_to_location_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("vendor_reference", sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column("order_date", sa.Date(), nullable=True))
        batch_op.create_index("ix_inv_purchase_orders_ship_to_location_id", ["ship_to_location_id"])
        batch_op.create_foreign_key(
            "fk_inv_po_ship_to_location", "inv_locations", ["ship_to_location_id"], ["id"], ondelete="SET NULL"
        )

    with op.batch_alter_table("inv_purchase_order_lines") as batch_op:
        batch_op.add_column(sa.Column("unit_id", sa.Integer(), nullable=True))
        batch_op.create_foreign_key(
            "fk_inv_po_line_unit", "inv_units", ["unit_id"], ["id"], ondelete="SET NULL"
        )


def downgrade() -> None:
    with op.batch_alter_table("inv_purchase_order_lines") as batch_op:
        batch_op.drop_constraint("fk_inv_po_line_unit", type_="foreignkey")
        batch_op.drop_column("unit_id")

    with op.batch_alter_table("inv_purchase_orders") as batch_op:
        batch_op.drop_constraint("fk_inv_po_ship_to_location", type_="foreignkey")
        batch_op.drop_index("ix_inv_purchase_orders_ship_to_location_id")
        batch_op.drop_column("order_date")
        batch_op.drop_column("vendor_reference")
        batch_op.drop_column("ship_to_location_id")

    with op.batch_alter_table("inv_purchase_request_lines") as batch_op:
        batch_op.drop_constraint("fk_inv_pr_line_tax_rate", type_="foreignkey")
        batch_op.drop_constraint("fk_inv_pr_line_unit", type_="foreignkey")
        batch_op.drop_column("tax_rate_id")
        batch_op.drop_column("unit_id")

    with op.batch_alter_table("inv_purchase_requests") as batch_op:
        batch_op.drop_constraint("fk_inv_pr_ship_to_location", type_="foreignkey")
        batch_op.drop_index("ix_inv_purchase_requests_ship_to_location_id")
        batch_op.drop_column("expected_date")
        batch_op.drop_column("request_date")
        batch_op.drop_column("vendor_reference")
        batch_op.drop_column("ship_to_location_id")

    op.drop_index("ix_inv_approval_rules_doc_type", table_name="inv_approval_rules")
    op.drop_table("inv_approval_rules")
