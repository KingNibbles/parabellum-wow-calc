(function (root) {
  "use strict";
  const order = ["head","neck","shoulder","back","chest","wrist","hands","waist","legs","feet","finger1","finger2","trinket1","trinket2","main_hand","off_hand","ranged"];
  const types = [1,2,3,4,5,6,7,8,9,10,11,11,12,12,13,13,14];
  const classes = {warrior:1,paladin:2,hunter:3,rogue:4,priest:5,shaman:7,mage:8,warlock:9,druid:11};
  const armor = {1:4,2:4,3:3,4:2,5:1,7:3,8:1,9:1,11:2};
  const weights = {
    "Spell damage":{3:.3,5:1,17:1.2,18:.7,19:.7},
    "Healing":{3:.5,4:1,13:.35,31:2},
    "Agility damage":{1:1,14:.45,15:.45,17:1.15,18:1,19:.8},
    "Strength damage":{0:1,14:.45,17:1.15,18:1,19:.8,21:.9},
    "Survivability":{2:1,22:1.2,24:.45,25:1,26:1,27:.05,28:.05}
  };
  const specs={
    1:{Arms:"Strength damage",Fury:"Strength damage",Protection:"Survivability"},
    2:{Holy:"Healing",Protection:"Survivability",Retribution:"Strength damage"},
    3:{"Beast Mastery":"Ranged damage",Marksmanship:"Ranged damage",Survival:"Ranged damage"},
    4:{Assassination:"Agility damage",Combat:"Agility damage",Subtlety:"Agility damage"},
    5:{Discipline:"Healing",Holy:"Healing",Shadow:"Spell damage"},
    7:{Elemental:"Spell damage",Enhancement:"Agility damage",Restoration:"Healing"},
    8:{Arcane:"Spell damage",Fire:"Spell damage",Frost:"Spell damage"},
    9:{Affliction:"Spell damage",Demonology:"Spell damage",Destruction:"Spell damage"},
    11:{Balance:"Spell damage","Feral (Cat)":"Agility damage","Feral (Bear)":"Survivability",Restoration:"Healing"}
  };
  weights["Ranged damage"]={1:1,14:.45,15:.65,17:1.15,18:1,19:.8};
  const labels = {0:"Strength",1:"Agility",2:"Stamina",3:"Intellect",4:"Healing power",5:"Spell power",13:"Spirit",14:"Attack power",15:"Ranged attack power",17:"Hit rating",18:"Crit rating",19:"Haste rating",20:"Armor penetration",21:"Expertise",22:"Defense",24:"Block value",25:"Dodge",26:"Parry",27:"Armor",28:"Bonus armor",31:"Mana per 5 sec"};
  Object.assign(labels,{4:"Spell Healing",5:"Spell Damage",6:"Arcane Damage",7:"Fire Damage",8:"Frost Damage",9:"Holy Damage",10:"Nature Damage",11:"Shadow Damage",12:"Spell Piercing",16:"Feral Attack Power",23:"Block Rating",29:"Health",30:"Mana",32:"Arcane Resistance",33:"Fire Resistance",34:"Frost Resistance",35:"Nature Resistance",36:"Shadow Resistance",37:"Physical Damage",38:"Flat Armor",39:"Health per 5 sec"});
  const focusNames={0:"Strength",1:"Agility",2:"Stamina",3:"Intellect",4:"Spell Healing",5:"Spell Damage",6:"Arcane Damage",7:"Fire Damage",8:"Frost Damage",9:"Holy Damage",10:"Nature Damage",11:"Shadow Damage",13:"Spirit",14:"Attack Power",15:"Ranged Attack Power",16:"Feral Attack Power",17:"Hit Rating",18:"Critical Strike Rating",19:"Haste Rating",22:"Defense Rating",27:"Armor",31:"Mana per 5 sec"};
  const casterFocus={2:[4,5,9,3,13,31],5:[4,5,9,11,3,13,31],7:[4,5,7,8,10,3,13,31],8:[5,6,7,8,3,13,31],9:[5,7,11,3,13,31],11:[4,5,6,10,3,13,31]};
  const physicalFocus={1:[0,1,14,22,27],2:[0,14,22,27],3:[1,15,14,3],4:[1,14,0],7:[0,1,14],11:[1,16,14,0,27]};
  const schoolBySpec={Arcane:6,Fire:7,Frost:8,Shadow:11,Elemental:10,Balance:6};
  const statPreference={Healing:[4,31,3,13],"Spell damage":[5,18,17],"Ranged damage":[15,1,14],"Agility damage":[1,14],"Strength damage":[0,14],Survivability:[27,2,22]};
  function focusOptions(classId,spec){
    const goal=specs[classId]?.[spec];
    if(!goal)return [];
    const allowed=new Set([...(casterFocus[classId]||[]),...(physicalFocus[classId]||[]),18,17,19,2]);
    const preferred=[...(statPreference[goal]||[])];
    if(schoolBySpec[spec]!==undefined)preferred.splice(1,0,schoolBySpec[spec]);
    if(classId===11&&spec==="Feral (Cat)")preferred.unshift(16);
    return [...new Set([...preferred,...allowed])].filter(k=>allowed.has(k)).map(k=>[String(k),focusNames[k]]);
  }
  function classFocusOptions(classId){
    const classSpecs=Object.keys(specs[classId]||{});
    return [...new Map(classSpecs.flatMap(spec=>focusOptions(classId,spec)))];
  }
  const hasFocus=value=>value!==null&&value!==undefined&&value!=="";
  function scoring(goal,statFocus,classId){
    if(!hasFocus(statFocus))return weights[goal];
    const key=String(statFocus);
    if(!classFocusOptions(classId).some(([id])=>id===key)){
      throw new Error("Choose a stat that fits your character’s class.");
    }
    // A school focus includes generic Spell Damage, which also applies to that school.
    const n=Number(key);
    return n>=6&&n<=11?{5:1,[key]:1}:{[key]:1};
  }
  function parseSimc(text) {
    if (typeof text !== "string" || text.length>80000) throw new Error("Paste a single /simc export, under 80,000 characters.");
    const part = text.split(/^\s*###.*(?:bag|bank)/im)[0];
    const cl = part.match(/^\s*(warrior|paladin|hunter|rogue|priest|shaman|mage|warlock|druid)\s*=\s*"?([^\r\n"]*)/im);
    const level = Number(part.match(/^\s*level\s*=\s*(\d+)\s*$/im)?.[1]);
    const equips = {};
    let modified=0;
    for (const line of part.split(/\r?\n/)) {
      const m=line.match(/^\s*([\w]+)\s*=\s*([^\r\n]+)$/);
      if (!m || !order.includes(m[1])) continue;
      const id=Number(m[2].match(/(?:^|,)\s*id=(\d+)(?:,|$)/)?.[1]);
      if(id>0) equips[m[1]]=id;
      if (/(?:^|,)\s*(?:suffix_id|bonus_id|enchant_id|gem_id)=/.test(m[2])) modified++;
    }
    if (!cl || !Number.isInteger(level) || level<1 || level>60 || !Object.keys(equips).length) {
      throw new Error("Couldn’t read a WoW Forever character, level, and equipped items from that /simc export.");
    }
    return {name:cl[2].trim(),classId:classes[cl[1].toLowerCase()],level,equips,modified};
  }
  function unit(depth, vendors, id, n, allowVendor) {
    if(!n) return 0;
    const vendor=allowVendor ? Number(vendors[id])||0 : 0;
    let cost=0;
    for(const [p,q] of depth[id]||[]) {
      if (!n || (vendor && p>=vendor)) break;
      if (!(p>0&&q>0)) continue;
      const take=Math.min(n,q);cost+=take*p;n-=take;
    }
    return !n ? cost : vendor ? cost+n*vendor : null;
  }
  function eligible(r, character, requirePurchasable=true, allowAtlas=false) {
    const armorCap = (character.level<40&&[1,2,3,7].includes(character.classId))
      ? armor[character.classId]-1 : armor[character.classId];
    return r && !unverified(r) && (allowAtlas||!r[12]?.[9]) && !(r[12]?.[7]&8) && (!requirePurchasable||r[7]) && r[3]<=character.level && (r[4]===-1||r[4]===0||Boolean(r[4]&(1<<(character.classId-1)))) && (!r[2]||r[2]<=armorCap);
  }
  function score(r,w) {
    return Object.entries(r?.[9]||{}).reduce((n,[k,v])=>n+(w[k]||0)*v,0);
  }
  // Class capabilities derived from pinned WoWSims Forever capabilities_auto_gen.ts.
  const mainTypes={1:[1,2,3,4,6,8,9],2:[1,4,6,9],3:[1,2,3,6,8,9],4:[1,2,3,4,9],5:[2,4,8],7:[1,2,3,4,8],8:[2,8,9],9:[2,8,9],11:[2,3,4,6,8]};
  const twoTypes={1:[1,4,6,8,9],2:[1,4,6,9],3:[1,6,8,9],4:[],5:[8],7:[1,4,8],8:[8],9:[8],11:[4,6,8]};
  const hasShield=[1,2,7],hasHeld=[1,2,4,5,7,8,9,11],canDual=[1,3,4];
  const rangedTypes={1:[1,2,3,4],2:[7],3:[1,2,3],4:[1,2,3,4],5:[5],7:[8],8:[5],9:[5],11:[6]};
  const weaponLabels={1:"Axe",2:"Dagger",3:"Fist Weapon",4:"Mace",5:"Held in Off Hand",6:"Polearm",7:"Shield",8:"Staff",9:"Sword"};
  const rangedLabels={1:"Bow",2:"Crossbow",3:"Gun",4:"Thrown",5:"Wand",6:"Idol",7:"Libram",8:"Totem"};
  const twoHanded=r=>r?.[1]===13&&r[11]?.[1]===4;
  function weaponSlotAllowed(r,char,slot){
    const [type,hand,ranged]=r?.[11]||[],cl=char.classId;
    if(slot==="ranged")return r?.[1]===14&&Boolean(rangedTypes[cl]?.includes(ranged));
    if(r?.[1]!==13)return false;
    if(slot==="main_hand")return (hand===1||hand===2||hand===4)&&Boolean((hand===4?twoTypes:mainTypes)[cl]?.includes(type));
    if(slot!=="off_hand")return false;
    if(type===5)return hand===3&&hasHeld.includes(cl);
    if(type===7)return hand===3&&hasShield.includes(cl);
    return (hand===2||hand===3)&&char.level>=20&&canDual.includes(cl)&&Boolean(mainTypes[cl]?.includes(type));
  }
  function slotEligible(r,char,slot,purchasable=true,allowAtlas=false){
    return eligible(r,char,purchasable,allowAtlas)&&(r[1]<=12||weaponSlotAllowed(r,char,slot));
  }
  function itemScore(r,weights,goal,char,slot,statFocus=null){
    if(unverified(r))return 0;
    const raw=score(r,weights), dps=r?.[11]?.[3]||0;
    if(!dps||hasFocus(statFocus))return raw;
    if(slot==="ranged")return raw+dps*(char.classId===3?2:r[11][2]===5?.20:0);
    if(char.classId===11||char.classId===3)return raw;
    if(["Agility damage","Strength damage","Survivability"].includes(goal))return raw+dps*(slot==="off_hand"?.60:1.50);
    return raw;
  }
  function relativeGain(before,after){
    const delta=after-before;
    return {delta,percent:before>0?delta/before*100:null};
  }
  function focusGain(catalog,character,statFocus,part,removed=[]){
    if(!part?.id||!catalog[part.id]?.[12]?.[0])return null;
    const previous=[{id:part.old,slot:part.slot},...removed];
    const previousRow=({id,slot})=>id?(character.equips?.[slot]===id?equippedRow(catalog,character,slot):catalog[id]):null;
    if(previous.some(row=>row.id&&(!previousRow(row)?.[12]?.[0]||hasVariant(previousRow(row)))))return null;
    const w=scoring(null,statFocus,character.classId);
    const scoreFor=(id,slot)=>itemScore(catalog[id],w,null,character,slot,statFocus);
    return relativeGain(previous.reduce((sum,row)=>sum+itemScore(previousRow(row),w,null,character,row.slot,statFocus),0),scoreFor(part.id,part.slot));
  }
  function validateQuests(data){
    if(data?.version!==1||!data.quests||!data.items||
       !Object.keys(data.items).length||Object.keys(data.items).length>5000)throw Error("Invalid quest reward index.");
    const idOk=s=>/^[1-9][0-9]{0,8}$/.test(s);
    const qOk=([id,q])=>idOk(id)&&Array.isArray(q)&&q.length===5&&
      typeof q[0]==="string"&&q[0].length>0&&q[0].length<=160&&Number.isInteger(q[1])&&q[1]>=1&&q[1]<=60&&
      [0,1,2].includes(q[2])&&Number.isInteger(q[3])&&q[3]>=0&&typeof q[4]==="string"&&q[4].length<=160;
    if(!Object.entries(data.quests).every(qOk)||!Object.entries(data.items).every(([id,r])=>
      idOk(id)&&Array.isArray(r)&&r.length===2&&Number.isInteger(r[0])&&Array.isArray(r[1])&&r[1].length>0&&
      r[1].every(qid=>Number.isInteger(qid)&&Object.hasOwn(data.quests,qid))))throw Error("Invalid quest reward rows.");
    return data;
  }
  const availabilityLabels={
    "listed-item":"Finished item observed on AH now",
    "recent-item":"Finished item observed in recent AH history",
    "observed-item":"Finished item observed in Forever AH history",
    "listed-pattern":"Teaching pattern observed on AH now",
    "observed-pattern":"Teaching pattern observed in Forever AH history",
    "trainer":"Documented trainer recipe",
    "documented-pattern":"Documented pattern vendor or quest"
  };
  function validateAvailability(data,build){
    if(data?.version!==1||data.build!==build||!data.items||Array.isArray(data.items)||
       !Object.entries(data.items).every(([id,row])=>/^[1-9][0-9]*$/.test(id)&&Array.isArray(row)&&
         row.length===3&&Number.isSafeInteger(row[0])&&row[0]>=0&&
         ["","observed-item","observed-pattern","trainer","documented-pattern"].includes(row[1])))
      throw Error("Invalid crafting availability index.");
    return data;
  }
  function craftEvidence(c,depth,availability){
    if(!c)return null;
    const listed=id=>(depth?.[id]||[]).some(([p,q])=>p>0&&q>0);
    const id=c.item_id, record=availability?.items?.[id], pattern=record?.[0];
    if(listed(id))return "listed-item";
    if(Number(c.avg_7d)>0)return "recent-item";
    if(record?.[1]&&Object.hasOwn(availabilityLabels,record[1]))return record[1];
    if(pattern&&listed(pattern))return "listed-pattern";
    return null;
  }
  function unconfirmedCrafts({catalog,character,targetLevel=character.level,goal,statFocus=null,depth,crafts=[],availability}){
    const target={...character,level:targetLevel},w=scoring(goal,statFocus,character.classId);
    const items=new Set();
    for(const c of crafts){
      const id=c.item_id,r=catalog[id];
      if(!r||!r[7]||!c.breakdown?.length||craftEvidence(c,depth,availability))continue;
      if(order.some((slot,i)=>types[i]===r[1]&&slotEligible(r,target,slot)&&
        itemScore(r,w,goal,target,slot,statFocus)>itemScore(equippedRow(catalog,character,slot),w,goal,character,slot,statFocus)))
        items.add(id);
    }
    return [...items].sort((a,b)=>catalog[a][0].localeCompare(catalog[b][0]));
  }
  function add(map,id,n){map[id]=(map[id]||0)+n}
  const isRepeat=(slot)=>/^(finger|trinket)/.test(slot);
  function optimize({catalog, character, goal, budget, targetLevel=character?.level, statFocus=null, depth={}, vendors={}, crafts=[], availability=null, useCraft=true, useAH=true, dungeonSources=null, questSources=null, faction=0, width=100}) {
    if (!Number.isSafeInteger(budget)||budget<0||(!hasFocus(statFocus)&&!Object.hasOwn(weights,goal))||!armor[character?.classId]) throw new Error("Choose a valid character, stat focus, and gold budget.");
    if (!Number.isInteger(character.level)||character.level<1||character.level>60) throw new Error("Choose a current level from 1 to 60.");
    if (!Number.isInteger(targetLevel)||targetLevel<character.level||targetLevel>60) throw new Error("Target level must be between your current level and 60.");
    const target={...character,level:targetLevel};
    const w=scoring(goal,statFocus,character.classId), withTypes=Object.create(null), equipped=character.equips||{};
    const needsByCraft = new Map();
    for(const c of crafts){
      if (!c?.breakdown?.length || c.breakdown.some(r=>!r.item_id||!r.qty)) continue;
      const evidence=craftEvidence(c,depth,availability);
      if(evidence&&!needsByCraft.has(c.item_id)) needsByCraft.set(c.item_id,{materials:c.breakdown.map(r=>[r.item_id,r.qty]),evidence});
    }
    for(const [raw,r] of Object.entries(catalog)) {
      const id=Number(raw), type=r[1];
      const dungeon=Array.isArray(dungeonSources?.[id]) && dungeonSources[id].length>0;
      const questItem=questSources?.items[id], classBit=1<<(character.classId-1);
      const quests=r[12]?.[0]&&questItem&&(questItem[0]===0||questItem[0]===-1||(questItem[0]&classBit))
        ?questItem[1].filter(qid=>{
          const q=questSources.quests[qid];
          return q[1]<=targetLevel&&(!q[2]||q[2]===faction)&&(!q[3]||(q[3]&classBit));
        }):[];
      if(!dungeon&&!quests.length&&(!r[7]||(!useAH&&!useCraft)))continue;
      const slots=order.filter((slot,i)=>types[i]===type&&slotEligible(r,target,slot,!dungeon&&!quests.length,quests.length>0));
      if(!slots.length)continue;
      const choices=[];
      if(dungeon&&!r[12]?.[9])choices.push({id,mode:"Dungeon drop",basket:[],rough:0,unique:r[5]});
      for(const qid of quests)choices.push({id,mode:"Quest reward",questId:qid,basket:[],rough:0,unique:r[5]});
      if(useAH&&r[7]&&!r[12]?.[9]) {
        const p=unit(depth,vendors,id,1,false);
        if(p!==null&&p<=budget)choices.push({id,mode:"Buy",basket:[[id,1,false]],rough:p,unique:r[5]});
      }
      if(useCraft && r[7] && !r[12]?.[9] && needsByCraft.has(id)){
        const {materials,evidence}=needsByCraft.get(id);
        const rows=materials.map(([m,q])=>[m,q,true]);
        const costs=rows.map(([m,q,v])=>unit(depth,vendors,m,q,v));
        if(costs.every(c=>c!==null)&&costs.reduce((a,b)=>a+b,0)<=budget)
          choices.push({id,mode:"Craft / commission",evidence,basket:rows,rough:costs.reduce((a,b)=>a+b,0),unique:r[5]});
      }
      if(choices.length)for(const slot of slots){
        const stat=itemScore(r,w,goal,target,slot,statFocus);
        if(stat>0)(withTypes[slot] ||= []).push(...choices.map(c=>({...c,score:stat})));
      }
    }
    const kept = order.map((slot,i) => {
      const id=Number(equipped[slot]||0),r=equippedRow(catalog,character,slot);
      return {slot,id,r,score:itemScore(r,w,goal,character,slot,statFocus),mode:"Keep",basket:[],rough:0,unique:r?.[5],locked:Boolean(id&&(!r||unverified(r)||hasVariant(r)||r[6]||r[10]||types[i]>12&&!r[11]))};
    });
    const mi=order.indexOf("main_hand"),oi=order.indexOf("off_hand");
    if(kept[mi].locked||kept[oi].locked)kept[mi].locked=kept[oi].locked=true;
    const baseline=kept.reduce((n,r)=>n+r.score,0);
    let beam=[{cost:0, score:0, parts:[], quantities:{}, seen:{}, questIds:{}}];
    const alreadyKept=new Set(kept.filter(k=>k.id).map(k=>k.id));
    for(let i=0;i<kept.length;i++){
      const orig=kept[i];
      let options=[orig];
      if(!orig.locked){
        const pool=(withTypes[orig.slot]||[]).filter(c=>(i===mi||i===oi||c.score>orig.score)&&c.id!==orig.id&&
          !(c.unique&&alreadyKept.has(c.id)));
        // Keep both low-price and high-impact choices. Some options share materials
        // so this remains a bounded search, not a claim of global optimality.
        pool.sort((a,b)=>a.rough-b.rough||b.score-a.score);
        const shortlist=new Set([...pool.slice(0,20), ...pool.slice().sort((a,b)=>b.score-a.score||a.rough-b.rough).slice(0,25)]);
        let topGain=-Infinity;
        for(const row of pool)if(row.score>topGain){shortlist.add(row);topGain=row.score;}
        if(i===mi){
          // Keep alternatives of both hand styles; a weaker one-hander may win with an off-hand.
          for(const hand of [false,true]){
            for(const row of pool.filter(c=>twoHanded(catalog[c.id])===hand).sort((a,b)=>b.score-a.score||a.rough-b.rough).slice(0,16))shortlist.add(row);
          }
        }
        options.push(...shortlist);
        if(i===oi&&orig.id)options.push({id:0,score:0,mode:"Unequip",basket:[],rough:0,unique:false});
      }
      const next=[];
      for(const state of beam) for(const option of options) {
        if(i===oi&&!orig.locked){
          const main=state.parts[mi],requiresEmpty=main.id&&twoHanded(catalog[main.id]);
          if(option.id&&((!main.id&&option.mode!=="Keep")||requiresEmpty))continue;
          if(option.mode==="Unequip"&&!requiresEmpty)continue;
        }
        // The index doesn't distinguish guaranteed rewards from pick-one choices.
        // Never spend the same quest twice in one set.
        if(option.questId&&state.questIds[option.questId])continue;
        if(option.id && (option.unique||isRepeat(orig.slot)) && state.seen[option.id] && option.mode!=="Keep")continue;
        if(option.id && option.mode==="Keep" && state.seen[option.id]==="new" && option.unique)continue;
        let cost=state.cost, quantities=state.quantities;
        if(option.basket.length){
          quantities={...quantities};
          let failed=false;
          const added={};
          for(const [id,n,v] of option.basket)add(added,`${id}:${Number(v)}`,n);
          const affected=new Set(Object.keys(added).map(key=>Number(key.split(":")[0])));
          for(const id of affected){
            // Explicit AH purchases use depth first. Reagents can use the vendor or remaining depth.
            const total=(obj)=>{
              const ah=obj[id+":0"]||0, mat=obj[id+":1"]||0;
              const committed=unit(depth,vendors,id,ah,false);if(committed===null)return null;
              let skip=ah;
              const remaining=(depth[id]||[]).flatMap(([p,q])=>{const used=Math.min(q,skip);skip-=used;return q>used?[[p,q-used]]:[];});
              const reagents=unit({[id]:remaining},vendors,id,mat,true);
              return reagents===null?null:committed+reagents;
            };
            add(quantities,id+":0",added[id+":0"]||0);add(quantities,id+":1",added[id+":1"]||0);
            const newCost=total(quantities);
            if(newCost===null){failed=true;break;}
            cost+=newCost-total(state.quantities);
          }
          if(failed||cost>budget)continue;
        }
        const seen=option.id ? {...state.seen,[option.id]:option.mode==="Keep"?"kept":"new"} : state.seen;
        next.push({cost,score:state.score+option.score,parts:[...state.parts,{...option,slot:orig.slot,old:orig.id}],quantities,seen,questIds:option.questId?{...state.questIds,[option.questId]:true}:state.questIds});
      }
      next.sort((a,b)=>b.score-a.score||a.cost-b.cost);
      // Retain strong sets and representatives at multiple spending levels.
      const diverse=new Map();
      for(const x of next) {
        const bin=(budget ? Math.floor(x.cost/budget*40) : 0)+(i===mi&&twoHanded(catalog[x.parts[mi].id])?100:0);
        if(!diverse.has(bin))diverse.set(bin,x);
      }
      beam=[...new Set([...next.slice(0,width),...diverse.values()])];
    }
    const best=beam.sort((a,b)=>b.score-a.score||a.cost-b.cost)[0];
    const statDelta={};
    for(const part of best.parts.filter(p=>p.mode!=="Keep")){
      for(const [k,v] of Object.entries(catalog[part.id]?.[9]||{}))add(statDelta,k,v);
      for(const [k,v] of Object.entries(equippedRow(catalog,character,part.slot)?.[9]||{}))add(statDelta,k,-v);
    }
    const purchaseMap={};
    for(const [key,n] of Object.entries(best.quantities))if(n>0)add(purchaseMap,key.split(":")[0],n);
    return {...best,baseline,statDelta,purchaseMap,unknown:unknownEquippedStats(catalog,character).length};
  }
  function dungeonPicks({catalog, sources, character, targetLevel=character.level, goal, statFocus=null, perSlot=3}) {
    if(!armor[character.classId]||(!hasFocus(statFocus)&&!Object.hasOwn(weights,goal))||!Number.isInteger(character.level)||character.level<1||!Number.isInteger(targetLevel)||targetLevel<character.level||targetLevel>60) throw new Error("Check your class, stat focus, and level range.");
    const target={...character,level:targetLevel},w=scoring(goal,statFocus,character.classId),out={};
    for(const [key,locations] of Object.entries(sources||{})){
      const id=Number(key),r=catalog[id];
      if(!r||unverified(r)||r[1]<1||r[1]>14||!locations.length)continue;
      if(r[1]>12){
        const equipment=character.equips||{},main=equippedRow(catalog,character,"main_hand"),off=equippedRow(catalog,character,"off_hand");
        for(const [slot,key] of [["main_hand",13],["off_hand",15],["ranged",14]]){
          if(!slotEligible(r,target,slot,false)||Object.values(equipment).includes(id))continue;
          if(slot==="off_hand"&&(twoHanded(main)||equipment.main_hand&&!main?.[11]))continue;
          const oldId=equipment[slot],old=equippedRow(catalog,character,slot);
          if(oldId&&(!old?.[11]||unverified(old)||hasVariant(old)||old[6]||old[10]))continue;
          const clearsOffHand=slot==="main_hand"&&twoHanded(r)&&Boolean(equipment.off_hand);
          if(clearsOffHand&&(!off?.[11]||hasVariant(off)||off[6]||off[10]))continue;
          const scoreVal=itemScore(r,w,goal,target,slot,statFocus);
          const gain=scoreVal-itemScore(old,w,goal,character,slot,statFocus)-(clearsOffHand?itemScore(off,w,goal,character,"off_hand",statFocus):0);
          if(gain>0)(out[key]??=[]).push({id,score:scoreVal,gain,required:r[3]||1,wearNow:slotEligible(r,character,slot,false),locations,clearsOffHand});
        }
        continue;
      }
      if(!eligible(r,target,false))continue;
      const scoreVal=score(r,w),slot=r[1];
      const slotNames=order.filter((_,i)=>types[i]===slot);
      if(slotNames.some(name=>Number(character.equips?.[name]||0)===id))continue;
      const comparable=slotNames.flatMap(name=>{
        const equipped=character.equips?.[name],r=equippedRow(catalog,character,name);
        return !equipped?[0]:r&&!unverified(r)&&!hasVariant(r)&&!r[6]&&!r[10]?[score(r,w)]:[];
      });
      if(!comparable.length)continue;
      const gain=scoreVal-Math.min(...comparable);
      if(gain>0)(out[slot]??=[]).push({id,score:scoreVal,gain,required:r[3]||1,wearNow:eligible(r,character,false),locations});
    }
    return Object.fromEntries(Object.entries(out).map(([slot,rows])=>[slot,rows.sort((a,b)=>b.gain-a.gain||a.required-b.required||a.id-b.id).slice(0,perSlot)]));
  }
  function applyForeverAudit(catalog, shards){
    const first=shards[0], overlay=Object.create(null);
    if(shards.length!==8||!first?.build||!first?.counts||shards.some(s=>s?.version!==1||s.build!==first.build||!s.items))throw Error("Incomplete Forever gear data");
    for(const s of shards)for(const [id,p] of Object.entries(s.items)){
      if(Object.hasOwn(overlay,id)||!Object.hasOwn(catalog,id)||![0,1,2].includes(p?.[0])||p[0]&&p.length!==11)throw Error("Mismatched Forever gear data");
      overlay[id]=p;
    }
    if(Object.keys(overlay).length!==Object.keys(catalog).length||first.counts.items!==Object.keys(catalog).length)throw Error("Incomplete Forever gear data");
    const updated=Object.create(null);
    for(const [id,row] of Object.entries(catalog)){
      const r=row.slice(), [tag,quality,level,min,max,binding,sell,req,stats,weapon,flags=0]=overlay[id];
      if(!tag){r[9]={};r[11]=null;r[12]=[0];updated[id]=r;continue;}
      if(req!==null)r[3]=req;
      if(stats!==null)r[9]=stats;
      if(weapon!==null)r[11]=weapon||null;
      // The character tooltip and weapon ranking share the same damage and speed.
      if(max>0&&r[11]?.[4]>0){r[11]=r[11].slice();r[11][3]=(min+max)/(2*r[11][4]);}
      if(flags&1)r[10]=true;
      if(flags&2)r[6]=r[6]||1;
      if(flags&4)r[5]=true;
      r[12]=[tag,quality,level,min,max,binding,sell,flags,first.build];
      updated[id]=r;
    }
    return updated;
  }
  function mergeHotfixQuests(base,supplement,catalog){
    const extra=supplement?.questAdditions;
    if(!extra)return validateQuests(base);
    if(supplement.build!==base.build||!extra.items||!extra.quests)throw Error("Invalid supplemental quests.");
    for(const id of Object.keys(extra.items)){
      const r=catalog[id];
      if(!r?.[12]?.[0]||r[12][7]&8||Object.hasOwn(base.items,id))throw Error("Invalid recovered quest reward.");
    }
    return validateQuests({...base,quests:{...extra.quests,...base.quests},items:{...extra.items,...base.items}});
  }
  function applyHotfixSupplement(catalog,data,build){
    if(data?.version!==1||data.build!==build||!data.items||!Array.isArray(data.variants))
      throw Error("Invalid Forever hotfix supplement.");
    const updated=Object.assign(Object.create(null),catalog);
    for(const [id,row] of Object.entries(data.items)){
      const old=catalog[id],p=row?.[12];
      if(!old||!Array.isArray(row)||row.length!==13||row[0]!==old[0]||row[1]!==old[1]||
         !p||p[0]!==5||p[8]!==build||!row[9]||Object.entries(row[9]).some(([k,v])=>!labels[k]||!Number.isSafeInteger(v)))
        throw Error("Invalid supplemental item stats.");
      if(!old[12]?.[0])updated[id]=row;
    }
    for(const id of data.variants){
      const row=updated[id];
      if(!row?.[12]?.[0])continue;
      const copy=row.slice();copy[12]=row[12].slice();copy[12][7]|=8|16;copy[7]=false;
      updated[id]=copy;
    }
    return updated;
  }
  function addEquippedAtlas(catalog, shards, build){
    if(shards.length!==4||shards.some(s=>s?.version!==1||s.build!==build||s.count!==shards[0]?.count||!s.items))
      throw Error("Equipped item snapshot unavailable");
    const records=new Map();
    for(const shard of shards)for(const [id,r] of Object.entries(shard.items)){
      if(!/^[1-9]\d{0,8}$/.test(id)||records.has(id)||!Array.isArray(r)||r.length!==14||
         typeof r[0]!=="string"||r[0].length>150||!Number.isInteger(r[1])||r[1]<1||r[1]>14||
         !r[4]||Object.entries(r[4]).some(([k,v])=>!labels[k]||!Number.isFinite(v)))throw Error("Invalid equipped item snapshot");
      records.set(id,r);
    }
    if(records.size!==shards[0].count)throw Error("Incomplete equipped item snapshot");
    const updated=Object.assign(Object.create(null),catalog);
    for(const [id,[name,type,armor,req,stats,quality,level,min,max,weapon,flags,binding,sell,observed]] of records){
      if(Object.hasOwn(updated,id))continue;
      updated[id]=[name,type,armor,req,-1,Boolean(flags&4),flags&2?1:0,false,"",stats,Boolean(flags&1),
        weapon,[observed?3:2,quality,level,min,max,binding,sell,flags,build,true]];
    }
    return updated;
  }
  const equippedCardOrigin="https://warcraftforever.com";
  const cardTypes={1:1,2:2,3:3,5:5,6:8,7:9,8:10,9:6,10:7,11:11,12:12,13:13,14:13,15:14,16:4,17:13,20:5,21:13,22:13,23:13,25:14,26:14,28:14};
  function equippedCardIdentity(id,slot,card){
    const item=card?.item, name=card?.names?.items?.[id];
    if(!Number.isSafeInteger(id)||id<=0||item?.id!==id||!order.includes(slot)||
       cardTypes[item.slot]!==types[order.indexOf(slot)]||typeof name!=="string"||
       !name.trim()||name.length>150||/[\u0000-\u001f\u007f]/.test(name))return null;
    return {name:name.trim(),quality:[0,1,2,3,4,5,6].includes(item.quality)?item.quality:null,
      icon:typeof item.icon==="string"&&/^[a-z0-9_-]{1,96}$/.test(item.icon)?item.icon:"",
      href:equippedCardOrigin+"/items/"+id};
  }
  const rawCardStats={0:30,1:29,3:1,4:0,5:3,6:13,7:2,12:22,13:25,14:26,15:23,
    31:17,32:18,36:19,37:21,38:14,39:15,40:16,41:4,42:5,43:31,44:20,46:39,48:12,50:28,
    51:33,52:34,54:36,55:35,56:32};
  const armoryStats={MANA:30,HEALTH:29,AGILITY:1,STRENGTH:0,INTELLECT:3,SPIRIT:13,STAMINA:2,
    DEFENSE_SKILL_RATING:22,DODGE_RATING:25,PARRY_RATING:26,BLOCK_RATING:23,
    HIT_RATING:17,CRIT_RATING:18,HASTE_RATING:19,EXPERTISE_RATING:21,
    ATTACK_POWER:14,RANGED_ATTACK_POWER:15,FERAL_ATTACK_POWER:16,SPELL_HEALING_DONE:4,
    SPELL_DAMAGE_DONE:5,MANA_REGENERATION:31,ARMOR_PENETRATION_RATING:20,HEALTH_REGEN:39,
    SPELL_PENETRATION:12,EXTRA_ARMOR:28,BONUS_ARMOR:28,ARMOR:27,
    ARCANE_RESISTANCE:32,FIRE_RESISTANCE:33,FROST_RESISTANCE:34,NATURE_RESISTANCE:35,SHADOW_RESISTANCE:36,
    BONUS_STAT_ARCANE_DAMAGE_DONE:6,BONUS_STAT_FIRE_DAMAGE_DONE:7,BONUS_STAT_FROST_DAMAGE_DONE:8,
    BONUS_STAT_HOLY_DAMAGE_DONE:9,BONUS_STAT_NATURE_DAMAGE_DONE:10,BONUS_STAT_SHADOW_DAMAGE_DONE:11};
  const numberStat=n=>Number.isInteger(n)&&n>=0&&n<=100000;
  function statRecord(entries,origin){
    if(!Array.isArray(entries)||entries.length>40)return null;
    const stats=Object.create(null), map=origin==="armory"?armoryStats:rawCardStats;
    for(const entry of entries){
      if(!Array.isArray(entry))return null;
      const [key,n,negated]=entry;
      if(!numberStat(n)||negated)return null;
      const indices=key===(origin==="armory"?"SPELL_POWER":45)?[4,5]:[Object.hasOwn(map,key)?map[key]:null];
      for(const idx of indices){
        if(idx===null||Object.hasOwn(stats,idx))return null;
        if(n)stats[idx]=n;
      }
    }
    return stats;
  }
  function equippedWeapon(item,detail){
    if(item.class!==2)return null;
    const {slot,subclass,speed,damage}=item;
    if(!Array.isArray(damage)||damage.length!==2||!damage.every(numberStat)||damage[0]>damage[1]||!damage[1]||
       !Number.isInteger(speed)||speed<400||speed>6000||detail.speed!==speed||
       detail.min!==damage[0]||detail.max!==damage[1])return null;
    const weaponType={0:1,1:1,4:4,5:4,6:6,7:9,8:9,10:8,13:3,15:2}[subclass];
    const rangedType={2:1,3:3,16:4,18:2,19:5}[subclass];
    const hand={13:2,17:4,21:1,22:3}[slot];
    const ranged=[15,25,26].includes(slot);
    if(ranged?!rangedType:!weaponType||!hand)return null;
    const sec=speed/1000;
    return [weaponType||0,hand||0,rangedType||0,(damage[0]+damage[1])/(2*sec),sec];
  }
  function verifyEquippedCard(id,slot,card,detail){
    const identity=equippedCardIdentity(id,slot,card);
    if(!identity||detail?.id!==id||typeof detail.name!=="string"||
       identity.name.toLowerCase()!==detail.name.trim().toLowerCase())return {status:"limited"};
    const item=card.item;
    // Do not mistake missing proc/conditional/variant data for zero base stats.
    if(detail.modified||item.itemSet||item.set||item.sockets?.length||item.randomProperty||
       !card.text?.itemEffects||card.text.itemEffects[id]?.length)return {status:"limited"};
    const ref=statRecord(item.stats??[],"card"),armory=statRecord(detail.stats,"armory");
    if(!ref||!armory||item.armor!=null&&!numberStat(item.armor)||
       detail.armor!=null&&!numberStat(detail.armor))return {status:"limited"};
    for(const [data,value] of [[ref,item.armor],[armory,detail.armor]]){
      if(value&&Object.hasOwn(data,27)&&data[27]!==value)return {status:"conflict"};
      if(value)data[27]=value;
    }
    const keys=new Set([...Object.keys(ref),...Object.keys(armory)]);
    if([...keys].some(k=>ref[k]&&armory[k]&&ref[k]!==armory[k]))return {status:"conflict"};
    if([...keys].some(k=>!ref[k]||!armory[k]))return {status:"limited"};
    const type=cardTypes[item.slot];
    const handItem=type>12;
    const weapon=handItem?equippedWeapon(item,detail):null;
    // Shields, caster off-hands and relics remain locked unless the supported
    // weapon metadata is present; armor/accessories still use the same check.
    if(handItem&&!weapon||!keys.size&&!weapon||![2,4].includes(item.class))return {status:"limited"};
    const clothing=item.class===4&&[1,2,3,4].includes(item.subclass)?item.subclass:0;
    const [min,max]=weapon?item.damage:[0,0];
    const binding={1:"Binds when picked up",2:"Binds when equipped",3:"Binds when used"}[item.bonding]||"";
    return {status:"verified",row:[identity.name,type,clothing,numberStat(item.reqLevel)?item.reqLevel:0,
      -1,Boolean(item.uniqueEquipped),0,false,identity.icon,ref,false,weapon,
      [4,identity.quality,numberStat(item.level)?item.level:0,min,max,binding,0,8,"",true]]};
  }
  const hasVariant=r=>Boolean(r?.[12]?.[7]&16);
  function equippedRow(catalog,character,slot){
    const id=character.equips?.[slot],base=catalog[id];
    if(!hasVariant(base))return base;
    const detail=character.evidence?.[slot],name=detail?.name;
    // Armory's exact equipped slot is authoritative for the suffix, but never
    // promote those stats into the base ID (two copies can have different suffixes).
    if(detail?.id!==id||typeof name!=="string"||!name.startsWith(base[0]+" of ")||
       name.length>150||!detail.modified)return base;
    const stats=statRecord(detail.stats,"armory");
    if(!stats||!Object.keys(stats).length||detail.armor!=null&&!numberStat(detail.armor))return base;
    if(detail.armor){
      if(stats[27]&&stats[27]!==detail.armor)return base;
      stats[27]=detail.armor;
    }
    if(Object.entries(base[9]||{}).some(([k,v])=>v>0&&(stats[k]||0)<v))return base;
    const row=base.slice();row[0]=name;row[9]=stats;row[12]=base[12].slice();
    row[12][0]=6;row[12][7]&=~16;
    // This row is character-specific and must never be treated as tradeable.
    row[7]=false;
    return row;
  }
  function unknownEquippedStats(catalog,character){
    return order.filter(slot=>{
      if(!character.equips?.[slot])return false;
      const row=equippedRow(catalog,character,slot);
      return !row||unverified(row)||hasVariant(row);
    });
  }
  function missingEquipped(catalog,equips){
    return order.flatMap(slot=>{
      const id=equips?.[slot],row=catalog?.[id];
      return Number.isSafeInteger(id)&&id>0&&id<1000000000&&!row?.[12]?.[0]?[{slot,id}]:[];
    });
  }
  // Independently checked against the Forever Scout live item cache. A reference
  // card is useful for display but is not evidence that all its stats are current.
  // https://guide.wow4ever.se/en/items/9536, /9605 and /251962.
  // Combined spell power counts for both damage and healing.
  const observedBuild="1.60.1.71346";
  const observedEquipped={
    9536:["Fairywing Mantle",3,"inv_shoulder_02",32,{2:1,3:6,4:4,5:4,27:33},1956],
    9605:["Repairman's Cape",4,"inv_misc_cape_06",32,{3:3,4:6,5:2,13:5,27:22},1956],
    251962:["Violet Sash",8,"inv_belt_04",36,{3:9,4:6,5:6,27:27},984]
  };
  function withObservedEquipped(catalog,build){
    if(build!==observedBuild)return catalog;
    let expanded=catalog;
    for(const [id,[name,type,icon,level,stats,sell]] of Object.entries(observedEquipped)){
      if(catalog[id]?.[12]?.[0])continue;
      if(expanded===catalog)expanded=Object.assign(Object.create(null),catalog);
      expanded[id]=[name,type,1,0,-1,false,0,false,icon,stats,false,null,
        [3,2,level,0,0,"Binds when picked up",sell,0,build,true]];
    }
    return expanded;
  }
  const unverified=r=>r?.[12]?.[0]===0;
  function catalogTooltip(id,r){
    if(!r?.[12]?.[0])return null;
    const [tag,quality,level,min,max,binding,sellPrice,,build]=r[12], meta=r[11],lines=[];
    const type=types.indexOf(r[1]);
    if(binding)lines.push({left:binding});
    if(r[5])lines.push({left:"Unique"});
    const armorName=["","Cloth","Leather","Mail","Plate"][r[2]];
    const sub=meta&&(r[1]===14?rangedLabels[meta[2]]:weaponLabels[meta[0]]);
    const slot=meta?.[1]===4?"Two-Hand":meta?.[1]===3?"Off Hand":meta?.[1]===2?"One-Hand":r[1]===13?"Main Hand":r[1]===11?"Finger":r[1]===12?"Trinket":(order[type]||"").replace(/^./,c=>c.toUpperCase());
    if(slot)lines.push({left:slot,right:armorName||sub||""});
    if(max>0&&meta?.[4]>0){
      lines.push({left:`${min} - ${max} Damage`,right:`Speed ${meta[4].toFixed(2)}`});
      lines.push({left:`(${meta[3].toFixed(1)} damage per second)`});
    }
    for(const [key,value] of Object.entries(r[9]||{})){
      if(!value||!labels[key])continue;
      const effect=[4,5,6,7,8,9,10,11,14,15,16,17,18,19,20,21,22,25,26,31].includes(Number(key));
      lines.push({left:`${effect?"Equip: ":""}${value>0?"+":""}${value} ${labels[key]}`,tone:effect?"effect":""});
    }
    if(r[3]>0)lines.push({left:"Requires Level "+r[3]});
    if(level>0)lines.push({left:"Item Level "+level});
    if(r[6]||r[10])lines.push({left:"Set bonuses or special effects are not scored.",tone:"muted"});
    if(hasVariant(r))lines.push({left:"Variable bonus stats are not included in this base-item tooltip.",tone:"muted"});
    if(tag===6)lines.push({left:"Exact equipped variant reported by the Blizzard Armory.",tone:"muted"});
    return {type:"item",id,name:r[0],quality,sellPrice,source:tag===6?"Blizzard Armory · equipped variant":tag===5?`Forever client + hotfix base · ${build}`:tag===4?"Blizzard Armory + Warcraft Forever agree":`Forever ${tag===3?"observed item":tag===2?"hotfix snapshot":"client base stats"} · ${build}`,lines};
  }
  function sourcePlans(args,{useAH,useCraft,dungeonSources,questSources}){
    const {depth,dungeonSources:_dungeons,questSources:_quests,...common}=args;
    const plans={};
    if(depth&&useAH)plans.auction=optimize({...common,depth,useAH:true,useCraft:false});
    if(depth&&useCraft)plans.crafting=optimize({...common,depth,useAH:false,useCraft:true});
    if(dungeonSources)plans.dungeon=optimize({
      ...common,budget:0,useAH:false,useCraft:false,dungeonSources
    });
    if(questSources)plans.quest=optimize({...common,budget:0,useAH:false,useCraft:false,questSources});
    return plans;
  }
  function bestSelectedPlan(args,{useAH,useCraft,dungeonSources,questSources}){
    const sources=sourcePlans(args,{useAH,useCraft,dungeonSources,questSources});
    const plans=Object.values(sources);
    if(plans.length>1)plans.push(optimize({...args,
      useAH:Boolean(sources.auction),useCraft:Boolean(sources.crafting),dungeonSources,questSources}));
    const drops=plan=>plan.parts.filter(p=>p.mode==="Dungeon drop"||p.mode==="Quest reward").length;
    const swaps=plan=>plan.parts.filter(p=>p.mode!=="Keep").length;
    return plans.sort((a,b)=>b.score-a.score||a.cost-b.cost||drops(a)-drops(b)||swaps(a)-swaps(b))[0]||null;
  }
  const api={order,types,classes,specs,weights,labels,focusOptions,classFocusOptions,focusNames,parseSimc,optimize,sourcePlans,bestSelectedPlan,validateQuests,validateAvailability,craftEvidence,unconfirmedCrafts,availabilityLabels,focusGain,relativeGain,dungeonPicks,eligible,slotEligible,twoHanded,weaponLabels,rangedLabels,unit,applyForeverAudit,applyHotfixSupplement,mergeHotfixQuests,equippedRow,unknownEquippedStats,addEquippedAtlas,withObservedEquipped,missingEquipped,equippedCardIdentity,equippedCardOrigin,verifyEquippedCard,catalogTooltip};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.GearPlanner=api;
})(typeof globalThis==="object"?globalThis:this);
