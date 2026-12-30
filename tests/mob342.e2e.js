const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await launch();
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,reducedMotion:'reduce'});
 const base=process.env.WIP_URL||'file://'+require('path').resolve('index.html');
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>localStorage.setItem('wip-lang','ru'));
 await p.goto(base+'?layout=1#dev-map-village',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map);
 await p.evaluate(()=>{Screens.close();document.querySelector('#splash')?.remove()});
 for(const [width,height] of [[320,568],[568,320],[390,844],[844,390],[1280,800]]){
  await p.setViewportSize({width,height});
  await p.evaluate(()=>{
   const sp=MapView.map.spawns.find(s=>MapView.alive(s)&&!s.boss&&s.tier===1);
   const next=MapView.map.cells.find(c=>HexMap.dist(c,MapView.map.cells[sp.idx])===1);
   MapView.devTeleport(next.idx);
   MapView.devShowMonster(sp);
  });
  await p.waitForTimeout(300);
  const card=p.locator('#map-card .mcv');
  if(width<1000){
   for(let i=0;i<3;i++){
    if(i===0)await card.locator('[data-mc-more]').click({timeout:5000});
    for(const sel of ['[data-act=close]','[data-act=attack]','[data-mc-skin]']){
     const b=card.locator(sel);
     const r=await b.boundingBox();
     assert.ok(r&&r.x>=0&&r.y>=0&&r.x+r.width<=width+1&&r.y+r.height<=height+1,JSON.stringify([width,i,sel,r]));
     await b.click({trial:true,timeout:5000});
    }
    if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/skin'+i+'-'+width+'.jpg'});
    await card.locator('[data-mc-skin]').click();
   }
   await card.locator('[data-mc-more]').click();
  }
  if(width<1000){
   await p.waitForTimeout(600);
   assert.ok(await card.evaluate(e=>{
    const pt=MapView.worldPoint(Number(e.dataset.targetCell));
    const screen=new DOMPoint(pt.x,pt.y).matrixTransform(document.querySelector('#map-world').getScreenCTM());
    const r=e.getBoundingClientRect();
    return screen.x>0&&screen.y>0&&screen.x<innerWidth&&screen.y<innerHeight&&(screen.x<r.left-20||screen.y<r.top-20);
   }), 'mob obscured '+width);
  }
  console.log(width);
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/mob'+width+'.jpg'});
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
