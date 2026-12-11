"""add vs_services table and tax_pct to vs_service_costs

Revision ID: 20261211_vs_services
Revises: 20261207_line_completion
Create Date: 2026-12-11 11:10:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "20261211_vs_services"
down_revision = "20261209_add_lost_remarks"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "vs_services" not in tables:
        op.create_table(
            "vs_services",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("rate", sa.Float(), nullable=False, server_default="0.0"),
            sa.Column("tax_pct", sa.Float(), nullable=False, server_default="0.0"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        )
        op.create_index(op.f("ix_vs_services_name"), "vs_services", ["name"], unique=True)

    if "vs_service_costs" in tables:
        cols = {c["name"] for c in inspector.get_columns("vs_service_costs")}
        if "tax_pct" not in cols:
            op.add_column(
                "vs_service_costs",
                sa.Column("tax_pct", sa.Float(), nullable=False, server_default="0.0"),
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "vs_service_costs" in tables:
        cols = {c["name"] for c in inspector.get_columns("vs_service_costs")}
        if "tax_pct" in cols:
            op.drop_column("vs_service_costs", "tax_pct")

    if "vs_services" in tables:
        op.drop_index(op.f("ix_vs_services_name"), table_name="vs_services")
        op.drop_table("vs_services")
