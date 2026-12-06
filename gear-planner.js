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
  const labels = {0:"Strength",1:"Agility",2:"Stamina",3:"Intellect",4:"Healing power",5:"Spell power",13:"Spirit",14:"Attack power",15:"Ranged attack power",17:"Hit rating",18:"Crit rating",19:"Haste rating",20:"Armor penetration",21:"Expertise",22:"Defense",24:"Block value",25:"Dodge",26:"Parry",27:"Armor",28:"Bonus armor",31:"Mana per 5 sec"};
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
  function eligible(r, character) {
    const armorCap = (character.level<40&&[1,2,3,7].includes(character.classId))
      ? armor[character.classId]-1 : armor[character.classId];
    return r && r[7] && r[3]<=character.level && (r[4]===-1||r[4]===0||Boolean(r[4]&(1<<(character.classId-1)))) && (!r[2]||r[2]<=armorCap);
  }
  function score(r,w) {
    return Object.entries(r?.[9]||{}).reduce((n,[k,v])=>n+(w[k]||0)*v,0);
  }
  function add(map,id,n){map[id]=(map[id]||0)+n}
  const isRepeat=(slot)=>/^(finger|trinket)/.test(slot);
  function optimize({catalog, character, goal, budget, depth={}, vendors={}, crafts=[], useCraft=true, useAH=true, width=100}) {
    if (!Number.isSafeInteger(budget)||budget<0||!weights[goal]||!armor[character?.classId]) throw new Error("Choose a valid character, scoring goal, and gold budget.");
    const w=weights[goal], offers=Object.create(null), withTypes=Object.create(null), equipped=character.equips||{};
    const needsByCraft = new Map();
    for(const c of crafts){
      if (!c?.breakdown?.length || c.breakdown.some(r=>!r.item_id||!r.qty)) continue;
      if(!needsByCraft.has(c.item_id)) needsByCraft.set(c.item_id,c.breakdown.map(r=>[r.item_id,r.qty]));
    }
    for(const [raw,r] of Object.entries(catalog)) {
      const id=Number(raw), slot=r[1];
      if(slot>12||!eligible(r,character)) continue;
      const stat=score(r,w);if(!(stat>0))continue;
      const choices=[];
      if(useAH) {
        const p=unit(depth,vendors,id,1,false);
        if(p!==null&&p<=budget)choices.push({id,score:stat,mode:"Buy",basket:[[id,1,false]],rough:p,unique:r[5]});
      }
      if(useCraft && needsByCraft.has(id)){
        const rows=needsByCraft.get(id).map(([m,q])=>[m,q,true]);
        const costs=rows.map(([m,q,v])=>unit(depth,vendors,m,q,v));
        if(costs.every(c=>c!==null)&&costs.reduce((a,b)=>a+b,0)<=budget)
          choices.push({id,score:stat,mode:"Craft / commission",basket:rows,rough:costs.reduce((a,b)=>a+b,0),unique:r[5]});
      }
      if(choices.length) (withTypes[slot] ||= []).push(...choices);
    }
    const kept = order.map((slot,i) => {
      const id=Number(equipped[slot]||0),r=catalog[id];
      return {slot,id,r,score:score(r,w),mode:"Keep",basket:[],rough:0,unique:r?.[5],locked:types[i]>12||Boolean(id&&(!r||r[6]||r[10]))};
    });
    const baseline=kept.reduce((n,r)=>n+r.score,0);
    let beam=[{cost:0, score:0, parts:[], quantities:{}, seen:{}}];
    const alreadyKept=new Set(kept.filter(k=>k.id).map(k=>k.id));
    for(let i=0;i<kept.length;i++){
      const orig=kept[i];
      let options=[orig];
      if(!orig.locked){
        const pool=(withTypes[types[i]]||[]).filter(c=>c.score>orig.score&&c.id!==orig.id&&
          !(c.unique&&alreadyKept.has(c.id)));
        // Keep both low-price and high-impact choices. Some options share materials
        // so this remains a bounded search, not a claim of global optimality.
        pool.sort((a,b)=>a.rough-b.rough||b.score-a.score);
        const shortlist=new Set([...pool.slice(0,20), ...pool.slice().sort((a,b)=>b.score-a.score||a.rough-b.rough).slice(0,25)]);
        let topGain=-Infinity;
        for(const row of pool)if(row.score>topGain){shortlist.add(row);topGain=row.score;}
        options.push(...shortlist);
      }
      const next=[];
      for(const state of beam) for(const option of options) {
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
        next.push({cost,score:state.score+option.score,parts:[...state.parts,{...option,slot:orig.slot,old:orig.id}],quantities,seen});
      }
      next.sort((a,b)=>b.score-a.score||a.cost-b.cost);
      // Retain strong sets and representatives at multiple spending levels.
      const diverse=new Map();
      for(const x of next) {
        const bin=budget ? Math.floor(x.cost/budget*40) : 0;
        if(!diverse.has(bin))diverse.set(bin,x);
      }
      beam=[...new Set([...next.slice(0,width),...diverse.values()])];
    }
    const best=beam.sort((a,b)=>b.score-a.score||a.cost-b.cost)[0];
    const statDelta={};
    for(const part of best.parts.filter(p=>p.mode!=="Keep")){
      for(const [k,v] of Object.entries(catalog[part.id]?.[9]||{}))add(statDelta,k,v);
      for(const [k,v] of Object.entries(catalog[part.old]?.[9]||{}))add(statDelta,k,-v);
    }
    const purchaseMap={};
    for(const [key,n] of Object.entries(best.quantities))if(n>0)add(purchaseMap,key.split(":")[0],n);
    return {...best,baseline,statDelta,purchaseMap,unknown:kept.filter(x=>x.id&&!x.r).length};
  }
  const api={order,types,classes,weights,labels,parseSimc,optimize,eligible,unit};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.GearPlanner=api;
})(typeof globalThis==="object"?globalThis:this);
