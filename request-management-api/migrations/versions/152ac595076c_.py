"""Add three new Subject Codes (RTO, SOGI, Studen Loan Pause)

Revision ID: 152ac595076c
Revises: 8c62d7b055e1
Create Date: 2026-12-15 18:30:39.184239

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = '152ac595076c'
down_revision = '8c62d7b055e1'
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""INSERT INTO public."SubjectCodes" (name, description, isaxissubjectcode, isactive) VALUES ('SOGI', 'SOGI', true, true);""")
    op.execute("""INSERT INTO public."SubjectCodes" (name, description, isaxissubjectcode, isactive) VALUES ('Student Loan Pause', 'Student Loan Pause', true, true);""")
    op.execute("""INSERT INTO public."SubjectCodes" (name, description, isaxissubjectcode, isactive) VALUES ('RTO (Return to Office)', 'Return to Office', true, true);""")

def downgrade():
    op.execute("""DELETE FROM public."SubjectCodes" WHERE name = 'RTO (Return to Office)';""")
    op.execute("""DELETE FROM public."SubjectCodes" WHERE name = 'Student Loan Pause';""")
    op.execute("""DELETE FROM public."SubjectCodes" WHERE name = 'SOGI';""")
