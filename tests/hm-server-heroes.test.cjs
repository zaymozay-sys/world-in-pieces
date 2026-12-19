'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHero,battleProfile}=require('../server/accounts/hm-hero-model.cjs');
const {openHeroStore}=require('../server/accounts/hm-hero-store.cjs');
const {createHeroHandler}=require('../server/accounts/hm-hero-http.cjs');
test('native starter values and cards for all four factions',()=>{
 for(const [faction,ammo] of Object.entries({human:'bolt',dwarf:'bomb',elf:'moonarrow',lizard:'dart'})){
  const profile=createHero({name:'Герой',faction,gender:'f'});
  assert.equal(profile.xp,0);assert.equal(profile.coins,500);assert.equal(profile.items.length,6);
  assert.deepEqual(profile.ammo,{[ammo]:5});assert.equal(battleProfile(profile).level,1);
  assert.deepEqual(battleProfile(profile).spells,['lightning','temper','heal','fire']);
 }
});
test('forged progress and invalid identity fields rejected',()=>{
 const base={name:'Герой',faction:'human',gender:'m'};
 for(const extra of [{xp:10000},{coins:999999},{items:[]},{account:'other'},{faction:'other'},{name:'<script>'}]){
  assert.throws(()=>createHero({...base,...extra}),/invalid-hero/);
 }
});
test('store contract, concurrent creation, account isolation, API authorization (mock database)',async()=>{
 const rows=new Map(),pool={async query(sql,args=[]){
  if(sql.startsWith('SELECT current_database'))return {rows:[{db:'hm_qa_test',role:'hm_qa_test',table_name:'characters'}]};
  if(sql.startsWith('SELECT '))return {rows:rows.has(args[0])?[structuredClone(rows.get(args[0]))]:[]};
  if(sql.startsWith('INSERT ')){
   if(rows.has(args[0]))return {rows:[]};
   const row={revision:'1',profile:JSON.parse(args[1])};rows.set(args[0],row);return {rows:[structuredClone(row)]};
  }throw Error('unexpected SQL');
 }};
 const store=await openHeroStore(pool),origin='https://wipgame.ru';
 const handle=createHeroHandler({store,origin,identify:async t=>t[0]});
 const request=(id,method,input,headers={})=>handle({method,path:'/qa/hm/hero',headers:{origin,cookie:'__Host-wip='+id.repeat(64),'content-type':'application/json',...headers},raw:JSON.stringify(input)});
 const input={name:'Герой',faction:'human',gender:'m'};
 assert.equal((await request('a','GET',null)).body.character,null);
 const results=await Promise.all([request('a','POST',input),request('a','POST',input)]);
 assert.deepEqual(results.map(x=>x.status).sort(),[200,201]);
 assert.deepEqual(results[0].body.character.profile,results[1].body.character.profile);
 assert.equal((await request('a','POST',{...input,gender:'f'})).status,409);
 assert.equal((await request('b','GET',null)).body.character,null);
 assert.equal((await request('b','POST',{...input,xp:100})).status,400);
 assert.equal((await request('b','POST',input,{origin:'https://example.org'})).status,403);
 assert.equal((await request('b','POST',input,{cookie:''})).status,401);
 assert.equal((await store.loadTrustedProfile('a')).level,1);
 assert.equal(await store.loadTrustedProfile('b'),null);
});
