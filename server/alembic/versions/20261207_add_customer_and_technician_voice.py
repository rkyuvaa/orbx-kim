"""add customer_voice and technician_voice to vs_technician_advice

Revision ID: 20261207_cus_tech_voice
Revises: 20261202_vs_breakdown_wf
Create Date: 2026-12-07 10:54:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "20261207_cus_tech_voice"
down_revision = "20261202_vs_breakdown_wf"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "vs_technician_advice" not in inspector.get_table_names():
        return

    existing_cols = {col["name"] for col in inspector.get_columns("vs_technician_advice")}
    if "customer_voice" not in existing_cols:
        op.add_column("vs_technician_advice", sa.Column("customer_voice", sa.Text(), nullable=True))
    if "technician_voice" not in existing_cols:
        op.add_column("vs_technician_advice", sa.Column("technician_voice", sa.Text(), nullable=True))

    op.execute(
        sa.text(
            "UPDATE vs_technician_advice SET customer_voice = issue_to_resolve WHERE customer_voice IS NULL"
        )
    )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "vs_technician_advice" not in inspector.get_table_names():
        return

    existing_cols = {col["name"] for col in inspector.get_columns("vs_technician_advice")}
    if "technician_voice" in existing_cols:
        op.drop_column("vs_technician_advice", "technician_voice")
    if "customer_voice" in existing_cols:
        op.drop_column("vs_technician_advice", "customer_voice")
