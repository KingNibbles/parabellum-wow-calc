import json
from app import sync_blizzard, list_crafts

def main():
    print("Syncing live Blizzard Auction House data...")
    sync_res = sync_blizzard()
    print(f"Synced {sync_res.get('updated_items', 0)} items.")

    print("Calculating craft, vendor, and disenchant profits...")
    payload = list_crafts()
    # Keep only what the frontend needs so crafts.json stays small (~400 KB)
    light_payload = {
        "crafts": payload["crafts"],
        "last_synced": payload["last_synced"],
    }

    with open("crafts.json", "w", encoding="utf-8") as f:
        json.dump(light_payload, f, separators=(",", ":"))
    print("Saved crafts.json successfully!")

if __name__ == "__main__":
    main()
