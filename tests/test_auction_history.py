import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from types import ModuleType
from unittest.mock import patch

# No credentials or real auction API calls for the exporter tests.
fake_app = ModuleType("app")
fake_app.REGION = "us"
fake_app.sync_blizzard_prices = fake_app.list_crafts = fake_app.get_db = None
with patch.dict("sys.modules", {"app": fake_app, "requests": ModuleType("requests")}):
    import export_static as exporter


class AuctionHistoryTest(unittest.TestCase):
    def test_old_prices_new_stock_partial_snapshot_and_all_shards(self):
        with tempfile.TemporaryDirectory() as scratch, sqlite3.connect(":memory:") as db:
            db.row_factory = sqlite3.Row
            db.execute("CREATE TABLE price_history (item_id INTEGER, ts INTEGER, min_buyout INTEGER)")
            t = 2_000_000
            db.executemany("INSERT INTO price_history VALUES (?,?,?)", [
                (14047, t-3600, 450), (14047, t-700000, 1), (80, t-3600, 300)
            ])
            db.execute("CREATE TABLE ah_prices (item_id INTEGER, min_buyout INTEGER, listed_qty INTEGER)")
            db.execute("INSERT INTO ah_prices VALUES (14047,500,22)")
            averages = exporter.record_and_get_7d_avg(db, t)
            self.assertEqual(averages[14047], 475)
            exporter.record_and_get_7d_avg(db, t+300, partial=False)
            db.execute("UPDATE ah_prices SET min_buyout=999, listed_qty=1")
            exporter.record_and_get_7d_avg(db, t+3600, partial=True)
            db.execute("UPDATE ah_prices SET min_buyout=600, listed_qty=2")
            exporter.record_and_get_7d_avg(db, t+7200)
            directory = Path(scratch)
            exporter.export_auction_history(db, t+7200, {14047: []}, directory)
            self.assertEqual(len(list(directory.glob("*.json"))), 32)
            bundle = json.loads((directory / f"{14047 % 32}.json").read_text())
            self.assertEqual(bundle, {
                "snapshot": t+7200, "times": [t-3600, t, t+7200],
                "items": {"14047": [[0, 450, None], [1, 500, 22], [2, 600, 2]]}
            })
            self.assertNotIn("80", (directory / f"{80 % 32}.json").read_text())


if __name__ == "__main__":
    unittest.main()
