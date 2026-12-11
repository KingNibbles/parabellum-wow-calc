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
  crafts:[{item_id:3,breakdown:[{item_id:9,qty:4}]}]};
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
test("verified Forever mace tooltip shows the same fixed healing and spell damage used in scoring",()=>{
  const mace=require("./gear-weapons.json").catalog[7721];
  const tip=gp.verifiedTooltip(7721,mace);
  assert.equal(tip.source,"Verified Forever base item");
  assert.equal(tip.sellPrice,18003);
  const lines=tip.lines.map(x=>x.left).join("\n");
  assert.match(lines,/37 - 70 Damage/);
  assert.match(lines,/healing by up to 94 and spell damage by up to 31/);
  assert.doesNotMatch(lines,/56 - 105/);
  const result=gp.optimize({catalog:{7721:mace},character:{classId:5,level:40,equips:{main_hand:7721}},goal:"Healing",statFocus:"4",budget:0,useCraft:false,useAH:false});
  assert.equal(result.baseline,94);
  assert.equal(gp.verifiedTooltip(1,mace),null);
});
