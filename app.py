import math
import os
import sqlite3
import threading
import time
import requests
from fastapi import FastAPI
from fastapi.responses import HTMLResponse
from pydantic import BaseModel
from recipe_skills import recipe_skill
from cross_market import fetch_other_markets

app = FastAPI()
DB_PATH = "wow_forever.db"

BLIZZARD_CLIENT_ID = os.getenv("BLIZZARD_CLIENT_ID", "")
BLIZZARD_CLIENT_SECRET = os.getenv("BLIZZARD_CLIENT_SECRET", "")
REGION = "us"
CONNECTED_REALM_ID = 5149


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    cur = conn.cursor()

    cur.executescript("""
    CREATE TABLE IF NOT EXISTS items (
        item_id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        vendor_sell_price INTEGER DEFAULT 0,
        vendor_buy_price INTEGER
    );

    CREATE TABLE IF NOT EXISTS recipes (
        recipe_id INTEGER PRIMARY KEY,
        output_item_id INTEGER NOT NULL,
        output_qty INTEGER DEFAULT 1,
        profession TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recipe_reagents (
        recipe_id INTEGER NOT NULL,
        reagent_item_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        PRIMARY KEY (recipe_id, reagent_item_id)
    );

    CREATE TABLE IF NOT EXISTS ah_prices (
        item_id INTEGER PRIMARY KEY,
        min_buyout INTEGER NOT NULL
    );
    """)

    cur.execute("SELECT COUNT(*) FROM items")
    if cur.fetchone()[0] == 0:
        sample_items = [
            (14047, "Runecloth", 125, None),
            (14048, "Bolt of Runecloth", 625, None),
            (14341, "Rune Thread", 1250, 5000),
            (14046, "Runecloth Bag", 2500, None),
            (13856, "Runecloth Belt", 5840, None),
            (4306, "Silk Cloth", 150, None),
            (4305, "Bolt of Silk Cloth", 600, None),
            (6451, "Heavy Silk Bandage", 400, None),
            (2321, "Fine Thread", 25, 100),
            (7052, "Azure Silk Belt", 1850, None),
            (3820, "Stranglekelp", 100, None),
            (2453, "Bruiseweed", 25, None),
            (3371, "Empty Vial", 1, 4),
            (6373, "Elixir of Firepower", 350, None),
        ]
        cur.executemany("INSERT INTO items VALUES (?, ?, ?, ?)", sample_items)

        sample_recipes = [
            (1, 14048, 1, "Tailoring"),
            (2, 14046, 1, "Tailoring"),
            (3, 13856, 1, "Tailoring"),
            (4, 4305, 1, "Tailoring"),
            (5, 6451, 1, "First Aid"),
            (6, 7052, 1, "Tailoring"),
            (7, 6373, 1, "Alchemy"),
        ]
        cur.executemany("INSERT INTO recipes VALUES (?, ?, ?, ?)", sample_recipes)

        sample_reagents = [
            (1, 14047, 5),
            (2, 14048, 5),
            (2, 14341, 2),
            (3, 14048, 3),
            (3, 14341, 1),
            (4, 4306, 4),
            (5, 4306, 2),
            (6, 4305, 4),
            (6, 2321, 2),
            (7, 3820, 2),
            (7, 2453, 1),
            (7, 3371, 1),
        ]
        cur.executemany("INSERT INTO recipe_reagents VALUES (?, ?, ?)", sample_reagents)

        sample_ah = [
            (14047, 320),
            (14048, 1800),
            (14046, 21000),
            (13856, 4500),
            (4306, 160),
            (4305, 700),
            (6451, 380),
            (7052, 2200),
            (3820, 450),
            (2453, 210),
            (6373, 1500),
        ]
        cur.executemany("INSERT INTO ah_prices (item_id,min_buyout) VALUES (?, ?)", sample_ah)

    for col in ("second_buyout INTEGER DEFAULT 0", "listed_qty INTEGER DEFAULT 0"):
        try:
            cur.execute(f"ALTER TABLE ah_prices ADD COLUMN {col}")
        except sqlite3.OperationalError:
            pass

    cur.execute("""
        CREATE TABLE IF NOT EXISTS sync_meta (
            key TEXT PRIMARY KEY,
            value TEXT
        )
    """)

    cur.execute("""CREATE TABLE IF NOT EXISTS auction_depth (
        feed TEXT, item_id INTEGER, price INTEGER, qty INTEGER,
        PRIMARY KEY (feed, item_id, price)
    )""")
    cur.execute("UPDATE items SET vendor_buy_price = NULL WHERE vendor_buy_price = 0")
    conn.commit()
    conn.close()


init_db()
def load_data():
    conn = get_db()
    items = {row["item_id"]: dict(row) for row in conn.execute("SELECT * FROM items")}
    ah_rows = list(conn.execute("SELECT * FROM ah_prices"))
    ah_prices = {row["item_id"]: row["min_buyout"] for row in ah_rows}
    ah_meta = {
        row["item_id"]: {
            "second_buyout": row["second_buyout"] if "second_buyout" in row.keys() else row["min_buyout"],
            "listed_qty": row["listed_qty"] if "listed_qty" in row.keys() else 0,
        }
        for row in ah_rows
    }

    recipes = {}
    for r in conn.execute("SELECT * FROM recipes"):
        reagents = [
            (rr["reagent_item_id"], rr["quantity"])
            for rr in conn.execute("SELECT * FROM recipe_reagents WHERE recipe_id = ?", (r["recipe_id"],))
        ]
        recipes[r["output_item_id"]] = {
            "recipe_id": r["recipe_id"],
            "output_item_id": r["output_item_id"],
            "output_qty": r["output_qty"],
            "profession": r["profession"],
            "skill_level": recipe_skill(
                r["output_item_id"], r["profession"], r["output_qty"], reagents,
                r["skill_level"] if "skill_level" in r.keys() else None,
            ),
            "reagents": reagents,
        }
    conn.close()
    return items, recipes, ah_prices, ah_meta


def get_cheapest_cost(item_id, items, recipes, ah_prices, memo=None, visited=None):
    if memo is None:
        memo = {}
    if visited is None:
        visited = set()

    if item_id in memo:
        return memo[item_id]
    if item_id in visited:
        return (math.inf, "Unavailable")

    visited.add(item_id)
    item = items.get(item_id, {})
    candidates = []

    if (item.get("vendor_buy_price") or 0) > 0:
        candidates.append((item["vendor_buy_price"], "NPC Vendor"))

    if item_id in ah_prices and ah_prices[item_id] > 0:
        candidates.append((ah_prices[item_id], "AH Buyout"))

    if item_id in recipes:
        recipe = recipes[item_id]
        total_reagent_cost = 0.0
        possible = True
        for r_id, qty in recipe["reagents"]:
            unit_cost, _ = get_cheapest_cost(r_id, items, recipes, ah_prices, memo, visited)
            if unit_cost == math.inf:
                possible = False
                break
            total_reagent_cost += unit_cost * qty
        if possible:
            candidates.append((total_reagent_cost / recipe["output_qty"], "Sub-Crafted"))

    visited.remove(item_id)
    best = min(candidates, key=lambda x: x) if candidates else (math.inf, "Unavailable")
    memo[item_id] = best
    return best


@app.get("/", response_class=HTMLResponse)
def home():
    with open("index.html", "r", encoding="utf-8") as f:
        return f.read()

def get_de_value(item, ah_prices):
    cls = item.get("item_class", "")
    qual = item.get("quality", "COMMON")
    ilvl = item.get("item_level", 0)

    if cls not in ("Armor", "Weapon") or qual not in ("UNCOMMON", "RARE") or ilvl <= 0:
        return 0

    is_weapon = cls == "Weapon"
    d_w, e_w, s_w = (0.20, 0.75, 0.05) if is_weapon else (0.75, 0.20, 0.05)

    brackets = [
        (15, 10940, 1.5, 10938, 1.5, 10978),
        (20, 10940, 2.5, 10939, 1.5, 10978),
        (25, 10940, 4.0, 10998, 1.5, 11084),
        (30, 11083, 1.5, 11082, 1.5, 11138),
        (35, 11083, 2.5, 11134, 1.5, 11139),
        (40, 11137, 1.5, 11135, 1.5, 11177),
        (45, 11137, 2.5, 11174, 1.5, 11178),
        (50, 11176, 1.5, 11175, 1.5, 14343),
        (55, 11176, 2.5, 16202, 1.5, 14344),
        (99, 16204, 2.5, 16203, 1.5, 14344),
    ]

    for max_lvl, d_id, d_qty, e_id, e_qty, s_id in brackets:
        if ilvl <= max_lvl:
            if qual == "RARE":
                return ah_prices.get(s_id, 0)
            ev = (
                d_w * d_qty * ah_prices.get(d_id, 0)
                + e_w * e_qty * ah_prices.get(e_id, 0)
                + s_w * 1.0 * ah_prices.get(s_id, 0)
            )
            return round(ev)
    return 0

def get_last_synced() -> int:
    conn = get_db()
    row = conn.execute("SELECT value FROM sync_meta WHERE key = 'last_synced'").fetchone()
    conn.close()
    return int(row["value"]) if row else 0

@app.get("/api/crafts")
def list_crafts():
    items, recipes, ah_prices, ah_meta = load_data()
    results = []

    for item_id, recipe in recipes.items():
        if item_id not in items:
            continue

        memo = {}
        breakdown = []
        total_craft_cost = 0.0
        possible = True

        for r_id, qty in recipe["reagents"]:
            if r_id not in items:
                possible = False
                break
            unit_cost, source = get_cheapest_cost(r_id, items, recipes, ah_prices, memo)
            if unit_cost == math.inf:
                possible = False
                break
            line_cost = unit_cost * qty
            total_craft_cost += line_cost
            breakdown.append({
                "item_id": r_id,
                "name": items[r_id]["name"],
                "qty": qty,
                "unit_cost": round(unit_cost),
                "total_cost": round(line_cost),
                "source": source,
            })

        if not possible:
            continue

        craft_cost = round(total_craft_cost / recipe["output_qty"])
        vendor_price = items[item_id]["vendor_sell_price"]
        raw_ah = ah_prices.get(item_id, 0)
        meta = ah_meta.get(item_id, {"second_buyout": 0, "listed_qty": 0})
        listed_qty = meta["listed_qty"]

        is_stackable = recipe["output_qty"] > 1 or listed_qty > 15
        deposit_fee = round(vendor_price * (0.15 if is_stackable else 0.60))
        net_ah = max(0, int(raw_ah * 0.95) - deposit_fee)

        de_value = round(get_de_value(items[item_id], ah_prices) * 0.95)
        best_return = max(vendor_price, net_ah, de_value)
        profit = best_return - craft_cost
        margin_pct = round((profit / craft_cost) * 100, 1) if craft_cost > 0 else 0.0

        risk_flag = "Safe"
        if profit > 0 and net_ah > vendor_price and net_ah > de_value:
            if listed_qty <= 1:
                risk_flag = "1 Listed (Risky)"
            elif listed_qty < 5 and raw_ah > vendor_price * 4:
                risk_flag = "Low Supply"

        if profit <= 0:
            action = "Loss"
        elif de_value > vendor_price and de_value >= net_ah:
            action = "Disenchant"
        elif vendor_price >= net_ah:
            action = "Vendor"
        else:
            action = "List on AH"

        results.append({
            "item_id": item_id,
            "name": items[item_id]["name"],
            "profession": recipe["profession"],
            "output_qty": recipe["output_qty"],
            "skill_level": recipe.get("skill_level"),
            "craft_cost": craft_cost,
            "vendor_price": vendor_price,
            "de_value": de_value,
            "raw_ah_price": raw_ah,
            "deposit_fee": deposit_fee,
            "net_ah_price": net_ah,
            "profit": profit,
            "margin_pct": margin_pct,
            "listed_qty": listed_qty,
            "risk_flag": risk_flag,
            "best_action": action,
            "breakdown": breakdown,
        })

    results.sort(key=lambda x: x["profit"], reverse=True)
    return {"crafts": results, "ah_prices": ah_prices, "items": items, "last_synced": get_last_synced()}



class PriceUpdate(BaseModel):
    item_id: int
    min_buyout: int


@app.post("/api/update-price")
def update_price(data: PriceUpdate):
    conn = get_db()
    conn.execute(
        "INSERT INTO ah_prices (item_id, min_buyout) VALUES (?, ?) ON CONFLICT(item_id) DO UPDATE SET min_buyout = excluded.min_buyout",
        (data.item_id, data.min_buyout),
    )
    conn.commit()
    conn.close()
    return {"status": "ok"}


RULESET_ID = 2
AUCTION_HOUSE_ID = 111


@app.get("/api/forever-houses")
def list_forever_houses():
    if not BLIZZARD_CLIENT_ID or not BLIZZARD_CLIENT_SECRET:
        return {"error": "Add BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET first."}

    oauth_host = "oauth.battle.net"
    token_res = requests.post(
        "https://" + oauth_host + "/token",
        data={"grant_type": "client_credentials"},
        auth=(BLIZZARD_CLIENT_ID, BLIZZARD_CLIENT_SECRET),
        timeout=15,
    )
    access_token = token_res.json()["access_token"]

    api_host = REGION + ".api.blizzard.com"
    index_url = "https://" + api_host + f"/data/wow/ruleset/{RULESET_ID}/auctions/index"
    params = {"namespace": f"dynamic-forever-{REGION}", "locale": "en_US"}
    headers = {"Authorization": f"Bearer {access_token}"}

    res = requests.get(index_url, params=params, headers=headers, timeout=20)
    return res.json()


@app.post("/api/sync-blizzard")
def sync_blizzard():
    return sync_blizzard_prices()


def sync_blizzard_prices(include_cross_market=False):
    if not BLIZZARD_CLIENT_ID or not BLIZZARD_CLIENT_SECRET:
        return {"status": "error", "message": "Set BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET in app.py first."}

    oauth_host = "oauth.battle.net"
    token_res = requests.post(
        "https://" + oauth_host + "/token",
        data={"grant_type": "client_credentials"},
        auth=(BLIZZARD_CLIENT_ID, BLIZZARD_CLIENT_SECRET),
        timeout=15,
    )
    token_res.raise_for_status()
    access_token = token_res.json()["access_token"]

    api_host = REGION + ".api.blizzard.com"
    params = {"namespace": f"dynamic-forever-{REGION}", "locale": "en_US"}
    headers = {"Authorization": f"Bearer {access_token}"}

    # 1. Fetch Realm Auctions (bags, armor, weapons)
    ah_url = "https://" + api_host + f"/data/wow/ruleset/{RULESET_ID}/auctions/{AUCTION_HOUSE_ID}"
    ah_res = requests.get(ah_url, params=params, headers=headers, timeout=30)
    ah_res.raise_for_status()
    realm = ah_res.json()["auctions"]
    comm_url = ah_url + "/commodities"
    try:
        response = requests.get(comm_url, params=params, headers=headers, timeout=30)
        response.raise_for_status()
        commodities = response.json()["auctions"]
        if not isinstance(commodities, list):
            raise ValueError("Invalid commodity snapshot")
    except (requests.RequestException, KeyError, ValueError, TypeError):
        commodities = None

    now_ts = int(time.time())
    conn = get_db()
    try:
        with conn:
            conn.execute("DELETE FROM ah_prices")
            for feed, auctions in (("realm", realm), ("commodities", commodities)):
                conn.execute("DELETE FROM auction_depth WHERE feed = ?", (feed,))
                if auctions is None and feed == "commodities":
                    continue  # Preserve last success time, exclude stale offers.
                if not isinstance(auctions, list):
                    raise ValueError("Invalid auction snapshot")
                levels = {}
                for auction in auctions:
                    qty = auction.get("quantity", 1)
                    if qty <= 0:
                        continue
                    price = auction.get("unit_price") or (auction.get("buyout", 0) // qty)
                    item_id = auction.get("item", {}).get("id")
                    if item_id and price > 0:
                        key = (item_id, price)
                        levels[key] = levels.get(key, 0) + qty
                conn.executemany("INSERT INTO auction_depth VALUES (?, ?, ?, ?)",
                                 ((feed, item, price, qty) for (item, price), qty in levels.items()))
                conn.execute("INSERT OR REPLACE INTO sync_meta VALUES (?, ?)", (feed, str(now_ts)))

            rows = conn.execute("""SELECT item_id, price, SUM(qty) AS qty FROM auction_depth
                                   GROUP BY item_id, price ORDER BY item_id, price""")
            by_item = {}
            for row in rows:
                by_item.setdefault(row["item_id"], []).append((row["price"], row["qty"]))
            for item, levels in by_item.items():
                reference = min(len(levels) - 1, max(1, len(levels) // 4))
                conn.execute("""INSERT INTO ah_prices (item_id,min_buyout,second_buyout,listed_qty)
                                VALUES (?, ?, ?, ?)""",
                             (item, levels[0][0], levels[reference][0], sum(q for _, q in levels)))
            conn.execute("INSERT OR REPLACE INTO sync_meta VALUES ('last_synced', ?)", (str(now_ts),))
            conn.execute("INSERT OR REPLACE INTO sync_meta VALUES ('commodities_stale', ?)",
                         ("1" if commodities is None else "0",))
    finally:
        conn.close()
    result = {"status": "ok", "updated_items": len(by_item), "last_synced": now_ts}
    # Extra markets are for the static export only. They never overwrite Alliance data.
    if include_cross_market:
        def read_commodities(house_id):
            url = "https://" + api_host + f"/data/wow/ruleset/{RULESET_ID}/auctions/{house_id}/commodities"
            try:
                response = requests.get(url, params=params, headers=headers, timeout=20)
                response.raise_for_status()
                return response.json()["auctions"]
            except requests.RequestException as exc:
                raise ValueError("Commodity snapshot unavailable") from exc

        result["other_markets"] = fetch_other_markets(read_commodities)
        for house, snapshot in result["other_markets"].items():
            print(f"Cross-market {house}: {len(snapshot['prices'])} commodities"
                  if snapshot["fetched"] is not None else f"Cross-market {house}: unavailable")
    return result
