// Browser checks of next-tier purchases and pet food on the second board.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url=process.env.WIKI_TEST_URL||'http://127.0.0.1:8765/';
async function open(browser){
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('wip-lang','ru'));
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof MapView!=='undefined'&&typeof MAIN_BATTLE!=='undefined'&&Profile.data&&typeof Duo!=='undefined');
  return {page,errors};
}
async function foodFixture(page,first){
  // Use the built-in initiative override only in this disposable browser context.
  // Start both boards and perform the first click in one JS task: no random AI
  // turn or animation may finish in between. All eligibility and stock checks
  // still run through the actual game's useElixir implementation.
  return page.evaluate(first=>{
    if(Tutorial.active)Tutorial.finish(false);
    const d=Profile.data;
    Object.assign(d,{faction:'dwarf',gender:'m',name:'Тест',wins:20,xp:Hero.totalFor(95),tutorial:{done:true},petChoice:'tamed',petStay:false});
    d.pet=Object.assign(Pets.makePet('wolf',10),{xp:300});
    const foodKey=Elixirs.key('food',10);delete Profile.data.elixirs.bag[foodKey];
    Profile.addElixir('food',10,2);Profile.save();
    Screens.close();document.getElementById('splash')?.remove();
    const saved=RULES.firstMove;
    try{
      RULES.firstMove=first;
      MapView.startSpecial({id:'wraith',tier:10,lvl:95});
      if(!Duo.on()||!Duo.pet)throw Error('Duo pet board not created');
      Duo.pet.setAutopilot(false);
      const f=Duo.pet.fighters.left, key=Elixirs.key('food',10),before=f.dmg,stock=Profile.data.elixirs.bag[key];
      const gate={busy:MAIN_BATTLE.busy,turn:MAIN_BATTLE.turnSide,over:MAIN_BATTLE.over,petOver:!!Duo.state.result.pet,petHp:f.hp};
      const ok=MAIN_BATTLE.useElixir('food',10),after=f.dmg,again=MAIN_BATTLE.useElixir('food',10);
      return {first,gate,ok,again,before,after,stock,remaining:Profile.data.elixirs.bag[key],fed:f.fedBonus,afterRepeat:f.dmg};
    }finally{RULES.firstMove=saved;}
  },first);
}
(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    const {page,errors}=await open(browser);
    await page.evaluate(()=>{
      if(Tutorial.active)Tutorial.finish(false);
      Object.assign(Profile.data,{faction:'dwarf',xp:Hero.totalFor(19),coins:200000});
      Profile.save();Screens.close();document.getElementById('splash')?.remove();Screens.openShop();
    });
    await page.waitForSelector('[data-cattier="3"]');
    assert.equal(await page.locator('[data-cattier].on').getAttribute('data-cattier'),'2');
    await page.locator('[data-cattier="3"]').click();
    const prep=await page.evaluate(()=>{
      const button=document.querySelector('[data-buy-cat]:not([disabled])');
      const count=Profile.data.items.length;
      button.click();
      const entry=Profile.data.items[Profile.data.items.length-1];
      return {bought:Profile.data.items.length===count+1,tier:entry.tier,wear:Hero.canWear(entry.tier,Profile.level()),resourceDisabled:document.querySelector('[data-restier="3"]').disabled};
    });
    assert.deepEqual(prep,{bought:true,tier:3,wear:false,resourceDisabled:true});
    console.log('PASS preparation: next-tier gear can be purchased two levels early, wear and resources stay gated');
    const result=await foodFixture(page,'left');
    console.log('PET_FOOD_LEFT '+JSON.stringify(result));
    assert.equal(result.gate.busy,false);assert.equal(result.gate.turn,'left');assert.equal(result.gate.over,false);assert.equal(result.gate.petOver,false);assert.ok(result.gate.petHp>0);
    assert.equal(result.stock,2);assert.equal(result.ok,true);assert.equal(result.again,false);
    assert.ok(Math.abs(result.after/result.before-1.25)<1e-9,JSON.stringify(result));assert.equal(result.afterRepeat,result.after);
    assert.equal(result.remaining,result.stock-1);assert.equal(result.fed,1.25);
    assert.deepEqual(errors,[]);
    console.log('PASS food: hero can feed pet on second board; damage increases once, one item consumed');
    await page.context().close();

    // A separate fresh context tests the opponent-first busy/input gate. No
    // artificially altered turn flags; the real startGame path sets busy.
    const blocked=await open(browser),deny=await foodFixture(blocked.page,'right');
    console.log('PET_FOOD_RIGHT '+JSON.stringify(deny));
    assert.equal(deny.gate.busy,true);assert.equal(deny.gate.over,false);assert.equal(deny.gate.petOver,false);assert.ok(deny.gate.petHp>0);
    assert.equal(deny.stock,2);assert.equal(deny.ok,false);assert.equal(deny.again,false);
    assert.equal(deny.remaining,deny.stock);assert.equal(deny.after,deny.before);assert.equal(deny.afterRepeat,deny.before);
    assert.deepEqual(blocked.errors,[]);
    console.log('PASS food gate: opponent starts, both requests refused without consuming items');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
