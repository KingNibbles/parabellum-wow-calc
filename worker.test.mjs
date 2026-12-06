import {test} from "node:test";
import assert from "node:assert/strict";
import worker from "./gear-profile-worker.mjs";
test("name lookup routes to Blizzard using only server-held credentials",async()=>{
 const old=globalThis.fetch;
 const calls=[];
 globalThis.fetch=async(url,init)=>{
  calls.push([url,init]);
  if(url.startsWith("https://oauth.battle.net/"))return Response.json({access_token:"TEST_TOKEN",expires_in:3600});
  if(url.includes("/equipment?"))return Response.json({equipped_items:[{slot:{type:"HEAD"},item:{id:123}},{slot:{type:"RANGED"},item:{id:400}}]});
  return Response.json({name:"Example",surname:"Mage",character_class:{id:8},level:40});
 };
 const env={BLIZZARD_CLIENT_ID:"TEST_ID",BLIZZARD_CLIENT_SECRET:"TEST_SECRET",PROFILE_RATE_LIMIT:{limit:async()=>({success:true})}};
 const req=new Request("https://gear.example/profile?name=Example+Mage&region=us",{headers:{Origin:"https://kingnibbles.github.io","CF-Connecting-IP":"203.0.113.4"}});
 try{
  const r=await worker.fetch(req,env);
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{name:"Example Mage",level:40,classId:8,equips:{head:123,ranged:400},modified:0});
  assert.equal(calls.length,3);assert.match(calls[1][0],/profile-forever-us/);
  assert.equal((await worker.fetch(new Request(req.url),env)).status,403);
  assert.equal((await worker.fetch(req,{})).status,503);
 }finally{globalThis.fetch=old;}
});
