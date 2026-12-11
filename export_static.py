import json
import time
from pathlib import Path
from app import sync_blizzard_prices, list_crafts, get_db
from cross_market import build_comparison
from vendor_blackwater import build_vendor_blackwater
from auction_demand import export_demand

HISTORY_SECONDS = 7 * 86400
HISTORY_SHARDS = 32

def ensure_history_table(conn):
    conn.execute("""
        CREATE TABLE IF NOT EXISTS price_history (
            item_id INTEGER,
            ts INTEGER,
            min_buyout INTEGER,
            listed_qty INTEGER,
            partial INTEGER NOT NULL DEFAULT 0
        )
    """)
    columns = {row["name"] for row in conn.execute("PRAGMA table_info(price_history)")}
    if "listed_qty" not in columns:
        conn.execute("ALTER TABLE price_history ADD COLUMN listed_qty INTEGER")
    if "partial" not in columns:
        conn.execute("ALTER TABLE price_history ADD COLUMN partial INTEGER NOT NULL DEFAULT 0")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_price_hist_item_ts ON price_history(item_id, ts)")

def record_and_get_7d_avg(conn, now_ts, partial=False):
    ensure_history_table(conn)
    cutoff = now_ts - HISTORY_SECONDS
    conn.execute("DELETE FROM price_history WHERE ts < ?", (cutoff,))

    last_ts_row = conn.execute("SELECT MAX(ts) AS max_ts FROM price_history").fetchone()
    last_ts = last_ts_row["max_ts"] or 0
    if now_ts - last_ts >= 3000:
        conn.execute("""
            INSERT INTO price_history (item_id, ts, min_buyout, listed_qty, partial)
            SELECT item_id, ?, min_buyout, listed_qty, ?
            FROM ah_prices
            WHERE min_buyout > 0
        """, (now_ts, int(partial)))
    conn.commit()

    rows = conn.execute("""
        SELECT item_id, AVG(min_buyout) AS avg_7d
        FROM price_history
        GROUP BY item_id
    """).fetchall()
    return {r["item_id"]: int(round(r["avg_7d"])) for r in rows}

def export_auction_history(conn, snapshot_ts, lookup, directory=Path("auction-history")):
    # Only download the shard of the expanded item. A shared timeline preserves gaps.
    times = [row["ts"] for row in conn.execute(
        "SELECT DISTINCT ts FROM price_history WHERE ts <= ? AND partial = 0 ORDER BY ts",
        (snapshot_ts,)
    )]
    positions = {stamp: index for index, stamp in enumerate(times)}
    shards = [{} for _ in range(HISTORY_SHARDS)]
    for row in conn.execute("""
        SELECT item_id, ts, min_buyout, listed_qty FROM price_history
        WHERE ts <= ? AND partial = 0 ORDER BY item_id, ts
    """, (snapshot_ts,)):
        item = row["item_id"]
        if item in lookup:
            shards[item % HISTORY_SHARDS].setdefault(item, []).append([
                positions[row["ts"]], row["min_buyout"], row["listed_qty"]
            ])
    directory.mkdir(parents=True, exist_ok=True)
    for shard, items in enumerate(shards):
        with (directory / f"{shard}.json").open("w", encoding="utf-8") as stream:
            json.dump({"snapshot": snapshot_ts, "times": times, "items": items},
                      stream, separators=(",", ":"))


def get_daily_material_movers(conn, crafts, lookup, now_ts):
    """Rank recipe reagents by percent change between complete snapshots."""
    current = conn.execute("""
        SELECT MAX(ts) FROM price_history
        WHERE partial = 0 AND ts BETWEEN ? AND ?
    """, (now_ts - 5400, now_ts)).fetchone()[0]
    if current is None:
        return None
    target = current - 86400
    baseline = conn.execute("""
        SELECT ts FROM price_history
        WHERE partial = 0 AND ts BETWEEN ? AND ?
        ORDER BY ABS(ts - ?), ts DESC LIMIT 1
    """, (target - 5400, target + 5400, target)).fetchone()
    if baseline is None:
        return None
    previous = baseline[0]

    reagents = {r["item_id"]: r["name"] for c in crafts for r in (c.get("breakdown") or [])}
    movers = []
    for row in conn.execute("""
        SELECT p.item_id, MIN(p.min_buyout) AS before, MIN(n.min_buyout) AS after
        FROM price_history p JOIN price_history n ON p.item_id = n.item_id
        WHERE p.ts = ? AND n.ts = ? AND p.partial = 0 AND n.partial = 0
          AND p.min_buyout > 0 AND n.min_buyout > 0
        GROUP BY p.item_id
    """, (previous, current)):
        item, before, after = row
        if item not in reagents or item not in lookup:
            continue
        pct = (after - before) * 100 / before
        movers.append({"id": item, "name": lookup[item][0] or reagents[item] or f"Item #{item}",
                       "before": before, "after": after, "pct": pct})
    if not movers:
        return None
    up = max((m for m in movers if m["pct"] > 0),
             key=lambda m: (m["pct"], m["after"] - m["before"], -m["id"]), default=None)
    down = min((m for m in movers if m["pct"] < 0),
               key=lambda m: (m["pct"], m["after"] - m["before"], m["id"]), default=None)
    return {"from": previous, "to": current, "up": up, "down": down}


def get_raw_materials(conn, avg_map):
    cols = [r["name"] for r in conn.execute("PRAGMA table_info(ah_prices)").fetchall()]
    second_col = "COALESCE(a.second_buyout, 0)" if "second_buyout" in cols else "0"

    rows = conn.execute(f"""
        SELECT i.item_id, i.name, i.vendor_sell_price, i.vendor_buy_price,
               COALESCE(a.min_buyout, 0) AS min_buyout,
               {second_col} AS second_buyout,
               COALESCE(a.listed_qty, 0) AS listed_qty
        FROM items i
        LEFT JOIN ah_prices a ON i.item_id = a.item_id
        WHERE i.item_id NOT IN (SELECT DISTINCT output_item_id FROM recipes)
          AND LOWER(COALESCE(i.item_class, '')) NOT IN ('armor', 'weapon')
          AND (a.min_buyout > 0 OR i.vendor_buy_price > 0)
        ORDER BY i.name ASC
    """).fetchall()

    results = []
    for r in rows:
        d = dict(r)
        mb = d["min_buyout"]
        sb = d["second_buyout"]
        avg7 = avg_map.get(d["item_id"], 0)
        d["avg_7d"] = avg7
        d["deal_pct"] = round(((mb - avg7) / avg7) * 100) if (mb > 0 and avg7 > 0) else 0
        d["reset_profit"] = int(round(sb * 0.95)) - mb if (mb > 0 and sb > mb) else 0
        results.append(d)
    return results

def estimate_classic_de(ilvl, quality, item_class, mat_prices):
    q = (quality or "").upper()
    ic = (item_class or "").lower()
    if q not in ("UNCOMMON", "RARE") or ic not in ("armor", "weapon"):
        return 0

    is_weapon = (ic == "weapon")
    dust_w = 0.20 if is_weapon else 0.75
    ess_w = 0.75 if is_weapon else 0.20
    shard_w = 0.05

    if q == "RARE":
        if ilvl <= 25:
            return int(round(mat_prices.get(10978, 0) * 0.995))
        elif ilvl <= 30:
            return int(round(mat_prices.get(11084, 0) * 0.995))
        elif ilvl <= 35:
            return int(round(mat_prices.get(11138, 0) * 0.995))
        elif ilvl <= 40:
            return int(round(mat_prices.get(11139, 0) * 0.995))
        elif ilvl <= 45:
            return int(round(mat_prices.get(11177, 0) * 0.995))
        elif ilvl <= 50:
            return int(round(mat_prices.get(11178, 0) * 0.995))
        elif ilvl <= 55:
            return int(round(mat_prices.get(14343, 0) * 0.995))
        else:
            return int(round(mat_prices.get(14344, 0) * 0.995))

    if ilvl <= 15:
        dust_id, dust_avg, ess_id, ess_avg, shard_id = 10940, 1.5, 10938, 1.5, 10978
    elif ilvl <= 20:
        dust_id, dust_avg, ess_id, ess_avg, shard_id = 10940, 2.5, 10939, 1.5, 10978
    elif ilvl <= 25:
        dust_id, dust_avg, ess_id, ess_avg, shard_id = 10940, 4.0, 10998, 1.5, 10978
    elif ilvl <= 30:
        dust_id, dust_avg, ess_id, ess_avg, shard_id = 11083, 1.5, 11082, 1.5, 11084
    elif ilvl <= 35:
        dust_id, dust_avg, ess_id, ess_avg, shard_id = 11083, 3.5, 11134, 1.5, 11138
    elif ilvl <= 40:
        dust_id, dust_avg, ess_id, ess_avg, shard_id = 11137, 1.5, 11135, 1.5, 11139
    elif ilvl <= 45:
        dust_id, dust_avg, ess_id, ess_avg, shard_id = 11137, 3.5, 11174, 1.5, 11177
    elif ilvl <= 50:
        dust_id, dust_avg, ess_id, ess_avg, shard_id = 11176, 1.5, 11175, 1.5, 11178
    elif ilvl <= 55:
        dust_id, dust_avg, ess_id, ess_avg, shard_id = 11176, 3.5, 16202, 1.5, 14343
    else:
        dust_id, dust_avg, ess_id, ess_avg, shard_id = 16204, 2.5, 16203, 1.5, 14344

    ev = (
        dust_w * dust_avg * mat_prices.get(dust_id, 0)
        + ess_w * ess_avg * mat_prices.get(ess_id, 0)
        + shard_w * 1.0 * mat_prices.get(shard_id, 0)
    )
    return int(round(ev))

def get_boe_de_flips(conn, avg_map):
    mat_rows = conn.execute("""
        SELECT i.item_id, COALESCE(NULLIF(a.min_buyout, 0), i.vendor_sell_price, 0) AS price
        FROM items i
        LEFT JOIN ah_prices a ON i.item_id = a.item_id
        WHERE i.item_id IN (
            10940, 10938, 10939, 10998, 10978,
            11083, 11082, 11084, 11134, 11138,
            11137, 11135, 11139, 11174, 11177,
            11176, 11175, 11178, 16202, 14343,
            16204, 16203, 14344
        )
    """).fetchall()
    mat_prices = {r["item_id"]: r["price"] for r in mat_rows}

    rows = conn.execute("""
        SELECT i.item_id, i.name, i.item_level, i.quality, i.item_class,
               COALESCE(a.min_buyout, 0) AS min_buyout,
               COALESCE(a.listed_qty, 0) AS listed_qty
        FROM items i
        JOIN ah_prices a ON i.item_id = a.item_id
        WHERE a.min_buyout > 0
          AND i.item_level > 0
          AND UPPER(i.quality) IN ('UNCOMMON', 'RARE')
          AND LOWER(i.item_class) IN ('armor', 'weapon')
    """).fetchall()

    flips = []
    for r in rows:
        ev = estimate_classic_de(r["item_level"], r["quality"], r["item_class"], mat_prices)
        if ev <= 0:
            continue
        mb = r["min_buyout"]
        net_ev = int(round(ev * 0.95))
        profit = net_ev - mb
        avg7 = avg_map.get(r["item_id"], 0)
        flips.append({
            "item_id": r["item_id"],
            "name": r["name"],
            "min_buyout": mb,
            "listed_qty": r["listed_qty"],
            "de_value": ev,
            "net_de_value": net_ev,
            "profit": profit,
            "margin_pct": round((profit / mb) * 100) if mb > 0 else 0,
            "avg_7d": avg7,
            "deal_pct": round(((mb - avg7) / avg7) * 100) if (mb > 0 and avg7 > 0) else 0,
        })

    flips.sort(key=lambda x: x["profit"], reverse=True)
    return flips

def load_auction_item_names():
    path = Path(__file__).with_name("auction_item_names.json")
    return json.loads(path.read_text(encoding="utf-8"))["names"]


def build_auction_lookup(depth, items, avg_map, names):
    # Use name metadata only: keep prices, vendor values and item stats untouched.
    lookup = {}
    for item_id in depth:
        name = (items.get(item_id) or {}).get("name")
        if not name or not name.strip() or name == f"Item #{item_id}":
            name = names.get(str(item_id))
        lookup[item_id] = [name, avg_map.get(item_id) or None]
    return lookup


def main():
    print("Syncing live Blizzard Auction House data...")
    sync_res = sync_blizzard_prices(include_cross_market=True)
    if sync_res.get("status") != "ok":
        raise RuntimeError(sync_res.get("message", "Auction sync failed"))
    print(f"Synced {sync_res.get('updated_items', 0)} items.")

    conn = get_db()

    print("Calculating craft, vendor, disenchant, history & BoE flips...")
    payload = list_crafts()
    now_ts = payload["last_synced"] or int(time.time())
    sync = dict(conn.execute("SELECT key, value FROM sync_meta"))
    avg_map = record_and_get_7d_avg(conn, now_ts, partial=sync.get("commodities_stale") == "1")

    for c in payload["crafts"]:
        avg7 = avg_map.get(c["item_id"], 0)
        raw_ah = c.get("raw_ah_price", 0)
        c["avg_7d"] = avg7
        c["deal_pct"] = round(((raw_ah - avg7) / avg7) * 100) if (raw_ah > 0 and avg7 > 0) else 0

    materials = get_raw_materials(conn, avg_map)
    boe_flips = get_boe_de_flips(conn, avg_map)
    depth = {}
    for row in conn.execute("""SELECT item_id, price, SUM(qty) AS qty FROM auction_depth
                               GROUP BY item_id, price ORDER BY item_id, price"""):
        depth.setdefault(row["item_id"], []).append([row["price"], row["qty"]])
    auction_lookup = build_auction_lookup(depth, payload["items"], avg_map, load_auction_item_names())
    export_auction_history(conn, now_ts, auction_lookup)
    daily_material_movers = get_daily_material_movers(conn, payload['crafts'], auction_lookup, now_ts)
    vendors = {i: item["vendor_buy_price"] for i, item in payload["items"].items()
               if (item.get("vendor_buy_price") or 0) > 0}
    alliance = {"fetched": None, "prices": {}}
    if sync.get("commodities_stale") != "1" and sync.get("commodities"):
        alliance["fetched"] = int(sync["commodities"])
        for item, price, qty in conn.execute("""
            SELECT item_id, price, qty FROM auction_depth
            WHERE feed = 'commodities' ORDER BY item_id, price
        """):
            alliance["prices"].setdefault(item, [price, qty])
    cross_market = build_comparison(payload["crafts"], payload["items"], alliance,
                                    sync_res.get("other_markets", {}))
    vendor_blackwater = build_vendor_blackwater(conn, sync_res.get("other_markets", {}).get("blackwater", {}), now_ts)
    demand = export_demand(conn, now_ts, sync_res.get("other_markets", {}),
                           alliance_partial=sync.get("commodities_stale") == "1")
    conn.close()

    light_payload = {
        "recipe_skill_audit_version": 1,
        "crafts": payload["crafts"],
        "depth": depth,
        "auction_demand": demand,
        "auction_lookup": auction_lookup,
        "auction_history_snapshot": now_ts,
        "vendors": vendors,
        "commodities_stale": sync.get("commodities_stale") == "1",
        "commodity_time": int(sync.get("commodities", 0)),
        "materials": materials,
        "cross_market": cross_market,
        "vendor_blackwater": vendor_blackwater,
        "daily_material_movers": daily_material_movers,
        "boe_flips": boe_flips,
        "last_synced": now_ts,
    }

    with open("crafts.json", "w", encoding="utf-8") as f:
        json.dump(light_payload, f, separators=(",", ":"))
    print(f"Saved crafts.json: {len(payload['crafts'])} crafts, {len(materials)} mats, {len(boe_flips)} BoE DE items!")

if __name__ == "__main__":
    main()
