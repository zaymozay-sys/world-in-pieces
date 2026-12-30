const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await launch();
  try {
    const page=await browser.newPage({hasTouch:true});
    await page.setContent('<!doctype html><body></body>');
    await page.addStyleTag({path:'css/map-controls.css'});
    await page.evaluate(()=>{
      window.HMAccountClient={create:()=>({devices:async()=>{throw {status:401}}})};
    });
    await page.addScriptTag({path:'js/hm-online-account.js'});
    await page.click('#hm-account-button');
    await page.waitForSelector('#hm-account-email',{timeout:3000});
    for(const [width,height] of [[320,568],[740,360],[390,844],[1280,800]]){
      await page.setViewportSize({width,height});
      const dialog=page.locator('#hm-account-dialog');
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      assert.equal(await dialog.locator('[hidden]:visible').count(),0);
      await page.locator('#hm-account-email').fill('test@example.org');
    }
    await page.getByText('Закрыть',{exact:true}).click();
    assert.equal(await page.locator('#hm-account-dialog:visible').count(),0);
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
