"""Merge CRM and Inventory migration heads

Revision ID: 919b711665a1
Revises: 20261130_add_app_is_archived, 20261130_inv_issue_line_done
Create Date: 2026-12-01 10:39:10.074338

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '919b711665a1'
down_revision: Union[str, None] = ('20261130_add_app_is_archived', '20261130_inv_issue_line_done')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass
