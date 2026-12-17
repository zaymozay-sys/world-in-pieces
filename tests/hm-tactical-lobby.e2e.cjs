'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{startLobbyQA}=require('../tools/hm-authoritative-local-http.cjs'),{createMatchmakingQA}=require('../tools/hm-authoritative-matchmaking.cjs'),E=require('../tools/vendor/hm-core/engine.cjs'),T=require('../tools/hm-tactical-rules.cjs');
(async()=>{
 const profiles={a:{level:51,faction:'dwarf',gear:{},spells:[]},b:{level:51,faction:'elf',gear:{},spells:[]},c:{level:91,faction:'human',gear:{},spells:[]},d:{level:91,faction:'lizard',gear:{},spells:[]}};
 const dep={identify:()=>null,loadTrustedProfile:()=>null,tacticalProfile:'progress'};
 assert.throws(()=>createMatchmakingQA(dep));
 assert.throws(()=>createMatchmakingQA({...dep,origin:'http://127.0.0.1:1234',storage:{transact(){}}}));
 assert.throws(()=>createMatchmakingQA({...dep,origin:'http://127.0.0.1:1234',tacticalProfile:'wind8'}));
 let now=Date.now();const qa=await startLobbyQA({profiles,clock:()=>now,tacticalProfile:'progress'});let browser;
 const get=async id=>(await(await fetch(qa.url+'/qa/hm/status',{headers:{Authorization:'Bearer '+qa.tokens[id]}})).json());
 const post=async(id,path,body)=>(await fetch(qa.url+'/qa/hm/'+path,{method:'POST',headers:{Authorization:'Bearer '+qa.tokens[id],Origin:qa.url,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 try{
  browser=await chromium.launch();const pages={},errors=[];
  async function connect(id,url=qa.url+'/qa/lobby'){
   const ctx=await browser.newContext({viewport:id==='b'||id==='d'?{width:390,height:844}:{width:1280,height:800}});
   const p=pages[id]=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.addInitScript(()=>{window.qaInputTrace=[];for(const type of ['pointerdown','pointerup','click','keydown','keyup'])document.addEventListener(type,e=>{if(e.target.closest?.('.qa-cell')){window.qaInputTrace.push({type,cell:e.target.dataset.cell,key:e.key||null,detail:e.detail,focused:document.hasFocus(),revision:document.querySelector('#board')?.dataset.revision});if(window.qaInputTrace.length>24)window.qaInputTrace.shift();}},true);});await p.goto(url);await p.locator('#qa-token').fill(qa.tokens[id]);await p.locator('#qa-connect button').click();
   await p.waitForFunction(()=>document.querySelector('#qa-lobby').dataset.state==='idle');return p;
  }
  const ready=async(p,n)=>{try{await p.waitForFunction(n=>document.querySelector('#board').dataset.revision===String(n),n,{timeout:10000});}catch(e){console.error('TACTICAL_BROWSER_STATE',JSON.stringify(await p.evaluate(()=>({revision:document.querySelector('#board').dataset.revision,ready:document.querySelector('#board').dataset.ready,status:document.querySelector('#status').textContent,message:document.querySelector('#qa-message').textContent,selected:[...document.querySelectorAll('.qa-cell[aria-pressed=true]')].map(x=>x.dataset.cell)}))));throw e;}};
  const a=await connect('a'),b=await connect('b');await a.locator('#qa-queue').click();await a.waitForFunction(()=>document.querySelector('#qa-lobby').dataset.state==='queued');await b.locator('#qa-queue').click();await Promise.all([ready(a,0),ready(b,0)]);
  const c=await connect('c');await c.locator('#qa-invite').click();await c.waitForFunction(()=>document.querySelector('#qa-invite-link').value.includes('#invite='));const d=await connect('d',await c.locator('#qa-invite-link').inputValue());await d.locator('#qa-accept').click();await Promise.all([ready(c,0),ready(d,0)]);
  let commands=0,abilities=0;const exercised=new Set();
  for(const [x,y] of [['a','b'],['c','d']]){
   const first=(await get(x)).view;assert.equal(first.ruleId,'hm-tactical-offline-progress-1');assert.equal(first.fighters.left.charge,0);assert.equal(first.fighters.right.charge,0);
   assert.notEqual(first.matchId,(await get(x==='a'?'c':'a')).view.matchId);
   assert.equal((await post(x==='a'?'c':'a','command',{v:2,kind:'swap',matchId:first.matchId,requestId:'foreign',revision:0,a:0,b:1})).status,409);
   for(let step=0;step<60;step++){
    const v=(await get(x)).view;if(v.result)break;
    const id=v.turn===v.you?x:y,p=pages[id],f=v.fighters[v.turn],rev=v.revision;
    await p.bringToFront();
    await p.waitForFunction(n=>{const b=document.querySelector('#board');return b.dataset.ready==='true'&&b.dataset.revision===String(n);},rev);
    if(f.charge>=15&&!f.factionUsed&&!(f.faction==='human'&&f.vow)&&!(f.faction==='dwarf'&&v.board.runes.some(r=>r?.owner===v.turn))){
     let cell=-1,cells=[];
     if(f.faction==='dwarf')cells=v.board.typ.flatMap((t,i)=>t===3&&!v.board.runes[i]?[i]:[]).slice(0,2);
     if(f.faction==='elf'){const tiles=v.board.typ.map((type,i)=>type<0?null:{id:i,type,value:v.board.val[i],...(v.board.runes[i]?{rune:v.board.runes[i]}:{})});for(let i=0;i<30;i++)if(i%6!==5&&T.wind(tiles,i,1)){cell=i;break;}}
     if((f.faction!=='dwarf'||cells.length)&&(f.faction!=='elf'||cell>=0)){
      await p.locator('#qa-faction').click();
      if(f.faction==='dwarf'){for(const i of cells)await p.locator('.qa-cell[data-cell="'+i+'"]').click();await p.locator('#qa-rune-confirm').click();}
      if(f.faction==='elf'){await p.locator('.qa-cell[data-cell="'+cell+'"]').click();await p.locator('#qa-wind-cw').click();}
      await Promise.all([ready(pages[x],rev+1),ready(pages[y],rev+1)]);abilities++;commands++;exercised.add(f.faction);continue;
     }
    }
    const home={human:0,dwarf:3,elf:2,lizard:1}[f.faction],moves=E.legalMoves(v.board.typ.slice());assert.ok(moves.length);
    const ranked=moves.map(m=>{const t=v.board.typ.slice(),val=v.board.val.slice();[t[m.a],t[m.b]]=[t[m.b],t[m.a]];[val[m.a],val[m.b]]=[val[m.b],val[m.a]];const w=E.matchWave(t,val,3);return {m,score:w?Array.from(w).reduce((n,b,i)=>n+b*val[i]*(t[i]===home?5:1),0):0};}).sort((a,b)=>b.score-a.score);
    const m=ranked[0].m;await ready(p,rev);
    // Alternate native click and keyboard; focus the actual active player window.
    const keyboard=step%2===0;
    const firstCell=p.locator('.qa-cell[data-cell="'+m.a+'"]'),secondCell=p.locator('.qa-cell[data-cell="'+m.b+'"]');
    const firstNode=await firstCell.elementHandle();if(keyboard){await firstCell.focus();await firstCell.press('Enter');}else await firstCell.click();
    try{await p.waitForFunction(i=>document.querySelector('.qa-cell[data-cell="'+i+'"]').getAttribute('aria-pressed')==='true',m.a,{timeout:1500});}catch(e){console.error('TACTICAL_INPUT_TRACE',JSON.stringify(await p.evaluate(()=>({trace:window.qaInputTrace,active:document.activeElement?.dataset?.cell,cellLabel:document.activeElement?.getAttribute('aria-label'),selected:[...document.querySelectorAll('.qa-cell[aria-pressed=true]')].map(x=>x.dataset.cell),focused:document.hasFocus(),revision:document.querySelector('#board').dataset.revision}))));throw e;}
    assert.equal(await firstNode.evaluate(el=>el.isConnected),true,'aiming must preserve focusable board node');
    if(keyboard){await secondCell.focus();await secondCell.press('Enter');}else await secondCell.click();
    await Promise.all([ready(pages[x],rev+1),ready(pages[y],rev+1)]);commands++;
    assert.deepEqual((await get(x)).view.board,(await get(y)).view.board);
    if(step>=15&&abilities>0)break;
   }
   const before=(await get(x)).view;await pages[x].reload();await pages[x].locator('#qa-token').fill(qa.tokens[x]);await pages[x].locator('#qa-connect button').click();await ready(pages[x],before.revision);assert.deepEqual((await get(x)).view,before);
   // Force timeouts through the trusted fixture clock only; no client clock.
   for(let i=0;i<12&&!((await get(x)).view.result);i++){now+=31000;await get(x);}
   const end=(await get(x)).view;assert.ok(end.result);
   const req={matchId:end.matchId};assert.equal((await post(x,'rematch',req)).status,200);assert.equal((await post(y,'rematch',req)).status,200);
   const next=(await get(x)).view;assert.notEqual(next.matchId,end.matchId);assert.equal(next.ruleId,end.ruleId);assert.equal(next.revision,0);assert.equal(next.you,end.you==='left'?'right':'left');assert.ok(next.board.runes.every(x=>x===null));
  }
  assert.ok(commands>=2&&abilities>=1);assert.deepEqual(errors,[]);console.log('HM_TACTICAL_LOBBY_QA '+JSON.stringify({queue:true,invite:true,commands,abilities,exercised:[...exercised],naturalCharge:true,refresh:true,rematch:true,isolated:true}));
 }finally{try{if(browser)await browser.close();}finally{await qa.stop();}}
})().catch(e=>{console.error(e);process.exitCode=1;});
