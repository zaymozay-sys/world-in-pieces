const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 const page=await browser.newPage();
 await page.route('https://test.invalid/**',r=>r.request().url().includes('.webp')?r.fulfill({path:'ops/hm005/collection349.webp'}):r.fulfill({body:'<meta name="viewport" content="width=device-width"><div id="hall"></div>',contentType:'text/html'}));
 await page.goto('https://test.invalid/#gift='+'1'.repeat(64));
 await page.addScriptTag({path:'ops/hm005/faces-ui.js'});
 await page.evaluate(()=>{
  const data={points:10,owned:[],catalog:['sun','moon','sea','fire'].map(sku=>({sku,name:sku,price:10}))};
  HMFaces.mount(document.querySelector('#hall'),{async social(action,c){
   if(action!=='faces')throw Error();
   if(c.op==='claim')data.owned=['sun'];
   if(c.op==='wear')data.chosen=c.sku;
   return data;
  }});
 });
 const click=name=>page.getByRole('button',{name,exact:true}).click({timeout:5000});
 await click('Принять подарок');await click('Надеть');
 for(const [width,height] of [[320,568],[568,320],[390,844],[844,390]]){
  await page.setViewportSize({width,height});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('button')].every(x=>x.offsetHeight>=44)));
 }
 await click('Снять');
 console.log('PASS gift link, wear, remove, four mobile sizes');
 }finally{await browser.close()}
})();
