"""Rebuild Gear Planner from reviewed Forever client and WoWSims snapshots.

Use local downloads of gblaku's meta/items/quests/item_sources JSON and the
pinned WoWSims Forever db.json. Unknown stats remain unscored. The existing
boss allowlist, level/class restrictions and live auction depth still apply.
"""
import argparse, collections, hashlib, importlib.util, json
from pathlib import Path

spec=importlib.util.spec_from_file_location("audit",Path(__file__).with_name("build-gear-forever-audit.py"))
audit=importlib.util.module_from_spec(spec); spec.loader.exec_module(audit)
CLIENT_BUILD="1.60.1.71619"
SIM_REV="a59f84187ff2fa2ce390c1d2c8fde059cc67f6ed"
SIM_URL=f"https://github.com/wowsims/forever/blob/{SIM_REV}/assets/database/db.json"
CLIENT_URL="https://gblaku.github.io/wow-forever-kb/api/"
ARMOR={"Cloth":1,"Leather":2,"Mail":3,"Plate":4}
CLASS={"Warrior":1,"Paladin":2,"Hunter":3,"Rogue":4,"Priest":5,"Shaman":7,"Mage":8,"Warlock":9,"Druid":11}
FACTION={"Both":0,"Alliance":1,"Horde":2}
BIND={1:"Binds when picked up",2:"Binds when equipped",3:"Binds when used",4:"Quest Item"}
def read(p):return json.loads(p.read_bytes())
def write(p,x):p.write_text(json.dumps(x,separators=(",",":"),ensure_ascii=False)+"\n",encoding="utf-8")
def mask(s,r):
    allow=s.get("classAllowlist",[])
    a=sum(1<<(c-1) for c in set(allow)) if allow else -1
    b=r.get("class_mask",-1)
    if not isinstance(b,int) or not b:b=-1
    return (a&b) if a!=-1 and b!=-1 else a if a!=-1 else b
def gear_type(r):
    if r.get("item_class") not in ("Armor","Weapon"):return None
    if r.get("subclass")=="Cosmetic":return None
    return audit.INVENTORY.get(r.get("inventory_type"))
def direct(r):return r.get("hidden")==0 and r.get("estimated")==0 and gear_type(r)
def sources(s):return s.get("sources",[])
def main(root,src):
    names=("meta","items","item_sources","quests")
    rawbytes={n:(src/f"kib-{n}.json").read_bytes() for n in names}
    meta,raw,links,quests=(json.loads(rawbytes[n]) for n in names)
    if meta["client_build"]!=CLIENT_BUILD:raise ValueError("Review new client build before regenerating")
    simbytes=(src/"sims.json").read_bytes()
    if hashlib.sha256(simbytes).hexdigest()!="c673ef5e15e6358376ccf53abb68349a75835981a85e25c1a4313c18e8d0b292":raise ValueError("Unexpected WoWSims snapshot")
    simdata=json.loads(simbytes)
    sim={x["id"]:x for x in simdata["items"] if 1<=x.get("type",0)<=14 and x.get("scalingOptions",{}).get("0")}
    client={x["id"]:x for x in raw if gear_type(x)}
    old={}
    for i in range(4):old.update({int(k):v for k,v in read(root/f"gear-items-{i}.json")["items"].items()})
    old.update({int(k):v for k,v in read(root/"gear-dungeons.json")["catalog"].items()})
    old.update({int(k):v for k,v in read(root/"gear-weapons.json")["catalog"].items()})
    # Keep old identities only when the current sources cannot verify them.
    for i in range(4):
        for k,v in read(root/f"gear-equipped-{i}.json")["items"].items():
            item=int(k)
            old.setdefault(item,[v[0],v[1],v[2],v[3],-1,False,0,False,"",{},False,None])
    zone={x["id"]:x["name"] for x in simdata["zones"]}
    npc={x["id"]:x["name"] for x in simdata["npcs"]}
    regular=read(root/"gear-dungeon-bosses.json")["regular"]
    rows=[{} for _ in range(4)]; overlay=[{} for _ in range(8)]
    catalog={}; verified={}; drops={}; counts=collections.Counter()
    for id in sorted(set(old)|set(sim)|set(client)):
        s=sim.get(id,{}); r=client.get(id,{}); prev=old.get(id,[])
        base=s.get("scalingOptions",{}).get("0")
        # Current client rows and current WoWSims rows may differ because the
        # client extract omits base spell bonuses on many changed weapons.
        # Prefer the latest Forever-specific sim snapshot for its complete stats.
        # Never use estimated Classic rows as current stats.
        t=s.get("type") if base is not None else gear_type(r) if direct(r) else None
        if t and direct(r) and gear_type(r)!=t:t=None
        if not t:
            if not prev:
                if not r.get("name") or not gear_type(r) or r.get("hidden"):continue
                prev=[r["name"],gear_type(r),ARMOR.get(r.get("subclass"),0),0,-1,False,0,False,"",{},False,None]
            row=list(prev[:11]); row[7]=False; row[9]={}; row[10]=False;row[11:]=[None]
            p=[0]
        else:
            real=bool(direct(r)); name=s.get("name") or r["name"]
            armor=s.get("armorType",0) if base is not None else ARMOR.get(r.get("subclass"),0)
            req=max(s.get("reqLvl",0),r.get("required_level",0) if real else 0) if base is not None else r.get("required_level",0)
            stats=base.get("stats",{}) if base is not None else audit.client_stats(r)
            stats={str(k):v for k,v in stats.items() if v}
            if any(not 0<=int(k)<=39 or not isinstance(v,(int,float)) for k,v in stats.items()):raise ValueError((id,stats))
            quality=s["quality"] if base is not None else r["quality"]
            lv=base.get("ilvl",0) if base is not None else r["item_level"]
            mn=base.get("weaponDamageMin",0) if base is not None else r.get("min_damage",0)
            mx=base.get("weaponDamageMax",0) if base is not None else r.get("max_damage",0)
            weapon=None
            if t>12:
                if base is not None:
                    weapon=[s.get("weaponType",0),s.get("handType",0),s.get("rangedWeaponType",0),round(base.get("unroundedDps",0),4),s.get("weaponSpeed",0)]
                    if not any(weapon[:3]):weapon=None
                if weapon is None and real:weapon=audit.client_weapon(r,t)
                if mn>mx or mn<0:raise ValueError((id,mn,mx))
            bind=r.get("bonding","") if real else BIND.get(s.get("bindType"),"")
            # If a current source says BoP, never promote to auction/craft.
            if s.get("bindType") in (1,4):bind=BIND[s["bindType"]]
            if real and r.get("bonding") in ("Binds when picked up","Quest Item"):bind=r["bonding"]
            sell=r.get("sell_price_copper",0) if real else 0
            effect=bool(s.get("itemEffects")) or (real and bool(audit.re.search(r"Use:|Chance on hit:",r.get("effects",""),audit.re.I)))
            setid=s.get("setId",0) or (1 if real and r.get("item_set") else 0)
            unique=bool(s.get("unique") or s.get("limitCategory") or (real and r.get("is_unique")))
            limited=bool(s.get("factionRestriction") or s.get("requiredProfession") or s.get("randomSuffixOptions") or s.get("phase",1)!=1 or
              (real and (r.get("required_reputation") or r.get("rep_rank"))) or req<0 or req>60 or (t>12 and not weapon) or mask(s,r)==0 or bind.lower()=="quest item")
            # Existing exclusions remain conservative when new sources don't document acquisition.
            trade=not limited and (bind=="Binds when equipped" or (real and not bind and bool(prev and prev[7]))) and quality>0
            if prev and prev[7] and not limited and not bind and base is not None:trade=True
            flags=int(effect)|int(bool(setid))*2|int(unique)*4|int(limited)*8
            row=[name,t,armor,req,mask(s,r),unique,setid,trade,s.get("icon","") or (prev[8] if prev else ""),stats,effect,weapon]
            p=[2 if base is not None else 1,quality,lv,mn,mx,bind,sell,None,None,None,flags]
            verified[id]=p
            # A dungeon recommendation requires a verified named regular boss.
            if not limited:
                sites=set()
                for source in sources(s):
                    d=source.get("drop",{})
                    z=zone.get(d.get("zoneId")); n=npc.get(d.get("npcId"),d.get("otherName","")).strip()
                    if d.get("difficulty")==1 and n and n in regular.get(z,[]):sites.add((z,n))
                if sites:drops[id]=sorted(sites)
        catalog[id]=row
        rows[id%4][id]=row
        overlay[id%8][id]=p
        counts[{0:"unverified",1:"clientBase",2:"hotfixSnapshot"}[p[0]]]+=1
    for i,x in enumerate(rows):write(root/f"gear-items-{i}.json",{"source":SIM_REV,"items":x})
    for i,x in enumerate(overlay):
        doc={"version":1,"build":CLIENT_BUILD,"items":x}
        if i==0:doc.update(sources={"client":CLIENT_URL+"items.json","clientMeta":CLIENT_URL+"meta.json","hotfix":SIM_URL},clientGeneratedUTC=meta["generated_utc"],counts=dict(counts,items=len(catalog)),inputDigests={"sims.json":hashlib.sha256(simbytes).hexdigest(),"kib-items.json":hashlib.sha256(rawbytes["items"]).hexdigest()})
        write(root/f"gear-forever-{i}.json",doc)
    # All current verified items are in the main catalog rather than an
    # equipped-only atlas. Missing/old records still use live equipped checks.
    for i in range(4):write(root/f"gear-equipped-{i}.json",{"version":1,"build":CLIENT_BUILD,"count":0,"items":{}})
    write(root/"gear-dungeons.json",{"source":SIM_URL,"items":{i:x for i,x in drops.items() if catalog[i][1]<=12},"catalog":{}})
    write(root/"gear-weapons.json",{"source":SIM_URL,"catalog":{},"drops":{i:x for i,x in drops.items() if catalog[i][1]>12}})
    quest_by_id={q["id"]:q for q in quests}
    reward_ids=collections.defaultdict(set)
    for a in links:
        if a.get("kind")=="quest":reward_ids[a["item_id"]].add(a["source_id"])
    # Current WoWSims records can fill missing reward links, but a quest still
    # needs independent minimum-level, faction and class metadata.
    for id,s in sim.items():
        for a in sources(s):
            if a.get("quest",{}).get("id"):reward_ids[id].add(a["quest"]["id"])
    qrecords={}; rewards={}
    for id,qids in sorted(reward_ids.items()):
        if id not in verified or verified[id][10]&8:continue
        for qid in sorted(qids):
            q=quest_by_id.get(qid)
            if not q or q.get("faction") not in FACTION or not isinstance(q.get("required_level"),int) or not 0<=q["required_level"]<=60:continue
            classes={x.strip() for x in q.get("classes","").split(",") if x.strip()}
            if not classes<=CLASS.keys():continue
            qrecords[qid]=[q["name"],max(1,q["required_level"]),FACTION[q["faction"]],sum(1<<(CLASS[x]-1) for x in classes),q.get("zone","")]
            rewards.setdefault(id,[catalog[id][4],[]])[1].append(qid)
    write(root/"gear-quests.json",{"version":1,"source":CLIENT_URL,"questProvenance":"WoW Forever Armory / QuestieDB (GPL-3.0) and WoWSims reward links (MIT)","build":CLIENT_BUILD,"generatedUtc":meta["generated_utc"],"inputDigests":{n:hashlib.sha256(b).hexdigest() for n,b in rawbytes.items()},"scannedQuests":len(quests),"gearRewardItems":sum(i in catalog for i in reward_ids),"quests":qrecords,"items":rewards})
    print(dict(counts,items=len(catalog),boss_drops=len(drops),quest_rewards=len(rewards),tradeable=sum(r[7] for r in catalog.values())))
if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("source",type=Path);a.add_argument("--root",type=Path,default=Path("."));args=a.parse_args();main(args.root,args.source)
