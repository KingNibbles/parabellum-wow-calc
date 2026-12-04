import unittest
from cross_market import OTHER_HOUSES, build_comparison, commodity_lowest, fetch_other_markets


class CrossMarketTest(unittest.TestCase):
    def test_lowest_listed_quantity_counts_only_the_lowest_prices(self):
        def listing(item, price, qty):
            return {"item": {"id": item}, "unit_price": price, "quantity": qty}

        rows = [listing(14256, 7500, 49), listing(14256, 7000, 4),
                listing(14256, 7000, 8), listing(14256, 0, 5),
                listing(14047, 100, 17), listing(14047, 90, 1),
                listing(14047, 25, -3), {"item": None}]
        self.assertEqual(commodity_lowest(rows), {14256: [7000, 12], 14047: [90, 1]})

    def test_failed_blackwater_does_not_block_horde_or_reuse_data(self):
        called = []

        def fake_fetch(house):
            called.append(house)
            if house == OTHER_HOUSES["blackwater"]:
                raise ValueError("Unavailable")
            return [{"item": {"id": 14256}, "unit_price": 7300, "quantity": 7}]

        markets = fetch_other_markets(fake_fetch)
        self.assertCountEqual(called, [114, 117])
        self.assertEqual(markets["blackwater"], {"fetched": None, "prices": {}})
        self.assertEqual(markets["horde"]["prices"], {14256: [7300, 7]})

    def test_compares_reagents_and_keeps_missing_markets_distinct(self):
        crafts = [{"breakdown": [{"item_id": 14256, "name": "Felcloth"}]}]
        alliance = {"fetched": 1000, "prices": {14256: [7000, 12], 9999: [500, 5]}}
        markets = {"blackwater": {"fetched": 1050, "prices": {14256: [10000, 2]}},
                   "horde": {"fetched": None, "prices": {}}}
        data = build_comparison(crafts, {}, alliance, markets)
        self.assertEqual(data["items"], [[14256, "Felcloth", [7000, 12], [10000, 2], None]])
        self.assertEqual(data["markets"], {"alliance": 1000, "blackwater": 1050, "horde": None})


if __name__ == "__main__":
    unittest.main()
