const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await launch();
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,reducedMotion:'reduce'});
 const base=process.env.WIP_URL||'file://'+require('path').resolve('index.html');
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>localStorage.setItem('wip-lang','ru'));
 await p.goto(base+'?layout=1#dev-map-village',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map);
 await p.evaluate(()=>{Screens.close();document.querySelector('#splash')?.remove()});
 await p.evaluate(()=>{
   Profile.data.wins=50;
   Profile.data.accepted={...Profile.data.accepted,[Quests.list(Profile.data)[0].id]:true};
 });
 p.setDefaultTimeout(6000);
 await p.setViewportSize({width:320,height:568});
 await p.evaluate(()=>Screens.open('best'));
 await p.locator('[data-bq]').focus();
 await p.evaluate(()=>{
   Object.defineProperty(visualViewport,'height',{configurable:true,value:285});
   visualViewport.dispatchEvent(new Event('resize'));
 });
 await p.waitForSelector('[data-keyboard-panel]');
 const rect=await p.locator('[data-bq]').boundingBox();
 assert.ok(rect.y>=0 && rect.y+rect.height<=286,JSON.stringify(rect));
 await p.evaluate(()=>{
   delete visualViewport.height;
   visualViewport.dispatchEvent(new Event('resize'));
 });
 await p.waitForSelector('[data-keyboard-panel]',{state:'detached'});
 await p.evaluate(()=>{
   Screens.close();
   Profile.data.coins=50000;
   Profile.addItem(Gear.makeEntry('sword-novice',1));
   Screens.openShop();
 });
 const before=await p.evaluate(()=>Profile.data.coins);
 await p.locator('[data-tryon^="shop:"]:visible').first().click();
 await p.locator('.tryon-act [data-buy-cat]').click({trial:true});
 await p.locator('[data-act=tryon-close]').click();
 await p.locator('[data-tab=sell]').click();
 await p.locator('[data-sale-pick]').first().click();
 await p.locator('[data-sale-act=review]').click();
 await p.waitForTimeout(250);
 assert.ok(await p.locator(".sale-warning").evaluate(e=>{
   const r=e.getBoundingClientRect();
   return e.contains(document.elementFromPoint(r.x+r.width/2,r.top+3));
 }));
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+"/review.jpg"});
 for(const [width,height] of [[320,568],[740,360],[390,844],[1280,800]]){
   await p.setViewportSize({width,height});
   await p.locator('[data-sale-act=confirm]').click({trial:true});
   await p.locator('[data-sale-act=cancel]').click({trial:true});
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/sale'+width+'.jpg'});
 }
 await p.locator('[data-sale-act=cancel]').click();
 assert.equal(await p.evaluate(()=>Profile.data.coins),before);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
