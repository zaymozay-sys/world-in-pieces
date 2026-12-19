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
 const details=await request('a','GET',null,{'x-hm-loadout':'1'});
 assert.equal(details.status,200);
 assert.ok(details.body.loadout.catalog.length);
 assert.ok(details.body.loadout.items.length);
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

test('server loadout, sale and spend rules',()=>{
 const {apply}=require('../server/accounts/hm-hero-actions.cjs');
 for(const faction of ['human','elf','dwarf','lizard']){
  const hero=createHero({name:'Игрок',gender:'f',faction});
  const slot=Object.keys(hero.loadout).find(k=>hero.loadout[k]);
  const uid=hero.loadout[slot];
  const change=(p,kind,value=uid)=>apply(p,{kind,value});
  assert.throws(()=>change(hero,'sell'));
  const bag=change(hero,'unequip',slot);
  assert.equal(change(bag,'equip').loadout[slot],uid);
  assert.throws(()=>change(change(bag,'favorite'),'sell'));
  const sold=change(bag,'sell');assert(sold.coins>=500);assert.equal(sold.items.length,5);
  assert.throws(()=>change(sold,'sell'));assert.throws(()=>change(hero,'coins'));
  assert.throws(()=>change(hero,'spell','unknown'));
  assert.equal(change(hero,'spell','heal').spells.length,3);
  assert.throws(()=>change(hero,'repair'));
  const damaged=structuredClone(hero);damaged.items.find(x=>x.uid===uid).dur=1;
  assert(change(damaged,'repair').coins<500);
  damaged.coins=0;assert.throws(()=>change(damaged,'repair'));
 }
});

test('catalog, ammo and potion prices come from native server rules',()=>{
 const {apply}=require('../server/accounts/hm-hero-actions.cjs');
 const {nativeGear:G,nativeAmmo:A,nativeFactions:F}=require('../tools/hm-authoritative-card.cjs');
 for(const faction of ['human','elf','dwarf','lizard']){
  const h=createHero({name:'Алиса',gender:'f',faction});
  const [it]=G.itemsFor(faction).filter(x=>x.rarity!=='epic'&&G.item(x.id).price<400);
  const buy=value=>apply(h,{kind:'buy',value});
  const next=buy(it.id+':1');assert.equal(next.items.length,7);
  assert.equal(next.coins,500-Math.round(G.item(it.id).price*F.perk(faction,'shop')));
  assert.throws(()=>buy(it.id+':10'));assert.throws(()=>buy('unknown:1'));
  const value=A.forFaction(faction);
  assert.equal(apply(h,{kind:'ammo',value}).ammo[value],A.PACK+1);
  assert.equal(Object.values(apply(h,{kind:'consumable',value:'potion'}).elixirs.bag)[0],1);
  assert.throws(()=>apply({...h,coins:0},{kind:'consumable',value:'scroll'}));
 }
});


test('PvE persistence, forged move rejection, one-time quest reward',()=>{
 const {apply}=require('../server/accounts/hm-hero-actions.cjs');
 const {info}=require('../server/accounts/hm-pve.cjs');
 let p=require('../server/accounts/hm-hero-model.cjs').createHero({name:'Test',faction:'human',gender:'m'});
 const doIt=(kind,value)=>{p=JSON.parse(JSON.stringify(apply(p,{kind,value})))};
 doIt('accept','first-blood');
 assert.throws(()=>doIt('claim','first-blood'));
 assert.throws(()=>doIt('hunt','dragon'));
 doIt('hunt','rat');
 assert.throws(()=>doIt('move','0:35'));
 if(p.pve){doIt('move',info(p).moves[0]);if(p.pve)doIt('retreat','yes')}
 p.wins=1;const before=p.coins;
 doIt('claim','first-blood');assert.equal(p.coins,before+60);
 assert.throws(()=>doIt('claim','first-blood'));
});
