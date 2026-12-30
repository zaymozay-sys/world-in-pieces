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
   const json=action==='overview'?{elo:1100,wins:3,played:4,online:5,battles:2,waiting:1,records:{peak:1100,streak:2,best:12},hall:[{ticket:'a'.repeat(32),name,faction:'elf',elo:1350,level:7,meetings:3}]}:
    action==='career'?{curve:[1100,1088,1076,1085],thanks:[{number,seal:1}],rivals:[{name,number,games:4}]}:
    api==='status'?{state:'idle'}:api==='history'?{totals:{wins:3,losses:1,draws:0},items:[{number,opponent:{name},endedAt:1000,result:'win'}]}:
    {character:{profile:{name:'Герой',level:6,faction:'human'}}};
   return r.fulfill({json});
  });
  await p.goto(new URL('/online/arena.html',process.env.WIP_URL).href,{waitUntil:'domcontentloaded'});
  await p.locator('#hall>summary').click({timeout:20000});
  await p.locator('#hall-list summary').first().click({timeout:9000});
  await p.locator('#call-hub summary').first().click();
  await p.locator('#call-hub canvas').waitFor();
  await p.locator('#call-hub summary').last().click();
  await p.locator('#call-hub select').first().selectOption('left');
  await p.locator('#call-hub select').nth(1).selectOption('large');
  for(const [width,height] of [[320,568],[568,320],[390,844],[844,390]]){
   await p.setViewportSize({width,height});
   await p.locator('#hall-list').scrollIntoViewIfNeeded();
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.ok(await p.locator('.call-pair').isVisible());
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/call'+width+'.jpg'});
  }
  await p.locator('#past>summary').click();
  await p.locator('#results summary').first().click();
  await p.locator('#results .call-box button').first().click();
  await p.getByText(/Печать отправлена/).first().waitFor();
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
