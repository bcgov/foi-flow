"""FOIMOD-5494: add the Redaction Stamp Coding letter template.

Revision ID: 46b9664d8dd1
Revises: 8c62d7b055e1, b41d590e3a20

Requires the matching DOCX in S3 and the header/footer exclusion configuration.
Based on the FOIMOD-5496 communications template utility.
"""
from alembic import op
import sqlalchemy as sa

revision = '46b9664d8dd1'
down_revision = ('8c62d7b055e1', 'b41d590e3a20')
branch_labels = None
depends_on = None

TEMPLATES_TO_RENAME = [
    # {
    #     'old_name': 'P - Old template name',
    #     'new_name': 'P - New template name',
    # },
]

TEMPLATES_TO_ADD = [
    {
        'templatename': 'A - Attachment - Redaction Stamp Coding',
        'templatetype': 'letter',
        'extension': '.docx',
        'requesttype': 'Both',
    },
    # {
    #     'templatename': 'P - New correspondence template',
    #     'templatetype': 'letter', # letter/email
    #     'extension': '.docx',
    #     'requesttype': 'Both',  # General/Personal/Both
    # },
]

TEMPLATES_TO_DEACTIVATE = [
    # {'templatename': 'P - Template to retire'},
]

def get_filename(templatename):
    return templatename.title().replace("-", "").replace("(", "").replace(")", "").replace(" ", "")

def upgrade():
    connection = op.get_bind()
    for item in TEMPLATES_TO_ADD:
        params = {**item, 'filename': get_filename(item['templatename'])}
        existing = connection.execute(sa.text('''
            SELECT COUNT(*) FROM public."Template"
            WHERE templatename = :templatename
               OR filename = :filename
               OR documentpath = '/TEMPLATES/EMAILS/SYNCFUSION/' || :templatename || '.docx'
        '''), params).scalar_one()
        if existing:
            raise RuntimeError('FOIMOD-5494: conflicting template already exists; inspect before migrating')
    for change in TEMPLATES_TO_RENAME:
        change['new_filename'] = get_filename(change['new_name'])
        connection.execute(
            sa.text('''
                UPDATE public."Template"
                SET templatename = :new_name,
                    documentpath = '/TEMPLATES/EMAILS/SYNCFUSION/' || :new_name || '.docx',
                    filename = :new_filename
                WHERE templatename = :old_name
            '''),
            change,
        )

    for new_template in TEMPLATES_TO_ADD:
        new_template['filename'] = get_filename(new_template['templatename'])
        connection.execute(
            sa.text('''
                INSERT INTO public."Template" (
                    templatename, filename, templatetype, extension, isactive,
                    requesttype, documentpath, encodedcontent, createdby, createdat
                ) VALUES (
                    :templatename, :filename, :templatetype, '.docx', True,
                    :requesttype,
                    '/TEMPLATES/EMAILS/SYNCFUSION/' || :templatename || '.docx',
                    '', 'template_migration_file',
                    CURRENT_TIMESTAMP
                )
            '''),
            new_template,
        )

    for removed_template in TEMPLATES_TO_DEACTIVATE:
        connection.execute(
            sa.text('''
                UPDATE public."Template"
                SET isactive = FALSE
                WHERE templatename = :templatename
            '''),
            removed_template,
        )


def downgrade():
    connection = op.get_bind()
    # Reverse upgrade order so names still match when lists overlap.
    for removed_template in reversed(TEMPLATES_TO_DEACTIVATE):
        connection.execute(
            sa.text('''
                UPDATE public."Template"
                SET isactive = TRUE
                WHERE templatename = :templatename
            '''),
            removed_template,
        )

    # Delete ONLY records introduced by this revision, not retired templates.
    # Before rollback, check for correspondence referencing these new records.
    for new_template in reversed(TEMPLATES_TO_ADD):
        # Check for correspondence references before attempting a downgrade.
        parameters = {**new_template, 'filename': get_filename(new_template['templatename'])}
        result = connection.execute(
            sa.text('''
                DELETE FROM public."Template"
                WHERE templatename = :templatename
                  AND filename = :filename
                  AND documentpath = '/TEMPLATES/EMAILS/SYNCFUSION/' || :templatename || '.docx'
                  AND createdby = 'template_migration_file'
            '''),
            parameters,
        )
        if result.rowcount != 1:
            raise RuntimeError('FOIMOD-5494: expected exactly one matching inserted template during downgrade')

    for change in reversed(TEMPLATES_TO_RENAME):
        parameters = {**change, 'old_filename': get_filename(change['old_name'])}
        connection.execute(
            sa.text('''
                UPDATE public."Template"
                SET templatename = :old_name,
                    documentpath = '/TEMPLATES/EMAILS/SYNCFUSION/' || :old_name || '.docx',
                    filename = :old_filename
                WHERE templatename = :new_name
            '''),
            parameters,
        )