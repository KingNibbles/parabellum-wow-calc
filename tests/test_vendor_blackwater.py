import sqlite3
import unittest

from vendor_blackwater import DAY, build_vendor_blackwater


class BlackwaterVendorTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.now = 240 * DAY
        self.rune_thread = 14341

    def snapshot(self, ts, price=None):
        market = {"fetched": ts, "prices": {} if price is None else {self.rune_thread: [price, 10]}}
        data = build_vendor_blackwater(self.db, market, ts)
        return next(row for row in data["items"] if row["id"] == self.rune_thread)

    def test_pack_costs_and_no_early_average(self):
        result = self.snapshot(self.now, 8500)
        self.assertEqual((result["cost"], result["size"], result["samples"], result["avg"]),
                         (5000, 1, 1, None))
        repeated = self.snapshot(self.now + 10, 25000)
        self.assertEqual(repeated["blackwater"], [25000, 10])
        self.assertEqual((repeated["samples"], repeated["avg"]), (1, None))
        data = build_vendor_blackwater(self.db, {}, self.now + 20)
        vials = next(row for row in data["items"] if row["id"] == 8925)
        self.assertEqual((vials["cost"], vials["size"]), (2500, 5))
        self.assertIsNone(data["fetched"])

    def test_week_needs_listings_on_multiple_days_and_does_not_reuse_failed_quote(self):
        first = self.now - 6 * DAY
        for i in range(25):
            row = self.snapshot(first + i * 21600, 8000 if i < 24 else 28000)
            if i < 24:
                self.assertIsNone(row["avg"])
        self.assertEqual((row["avg"], row["samples"]), (8800, 25))
        current = build_vendor_blackwater(self.db, {}, self.now + 3600)
        rune = next(row for row in current["items"] if row["id"] == self.rune_thread)
        self.assertEqual((rune["blackwater"], rune["avg"]), (None, 8800))
        # Old data is pruned when the export runs again.
        current = build_vendor_blackwater(self.db, {}, self.now + 8 * DAY)
        rune = next(row for row in current["items"] if row["id"] == self.rune_thread)
        self.assertEqual((rune["avg"], rune["samples"]), (None, 0))
