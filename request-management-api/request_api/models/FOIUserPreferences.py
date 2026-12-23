from datetime import datetime

from sqlalchemy.dialects.postgresql import JSONB, insert as pg_insert

from .db import db


class FOIUserPreference(db.Model):
    """Server-backed application preferences for an authenticated FOI MOD user."""

    __tablename__ = "FOIUserPreferences"

    # Deliberately uses the normalized authenticated user id returned by
    # AuthHelper.getuserid() rather than depending on the FOIUsers sync table.
    userid = db.Column(
        db.String(255),
        primary_key=True,
        nullable=False
    )

    preferences = db.Column(
        JSONB,
        nullable=False,
        default=dict
    )

    schema_version = db.Column(
        db.Integer,
        nullable=False,
        default=1
    )

    created_at = db.Column(
        db.DateTime,
        nullable=False,
        default=datetime.now
    )

    updated_at = db.Column(
        db.DateTime,
        nullable=True
    )

    @classmethod
    def getbyuserid(cls, userid):
        return (
            db.session
            .query(cls)
            .filter_by(userid=userid)
            .one_or_none()
        )

    @classmethod
    def merge(cls, userid, schema_version, apply_edit):
        """Read, reconcile and write this user's row in one transaction."""
        table = cls.__table__
        locked = db.session.query(cls).filter_by(userid=userid).populate_existing().with_for_update()
        try:
            row = locked.one_or_none()
            if row is None:
                # A missing row cannot be locked. If another writer won the
                # first insert, reapply to its document under the same lock.
                preferences = apply_edit({})
                insert = pg_insert(table).values(
                    userid=userid, preferences=preferences, schema_version=schema_version
                ).on_conflict_do_nothing(index_elements=[table.c.userid]).returning(table.c.userid)
                if db.session.execute(insert).scalar() is not None:
                    db.session.commit()
                    return preferences
                row = locked.one()

            if row.schema_version != schema_version or not isinstance(row.preferences, dict):
                raise ValueError("Incompatible stored preference document")
            preferences = apply_edit(row.preferences)
            row.preferences = preferences
            row.updated_at = datetime.now()
            db.session.commit()
            return preferences
        except Exception:
            db.session.rollback()
            raise

    @classmethod
    def _build_upsert_statement(cls, userid, preferences, schema_version):
        # A single PostgreSQL statement avoids a race when two sessions
        # create a user's first preference document concurrently.
        now = datetime.now()
        insert_statement = pg_insert(cls.__table__).values(
            userid=userid,
            preferences=preferences,
            schema_version=schema_version,
            created_at=now
        )

        return insert_statement.on_conflict_do_update(
            index_elements=[cls.__table__.c.userid],
            set_={
                "preferences": insert_statement.excluded.preferences,
                "schema_version": insert_statement.excluded.schema_version,
                "updated_at": now
            }
        )

    @classmethod
    def upsert(cls, userid, preferences, schema_version):
        try:
            statement = cls._build_upsert_statement(
                userid, preferences, schema_version
            )
            db.session.execute(statement)
            db.session.commit()

            return cls.getbyuserid(userid)

        except Exception:
            db.session.rollback()
            raise

    def asdict(self):
        return {
            "schemaVersion": self.schema_version,
            "preferences": self.preferences or {}
        }
