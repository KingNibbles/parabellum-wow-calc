const test=require("node:test");
const assert=require("node:assert/strict");
const gp=require("./gear-planner.js");

test("verified cape and sash show Forever stats and count towards the equipped baseline",()=>{
  const catalog=gp.withObservedEquipped({},"1.60.1.71346");
  const equips={back:9605,waist:251962};
  const character={classId:5,level:40,equips};
  assert.equal(gp.catalogTooltip(9605,catalog[9605]).name,"Repairman's Cape");
  assert.equal(gp.catalogTooltip(251962,catalog[251962]).name,"Violet Sash");
  assert.equal(gp.optimize({catalog,character,statFocus:"4",budget:0}).baseline,12);
  assert.equal(gp.optimize({catalog,character,statFocus:"5",budget:0}).baseline,8);
  assert.equal(gp.optimize({catalog,character,statFocus:"4",budget:0}).unknown,0);
  assert.deepEqual(gp.missingEquipped(catalog,equips),[]);
  assert.equal(gp.optimize({catalog,character:{...character,equips:{}},statFocus:"4",budget:0,
    dungeonSources:{9605:[["Dungeon","Boss"]],251962:[["Dungeon","Boss"]]}}).score,0);
});
test("catalog-wide lookup selects absent and unaudited equipment only",()=>{
  const catalog=gp.withObservedEquipped({10:["Unverified older record"]},"1.60.1.71346");
  assert.deepEqual(gp.missingEquipped(catalog,{back:9605,waist:10,head:5555,ranged:5555,foo:42}),[
    {slot:"head",id:5555},{slot:"waist",id:10},{slot:"ranged",id:5555}
  ]);
});
test("reference cards resolve display identity without converting guessed stats to verified stats",()=>{
  const card={item:{id:5555,slot:16,icon:"inv_misc_cape_06",quality:2,stats:[[41,99]]},
    names:{items:{5555:"Test Cape"}}};
  assert.deepEqual(gp.equippedCardIdentity(5555,"back",card),{name:"Test Cape",quality:2,
    icon:"inv_misc_cape_06",href:"https://warcraftforever.com/items/5555"});
  assert.equal(gp.equippedCardIdentity(5554,"back",card),null);
  assert.equal(gp.equippedCardIdentity(5555,"waist",card),null);
  assert.equal(gp.equippedCardIdentity(5555,"back",{...card,names:{items:{5555:"\n"}}}),null);
  assert.equal(gp.equippedCardIdentity(5555,"back",{...card,item:{...card.item,icon:"https://evil.test/a"}}).icon,"");
  assert.equal(gp.optimize({catalog:{},character:{level:40,classId:5,equips:{back:5555}},statFocus:"4",budget:0}).unknown,1);
});
