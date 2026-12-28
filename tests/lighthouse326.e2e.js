// Run on an isolated local game page (WIP_URL ending in #dev-map).
const assert = require('node:assert/strict');
const { launch } = require('../tools/browser.js');
(async () => {
  const browser = await launch();
  try {
    const p = await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true,locale:'ru-RU'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(15000);
    await p.goto(process.env.WIP_URL,{timeout:60000});
    await p.waitForTimeout(1900);
    await p.evaluate(()=>Screens.open('lighthouse'));
    const click = s=>p.locator(s).click();
    await click('[data-tab=games]');
    const profile = ()=>p.evaluate(()=>JSON.stringify(Profile.data.lh));
    const before=await profile();
    assert.equal(await p.locator('.lh-seal svg').count(),5);
    for (const k of ['av','td','mr','dg','rp']) {
      await click('[data-lhdemo='+k+']');
      assert.ok(await p.locator('.lh-example').count());
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.ok(await p.locator('.lh-stage .lh-board').evaluate(board=>{
        const r=board.getBoundingClientRect();
        return [...board.querySelectorAll('.lh-cell')].every(cell=>{
          const c=cell.getBoundingClientRect();
          return c.right<=r.right+1 && c.bottom<=r.bottom+1 && Math.abs(c.width-c.height)<1;
        });
      }),k+' grid bounds');
      if (k==='rp') {
        const at=async i=>{
          const r=await p.locator('[data-lhrp="'+i+'"]').boundingBox();
          return {x:r.x+r.width/2,y:r.y+r.height/2};
        };
        const [startNode,...path]=await p.locator('.lh-example').evaluateAll(nodes=>nodes.sort((a,b)=>a.dataset.guide-b.dataset.guide).map(n=>Number(n.dataset.lhrp)));
        const c=await p.context().newCDPSession(p);
        await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[await at(startNode)]});
        for (const i of path) await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[await at(i)]});
        await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        assert.equal(await p.locator('.lh-stage.rp .lh-cell.on').count(),3);
      } else {
        const count=await p.locator('.lh-example').count();
        for (let i=0;i<count;i++) await p.locator('.lh-example').first().click();
        assert.equal(await p.locator('.lh-example').count(),0);
      }
      await click('[data-lhquit]');
      assert.equal(await profile(),before);
    }
    await click('[data-lhplay=dg]');
    const start=await profile();
    for (const selector of ['[data-tab=shop]','[data-lhquit]','.lh-house .close']) {
      p.once('dialog',d=>d.dismiss());
      await click(selector);
      assert.equal(await profile(),start);
      assert.equal(await p.locator('.lh-stage').count(),1);
    }
    for (let i=0;i<14&&!await p.locator('.lh-round-result').count();i++) {
      await p.locator('[data-lhdg]:enabled').first().click();
    }
    assert.equal(await p.locator('.lh-round-result').count(),1);
    const done=JSON.parse(await profile());
    assert.equal(done.rounds,1);
    await click('[data-lhplay=dg]');
    assert.equal(JSON.parse(await profile()).plays.dg,2);
    p.once('dialog',d=>d.accept());
    await click('[data-lhquit]');
    await p.evaluate(()=>{Profile.data.lh.plays.dg=3;Profile.data.lh.tickets=1;document.querySelector('[data-tab=games]').click()});
    for (const yes of [false,true]) {
      p.once('dialog',d=>yes?d.accept():d.dismiss());
      await click('[data-lhplay=dg]');
      assert.equal(JSON.parse(await profile()).tickets,yes?0:1);
    }
    p.once('dialog',d=>d.accept());
    await click('[data-lhquit]');
    await p.evaluate(()=>{
      Profile.data.chess=Chess.clean({game:{level:1,moves:['e2e4','e7e5'],over:true,result:'b'}});
      Screens.open('library');
    });
    await click('[data-tab=chess]');
    await click('[data-chess-review]');
    await click('[data-ply="1"]');
    assert.equal(await p.locator('.ch-scrub b').innerText(),'1 / 2');
    await click('[data-ply="-1"]');
    assert.equal(await p.locator('.ch-scrub b').innerText(),'0 / 2');
    assert.deepEqual(errors,[]);
    console.log('PASS 5 free tutorials, touch drag, exit guards, rewards, replay, ticket and chess');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
