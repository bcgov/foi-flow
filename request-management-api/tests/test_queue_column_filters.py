"""Request queue regression tests. Use in-memory SQLite, never the application DB."""
import unittest

from sqlalchemy import Column, Integer, MetaData, String, Table, case, create_engine, literal_column
from sqlalchemy.orm import Session
from werkzeug.datastructures import MultiDict

from request_api.queue_column_filters import filter_queue_columns, parse_queue_filters


class QueueColumnFiltersTest(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        db = Session(engine)
        self.addCleanup(db.close)
        meta = MetaData()
        source = Table("sample", meta, Column("id", Integer, primary_key=True),
                       Column("state", String), Column("kind", String),
                       Column("visible", Integer), Column("source", String))
        meta.create_all(engine)
        data = [
            ("Open", "General", 1, "raw"),
            ("Call For Records", "General", 1, "raw"),
            ("Records Review", "Personal", 1, "ministry"),
            ("Records Review", "General", 0, "ministry"),
            ("call for records", "Personal", 1, "ministry"),
            ("Open", "PD", 1, "raw"),
            ("Open", "Proactive Disclosure", 1, "ministry"),
            (None, None, 1, "raw"),
        ]
        db.execute(source.insert(), [
            dict(id=i, state=s, kind=k, visible=v, source=src)
            for i, (s, k, v, src) in enumerate(data, start=1)
        ])
        c = source.c
        def authorized(src, kind):
            return db.query(c.id, c.state.label("currentState"), kind.label("requestType")).filter(
                c.visible == 1, c.source == src)
        self.raw = authorized("raw", case({"General": "General"}, value=c.kind, else_=c.kind))
        self.ministry = authorized("ministry", c.kind)
        self.source = source

    def queue(self, *params):
        filters = parse_queue_filters(MultiDict(params))
        return filter_queue_columns(self.raw, filters).union(
            filter_queue_columns(self.ministry, filters)).order_by(literal_column("1"))

    def test_unfiltered_query_unchanged_including_nulls(self):
        self.assertIs(filter_queue_columns(self.raw, {}), self.raw)
        self.assertIs(filter_queue_columns(self.raw, None), self.raw)
        self.assertEqual(self.queue().count(), 7)

    def test_states_across_sources_and_pages_preserve_visibility(self):
        query = self.queue(("queueStates[]", "Call For Records"), ("queueStates[]", "Records Review"))
        self.assertEqual(query.count(), 3)
        self.assertEqual([row.id for row in query.limit(2)], [2, 3])
        self.assertEqual([row.id for row in query.offset(2).limit(2)], [5])

    def test_and_across_columns(self):
        query = self.queue(("queueStates", "Records Review"), ("queueStates", " Call For Records "),
                           ("queueTypes[]", "Personal"))
        self.assertEqual([row.id for row in query], [3, 5])

    def test_types_and_case_expression(self):
        query = self.queue(("queueTypes", "general"), ("queueTypes", "Personal"))
        self.assertEqual([r.id for r in query], [1, 2, 3, 5])
        self.assertEqual([r.id for r in self.queue(("queueTypes", "Proactive Disclosure"))], [6, 7])

    def test_ministry_only_keeps_existing_predicates(self):
        query = self.ministry.filter(self.source.c.id == 5)
        filters = parse_queue_filters(MultiDict([("queueTypes", "Personal")]))
        self.assertEqual([r.id for r in filter_queue_columns(query, filters)], [5])

    def test_keyword_fields_are_separate(self):
        self.assertEqual(parse_queue_filters(MultiDict([("filters[]", "firstName"), ("keyword", "A")])), {})

    def test_exact_match_and_empty_results(self):
        for text in ("Review", "%", "Unknown", "Call For Records'"):
            self.assertEqual(self.queue(("queueStates[]", text)).count(), 0)

    def test_invalid_values(self):
        for key, values in (("queueStates", [" "]), ("queueTypes", ["Other"]),
                            ("queueStates", ["a" * 101]), ("queueStates", ["Open"] * 65)):
            with self.assertRaises(ValueError):
                parse_queue_filters(MultiDict((key, value) for value in values))


if __name__ == "__main__":
    unittest.main(verbosity=2)
