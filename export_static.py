import json
from app import sync_blizzard, list_crafts, get_db

def get_raw_materials():
    conn = get_db()
    rows = conn.execute("""
        SELECT i.item_id, i.name, i.vendor_sell_price, i.vendor_buy_price,
               COALESCE(a.min_buyout, 0) AS min_buyout,
               COALESCE(a.listed_qty, 0) AS listed_qty
        FROM items i
        LEFT JOIN ah_prices a ON i.item_id = a.item_id
        WHERE i.item_id NOT IN (SELECT DISTINCT output_item_id FROM recipes)
          AND (a.min_buyout > 0 OR i.vendor_buy_price > 0)
        ORDER BY i.name ASC
    """).fetchall()
    conn.close()
    return [dict(r) for r in rows]

def main():
    print("Syncing live Blizzard Auction House data...")
    sync_res = sync_blizzard()
    print(f"Synced {sync_res.get('updated_items', 0)} items.")

    print("Calculating craft, vendor, and disenchant profits...")
    payload = list_crafts()
    materials = get_raw_materials()

    light_payload = {
        "crafts": payload["crafts"],
        "materials": materials,
        "last_synced": payload["last_synced"],
    }

    with open("crafts.json", "w", encoding="utf-8") as f:
        json.dump(light_payload, f, separators=(",", ":"))
    print(f"Saved crafts.json with {len(payload['crafts'])} crafts and {len(materials)} raw materials!")

if __name__ == "__main__":
    main()
