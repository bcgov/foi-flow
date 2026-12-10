"""Add service announcement persistence and revision history."""
from alembic import op
import sqlalchemy as sa

revision = "59ba87a35ce7"
down_revision = "e4a8b2c71d60"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "FOIAnnouncements",
        sa.Column("announcementid", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("link_text", sa.String(length=120), nullable=True),
        sa.Column("link_url", sa.String(length=2048), nullable=True),
        sa.Column("severity", sa.String(length=10), nullable=False),
        sa.Column("status", sa.String(length=12), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("createdby", sa.String(length=120), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updatedby", sa.String(length=120), nullable=False),
        sa.PrimaryKeyConstraint("announcementid"),
        sa.CheckConstraint("severity IN ('info', 'warning', 'critical', 'success')", name="ck_foiannouncement_severity"),
        sa.CheckConstraint("status IN ('draft', 'published', 'withdrawn')", name="ck_foiannouncement_status"),
        sa.CheckConstraint("expires_at > starts_at", name="ck_foiannouncement_window"),
        sa.CheckConstraint("version >= 1", name="ck_foiannouncement_version"),
        sa.CheckConstraint("(link_text IS NULL AND link_url IS NULL) OR (link_text IS NOT NULL AND link_url IS NOT NULL)", name="ck_foiannouncement_link_pair"),
    )
    op.create_index("ix_foiannouncement_active", "FOIAnnouncements", ["status", "starts_at", "expires_at"])
    op.create_table(
        "FOIAnnouncementHistory",
        sa.Column("announcementid", sa.Integer(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("action", sa.String(length=12), nullable=False),
        sa.Column("actor", sa.String(length=120), nullable=False),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(["announcementid"], ["FOIAnnouncements.announcementid"]),
        sa.PrimaryKeyConstraint("announcementid", "version"),
        sa.CheckConstraint("action IN ('create', 'edit', 'publish', 'withdraw')", name="ck_foiannouncementhistory_action"),
        sa.CheckConstraint("version >= 1", name="ck_foiannouncementhistory_version"),
    )


def downgrade():
    op.drop_table("FOIAnnouncementHistory")
    op.drop_index("ix_foiannouncement_active", table_name="FOIAnnouncements")
    op.drop_table("FOIAnnouncements")
