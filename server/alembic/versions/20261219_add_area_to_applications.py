"""add area to applications

Revision ID: 20261219_add_area_to_applications
Revises: 20261219_add_city_state_to_applications
Create Date: 2026-12-19 11:50:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "20261219_add_area_to_applications"
down_revision = "20261219_add_city_state_to_applications"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("applications")}

    if "area" not in cols:
        op.add_column("applications", sa.Column("area", sa.String(length=120), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("applications")}

    if "area" in cols:
        op.drop_column("applications", "area")
