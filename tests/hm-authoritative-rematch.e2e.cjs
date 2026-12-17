'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{startLobbyQA}=require('../tools/hm-authoritative-local-http.cjs');
(async()=>{
 let now=Date.now();const qa=await startLobbyQA({clock:()=>now,profiles:{a:{level:31,faction:'human',gear:{}},b:{level:31,faction:'dwarf',gear:{}}}});let browser;
 try{
  browser=await chromium.launch();const errors=[];
  async function connect(id){
   const ctx=await browser.newContext();const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(qa.url+'/qa/lobby');await p.locator('#qa-token').fill(qa.tokens[id]);await p.locator('#qa-connect button').click();await p.waitForFunction(()=>document.querySelector('#qa-lobby').dataset.state==='idle');return p;
  }
  const a=await connect('a'),b=await connect('b');
  await a.locator('#qa-history').click();await a.locator('#qa-history-panel').waitFor({state:'visible'});assert.match(await a.locator('#qa-history-totals').textContent(),/Боёв: 0/);await a.locator('#qa-history-close').click();
  await a.locator('#qa-queue').click();await a.waitForFunction(()=>document.querySelector('#qa-lobby').dataset.state==='queued');await b.locator('#qa-queue').click();
  const ready=(p,n)=>p.waitForFunction(rev=>document.querySelector('#board').dataset.revision===String(rev),n);
  await Promise.all([ready(a,0),ready(b,0)]);
  const get=async()=> (await (await fetch(qa.url+'/qa/hm/status',{headers:{Authorization:'Bearer '+qa.tokens.a}})).json()).view;
  const initial=await get();let v=initial;
  for(let i=0;i<12&&!v.result;i++){now=v.deadlineMs;v=await get();}
  assert.ok(v.result);
  await Promise.all([a,b].map(p=>p.waitForFunction(()=>document.querySelector('#qa-lobby').dataset.state==='finished')));
  await a.locator('#qa-history').click();await a.locator('#qa-history-panel').waitFor({state:'visible'});assert.match(await a.locator('#qa-history-totals').textContent(),/Боёв: 1/);assert.equal(await a.locator('#qa-history-list li').count(),1);
  await a.locator('#qa-history-close').click();
  await a.locator('#qa-rematch').click();await b.waitForFunction(()=>document.querySelector('#qa-rematch').textContent==='Принять реванш');assert.equal(await a.locator('#qa-rematch').isDisabled(),true);
  await b.locator('#qa-rematch').click();await Promise.all([ready(a,0),ready(b,0)]);
  const next=await get();assert.notEqual(next.matchId,initial.matchId);assert.equal(next.result,null);assert.notEqual(next.you,initial.you);
  assert.equal(await a.locator('#qa-history-panel').isVisible(),false);
  assert.deepEqual(errors,[]);console.log('HM_REMATCH_BROWSER_QA '+JSON.stringify({history:true,mutualConsent:true,newRoom:true,resetUI:true}));
 }finally{try{if(browser)await browser.close();}finally{await qa.stop();}}
})().catch(e=>{console.error(e);process.exitCode=1;});
