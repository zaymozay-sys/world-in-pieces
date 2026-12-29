'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {duel,spells}=require('./battle-lab.cjs');
const {hero,rules}=require('./nation-balance.cjs');
const {coreConfig}=require('./hm-authoritative-card.cjs');
function series(a,b,seeds,options={rules}){
 const row={wins:0,loss:0,limits:0,over:0,actions:0,heal:0,casts:[0,0]};
 for(const seed of seeds)for(const first of ['left','right']){
   const r=duel(a,b,seed,first,{...options,observe:({events})=>{
     for(const e of events){
       if(e.kind==='heal')row.heal+=e.amount;
       if(e.kind==='spell')row.casts[Number(e.side==='right')]++;
     }
   }});
   row.actions+=r.actions;
   if(r.actions>400)row.over++;
   if(r.winner==='limit')row.limits++;
   else if(r.winner==='left')row.wins++;
   else row.loss++;
 }
 return row;
}
const fields=(t,n)=>Array.from({length:n},(_,i)=>Math.imul(100*t+i+1,2654435761)>>>0);
function magic(){
 const list=Object.keys(spells),rows=[];
 for(const [i,a] of list.entries()){
   for(const b of list.slice(i+1)){
     rows.push({a:spells[a],b:spells[b],...series(hero('human',9,{spell:a}),hero('human',9,{spell:b}),fields(9,8))});
   }
 }
 return rows;
}
// Compile an isolated copy with explicit experiment parameters. Never write to the engine.
function experiment({poison=1,venom=15,wind=15,rain=1}={}){
 const threshold=f=>f.faction==='lizard'?venom:f.faction==='elf'?wind:15;
 const path=require.resolve('./hm-authoritative-battle.cjs');
 let src=fs.readFileSync(path,'utf8');
 function patch(before,after,count=1){
   assert.equal(src.split(before).length,count+1,before);
   src=src.replaceAll(before,after);
 }
 patch('Math.min(B.faction.charge,','Math.min(threshold(f),',2);
 patch('old.charge<B.faction.charge','old.charge<threshold(old)');
 patch('const amount=c.rainHeal(f,sum);','const amount=Math.round(c.rainHeal(f,sum)*rain);');
 patch('events.push({kind:\'venom\',side,target:other(side),damage:poison.dmg',`
   const layer=poison.layers.at(-1),extra=layer.firstBonus||0;
   layer.firstBonus=Math.round(extra*factor);
   layer.dmg=Math.round((layer.dmg-extra)*factor)+layer.firstBonus;
   poison.dmg=poison.layers.reduce((s,l)=>s+l.dmg,0);
   events.push({kind:'venom',side,target:other(side),damage:poison.dmg`);
 const mod={exports:{}};
 require('node:vm').compileFunction(src,['module','require','threshold','factor','rain'],{filename:path})(mod,require,threshold,poison,rain);
 const candidate=mod.exports.createBattleRules({...coreConfig(),itemsEnabled:true,elixirDuration:'legacy',ruleId:'hm-tactical-offline-progress-1',spellsEnabled:true,factionsEnabled:true,penaltiesEnabled:true,tactical:'progress'});
 return {rules:candidate,threshold};
}
const variants=[
 ['Действующие',{}],['Яд −10%',{poison:.9}],['Яд −20%',{poison:.8}],['Яд −30%',{poison:.7}],
 ['Яд за 18',{venom:18}],['Яд за 21',{venom:21}],['Ветер за 12',{wind:12}],['Ветер за 9',{wind:9}],
 ['А · яд −20%, заряд 18, ветер 12',{poison:.8,venom:18,wind:12}],
 ['Б · яд −30%, заряд 21, ветер 9',{poison:.7,venom:21,wind:9}]
];
function nations(){
 return variants.map(([name,v],i)=>{
   const policy=i?experiment(v):{rules};
   const rows=[2,5,9].map(t=>series(hero('elf',t),hero('lizard',t),fields(t,8),policy));
   return {name,rows};
 });
}
function league(){
 const ids=['human','dwarf','elf','lizard'];
 return [0,8,9].map(i=>{
   const [name,v]=variants[i],policy=i?experiment(v):{rules};
   const rows=[];
   for(const [j,a] of ids.entries())for(const b of ids.slice(j+1)){
     const matches=[2,5,9].map(t=>series(hero(a,t),hero(b,t),fields(t,12).slice(8),policy));
     const total=k=>matches.reduce((s,r)=>s+r[k],0);
     rows.push({a,b,wins:total('wins'),loss:total('loss'),limits:total('limits')});
   }
   return {name,rows};
 });
}
function novice(){
 const rows=[];
 for(const t of [1,2])for(const spell of [null,'heal']){
   const a=hero('human',t,{spell}),b=hero('human',t,spell?{spell:'strike'}:{});
   for(const [armor,rain] of [[1,1],[.75,1],[.5,1],...(spell?[[1,.75],[1,.5],[.75,.75]]:[])]){
     const change=x=>{
       const p=structuredClone(x);
       p.card.stats.defense=Math.round(p.card.stats.defense*armor);
       return p;
     };
     const policy=rain===1?{rules}:experiment({rain});
     const result=series(change(a),change(b),fields(t,8),{...policy,limit:800});
     rows.push({t,spell,armor,rain,...result});
   }
 }
 return rows;
}
module.exports={series,magic,experiment,nations,novice,league};
function prices(src){
 const {nativeGear:G,nativeHero:H,nativeFactions:F}=require('./hm-authoritative-card.cjs');
 const tiers=JSON.parse(src.match(/^const nationsData=(.*);$/m)[1]);
 const factors=[1,.9,.75,.5];
 const rows=tiers.map(t=>{
   const costs=Object.entries(G.CONSUMABLES).filter(([k,c])=>k!=='luck'&&!c.alchemy&&k.startsWith('scroll')).map(([k,c])=>{
     const price=Math.round(G.bulkPrice(H.battleConsumablePrice(c.price,t.level),1)*F.perk('human','shop'));
     if(k==='scroll')assert.equal(price,t.scroll);
     return {name:c.name,values:factors.map(v=>Math.max(1,Math.round(price*v)))};
   });
   const [none,scroll]=t.rows.filter(r=>r.group==='cost');
   const result=(r,fee)=>{
     const wins=r.scores.reduce((x,y)=>x+y);
     return {wins,limits:r.limits,sum:(16-wins-r.limits)*t.repair+fee*r.used};
   };
   return {level:t.level,costs,totals:[result(none,0),...factors.map(v=>result(scroll,Math.max(1,Math.round(t.scroll*v))))]};
 });
 return rows;
}
function write({magic,nations,novice,league},check=false){
 const file='ops/hm005/admin.js',src=fs.readFileSync(file,'utf8');
 assert.equal(league.length,3);assert.equal(magic.length,78);assert.equal(nations.length,10);assert.equal(novice.length,18);
 const data={magic,nations,novice,league,prices:prices(src)};
 const out=src.replace(/^const trialData=.*$/m,()=> 'const trialData='+JSON.stringify(data)+';');
 assert.ok(out.includes('const trialData={'));
 if(check)assert.ok(src===out,'Stale report');
 else fs.writeFileSync(file,out);
}
module.exports.write=write;
if(require.main===module){
 const tasks={magic,nations,novice,league};
 if(process.argv[2]==='--worker'){
   const key=process.argv[3];
   assert.ok(Object.hasOwn(tasks,key));
   console.log(JSON.stringify(tasks[key]()));
 }else{
   const exec=require('node:util').promisify(require('node:child_process').execFile);
   Promise.all(Object.keys(tasks).map(async k=>[k,JSON.parse((await exec(process.execPath,[__filename,'--worker',k])).stdout)]))
    .then(rows=>write(Object.fromEntries(rows),process.argv.includes('--check')))
    .catch(e=>{console.error(e);process.exitCode=1});
 }
}
