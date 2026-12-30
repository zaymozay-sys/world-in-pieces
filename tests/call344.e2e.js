const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await launch();
 try{
  const p=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,serviceWorkers:'block'});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  await p.route('**/online/**',r=>r.fulfill({path:path.resolve(process.env.PACK,new URL(r.request().url()).pathname.slice(1))}));
  await p.route('**/api/v1/**',r=>r.fulfill({json:{}}));
  const number='000000000004',name='Северный странник с дальних островов';
  await p.route('**/qa/**',r=>{
   const api=new URL(r.request().url()).pathname.split('/').pop();
   const action=r.request().postDataJSON()?.social?.action;
   const json=action==='highlights'?{card:{style:132,played:5,wins:3,losses:2}}:
    action==='list'?{friends:[{state:'friend',name,invitation:'b'.repeat(32),code:'c'.repeat(16),faction:'elf'}],code:'d'.repeat(16)}:
    action==='leaders'?{leaders:[{name,elo:1100,played:5,wins:3}],season:[],archive:[]}:
    action==='overview'?{elo:1100,wins:3,played:4,online:5,battles:2,waiting:1,records:{peak:1100,streak:2,best:12},hall:[{ticket:'a'.repeat(32),name,faction:'elf',elo:1350,level:7,meetings:3}]}:
    action==='career'?{curve:[1100,1088,1076,1085],thanks:[{number,seal:1}],rivals:[{name,number,games:4}]}:
    api==='status'?{state:'idle'}:api==='history'?{totals:{wins:3,losses:1,draws:0},items:[{number,opponent:{name},endedAt:1000,result:'win'}]}:
    {character:{profile:{name:'Герой',level:6,faction:'human'}}};
   return r.fulfill({json});
  });
  await p.goto(new URL('/online/arena.html',process.env.WIP_URL).href,{waitUntil:'domcontentloaded'});
  await p.locator('#hall>summary').click({timeout:20000});
  await p.locator('#hall-list summary').first().click({timeout:9000});
  const tab=k=>p.locator('[data-tab="'+k+'"]').click();
  await tab('fighter');
  await p.locator('#fighter-sheet summary').click();
  await p.locator('#fighter-sheet select').first().selectOption('2');
  await p.locator('#fighter-sheet button').first().click();
  await p.getByText('Сохранено',{exact:true}).waitFor();
  await p.locator('#call-hub summary').first().click();
  await p.locator('#call-hub canvas').waitFor();
  await p.locator('#call-hub summary').last().click();
  await p.locator('#call-hub select').first().selectOption('left');
  await p.locator('#call-hub select').nth(1).selectOption('large');
  await tab('duel');
  for(const [width,height] of [[320,568],[568,320],[390,844],[844,390]]){
   await p.setViewportSize({width,height});
   for(const key of ['leaders','friends','fighter','chronicle','past','duel']){
    await tab(key);
    const issues=await p.evaluate(()=>{
     const bad=[];
     const rects=[...document.querySelectorAll('main button,main summary,main select,main input:not([type=hidden])')].filter(e=>e.offsetWidth&&e.offsetHeight&&e.checkVisibility()&&!e.parentElement.closest("details:not([open]) > :not(summary)")).map(e=>[e,e.getBoundingClientRect()]);
     for(const [e,r] of rects){
      if(r.right>innerWidth+2||r.left< -2)bad.push(e.id+' overflow '+e.textContent.slice(0,25));
      for(const [f,b] of rects)if(e!==f&&!e.contains(f)&&!f.contains(e)&&Math.min(r.right,b.right)-Math.max(r.left,b.left)>3&&Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>3)bad.push([e.id||e.textContent.slice(0,10),f.id||f.textContent.slice(0,10)]);
     }
     return bad;
    });
    assert.deepEqual(issues,[],width+' '+key+' '+JSON.stringify(issues));
    if(process.env.SHOTS&&key==='fighter')await p.screenshot({path:process.env.SHOTS+'/hero'+width+'.jpg'});
   }
   await p.locator('#hall-list').scrollIntoViewIfNeeded();
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.ok(await p.locator('.call-pair').isVisible());
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/call'+width+'.jpg'});
  }
  await tab('past');
  await p.getByText(/№ 4 ·/).first().waitFor();
  await p.locator('#results summary').first().click();
  await p.locator('#results .call-box button').first().click();
  await p.getByText(/Печать отправлена/).first().waitFor();
  await tab('chronicle');
  await p.locator('#film-number').fill('4');
  const request=p.waitForRequest(r=>r.url().endsWith('/hero')&&r.postDataJSON()?.social?.action==='replay');
  await p.locator('#film-search button').click();
  assert.equal((await request).postDataJSON().social.code,number);
  if(process.env.SOAK){
   const dev=await p.context().newCDPSession(p);
   const sample=async()=>{
    await dev.send('HeapProfiler.collectGarbage');
    const {usedSize}=await dev.send('Runtime.getHeapUsage');
    return {usedSize,nodes:await p.locator('*').count()};
   };
   const before=await sample();
   for(let round=0;round<Number(process.env.SOAK);round++){
    await p.evaluate(()=>{for(const k of ['duel','fighter','past','chronicle','leaders','friends'])window.HMBanners.switchPage(k,false)});
    await p.waitForTimeout(125);
   }
   await tab('past');await p.waitForTimeout(500);
   const after=await sample();console.log({before,after});
   assert.ok(after.nodes<before.nodes+100);
   assert.ok(after.usedSize<before.usedSize+8000000);
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
