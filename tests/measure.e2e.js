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
    const data=await p.evaluate(()=>{
      const before=GearValue.equipped(Profile.gear());
      document.querySelector('[data-buy-wear]:enabled').closest('.card').querySelector('[data-tryon]').click();
      const label=document.querySelector('.gear-estimate[data-power-change]');
      const delta=Number(label.dataset.powerChange);
      const width=label.scrollWidth<=label.clientWidth+1;
      document.querySelector('.tryon-back [data-buy-wear]').click();
      const after=GearValue.equipped(Profile.gear());
      Screens.close();
      Inventory.open('left',{armory:true});
      const summary=document.querySelector('.gear-estimate summary').textContent;
      return [delta,after-before,width,summary.includes(String(after))];
    });
    assert.ok(Number.isFinite(data[0]));
    assert.deepEqual(data,[data[0],data[0],true,true]);
    assert.deepEqual(errors,[]);
    console.log('Power estimate OK',data);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
