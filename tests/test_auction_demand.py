import sqlite3
import unittest
from cross_market import fetch_other_markets
from auction_demand import export_demand, summarize

NOW = 1_800_000_000


def sample(stock, price=lambda i: 100, item=1):
    return [(item, NOW - (50-i)*3600, price(i), stock(i)) for i in range(51)]


class DemandTests(unittest.TestCase):
    def test_repeated_drawdowns_are_a_signal_not_the_number_sold(self):
        self.assertEqual(summarize(sample(lambda i: 30 if i % 2 else 20), NOW), {1: ["strong", 25, 50]})

    def test_price_spike_is_flagged_even_with_strong_history(self):
        rows = sample(lambda i: 30 if i % 2 else 20, lambda i: 500 if i == 50 else 100)
        self.assertEqual(summarize(rows, NOW)[1], ["strong", 25, 50, 1])

    def test_stock_and_asking_price_falling_together_is_not_a_signal(self):
        self.assertEqual(summarize(sample(lambda i: 1000-15*i, lambda i: 110-i), NOW),
                         {1: ["weak", 0, 50]})

    def test_missing_listing_or_incomplete_snapshot_is_not_a_sale(self):
        a = sample(lambda i: 20)
        b = [r for r in sample(lambda i: 30 if i % 2 else 20, item=2) if r[1] in {x[1] for x in a[1::2]}]
        self.assertEqual(summarize(a + b, NOW), {1: ["weak", 0, 50]})

    def test_sparse_and_stale_data_is_not_graded(self):
        a = sample(lambda i: 20)
        self.assertEqual(summarize(a[-24:], NOW), {})
        self.assertEqual(summarize(a[:-6], NOW), {})

    def test_cross_market_totals_are_isolated_from_alliance_and_lowest_tier(self):
        conn = sqlite3.connect(":memory:")
        self.addCleanup(conn.close)
        conn.execute("CREATE TABLE price_history (item_id, ts, min_buyout, listed_qty, partial)")
        conn.executemany("INSERT INTO price_history VALUES (?, ?, ?, ?, 0)", sample(lambda i: 20))
        live = fetch_other_markets(lambda house_id: [
            {"item": {"id": 1}, "unit_price": 20, "quantity": 4},
            {"item": {"id": 1}, "unit_price": 21, "quantity": 6},
        ])
        self.assertEqual(live["blackwater"]["prices"][1], [20, 4])
        self.assertEqual(live["blackwater"]["listed_qty"][1], 10)
        data = export_demand(conn, NOW, live)
        self.assertEqual(data, {"alliance": {1: ["weak", 0, 50]}, "blackwater": {}, "horde": {}})
        self.assertEqual(conn.execute("SELECT market, qty FROM demand_stock ORDER BY market").fetchall(),
                         [("blackwater", 10), ("horde", 10)])
        self.assertEqual(export_demand(conn, NOW, {}, alliance_partial=True)["alliance"], {})


if __name__ == "__main__":
    unittest.main()
