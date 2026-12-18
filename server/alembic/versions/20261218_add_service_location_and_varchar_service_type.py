"""add service_location and convert service_type to varchar

Revision ID: 20261218_add_service_location_and_varchar_service_type
Revises: 20261218_add_can_iot_data_urls_to_vs_complaints
Create Date: 2026-12-18 18:35:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "20261218_add_service_location_and_varchar_service_type"
down_revision = "20261218_add_can_iot_data_urls_to_vs_complaints"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {col["name"] for col in inspector.get_columns("vs_complaints")}

    if "service_location" not in cols:
        op.add_column("vs_complaints", sa.Column("service_location", sa.String(length=120), nullable=True))

    if bind.dialect.name == "postgresql":
        row = bind.execute(
            sa.text(
                "SELECT data_type FROM information_schema.columns "
                "WHERE table_schema = current_schema() AND table_name = 'vs_complaints' AND column_name = 'service_type'"
            )
        ).fetchone()
        if row and row[0] != "character varying":
            op.execute(sa.text("ALTER TABLE vs_complaints ALTER COLUMN service_type DROP DEFAULT"))
            op.execute(
                sa.text(
                    "ALTER TABLE vs_complaints ALTER COLUMN service_type TYPE VARCHAR(100) "
                    "USING service_type::text"
                )
            )
            op.execute(sa.text("ALTER TABLE vs_complaints ALTER COLUMN service_type SET DEFAULT 'GENERAL'"))

    # Seed default service_type dropdown options if none exist yet
    if "crm_dropdown_options" in inspector.get_table_names():
        existing = bind.execute(
            sa.text("SELECT COUNT(*) FROM crm_dropdown_options WHERE category = 'service_type'")
        ).scalar()
        if not existing:
            op.execute(
                sa.text(
                    "INSERT INTO crm_dropdown_options (category, label, value, order_index, is_active) "
                    "VALUES "
                    "('service_type', 'Warranty / Free Service', 'FREE', 0, true), "
                    "('service_type', 'Paid Service', 'PAID', 1, true)"
                )
            )


def downgrade() -> None:
    op.drop_column("vs_complaints", "service_location")
