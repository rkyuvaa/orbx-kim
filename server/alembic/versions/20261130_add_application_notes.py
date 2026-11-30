"""Add notes column to applications table

Revision ID: 20261130_add_app_notes
Revises: 20261128_expand_inv_items
Create Date: 2026-11-30
"""

from alembic import op
import sqlalchemy as sa


revision = "20261130_add_app_notes"
down_revision = "20261128_expand_inv_items"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("applications")}
    if "notes" not in columns:
        op.add_column("applications", sa.Column("notes", sa.Text(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("applications")}
    if "notes" in columns:
        with op.batch_alter_table("applications") as batch_op:
            batch_op.drop_column("notes")
