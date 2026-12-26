"""Export obtainable-crafting evidence separately from item stats.

Use the Forever item_sources snapshot (not Classic loot guesses), the existing
audited leveling recipe mapping, and observed positive Alliance listings.
No source is assumed merely from a spell or a materials price.
"""
import argparse
import collections
import hashlib
import json
import sqlite3
from pathlib import Path


def build(root, source):
    read = lambda name: json.loads((root / name).read_text())
    build_id = read("gear-forever-0.json")["build"]
    meta = json.loads((source / "meta.json").read_text())
    if meta["client_build"] != build_id:
        raise ValueError("Source and gear builds do not match")
    sources_bytes = (source / "item_sources.json").read_bytes()
    links = collections.defaultdict(list)
    for row in json.loads(sources_bytes):
        links[row["item_id"]].append(row)
    leveling = read("leveling-recipes.json")
    recipes = collections.defaultdict(list)
    for rows in leveling["professions"].values():
        for row in rows:
            recipes[row[6]].append(row)
    catalog = {}
    for i in range(4):
        catalog.update(read(f"gear-items-{i}.json")["items"])
    crafts = {row["item_id"]: row for row in read("crafts.json")["crafts"]}
    with sqlite3.connect(f"file:{root / 'wow_forever.db'}?mode=ro", uri=True) as db:
        observed = dict(db.execute(
            "SELECT item_id, MAX(ts) FROM price_history WHERE listed_qty > 0 AND min_buyout > 0 GROUP BY item_id"))
    result = {}
    for id in sorted(set(crafts) | set(recipes)):
        if str(id) not in catalog or not catalog[str(id)][7]:
            continue
        spells = {a["source_id"] for a in links[id] if a["kind"] == "crafted"}
        matches = [r for r in recipes[id] if r[0] in spells]
        # A distinct, current teaching item is necessary for pattern evidence.
        # Don't choose arbitrarily between conflicting recipe records.
        patterns = {r[9] for r in matches}
        pattern = next(iter(patterns)) if len(patterns) == 1 else 0
        evidence, detail = "", ""
        if id in observed:
            evidence, detail = "observed-item", observed[id]
        elif pattern and pattern in observed:
            evidence, detail = "observed-pattern", observed[pattern]
        elif len(patterns) == 1 and not pattern and matches and all(not r[10] for r in matches):
            evidence, detail = "trainer", matches[0][0]
        elif pattern:
            # The source snapshot uses Questie for vendors and quest rewards;
            # its Classic fallback drop data are NOT Forever acquisition proof.
            known = [a for a in links[pattern] if a["kind"] in ("vendor", "quest")]
            if known:
                a = known[0]
                evidence, detail = "documented-pattern", f'{a["kind"]}: {a["name"]}'
        result[str(id)] = [pattern, evidence, detail]
    doc = dict(version=1, build=build_id, recipeBuild=leveling["build"],
               sourceGeneratedUTC=meta["generated_utc"],
               sourceDigest=hashlib.sha256(sources_bytes).hexdigest(),
               source="Forever item-source data (Questie vendors/quests), audited trainer mapping, positive Alliance auction history",
               items=result)
    (root / "gear-availability.json").write_text(json.dumps(doc, separators=(",", ":")) + "\n")
    print(collections.Counter(row[1] or "unconfirmed" for row in result.values()))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("source", type=Path)
    p.add_argument("--root", type=Path, default=Path("."))
    a = p.parse_args()
    build(a.root.resolve(), a.source)
