const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await launch();
 try{
 const p=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'});
 if(process.env.LEFT)await p.addInitScript(()=>localStorage.setItem('call-hand','left'));
 const base=new URL(process.env.WIP_URL).origin;
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,160))});
 const f={name:'Герой',faction:'human',level:6,hp:100,max:100,counts:{sapphire:2,ruby:2,emerald:2},buffs:[],spells:['lightning'],stats:{}};
 const view={v:2,revision:1,ruleId:'hm-live',matchId:'test1',you:'left',turn:'right',moves:1,board:{typ:Array.from({length:36},(_,i)=>i%4),val:Array(36).fill(1)},fighters:{left:f,right:{...f,name:'Горный странник'}}};
 let state='matched';
 await p.route('**/online/**',r=>{
  const name=new URL(r.request().url()).pathname.slice(1);
  return r.fulfill({path:path.resolve(process.env.PACK,name)});
 });
 await p.route('**/api/v1/**',r=>r.fulfill({json:{}}));
 await p.route('**/qa/**',r=>{
  const api=new URL(r.request().url()).pathname.split('/').pop();
  const json=api==='hero'?{character:{profile:{name:'Герой',level:6,faction:'human'}}}:api==='history'?{items:[{matchId:'test1',moves:34,stats:{damage:48,heal:8,casts:3},series:{win:2,draw:0,loss:1},number:'000000000123',rating:{delta:12,elo:1012}}]}:api==='status'?{state,honor:{left:1000,right:1250},view:state==='matched'?{...view,deadlineMs:Date.now()+9000}:undefined,code:'a'.repeat(32),since:Date.now()-3000}:{};
  return r.fulfill({json});
 });
 const snap=async name=>{
  for(const [width,height] of [[320,568],[568,320],[390,844],[844,390]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(350);
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+name+width+'.jpg'});
   if(process.env.LEFT&&name==='turn'&&width>height){
    const magic=await p.locator('#spellbar').boundingBox(),field=await p.locator('#board').boundingBox();
    assert.ok(magic.x+magic.width<=field.x+1,JSON.stringify({magic,field}));
   }
   if(name==='result')for(const id of ['#arena-return','#arena-rematch'])assert.ok(await p.locator(id).evaluate(e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e}));
  }
 };
 await p.goto(base+'/online/battle.html#hm-arena',{waitUntil:'domcontentloaded',timeout:90000});
 await p.waitForSelector('#duel-intro');
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/intro.jpg'});
 await p.waitForSelector('#turn-timer[data-urgent=yes]',{timeout:45000});
 await snap('turn');
 await p.evaluate(()=>dispatchEvent(new Event('offline')));
 assert.ok(await p.locator('#turn-timer').isHidden());
 await snap('offline');
 view.revision++;view.result={winner:'left'};
 await p.evaluate(()=>dispatchEvent(new Event('online')));
 await p.waitForSelector('#arena-result small',{timeout:10000});
 assert.match(await p.locator('#arena-result').textContent(),/1012.*\+12/);
 await p.waitForSelector('#arena-rematch');
 assert.match(await p.locator('#arena-result').textContent(),/врага 48/);
 assert.match(await p.locator('#arena-result').textContent(),/№ 123\b/);
 await snap('result');
 for(state of ['queued','invited']){
  await p.goto(base+'/online/arena.html?'+state,{waitUntil:'domcontentloaded'});
  await p.waitForSelector(state==='queued'?'#queue-clock':'#linkbox',{timeout:10000});
  await snap(state);
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
