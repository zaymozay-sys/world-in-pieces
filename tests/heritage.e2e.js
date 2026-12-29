const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await launch();
  try {
    const p=await browser.newPage({viewport:{width:360,height:740},locale:'ru-RU',isMobile:true,hasTouch:true});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(process.env.WIP_URL+'#dev-map-village',{timeout:90000});
    await p.waitForFunction(()=>typeof Profile!=='undefined'&&Profile.isSandbox()&&MapView.map);
    await p.evaluate(()=>{Screens.close();Profile.data.xp=0;Screens.todayPending();Screens.openShop()});
    p.on('pageerror',e=>console.error(e.message));
    const snapshot=()=>p.evaluate(()=>JSON.stringify(Profile.data));
    const before=await snapshot();
    await p.locator('.heritage>summary').tap({timeout:45000});
    await p.waitForSelector('.heritage-page',{timeout:30000});
    const result=await p.evaluate(()=>{
      const q=s=>document.querySelector(s),select=q('[data-album]');
      let skins=0;
      for(const id of Object.keys(Gear.SETS)){
        select.value=id;
        select.dispatchEvent(new Event('change',{bubbles:true}));
        const page=q('.heritage-page');
        if(!page.querySelector('.album-tactic')?.textContent || page.textContent.includes('undefined') || !page.querySelector('.figure') ||
          page.querySelectorAll('.heritage-items li').length!==Gear.ITEMS.filter(b=>b.set===id).length ||
          page.scrollWidth>page.clientWidth+2)throw Error(id+' '+page.textContent.slice(0,130));
        const quote=page.querySelector('.path-quote');
        quote.open=true;
        if(id==='guard' && quote.querySelectorAll('.savings-plan li').length!==4)throw Error('Missing savings scenarios');
        if(Gear.LOCKED_SETS.has(id) && quote.querySelector('.savings-plan'))throw Error('Drop treated as purchase');
        if(!quote.textContent.trim() || page.scrollWidth>page.clientWidth+2)throw Error(id+' quote');
        if(page.querySelector('.heritage-skin svg'))skins++;
      }
      return [select.options.length,skins];
    });
    assert.deepEqual(result,[18,7]);
    const bottom=p.locator('.heritage-items li').last();
    await bottom.scrollIntoViewIfNeeded();
    assert.ok(await bottom.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    await p.setViewportSize({width:1280,height:800});
    await p.locator('[data-album]').selectOption('tracker');
    assert.ok(await p.locator('.heritage-page details:not(.path-quote)').textContent().then(t=>t.includes('Усиление питомца')));
    assert.equal(await snapshot(),before);
    assert.deepEqual(errors,[]);
    console.log('Album OK',result);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
