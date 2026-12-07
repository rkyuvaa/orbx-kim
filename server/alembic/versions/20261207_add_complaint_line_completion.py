"""add is_completed and completed_at to vs_technician_advice

Revision ID: 20261207_line_completion
Revises: 20261207_cus_tech_voice
Create Date: 2026-12-07 11:33:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "20261207_line_completion"
down_revision = "20261207_cus_tech_voice"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "vs_technician_advice" not in inspector.get_table_names():
        return

    existing_cols = {col["name"] for col in inspector.get_columns("vs_technician_advice")}
    if "is_completed" not in existing_cols:
        op.add_column(
            "vs_technician_advice",
            sa.Column("is_completed", sa.Boolean(), nullable=False, server_default=sa.false()),
        )
    if "completed_at" not in existing_cols:
        op.add_column(
            "vs_technician_advice",
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "vs_technician_advice" not in inspector.get_table_names():
        return

    existing_cols = {col["name"] for col in inspector.get_columns("vs_technician_advice")}
    if "completed_at" in existing_cols:
        op.drop_column("vs_technician_advice", "completed_at")
    if "is_completed" in existing_cols:
        op.drop_column("vs_technician_advice", "is_completed")
