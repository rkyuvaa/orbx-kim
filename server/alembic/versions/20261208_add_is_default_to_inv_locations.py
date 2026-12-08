"""add is_default to inv_locations

Revision ID: 20261208_inv_loc_default
Revises: 919b711665a1
Create Date: 2026-12-08
"""

from alembic import op
import sqlalchemy as sa


revision = "20261208_inv_loc_default"
down_revision = "919b711665a1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "inv_locations",
        sa.Column("is_default", sa.Boolean(), server_default="0", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("inv_locations", "is_default")
