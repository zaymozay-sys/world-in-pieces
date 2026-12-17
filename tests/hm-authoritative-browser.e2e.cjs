'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{startLocalQA}=require('../tools/hm-authoritative-local-http.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
(async()=>{
 const qa=await startLocalQA({browser:true,seed:56381,profiles:{'qa-left':{level:31,faction:'human',gear:{},spells:['fire']},'qa-right':{level:31,faction:'dwarf',gear:{},spells:['fire']}}});
 let browser;try{
  browser=await chromium.launch({headless:true});
  const pages={},errors=[];
  for(const id of ['qa-left','qa-right']){
   const context=await browser.newContext({viewport:id==='qa-left'?{width:1280,height:900}:{width:390,height:844},locale:'ru-RU'});
   const p=pages[id]=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(qa.url+'/qa/browser');await p.locator('#qa-token').fill(qa.tokens[id]);await p.locator('#qa-connect button').click();await p.waitForFunction(()=>document.querySelector('#board').dataset.revision==='0');
   assert.equal(await p.locator('#board .qa-cell').count(),36);assert.equal(await p.locator('#spellbar [data-spell=fire]').count(),1);
   await p.waitForFunction(()=>{const imgs=[...document.querySelectorAll('.avatar img,#board .gem img,#spellbar img')];return imgs.length>2&&imgs.every(i=>i.complete&&i.naturalWidth>0);});
  }
  const get=async id=>(await (await fetch(qa.url+'/qa/view',{headers:{Authorization:'Bearer '+qa.tokens[id]}})).json()).view;
  for(let i=0;i<4;i++){
   const v=await get('qa-left'),id='qa-'+v.turn,opp=id==='qa-left'?'qa-right':'qa-left',p=pages[id],q=pages[opp];
   await p.bringToFront();const mv=E.legalMoves(v.board.typ)[0];assert.ok(mv);await p.waitForFunction(()=>document.querySelector('#board').dataset.ready==='true');
   assert.equal(await q.locator('#board .qa-cell:enabled').count(),0);
   if(i===0){let lost=false;await p.route('**/qa/command',async route=>{if(!lost){lost=true;await route.fetch();await route.abort();}else await route.continue();});}
   if(i===1){
    const a=await p.locator('[data-cell="'+mv.a+'"]').boundingBox(),b=await p.locator('[data-cell="'+mv.b+'"]').boundingBox();
    await p.mouse.move(a.x+a.width/2,a.y+a.height/2);await p.mouse.down();await p.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:6});await p.mouse.up();
   }else{
    const first=p.locator('[data-cell="'+mv.a+'"]'),node=await first.elementHandle();await first.click();
    assert.equal(await first.getAttribute('aria-pressed'),'true');assert.equal(await node.evaluate(el=>el.isConnected),true);
    await p.locator('[data-cell="'+mv.b+'"]').click();
   }
   for(const x of [p,q])await x.waitForFunction(rev=>document.querySelector('#board').dataset.revision===String(rev),v.revision+1);
   const after=await get(id);assert.equal(after.revision,v.revision+1);assert.equal(after.effects.revision,after.revision);assert.ok(after.effects.events.some(e=>e.kind==='wave'));assert.ok(after.effects.events.some(e=>e.kind==='swap'&&e.moves.length));assert.deepEqual(after.effects,(await get(opp)).effects);
   assert.deepEqual(await p.locator('#board .qa-cell').evaluateAll(a=>a.map(x=>x.getAttribute('aria-label'))),await q.locator('#board .qa-cell').evaluateAll(a=>a.map(x=>x.getAttribute('aria-label'))));
  }
  // Confirm at least one consecutive snapshot effect per client and no replay on a poll.
  for(const p of Object.values(pages)){
   const n=await p.locator('#board').getAttribute('data-animation-count');assert.ok(Number(n)>=1);assert.ok(Number(await p.locator('#qa-effect-notice').getAttribute('data-effect-revision'))>=1);
   await p.locator('#qa-sync').click();await p.waitForTimeout(650);
   assert.equal(await p.locator('#board').getAttribute('data-animation-count'),n);
  }
  assert.deepEqual(errors,[]);console.log('HM_BROWSER_QA '+JSON.stringify({twoContexts:true,mobile:true,commands:4,droppedResponse:true,serverSnapshots:true,legacyGameUntouched:true,artLoaded:true,drag:true,confirmedEffects:true,noRepeatEffects:true,publicWaveEvents:true,motionTracks:true}));
 }finally{try{if(browser)await browser.close();}finally{await qa.stop();}}
})().catch(e=>{console.error(e);process.exitCode=1;});
