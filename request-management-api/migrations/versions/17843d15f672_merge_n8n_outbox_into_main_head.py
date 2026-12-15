"""Merge the n8n workflow outbox migrations into the current head.

Revision ID: 17843d15f672
Revises: 152ac595076c, c01e2a8c31f2
Create Date: 2026-12-15

1b34e2d861aa and c01e2a8c31f2 were held back from main in release 27.0, so TEST and PROD
moved past 8c62d7b055e1 without them. This merge makes 'db upgrade' run both there. On dev
they are already ancestors of 152ac595076c, so only this empty revision runs.
"""

revision = '17843d15f672'
down_revision = ('152ac595076c', 'c01e2a8c31f2')
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
