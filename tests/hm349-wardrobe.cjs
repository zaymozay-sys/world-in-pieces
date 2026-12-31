const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 const p=await browser.newPage();
 p.on('pageerror',e=>console.error(e.message));
 p.setDefaultTimeout(30000);
 await p.route('**/online/winter/*.png',r=>r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg"/>'}));
 await p.route("**/online/knights349.webp",r=>r.fulfill({path:"ops/faces349/knights.webp"}));
 await p.goto(process.env.HM_TEST_URL||'http://127.0.0.1:18739/#dev-scr-village',{waitUntil:'domcontentloaded'});
 await p.evaluate(()=>{
  Object.assign(Profile.data,{faction:'human',gender:'m',name:'Тест'});
  Screens.open('village');
  document.querySelector('[data-tab="wardrobe"]').click();
 });
 assert.equal(await p.locator('[data-apply-face]').count(),0);
 for(const [width,height,gender] of [[320,568,'m'],[844,390,'f'],[390,844,'f']]){
  await p.setViewportSize({width,height});
  await p.evaluate(g=>{
   window.hmWinter={gender:g}; Profile.data.gender=g;
   Screens.open('village');
   document.querySelector('[data-tab="wardrobe"]').click();
  },gender);
  for(const k of ['classic','winter']){
   const before=await p.evaluate(()=>Profile.data.cosmetics.portrait);
   await p.locator('[data-preview-face='+k+']').click();
   assert.equal(await p.evaluate(()=>Profile.data.cosmetics.portrait),before);
   await p.locator('[data-apply-face]').click();
   assert.equal(await p.evaluate(()=>Profile.data.cosmetics.portrait),k);
   assert.equal(await p.locator("#l-player image[href*=knights349]").count(),k==="winter"?1:0);
   assert.equal(await p.evaluate(()=>Figures.ownAvatar('human-'+Profile.data.gender,null).includes('/online/winter/')),k==='winter');
  }
  console.log(width,'PASS');
 }
 } finally {await browser.close()}
})();
