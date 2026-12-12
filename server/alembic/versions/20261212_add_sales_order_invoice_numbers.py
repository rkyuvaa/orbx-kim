"""add order_no and invoice_no to sales_quotations and seed sales sequences

Revision ID: 20261212_sales_numbering
Revises: 20261211_vs_invoice_no
Create Date: 2026-12-12
"""

from alembic import op
import sqlalchemy as sa


revision = "20261212_sales_numbering"
down_revision = "20261212_add_declaration_to_doc_sequences"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("sales_quotations") as batch_op:
        batch_op.add_column(sa.Column("order_no", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("invoice_no", sa.String(length=64), nullable=True))
        batch_op.create_index("ix_sales_quotations_order_no", ["order_no"], unique=True)
        batch_op.create_index("ix_sales_quotations_invoice_no", ["invoice_no"], unique=True)

    conn = op.get_bind()
    # Normalize legacy uppercase SALES_QUOTE row if present
    conn.execute(
        sa.text(
            "UPDATE document_sequences SET document_type = 'sales_quote' WHERE document_type = 'SALES_QUOTE'"
        )
    )

    for doc_type, name, desc, prefix in [
        ("sales_quote", "Sales Quotation", "Auto-generated Sales Quotation number", "SQ-"),
        ("sales_order", "Sales Order", "Auto-generated Sales Order number", "SO-"),
        ("sales_invoice", "Sales Tax Invoice", "Auto-generated Sales Tax Invoice number", "SINV-"),
    ]:
        existing = conn.execute(
            sa.text("SELECT id FROM document_sequences WHERE lower(document_type) = :dt"),
            {"dt": doc_type},
        ).fetchone()
        if not existing:
            conn.execute(
                sa.text(
                    """
                    INSERT INTO document_sequences
                      (document_type, name, description, prefix, padding, next_number, suffix, is_active)
                    VALUES
                      (:dt, :name, :desc, :prefix, 4, 1, '', true)
                    """
                ),
                {"dt": doc_type, "name": name, "desc": desc, "prefix": prefix},
            )


def downgrade() -> None:
    with op.batch_alter_table("sales_quotations") as batch_op:
        batch_op.drop_index("ix_sales_quotations_invoice_no")
        batch_op.drop_index("ix_sales_quotations_order_no")
        batch_op.drop_column("invoice_no")
        batch_op.drop_column("order_no")
