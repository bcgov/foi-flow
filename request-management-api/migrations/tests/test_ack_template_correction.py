"""Isolated acknowledgement correction tests. Never use shared DB credentials."""
import importlib.util
import os
from pathlib import Path
import unittest

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

VERSIONS = Path(__file__).resolve().parents[1] / "versions"


def load(rev):
    matches = list(VERSIONS.glob(rev + "_*.py"))
    if len(matches) != 1:
        raise RuntimeError("Cannot identify migration " + rev)
    spec = importlib.util.spec_from_file_location("revision_" + rev, matches[0])
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


migration = load("e4a8b2c71d60")
cleanup = load("b41d590e3a20")
KEEP, RETIRE = migration.KEEP, migration.RETIRE
OTHER = ("PAckIndividualOutofProvinceorCountry", "P - Ack - Individual - Out of Province or Country", "Both")


class AckCorrectionTests(unittest.TestCase):
    def setUp(self):
        password = os.environ.get("FOI_ACK_FIXTURE_PASSWORD")
        if password:
            url = URL.create("postgresql+psycopg2", username="postgres", password=password,
                             host="127.0.0.1", port=5432, database="foi_ack_fixture")
        else:
            url = "sqlite://"
        self.engine = create_engine(url)
        self.addCleanup(self.engine.dispose)
        self.conn = self.engine.connect()
        self.addCleanup(self.conn.close)
        if password:
            assert self.conn.execute(text("SELECT current_database()")).scalar_one() == "foi_ack_fixture"
            self.conn.rollback()
        else:
            self.conn.execute(text("ATTACH DATABASE ':memory:' AS public"))
            self.conn.commit()
        self.tx = self.conn.begin()
        self.addCleanup(self.tx.rollback)
        self.conn.execute(text('''CREATE TABLE public."Template" (
            templateid INTEGER PRIMARY KEY, filename TEXT NOT NULL,
            templatename TEXT NOT NULL, requesttype TEXT NOT NULL,
            isactive BOOLEAN NOT NULL, documentpath TEXT NOT NULL,
            encodedcontent TEXT NOT NULL, updatedby TEXT NOT NULL)'''))
        self.add(9083, KEEP, False)
        self.add(9205, OTHER, True)
        self.add(9172, ("Unrelated", "Unrelated template", "Both"), True)

    def add(self, ident, identity, active, path=None):
        filename, name, requesttype = identity
        self.conn.execute(text('''INSERT INTO public."Template" VALUES
            (:id,:filename,:name,:requesttype,:active,:path,:content,:updatedby)'''),
            dict(id=ident, filename=filename, name=name, requesttype=requesttype,
                 active=active, path=path if path is not None else migration._path(identity),
                 content=f"fixture-{ident}", updatedby="original"))

    def snapshot(self):
        return [dict(row) for row in self.conn.execute(text(
            'SELECT * FROM public."Template" ORDER BY templateid')).mappings()]

    def apply(self, direction="upgrade", module=migration):
        with Operations.context(MigrationContext.configure(self.conn)):
            getattr(module, direction)()

    def flags(self, before, expected):
        rows = [dict(row) for row in before]
        for row in rows:
            if row["filename"] in expected:
                row["isactive"] = expected[row["filename"]]
        self.assertEqual(self.snapshot(), rows)

    def reject(self, direction="upgrade"):
        before = self.snapshot()
        with self.assertRaisesRegex(RuntimeError, "FOIMOD-5410 correction:"):
            self.apply(direction)
        self.assertEqual(self.snapshot(), before)

    def test_dev_test_absent_duplicate_round_trip(self):
        before = self.snapshot()
        self.apply()
        self.flags(before, {KEEP[0]: True})
        self.apply("downgrade")
        self.assertEqual(self.snapshot(), before)

    def test_prod_historical_cleanup_then_correction_round_trip(self):
        # Rehearse the actual 5410 migration body from the checked-out branch.
        self.conn.execute(text('UPDATE public."Template" SET isactive=TRUE WHERE templateid=9083'))
        self.add(9055, RETIRE, True)
        for index, (filename, name) in enumerate(cleanup.DEACTIVATE, 9300):
            if filename != KEEP[0]:
                self.add(index, (filename, name, "General"), True)
        self.add(9400, (cleanup.OIPC_FILENAME, cleanup.OLD_OIPC_NAME, "General"), True)
        self.apply(module=cleanup)
        before = self.snapshot()
        states = {row["filename"]: row["isactive"] for row in before}
        self.assertFalse(states[KEEP[0]])
        self.assertTrue(states[RETIRE[0]])
        self.apply()
        self.flags(before, {KEEP[0]: True, RETIRE[0]: False})
        self.apply("downgrade")
        self.assertEqual(self.snapshot(), before)

    def test_prod_post_cleanup_duplicate_present(self):
        self.add(9055, RETIRE, True)
        before = self.snapshot()
        self.apply()
        self.flags(before, {KEEP[0]: True, RETIRE[0]: False})
        self.apply("downgrade")
        self.assertEqual(self.snapshot(), before)

    def test_missing_retained_record(self):
        self.conn.execute(text('DELETE FROM public."Template" WHERE templateid=9083'))
        self.reject()

    def test_unexpected_retained_active(self):
        self.conn.execute(text('UPDATE public."Template" SET isactive=TRUE WHERE templateid=9083'))
        self.reject()

    def test_unexpected_duplicate_inactive(self):
        self.add(9055, RETIRE, False)
        self.reject()

    def test_duplicate_retained_filename(self):
        self.add(9001, (KEEP[0], "Different name", "Personal"), False)
        self.reject()

    def test_duplicate_misspelled_filename(self):
        self.add(9055, RETIRE, True)
        self.add(9001, (RETIRE[0], "Different name", "General"), True)
        self.reject()

    def test_conflicting_retained_name(self):
        self.add(9001, ("OtherFilename", KEEP[1], "Personal"), False, "/other.docx")
        self.reject()

    def test_conflicting_misspelled_path(self):
        self.add(9001, ("OtherFilename", "Other name", "General"), True, migration._path(RETIRE))
        self.reject()

    def test_wrong_retained_requesttype(self):
        self.conn.execute(text("""UPDATE public."Template" SET requesttype='Both' WHERE templateid=9083"""))
        self.reject()

    def test_wrong_duplicate_requesttype(self):
        self.add(9055, (RETIRE[0], RETIRE[1], "Both"), True)
        self.reject()

    def test_wrong_retained_path(self):
        self.conn.execute(text("""UPDATE public."Template" SET documentpath='/wrong.docx' WHERE templateid=9083"""))
        self.reject()

    def test_wrong_duplicate_name(self):
        self.add(9055, (RETIRE[0], "Unexpected name", "General"), True)
        self.reject()

    def test_downgrade_rejects_unexpected_flags(self):
        self.reject("downgrade")


if __name__ == "__main__":
    unittest.main(verbosity=2)
