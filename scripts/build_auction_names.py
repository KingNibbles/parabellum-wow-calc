"""Build a names-only auction catalog from WoW Forever data (no network access)."""
import argparse
import csv
import json
from pathlib import Path

WAGO = "https://wago.tools/db2/ItemSparse/csv"
EVERLOOK = "https://everlookdb.com/data.html"


def valid_name(name):
    name = name.strip()
    if (not name or name.casefold().startswith(("item #", "[dnt]", "zzold"))
            or any(ord(ch) < 32 for ch in name)):
        return None
    return name


def index_names(rows):
    names = {}
    for raw_id, raw_name in rows:
        item_id = int(raw_id)
        name = valid_name(raw_name)
        if item_id <= 0 or not name:
            continue
        if item_id in names and names[item_id] != name:
            raise ValueError(f"Conflicting names for item {item_id}")
        names[item_id] = name
    return names


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("build", help="Build used to download the wago.tools ItemSparse CSV")
    parser.add_argument("item_sparse", type=Path)
    parser.add_argument("everlook_items", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    community = json.loads(args.everlook_items.read_text(encoding="utf-8"))
    if community["build"] != args.build:
        parser.error("Source builds must match")
    server_names = index_names((row["id"], row["name"]) for row in community["data"])
    with args.item_sparse.open(encoding="utf-8-sig", newline="") as csv_file:
        client_names = index_names((row["ID"], row["Display_lang"]) for row in csv.DictReader(csv_file))
    names = server_names | client_names
    with args.output.open("w", encoding="utf-8") as out:
        source = {"build": args.build, "sources": [f"{WAGO}?build={args.build}", EVERLOOK]}
        out.write(json.dumps(source, ensure_ascii=True)[:-1] + ', "names": {\n')
        out.write(",\n".join(f"  {json.dumps(str(i))}: {json.dumps(names[i], ensure_ascii=True)}"
                              for i in sorted(names)))
        out.write("\n}}\n")
    print(f"Cataloged {len(names):,} names from WoW Forever build {args.build}.")


if __name__ == "__main__":
    main()
