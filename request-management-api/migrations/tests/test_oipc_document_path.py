"""Isolated migration body tests; SQLite by default, disposable PostgreSQL opt-in.

Never supply real database credentials. PostgreSQL mode is restricted to the
local fixture database reached via the temporary container's loopback network.
"""
import importlib.util
import os
from pathlib import Path
import unittest

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

MIGRATION = Path(__file__).resolve().parents[1] / "versions" / "d9b7f6e31a52_align_oipc_extension_document_path.py"
spec = importlib.util.spec_from_file_location("oipc_path_revision", MIGRATION)
migration = importlib.util.module_from_spec(spec)
spec.loader.exec_module(migration)


class DocumentPathTests(unittest.TestCase):
    def setUp(self):
        password = os.environ.get("FOI_OIPC_FIXTURE_PASSWORD")
        if password:
            self.engine = create_engine(URL.create(
                "postgresql+psycopg2", username="postgres", password=password,
                host="127.0.0.1", port=5432, database="foi_oipc_fixture"))
        else:
            self.engine = create_engine("sqlite://")
        self.addCleanup(self.engine.dispose)
        self.connection = self.engine.connect()
        self.addCleanup(self.connection.close)
        c = self.connection
        if password:
            assert c.execute(text("SELECT current_database()")).scalar_one() == "foi_oipc_fixture"
            # Use a transaction for each scenario; the container is disposable.
            c.rollback()
        else:
            c.execute(text("ATTACH DATABASE ':memory:' AS public"))
            c.commit()
        self.transaction = c.begin()
        self.addCleanup(self.transaction.rollback)
        c.execute(text('''CREATE TABLE public."Template" (
            templateid INTEGER PRIMARY KEY, filename TEXT NOT NULL,
            templatename TEXT NOT NULL, isactive BOOLEAN NOT NULL,
            documentpath TEXT NOT NULL, encodedcontent TEXT NOT NULL,
            requesttype TEXT NOT NULL, updatedby TEXT NOT NULL)'''))
        self.add(45, migration.FILENAME, migration.NAME, True, migration.OLD_PATH)
        self.add(172, "OtherTemplate", "Other Template", True, "/other.docx")

    def add(self, ident, filename, name, active, path):
        self.connection.execute(text('''INSERT INTO public."Template"
            VALUES (:id, :filename, :name, :active, :path, 'original', 'Both', 'fixture')'''),
            dict(id=ident, filename=filename, name=name, active=active, path=path))

    def snapshot(self):
        return [dict(row) for row in self.connection.execute(text(
            'SELECT * FROM public."Template" ORDER BY templateid')).mappings()]

    def apply(self, direction):
        with Operations.context(MigrationContext.configure(self.connection)):
            getattr(migration, direction)()

    def reject(self):
        before = self.snapshot()
        with self.assertRaisesRegex(RuntimeError, "expected one unique active template"):
            self.apply("upgrade")
        self.assertEqual(self.snapshot(), before)

    def test_upgrade_and_downgrade_preserve_all_other_fields(self):
        before = self.snapshot()
        self.apply("upgrade")
        expected = [dict(row) for row in before]
        expected[0]["documentpath"] = migration.NEW_PATH
        self.assertEqual(self.snapshot(), expected)
        self.apply("downgrade")
        self.assertEqual(self.snapshot(), before)

    def test_target_path_collision(self):
        self.add(90, "Other", "Other Name", True, migration.NEW_PATH)
        self.reject()

    def test_duplicate_identifier(self):
        self.add(90, migration.FILENAME, "Old Copy", False, "/copy.docx")
        self.reject()

    def test_duplicate_name(self):
        self.add(90, "Other", migration.NAME, True, "/copy.docx")
        self.reject()

    def test_duplicate_old_path(self):
        self.add(90, "Other", "Other Name", False, migration.OLD_PATH)
        self.reject()

    def test_missing_template(self):
        self.connection.execute(text('DELETE FROM public."Template" WHERE templateid=45'))
        self.reject()

    def test_unexpected_display_name(self):
        self.connection.execute(text("""UPDATE public."Template" SET templatename='Unrenamed' WHERE templateid=45"""))
        self.reject()

    def test_inactive_template(self):
        self.connection.execute(text('UPDATE public."Template" SET isactive=FALSE WHERE templateid=45'))
        self.reject()

    def test_unexpected_path(self):
        self.connection.execute(text("""UPDATE public."Template" SET documentpath='/different.docx' WHERE templateid=45"""))
        self.reject()

    def test_already_changed_without_migration(self):
        self.apply("upgrade")
        self.reject()


if __name__ == "__main__":
    unittest.main(verbosity=2)
