const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await launch();
 try{
 const page=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,reducedMotion:'reduce'});
 const errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.addInitScript(()=>localStorage.setItem("wip-lang","ru"));
 await page.goto((process.env.WIP_URL||'file://'+require('path').resolve('index.html'))+'#dev-map-village');
 await page.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map);
 await page.evaluate(()=>{Profile.data.xp=Hero.totalFor(21);Profile.data.wins=100;Screens.close()});
 for(const [width,height] of [[320,568],[390,844],[740,360],[768,1024],[1280,800]]){
 await page.setViewportSize({width,height});
 await page.evaluate(()=>{Screens.close();MapView.devBuilding("arena");Screens.close()});
 const pos=await page.evaluate(()=>MapView.state.pos);
 await page.locator('#m-more').click();
 await page.evaluate(()=>MapView.toast('test <b>message</b>'));
 await page.locator('[aria-controls="mm-sub-notices"]').click();
 assert.ok((await page.locator('#mm-feed').textContent()).includes('<b>message</b>'));
 await page.locator('[data-mdo="clear-notices"]').click();
 assert.equal(await page.locator('#mm-feed p').count(),0);
 await page.locator('[aria-controls="mm-sub-nav"]').click();
 await page.locator('[data-mdo="buildings"]').click();
 await page.locator('#mm-buildings [data-building="arena"]').click({timeout:5000});
 assert.equal(await page.locator('.coach-ring').count(),1);
 assert.equal(await page.evaluate(()=>MapView.state.pos),pos);
 for(const id of ['shop','forge','bank','arena','tavern','mill','library','jeweler','mail','junker']){
 await page.evaluate(id=>{Screens.close();MapView.devBuilding(id)},id);
 await page.waitForTimeout(280);
 const info=await page.evaluate(()=>{
 const box=document.querySelector('.modal-back:not([hidden]) .modal');
 if(!box)return null;
 const overlap=[];
 const buttons=[...box.querySelectorAll('button')].filter(b=>b.offsetWidth&&b.offsetHeight&&getComputedStyle(b).visibility==='visible');
 for(const [i,a] of buttons.entries()){
   const r=a.getBoundingClientRect();
   for(const b of buttons.slice(i+1)){
     const t=b.getBoundingClientRect();
     const l=Math.max(0,r.left,t.left),u=Math.max(0,r.top,t.top);
     const w=Math.min(innerWidth,r.right,t.right)-l,h=Math.min(innerHeight,r.bottom,t.bottom)-u;
     if(w<=2||h<=2)continue;
     const stack=document.elementsFromPoint(l+w/2,u+h/2);
     if(stack.includes(a)&&stack.includes(b))overlap.push([a.innerText,b.innerText]);
   }
 }
 const close=box.querySelector('header button.close');
 const r=close?.getBoundingClientRect();
 const hit=r&&close.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
 return {overlap,title:box.querySelector('header')?.innerText.slice(0,16),overflow:box.scrollWidth-box.clientWidth,hit,small:[...box.querySelectorAll('button')].filter(b=>b.offsetWidth&&b.offsetHeight<32).length};
 });
 console.log(width,id,JSON.stringify(info));
 if(id==='mail')assert.ok(info.title.includes('Почта'));
 if(info?.overlap.length)await page.screenshot({path:'overlap-'+width+'-'+id+'.png'});
 assert.deepEqual(info?.overlap,[],width+' '+id);
 assert.ok(info?.hit && info.overflow<=1,width+' '+id);
 }
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})();
