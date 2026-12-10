"""Persistent service announcements and immutable application revision records."""
from .db import db


class FOIAnnouncement(db.Model):
    __tablename__ = "FOIAnnouncements"

    announcementid = db.Column(db.Integer, primary_key=True, autoincrement=True)
    title = db.Column(db.String(120), nullable=False)
    message = db.Column(db.Text, nullable=False)
    link_text = db.Column(db.String(120), nullable=True)
    link_url = db.Column(db.String(2048), nullable=True)
    severity = db.Column(db.String(10), nullable=False)
    status = db.Column(db.String(12), nullable=False)
    starts_at = db.Column(db.DateTime(timezone=True), nullable=False)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False)
    version = db.Column(db.Integer, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False)
    createdby = db.Column(db.String(120), nullable=False)
    updated_at = db.Column(db.DateTime(timezone=True), nullable=False)
    updatedby = db.Column(db.String(120), nullable=False)

    __table_args__ = (
        db.CheckConstraint("severity IN ('info', 'warning', 'critical', 'success')", name="ck_foiannouncement_severity"),
        db.CheckConstraint("status IN ('draft', 'published', 'withdrawn')", name="ck_foiannouncement_status"),
        db.CheckConstraint("expires_at > starts_at", name="ck_foiannouncement_window"),
        db.CheckConstraint("version >= 1", name="ck_foiannouncement_version"),
        db.CheckConstraint("(link_text IS NULL AND link_url IS NULL) OR (link_text IS NOT NULL AND link_url IS NOT NULL)", name="ck_foiannouncement_link_pair"),
        db.Index("ix_foiannouncement_active", "status", "starts_at", "expires_at"),
    )


class FOIAnnouncementHistory(db.Model):
    __tablename__ = "FOIAnnouncementHistory"

    announcementid = db.Column(db.Integer, db.ForeignKey("FOIAnnouncements.announcementid"), primary_key=True)
    version = db.Column(db.Integer, primary_key=True)
    action = db.Column(db.String(12), nullable=False)
    actor = db.Column(db.String(120), nullable=False)
    changed_at = db.Column(db.DateTime(timezone=True), nullable=False)
    snapshot = db.Column(db.JSON, nullable=False)

    __table_args__ = (
        db.CheckConstraint("action IN ('create', 'edit', 'publish', 'withdraw')", name="ck_foiannouncementhistory_action"),
        db.CheckConstraint("version >= 1", name="ck_foiannouncementhistory_version"),
    )
