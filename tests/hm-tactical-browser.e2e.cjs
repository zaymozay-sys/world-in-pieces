'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright'),{startLocalQA}=require('../tools/hm-authoritative-local-http.cjs'),T=require('../tools/hm-tactical-rules.cjs');
(async()=>{
 const browser=await chromium.launch();let cases=0;
 try{
  for(const faction of ['human','dwarf','elf','lizard']){
   const qa=await startLocalQA({browser:true,tacticalProfile:'progress',testReady:true,seed:7351,profiles:{'qa-left':{level:51,faction,gear:{},spells:[]},'qa-right':{level:51,faction:'human',gear:{},spells:[]}}});
   const contexts=[];const errors=[];
   try{
    const open=async(id,viewport)=>{const c=await browser.newContext({viewport});contexts.push(c);const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(qa.url+'/qa/browser');await p.locator('#qa-token').fill(qa.tokens[id]);await p.locator('#qa-connect button').click();await p.waitForFunction(()=>document.querySelector('#board').dataset.revision==='0');return p;};
    const a=await open('qa-left',{width:1280,height:800}),b=await open('qa-right',{width:390,height:844});
    const get=async id=>(await(await fetch(qa.url+'/qa/view',{headers:{Authorization:'Bearer '+qa.tokens[id]}})).json()).view;
    const first=await get('qa-left');assert.equal(first.fighters.left.charge,15);
    assert.equal(await b.locator('#qa-faction').isDisabled(),true);
    const key={human:'vow',dwarf:'resonance',elf:'wind',lizard:'venom'}[faction];const icon=a.locator('#qa-faction img');await icon.evaluate(n=>n.decode());if(key!=='venom')assert.deepEqual(await icon.evaluate(n=>[n.naturalWidth,n.naturalHeight]),[256,256]);assert.ok((await icon.getAttribute('src')).endsWith('/ability-'+key+'.webp'));assert.ok((await a.locator('#qa-faction').getAttribute('title')).includes({human:'Клятва возмездия',dwarf:'Резонанс рун',elf:'Лесной ветер',lizard:'Ядовитый укус'}[faction]));
    await a.locator('#qa-faction').click();
    if(faction==='dwarf'){
     const cells=first.board.typ.flatMap((t,i)=>t===3?[i]:[]).slice(0,2);assert.ok(cells.length);
     await a.locator('.qa-cell[data-cell="'+cells[0]+'"]').click();await a.locator('#qa-cancel').click();assert.equal((await get('qa-left')).revision,0);
     await a.locator('#qa-faction').click();for(const i of cells)await a.locator('.qa-cell[data-cell="'+i+'"]').click();
     await a.locator('#qa-rune-confirm').click();
    }
    if(faction==='elf'){
     const tiles=first.board.typ.map((type,i)=>type<0?null:{id:i,type,value:first.board.val[i]});let cell=-1;
     for(let i=0;i<30;i++)if(i%6!==5&&T.wind(tiles,i,-1)){cell=i;break;}
     assert.ok(cell>=0);await a.locator('.qa-cell[data-cell="'+cell+'"]').click();await a.locator('#qa-wind-ccw').click();
    }
    await Promise.all([a,b].map(p=>p.waitForFunction(()=>document.querySelector('#board').dataset.revision==='1')));
    const A=await get('qa-left'),B=await get('qa-right');assert.deepEqual(A.board,B.board);assert.deepEqual(A.effects,B.effects);assert.equal(A.deadlineMs,first.deadlineMs);assert.equal(A.fighters.left.charge,0);
    if(faction!=='lizard'){for(const page of [a,b]){await page.waitForFunction(()=>document.querySelector('#board').dataset.nationalFxRevision==='1');assert.ok((await page.locator('#board').getAttribute('data-national-fx-kinds')).includes(key));}}
    if(faction==='dwarf'){assert.ok(A.board.runes.some(Boolean));assert.equal(await a.locator('.qa-rune.mine').count(),A.board.runes.filter(Boolean).length);assert.equal(await b.locator('.qa-rune.enemy').count(),A.board.runes.filter(Boolean).length);}
    if(faction==='human')assert.match(await b.locator('#fighter-right .qa-effects').textContent(),/Клятва/);
    if(faction==='lizard')assert.match(await b.locator('#fighter-left .qa-effects').textContent(),/слоёв: 1/);
    assert.equal(await a.locator('#qa-faction').isDisabled(),true);assert.deepEqual(errors,[]);cases++;
   }finally{for(const c of contexts)await c.close();await qa.stop();}
  }
  console.log('HM_TACTICAL_BROWSER_QA '+JSON.stringify({cases,desktop:true,mobileViewport:true,sharedViews:true,runeSelection:true,windDirection:true,cancel:true,fixtureCharge:true,public:false}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
