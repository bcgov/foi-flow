import importlib.util
from pathlib import Path
import unittest
from unittest.mock import Mock

spec = importlib.util.spec_from_file_location(
    "queue_export", Path(__file__).resolve().parents[1] / "request_api/queue_export.py")
exporter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(exporter)


class ExportTests(unittest.TestCase):
    def test_normal_pagination(self):
        query = Mock()
        self.assertIs(exporter.queue_page(query, 3, 25, False), query.paginate.return_value)
        query.paginate.assert_called_once_with(page=3, per_page=25)
        query.limit.assert_not_called()

    def test_bounded_complete_results(self):
        for size in (0, 101, 5000):
            query = Mock()
            rows = list(range(size))
            query.limit.return_value.all.return_value = rows
            result = exporter.queue_page(query, 2, 1, True)
            query.limit.assert_called_once_with(5001)
            query.paginate.assert_not_called()
            self.assertEqual(result.total, size)
            self.assertEqual(result.items, rows)
            self.assertFalse(result.has_next)

    def test_no_truncation(self):
        query = Mock()
        query.limit.return_value.all.return_value = range(5001)
        with self.assertRaises(exporter.ExportTooLarge):
            exporter.queue_page(query, 1, 1, True)

    def test_process_limit(self):
        with exporter.export_slot:
            self.assertFalse(exporter.export_slot.acquire(blocking=False))


if __name__ == "__main__":
    unittest.main()
