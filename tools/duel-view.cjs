const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'}),server=await require('../run.cjs')('127.0.0.1',0);
 const pages=[],errors=[];
 try{
  for(const link of server.links){
   const p=await browser.newPage({viewport:{width:1366,height:768}});
   pages.push(p);
   p.setDefaultTimeout(7000);
   p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
   p.on('response',r=>{if(r.status()>=400)console.error(r.status(),new URL(r.url()).pathname)});
   await p.goto(link);await p.click('#qa-queue');
  }
  for(const p of pages)await p.waitForSelector('#board .qa-cell');
  const p=pages[0];
  for(const [width,height] of [[1366,768],[390,844]]){
   await p.setViewportSize({width,height});
   await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   await p.screenshot({path:'views/'+width+'.png',fullPage:true});
   const rects=await p.evaluate(()=>['#board','#fighter-left','#fighter-right','#spellbar','#turn-timer'].map(k=>{const {x,y,width,height}=document.querySelector(k).getBoundingClientRect();return [k,x,y,width,height]}));
   console.log(rects);
   assert.equal(await p.locator('.fighter .avatar svg image').count(),2);
   assert.equal(await p.locator('.qa-cell').count(),36);
   assert.ok(rects[0][3]>150&&Math.abs(rects[0][3]-rects[0][4])<2);
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close();await server.stop()}
})();
