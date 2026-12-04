import sqlite3
import unittest

from export_static import ensure_history_table, get_daily_material_movers


class MaterialMoversTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        ensure_history_table(self.db)
        self.now = 200000
        self.old = self.now - 86400
        self.crafts = [{"breakdown": [{"item_id": i, "name": f"Reagent {i}"} for i in range(1, 7)]}]
        self.lookup = {i: [f"Item {i}", None] for i in range(1, 8)}

    def add(self, item, ts, price, partial=0):
        self.db.execute("INSERT INTO price_history VALUES (?,?,?,?,?)", (item, ts, price, 100, partial))

    def test_percent_moves_reagents_and_complete_comparable_prices_only(self):
        for i, before, after in [(1, 1000, 1300), (2, 5000, 2500), (3, 2000, 2400),
                                 (4, 1500, 1500), (7, 1, 9999)]:
            self.add(i, self.old - 120, before)
            self.add(i, self.now - 600, after)
        self.add(5, self.old - 120, 1000)
        self.add(5, self.now - 600, 1, partial=1)
        self.add(6, self.now - 600, 1)
        self.add(1, self.now, 50000, partial=1)
        self.add(1, self.now - 600 - 86400, 1, partial=1)
        result = get_daily_material_movers(self.db, self.crafts, self.lookup, self.now)
        self.assertEqual((result["from"], result["to"]), (self.old - 120, self.now - 600))
        self.assertEqual((result["up"]["id"], result["up"]["pct"]), (1, 30))
        self.assertEqual((result["down"]["id"], result["down"]["pct"]), (2, -50))

    def test_unavailable_baseline_and_flat_market(self):
        self.add(1, self.now, 1000)
        self.add(1, self.old - 5401, 2000)
        self.assertIsNone(get_daily_material_movers(self.db, self.crafts, self.lookup, self.now))
        self.add(1, self.old, 1000)
        result = get_daily_material_movers(self.db, self.crafts, self.lookup, self.now)
        self.assertIsNone(result["up"])
        self.assertIsNone(result["down"])


if __name__ == "__main__":
    unittest.main()
