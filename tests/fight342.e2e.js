const assert=require('node:assert/strict');
const {launch}=require('../tools/browser');
(async()=>{
 const browser=await launch();
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,reducedMotion:'reduce'});
 await p.addInitScript(()=>location.protocol!=='about:'&&localStorage.setItem('wip-lang','ru'));
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto((process.env.WIP_URL||'file://'+require('path').resolve('index.html'))+(process.env.WITH_PET?'#dev-fight-wolf-1':'#dev-fight-wolf-1-solo'),{waitUntil:'domcontentloaded'});
 await p.waitForSelector('#fighter-left .avatar',{timeout:90000});
 await p.evaluate(()=>{
  document.querySelector('#splash')?.remove();
  fighters.left.buffs=[{kind:'power',turns:2,pct:10},{kind:'weaken',turns:3,pct:-10}];
  fighters.left.magic=true;renderBadge('left');
 });
 for(const [width,height] of [[320,568],[568,320],[390,844],[844,390],[360,640],[667,375],[1280,800]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(500);
  const problems=await p.evaluate(()=>{
   const boxes=[...document.querySelectorAll('#board,#spellbar button,#bagbar button,#more,#dock-menu')].filter(e=>e.offsetWidth);
   return boxes.filter(e=>{
    const r=e.getBoundingClientRect();
    return r.top < -1 || r.left < -1 || r.right>innerWidth+1 || r.bottom>innerHeight+1;
   }).map(e=>[e.id||e.className,e.getBoundingClientRect().toJSON()]);
  });
  console.log(width,problems);
  if(width===568 || width===844){
   await p.locator("#more").click({timeout:12000});
   await p.locator("#more-menu [data-do=log]").click({trial:true,timeout:12000});
   await p.locator("#more").click();
  }
  assert.deepEqual(problems,[]);
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/fight'+width+'.jpg',animations:'disabled'});
 }
 await p.setViewportSize({width:844,height:390});
 await p.waitForTimeout(450);
 await p.locator('#fighter-right .avatar').click();
 for(const [width,height] of [[320,568],[568,320],[390,844]]){
  await p.setViewportSize({width,height});
  await p.waitForTimeout(500);
  const card=p.locator('.fi-pop');
  const r=await card.boundingBox();
  assert.ok(r&&r.x>=0&&r.y>=0&&r.x+r.width<=width+1&&r.y+r.height<=height+1,JSON.stringify(r));
  await card.locator('.fi-close').click({trial:true});
 }
 await p.locator('.fi-close').click();
 await p.locator('#fighter-left .avatar').click();
 await p.locator('.fi-effects').scrollIntoViewIfNeeded();
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/effects.jpg'});
 await p.locator('.fi-close').click();
 await p.evaluate(()=>{Profile.addElixir('health',1);Profile.addElixir('power',1);openElxMenu()});
 for(const [width,height] of [[320,568],[568,320]]){
  await p.setViewportSize({width,height});
  await p.locator('[data-elx-close]').click({trial:true});
  assert.ok(await p.locator('.elx-menu-box').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/elixir'+width+'.jpg'});
 }
 await p.locator('[data-elx-close]').click();
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
