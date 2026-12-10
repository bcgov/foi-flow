"""FOIMOD-5410: retain the correctly named acknowledgement template.

Revision ID: e4a8b2c71d60
Revises: d9b7f6e31a52

The misspelled General duplicate was removed from DEV/TEST under FOIMOD-5454,
but is still active in the observed PROD baseline. The 5410 migration instead
retired the correctly named Personal template. Correct those flags without
inserting or deleting records, changing request types, or altering S3 paths.
"""
import logging

from alembic import op
import sqlalchemy as sa

revision = "e4a8b2c71d60"
down_revision = "d9b7f6e31a52"
branch_labels = None
depends_on = None

log = logging.getLogger(__name__)
KEEP = (
    "PAckIndividualandOthOutofProvCountry",
    "P - Ack - Individual and Others - Out of Province or Country",
    "Personal",
)
RETIRE = (
    "PAckIndandOthOutofProvorCountry",
    "P - Ack - Invididuals and Others - Out of Province or Country",
    "General",
)


def _path(identity):
    return "/TEMPLATES/EMAILS/SYNCFUSION/" + identity[1] + ".docx"


def _find(connection, identity, expected_active, optional=False):
    filename, name, requesttype = identity
    params = dict(filename=filename, name=name, path=_path(identity))
    sql = '''SELECT templateid, filename, templatename, requesttype, isactive, documentpath
             FROM public."Template"
             WHERE filename = :filename OR templatename = :name OR documentpath = :path'''
    if connection.dialect.name == "postgresql":
        sql += " FOR UPDATE"
    rows = connection.execute(sa.text(sql), params).mappings().all()
    if not rows and optional:
        return None
    if len(rows) != 1:
        raise RuntimeError(f"FOIMOD-5410 correction: expected one unique record for {filename}, found {len(rows)}")
    row = rows[0]
    if (row["filename"], row["templatename"], row["requesttype"], row["documentpath"]) != (
        filename, name, requesttype, params["path"]
    ) or row["isactive"] != expected_active:
        raise RuntimeError(f"FOIMOD-5410 correction: unexpected metadata or active state for {filename}; review before proceeding")
    return row["templateid"]


def _set_active(connection, identity, templateid, previous, desired):
    filename, name, requesttype = identity
    result = connection.execute(sa.text('''
        UPDATE public."Template"
        SET isactive = :desired
        WHERE templateid = :templateid AND filename = :filename
          AND templatename = :name AND requesttype = :requesttype
          AND documentpath = :path AND isactive = :previous
    '''), dict(templateid=templateid, filename=filename, name=name,
               requesttype=requesttype, path=_path(identity), previous=previous, desired=desired))
    if result.rowcount != 1:
        raise RuntimeError(f"FOIMOD-5410 correction: unexpected update count for {filename}; aborting")
    log.info("FOIMOD-5410 correction: %s isactive=%s", filename, desired)


def _change(upgrading):
    connection = op.get_bind()
    # Validate both records before updating either. An absent duplicate is valid.
    # Reject unexpected flags rather than guessing their prior state on downgrade.
    keep_id = _find(connection, KEEP, not upgrading)
    retire_id = _find(connection, RETIRE, upgrading, optional=True)
    _set_active(connection, KEEP, keep_id, not upgrading, upgrading)
    if retire_id is not None:
        _set_active(connection, RETIRE, retire_id, upgrading, not upgrading)
    else:
        log.info("FOIMOD-5410 correction: misspelled duplicate absent; no record inserted")
    _find(connection, KEEP, upgrading)
    _find(connection, RETIRE, not upgrading, optional=True)


def upgrade():
    _change(True)


def downgrade():
    # Restore the immediately preceding revision's flags only. Never recreate
    # the duplicate where it was previously absent. Coordinate any rollback.
    _change(False)
