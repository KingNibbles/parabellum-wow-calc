"""Extract provenance-tagged dungeon drop locations from the pinned WoWSims Forever db.json."""
import json,sys
from pathlib import Path
rev="9c28cd2e220fda3dd04c6506d3bd5140dc36827a"
db=json.loads(Path(sys.argv[1]).read_text())
catalog={}
for i in range(4):
    catalog.update(json.loads(Path(f"gear-items-{i}.json").read_text())["items"])
zones={r["id"]:r["name"] for r in db["zones"]}
npcs={r["id"]:r["name"] for r in db["npcs"]}
out={}
records={}
for item in db["items"]:
    i=str(item["id"])
    if not (1<=item.get("type",0)<=12) or not (1<=item.get("reqLvl",0)<=60): continue
    if item.get("phase",1)!=1 or item.get("randomSuffixOptions"): continue
    stats=item.get("scalingOptions",{}).get("0",{}).get("stats",{})
    if not stats: continue
    locations=set()
    for row in item.get("sources",[]):
        d=row.get("drop",{})
        if d.get("difficulty")!=1 or d.get("zoneId") not in zones: continue
        locations.add((zones[d["zoneId"]],npcs.get(d.get("npcId"),d.get("otherName",""))))
    if locations:
        out[i]=sorted(locations)
        allowlist=item.get("classAllowlist",[])
        class_mask=sum(1<<(c-1) for c in set(allowlist) if isinstance(c,int) and 1<=c<=11) if allowlist else -1
        records[i]=catalog.get(i) or [
            item["name"],item["type"],item.get("armorType",0),item["reqLvl"],class_mask,
            bool(item.get("unique")),item.get("setId",0),False,item.get("icon",""),stats,bool(item.get("itemEffects"))
        ]
Path("gear-dungeons.json").write_text(json.dumps({"source":f"https://github.com/wowsims/forever/blob/{rev}/assets/database/db.json","items":out,"catalog":records},ensure_ascii=False,separators=(",",":"))+"\n")
print(len(out))
