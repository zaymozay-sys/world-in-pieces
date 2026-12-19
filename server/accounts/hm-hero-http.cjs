'use strict';
// Same identity cookie, origin and size contract as the existing arena API.
function createHeroHandler({store,identify,origin}){
 if(!store||typeof identify!=='function')throw Error('configuration');
 const reply=(status,body)=>{
  if(body.character?.profile?.pve){body=structuredClone(body);delete body.character.profile.pve}
  return {status,body};
 };
 return async function request({method,path,headers={},raw=''}){
  if(!['/qa/hm/hero','/qa/hm/campaign'].includes(path)||!['GET','POST'].includes(method))return reply(404,{reason:'route'});
  if((headers.origin&&headers.origin!==origin)||(method==='POST'&&headers.origin!==origin))return reply(403,{reason:'origin'});
  if(method==='POST'&&headers['content-type']?.split(';')[0]!=='application/json')return reply(415,{reason:'content-type'});
  const cookies=(typeof headers.cookie==='string'?headers.cookie:'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-wip='));
  const token=cookies.length===1?cookies[0].slice(11):null;
  if(!token||! /^[a-f0-9]{64}$/.test(token))return reply(401,{reason:'unauthorized'});
  try{
   const account=await identify(token,'hm');
   if(typeof account!=='string'||! /^[A-Za-z0-9_-]{1,80}$/.test(account))return reply(401,{reason:'unauthorized'});
   if(path==='/qa/hm/campaign'){
    if(method==='GET')return reply(200,{account,save:await store.campaign(account)});
    if(typeof raw!=='string'||Buffer.byteLength(raw)>1048576)return reply(413,{reason:'size'});
    let data;try{data=JSON.parse(raw)}catch{return reply(400,{reason:'json'})}
    if(!data)return reply(400,{reason:'invalid-action'});
    if(data.account!==undefined&&data.account!==account)return reply(409,{reason:'account-changed'});
    return reply(200,await store.campaign(account,data));
   }
   if(method==='GET'){
    const character=await store.load(account);
    if(character&&headers['x-hm-loadout']==='1'){
     const {nativeGear:G,nativeHero:H,nativeFactions:F,coreConfig}=require('../../tools/hm-authoritative-card.cjs');
     const p=character.profile,card=require('./hm-hero-model.cjs').battleProfile(p);
     const level=card.level,top=H.shopGearTier(level),catalog=[];
     for(const x of G.itemsFor(p.faction))if(x.rarity!=='epic')for(let tier=1;tier<=top;tier++){
      const it=G.item({id:x.id,tier});
      catalog.push({value:x.id+':'+tier,name:it.name,tier,price:Math.round(it.price*F.perk(p.faction,'shop'))});
     }
     const items=p.items.map(e=>{
      const it=G.item(e),d=G.durOf(e);
      return {uid:e.uid,name:it.name,tier:it.tier,repair:d.cur<d.max?G.repairCost(e,d.max-d.cur):0};
     });
     const unlocked=['lightning',...Object.entries(coreConfig().balance.spellUnlock).filter(([,at])=>level>=at).map(([k])=>k)];
     return reply(200,{character,loadout:{world:require("./hm-pve.cjs").info(p),items,catalog,level,unlocked,spells:card.spells}});
    }
    return reply(200,{character});
   }
   if(typeof raw!=='string'||Buffer.byteLength(raw)>2048)return reply(413,{reason:'size'});
   let input;try{input=JSON.parse(raw);}catch{return reply(400,{reason:'json'});}
   if(input&&Object.hasOwn(input,'kind'))return reply(200,await store.action(account,input));
   const result=await store.create(account,input);
   return reply(result.created?201:200,result);
  }catch(e){
   if(['hero-busy','no-hero','stale-revision','request-conflict'].includes(e.message))return reply(409,{reason:e.message});
   if(['invalid-hero','invalid-action'].includes(e.message))return reply(400,{reason:e.message});
   if(e.message==='hero-exists')return reply(409,{reason:e.message});
   return reply(503,{reason:'unavailable'});
  }
 };
}
module.exports={createHeroHandler};

