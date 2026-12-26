const assert=require("node:assert/strict");
const {test}=require("node:test");
const gp=require("./gear-planner.js");
const row=(name,slot,n,buy=true,meta)=>[name,slot,0,30,-1,false,0,buy,"",{4:n},false,meta];
const catalog={
  1:row("Equipped",1,10), 2:row("Auction",1,25), 3:row("Crafted",1,31),
  4:row("Drop",1,45,false), 5:row("Late drop",1,200,false),
  6:row("Main",13,5,true,[4,1,0,0,0]), 7:row("Off hand",13,12,true,[5,3,0,0,0]),
  8:row("Staff",13,32,false,[8,4,0,0,0])
};
catalog[5][3]=50;
const dungeonSources={4:[["Dungeon","Boss"]],5:[["Dungeon","Boss"]],8:[["Dungeon","Other boss"]]};
const args={catalog,character:{classId:5,level:40,equips:{head:1,main_hand:6,off_hand:7}},
  targetLevel:40,goal:"Healing",statFocus:"4",budget:1000,
  depth:{2:[[700,1]],3:[[900,1]],4:[[1,1]],9:[[100,8]]},
  availability:{items:{3:[0,"trainer",123]}},crafts:[{item_id:3,breakdown:[{item_id:9,qty:4}]}]};
test("each source uses the same baseline and only its own acquisition method",()=>{
  const r=gp.sourcePlans(args,{useAH:true,useCraft:true,dungeonSources});
  assert.equal(r.auction.baseline,27); assert.equal(r.auction.score,48);
  assert.equal(r.crafting.baseline,27); assert.equal(r.crafting.score,48);
  assert.equal(r.auction.cost,900); assert.equal(r.crafting.cost,400);
  assert.equal(r.dungeon.baseline,27); assert.equal(r.dungeon.score,77);
  assert.equal(r.dungeon.cost,0); assert.deepEqual(r.dungeon.purchaseMap,{});
  assert.equal(r.dungeon.parts.find(p=>p.slot==="head").id,4);
  assert.equal(r.dungeon.parts.find(p=>p.slot==="main_hand").id,8);
  assert.equal(r.dungeon.parts.find(p=>p.slot==="off_hand").mode,"Unequip");
});
test("dungeon gain remains available without auction data or budget",()=>{
  const r=gp.sourcePlans({...args,depth:null,budget:0},{useAH:true,useCraft:true,dungeonSources});
  assert.deepEqual(Object.keys(r),["dungeon"]); assert.equal(r.dungeon.score,77);
});
test("crafting-only uses priced materials without buying the finished item",()=>{
  const {crafting}=gp.sourcePlans({...args,depth:{9:[[100,8]]}},{useAH:false,useCraft:true});
  assert.deepEqual(crafting.purchaseMap,{9:4});
  assert.equal(crafting.parts.find(p=>p.slot==="head").mode,"Craft / commission");
});
test("no qualifying dungeon upgrade means equal before and after totals",()=>{
  const {dungeon}=gp.sourcePlans(args,{dungeonSources:{5:dungeonSources[5]}});
  assert.equal(dungeon.score,dungeon.baseline);
});
test("all catalog stats used by the planner appear in the same item's tooltip",()=>{
  let catalog={...require("./gear-dungeons.json").catalog};
  for(let i=0;i<4;i++)Object.assign(catalog,require("./gear-items-"+i+".json").items);
  Object.assign(catalog,require("./gear-weapons.json").catalog);
  const shards=Array.from({length:8},(_,i)=>require("./gear-forever-"+i+".json"));
  const audited=gp.applyForeverAudit(catalog,shards);
  const counts={1:0,2:0};
  const unknown=[];
  for(const [id,row] of Object.entries(audited)){
    const tooltip=gp.catalogTooltip(Number(id),row);
    if(!row[12][0]){
      assert.equal(tooltip,null);assert.equal(gp.eligible(row,args.character,false),false);
      assert.deepEqual(row[9],{});unknown.push(Number(id));continue;
    }
    counts[row[12][0]]++;
    assert.equal(tooltip.id,Number(id));
    for(const [key,value] of Object.entries(row[9]))if(value){
      assert.ok(gp.labels[key],"missing label "+key);
      const line=(value>0?"+":"")+value+" "+gp.labels[key];
      assert.ok(tooltip.lines.some(x=>x.left===line||x.left==="Equip: "+line),id+": "+line);
    }
  }
  assert.equal(counts[1],shards[0].counts.clientBase);
  assert.equal(counts[2],shards[0].counts.hotfixSnapshot);
  assert.equal(unknown.length,shards[0].counts.unverified);
  assert.equal(audited[7721][9]["4"],94);
  assert.equal(audited[7721][9]["5"],31);
  assert.equal(audited[7721][11][3].toFixed(1),"19.8");
  assert.ok(gp.catalogTooltip(7721,audited[7721]).lines.some(x=>x.left==="(19.8 damage per second)"));
  assert.ok(gp.catalogTooltip(7721,audited[7721]).lines.some(x=>x.left==="37 - 70 Damage"));
  const r=gp.optimize({catalog:audited,character:{classId:5,level:40,equips:{main_hand:7721}},goal:"Healing",statFocus:"4",budget:0,useCraft:false,useAH:false});
  assert.equal(r.baseline,94);
  assert.throws(()=>gp.applyForeverAudit(catalog,shards.slice(1)),/Incomplete/);
  assert.throws(()=>gp.applyForeverAudit(catalog,[{...shards[0],build:"wrong"},...shards.slice(1)]),/Incomplete/);
});

test("the equipped atlas remains equipped-only, and refreshed quest items are in the main catalog",()=>{
  const fixture={version:1,build:"fixture",count:1,items:{}};
  const shards=[{...fixture,items:{279835:["Vine Pruner's Cloak",4,1,0,{"4":5},2,36,0,0,null,0,"",0,1]}},fixture,fixture,fixture];
  const testCatalog=gp.addEquippedAtlas({},shards,fixture.build);
  assert.equal(testCatalog[279835][9]["4"],5);
  assert.equal(gp.eligible(testCatalog[279835],args.character,false),false);
  assert.equal(gp.optimize({catalog:testCatalog,character:{classId:5,level:40},statFocus:"4",budget:0,
    dungeonSources:{279835:[["Dungeon","Boss"]]},useAH:false,useCraft:false}).score,0);
  assert.throws(()=>gp.addEquippedAtlas({},shards.slice(1),fixture.build),/unavailable/);
  const current=loadRefreshedCatalog();
  assert.equal(current[7746][0],"Explorers' League Commendation");
  assert.equal(current[9623][9]["4"],26);
  // Legacy evidence for a removed item must not be relabeled as current.
  assert.equal(current[279835][0],"Vine Pruner's Cloak");
  assert.equal(current[279835][12][0],0);
  assert.deepEqual(gp.missingEquipped(current,{back:279835}),[{slot:"back",id:279835}]);
});
function loadRefreshedCatalog(){
  const rows=Object.assign({},...Array.from({length:4},(_,i)=>require("./gear-items-"+i+".json").items));
  return gp.applyForeverAudit(rows,Array.from({length:8},(_,i)=>require("./gear-forever-"+i+".json")));
}

test("class stat choices do not require a specialization and exclude irrelevant stats",()=>{
  for(const classId of Object.values(gp.classes)){
    const choices=gp.classFocusOptions(classId);
    assert.ok(choices.length);
    assert.equal(choices.length,new Set(choices.map(([key])=>key)).size);
    for(const [statFocus,name] of choices){
      assert.ok(name);
      assert.doesNotThrow(()=>gp.optimize({catalog:{},character:{classId,level:40},statFocus,budget:0}));
    }
  }
  assert.deepEqual(gp.classFocusOptions(5)[0],["4","Spell Healing"]);
  assert.ok(gp.classFocusOptions(5).some(([key])=>key==="5"));
  assert.ok(!gp.classFocusOptions(1).some(([key])=>key==="4"||key==="5"));
  assert.throws(()=>gp.optimize({catalog,character:{classId:1,level:40},statFocus:"4",budget:0}),/fits your character/);
});
test("all sources and dungeon drops rank the chosen stat without a spec",()=>{
  const {goal,...input}=args;
  const items={...catalog,2:[...catalog[2]],4:[...catalog[4]]};
  items[2][9]={4:25,5:70}; items[4][9]={4:45,5:55};
  const sourceOptions={useAH:true,useCraft:true,dungeonSources};
  const heal=gp.sourcePlans({...input,catalog:items},sourceOptions);
  const damage=gp.sourcePlans({...input,catalog:items,statFocus:"5"},sourceOptions);
  assert.equal(heal.auction.score,48); assert.equal(damage.auction.score,70);
  assert.equal(heal.crafting.score,48); assert.equal(damage.crafting.score,0);
  assert.equal(heal.dungeon.score,77); assert.equal(damage.dungeon.score,55);
  const drops=gp.dungeonPicks({...input,catalog:items,sources:dungeonSources,statFocus:"5"});
  assert.equal(drops[1][0].gain,55);
});

test("dungeons-only compares eligible drops and returns one winning set",()=>{
  const r=gp.bestSelectedPlan({...args,depth:null},{useAH:false,useCraft:false,dungeonSources});
  assert.equal(r.score,77);
  assert.deepEqual(r.parts.filter(p=>p.mode==="Dungeon drop").map(p=>p.id),[4,8]);
  assert.deepEqual(r.purchaseMap,{});
});
test("the winning set can mix sources without double counting budget or equipped items",()=>{
  const mixed={...catalog,10:row("Market shoulders",3,7),11:row("Crafted back",4,8)};
  const opts={useAH:true,useCraft:true,dungeonSources};
  const r=gp.bestSelectedPlan({...args,catalog:mixed,depth:{10:[[500,1]],9:[[100,8]]},
    availability:{items:{11:[0,"trainer",124]}},crafts:[{item_id:11,breakdown:[{item_id:9,qty:4}]}]},opts);
  assert.equal(r.score,92);assert.equal(r.baseline,27);assert.equal(r.cost,900);
  assert.deepEqual(r.purchaseMap,{9:4,10:1});
  assert.deepEqual(r.parts.filter(p=>p.mode==="Dungeon drop").map(p=>p.id),[4,8]);
  assert.ok(r.parts.some(p=>p.id===10&&p.mode==="Buy"));
  assert.ok(r.parts.some(p=>p.id===11&&p.mode==="Craft / commission"));
});

test("percent gain uses the previous stat and does not divide by zero",()=>{
  assert.deepEqual(gp.relativeGain(20,30),{delta:10,percent:50});
  assert.deepEqual(gp.relativeGain(0,30),{delta:30,percent:null});
  const withAudit=Object.fromEntries([6,7,8].map(id=>[id,Object.assign([...catalog[id]],{12:[2]})]));
  const pct=gp.focusGain(withAudit,args.character,"4",{id:8,old:6,slot:"main_hand"},[{id:7,slot:"off_hand"}]);
  assert.equal(pct.delta,15);
  assert.ok(Math.abs(pct.percent-88.2352941176)<1e-8);
  assert.equal(gp.focusGain(withAudit,args.character,"4",{id:8,old:99,slot:"main_hand"}),null);
});
test("quest rewards respect the target, faction, class, and pick-one cap",()=>{
  const withAudit=(id,slot,amount)=>Object.assign(row("Quest reward "+id,slot,amount,false),{12:[2,0,0,0,0,"",0,0,"test",true]});
  const questGear={10:withAudit(10,1,20),11:withAudit(11,2,19),12:withAudit(12,3,200),13:withAudit(13,4,300),14:withAudit(14,5,500),15:withAudit(15,6,4)};
  const questSources=gp.validateQuests({version:1,quests:{1:["Choice",40,1,0,"Zone"],
    2:["Horde",40,2,0,"Zone"],3:["Later",41,0,0,"Zone"],4:["Warrior",40,0,1,"Zone"],5:["Any",1,0,0,"Zone"]},
    items:{10:[-1,[1]],11:[-1,[1]],12:[-1,[2]],13:[-1,[3]],14:[-1,[4]],15:[-1,[5]]}});
  const opts={catalog:questGear,character:{classId:5,level:40},statFocus:"4",budget:0,depth:null};
  const set=faction=>gp.bestSelectedPlan({...opts,faction},{useAH:false,useCraft:false,questSources});
  assert.deepEqual(set(1).parts.filter(p=>p.questId).map(p=>p.id),[10,15]);
  assert.equal(set(0).score,4);
  assert.equal(set(2).score,204);
  assert.deepEqual(set(1).purchaseMap,{});
  assert.equal(gp.bestSelectedPlan(opts,{useAH:false,useCraft:false,dungeonSources:{10:[["Dungeon"]]}}).score,0);
});
test("quest reward index is valid and joins to verified named gear",()=>{
  const index=gp.validateQuests(require("./gear-quests.json"));
  assert.ok(index.scannedQuests>4000);
  assert.ok(Object.keys(index.items).length>1300);
  const current=loadRefreshedCatalog();
  assert.equal(index.build,"1.60.1.71619");
  for(const id of Object.keys(index.items)){
    assert.ok(current[id]?.[12]?.[0],id);
    assert.equal(current[id][12][7]&8,0,id);
  }
  assert.ok(Object.keys(index.items).length<=index.gearRewardItems);
  assert.ok(index.quests[1053]);
});

test("observed Fairywing Mantle adds four healing and damage without becoming a candidate",()=>{
  const items=gp.withObservedEquipped({}, "1.60.1.71346");
  const tooltip=gp.catalogTooltip(9536,items[9536]);
  assert.equal(tooltip.name,"Fairywing Mantle");
  for(const line of ["+33 Armor","+1 Stamina","+6 Intellect","Equip: +4 Spell Healing","Equip: +4 Spell Damage"]){
    assert.ok(tooltip.lines.some(x=>x.left===line),line);
  }
  for(const statFocus of ["4","5"]){
    const base={catalog:items,character:{classId:5,level:40,equips:{shoulder:9536}},statFocus,budget:0};
    assert.equal(gp.optimize(base).baseline,4);
    assert.equal(gp.optimize({...base,character:{classId:5,level:40},dungeonSources:{9536:[["Gnomeregan","Test"]]}}).score,0);
  }
  const existing={9536:items[9536]};
  assert.equal(gp.withObservedEquipped(existing,"1.60.1.71346")[9536],existing[9536]);
  assert.equal(gp.withObservedEquipped(items,"1.60.1.71346"),items);
  assert.equal(gp.withObservedEquipped({},"unmatched-build")[9536],undefined);
});

test("newly revealed boss gear can beat lower-level healing rings; no trash or rare encounters enter the candidate pool",()=>{
  const catalog=loadRefreshedCatalog(),bosses=require("./gear-dungeon-bosses.json").regular;
  const drops={...require("./gear-dungeons.json").items,...require("./gear-weapons.json").drops};
  for(const [id,locations] of Object.entries(drops)){
    assert.ok(catalog[id]?.[12]?.[0],id);
    for(const [zone,boss] of locations)assert.ok(bosses[zone]?.includes(boss),zone+": "+boss);
  }
  assert.deepEqual(drops[286428],[["Krol'dok Stronghold","Bossman Toof"]]);
  assert.equal(catalog[286428][9]["4"],22);
  assert.equal(catalog[286428][7],false);
  assert.ok(!drops[1076], "Stockade trash pool");
  assert.ok(!drops[5243] && !drops[6632], "Deviate Faerie Dragon rare");
  const character={classId:5,level:51,equips:{finger1:273031,finger2:274915}};
  const plan=gp.bestSelectedPlan({catalog,character,statFocus:"4",budget:0,faction:1},
    {useAH:false,useCraft:false,dungeonSources:drops,questSources:gp.validateQuests(require("./gear-quests.json"))});
  const ring=plan.parts.filter(x=>x.slot.startsWith("finger"));
  assert.ok(ring.some(x=>x.id===286428&&x.score===22));
  assert.equal(ring.reduce((sum,x)=>sum+x.score,0),40);
  const low=gp.optimize({catalog,character:{classId:5,level:39,equips:{}},statFocus:"4",budget:0,
    useAH:false,useCraft:false,dungeonSources:drops});
  assert.ok(!low.parts.some(x=>x.id===286428));
});

test("Stormcloth Vest has verified stats but cannot be recommended as a craft without acquisition proof",()=>{
  const catalog=loadRefreshedCatalog(), availability=gp.validateAvailability(require("./gear-availability.json"),"1.60.1.71619");
  const snapshot=require("./crafts.json");
  const storm=snapshot.crafts.find(c=>c.item_id===10020);
  const dream=snapshot.crafts.find(c=>c.item_id===10021);
  // Fixed independent fixture prices: reproduce all materials available, no
  // finished Stormcloth Vest or its exact teaching pattern on the AH.
  const depth={4339:[[10,100]],7079:[[10,100]],8343:[[10,100]],8153:[[10,100]],10286:[[10,100]]};
  const args={catalog:{10020:catalog[10020],10021:catalog[10021]},character:{classId:5,level:52,equips:{}},
    budget:1000,statFocus:"4",depth,crafts:[{...storm,avg_7d:0},{...dream,avg_7d:0}],availability};
  assert.equal(catalog[10020][9][4],58);
  assert.deepEqual(availability.items[10020],[254683,"",""]);
  const plan=gp.bestSelectedPlan(args,{useAH:true,useCraft:true});
  assert.equal(plan.parts.find(x=>x.slot==="chest").id,10021);
  assert.deepEqual(gp.unconfirmedCrafts(args),[10020]);
  // A real listing for the exact pattern unlocks commission; do not charge
  // the pattern automatically or pretend a crafter is guaranteed.
  const withPattern={...args,depth:{...depth,254683:[[100,1]]}};
  assert.equal(gp.bestSelectedPlan(withPattern,{useAH:false,useCraft:true}).parts.find(p=>p.slot==="chest").id,10020);
  assert.deepEqual(gp.unconfirmedCrafts(withPattern),[]);
  // If the finished item shows up, let the AH source buy it directly.
  const withItem={...args,depth:{...depth,10020:[[500,1]]}};
  assert.equal(gp.bestSelectedPlan(withItem,{useAH:true,useCraft:false}).parts.find(p=>p.slot==="chest").id,10020);
  assert.equal(gp.craftEvidence({...storm,avg_7d:500},depth,availability),"recent-item");
});
test("known but temporarily unlisted recipes stay eligible; an unknown recipe does not",()=>{
  const catalog={10:row("Known rare craft",5,25),11:row("Client-only item",5,99)};
  const args={catalog,character:{classId:5,level:52},statFocus:"4",budget:1000,
    depth:{9:[[50,20]]},crafts:[10,11].map(item_id=>({item_id,breakdown:[{item_id:9,qty:1}]})),
    availability:{items:{10:[100,"observed-pattern",1],11:[101,"",""]}}};
  assert.equal(gp.optimize(args).parts.find(x=>x.slot==="chest").id,10);
  assert.deepEqual(gp.unconfirmedCrafts(args),[11]);
  const failClosed=gp.optimize({...args,availability:null});
  assert.equal(failClosed.score,0);
  assert.deepEqual(gp.unconfirmedCrafts({...args,availability:null}),[11,10]);
  assert.throws(()=>gp.validateAvailability({version:1,build:"old",items:{}},"new"),/Invalid/);
});

test("current client hotfixes recover named missing rows, keeping existing verified stats",()=>{
  const catalog=loadRefreshedCatalog(), hotfix=require("./gear-hotfix.json");
  assert.equal(catalog[756][12][0],0);
  const patched=gp.applyHotfixSupplement(catalog,hotfix,"1.60.1.71619");
  assert.equal(Object.keys(hotfix.items).length,1191);
  assert.deepEqual(patched[756][9],{"1":7,"2":7});
  assert.equal(patched[756][11][3].toFixed(2),"19.84");
  assert.equal(patched[9536][9][4],4);
  assert.equal(patched[9605][9][4],6);
  assert.equal(patched[10020][9][4],58);
  assert.equal(patched[11923][9][4],124);
  assert.ok(patched[14249][12][7]&16);
  assert.equal(patched[14249][7],false);
  assert.throws(()=>gp.applyHotfixSupplement(catalog,hotfix,"old"),/Invalid/);
});

test("Armory suffix stats apply to the exact equipped slot, not the base catalog ID",()=>{
  const catalog=gp.applyHotfixSupplement(loadRefreshedCatalog(),require("./gear-hotfix.json"),"1.60.1.71619");
  const character={classId:5,level:52,equips:{chest:14249,legs:7469},
    evidence:{chest:{id:14249,name:"Lunar Vest of Healing",modified:true,armor:61,stats:[["SPELL_DAMAGE_DONE",15,false],["SPELL_HEALING_DONE",44,false]]},
    legs:{id:7469,name:"Regal Leggings of Healing",modified:true,armor:51,stats:[["SPELL_DAMAGE_DONE",13,false],["SPELL_HEALING_DONE",40,false]]}}};
  assert.equal(gp.equippedRow(catalog,character,"chest")[9][4],44);
  assert.equal(gp.equippedRow(catalog,character,"legs")[9][4],40);
  assert.equal(catalog[14249][9][4],undefined);
  assert.ok(gp.catalogTooltip(14249,gp.equippedRow(catalog,character,"chest")).lines.some(r=>r.left==="Equip: +44 Spell Healing"));
  assert.deepEqual(gp.unknownEquippedStats(catalog,character),[]);
  const p=gp.optimize({catalog,character,statFocus:"4",budget:0,useAH:false,useCraft:false,
    dungeonSources:{11841:[["Blackrock Depths","Fineous Darkvire"]]}});
  assert.equal(p.baseline,84);
  assert.equal(p.score,84); // Don't recommend +37 legs over actual +40 healing.
  assert.equal(p.unknown,0);
  const absent={...character,evidence:{}};
  assert.deepEqual(gp.unknownEquippedStats(catalog,absent),["chest","legs"]);
  const unknown=gp.optimize({catalog,character:absent,statFocus:"4",budget:0,useAH:false,useCraft:false,
    dungeonSources:{11841:[["Blackrock Depths","Fineous Darkvire"]]}});
  assert.equal(unknown.parts.find(p=>p.slot==="legs").mode,"Keep");
  assert.equal(unknown.unknown,2);
});

test("hotfix supplement adds named quest rewards only when their recovered base stats are supported",()=>{
  const supplement=require("./gear-hotfix.json");
  const catalog=gp.applyHotfixSupplement(loadRefreshedCatalog(),supplement,"1.60.1.71619");
  const base=gp.validateQuests(require("./gear-quests.json")),merged=gp.mergeHotfixQuests(base,supplement,catalog);
  assert.equal(Object.keys(merged.items).length,Object.keys(base.items).length+51);
  for(const id of Object.keys(supplement.questAdditions.items)){
    assert.equal(catalog[id][12][0],5);
    assert.equal(catalog[id][12][7]&8,0);
    assert.ok(merged.items[id][1].every(qid=>merged.quests[qid]));
  }
  const test=gp.bestSelectedPlan({catalog,character:{classId:5,level:52},statFocus:"4",budget:0,faction:1},
    {useAH:false,useCraft:false,questSources:merged});
  assert.ok(test.score>0);
});
