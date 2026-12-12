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

const belt=(stats=[[5,9],[45,6]])=>({item:{id:251962,slot:6,class:4,subclass:1,quality:2,
  armor:27,level:36,bonding:1,icon:"inv_belt_04",stats},
  names:{items:{251962:"Violet Sash"}},text:{itemEffects:{}}});
const detail=(stats=[["INTELLECT",9,false],["SPELL_HEALING_DONE",6,false],["SPELL_DAMAGE_DONE",6,false]])=>({
  id:251962,name:"Violet Sash",armor:27,stats,modified:false
});
test("confirms matching Armory and Forever card stats for an equipped-only row",()=>{
  const v=gp.verifyEquippedCard(251962,"waist",belt(),detail());
  assert.equal(v.status,"verified");
  assert.equal(v.row[9][4],6);
  assert.equal(v.row[9][5],6);
  assert.match(gp.catalogTooltip(251962,v.row).source,/Armory/);
  const args={catalog:{251962:v.row},character:{level:40,classId:5,equips:{waist:251962}},statFocus:"4",budget:0};
  assert.equal(gp.optimize(args).baseline,6);
  const questSources=gp.validateQuests({version:1,quests:{1:["Quest",1,0,0,"Zone"]},items:{251962:[-1,[1]]}});
  assert.equal(gp.optimize({...args,character:{level:40,classId:5,equips:{}},questSources}).score,0);
});
test("doesn't verify missing or mismatched stats, modified variants, or opaque effects",()=>{
  assert.equal(gp.verifyEquippedCard(251962,"waist",belt(),detail([["INTELLECT",9,false]])).status,"limited");
  assert.equal(gp.verifyEquippedCard(251962,"waist",belt(),detail([["INTELLECT",10,false]])).status,"conflict");
  assert.equal(gp.verifyEquippedCard(251962,"waist",belt(),{...detail(),armor:26}).status,"conflict");
  assert.equal(gp.verifyEquippedCard(251962,"waist",belt(),{...detail(),modified:true}).status,"limited");
  assert.equal(gp.verifyEquippedCard(251962,"waist",belt(),null).status,"limited");
  const b=belt();b.text.itemEffects[251962]=[{trigger:"equip",text:"conditional"}];
  assert.equal(gp.verifyEquippedCard(251962,"waist",b,detail()).status,"limited");
});
test("only equips weapon stats if damage, speed and slot also match",()=>{
  const card={item:{id:2877,slot:17,class:2,subclass:8,quality:3,damage:[64,97],speed:2900,stats:[[6,15],[7,10]]},
    names:{items:{2877:"Combatant Claymore"}},text:{itemEffects:{}}};
  const a={id:2877,name:"Combatant Claymore",stats:[["SPIRIT",15,false],["STAMINA",10,false]],min:64,max:97,speed:2900};
  const v=gp.verifyEquippedCard(2877,"main_hand",card,a);
  assert.equal(v.status,"verified");
  assert.ok(gp.twoHanded(v.row));
  assert.equal(gp.verifyEquippedCard(2877,"main_hand",card,{...a,max:98}).status,"limited");
});
