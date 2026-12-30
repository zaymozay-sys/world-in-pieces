const assert=require('node:assert/strict');
const {launch}=require('../tools/browser');
(async()=>{
 const b=await launch();
 try{
 for(const solo of [true,false]){
  const page=await b.newPage({viewport:solo?{width:1440,height:900}:{width:390,height:844},hasTouch:!solo});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.WIP_URL+'#dev-fight-rat-2'+(solo?'-solo':''),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof MAIN_BATTLE!=='undefined'&&MAIN_BATTLE.fighters.right.monsterId==='rat'&&document.body.classList.contains('mode-battle'));
  const result=await page.evaluate(async solo=>{
   document.querySelector('#splash')?.remove();
   const b=MAIN_BATTLE;
   if(solo){
    const hp=b.fighters.right.hp;
    await b.petTurn();
    return [Profile.hasUsablePet(),Profile.petStay(),!!b.pet,Duo.on(),hp===b.fighters.right.hp];
   }
   Duo.setTab('pet');
   const p=Duo.pet;
   p.setAutopilot(false);
   const prev=p.rec.dealt;
   p.dealDamage('right',7,true);
   const text=document.querySelector('.duo-pet .pet-impact')?.textContent;
   const claw=!!document.querySelector('.duo-pet .pet-scratches');
   p.logEvent('left','Test');
   const logged=!!document.querySelector('.duo-pet .log-pet');
   const hit=p.rec.dealt-prev;
   b.showOverlay('Победа!');
   return [Duo.on(),hit,claw,!!text?.includes('−7'),logged,!!document.querySelector('.pet-totals')];
  },solo);
  console.log({solo,result,errors});
  assert.deepEqual(result,solo?[true,true,false,false,true]:[true,7,true,true,true,true]);
  assert.deepEqual(errors,[]);
  await page.close();
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
