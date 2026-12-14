"""fix inv_locations and inv_brands is_default column type to boolean

Revision ID: 20261215_fix_inv_is_default_boolean
Revises: 20261214_add_pdi_to_vs_complaints
Create Date: 2026-12-15 00:00:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "20261215_fix_inv_is_default_boolean"
down_revision = "20261214_add_pdi_to_vs_complaints"
branch_labels = None
depends_on = None


def _coerce_pg_is_default_to_boolean(table_name: str) -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    row = bind.execute(
        sa.text(
            "SELECT data_type FROM information_schema.columns "
            "WHERE table_schema = current_schema() AND table_name = :tbl AND column_name = 'is_default'"
        ),
        {"tbl": table_name},
    ).fetchone()
    if not row or row[0] == "boolean":
        return

    op.execute(sa.text(f"ALTER TABLE {table_name} ALTER COLUMN is_default DROP DEFAULT"))
    op.execute(
        sa.text(
            f"ALTER TABLE {table_name} ALTER COLUMN is_default TYPE boolean "
            "USING CASE "
            "WHEN lower(coalesce(is_default::text, 'false')) IN ('1', 'true', 't', 'yes', 'y') THEN TRUE "
            "ELSE FALSE END"
        )
    )
    op.execute(sa.text(f"ALTER TABLE {table_name} ALTER COLUMN is_default SET DEFAULT FALSE"))
    op.execute(
        sa.text(f"UPDATE {table_name} SET is_default = FALSE WHERE is_default IS NULL")
    )
    op.execute(sa.text(f"ALTER TABLE {table_name} ALTER COLUMN is_default SET NOT NULL"))


def upgrade() -> None:
    _coerce_pg_is_default_to_boolean("inv_locations")
    _coerce_pg_is_default_to_boolean("inv_brands")


def downgrade() -> None:
    # Keep boolean column type on downgrade; no destructive reversal needed.
    pass
