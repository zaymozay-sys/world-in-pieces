const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await launch();
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.stack));
  await page.goto(process.env.WIP_URL+'#dev-map-village',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map);
  await page.evaluate(()=>{
   Screens.close();document.querySelector('#splash')?.remove();
   window.hmMapSearch=true;
  });
  const moved=await page.evaluate(async()=>{
   const {map,state}=MapView,origin=state.pos;
   for(const c of [...map.cells].sort((a,b)=>HexMap.dist(a,map.cells[origin])-HexMap.dist(b,map.cells[origin]))){
    if(!MapView.known(c.idx)||c.idx===origin||HexMap.dist(c,map.cells[origin])>8||c.building||!HexMap.passable(map,c.idx))continue;
    MapView.tap(c.idx);
    while(window.hmMapWalking())await new Promise(resolve=>setTimeout(resolve,50));
    if(state.pos!==origin)break;
   }
   const last=state.pos;window.hmOfferPending=true;MapView.tap(origin);
   return [last!==origin,last===state.pos,!MapView.inBattle];
  });
  assert.deepEqual(moved,[true,true,true]);assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
