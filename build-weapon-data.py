"""Build the weapon stat and loot overlay from the pinned WoWSims Forever database."""
import json, sys, math
from pathlib import Path
revision="9c28cd2e220fda3dd04c6506d3bd5140dc36827a"
db=json.loads(Path(sys.argv[1]).read_text())
catalog={}
for i in range(4):
    catalog.update(json.loads(Path(f"gear-items-{i}.json").read_text())["items"])
zones={r["id"]:r["name"] for r in db["zones"]}
npcs={r["id"]:r["name"] for r in db["npcs"]}
records={}; drops={}
for item in db["items"]:
    i=str(item["id"]); slot=item.get("type")
    if slot not in (13,14): continue
    wt=item.get("weaponType",0); ht=item.get("handType",0); rt=item.get("rangedWeaponType",0)
    if slot==13 and not (wt and ht) or slot==14 and not rt: continue
    base=item.get("scalingOptions",{}).get("0",{})
    prev=catalog.get(i)
    mask=sum(1<<(c-1) for c in set(item.get("classAllowlist",[])) if isinstance(c,int) and 1<=c<=11) or -1
    row=list(prev) if prev and prev[1]==slot else [
        item["name"],slot,0,item.get("reqLvl",0),mask,bool(item.get("unique")),item.get("setId",0),
        False,item.get("icon",""),base.get("stats",{}),bool(item.get("itemEffects"))
    ]
    if mask!=-1:row[4]=mask if row[4] in (-1,0) else row[4]&mask
    row[7]=bool(row[7] and item.get("phase",1)==1 and not item.get("randomSuffixOptions") and 1<=row[3]<=60)
    dps=base.get("unroundedDps",0)
    row.append([wt,ht,rt, round(dps,2) if isinstance(dps,(float,int)) and math.isfinite(dps) else 0,item.get("weaponSpeed",0)])
    records[i]=row
    req=item.get("reqLvl",0)
    if not(1<=req<=60) or item.get("phase",1)!=1 or item.get("randomSuffixOptions"):continue
    sites=set()
    for source in item.get("sources",[]):
        d=source.get("drop",{})
        if d.get("difficulty")!=1 or d.get("zoneId") not in zones: continue
        sites.add((zones[d["zoneId"]],npcs.get(d.get("npcId"),d.get("otherName",""))))
    if sites:drops[i]=sorted(sites)
Path("gear-weapons.json").write_text(json.dumps({"source":f"https://github.com/wowsims/forever/blob/{revision}/assets/database/db.json","catalog":records,"drops":drops},ensure_ascii=False,separators=(",",":"))+"\n")
print(f"{len(records)} catalog rows; {len(drops)} mapped dungeon drops; {sum(1 for r in records.values() if r[7])} with verified trade eligibility")
