// WIP_URL points to index.html on a local test server.
const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
const overlaps=require('./control-overlap.cjs');
(async()=>{
 const browser=await launch();
 try{
 const p=await browser.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true,locale:'ru-RU',reducedMotion:'reduce'});
 const issues=[];
 p.on('pageerror',e=>issues.push(e.message));
 await p.goto(process.env.WIP_URL+'#dev-map-village',{timeout:90000});
 await p.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map);
 await p.evaluate(()=>{Profile.data.wins=100;Profile.data.xp=Hero.totalFor(51);Profile.data.coins=123456789;Screens.close()});
 const scenes='shop forge best tavern mill lighthouse chest junker library artistWorkshop jeweler valor kennel alchemist market village arena bank questJournal today wiki gear'.split(' ');
 for(const [width,height] of [[320,568],[568,320],[390,844],[1024,768]]){
  await p.setViewportSize({width,height});
  await p.evaluate(()=>{document.documentElement.style.fontSize=innerWidth===390?'125%':''});
  await p.waitForTimeout(260);
  for(const id of scenes){
   const errors=await p.evaluate(id=>{
    Screens.close();Inventory.close();
    if(id==='gear')Inventory.open('left',{armory:true});else Screens.open(id);
    const box=document.querySelector('.modal-back>.modal'),head=box.querySelector('header'),close=head.querySelector('button.close');
    const errors=[],r=close.getBoundingClientRect();
    if(!close.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))errors.push('close');
    if(box.scrollWidth>box.clientWidth+2)errors.push('width');
    const controls=[...head.querySelectorAll('h2,.wallet-head,button')].filter(n=>n.offsetWidth);
    for(const [i,a] of controls.entries())for(const b of controls.slice(i+1)){
     const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
     if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>2&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>2)errors.push('header collision');
    }
    return errors;
   },id);
   errors.push(...await p.evaluate(overlaps,'.modal-back>.modal'));
   if(errors.length)issues.push([width,id,errors.slice(0,3)]);
   if(process.env.HM_SHOTS&&['shop','forge','gear'].includes(id)&&width===320)await p.screenshot({path:process.env.HM_SHOTS+'/'+id+'.png'});
  }
  console.log(width,height,scenes.length,'windows',JSON.stringify(issues.slice(-5)));
 }
 assert.deepEqual(issues,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
