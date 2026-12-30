const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await launch();
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,reducedMotion:'reduce'});
 const base=process.env.WIP_URL||'file://'+require('path').resolve('index.html');
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>localStorage.setItem('wip-lang','ru'));
 async function check(id,selector){
 for(const [width,height] of [[320,568],[740,360],[390,844],[1280,800]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(200);
  const box=p.locator(selector).first();
  await box.waitFor({timeout:5000});
  assert.ok(await box.evaluate(e=>e.scrollWidth<=e.clientWidth+1),id+" overflow "+width);
  if(id==="hero" && width<760)assert.equal(await p.locator(".reset:has([data-act=start])").evaluate(e=>getComputedStyle(e).position),"static");
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+id+width+'.jpg',animations:'disabled'});
  if(id==="hero")await p.locator("[data-act=start]").click({trial:true,timeout:5000});
 }
 }
 await p.goto(base);
 const skip=p.locator('[data-coach=skip]');await skip.click();await skip.click();
 await check('welcome','.modal:has(.fac-crest)');
 await p.locator('[data-pick-faction=elf]').click();
 await p.locator('button.primary[data-gender=f]').click();
 await p.locator('[data-nick]').fill('Лесная лучница');
 assert.ok(await p.locator('[data-act=start]').isEnabled());
 await check('hero','.modal:has([data-nick])');
 await p.goto(base+'?layout=1#dev-map-village',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map);
 await p.evaluate(()=>{Screens.close();document.querySelector('#splash')?.remove()});
 await p.locator('#m-more').click();
 await check('menu','#map-menu');
 await p.locator('[aria-controls=mm-sub-display]').click();
 await check('settings','#map-menu');
 await p.evaluate(()=>Screens.open('wiki'));
 await check('wiki','.modal:has([data-wq])');
 await p.locator('[data-wq]').fill('арена');
 assert.ok(await p.locator('.wiki-res button').count());
 await p.locator("[data-wclear]").click();
 assert.equal(await p.locator("[data-wq]").inputValue(),"");
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
