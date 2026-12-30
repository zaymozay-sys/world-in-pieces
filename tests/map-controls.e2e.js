const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await launch();
 try{
  const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,reducedMotion:'reduce'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{localStorage.setItem('wip-lang','ru');localStorage.setItem('wip-mini-pos','{"x":1,"y":0}')});
  await p.goto((process.env.WIP_URL||'file://'+require('path').resolve('index.html'))+'#dev-map-village',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map);
  await p.evaluate(()=>{Screens.close();document.querySelector('#splash')?.remove();if(document.querySelector('#map-mini').hidden)document.querySelector('#m-mini').click()});
  for(const [width,height] of [[320,568],[740,360],[390,844],[1280,800]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(400);
   for(let i=0;i<2;i++){
    await p.evaluate(()=>document.querySelector('#m-tools').click());
    await p.waitForTimeout(250);
    const m=await p.locator('#map-mini').boundingBox(),t=await p.locator('#map-tools').boundingBox();
    assert.ok(m&&m.y>=0&&m.y+m.height<=height);
    assert.ok(!t||m.x+m.width<=t.x+1||m.y>=t.y+t.height-1||m.y+m.height<=t.y+1,JSON.stringify({width,m,t}));
   }
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/map'+width+'.jpg'});
  }
  await p.evaluate(()=>MapView.toast('Проверка <b>текста</b>'));
  await p.locator('#m-more').click();await p.locator('[aria-controls="mm-sub-notices"]').click();
  assert.match(await p.locator('#mm-feed').textContent(),/<b>текста<\/b>/);
  await p.locator('[data-mdo="clear-notices"]').click();
  assert.equal(await p.locator('#mm-feed p').count(),0);
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
