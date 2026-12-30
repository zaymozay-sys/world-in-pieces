const assert=require('node:assert/strict');
const {launch}=require('../tools/browser');
(async()=>{
 const browser=await launch();
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,reducedMotion:'reduce'});
 await p.addInitScript(()=>location.protocol!=='about:'&&localStorage.setItem('wip-lang','ru'));
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 for(const [name,route,selector] of [['battle','fight-wolf-1-solo','#fighter-left .avatar'],['win','result-win','.result-panel'],['loss','result-loss','.result-panel'],['arena','map-village','.modal[data-scene=arena]']]){
 await p.goto('about:blank');
 await p.goto((process.env.WIP_URL||'file://'+require('path').resolve('index.html'))+'#dev-'+route,{waitUntil:'domcontentloaded'});
 if(name==='arena'){
 await p.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map);
 await p.evaluate(()=>{Profile.data.wins=100;Profile.data.xp=Hero.totalFor(21);Screens.open('arena')});
 }
 await p.locator(selector).first().waitFor({timeout:45000});
 await p.evaluate(()=>document.querySelector('#splash')?.remove());
 for(const [width,height] of [[320,568],[740,360],[390,844],[1280,800]]){
 await p.setViewportSize({width,height});await p.waitForTimeout(350);
 const box=p.locator(selector).first();
 const overflow=await box.evaluate(e=>e.scrollWidth-e.clientWidth);
 console.log(name,width,overflow);
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+name+width+'.jpg',animations:'disabled'});
 assert.ok(overflow<=2);
 if(name==='win'||name==='loss'){
   assert.ok(await p.locator('.to-map').evaluate(b=>{const r=b.getBoundingClientRect();return r.bottom<=innerHeight&&r.top>=0&&r.height>=44}));
   await p.locator('.battle-result .to-map').click({trial:true,timeout:3500});
  }
 }
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
