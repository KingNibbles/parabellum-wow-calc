"""Isolated US Normal commodity snapshots for the cross-faction view."""

from concurrent.futures import ThreadPoolExecutor
import time

OTHER_HOUSES = {"horde": 114, "blackwater": 117}


def commodity_lowest(auctions, totals=None):
    """Map item IDs to [lowest unit price, units available at that price]."""
    if not isinstance(auctions, list):
        raise ValueError("Expected a commodity auctions list")
    prices = {}
    for entry in auctions:
        if not isinstance(entry, dict):
            continue
        item_meta = entry.get("item")
        item = item_meta.get("id") if isinstance(item_meta, dict) else None
        price = entry.get("unit_price")
        qty = entry.get("quantity")
        if not all(type(x) is int and x > 0 for x in (item, price, qty)):
            continue
        if totals is not None:
            totals[item] = totals.get(item, 0) + qty
        current = prices.get(item)
        if not current or price < current[0]:
            prices[item] = [price, qty]
        elif price == current[0]:
            current[1] += qty
    return prices


def fetch_other_markets(get_json):
    """Fetch one current snapshot per house; a failed request never reuses old prices."""
    def fetch(house_id):
        try:
            auctions = get_json(house_id)
            totals = {}
            prices = commodity_lowest(auctions, totals)
            return {"fetched": int(time.time()), "prices": prices, "listed_qty": totals}
        except (ValueError, KeyError, TypeError):
            return {"fetched": None, "prices": {}}

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = pool.map(fetch, OTHER_HOUSES.values())
        return dict(zip(OTHER_HOUSES, results))


def build_comparison(crafts, items, alliance, other):
    reagents = {row["item_id"]: row["name"]
                for recipe in crafts for row in (recipe.get("breakdown") or [])}
    houses = {"alliance": alliance, **other}
    keys = ("alliance", "blackwater", "horde")
    rows = []
    for item, label in sorted(reagents.items()):
        quotes = [houses.get(house, {}).get("prices", {}).get(item) for house in keys]
        if any(quotes):
            name = (items.get(item) or {}).get("name") or label or f"Item #{item}"
            rows.append([item, name, *quotes])
    return {"markets": {key: houses.get(key, {}).get("fetched") for key in keys}, "items": rows}
