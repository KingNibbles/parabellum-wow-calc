"""Listing turnover proxy, not a count of completed sales."""
from collections import defaultdict
from math import ceil
from statistics import median

WINDOW = 7 * 86400
MAX_GAP = 7200
MIN_GAP = 2700
FRESH = 10800
MIN_PAIRS = 24
MIN_SPAN = 2 * 86400
MARKETS = ("alliance", "blackwater", "horde")


def summarize(rows, now, freshness=None, timeline=None):
    """Summarize stock drawdowns while the lowest ask held or rose."""
    items = defaultdict(dict)
    markets = set()
    for item, ts, price, qty in rows:
        if now - WINDOW <= ts <= now:
            markets.add(ts)
            if price and qty and price > 0 and qty > 0:
                items[item][ts] = (price, qty)
    timeline = sorted(markets if timeline is None else {t for t in timeline if now - WINDOW <= t <= now})
    if not timeline or now - (freshness if freshness is not None else timeline[-1]) > FRESH:
        return {}
    prior = {b: a for a, b in zip(timeline, timeline[1:]) if MIN_GAP <= b - a <= MAX_GAP}
    result = {}
    for item, history in items.items():
        pairs = hits = 0
        first = last = 0
        hit_days = set()
        for ts, (price, qty) in history.items():
            previous = prior.get(ts)
            if previous not in history:
                continue  # Missing or unlisted does not count as a sale.
            before_price, before_qty = history[previous]
            first = min(first or previous, previous)
            last = max(last, ts)
            pairs += 1
            if price >= before_price and before_qty - qty >= ceil(before_qty / 10):
                hits += 1
                hit_days.add(ts // 86400)
        if pairs < MIN_PAIRS or last - first < MIN_SPAN or now - last > FRESH:
            continue
        label = "strong" if hits >= 8 and len(hit_days) >= 3 and hits * 10 >= 3 * pairs else (
            "some" if hits >= 4 and len(hit_days) >= 2 and hits * 20 >= 3 * pairs else "weak"
        )
        result[item] = [label, hits, pairs]
        # Historical turnover is not evidence that today's marked-up price will sell.
        latest = history.get(timeline[-1])
        if latest and latest[0] > 1.5 * median(price for price, _ in history.values()):
            result[item].append(1)
    return result


def export_demand(conn, now, other_markets, alliance_partial=False):
    # Historical Alliance rows already exist. Do not use partial exports or
    # pair the readings either side of an incomplete hour.
    dates = [r[0] for r in conn.execute(
        "SELECT ts FROM price_history WHERE ts BETWEEN ? AND ? GROUP BY ts HAVING MAX(partial) = 0",
        (now - WINDOW, now),
    )]
    alliance = conn.execute(
        """SELECT item_id, ts, MIN(min_buyout), MAX(listed_qty) FROM price_history
           WHERE partial = 0 AND ts BETWEEN ? AND ? GROUP BY item_id, ts""",
        (now - WINDOW, now),
    )
    result = {"alliance": {} if alliance_partial else summarize(alliance, now, timeline=dates)}
    conn.execute("""CREATE TABLE IF NOT EXISTS demand_stock (
        market TEXT, ts INTEGER, item_id INTEGER, price INTEGER, qty INTEGER,
        PRIMARY KEY (market, ts, item_id)
    ) WITHOUT ROWID""")
    with conn:
        conn.execute("DELETE FROM demand_stock WHERE ts < ?", (now - WINDOW,))
        for market in MARKETS[1:]:
            snapshot = other_markets.get(market) or {}
            prices, totals = snapshot.get("prices") or {}, snapshot.get("listed_qty") or {}
            fetched = snapshot.get("fetched")
            if not (fetched and prices and totals):
                result[market] = {}
                continue
            last = conn.execute("SELECT MAX(ts) FROM demand_stock WHERE market = ?", (market,)).fetchone()[0]
            if last is None or now - last >= 3000:
                conn.executemany("INSERT OR IGNORE INTO demand_stock VALUES (?, ?, ?, ?, ?)",
                                 ((market, now, item, prices[item][0], qty) for item, qty in totals.items()
                                  if item in prices))
            rows = conn.execute(
                "SELECT item_id, ts, price, qty FROM demand_stock WHERE market = ? AND ts BETWEEN ? AND ?",
                (market, now - WINDOW, now),
            )
            result[market] = summarize(rows, now, freshness=fetched)
    return result
