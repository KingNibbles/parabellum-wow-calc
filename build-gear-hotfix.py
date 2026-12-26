"""Recover previously unresolved equipment from a specific Forever hotfix snapshot.

Download the listed public DB2 tables from Wago using the exact build AND
useHotfixes=1. A named, matching equipment row is required; no Classic values
are used. Known WoWSims stats keep precedence. Bonus-tree items are base-only
unless equipped Armory evidence identifies the actual variant.
"""
import argparse
import collections
import csv
import hashlib
import json
import math
from pathlib import Path

BUILD = "1.60.1.71619"
URL = "https://wago.tools/db2/{table}/csv?build=" + BUILD + "&useHotfixes=1"
TABLES = ("ItemSparse", "Item", "RandPropPoints", "ItemArmorTotal", "ItemArmorQuality", "ArmorLocation",
          "ItemArmorShield", "ItemDamageOneHand", "ItemDamageOneHandCaster", "ItemDamageTwoHand",
          "ItemDamageTwoHandCaster", "ItemDamageThrown", "ItemDamageRanged", "ItemDamageWand",
          "ItemEffect", "ItemXItemEffect", "ItemXBonusTree", "ItemSet")
SLOTS = {1:1,2:2,3:3,5:5,6:8,7:9,8:10,9:6,10:7,11:11,12:12,13:13,14:13,
         15:14,16:4,17:13,20:5,21:13,22:13,23:13,25:14,26:14,28:14}
COLUMNS = {i:col for col, group in enumerate(((1,5,7,17,20),(3,6,8,10,12),
              (2,9,11,14,16,23),(13,21,22),(15,25,26,28))) for i in group}
STATS = {0:30,1:29,3:1,4:0,5:3,6:13,7:2,12:22,13:25,14:26,15:23,31:17,32:18,
         36:19,37:21,38:14,39:15,40:16,41:4,42:5,43:31,44:20,46:39,47:12,48:24,
         50:28,51:33,52:34,54:36,55:35,56:32,83:37,84:9,85:7,86:10,87:8,88:11,89:6}
WEAPONS = {0:1,1:1,4:4,5:4,6:6,7:9,8:9,10:8,13:3,15:2}
RANGED = {2:1,3:3,16:4,18:2,19:5}
BINDS = {0:"",1:"Binds when picked up",2:"Binds when equipped",3:"Binds when used",4:"Quest Item"}


def integer(row, key):
    return int(row.get(key) or 0)


def rounded(x):
    return math.floor(x+0.5)


def run(root, inputs, quest_source=None):
    tables = {}
    digests = {}
    for name in TABLES:
        file = inputs / (name + ".csv")
        digests[name] = hashlib.sha256(file.read_bytes()).hexdigest()
        with file.open(newline="",encoding="utf-8") as f:
            tables[name] = list(csv.DictReader(f))
    by = lambda table, key="ID": {integer(r,key):r for r in tables[table]}
    sparse, items, budget = by("ItemSparse"), by("Item"), by("RandPropPoints")
    armor, quality, location, shield = by("ItemArmorTotal","ItemLevel"), by("ItemArmorQuality"), by("ArmorLocation"), by("ItemArmorShield","ItemLevel")
    damage_tables = {name:by("ItemDamage"+name,"ItemLevel") for name in
                     ("OneHand","OneHandCaster","TwoHand","TwoHandCaster","Thrown","Ranged","Wand")}
    effect_ids = {integer(r,"ID") for r in tables["ItemEffect"]}
    affected = {integer(r,"ItemID") for r in tables["ItemXItemEffect"] if integer(r,"ItemEffectID") in effect_ids}
    bonus = {integer(r,"ItemID") for r in tables["ItemXBonusTree"]}
    set_items = {integer(r,f"ItemID_{i}") for r in tables["ItemSet"] for i in range(17)}
    read = lambda file: json.loads((root/file).read_text())
    catalog, audit = {}, {}
    for i in range(4):catalog.update({int(k):v for k,v in read(f"gear-items-{i}.json")["items"].items()})
    for i in range(8):
        shard=read(f"gear-forever-{i}.json")
        if shard["build"]!=BUILD:raise ValueError("Use the exact matching client build")
        audit.update({int(k):v for k,v in shard["items"].items()})
    records={}
    for id, old in catalog.items():
        if audit[id][0]:
            continue
        s,t=sparse.get(id),items.get(id)
        if not s or not t or s["Display_lang"].casefold()!=old[0].casefold():continue
        cls, sub, inv=map(lambda k:integer(t,k),("ClassID","SubclassID","InventoryType"))
        slot=SLOTS.get(inv)
        if cls not in (2,4) or slot!=old[1] or (cls==4 and sub==5):continue
        q,level,req=map(lambda k:integer(s,k),("OverallQualityID","ItemLevel","RequiredLevel"))
        if not 0<=q<=6 or not 0<level or not 0<=req<=60:continue
        if integer(s,"InventoryType")!=inv:continue
        mask=integer(s,"AllowableClass")
        rawbind=integer(s,"Bonding")
        if rawbind not in BINDS:continue
        flags=0
        if id in affected:flags|=1|8 # effect may include an unmodeled static stat
        setid=integer(s,"ItemSet")
        if setid or id in set_items: flags|=2
        unique=integer(s,"MaxCount")==1 or integer(s,"LimitCategory")!=0
        if unique:flags|=4
        if id in bonus:flags|=8|16 # bonus-tree/variant, not a fixed candidate
        if any(integer(s,k)>0 for k in ("MinFactionID","MinReputation","RequiredAbility","RequiredSkill",
               "RequiredSkillRank","RequiredPVPRank","RequiredPVPMedal","RequiredHoliday","RequiredTransmogHoliday","ZoneBound_0","ZoneBound_1")):flags|=8
        if any(integer(s,k) not in (-1,0) for k in ("AllowableRace_0","AllowableRace_1")):flags|=8
        if rawbind==4:flags|=8
        stats=collections.defaultdict(int)
        col=COLUMNS.get(inv)
        allocs=[(integer(s,f"StatModifier_bonusStat_{i}"),integer(s,f"StatPercentEditor_{i}")) for i in range(10)]
        if any(n for _,n in allocs) and (q<2 or col is None or level not in budget):continue
        if q>=2 and col is not None and level in budget:
            p=int(float(budget[level][f"{'Good' if q==2 else 'Superior' if q==3 else 'Epic'}_{col}"]))
            for key,n in allocs:
                if not n:continue
                val=rounded(n*p/10000)
                if key==45:
                    stats[4]+=val;stats[5]+=val
                elif key==124:
                    for i in range(32,37):stats[i]+=val
                elif key in STATS:stats[STATS[key]]+=val
                else:flags|=8 # unsupported stat may have a tooltip effect
        weapon=None
        mn=mx=0
        armor_type=sub if cls==4 and 1<=sub<=4 else 0
        if cls==4:
            if sub==6 and inv==14:
                if level not in shield:continue
                stats[27]+=int(float(shield[level][f"Quality_{q}"]))
                weapon=[7,3,0,0,0]
            elif inv==23:weapon=[5,3,0,0,0]
            elif inv==28:
                # Class-specific relic types are represented by complete
                # WoWSims books; don't invent a mapping for a missing relic.
                continue
            elif armor_type and inv not in (2,11,12):
                if level not in armor or level not in quality or inv not in location:continue
                material=("Cloth","Leather","Mail","Plate")[armor_type-1]
                location_key=("Clothmodifier","Leathermodifier","Chainmodifier","Platemodifier")[armor_type-1]
                stats[27]+=rounded(float(armor[level][material])*float(location[inv][location_key])*float(quality[level][f"Qualitymod_{q}"]))
        elif cls==2:
            speed=integer(s,"ItemDelay")/1000
            hand={13:2,17:4,21:1,22:3}.get(inv)
            ranged=RANGED.get(sub,0) if slot==14 else 0
            typ=WEAPONS.get(sub,0) if slot==13 else 0
            if not speed or not (typ and hand or ranged):continue
            caster=bool(integer(s,"Flags_1")&0x200)
            table=("Wand" if sub==19 else "Thrown" if sub==16 else "Ranged" if ranged else
                   ("TwoHand" if hand==4 else "OneHand")+("Caster" if caster else ""))
            if level not in damage_tables[table] or float(s["QualityModifier"] or 0)!=0:continue
            average=float(damage_tables[table][level][f"Quality_{q}"])*speed
            variance=float(s["DmgVariance"] or 0)
            mn=math.floor(average*(1-variance/2));mx=rounded(average*(1+variance/2))
            weapon=[typ,hand or 0,ranged,round((mn+mx)/(2*speed),4),speed]
            if caster and not (stats.get(4) or stats.get(5)):flags|=8|1
        if slot>12 and weapon is None:continue
        # Preserve the direct base facts but no unsupported/variable gear enters
        # recommendations. AH buys still require actual positive depth.
        trade=rawbind==2 and not flags&8 and q>0
        stats={str(k):v for k,v in stats.items() if v}
        if not stats and weapon is None and not flags&1:continue
        row=[old[0],slot,armor_type,req,mask,unique,setid,trade,old[8],stats,bool(flags&1),weapon,
             [5,q,level,mn,mx,BINDS[rawbind],integer(s,"SellPrice"),flags,BUILD]]
        records[str(id)]=row
    variants=sorted(i for i in bonus if i in catalog and (audit[i][0] or str(i) in records))
    # This data patch does not replace previously verified base stats.
    doc=dict(version=1,build=BUILD,source=URL,inputDigests=digests,items=records,variants=variants)
    if quest_source:
        meta=json.loads((quest_source/"meta.json").read_text())
        if meta["client_build"]!=BUILD:raise ValueError("Mismatched quest source build")
        links=(quest_source/"item_sources.json").read_bytes()
        quests=(quest_source/"quests.json").read_bytes()
        qby={q["id"]:q for q in json.loads(quests)}
        factions={"Both":0,"Alliance":1,"Horde":2}
        classes={"Warrior":1,"Paladin":2,"Hunter":3,"Rogue":4,"Priest":5,"Shaman":7,"Mage":8,"Warlock":9,"Druid":11}
        qrows={}; qitems={}
        for link in json.loads(links):
            id=str(link["item_id"]); r=records.get(id)
            if link["kind"]!="quest" or not r or r[12][7]&8:continue
            q=qby.get(link["source_id"])
            if not q or q.get("faction") not in factions or not isinstance(q.get("required_level"),int) or not 0<=q["required_level"]<=60:continue
            allowed={x.strip() for x in q.get("classes","").split(",") if x.strip()}
            if not allowed<=classes.keys():continue
            qid=q["id"];qrows[str(qid)]=[q["name"],max(1,q["required_level"]),factions[q["faction"]],sum(1<<(classes[x]-1) for x in allowed),q.get("zone","")]
            if id not in qitems:qitems[id]=[r[4],[]]
            if qid not in qitems[id][1]:qitems[id][1].append(qid)
        doc["questAdditions"]={"quests":qrows,"items":qitems}
        doc["questInputDigests"]={"item_sources.json":hashlib.sha256(links).hexdigest(),"quests.json":hashlib.sha256(quests).hexdigest()}
        print("Recovered quest rewards",len(qitems))
    (root/"gear-hotfix.json").write_text(json.dumps(doc,separators=(",",":"))+"\n")
    print("Recovered",len(records),"trade eligible",sum(r[7] for r in records.values()),"bonus-tree",len(variants))


if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("tables",type=Path);p.add_argument("--root",type=Path,default=Path("."))
    p.add_argument("--quest-source",type=Path);a=p.parse_args();run(a.root,a.tables,a.quest_source)
