// Full solo client flow: default release rules, no tactical query parameter.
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
  b=await launch();fs.mkdirSync('test-results/tactical-hm-solo',{recursive:true});
  for(const [faction,monster,level,width] of [['human','wolf',11,1280],['dwarf','golem',31,390],['elf','wraith',51,390],['lizard','crab',91,1280]]){
   if(process.env.HM_SMOKE_FACTIONS&&!process.env.HM_SMOKE_FACTIONS.split(',').includes(faction))continue;
   const ctx=await b.newContext({viewport:{width,height:844},locale:'ru-RU',reducedMotion:'reduce'});
   const errors=[];
   try{
    const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
    await p.goto(url+'#dev-fight-wolf-1-solo');
    // The first move is randomly assigned; don't require a particular side at boot.
    try{await p.waitForFunction(()=>typeof fighters!=='undefined'&&Profile.isSandbox()&&inBattle&&grid.flat().filter(Boolean).length>10);}
    catch(e){console.error('SOLO_BOOT',JSON.stringify({errors,state:await p.evaluate(()=>({sandbox:typeof Profile!=='undefined'&&Profile.isSandbox(),inBattle:typeof inBattle!=='undefined'&&inBattle,busy:typeof busy!=='undefined'&&busy,turn:typeof turnSide==='undefined'?null:turnSide,tiles:typeof grid==='undefined'?0:grid.flat().filter(Boolean).length}))}));throw e;}
    await p.evaluate(()=>stopTurnTimer());
    await p.waitForFunction(()=>!busy||over);
    await p.evaluate(async ({faction,monster,level})=>{
     window.GEM_FAST=true;stopTurnTimer();Profile.data.faction=faction;Profile.data.xp=Hero.totalFor(level);
     Profile.data.testX10=false;Profile.data.petStay=true;Profile.data.testAllSpells=false;
     if(Tutorial.active)Tutorial.finish(false);
     BattleRand.seed(361216+level);MapView.startTraining(monster,Hero.tierFor(level),{dev:1,lvl:level});await whenIdle();
    },{faction,monster,level});
    await p.waitForFunction(monster=>fighters.right.monsterId===monster&&(!busy||over)&&grid.flat().filter(Boolean).length>10,monster);
    const initial=await p.evaluate(()=>{stopTurnTimer();return {sandbox:Profile.isSandbox(),mult:testMult(),level:Profile.level(),monster:fighters.right.monsterId,hp:fighters.left.hp,max:fighters.left.max,enemy:fighters.right.max,turn:turnSide,over};});
    assert.equal(initial.sandbox,true);assert.equal(initial.mult,1);assert.equal(initial.level,level);assert.equal(initial.monster,monster);assert.equal(initial.over,false);
    // Charge injection only for exercising the ability. No HP edits, damage multiplier or forced opponent actions.
    await p.evaluate(()=>{setTurn('left');stopTurnTimer();fighters.left.charge=15;renderFactionButton();});
    const tip=await p.locator('button.fac').getAttribute('title');
    assert.ok(tip.includes({human:'Клятва возмездия',dwarf:'Резонанс рун',elf:'Лесной ветер',lizard:'Ядовитый укус'}[faction]),tip);
    if(faction!=='lizard'){
      const key={human:'vow',dwarf:'resonance',elf:'wind'}[faction];
      const image=await p.locator('button.fac svg image').getAttribute('href');
      assert.equal(image,'art/spells/ability-'+key+'.webp');
      const size=await p.evaluate(async url=>{const im=new Image();im.src=url;await im.decode();return [im.naturalWidth,im.naturalHeight];},image);
      assert.deepEqual(size,[256,256]);
    }
    // Observe the actual DOM feedback, even when a fast cascade removes it before the next assertion.
    await p.evaluate(()=>{
     window.__qaFx=[];
     window.__qaFxObserver=new MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes){
       if(node.nodeType!==1||!node.matches('.spell-feedback'))continue;
       const style=getComputedStyle(node);
       window.__qaFx.push({node,motif:node.className,animation:style.animationName,pointer:style.pointerEvents,aria:node.getAttribute('aria-hidden')});
      }
     });
     window.__qaFxObserver.observe(document.body,{childList:true,subtree:true});
    });
    // Use a stable known board for Wind so the test does not depend on the
    // randomly chosen first move or the wraith's veil. Cell 4 rotated CCW
    // creates a four-gem match; this directly covers the level-51 bonus.
    if(faction==='elf')await p.evaluate(()=>{
     clearSelection();clearLocks();clearVeils();
     for(const t of grid.flat())t?.el.remove();
     const types=Array.from('100100123021013103021301331022320110',Number);
     grid=Array.from({length:6},(_,r)=>Array.from({length:6},(_,c)=>{const ti=types[r*6+c];return createTile({ti,type:GEM_TYPES[ti],value:1},r,c);}));
     fighters.left.haste=false;
    });
    await p.evaluate(()=>useFactionAbility());
    if(faction==='dwarf'||faction==='elf'){
     const target=await p.evaluate(faction=>{
      const b=grid.flat().map((t,id)=>t?{id,type:t.ti,value:t.value}:null);
      if(faction==='dwarf')return {cells:b.flatMap((t,i)=>t?.type===3?[i]:[]).slice(0,2)};
      for(let i=0;i<30;i++)if(i%6!==5)for(const dir of [1,-1]){const a=TacticalQA.wind(b,i,dir);if(a&&Math.max(0,...(Engine.bonusMap(a.map(t=>t?.type??-1))||[]))>=2)return {cells:[i],dir};}
      return null;
     },faction);
     assert.ok(target&&target.cells.length);
     for(const i of target.cells)await p.evaluate(i=>{const el=document.getElementById('board'),r=el.getBoundingClientRect();el.dispatchEvent(new PointerEvent('pointerdown',{clientX:r.left+(i%6+.5)*r.width/6,clientY:r.top+(Math.floor(i/6)+.5)*r.height/6,bubbles:true,pointerType:'mouse'}));},i);
     await p.locator('[data-qa-action="'+(faction==='dwarf'?'seal':target.dir===1?'cw':'ccw')+'"]').evaluate(e=>e.click());
     await p.waitForFunction(()=>!busy||over);
    }
    if(faction==='elf')assert.ok(await p.evaluate(()=>turnSide==='left'&&fighters.left.haste==='qa-wind'&&fighters.left.charge===0),'Wind bonus without charge or turn transfer');
    if(faction==='human')assert.equal(await p.evaluate(()=>fighters.left.qaVow.turns),5);
    const activated=await p.evaluate(()=>({charge:fighters.left.charge,vow:!!fighters.left.qaVow,used:!!fighters.left.qaUsed,poison:!!fighters.right.poison,runes:grid.flat().filter(t=>t?.qaRune).length,over}));
    assert.equal(activated.charge,0);
    if(faction!=='lizard'){
     const motif={human:'gold',dwarf:'violet',elf:'life'}[faction];
     await p.waitForFunction(m=>window.__qaFx.some(x=>x.motif.includes('spell-feedback-'+m)),motif);
     const feedback=await p.evaluate(m=>window.__qaFx.filter(x=>x.motif.includes('spell-feedback-'+m)).map(({animation,pointer,aria})=>({animation,pointer,aria})),motif);
     assert.ok(feedback.length);
     for(const fx of feedback){assert.equal(fx.animation,'none');assert.equal(fx.pointer,'none');assert.equal(fx.aria,'true');}
     await p.waitForFunction(m=>window.__qaFx.filter(x=>x.motif.includes('spell-feedback-'+m)).every(x=>!x.node.isConnected),motif);
    }
    await p.evaluate(()=>window.__qaFxObserver.disconnect());
    if(faction==='human')assert.ok(activated.vow);if(faction==='dwarf')assert.ok(activated.runes);if(faction==='elf')assert.ok(activated.used);if(faction==='lizard')assert.ok(activated.poison);
    await p.screenshot({path:'test-results/tactical-hm-solo/'+faction+'-activation.png',fullPage:true});
    let actions=0,enemyTurn=0;
    for(let k=0;k<12;k++){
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
    assert.deepEqual(errors,[]);await p.screenshot({path:'test-results/tactical-hm-solo/'+faction+'-after.png',fullPage:true});
    console.log('TACTICAL_HM_SOLO '+JSON.stringify({faction,monster,level,width,actions,enemyTurn,initial,final}));
   }catch(e){console.error('SOLO_FAILURE',JSON.stringify({faction,monster,level,errors}));throw e;}finally{await ctx.close();}
  }
 }finally{if(b)await b.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
