"""add declaration column to document_sequences

Revision ID: 20261212_add_declaration_to_doc_sequences
Revises: 20261212_sales_quotations
Create Date: 2026-12-12 16:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '20261212_add_declaration_to_doc_sequences'
down_revision: Union[str, None] = '20261212_sales_quotations'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('document_sequences', schema=None) as batch_op:
        batch_op.add_column(sa.Column('declaration', sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('document_sequences', schema=None) as batch_op:
        batch_op.drop_column('declaration')
