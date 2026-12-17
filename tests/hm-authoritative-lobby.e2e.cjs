'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{startLobbyQA}=require('../tools/hm-authoritative-local-http.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
(async()=>{
 const profiles={a:{level:31,faction:'human',gear:{}},b:{level:32,faction:'dwarf',gear:{}},c:{level:80,faction:'elf',gear:{}},d:{level:81,faction:'lizard',gear:{}}};
 const qa=await startLobbyQA({profiles});let browser;
 try{
  browser=await chromium.launch();const pages={},errors=[];
  async function connect(id,url=qa.url+'/qa/lobby'){
   const context=await browser.newContext({locale:'ru-RU',viewport:{width:1000,height:800}});
   const p=pages[id]=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(url);await p.locator('#qa-token').fill(qa.tokens[id]);await p.locator('#qa-connect button').click();
   await p.waitForFunction(()=>document.querySelector('#qa-lobby').dataset.state==='idle');return p;
  }
  const a=await connect('a'),b=await connect('b');
  await a.locator('#qa-queue').click();await a.waitForFunction(()=>document.querySelector('#qa-lobby').dataset.state==='queued');
  await b.locator('#qa-queue').click();
  async function ready(p,rev=0){await p.waitForFunction(n=>document.querySelector('#board').dataset.revision===String(n),rev);}
  await Promise.all([ready(a),ready(b)]);
  const c=await connect('c');await c.locator('#qa-invite').click();
  await c.waitForFunction(()=>document.querySelector('#qa-invite-link').value.includes('#invite='));
  const link=await c.locator('#qa-invite-link').inputValue(),d=await connect('d',link);
  assert.match(await d.locator('#qa-invite-code').inputValue(),/^[a-f0-9]{32}$/);
  await d.locator('#qa-accept').click();await Promise.all([ready(c),ready(d)]);
  async function get(id){return (await (await fetch(qa.url+'/qa/hm/status',{headers:{Authorization:'Bearer '+qa.tokens[id]}})).json()).view;}
  const first=await get('a'),second=await get('c');assert.notEqual(first.matchId,second.matchId);
  for(const [x,y] of [['a','b'],['c','d']]){
   const v=await get(x),id=v.turn===v.you?x:y,p=pages[id],m=E.legalMoves(v.board.typ)[0];assert.ok(m);
   await p.waitForFunction(()=>document.querySelector('#board').dataset.ready==='true');
   await p.locator('[data-cell="'+m.a+'"]').click();await p.locator('[data-cell="'+m.b+'"]').click();
   await Promise.all([ready(pages[x],1),ready(pages[y],1)]);
   assert.deepEqual((await get(x)).board,(await get(y)).board);
  }
  // Refresh without retaining bearer keys in persistent browser storage.
  const before=await get('a');await a.reload();await a.locator('#qa-token').fill(qa.tokens.a);await a.locator('#qa-connect button').click();await ready(a,before.revision);
  assert.deepEqual(await get('a'),before);
  assert.equal(await a.locator('#board').getAttribute('data-animation-count'),null);
  assert.deepEqual(await a.locator('#board .qa-cell').evaluateAll(x=>x.map(y=>y.getAttribute('aria-label'))),await b.locator('#board .qa-cell').evaluateAll(x=>x.map(y=>y.getAttribute('aria-label'))));
  assert.deepEqual(errors,[]);console.log('HM_LOBBY_BROWSER_QA '+JSON.stringify({contexts:4,queue:true,inviteLink:true,matches:2,commands:2,refreshResume:true}));
 }finally{try{if(browser)await browser.close();}finally{await qa.stop();}}
})().catch(e=>{console.error(e);process.exitCode=1;});
