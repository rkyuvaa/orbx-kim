"""Add finance_company_id column to users table

Revision ID: 20261216_add_user_finance_company
Revises: 20261215_fix_inv_is_default_boolean
Create Date: 2026-12-16
"""

from alembic import op
import sqlalchemy as sa


revision = "20261216_add_user_finance_company"
down_revision = "20261215_fix_inv_is_default_boolean"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("users")}
    indexes = {idx["name"] for idx in inspector.get_indexes("users")}
    fks = {fk["name"] for fk in inspector.get_foreign_keys("users")}

    if "finance_company_id" not in columns:
        with op.batch_alter_table("users") as batch_op:
            batch_op.add_column(sa.Column("finance_company_id", sa.Integer(), nullable=True))
            batch_op.create_foreign_key(
                "fk_users_finance_company_id",
                "finance_companies",
                ["finance_company_id"],
                ["id"],
                ondelete="SET NULL",
            )
    elif "fk_users_finance_company_id" not in fks and bind.dialect.name != "sqlite":
        op.create_foreign_key(
            "fk_users_finance_company_id",
            "users",
            "finance_companies",
            ["finance_company_id"],
            ["id"],
            ondelete="SET NULL",
        )

    if "ix_users_finance_company_id" not in indexes:
        op.create_index("ix_users_finance_company_id", "users", ["finance_company_id"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("users")}
    indexes = {idx["name"] for idx in inspector.get_indexes("users")}

    if "ix_users_finance_company_id" in indexes:
        op.drop_index("ix_users_finance_company_id", table_name="users")

    if "finance_company_id" in columns:
        with op.batch_alter_table("users") as batch_op:
            batch_op.drop_constraint("fk_users_finance_company_id", type_="foreignkey")
            batch_op.drop_column("finance_company_id")
