"""add sales_templates and sales_quotations tables

Revision ID: 20261212_sales_quotations
Revises: 20261212_po_pr_details
Create Date: 2026-12-12
"""

from alembic import op
import sqlalchemy as sa


revision = "20261212_sales_quotations"
down_revision = "20261212_po_pr_details"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "sales_templates",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="1", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_sales_templates_name", "sales_templates", ["name"], unique=True)

    op.create_table(
        "sales_template_lines",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("template_id", sa.Integer(), sa.ForeignKey("sales_templates.id", ondelete="CASCADE"), nullable=False),
        sa.Column("item_id", sa.Integer(), sa.ForeignKey("inv_items.id", ondelete="SET NULL"), nullable=True),
        sa.Column("product_name", sa.String(length=200), nullable=False),
        sa.Column("qty", sa.Numeric(14, 3), server_default="1", nullable=False),
        sa.Column("unit_id", sa.Integer(), sa.ForeignKey("inv_units.id", ondelete="SET NULL"), nullable=True),
        sa.Column("unit_name", sa.String(length=60), nullable=True),
        sa.Column("unit_price", sa.Numeric(14, 2), server_default="0", nullable=False),
        sa.Column("tax_rate_id", sa.Integer(), sa.ForeignKey("inv_tax_rates.id", ondelete="SET NULL"), nullable=True),
        sa.Column("tax_pct", sa.Numeric(5, 2), server_default="0", nullable=False),
    )
    op.create_index("ix_sales_template_lines_template_id", "sales_template_lines", ["template_id"])
    op.create_index("ix_sales_template_lines_item_id", "sales_template_lines", ["item_id"])

    op.create_table(
        "sales_quotations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("quote_no", sa.String(length=64), nullable=False),
        sa.Column(
            "status",
            sa.Enum("DRAFT", "SENT", "CONFIRMED", "INVOICED", "CANCELLED", name="salesquotestatus"),
            server_default="DRAFT",
            nullable=False,
        ),
        sa.Column("customer_name", sa.String(length=200), nullable=False),
        sa.Column("customer_address", sa.Text(), nullable=True),
        sa.Column("city", sa.String(length=100), nullable=True),
        sa.Column("pin_code", sa.String(length=20), nullable=True),
        sa.Column("customer_phone", sa.String(length=30), nullable=True),
        sa.Column("template_id", sa.Integer(), sa.ForeignKey("sales_templates.id", ondelete="SET NULL"), nullable=True),
        sa.Column("quote_date", sa.Date(), nullable=False),
        sa.Column("expiry_date", sa.Date(), nullable=False),
        sa.Column(
            "finance_company_id",
            sa.Integer(),
            sa.ForeignKey("finance_companies.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("vehicle_number", sa.String(length=60), nullable=True),
        sa.Column("chassis_number", sa.String(length=80), nullable=True),
        sa.Column("do_number", sa.String(length=80), nullable=True),
        sa.Column("down_payment", sa.Numeric(14, 2), server_default="0", nullable=False),
        sa.Column("balance_by_finance", sa.Numeric(14, 2), server_default="0", nullable=False),
        sa.Column("subtotal", sa.Numeric(14, 2), server_default="0", nullable=False),
        sa.Column("tax_total", sa.Numeric(14, 2), server_default="0", nullable=False),
        sa.Column("grand_total", sa.Numeric(14, 2), server_default="0", nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("stock_deducted", sa.Boolean(), server_default="0", nullable=False),
        sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("confirmed_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_sales_quotations_quote_no", "sales_quotations", ["quote_no"], unique=True)
    op.create_index("ix_sales_quotations_status", "sales_quotations", ["status"])
    op.create_index("ix_sales_quotations_customer_name", "sales_quotations", ["customer_name"])
    op.create_index("ix_sales_quotations_template_id", "sales_quotations", ["template_id"])
    op.create_index("ix_sales_quotations_quote_date", "sales_quotations", ["quote_date"])
    op.create_index("ix_sales_quotations_expiry_date", "sales_quotations", ["expiry_date"])
    op.create_index("ix_sales_quotations_finance_company_id", "sales_quotations", ["finance_company_id"])

    op.create_table(
        "sales_quotation_lines",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "quotation_id", sa.Integer(), sa.ForeignKey("sales_quotations.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("item_id", sa.Integer(), sa.ForeignKey("inv_items.id", ondelete="SET NULL"), nullable=True),
        sa.Column("product_name", sa.String(length=200), nullable=False),
        sa.Column("qty", sa.Numeric(14, 3), server_default="1", nullable=False),
        sa.Column("unit_id", sa.Integer(), sa.ForeignKey("inv_units.id", ondelete="SET NULL"), nullable=True),
        sa.Column("unit_name", sa.String(length=60), nullable=True),
        sa.Column("unit_price", sa.Numeric(14, 2), server_default="0", nullable=False),
        sa.Column("tax_rate_id", sa.Integer(), sa.ForeignKey("inv_tax_rates.id", ondelete="SET NULL"), nullable=True),
        sa.Column("tax_pct", sa.Numeric(5, 2), server_default="0", nullable=False),
        sa.Column("tax_amount", sa.Numeric(14, 2), server_default="0", nullable=False),
        sa.Column("line_total", sa.Numeric(14, 2), server_default="0", nullable=False),
    )
    op.create_index("ix_sales_quotation_lines_quotation_id", "sales_quotation_lines", ["quotation_id"])
    op.create_index("ix_sales_quotation_lines_item_id", "sales_quotation_lines", ["item_id"])


def downgrade() -> None:
    op.drop_table("sales_quotation_lines")
    op.drop_table("sales_quotations")
    op.drop_table("sales_template_lines")
    op.drop_table("sales_templates")
