"""link sales quotations to inventory indents and store serial numbers on sales lines

Revision ID: 20261228_sales_indent_serials
Revises: 20261228_add_inv_serials_table
Create Date: 2026-12-28
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261228_sales_indent_serials"
down_revision: Union[str, None] = "20261228_add_inv_serials_table"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    op.alter_column("inv_issues", "complaint_id", existing_type=sa.Integer(), nullable=True)
    issue_cols = {c["name"] for c in inspector.get_columns("inv_issues")}
    if "sales_quotation_id" not in issue_cols:
        op.add_column(
            "inv_issues",
            sa.Column(
                "sales_quotation_id",
                sa.Integer(),
                sa.ForeignKey("sales_quotations.id", ondelete="SET NULL"),
                nullable=True,
            ),
        )
        op.create_index("ix_inv_issues_sales_quotation_id", "inv_issues", ["sales_quotation_id"])

    issue_line_cols = {c["name"] for c in inspector.get_columns("inv_issue_lines")}
    if "sales_quotation_line_id" not in issue_line_cols:
        op.add_column(
            "inv_issue_lines",
            sa.Column(
                "sales_quotation_line_id",
                sa.Integer(),
                sa.ForeignKey("sales_quotation_lines.id", ondelete="SET NULL"),
                nullable=True,
            ),
        )
    op.alter_column(
        "inv_issue_lines",
        "serial_no",
        existing_type=sa.String(length=80),
        type_=sa.Text(),
        existing_nullable=False,
    )

    sq_line_cols = {c["name"] for c in inspector.get_columns("sales_quotation_lines")}
    if "serial_numbers" not in sq_line_cols:
        op.add_column(
            "sales_quotation_lines",
            sa.Column("serial_numbers", sa.Text(), nullable=True),
        )


def downgrade() -> None:
    op.drop_column("sales_quotation_lines", "serial_numbers")
    op.alter_column(
        "inv_issue_lines",
        "serial_no",
        existing_type=sa.Text(),
        type_=sa.String(length=80),
        existing_nullable=False,
    )
    op.drop_column("inv_issue_lines", "sales_quotation_line_id")
    op.drop_index("ix_inv_issues_sales_quotation_id", table_name="inv_issues")
    op.drop_column("inv_issues", "sales_quotation_id")
    op.alter_column("inv_issues", "complaint_id", existing_type=sa.Integer(), nullable=False)
