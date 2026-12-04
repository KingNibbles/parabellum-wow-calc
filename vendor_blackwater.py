"""Observed Alliance vendor stock and isolated Blackwater listing history.

Vendor package sizes and prices were observed in WoW Forever gameplay, not
inferred from item sell-to-vendor values. Reference: https://hearthproof.com/ledger/
(November 14, 2026, live build 1.60.1.70938; Edna Mullby and Alexandra Bolero).
Actual prices can be lower depending on reputation.
"""

DAY = 86400
HISTORY_DAYS = 7
MIN_SPAN = 6 * DAY
MIN_SNAPSHOTS = 24
MIN_DAYS_WITH_LISTINGS = 6
MIN_SNAPSHOT_INTERVAL = 3000

VENDOR_SOURCE = "https://hearthproof.com/ledger/"
VENDORS = {
    "edna": ("Edna Mullby", "Trade District, Stormwind"),
    "alexandra": ("Alexandra Bolero", "Mage Quarter, Stormwind"),
}

# Item ID, name, vendor key, units per purchase, price per purchase in copper.
CATALOG = (
    (6217, "Copper Rod", "edna", 1, 124),
    (2678, "Mild Spices", "edna", 5, 10),
    (2320, "Coarse Thread", "edna", 1, 10),
    (2880, "Weak Flux", "edna", 1, 100),
    (3371, "Empty Vial", "edna", 5, 20),
    (4289, "Salt", "edna", 1, 50),
    (2604, "Red Dye", "edna", 1, 50),
    (2324, "Bleach", "edna", 1, 25),
    (6260, "Blue Dye", "edna", 1, 50),
    (2321, "Fine Thread", "edna", 1, 100),
    (4291, "Silken Thread", "edna", 1, 500),
    (8343, "Heavy Silken Thread", "edna", 1, 2000),
    (2692, "Hot Spices", "edna", 1, 40),
    (3713, "Soothing Spices", "edna", 1, 160),
    (3466, "Strong Flux", "edna", 1, 2000),
    (3857, "Coal", "edna", 1, 500),
    (2928, "Dust of Decay", "edna", 1, 20),
    (2325, "Black Dye", "edna", 1, 1000),
    (4341, "Yellow Dye", "edna", 1, 500),
    (4342, "Purple Dye", "edna", 1, 2500),
    (4340, "Gray Dye", "edna", 1, 350),
    (3372, "Leaded Vial", "edna", 5, 200),
    (8925, "Crystal Vial", "edna", 5, 2500),
    (4399, "Wooden Stock", "edna", 1, 200),
    (4400, "Heavy Stock", "edna", 1, 2000),
    (2605, "Green Dye", "edna", 1, 100),
    (6261, "Orange Dye", "alexandra", 1, 1000),
    (10290, "Pink Dye", "alexandra", 1, 2500),
    (14341, "Rune Thread", "alexandra", 1, 5000),
)


def build_vendor_blackwater(conn, blackwater, now):
    """Record this house only; expose a seven-day average only with enough coverage."""
    fetched = blackwater.get("fetched")
    prices = blackwater.get("prices", {}) if fetched else {}
    cutoff = now - HISTORY_DAYS * DAY
    with conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS blackwater_vendor_history (
                ts INTEGER NOT NULL, item_id INTEGER NOT NULL, lowest INTEGER NOT NULL,
                PRIMARY KEY (ts, item_id)
            )
        """)
        conn.execute("DELETE FROM blackwater_vendor_history WHERE ts < ?", (cutoff,))
        last = conn.execute("SELECT MAX(ts) FROM blackwater_vendor_history").fetchone()[0]
        if fetched and (last is None or fetched - last >= MIN_SNAPSHOT_INTERVAL):
            conn.executemany("INSERT INTO blackwater_vendor_history VALUES (?, ?, ?)",
                             [(fetched, item, prices[item][0])
                              for item, *_ in CATALOG if prices.get(item)])

    summaries = {}
    for item, count, average, start, end, days in conn.execute("""
        SELECT item_id, COUNT(*), AVG(lowest), MIN(ts), MAX(ts),
               COUNT(DISTINCT CAST(ts / 86400 AS INTEGER))
        FROM blackwater_vendor_history
        WHERE ts BETWEEN ? AND ?
        GROUP BY item_id
    """, (cutoff, max(now, fetched or now))):
        enough = (count >= MIN_SNAPSHOTS and end - start >= MIN_SPAN
                  and days >= MIN_DAYS_WITH_LISTINGS)
        summaries[item] = (int(average) if enough else None, count)

    rows = []
    for item, name, vendor_key, size, cost in CATALOG:
        vendor, where = VENDORS[vendor_key]
        quote = prices.get(item)
        average, count = summaries.get(item, (None, 0))
        rows.append({"id": item, "name": name, "vendor": vendor, "where": where,
                     "size": size, "cost": cost, "blackwater": quote,
                     "avg": average, "samples": count})
    return {"fetched": fetched, "items": rows, "source": VENDOR_SOURCE}
