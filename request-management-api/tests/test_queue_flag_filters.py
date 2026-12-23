"""Exercise the queue predicates on synthetic data without starting Flask."""
import importlib.util
from itertools import product
from pathlib import Path
import unittest

import sqlalchemy as sa
from sqlalchemy.orm import Session
from werkzeug.datastructures import MultiDict

spec = importlib.util.spec_from_file_location(
    "queue_filters", Path(__file__).resolve().parents[1] / "request_api" / "queue_column_filters.py"
)
filters = importlib.util.module_from_spec(spec)
spec.loader.exec_module(filters)


class QueueFlagTests(unittest.TestCase):
    def test_invalid_and_ambiguous_values(self):
        for key in ("queueOipc", "queuePhased", "queueRestricted"):
            for bad in ("", "yes", "1", "null", "false,true"):
                with self.assertRaises(ValueError):
                    filters.parse_queue_filters(MultiDict({key: bad}))
            with self.assertRaises(ValueError):
                filters.parse_queue_filters(MultiDict({key: "true", key + "[]": "false"}))
        self.assertEqual(filters.parse_queue_filters(MultiDict()), {})

    def test_authorized_pages(self):
        engine = sa.create_engine("sqlite://")
        try:
            self.check_database(engine)
        finally:
            engine.dispose()

    def check_database(self, engine):
        metadata = sa.MetaData()
        flags = ("isoipcreview", "isphasedrelease", "isiaorestricted", "isministryrestricted")
        rows = sa.Table("fixture", metadata, sa.Column("id", sa.Integer, primary_key=True),
                        sa.Column("visible", sa.Boolean), sa.Column("currentState", sa.String),
                        sa.Column("requestType", sa.String), *[sa.Column(k, sa.Boolean) for k in flags])
        metadata.create_all(engine)
        data = [dict(zip(flags, values), id=i, visible=True, currentState="Open", requestType="Personal")
                for i, values in enumerate(product((True, False, None), repeat=4), 1)]
        data.extend([dict(data[0], id=99, visible=False), dict(data[0], id=100, currentState="Closed"),
                     dict(data[0], id=101, requestType="General")])
        with Session(engine) as db:
            db.execute(rows.insert(), data)
            authorized = db.query(*rows.c).filter(rows.c.visible.is_(True))
            for ministry, oipc, phased, restricted in product((True, False), *[(True, False, None)] * 3):
                args = MultiDict({"queueStates[]": "open", "queueTypes": "personal"})
                for name, option in zip(("queueOipc", "queuePhased[]", "queueRestricted"), (oipc, phased, restricted)):
                    if option is not None:
                        args.add(name, str(option).lower())
                parsed = filters.parse_queue_filters(args)
                query = filters.filter_queue_columns(authorized, parsed, ministry=ministry).order_by(rows.c.id)
                scope = "isministryrestricted" if ministry else "isiaorestricted"
                expected = [row["id"] for row in data if row["id"] <= 81 and all(
                    choice is None or bool(row[field]) == choice for field, choice in
                    (("isoipcreview", oipc), ("isphasedrelease", phased), (scope, restricted)))]
                self.assertEqual(query.count(), len(expected))
                self.assertEqual([row.id for start in range(0, len(expected) + 1, 7)
                                  for row in query.offset(start).limit(7)], expected)
            raw = db.query(sa.literal(102).label("id"), sa.literal(None).label("isoipcreview"))
            opened = db.query(rows.c.id, rows.c.isoipcreview).filter(rows.c.visible.is_(True))
            for option in (True, False):
                criteria = {"queueOipc": option}
                combined = filters.filter_queue_columns(raw, criteria).union(
                    filters.filter_queue_columns(opened, criteria))
                ids = [row.id for row in combined]
                self.assertEqual(102 in ids, not option)
                self.assertNotIn(99, ids)


if __name__ == "__main__":
    unittest.main()
