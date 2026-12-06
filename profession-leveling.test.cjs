'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chance,price,plan}=require('./profession-leveling.js');
test('recipe colors & input validation',()=>{
 assert.equal(chance(19,20,40),1);
 assert.equal(chance(30,20,40),.5);
 assert.equal(chance(40,20,40),0);
 assert.throws(()=>plan([],75,75),RangeError);
});
test('quotes use depth before cheaper vendor and show missing stock',()=>{
 assert.deepEqual(price({1:[[2,2],[12,20]]},{1:10},1,5),{cost:34,ah:2,vendor:3,missing:0});
 assert.deepEqual(price({1:[[2,2]]},{},1,3),{cost:4,ah:2,vendor:0,missing:1});
});
test('reuses earlier outputs and prices a pattern once',()=>{
 const profiles=[[1,'Bolt',1,3,3,1,22,1,[[11,2]],0,false],[2,'Vest',3,6,6,1,0,0,[[22,1]],33,false]];
 const d={11:[[5,1],[9,3]],22:[[50,10]],33:[[42,1]]};
 const x=plan(profiles,1,5,d,{}, {patterns:true});
 assert.equal(x.cost,74);assert.equal(x.reached,5);
 assert.equal(x.totalCrafts,4);assert.equal(x.materials.some(r=>r.id===22),false);
 assert.equal(x.materials.find(r=>r.id===33).quantity,1);
 assert.equal(plan(profiles,1,5,d,{},{}).reached,3);
});
test('uses owned material once across multiple steps and does not charge for it',()=>{
 const rows=[[1,'Bolt',1,3,3,1,22,1,[[11,2]],0,false],
   [2,'Vest',3,6,6,1,0,0,[[11,1],[22,1]],0,false]];
 const depth={11:[[5,1],[9,3]]};
 const owned={11:4};
 const x=plan(rows,1,5,depth,{}, {owned});
 assert.equal(x.reached,5);assert.equal(x.cost,14);
 assert.deepEqual(x.ownedUsed,{11:4});
 assert.deepEqual(x.materials,[{id:11,quantity:2,cost:14,ah:2,vendor:0,missing:0}]);
 assert.deepEqual(owned,{11:4});
});
test('can complete with only bag stock and an owned pattern even without auction listings',()=>{
 const rows=[[2,'Vest',3,6,6,1,0,0,[[22,1]],33,false]];
 const x=plan(rows,3,5,{}, {}, {patterns:true,owned:{22:2,33:1}});
 assert.equal(x.complete,true);assert.equal(x.cost,0);
 assert.deepEqual(x.materials,[]);
 assert.deepEqual(x.ownedUsed,{22:2,33:1});
});
test('ignores invalid saved counts',()=>{
 const rows=[[1,'Bolt',1,3,3,1,22,1,[[11,2]],0,false]];
 assert.equal(plan(rows,1,2,{}, {}, {owned:{11:-2}}).complete,false);
 assert.equal(plan(rows,1,2,{}, {}, {owned:{11:2.5}}).complete,false);
});
