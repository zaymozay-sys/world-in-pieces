const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await launch();
  try {
    const p=await browser.newPage({viewport:{width:360,height:740},locale:'ru-RU',reducedMotion:'reduce',isMobile:true,hasTouch:true});
    const errors=[];
    p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
    await p.goto(process.env.WIP_URL+'#dev-map-village',{timeout:90000});
    await p.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map);
    await p.evaluate(()=>{Profile.data.xp=Hero.totalFor(10);Profile.data.wins=100;Profile.data.coins=100000000;Screens.close();Screens.openShop()});
    const result=await p.evaluate(()=>{
      const q=s=>document.querySelector(s), data=Profile.data;
      const btn=q('[data-buy-wear]:enabled'), key=btn.dataset.buyWear;
      const n=data.items.length, coins=data.coins, old=Object.values(data.loadout).filter(Boolean);
      btn.click();
      const spent=coins-data.coins;
      q('[data-buy-wear="'+key+'"]')?.click();
      const item=data.items.at(-1);
      return [spent>0,data.coins===coins-spent,data.items.length-n,!!Profile.equippedUid(item.uid),old.every(u=>!!Profile.item(u))];
    });
    assert.deepEqual(result,[true,true,1,true,true]);
    await p.waitForTimeout(650);
    await p.evaluate(()=>document.querySelector('[data-buy-cat]:enabled').click());
    await p.locator('[data-act=tryon-close]').tap({timeout:30000});
    assert.ok(await p.evaluate(()=>!Profile.equippedUid(Profile.data.items.at(-1).uid)));
    await p.waitForTimeout(650);
    await p.evaluate(()=>document.querySelector('[data-buy-wear]:enabled').closest('.card').querySelector('[data-buy-cat]').click());
    await p.locator('[data-wear-uid]').tap({timeout:30000});
    assert.ok(await p.evaluate(()=>!!Profile.equippedUid(Profile.data.items.at(-1).uid)));
    assert.ok(await p.evaluate(()=>{Screens.close();document.querySelector('[data-mdo=gear-tab]').click();return Inventory.inArmory}));
    assert.deepEqual(errors,[]);
    console.log('Armory OK');
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
