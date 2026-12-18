// Five story guardian encounters on a sandbox profile, opt-in mode 3 only.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {launch}=require('../tools/browser');
const root=path.resolve(__dirname,'..'),mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
 try{const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(root,'.'+rel);
  if(!file.startsWith(root+path.sep)){res.writeHead(404);return res.end();}
  fs.readFile(file,(e,data)=>{if(e){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);});
 }catch(e){res.writeHead(400);res.end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port+'/index.html';let b;
 try{
  b=await launch();fs.mkdirSync('test-results/tactical-hm-guardians',{recursive:true});
  for(const [faction,monster,level,width,boss] of [['human','wolf',11,1280,'b1'],['elf','bandit',31,390,'b2'],['dwarf','orcShaman',51,390,'b3'],['lizard','captain',71,1280,'b4'],['human','dragon',91,1280,'b5']]){
   const ctx=await b.newContext({viewport:{width,height:844},locale:'ru-RU',reducedMotion:'reduce'});
   const errors=[];
   try{
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url+'?qaTactical=3#dev-fight-wolf-1-solo');
    // The first move is randomly assigned; don't require a particular side at boot.
    try{await p.waitForFunction(()=>typeof fighters!=='undefined'&&Profile.isSandbox()&&inBattle&&grid.flat().filter(Boolean).length>10);}
    catch(e){console.error('SOLO_BOOT',JSON.stringify({errors,state:await p.evaluate(()=>({sandbox:typeof Profile!=='undefined'&&Profile.isSandbox(),inBattle:typeof inBattle!=='undefined'&&inBattle,busy:typeof busy!=='undefined'&&busy,turn:typeof turnSide==='undefined'?null:turnSide,tiles:typeof grid==='undefined'?0:grid.flat().filter(Boolean).length}))}));throw e;}
    await p.evaluate(()=>stopTurnTimer());
    await p.waitForFunction(()=>!busy||over);
    const ordinary=await p.evaluate(()=>{stopTurnTimer();fighters.left.charge=15;renderFactionButton();return document.querySelector('button.fac').title;});
    assert.ok(!/Клятва возмездия|Резонанс рун|Лесной ветер/.test(ordinary));
    await p.evaluate(async ({faction,monster,level,boss})=>{
     window.GEM_FAST=true;stopTurnTimer();Profile.data.faction=faction;Profile.data.xp=Hero.totalFor(level);
     Profile.data.testX10=false;Profile.data.petStay=true;Profile.data.testAllSpells=false;
     if(Tutorial.active)Tutorial.finish(false);
     // Isolate activation coverage from initiative: a guardian can kill an unarmed hero before its first turn.
     // Only the initial initiative roll is controlled; restore the real function before any combat action.
     const firstMoveChance=Combat.firstMoveChance;
     BattleRand.seed(361216+level);
     try{Combat.firstMoveChance=()=>100;MapView.startTraining(monster,Hero.tierFor(level),{dev:1,lvl:level,boss});}
     finally{Combat.firstMoveChance=firstMoveChance;}
     await whenIdle();
    },{faction,monster,level,boss});
    await p.waitForFunction(monster=>fighters.right.monsterId===monster&&(!busy||over)&&grid.flat().filter(Boolean).length>10,monster);
    const initial=await p.evaluate(()=>{stopTurnTimer();return {sandbox:Profile.isSandbox(),mult:testMult(),level:Profile.level(),monster:fighters.right.monsterId,guardian:fighters.right.guardian,hp:fighters.left.hp,max:fighters.left.max,enemy:fighters.right.max,turn:turnSide,over};});
    assert.equal(initial.sandbox,true);assert.equal(initial.mult,1);assert.equal(initial.level,level);assert.equal(initial.monster,monster);assert.equal(initial.guardian,boss);assert.equal(initial.over,false,'guardian must start alive');assert.equal(initial.turn,'left');assert.equal(initial.hp,initial.max,'no opening damage in activation fixture');
    // Charge injection only for exercising the ability. Opening initiative is controlled above; no HP edits, damage multiplier or forced opponent actions.
    await p.evaluate(()=>{setTurn('left');stopTurnTimer();clearLocks('left');for(const t of veiled)t.el.classList.remove('veiled');veiled.clear();fighters.left.charge=15;renderFactionButton();});
    const tip=await p.locator('button.fac').getAttribute('title');
    assert.ok(tip.includes({human:'Клятва возмездия',dwarf:'Резонанс рун',elf:'Лесной ветер',lizard:'Ядовитый укус'}[faction]),tip);
    await p.evaluate(()=>useFactionAbility());
    if(faction==='dwarf'||faction==='elf'){
     const target=await p.evaluate(faction=>{
      const b=grid.flat().map((t,id)=>t?{id,type:t.ti,value:t.value}:null);
      if(faction==='dwarf')return {cells:b.flatMap((t,i)=>t?.type===3?[i]:[]).slice(0,2)};
      for(let i=0;i<30;i++)if(i%6!==5)for(const dir of [1,-1]){const a=TacticalQA.wind(b,i,dir);if(a&&Engine.bonusMap(a.map(t=>t?.type??-1)))return {cells:[i],dir};}
      return null;
     },faction);
     assert.ok(target&&target.cells.length);
     for(const i of target.cells)await p.evaluate(i=>{const el=document.getElementById('board'),r=el.getBoundingClientRect();el.dispatchEvent(new PointerEvent('pointerdown',{clientX:r.left+(i%6+.5)*r.width/6,clientY:r.top+(Math.floor(i/6)+.5)*r.height/6,bubbles:true,pointerType:'mouse'}));},i);
     await p.locator('[data-qa-action="'+(faction==='dwarf'?'seal':target.dir===1?'cw':'ccw')+'"]').evaluate(e=>e.click());
     await p.waitForFunction(()=>!busy||over);
    }
    const activated=await p.evaluate(()=>({charge:fighters.left.charge,vow:!!fighters.left.qaVow,used:!!fighters.left.qaUsed,poison:!!fighters.right.poison,runes:grid.flat().filter(t=>t?.qaRune).length,over}));
    assert.equal(activated.charge,0);
    if(faction==='human')assert.ok(activated.vow);if(faction==='dwarf')assert.ok(activated.runes);if(faction==='elf')assert.ok(activated.used);if(faction==='lizard')assert.ok(activated.poison);
    await p.screenshot({path:'test-results/tactical-hm-guardians/'+boss+'-activation.png',fullPage:true});
    let actions=0,enemyTurn=0;
    for(let k=0;k<6;k++){
     const result=await p.evaluate(async ()=>{
      if(over)return {over:true,acted:false,turnNo:fighters.right.turnNo};
      stopTurnTimer();
      if(turnSide!=='left')throw Error('not player turn');
      const locked=new Set(lockedCells('left')||[]),list=Engine.legalMoves(typOf()).filter(m=>!locked.has(m.a)&&!locked.has(m.b));
      if(!list.length)return {over:false,acted:false,turnNo:fighters.right.turnNo};
      // Prefer an ordinary non-extra move so the monster actually responds.
      const types=typOf(),values=valOf();
      const score=m=>{const t=types.slice(),v=values.slice();[t[m.a],t[m.b]]=[t[m.b],t[m.a]];[v[m.a],v[m.b]]=[v[m.b],v[m.a]];const bon=Engine.matchWave(t,v,3)||[];return Math.max(0,...bon);};
      const m=list.find(m=>score(m)===1)||list[0];
      await playerMove({r:Math.floor(m.a/6),c:m.a%6},{r:Math.floor(m.b/6),c:m.b%6});
      await whenIdle();stopTurnTimer();
      if(!over&&grid.flat().filter(Boolean).length===0)throw Error('empty board after action');
      return {over,acted:true,turnNo:fighters.right.turnNo,charge:fighters.left.charge,hp:fighters.left.hp,enemy:fighters.right.hp};
     });
     actions+=+result.acted;enemyTurn=Math.max(enemyTurn,result.turnNo||0);
     if(result.over)break;
     assert.ok(result.acted,'no legal unlocked move');
     assert.ok(result.charge>=0&&result.charge<=15);
    }
    assert.ok(actions>0||activated.over,'no action exercised');
    const final=await p.evaluate(()=>({over,turnNo:fighters.right.turnNo,hp:fighters.left.hp,enemy:fighters.right.hp,mult:testMult(),sandbox:Profile.isSandbox()}));
    assert.ok(final.over||enemyTurn>0,'monster never answered');
    assert.equal(final.mult,1);assert.equal(final.sandbox,true);
    assert.deepEqual(errors,[]);await p.screenshot({path:'test-results/tactical-hm-guardians/'+boss+'-after.png',fullPage:true});
    console.log('TACTICAL_HM_GUARDIAN '+JSON.stringify({faction,monster,boss,level,width,actions,enemyTurn,initial,final}));
   }catch(e){console.error('SOLO_FAILURE',JSON.stringify({faction,monster,level,errors}));throw e;}finally{await ctx.close();}
  }
 }finally{if(b)await b.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
