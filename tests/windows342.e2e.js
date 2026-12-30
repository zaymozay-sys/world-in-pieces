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
 await p.evaluate(()=>{
   Profile.data.wins=50;
   Profile.data.accepted={...Profile.data.accepted,[Quests.list(Profile.data)[0].id]:true};
 });
 for(const [width,height] of [[320,568],[740,360],[390,844],[1280,800]]){
  await p.setViewportSize({width,height});
  await p.evaluate(()=>{Inventory.close();Screens.close();MapView.toast('Задание выполнено',5000)});
  assert.equal(await p.locator('#map-toast').evaluate(e=>getComputedStyle(e).pointerEvents),'none');
  for(const id of ['questJournal','valor','best','kennel','login','magic']){
   await p.evaluate(id=>{
    Screens.close();
    if(id==='magic') Inventory.open('left');
    else Screens.open(id);
   },id);
   const dialog=p.locator('.modal:visible').last();
   await dialog.waitFor({timeout:3000});
   if(id==='magic'){
    await p.locator('.spell-guide summary').click({timeout:20000});
    assert.ok(await p.locator('.spell-guide p:visible').count());
   }
   await p.waitForTimeout(200);
   const problems=await dialog.evaluate(e=>[e,...e.querySelectorAll('.journal-quest,.kennel-companions,.login-ribbon,.vfav-row,.spell-guide,.quest-journal .tabs')].filter(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2).map(x=>x.className));
   console.log(id,width,problems);
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+id+width+'.jpg',animations:'disabled'});
   assert.deepEqual(problems,[]);
  }
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
