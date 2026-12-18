'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{startLobbyQA}=require('../tools/hm-authoritative-local-http.cjs'),E=require('../tools/vendor/hm-core/engine.cjs');
(async()=>{
 const profiles={a:{level:31,faction:'human',gear:{}},b:{level:32,faction:'dwarf',gear:{}}};
 let now=Date.now();
 const qa=await startLobbyQA({profiles,clock:()=>now});let browser;
 try{
  browser=await chromium.launch();const pages={},errors=[];
  async function connect(id){
   const context=await browser.newContext({viewport:{width:1000,height:800}});
   const p=pages[id]=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.goto(qa.url+'/qa/lobby');await p.locator('#qa-token').fill(qa.tokens[id]);await p.locator('#qa-connect button').click();
   await p.waitForFunction(()=>document.querySelector('#qa-lobby').dataset.state==='idle');return p;
  }
  const a=await connect('a'),b=await connect('b');
  await a.locator('#qa-invite').click();
  await a.waitForFunction(()=>document.querySelector('#qa-invite-link').value.includes('#invite='));
  const link=await a.locator('#qa-invite-link').inputValue(),code=link.split('#invite=')[1];
  await b.locator('#qa-invite-code').fill(code);
  let accepts=0;
  await b.route('**/qa/hm/accept',async route=>{accepts++;await route.fetch();await route.abort();});
  await b.locator('#qa-accept').click();
  const ready=(p,rev)=>p.waitForFunction(n=>document.querySelector('#board').dataset.revision===String(n),rev);
  await Promise.all([ready(a,0),ready(b,0)]);assert.equal(accepts,1);
  const get=async id=>(await (await fetch(qa.url+'/qa/hm/status',{headers:{Authorization:'Bearer '+qa.tokens[id]}})).json()).view;
  const v=await get('a'),id=v.you===v.turn?'a':'b',other=id==='a'?'b':'a',p=pages[id],q=pages[other];
  const move=E.legalMoves(v.board.typ)[0];assert.ok(move);
  await p.waitForFunction(()=>document.querySelector('#board').dataset.ready==='true');
  const attempts=[];let firstRejected=false,secondLost=false,allowRetry=false;
  await p.route('**/qa/hm/command',async route=>{
   attempts.push(route.request().postDataJSON());
   if(attempts.length===1){firstRejected=true;await route.abort();return;}
   if(!allowRetry){await route.abort();return;}
   if(!secondLost){secondLost=true;await route.fetch();await route.abort();return;}
   await new Promise(r=>setTimeout(r,700));await route.continue();
  });
  await p.locator('[data-cell="'+move.a+'"]').click();await p.locator('[data-cell="'+move.b+'"]').click();
  await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('Нет связи'));
  assert.ok(firstRejected);assert.equal((await get(id)).revision,0);
  assert.equal(await p.locator('#board .qa-cell:enabled').count(),0);
  assert.equal(await p.locator('#qa-faction').isEnabled(),false);
  allowRetry=true;
  await Promise.all([ready(p,1),ready(q,1)]);
  assert.ok(secondLost);assert.ok(attempts.length>=3);
  assert.ok(attempts.every(x=>JSON.stringify(x)===JSON.stringify(attempts[0])));
  const committed=await get(id);assert.equal(committed.revision,1);
  assert.deepEqual(committed.board,(await get(other)).board);
  // Simulate a longer read outage and missed revisions while the server continues.
  let blocked=true;
  await q.route('**/qa/hm/status',async route=>{if(blocked)await route.abort();else await route.continue();});
  await q.waitForFunction(()=>document.querySelector('#status').textContent.includes('Нет связи'));
  const prev=await q.locator('#board').getAttribute('data-animation-count');
  // Execute two more valid server-side commands with the proper identities, while q misses them.
  for(let i=0;i<2;i++){
   const state=await get('a'),actor=state.turn===state.you?'a':'b',m=E.legalMoves(state.board.typ)[0];assert.ok(m);
   const cmd={v:2,matchId:state.matchId,revision:state.revision,requestId:'gap-'+i,kind:'swap',a:m.a,b:m.b};
   const res=await fetch(qa.url+'/qa/hm/command',{method:'POST',headers:{Authorization:'Bearer '+qa.tokens[actor],Origin:qa.url,'Content-Type':'application/json'},body:JSON.stringify(cmd)});
   assert.equal(res.status,200);
  }
  blocked=false;await Promise.all([ready(p,3),ready(q,3)]);
  assert.equal(await q.locator('#board').getAttribute('data-animation-count'),prev);
  assert.deepEqual((await get('a')).board,(await get('b')).board);
  assert.deepEqual(await p.locator('#board .qa-cell').evaluateAll(a=>a.map(x=>x.getAttribute('aria-label'))),await q.locator('#board .qa-cell').evaluateAll(a=>a.map(x=>x.getAttribute('aria-label'))));
  assert.deepEqual(errors,[]);
  console.log('HM_NETWORK_QA '+JSON.stringify({lostInviteResponse:true,acceptPosts:accepts,preCommitLoss:true,postCommitLoss:true,delayedReplyMs:700,commandAttempts:attempts.length,sameRequestId:true,offlineInputBlocked:true,missedRevisions:2,noReplay:true,synchronized:true}));
 }finally{try{if(browser)await browser.close();}finally{await qa.stop();}}
})().catch(e=>{console.error(e);process.exitCode=1;});
