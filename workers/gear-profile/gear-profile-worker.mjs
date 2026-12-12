// Optional Cloudflare Worker. Do not put Blizzard credentials in the public website or this file.
const classes={1:1,2:2,3:3,4:4,5:5,7:7,8:8,9:9,11:11};
const slots={HEAD:"head",NECK:"neck",SHOULDER:"shoulder",BACK:"back",CHEST:"chest",WRIST:"wrist",HANDS:"hands",WAIST:"waist",LEGS:"legs",FEET:"feet",FINGER_1:"finger1",FINGER_2:"finger2",TRINKET_1:"trinket1",TRINKET_2:"trinket2",MAIN_HAND:"main_hand",OFF_HAND:"off_hand",RANGED:"ranged"};
// Only send fields needed to corroborate base gear stats. Do not forward raw profiles.
function equipmentEvidence(r){
  const inflates=["enchantments","sockets","bonus_list","bonus_lists","spells","set"];
  const modified=inflates.some(k=>Array.isArray(r[k])?r[k].length>0:Boolean(r[k]));
  const emptyOrArray=r.stats===undefined||Array.isArray(r.stats);
  const stats=emptyOrArray&&Array.isArray(r.stats)?r.stats.slice(0,40).map(s=>[
    typeof s?.type?.type==="string"?s.type.type.slice(0,48):"",
    Number.isInteger(s?.value)?s.value:null,Boolean(s?.is_negated)
  ]):[];
  const num=v=>Number.isInteger(v)?v:null;
  return {id:r.item.id,name:typeof r.name==="string"?r.name.slice(0,150):"",stats,
    modified:modified||!emptyOrArray||r.stats?.length>40,
    armor:num(r.armor?.value),min:num(r.weapon?.damage?.min_value),
    max:num(r.weapon?.damage?.max_value),speed:num(r.weapon?.attack_speed?.value)};
}
let tokenCache;
export default {async fetch(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = env.GEAR_ORIGIN || "https://kingnibbles.github.io";
  const reply=(data,status=200)=>Response.json(data,{status,headers:{"Access-Control-Allow-Origin":allowed,Vary:"Origin","Cache-Control":"no-store"}});
  const url=new URL(request.url);
  if(request.method!=="GET"||url.pathname!=="/profile")return reply({error:"Not found."},404);
  if(origin!==allowed)return reply({error:"Origin not allowed."},403);
  if(!env.BLIZZARD_CLIENT_ID||!env.BLIZZARD_CLIENT_SECRET||!env.PROFILE_RATE_LIMIT)return reply({error:"Name lookup is not configured."},503);
  const ip=request.headers.get("CF-Connecting-IP");
  if(!ip)return reply({error:"Name lookup is unavailable."},503);
  if(!(await env.PROFILE_RATE_LIMIT.limit({key:ip})).success)return reply({error:"Too many lookups. Try again in a minute."},429);
  const name=(url.searchParams.get("name")||"").normalize("NFC").trim();
  const region=url.searchParams.get("region");
  if(!/^[\p{L}]{2,24}\s+[\p{L}]{2,24}$/u.test(name)||!["us","eu"].includes(region))return reply({error:"Enter your character’s first name and surname and select US or EU."},400);
  const slug=encodeURIComponent(name.toLowerCase().replace(/\s+/g,"-"));
  const options={redirect:"error",signal:AbortSignal.timeout(8000)};
  let stage = "oauth-request";
  try {
    if(!tokenCache||tokenCache.key!==env.BLIZZARD_CLIENT_ID||tokenCache.until<=Date.now()){
      const token=await fetch("https://oauth.battle.net/token",{...options,method:"POST",headers:{Authorization:"Basic "+btoa(env.BLIZZARD_CLIENT_ID+":"+env.BLIZZARD_CLIENT_SECRET),"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=client_credentials"});
      if(!token.ok)return reply({error:token.status===400||token.status===401
        ? "Blizzard rejected the Worker’s API credentials. Check the Client ID and Client Secret in Cloudflare."
        : "Blizzard’s token service did not accept the request.",code:"blizzard-oauth",upstreamStatus:token.status},502);
      stage = "oauth-response";
      const json=await token.json();
      if(typeof json.access_token!=="string"||!Number.isFinite(Number(json.expires_in)))throw new Error("oauth payload");
      tokenCache={key:env.BLIZZARD_CLIENT_ID,value:json.access_token,until:Date.now()+Math.max(1,json.expires_in-60)*1000};
    }
    stage = "profile-request";
    const realm=`https://${region}.api.blizzard.com/profile/wow/character/${slug}`;
    const query=`?namespace=profile-forever-${region}&locale=${region==="us"?"en_US":"en_GB"}`;
    const auth={...options,headers:{Authorization:`Bearer ${tokenCache.value}`}};
    const [profile,gear]=await Promise.all([fetch(realm+query,auth),fetch(realm+"/equipment"+query,auth)]);
    if([profile,gear].some(r=>r.status===401))tokenCache=null;
    if(profile.status===404||gear.status===404)return reply({error:"Character not found. Check the region and both names. The Armory may not show characters below level 10 or changes before logout."},404);
    if(!profile.ok||!gear.ok)return reply({error:"Blizzard returned an error while loading this character.",code:"blizzard-profile",profileStatus:profile.status,equipmentStatus:gear.status},502);
    stage = "profile-response";
    const p=await profile.json(),e=await gear.json();
    const level=p.level,classId=classes[p.character_class?.id],equips={},evidence={};
    const includeEvidence=url.searchParams.get("stats")==="1";
    for(const r of e.equipped_items||[]){
      const slot=slots[r?.slot?.type],id=r?.item?.id;
      if(!slot||!Number.isSafeInteger(id)||id<=0)continue;
      equips[slot]=id;
      if(includeEvidence)evidence[slot]=equipmentEvidence(r);
    }
    if(!classId||!Number.isInteger(level)||level<1||level>60||!Object.keys(equips).length)throw new Error("profile shape");
    return reply({name:[p.name,p.surname].filter(Boolean).join(" ")||name,level,classId,equips,modified:0,...(includeEvidence?{evidence}: {})});
  }catch{return reply({error:"Blizzard’s character data is unavailable right now. You can still paste an equipped-gear export.",code:stage},502);}
}};
