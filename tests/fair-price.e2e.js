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
    const uid=await p.evaluate(()=>{
      Screens.close();Profile.data.xp=Hero.totalFor(15);Profile.data.wins=25;
      Screens.todayPending();
      const e=Gear.makeEntry('guard-chest',1);Profile.addItem(e);
      Screens.openForge();return e.uid;
    });
    const snapshot=()=>p.evaluate(()=>JSON.stringify(Profile.data));
    const before=await snapshot();
    await p.locator('[data-pick="'+uid+'"]').tap({timeout:30000});
    const panel=p.locator('.forge-comparison');
    await panel.locator('summary').tap({timeout:30000});
    assert.match(await panel.innerText(),/Выручка за старую вещь/);
    for(const width of [320,390,1200]){
      await p.setViewportSize({width,height:740});
      assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }
    assert.equal(await snapshot(),before);
    assert.deepEqual(errors,[]);
    console.log('Forge mobile and desktop OK');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
