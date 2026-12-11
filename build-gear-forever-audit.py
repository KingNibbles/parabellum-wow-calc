"""Build Gear Planner verification overlays from pinned local JSON inputs (no network).

Download WoWSims db.json at a reviewed commit and the client export/meta from
the URLs in SOURCES. Verify the build and provenance before regenerating.
Classic estimates, hidden rows and changed slots are not silently scored.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re

SOURCES = {
    "client": "https://gblaku.github.io/wow-forever-kb/api/items.json",
    "clientMeta": "https://gblaku.github.io/wow-forever-kb/api/meta.json",
    "hotfix": "https://github.com/wowsims/forever/blob/4e7b2e4d38c19b4cb390c94c7956beab7e7471a2/assets/database/db.json",
}
CLIENT_BUILD = "1.60.1.71346"
CLIENT_GENERATED = "2026-12-10T22:40:55Z"
# WoWSims Stat enum, not the game client's raw ItemMod numeric enum.
STATS = dict(enumerate(["strength","agility","stamina","intellect","healing","spell_damage"] ))
STATS.update({13:"spirit",14:"attack_power",15:"ranged_attack_power",17:"hit",18:"crit",19:"haste",
    21:"expertise",22:"defense",23:"block",24:"block_value",25:"dodge",26:"parry",27:"armor",
    28:"bonus_armor",31:"mp5",32:"arcane_res",33:"fire_res",34:"frost_res",35:"nature_res",36:"shadow_res"})
SCHOOLS = {"Arcane":6,"Fire":7,"Frost":8,"Holy":9,"Nature":10,"Shadow":11}
INVENTORY = {1:1,2:2,3:3,5:5,6:8,7:9,8:10,9:6,10:7,11:11,12:12,13:13,14:13,15:14,
    16:4,17:13,20:5,21:13,22:13,23:13,25:14,26:14,28:14}
RANGED = {"Bow":1,"Crossbow":2,"Gun":3,"Thrown":4,"Wand":5,"Idol":6,"Libram":7,"Totem":8}
CURATED = {7721: {"bind":"Binds when picked up","sell":18003,
    "source":"https://foreverdb.net/item/7721-hand-of-righteousness"}}

def client_stats(raw):
    result = {str(i): raw[key] for i, key in STATS.items() if raw.get(key)}
    # Generic Spell Power applies to both healing and damage.
    if raw.get("spell_power"):
        for k in ("4","5"): result[k] = result.get(k,0) + raw["spell_power"]
    for amount,school in re.findall(r"([+-]\d+) (Arcane|Fire|Frost|Holy|Nature|Shadow) spell damage",
            raw.get("other_stats","")):
        key=str(SCHOOLS[school])
        result[key]=result.get(key,0)+int(amount)
    return result

def client_weapon(raw, slot):
    inv, name = raw.get("inventory_type"), raw.get("subclass","")
    dps = raw.get("dps",0)
    speed = raw.get("speed",0)
    if slot == 14:
        return [0,0,RANGED[name],dps,speed] if name in RANGED else None
    if inv == 14: return [7,3,0,0,0]
    if inv == 23: return [5,3,0,0,0]
    typ = {"Axe":1,"Dagger":2,"Fist Weapon":3,"Mace":4,"Polearm":6,"Staff":8,"Sword":9}.get(
        name.removeprefix("One-Handed ").removeprefix("Two-Handed "))
    hand = {21:1,13:2,22:3,17:4}.get(inv)
    return [typ,hand,0,dps,speed] if typ and hand else None

def make_overlay(catalog, sim, raw):
    source = sim.get("scalingOptions",{}).get("0") if sim.get("type")==catalog[1] else None
    client = (raw.get("hidden")==0 and raw.get("estimated")==0 and
        INVENTORY.get(raw.get("inventory_type"))==catalog[1])
    if not source and not client: return [0]
    binding = raw.get("bonding","") if client else ""
    sell = raw.get("sell_price_copper",0) if client else 0
    effect = bool(re.search(r"Use:|Chance on hit:", raw.get("effects",""), re.I)) if client else False
    unique = bool(raw.get("is_unique")) if client else False
    restricted = bool(raw.get("required_reputation") or raw.get("rep_rank")) if client else False
    if source:
        tag, quality, level, req = 2, sim["quality"],source.get("ilvl",0),sim.get("reqLvl",0)
        stats = source.get("stats",{})
        mn,mx = source.get("weaponDamageMin",0),source.get("weaponDamageMax",0)
        weapon = [sim.get("weaponType",0),sim.get("handType",0),sim.get("rangedWeaponType",0),
            round(source.get("unroundedDps",0),4),sim.get("weaponSpeed",0)] if catalog[1]>12 else None
        if weapon and not any(weapon[:3]): weapon=None
        if not weapon and client and catalog[1]>12: weapon=client_weapon(raw,catalog[1])
        effect = effect or bool(sim.get("itemEffects"))
        unique = unique or bool(sim.get("unique") or sim.get("limitCategory"))
        restricted = restricted or bool(sim.get("factionRestriction") or sim.get("requiredProfession"))
        set_item=bool(sim.get("setId"))
    else:
        tag, quality, level, req = 1, raw["quality"],raw["item_level"],raw["required_level"]
        stats=client_stats(raw)
        mn,mx=raw.get("min_damage",0),raw.get("max_damage",0)
        weapon=client_weapon(raw,catalog[1]) if catalog[1]>12 else None
        set_item=bool(raw.get("item_set"))
    # Never use the classic fallback for binding or sell amount.
    fix=CURATED.get(raw.get("id") or sim.get("id"),{})
    binding=fix.get("bind",binding)
    sell=fix.get("sell",sell)
    if not isinstance(mn,(int,float)) or not isinstance(mx,(int,float)) or not 0 <= mn <= mx:
        raise ValueError("Invalid weapon damage")
    if any(not isinstance(v,(int,float)) or not 0<=int(k)<=39 for k,v in stats.items()):
        raise ValueError("Unknown or malformed WoWSims stat")
    flags=int(effect)|int(set_item)<<1|int(unique)<<2|int(restricted)<<3
    return [tag,quality,level,mn,mx,binding,sell,req if req!=catalog[3] else None,
        stats if stats!=catalog[9] else None,(weapon if weapon is not None else False) if weapon != (catalog[11] if len(catalog)>11 else None) else None,flags]

def read(path):
    return json.loads(path.read_bytes())

def build(args):
    d=args.dir
    meta=read(d/"kib-meta.json")
    if meta.get("client_build")!=CLIENT_BUILD or meta.get("generated_utc")!=CLIENT_GENERATED:
        raise ValueError("Unexpected client extract: review the source and build before changing the pinned build")
    catalog=read(d/"gear-dungeons.json")["catalog"]
    for i in range(4): catalog.update(read(d/f"gear-items-{i}.json")["items"])
    catalog.update(read(d/"gear-weapons.json")["catalog"])
    client={str(x["id"]):x for x in read(d/"kib-items.json")}
    sim={str(x["id"]):x for x in read(d/"sims.json")["items"]}
    shards=[{} for _ in range(8)]
    counts=Counter()
    for key,item in sorted(catalog.items(),key=lambda t:int(t[0])):
        entry=make_overlay(item,sim.get(key,{}),client.get(key,{}))
        shards[int(key)%len(shards)][key]=entry
        counts[{0:"unverified",1:"clientBase",2:"hotfixSnapshot"}[entry[0]]]+=1
        if entry[0] and entry[8] is not None: counts["statRowsChanged"]+=1
        if entry[0] and entry[9] is not None: counts["weaponRowsChanged"]+=1
    for i,items in enumerate(shards):
        doc={"version":1,"build":CLIENT_BUILD,"items":items}
        if i==0:
            doc["sources"]=SOURCES
            doc["clientGeneratedUTC"]=CLIENT_GENERATED
            doc["counts"]=dict(counts,items=len(catalog))
            doc["inputDigests"]={n:hashlib.sha256((d/n).read_bytes()).hexdigest()
                for n in ("sims.json","kib-items.json")}
        (args.out/f"gear-forever-{i}.json").write_text(
            json.dumps(doc,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print(json.dumps(dict(counts,items=len(catalog)),sort_keys=True))

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--dir",type=Path,default=Path("."))
    p.add_argument("--out",type=Path,default=Path("."))
    build(p.parse_args())
