"""add city and state to applications

Revision ID: 20261219_add_city_state_to_applications
Revises: 20261218_add_service_location_and_varchar_service_type
Create Date: 2026-12-19 10:50:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "20261219_add_city_state_to_applications"
down_revision = "20261218_add_service_location_and_varchar_service_type"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("applications")}

    if "city" not in cols:
        op.add_column("applications", sa.Column("city", sa.String(length=100), nullable=True))
    if "state" not in cols:
        op.add_column("applications", sa.Column("state", sa.String(length=100), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("applications")}

    if "state" in cols:
        op.drop_column("applications", "state")
    if "city" in cols:
        op.drop_column("applications", "city")
