const {test}=require('node:test'),assert=require('node:assert/strict'),g=require('./gear-planner.js');
const char={name:'Example',classId:8,level:25,equips:{head:1,chest:2}};
const item=(name,type,n,opts={})=>[name,type,opts.armor||1,opts.level||1,-1,!!opts.unique,opts.set||0,true,'',{5:n},false];
test('plans a combination instead of buying just the strongest item',()=>{
 const catalog={1:item('Old hat',1,1),2:item('Old robe',5,1),3:item('Expensive hat',1,11),4:item('Affordable hat',1,8),5:item('Affordable robe',5,8),6:item('Too high level',1,100,{level:40})};
 const r=g.optimize({catalog,character:char,goal:'Spell damage',budget:10,depth:{3:[[10,1]],4:[[5,1]],5:[[5,1]],6:[[1,1]]}});
 assert.equal(r.cost,10);assert.equal(r.baseline,2);assert.equal(r.score,16);
 assert.deepEqual(r.parts.filter(x=>x.mode!=='Keep').map(x=>x.id),[4,5]);
});
test('does not spend the same cheap listing on two crafting recipes',()=>{
 const catalog={1:item('Old hat',1,1),2:item('Old robe',5,1),4:item('Crafted hat',1,8),5:item('Crafted robe',5,8)};
 const crafts=[4,5].map(id=>({item_id:id,avg_7d:10,breakdown:[{item_id:9,qty:1}]}));
 let r=g.optimize({catalog,character:char,goal:'Spell damage',budget:10,depth:{9:[[4,1],[12,2]]},crafts});
 assert.equal(r.cost,4);assert.equal(r.parts.filter(x=>x.mode!=='Keep').length,1);
 r=g.optimize({catalog,character:char,goal:'Spell damage',budget:10,depth:{9:[[4,1],[12,2]]},vendors:{9:6},crafts});
 assert.equal(r.cost,10);assert.equal(r.purchaseMap[9],2);
});
test('does not duplicate a unique ring or replace an equipped set piece',()=>{
 const c={...char,equips:{...char.equips,finger1:7}};
 const catalog={1:item('Set hat',1,1,{set:3}),2:item('Old robe',5,1),4:item('Upgrade hat',1,10),7:item('Unique ring',11,8,{unique:true})};
 const r=g.optimize({catalog,character:c,goal:'Spell damage',budget:10,depth:{4:[[1,1]],7:[[1,2]]}});
 assert.equal(r.cost,0);
});
test('parses equipped /simc items and ignores comment/bag rows',()=>{
 const r=g.parseSimc('mage="Example Name"\nlevel=25\n# neck=,id=777\nhead=,id=2569,enchants=1\n### Gear from Bags\nchest=,id=2599');
 assert.deepEqual(r.equips,{head:2569});assert.equal(r.classId,8);assert.equal(r.level,25);
 assert.throws(()=>g.parseSimc('some text'));
});
test('plans for a higher level without making those items wearable now',()=>{
 const catalog={1:item('Old hat',1,1),3:item('Later hat',1,9,{level:30}),4:item('Too high',1,20,{level:31})};
 const args={catalog,character:char,goal:'Spell damage',budget:10,depth:{3:[[2,1]],4:[[1,1]]}};
 assert.equal(g.optimize(args).parts[0].id,1);
 assert.equal(g.optimize({...args,targetLevel:30}).parts[0].id,3);
 assert.equal(g.eligible(catalog[3],char),false);
 assert.throws(()=>g.optimize({...args,targetLevel:24}),/Target level/);
});
test('manual level and class works with no gear import',()=>{
 const catalog={3:item('Cloth hat',1,5),4:item('Plate hat',1,30,{armor:4}),5:item('Unavailable robe',5,6)};
 const r=g.optimize({catalog,character:{classId:8,level:20},goal:'Spell damage',budget:6,depth:{3:[[6,1]],4:[[1,1]]}});
 assert.equal(r.parts[0].id,3);
 assert.equal(r.baseline,0);
 assert.equal(r.cost,6);
});
test('dungeon mode ranks documented armor/accessory drops without using market prices',()=>{
 const restricted=item('Boss robe',5,9,{level:30});restricted[7]=false;
 const catalog={2:item('Old robe',5,1),3:restricted,4:item('No known dungeon',5,100),5:item('Plate hat',1,30,{armor:4})};
 const opts={catalog,character:char,goal:'Spell damage',sources:{3:[['A dungeon','A boss']],5:[['A dungeon','A boss']]}};
 assert.deepEqual(g.dungeonPicks(opts),{});
 const drops=g.dungeonPicks({...opts,targetLevel:30});
 assert.deepEqual(Object.keys(drops),['5']);
 assert.equal(drops[5][0].id,3);
 assert.equal(drops[5][0].wearNow,false);
});
const weapon=(name, wt, hand, dps, opts={})=>[name,opts.ranged?14:13,0,opts.level||1,-1,!!opts.unique,0,true,'',opts.stats||{},!!opts.special,[wt,hand,opts.ranged||0,dps,2]];
const equippedFighter={classId:1,level:30,equips:{main_hand:21,off_hand:22}};
const withWeapons={21:weapon('Old sword',9,2,12),22:weapon('Old off hand',9,2,10),23:weapon('Two hander',9,4,30),24:weapon('New sword',9,2,24),25:weapon('Better offhand',2,2,20)};
test('two-hander is compared against both hands and clears the old off hand',()=>{
 const r=g.optimize({catalog:withWeapons,character:equippedFighter,goal:'Strength damage',budget:10,depth:{23:[[10,1]]}});
 const main=r.parts.find(p=>p.slot==='main_hand'),off=r.parts.find(p=>p.slot==='off_hand');
 assert.equal(main.id,23);assert.equal(off.id,0);assert.equal(off.mode,'Unequip');
 assert.deepEqual(r.purchaseMap,{23:1});
});
test('does not recommend two-handers and off-hands together or spend a listing twice',()=>{
 const catalog={...withWeapons,26:weapon('Fancy one hand',9,2,45)};
 const r=g.optimize({catalog,character:equippedFighter,goal:'Strength damage',budget:10,depth:{26:[[4,1]],25:[[6,1]],23:[[8,1]]}});
 assert.equal(r.parts.find(p=>p.slot==='main_hand').id,26);
 assert.equal(r.parts.find(p=>p.slot==='off_hand').id,25);
 assert.deepEqual(r.purchaseMap,{25:1,26:1});
});
test('keeps both hand slots when an equipped weapon is unknown',()=>{
 const char={...equippedFighter,equips:{...equippedFighter.equips,off_hand:800000}};
 const r=g.optimize({catalog:withWeapons,character:char,goal:'Strength damage',budget:10,depth:{23:[[10,1]]}});
 assert.equal(r.parts.find(p=>p.slot==='off_hand').id,800000);
 assert.equal(r.parts.find(p=>p.slot==='main_hand').id,21);
});
test('class restrictions cover wands, shields, two-handers and early dual wield',()=>{
 const wand=weapon('Wand',0,0,30,{ranged:5}),shield=weapon('Shield',7,3,0),sword=withWeapons[24];
 assert(g.slotEligible(wand,{classId:5,level:20},'ranged'));
 assert(!g.slotEligible(wand,{classId:3,level:20},'ranged'));
 assert(!g.slotEligible(shield,{classId:5,level:20},'off_hand'));
 assert(!g.slotEligible(withWeapons[23],{classId:4,level:45},'main_hand'));
 assert(!g.slotEligible(sword,{classId:7,level:40},'off_hand'));
 assert(!g.slotEligible(sword,{classId:1,level:19},'off_hand'));
});
test('dungeon weapon results include a two-hander only if the swap improves on both hands',()=>{
 const catalog={...withWeapons,27:weapon('Marginal two hander',9,4,14)};
 const r=g.dungeonPicks({catalog,sources:{23:[['Dungeon','Boss']],27:[['Dungeon','Boss']]},character:equippedFighter,goal:'Strength damage'});
 assert.deepEqual(r[13].map(x=>[x.id,x.clearsOffHand]),[[23,true]]);
});
test('Spell Healing focus prefers flat healing over spell damage and mana',()=>{
 const char={classId:5,level:40,equips:{}};
 const first=item('Damage and mana robe',5,30);first[9]={5:30,31:18,4:4};
 const second=item('Healing robe',5,1);second[9]={4:25};
 const catalog={90:first,91:second};
 const args={catalog,character:char,goal:'Spell damage',budget:10,depth:{90:[[5,1]],91:[[5,1]]}};
 assert.equal(g.optimize(args).parts.find(p=>p.slot==='chest').id,90);
 const ranked=g.optimize({...args,statFocus:'4'});
 assert.equal(ranked.parts.find(p=>p.slot==='chest').id,91);
 assert.equal(ranked.score,25);
 assert.deepEqual(g.dungeonPicks({...args,statFocus:'4',sources:{90:[['A','X']],91:[['A','Y']]}})[5].map(r=>r.id),[91,90]);
});
test('focus options are class-aware and school damage includes generic spell damage',()=>{
 const mage={classId:8,level:40,equips:{}};
 assert(!g.focusOptions(1,'Arms').some(([key])=>key==='4'||key==='5'));
 assert(g.focusOptions(5,'Holy').some(([key])=>key==='4'));
 const first=item('Frost head',1,1);first[9]={5:10,8:15};
 const second=item('General head',1,22);second[9]={5:22};
 const args={catalog:{90:first,91:second},character:mage,goal:'Spell damage',budget:10,depth:{90:[[5,1]],91:[[5,1]]}};
 assert.equal(g.optimize({...args,statFocus:'8'}).parts[0].id,90);
 assert.throws(()=>g.optimize({...args,statFocus:'4'}),/fits your character/);
});
