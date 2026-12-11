"""add invoice_no to vs_complaints and seed service_invoice sequence

Revision ID: 20261211_vs_invoice_no
Revises: 20261211_vs_services
Create Date: 2026-12-11
"""

from alembic import op
import sqlalchemy as sa


revision = "20261211_vs_invoice_no"
down_revision = "20261211_vs_services"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("vs_complaints") as batch_op:
        batch_op.add_column(sa.Column("invoice_no", sa.String(length=64), nullable=True))
        batch_op.create_index("ix_vs_complaints_invoice_no", ["invoice_no"], unique=True)

    # Seed configurable document sequence for Service Tax Invoices if not present
    conn = op.get_bind()
    existing = conn.execute(
        sa.text("SELECT id FROM document_sequences WHERE document_type = 'service_invoice'")
    ).fetchone()
    if not existing:
        conn.execute(
            sa.text(
                """
                INSERT INTO document_sequences
                  (document_type, name, description, prefix, padding, next_number, suffix, is_active)
                VALUES
                  ('service_invoice', 'Service Tax Invoice',
                   'Tax Invoice numbering for vehicle service job cards',
                   'SER-BLR-', 4, 1, '', true)
                """
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("vs_complaints") as batch_op:
        batch_op.drop_index("ix_vs_complaints_invoice_no")
        batch_op.drop_column("invoice_no")
