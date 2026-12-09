"""Add lost_remarks column to applications table

Revision ID: 20261209_add_lost_remarks
Revises: 20261207_line_completion, 20261208_inv_loc_default
Create Date: 2026-12-09
"""

from alembic import op
import sqlalchemy as sa


revision = "20261209_add_lost_remarks"
down_revision = ("20261207_line_completion", "20261208_inv_loc_default")
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("applications")}
    if "lost_remarks" not in columns:
        op.add_column("applications", sa.Column("lost_remarks", sa.Text(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("applications")}
    if "lost_remarks" in columns:
        with op.batch_alter_table("applications") as batch_op:
            batch_op.drop_column("lost_remarks")
