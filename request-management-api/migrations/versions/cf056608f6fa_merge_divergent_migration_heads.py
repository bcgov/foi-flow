"""Merge divergent FOI migration heads.

Revision ID: cf056608f6fa
Revises: 7d9c2e4f1a6b, b41d590e3a20, c01e2a8c31f2

Reconcile the user preferences, template cleanup,
and workflow outbox migration branches.
"""

revision = "cf056608f6fa"

down_revision = (
    "7d9c2e4f1a6b",
    "b41d590e3a20",
    "c01e2a8c31f2",
)

branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
