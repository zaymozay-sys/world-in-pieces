'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{startLocalQA}=require('../tools/hm-authoritative-local-http.cjs'),{createTacticalHM}=require('../tools/hm-tactical-offline.cjs'),{assembleCard}=require('../tools/hm-authoritative-card.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
(async()=>{
 const profiles={'qa-left':{level:51,faction:'human',gear:{},spells:[]},'qa-right':{level:51,faction:'dwarf',gear:{},spells:[]}};
 const r=createTacticalHM('progress'),clock=Date.now(),left=assembleCard(profiles['qa-left']),right=assembleCard(profiles['qa-right']);
 let fixture=null;
 for(let seed=1;seed<=100&&!fixture;seed++){
  let state=r.createBattle({left,right,seed,nowMs:clock}),path=[];
  for(let i=0;i<24&&!state.result;i++){
   const moves=r.legalMoves(state);
   const target=moves.find(m=>state.board.typ[m.a]===-1&&state.board.typ[m.b]>=0);
   if(target){fixture={seed,path,target};break;}
   const m=moves.find(m=>state.board.typ[m.a]>=0&&state.board.typ[m.b]>=0)||moves[0];assert.ok(m);
   const out=r.swap(state,{side:state.turn,revision:state.revision,...m},clock);assert.ok(out.ok);path.push(m);state=out.state;
  }
 }
 assert.ok(fixture,'need actual reachable empty-first move');
 const qa=await startLocalQA({profiles,seed:fixture.seed,clock:()=>clock,browser:true,tacticalProfile:'progress'});let browser;
 try{
  browser=await chromium.launch();const pages={};
  for(const id of Object.keys(profiles)){
   const ctx=await browser.newContext({viewport:id==='qa-left'?{width:1280,height:800}:{width:390,height:844}});
   const p=pages[id]=await ctx.newPage();await p.goto(qa.url+'/qa/browser');await p.locator('#qa-token').fill(qa.tokens[id]);await p.locator('#qa-connect button').click();await p.waitForFunction(()=>document.querySelector('#board').dataset.revision==='0');
  }
  const get=async()=>(await(await fetch(qa.url+'/qa/view',{headers:{Authorization:'Bearer '+qa.tokens['qa-left']}})).json()).view;
  const ready=(p,n)=>p.waitForFunction(n=>document.querySelector('#board').dataset.revision===String(n),n);
  for(const m of fixture.path){
   const v=await get(),p=pages['qa-'+v.turn];await p.bringToFront();await p.waitForFunction(n=>document.querySelector('#board').dataset.ready==='true'&&document.querySelector('#board').dataset.revision===String(n),v.revision);
   const a=p.locator('.qa-cell[data-cell="'+m.a+'"]'),b=p.locator('.qa-cell[data-cell="'+m.b+'"]');await a.click();assert.equal(await a.getAttribute('aria-pressed'),'true');await b.click();await Promise.all(Object.values(pages).map(p=>ready(p,v.revision+1)));
  }
  const v=await get(),m=fixture.target,p=pages['qa-'+v.turn];assert.equal(v.board.typ[m.a],-1);assert.ok(v.board.typ[m.b]>=0);assert.ok(E.legalMoves(v.board.typ).some(x=>x.a===m.a&&x.b===m.b));
  await p.bringToFront();await p.waitForFunction(()=>document.querySelector('#board').dataset.ready==='true');
  const a=p.locator('.qa-cell[data-cell="'+m.a+'"]'),b=p.locator('.qa-cell[data-cell="'+m.b+'"]');
  await a.click();assert.equal(await a.getAttribute('aria-pressed'),'true');await p.locator('#qa-cancel').click();assert.equal(await a.getAttribute('aria-pressed'),'false');assert.equal((await get()).revision,v.revision);
  await a.press('Enter');assert.equal(await a.getAttribute('aria-pressed'),'true');await b.press('Enter');await Promise.all(Object.values(pages).map(p=>ready(p,v.revision+1)));
  const after=await get();assert.equal(after.revision,v.revision+1);assert.ok(after.effects.events.some(e=>e.kind==='swap'));console.log('HM_EMPTY_SWAP_BROWSER_QA '+JSON.stringify({seed:fixture.seed,path:fixture.path.length,emptyFirst:true,cancel:true,keyboard:true,mouse:true,sharedRevision:true}));
 }finally{try{if(browser)await browser.close();}finally{await qa.stop();}}
})().catch(e=>{console.error(e);process.exitCode=1;});
