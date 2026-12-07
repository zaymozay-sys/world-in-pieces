// Browser: real alchemist basket, two power elixirs per brew, unchanged health recipe.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch}=require('../tools/browser');
const url=process.env.WIP_URL||'file://'+path.join(__dirname,'..','index.html');
(async()=>{
 const b=await launch();
 try{
  const p=await b.newPage({viewport:{width:390,height:844},locale:'ru-RU',reducedMotion:'reduce'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url+'#dev-map-village');
  await p.waitForFunction(()=>typeof Profile!=='undefined'&&typeof Screens!=='undefined'&&!!MapView.map);
  const initial=await p.evaluate(()=>{
   Profile.data.coins=100000;
   Profile.data.xp=Hero.totalFor(1);
   Profile.data.resources={};
   Profile.data.elixirs.bag={};
   Profile.addRes('fang',1,4);
   Profile.addRes('hide',1,2);
   Screens.open('alchemist');
   return {coins:Profile.data.coins,fee:Elixirs.price(1,'power'),healthFee:Elixirs.price(1,'health')};
  });
  const inc=k=>p.locator('[data-sh="inc"][data-sh-id="alchemist"][data-sh-key="'+k+':1"]');
  const pay=p.locator('[data-sh="pay"][data-sh-id="alchemist"]');
  await inc('power').click();
  assert.match(await p.locator('.sh-lines').innerText(),/×\s*2/);
  await pay.click();
  const state=()=>p.evaluate(()=>({coins:Profile.data.coins,power:Profile.data.elixirs.bag['power:1']||0,health:Profile.data.elixirs.bag['health:1']||0,fang:Profile.res('fang',1),hide:Profile.res('hide',1)}));
  assert.deepEqual(await state(),{coins:initial.coins-initial.fee,power:2,health:0,fang:2,hide:2});
  // Reopen the alchemist explicitly; the map may redraw after the receipt.
  // Use one browser task for each independent transaction, with actual DOM handlers.
  const second=await p.evaluate(()=>{
    Screens.close();Screens.open('alchemist');
    const click=(sel)=>{const e=document.querySelector(sel);if(!e||e.disabled)throw Error('Missing/disabled '+sel+' screen='+Screens.screen);e.click();};
    const power='[data-sh="inc"][data-sh-id="alchemist"][data-sh-key="power:1"]';
    const pay='[data-sh="pay"][data-sh-id="alchemist"]';
    click(power);click(power);
    const blocked=document.querySelector(pay)?.disabled;
    click('[data-sh="dec"][data-sh-id="alchemist"][data-sh-key="power:1"]');
    click('[data-sh="inc"][data-sh-id="alchemist"][data-sh-key="health:1"]');
    click(pay);
    return {blocked,receipt:document.querySelector('.brew-receipt')?.textContent};
  });
  assert.equal(second.blocked,true,'not enough for two brews');
  assert.match(second.receipt||'',/3/);
  assert.deepEqual(await state(),{coins:initial.coins-2*initial.fee-initial.healthFee,power:4,health:1,fang:0,hide:0});
  assert.deepEqual(errors,[]);
  console.log('Alchemist: power double output, exact debit, insufficient stock, mixed basket and receipt OK');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
