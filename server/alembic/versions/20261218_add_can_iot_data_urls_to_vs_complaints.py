"""add can_data_url and iot_data_url to vs_complaints

Revision ID: 20261218_add_can_iot_data_urls_to_vs_complaints
Revises: 20261215_fix_inv_is_default_boolean
Create Date: 2026-12-18 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "20261218_add_can_iot_data_urls_to_vs_complaints"
down_revision = "20261216_add_user_finance_company"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {col["name"] for col in inspector.get_columns("vs_complaints")}
    if "can_data_url" not in cols:
        op.add_column("vs_complaints", sa.Column("can_data_url", sa.String(length=500), nullable=True))
    if "iot_data_url" not in cols:
        op.add_column("vs_complaints", sa.Column("iot_data_url", sa.String(length=500), nullable=True))


def downgrade() -> None:
    op.drop_column("vs_complaints", "iot_data_url")
    op.drop_column("vs_complaints", "can_data_url")
