"""Generate the equipped-only companion catalog from pinned, local data.

Use the WoWSims snapshot recorded in gear-forever-0.json as sims.json, and
gear-forever-0.json through gear-forever-7.json from this release. New entries
provide a name and verified base stats but are not promoted to upgrades.
"""
from pathlib import Path
import json
import hashlib

SOURCES = {
    "hotfix": "https://github.com/wowsims/forever/blob/4e7b2e4d38c19b4cb390c94c7956beab7e7471a2/assets/database/db.json",
    "6612": "https://foreverchanges.pro/item/6612/sages-boots",
    "14166": "https://foreverchanges.pro/item/14166/buccaneers-bracers",
    "279835": "https://foreverdb.net/item/279835-vine-pruners-cloak",
    "7746": "https://foreverdb.net/item/7746-explorers-league-commendation",
    "9623": "https://foreverdb.net/item/9623-civinad-robes",
}
CLOAK = {
    "id":279835,"name":"Vine Pruner's Cloak","type":4,"armorType":1,"quality":2,
    "scalingOptions":{"0":{"ilvl":36,"stats":{"2":6,"4":5,"5":5,"27":24}}},
    # Target-specific spell damage is not a general base stat and is not scored.
    "itemEffects":[{"conditional":True}],
}
BINDING = {i:"Binds when picked up" for i in (7746,9623,279835)}
SELL = {279835:2832}
OBSERVED = {
    279835:CLOAK,
    6612:{"id":6612,"name":"Sage's Boots","type":10,"armorType":1,"quality":2,"reqLvl":23,
          "scalingOptions":{"0":{"ilvl":28,"stats":{"27":29}}}},
    14166:{"id":14166,"name":"Buccaneer's Bracers","type":6,"armorType":1,"quality":2,"reqLvl":14,
          "scalingOptions":{"0":{"ilvl":19,"stats":{"27":14}}}},
}
BINDING.update({6612:"Binds when equipped",14166:"Binds when equipped"})

def build(root):
    audits=[json.loads((root/f"gear-forever-{i}.json").read_bytes()) for i in range(8)]
    base=audits[0]
    inputs=(root/"sims.json").read_bytes()
    if hashlib.sha256(inputs).hexdigest()!=base["inputDigests"]["sims.json"]:
        raise ValueError("Expected the same pinned snapshot as the audited catalog")
    existing={int(k) for a in audits for k in a["items"]}
    sims={x["id"]:x for x in json.loads(inputs)["items"]}
    for iid,item in OBSERVED.items():sims.setdefault(iid,item)
    shards=[{} for _ in range(4)]
    for iid,x in sorted(sims.items()):
        g=x.get("type",0)
        if iid in existing or not 1<=g<=14:
            continue
        s=x.get("scalingOptions",{}).get("0")
        if not s or not x.get("name"): continue
        damage=[s.get("weaponDamageMin",0),s.get("weaponDamageMax",0)]
        speed=x.get("weaponSpeed",0)
        dps=(sum(damage)/(2*speed) if damage[1]>0 and speed>0 else s.get("unroundedDps",0))
        weapon=[x.get("weaponType",0),x.get("handType",0),x.get("rangedWeaponType",0),round(dps,5),speed] if g>12 else None
        if weapon and not any(weapon[:3]):weapon=None
        flags=int(bool(x.get("itemEffects")))|int(bool(x.get("setId")))*2|int(bool(x.get("unique") or x.get("limitCategory")))*4
        shards[iid%4][iid]=[x["name"],g,x.get("armorType",0),x.get("reqLvl",0),s.get("stats",{}),
            x["quality"],s.get("ilvl",0),*damage,weapon,flags,BINDING.get(iid,""),SELL.get(iid,0),int(iid in OBSERVED)]
    count=sum(map(len,shards))
    for i,items in enumerate(shards):
        data={"version":1,"build":base["build"],"count":count,"items":items}
        if i==0:data["sources"]=SOURCES
        (root/f"gear-equipped-{i}.json").write_text(json.dumps(data,separators=(",",":"),ensure_ascii=False)+"\n",encoding="utf-8")
    print(f"{count} additional equipped items.")

if __name__=="__main__":
    build(Path("."))
