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
 const crafts=[4,5].map(id=>({item_id:id,breakdown:[{item_id:9,qty:1}]}));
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
