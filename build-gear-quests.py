"""Build the standalone quest reward index from local Forever Armory JSON exports.

Download api/{meta,items,quests,item_sources}.json from the recorded source into
the working directory. Run this script alongside the existing gear data files.
Quest and source facts are attributed separately in the output. See the source
README for provenance, including QuestieDB (GPL-3.0).
"""
from pathlib import Path
import hashlib
import json

ROOT = Path(".")
INPUTS = ("meta", "items", "quests", "item_sources")
SOURCES = {name: (ROOT / f"{name}.json").read_bytes() for name in INPUTS}
meta, items, quests, sources = (json.loads(SOURCES[name]) for name in INPUTS)
quest_by_id = {q["id"]: q for q in quests}
items_by_id = {i["id"]: i for i in items}
classes = dict(Warrior=1, Paladin=2, Hunter=3, Rogue=4, Priest=5, Shaman=7, Mage=8, Warlock=9, Druid=11)
factions = {"Both": 0, "Alliance": 1, "Horde": 2}
slots = {1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 20, 21, 22, 23, 25, 26, 28}
audit = {}
for i in range(8):
    audit.update(json.loads((ROOT / f"gear-forever-{i}.json").read_text())["items"])
atlas = set()
for i in range(4):
    atlas.update(json.loads((ROOT / f"gear-equipped-{i}.json").read_text())["items"])
reward_gear = {}
verified = {}
records = {}
for row in sources:
    if row.get("kind") != "quest":
        continue
    item_id, qid = row["item_id"], row["source_id"]
    item, q = items_by_id.get(item_id), quest_by_id.get(qid)
    if not item or not q or item.get("inventory_type") not in slots or item.get("item_class") not in ("Weapon", "Armor"):
        continue
    reward_gear.setdefault(item_id, set()).add(qid)
    key = str(item_id)
    if not ((audit.get(key) and audit[key][0]) or key in atlas):
        continue
    if q.get("faction") not in factions or "required_level" not in q or not 0 <= q["required_level"] <= 60:
        continue
    class_names = [name.strip() for name in q.get("classes", "").split(",") if name.strip()]
    if any(name not in classes for name in class_names):
        continue
    class_mask = sum(1 << (classes[name] - 1) for name in set(class_names))
    raw_mask = item.get("class_mask")
    if type(raw_mask) is not int:
        continue
    records[qid] = [q["name"], max(1, q["required_level"]), factions[q["faction"]], class_mask, q.get("zone", "")]
    entry = verified.setdefault(item_id, [raw_mask, []])
    if qid not in entry[1]:
        entry[1].append(qid)

result = {
    "version": 1,
    "source": "https://gblaku.github.io/wow-forever-kb/api/",
    "questProvenance": "WoW Forever Armory / QuestieDB (GPL-3.0); https://github.com/Questie/QuestieDB",
    "build": meta["client_build"], "generatedUtc": meta["generated_utc"],
    "inputDigests": {name: hashlib.sha256(data).hexdigest() for name, data in SOURCES.items()},
    "scannedQuests": len(quests), "gearRewardItems": len(reward_gear),
    "quests": dict(sorted(records.items())),
    "items": {k: [v[0], sorted(v[1])] for k, v in sorted(verified.items())},
}
(ROOT / "gear-quests.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n")
print(f"{len(verified)} verified-stat gear rewards, {len(records)} source quests, {len(reward_gear)} documented gear items.")
