const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await launch();
  try {
    const p=await browser.newPage({viewport:{width:360,height:740},locale:'ru-RU',isMobile:true,hasTouch:true});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(process.env.WIP_URL+'#dev-map-village',{timeout:90000});
    await p.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map);
    await p.evaluate(()=>{Screens.close();Profile.data.xp=0;Screens.openShop()});
    for(const level of [1,30,31,51,71,100]){
      const ids=await p.evaluate(l=>{
        Profile.data.xp=Hero.totalFor(l);
        Screens.refresh();
        return [...document.querySelectorAll('[data-guide-set]')].map(b=>b.dataset.guideSet);
      },level);
      console.log(level,ids);
      if(level===1)assert.equal(ids.length,4);
      if(level===30)assert.ok(!ids.includes('mage'));
      if(level===31)assert.ok(ids.includes('mage'));
      if(level>=51)assert.ok(ids.includes('tracker'));
    }
    const filters=p.locator(".shop-gear details.catalog-options:not([open]) > summary");
    if(await filters.count()) await filters.tap();
    await p.locator('.gear-guide summary').tap();
    await p.locator('[data-guide-set=tracker]').tap();
    assert.equal(await p.locator('[data-catsel=set]').inputValue(),'tracker');
    await p.locator('[data-catsel=set]').selectOption('all');
    assert.ok(await p.locator('[data-buy-cat]').count());
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
