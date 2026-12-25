// Actual browser Profile: exhaustive quest reward and persistence audit.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {launch}=require('../tools/browser');
const target=new URL(process.env.WIP_URL||pathToFileURL(path.join(__dirname,'..','index.html')).href);
// Use the same canonical URL from first navigation through reload. No #dev jump or history rewrite.
target.hash='';const url=target.href;
(async()=>{
 const b=await launch();
 try{
  const p=await b.newPage({locale:'ru-RU'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url,{waitUntil:'load'});
  await p.waitForFunction(()=>typeof Profile!=='undefined'&&typeof Quests!=='undefined'&&typeof MapView!=='undefined'&&typeof chooseFaction==='function');
  const fixture=await p.evaluate(()=>{
   // A fresh Playwright context, never the player's saved profile. Keep synthetic claims in memory until the deliberate save below.
   Profile.sandbox(true);
   if(Tutorial.active)Tutorial.finish(false);
   Object.assign(Profile.data,{name:'Тест заданий',gender:'male',tutorial:{done:true,step:null}});
   chooseFaction('dwarf');
   Screens.close();document.getElementById('splash')?.remove();
   return {sandbox:Profile.isSandbox(),faction:Profile.data.faction,url:location.href};
  });
  assert.equal(fixture.sandbox,true);assert.equal(fixture.faction,'dwarf');assert.equal(fixture.url,url);
  const result=await p.evaluate(()=>{
   const check=(x,msg)=>{if(!x)throw Error(msg);};
   const rows=[];
   for(const level of [1,100]){
    const d=Profile.data;
    d.xp=Hero.totalFor(level);
    d.wins=25;
    d.coins=100000;
    d.quests={};d.accepted={};
    d.bestiary=Object.fromEntries(Bestiary.ORDER.slice(0,15).concat(['captain','glowmaw','coralhulk','stormray','tidecaller','thornback']).map(k=>[k,{wins:1,tier:1}]));
    d.seen=Object.fromEntries(Object.keys(d.bestiary).map(k=>[k,1]));
    d.resources=Object.fromEntries(Object.keys(Bestiary.RESOURCES).slice(0,6).map(k=>[k+':1',10]));
    d.items=Array.from({length:10},()=>Gear.makeEntry('amulet-copper',1));
    d.loadout=Gear.emptyLoadout();d.loadout.amulet=d.items[0].uid;
    d.chestOpened=true;d.xchests={ruby:true,emerald:true};
    d.ship={...(d.ship||{}),fixed:true};d.island={chestTaken:true};
    d.junkSold=10;d.decor={...(d.decor||{}),own:{a:1,b:1,c:1}};
    d.puzzle={...(d.puzzle||{}),total:1};d.run={...(d.run||{}),best:3};
    d.trophies={example:1};d.elixirs={...(d.elixirs||{}),bag:{}};d.backpack={};
    // Quest goals below are supplied by fixture rather than actual combat or navigation.
    for(const q of Quests.LIST){
     check(!Quests.canClaim(d,q.id),'claim before accept '+q.id);
     check(Quests.accept(q.id),'accept '+q.id);
     check(!Quests.accept(q.id),'duplicate accept '+q.id);
     if(q.id==='isle-4')for(const id of ['islandCamp','islandLookout','islandWreckage']){
      check(Quests.recordIslandClue(d,id),'clue '+id);check(!Quests.recordIslandClue(d,id),'duplicate clue '+id);
     }
     if(q.id==='isle-5'){check(!Quests.solveIslandSignal(d,'wrong'),'wrong signal');check(Quests.solveIslandSignal(d,'storm-light-depart'),'signal');}
     if(q.id==='level-2'||q.id==='lh-level'||q.id==='bob-3'){
      if(level===1){const target=q.id==='level-2'?2:q.id==='lh-level'?8:5;d.xp=Hero.totalFor(target-1);check(!Quests.canClaim(d,q.id),'premature level claim '+q.id);d.xp=Hero.totalFor(target);}
     }
     const before={coins:d.coins,items:d.items.length,bag:{...d.backpack},elix:{...d.elixirs.bag}};
     const tier=Hero.tierFor(Profile.level());
     check(Quests.canClaim(d,q.id),'claimable '+q.id);
     check(Quests.claim(q.id),'claim '+q.id);
     check(d.coins-before.coins===(q.reward.coins||0),'coins '+q.id);
     check(d.items.length-before.items===(q.reward.item?1:0),'item quantity '+q.id);
     if(q.reward.item)check(d.items.at(-1).id===q.reward.item,'item identity '+q.id);
     for(const [k,n] of Object.entries(q.reward.cons||{})){
      if(k==='potion'||k==='elixir'){
       const key=(k==='potion'?'health':'power')+':'+tier;
       check((d.elixirs.bag[key]||0)-(before.elix[key]||0)===n,'elixir '+q.id);
      }else{
       const key=Gear.COLORED.includes(k)?Gear.tierKey(k,tier):k;
       check((d.backpack[key]||0)-(before.bag[key]||0)===n,'cons '+q.id);
      }
     }
     if(q.reward.key)check(d.chestKey,'sapphire key');
     if(q.reward.keyRuby)check(d.xkeys.ruby,'ruby key');
     if(q.reward.diary)check(d.diary,'diary');
     const snapshot=JSON.stringify([d.coins,d.items,d.backpack,d.elixirs.bag]);
     check(!Quests.claim(q.id),'duplicate reward '+q.id);
     check(snapshot===JSON.stringify([d.coins,d.items,d.backpack,d.elixirs.bag]),'mutated on repeat '+q.id);
     rows.push({level,id:q.id,coins:q.reward.coins||0,tier});
    }
    for(const c of Quests.CHAINS)check(Quests.chainProgress(d,c.id).complete,'chain incomplete '+c.id);
   }
   Profile.save();
   return rows;
  });
  assert.equal(result.length,68);
  const saved=await p.evaluate(()=>{
   // Keep the storage key and URL unchanged; probe browser storage separately from the game profile.
   if(location.hash)throw Error('Unexpected fragment before save');
   const canary='quest-reload-'+Date.now()+'-'+Math.random();
   localStorage.setItem('wip-qa-quest-canary',canary);
   Profile.sandbox(false);
   // Never persist debug-only modifiers in the test snapshot.
   delete Profile.data.testX10;delete Profile.data.testAllSpells;
   if(!Profile.save())throw Error('Profile did not persist');
   const raw=JSON.parse(localStorage.getItem('gem-match-profile-v2'));
   return {quests:Object.keys(raw.quests||{}).filter(k=>raw.quests[k]).sort(),coins:raw.coins,canary,url:location.href};
  });
  assert.equal(saved.quests.length,34,'all completed quests must be on disk before reload');
  // Record what the next document sees BEFORE game scripts can migrate or overwrite it.
  await p.addInitScript(()=>{
   const summary=raw=>{try{const d=JSON.parse(raw);return d?{quests:Object.keys(d.quests||{}).filter(k=>d.quests[k]).length,coins:d.coins,faction:d.faction,xp:d.xp}:null;}catch(e){return {parseError:String(e)};}};
   try{window.__questBootStorage={url:location.href,origin:location.origin,profile:summary(localStorage.getItem('gem-match-profile-v2')),backup:summary(localStorage.getItem('gem-match-profile-v2-bak')),canary:localStorage.getItem('wip-qa-quest-canary')};}
   catch(e){window.__questBootStorage={error:String(e),url:location.href};}
  });
  await p.reload();
  await p.waitForFunction(()=>typeof Profile!=='undefined'&&typeof Quests!=='undefined');
  const loaded=await p.evaluate(()=>({quests:Quests.LIST.filter(q=>Profile.data.quests[q.id]&&!Quests.canClaim(Profile.data,q.id)).map(q=>q.id).sort(),coins:Profile.data.coins,sandbox:Profile.isSandbox()}));
  const diagnostic=await p.evaluate(()=>{
   const summarize=raw=>{try{const d=JSON.parse(raw);return d?{quests:Object.keys(d.quests||{}).filter(k=>d.quests[k]).length,coins:d.coins,faction:d.faction,xp:d.xp}:null;}catch(e){return {parseError:String(e)};}};
   return {boot:window.__questBootStorage,now:location.href,fixes:Profile.saveFixes,storageOk:Profile.storageOk,stale:Profile.stale,mem:{quests:Object.keys(Profile.data.quests||{}).length,coins:Profile.data.coins,faction:Profile.data.faction,xp:Profile.data.xp},disk:summarize(localStorage.getItem('gem-match-profile-v2')),backup:summarize(localStorage.getItem('gem-match-profile-v2-bak'))};
  });
  console.log('QUEST_RELOAD_DIAGNOSTIC '+JSON.stringify(diagnostic));
  assert.equal(diagnostic.now,saved.url,'canonical game URL must not change');
  assert.equal(diagnostic.boot?.canary,saved.canary,'browser localStorage canary missing before game boot; profile persistence cannot be verified');
  assert.equal(diagnostic.boot?.profile?.quests,saved.quests.length,'saved quests missing before game bootstrap');
  assert.equal(diagnostic.boot?.profile?.coins,saved.coins,'saved coins missing before game bootstrap');
  assert.equal(loaded.sandbox,false,'normal reload must remain out of sandbox');
  assert.deepEqual(loaded.quests,saved.quests,'claimed quest IDs must survive reload');
  assert.equal(loaded.coins,saved.coins,'reward coins must survive reload');
  await p.evaluate(()=>localStorage.removeItem('wip-qa-quest-canary'));
  assert.deepEqual(errors,[]);
  console.log('Quest rewards: '+result.length+' actual Profile claims, 34 unique quests, 4 chains, reload and duplicate prevention OK');
  for(const row of result)console.log(JSON.stringify(row));
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
