import sys
import unittest
from types import ModuleType
from unittest.mock import patch

fake_app = ModuleType("app")
fake_app.sync_blizzard_prices = fake_app.list_crafts = fake_app.get_db = None
with patch.dict(sys.modules, {"app": fake_app}):
    import export_static as exporter


class AuctionNamesTest(unittest.TestCase):
    def test_catalog_fills_only_missing_names_and_preserves_listings(self):
        depth = {14047: [[492, 15064]], 720: [[2000, 1]], 9359: [[3500, 2]], 999999: [[1, 1]]}
        original = {14047: {"name": "Trusted name"}, 9359: {"name": "Item #9359"}}
        names = exporter.load_auction_item_names()
        lookup = exporter.build_auction_lookup(depth, original, {14047: 503}, names)
        self.assertEqual(lookup, {
            14047: ["Trusted name", 503],
            720: ["Brawler Gloves", None],
            9359: ["Southsea Lamp", None],
            999999: [None, None],
        })
        self.assertEqual(depth[14047], [[492, 15064]])


if __name__ == "__main__":
    unittest.main()
