"""Add is_archived column to applications table

Revision ID: 20261130_add_app_is_archived
Revises: 20261130_add_app_notes
Create Date: 2026-11-30
"""

from alembic import op
import sqlalchemy as sa


revision = "20261130_add_app_is_archived"
down_revision = "20261130_add_app_notes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("applications")}
    if "is_archived" not in columns:
        op.add_column(
            "applications",
            sa.Column("is_archived", sa.Boolean(), server_default=sa.text("0"), nullable=False),
        )
        op.create_index("ix_applications_is_archived", "applications", ["is_archived"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("applications")}
    if "is_archived" in columns:
        with op.batch_alter_table("applications") as batch_op:
            batch_op.drop_index("ix_applications_is_archived")
            batch_op.drop_column("is_archived")
