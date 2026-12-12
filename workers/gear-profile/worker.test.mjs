import test from "node:test";
import assert from "node:assert/strict";
import worker from "./gear-profile-worker.mjs";
test("preserves the old contract and adds only sanitized spell/item evidence by request",async()=>{
  const f=globalThis.fetch;
  const env={BLIZZARD_CLIENT_ID:"UNITTEST",BLIZZARD_CLIENT_SECRET:"TESTONLY",PROFILE_RATE_LIMIT:{limit:async()=>({success:true})}};
  const hit=[];
  globalThis.fetch=async url=>{
    hit.push(url);
    if(url.includes("/token"))return Response.json({access_token:"FAKE",expires_in:3600});
    if(url.includes("/equipment?"))return Response.json({equipped_items:[
      {name:"Violet Sash",slot:{type:"WAIST"},item:{id:251962,key:{href:"https://unused.example"}},
       stats:[{type:{type:"SPELL_POWER"},value:6}],armor:{value:27}},
      {name:"Test Boots",slot:{type:"FEET"},item:{id:22},enchantments:[{}]},
      {name:"Test Sword",slot:{type:"MAIN_HAND"},item:{id:42},weapon:{damage:{min_value:10,max_value:20},attack_speed:{value:2100}}},
      {slot:{type:"SHIRT"},item:{id:10}}
    ]});
    return Response.json({name:"Example",surname:"Priest",character_class:{id:5},level:40});
  };
  function req(flag){return new Request("https://profile.test/profile?name=Example+Priest&region=us"+flag,{headers:{
    Origin:"https://kingnibbles.github.io","CF-Connecting-IP":"203.0.113.55"
  }})}
  try{
    const plain=await worker.fetch(req(""),env);
    assert.equal(plain.status,200);
    assert.equal((await plain.json()).evidence,undefined);
    const richer=await worker.fetch(req("&stats=1"),env);
    const data=await richer.json();
    assert.equal(richer.status,200);
    assert.deepEqual(data.equips,{waist:251962,feet:22,main_hand:42});
    assert.deepEqual(data.evidence.waist.stats,[["SPELL_POWER",6,false]]);
    assert.equal(data.evidence.waist.armor,27);
    assert.equal(data.evidence.feet.modified,true);
    assert.equal(data.evidence.main_hand.speed,2100);
    assert.equal(JSON.stringify(data).includes("unused.example"),false);
    assert.equal(hit.length,5);
  }finally{globalThis.fetch=f;}
});
