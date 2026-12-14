"""Align the OIPC extension application S3 path with its display name.

Revision ID: d9b7f6e31a52
Revises: 46b9664d8dd1

Deploy the approved DOCX at the new path before upgrading. Retain the old
object for rollback. Preserve the stable filename, ID and all other metadata.
"""
from alembic import op
import sqlalchemy as sa

revision = "d9b7f6e31a52"
down_revision = "46b9664d8dd1"
branch_labels = None
depends_on = None

FILENAME = "AOIPCFirstTimeExtension"
NAME = "A - OIPC - Time Extension Application"
OLD_PATH = "/TEMPLATES/EMAILS/SYNCFUSION/A - OIPC - First Time Extension.docx"
NEW_PATH = "/TEMPLATES/EMAILS/SYNCFUSION/A - OIPC - Time Extension Application.docx"


def _change_path(source, destination):
    # Require a unique, active template and the exact expected source path.
    # Refuse collisions, including inactive rows, instead of guessing.
    result = op.get_bind().execute(sa.text('''
        UPDATE public."Template" AS t
        SET documentpath = :destination
        WHERE t.filename = :filename
          AND t.templatename = :name
          AND t.isactive = TRUE
          AND t.documentpath = :source
          AND (SELECT COUNT(*) FROM public."Template" AS candidate
               WHERE candidate.filename = :filename
                  OR candidate.templatename = :name
                  OR candidate.documentpath IN (:source, :destination)) = 1
    '''), {
        "filename": FILENAME, "name": NAME,
        "source": source, "destination": destination,
    })
    if result.rowcount != 1:
        raise RuntimeError(
            "OIPC template document path: expected one unique active template "
            "at the original path; inspect metadata before continuing"
        )


def upgrade():
    _change_path(OLD_PATH, NEW_PATH)


def downgrade():
    _change_path(NEW_PATH, OLD_PATH)
