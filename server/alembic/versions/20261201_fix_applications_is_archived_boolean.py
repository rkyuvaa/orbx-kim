"""Ensure applications.is_archived is boolean on PostgreSQL

Revision ID: 20261201_fix_is_archived_bool
Revises: 919b711665a1
Create Date: 2026-12-01
"""

from alembic import op
import sqlalchemy as sa


revision = "20261201_fix_is_archived_bool"
down_revision = "919b711665a1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"]: c for c in inspector.get_columns("applications")}
    col = cols.get("is_archived")
    if col is None:
        op.add_column(
            "applications",
            sa.Column("is_archived", sa.Boolean(), server_default=sa.false(), nullable=False),
        )
        return

    if bind.dialect.name == "postgresql" and not isinstance(col["type"], sa.Boolean):
        op.execute(sa.text("ALTER TABLE applications ALTER COLUMN is_archived DROP DEFAULT"))
        op.execute(
            sa.text(
                """
                ALTER TABLE applications
                ALTER COLUMN is_archived TYPE BOOLEAN
                USING (
                    CASE
                        WHEN lower(trim(coalesce(is_archived::text, 'false'))) IN ('1', 'true', 't', 'yes', 'y')
                            THEN TRUE
                        ELSE FALSE
                    END
                )
                """
            )
        )
        op.execute(sa.text("ALTER TABLE applications ALTER COLUMN is_archived SET DEFAULT FALSE"))
        op.execute(sa.text("UPDATE applications SET is_archived = FALSE WHERE is_archived IS NULL"))
        op.execute(sa.text("ALTER TABLE applications ALTER COLUMN is_archived SET NOT NULL"))


def downgrade() -> None:
    pass
