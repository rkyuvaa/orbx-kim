"""Make inv_issue_lines store-agnostic and add done tracking

Revision ID: 20261130_inv_issue_line_done
Revises: 20261128_expand_inv_items
Create Date: 2026-11-30 15:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '20261130_inv_issue_line_done'
down_revision: Union[str, None] = '20261128_expand_inv_items'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if 'inv_issue_lines' not in inspector.get_table_names():
        return
    existing = {c["name"] for c in inspector.get_columns('inv_issue_lines')}

    with op.batch_alter_table('inv_issue_lines') as batch_op:
        batch_op.alter_column('store_id', existing_type=sa.Integer(), nullable=True)
        batch_op.alter_column('location_id', existing_type=sa.Integer(), nullable=True)
        batch_op.alter_column('bin_id', existing_type=sa.Integer(), nullable=True)
        if 'is_done' not in existing:
            batch_op.add_column(sa.Column('is_done', sa.Boolean(), nullable=False, server_default='0'))
        if 'done_at' not in existing:
            batch_op.add_column(sa.Column('done_at', sa.DateTime(timezone=True), nullable=True))
        if 'done_by_id' not in existing:
            batch_op.add_column(sa.Column('done_by_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL', name='fk_inv_issue_lines_done_by'), nullable=True))


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if 'inv_issue_lines' not in inspector.get_table_names():
        return
    existing = {c["name"] for c in inspector.get_columns('inv_issue_lines')}

    with op.batch_alter_table('inv_issue_lines') as batch_op:
        for col in ['done_by_id', 'done_at', 'is_done']:
            if col in existing:
                batch_op.drop_column(col)
        batch_op.alter_column('store_id', existing_type=sa.Integer(), nullable=False)
        batch_op.alter_column('location_id', existing_type=sa.Integer(), nullable=False)
        batch_op.alter_column('bin_id', existing_type=sa.Integer(), nullable=False)