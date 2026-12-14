"""add PDI fields to vs_complaints

Revision ID: 20261214_add_pdi_to_vs_complaints
Revises: 20261213_remove_inv_bins
Create Date: 2026-12-14
"""

from alembic import op
import sqlalchemy as sa


revision = "20261214_add_pdi_to_vs_complaints"
down_revision = "20261213_remove_inv_bins"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "vs_complaints" not in inspector.get_table_names():
        return
    existing = {c["name"] for c in inspector.get_columns("vs_complaints")}
    if "pdi_motor_condition" not in existing:
        op.add_column("vs_complaints", sa.Column("pdi_motor_condition", sa.String(20), nullable=True))
    if "pdi_charger" not in existing:
        op.add_column("vs_complaints", sa.Column("pdi_charger", sa.String(5), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "vs_complaints" not in inspector.get_table_names():
        return
    existing = {c["name"] for c in inspector.get_columns("vs_complaints")}
    if "pdi_charger" in existing:
        op.drop_column("vs_complaints", "pdi_charger")
    if "pdi_motor_condition" in existing:
        op.drop_column("vs_complaints", "pdi_motor_condition")
