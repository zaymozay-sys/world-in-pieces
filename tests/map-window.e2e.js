// Verify camera streaming against the original hex coordinates in a sandbox.
const assert = require('node:assert/strict');
const path = require('node:path');
const {launch} = require('../tools/browser');
const url = process.env.WIP_URL || 'file://' + path.join(__dirname, '..', 'index.html');

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url+'#dev-map-meadow');
    await page.waitForFunction(() => typeof MapView !== 'undefined' && MapView.map && Profile.isSandbox());
    const inspect = async () => {
      await page.waitForTimeout(900);
      return page.evaluate(() => {
        const map = MapView.map;
        const terrain = document.querySelector('#l-terrain');
        const chunks = [...terrain.querySelectorAll('.ck')];
        const transform = document.querySelector('#map-world').getScreenCTM();
        const fog = new Set([...document.querySelectorAll('#l-fog .ck polygon:not(.lift)')].map(e => Number(e.dataset.i)));
        const visible = [...terrain.querySelectorAll('.ck')].filter(g => g.style.display !== 'none');
        const count = terrain.querySelectorAll('.hx').length;
        const keys = new Set(visible.map(g => g.dataset.ck));
        let checked = 0;
        for (const c of map.cells) {
          const {x,y} = HexMap.toPixel(c.q,c.r,34);
          const point = new DOMPoint(x,y).matrixTransform(transform);
          if (point.x<0 || point.y<0 || point.x>innerWidth || point.y>innerHeight) continue;
          const size = 8*34*Math.sqrt(3);
          const key = Math.floor(x/size)+','+Math.floor(y/size);
          if (!keys.has(key) || !terrain.querySelector('[data-ck="'+key+'"] .hx')) throw Error('Missing terrain '+c.idx);
          if (fog.has(c.idx) === MapView.known(c.idx)) throw Error('Incorrect fog '+c.idx);
          checked++;
        }
        const retained = chunks.filter(g=>g.style.display==='none' && g.childElementCount).length;
        return {count,total:map.cells.length,checked,retained,center:MapView.state.pos,keys:[...keys],known:map.cells.filter(c=>MapView.known(c.idx)).length};
      });
    };
    const artwork = () => page.evaluate(() => [...document.querySelectorAll('#l-deco .ck')]
      .filter(g => g.style.display !== 'none').map(g => g.innerHTML));
    const first = await inspect();
    const initialArt = await artwork();
    assert.ok(initialArt.some(Boolean));
    assert.ok(first.count < first.total && first.checked > 0 && !first.retained, JSON.stringify(first));
    const move = async (x,y,dx,dy) => {
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x+dx,y+dy,{steps:5});
      await page.mouse.up();
    };
    for(let i=0;i<3;i++) await move(310,600,-240,-360);
    const far = await inspect();
    assert.notDeepEqual(far.keys,first.keys);
    assert.equal(far.known,first.known);
    assert.equal(far.retained,0);
    for(let i=0;i<3;i++) await move(70,240,240,360);
    const back = await inspect();
    assert.deepEqual(back,first);
    assert.deepEqual(await artwork(),initialArt);
    const zoom = deltaY => page.evaluate(delta => {
      document.querySelector('#map-svg').dispatchEvent(new WheelEvent('wheel', {
        clientX:innerWidth/2,clientY:innerHeight/2,deltaY:delta,cancelable:true
      }));
    },deltaY);
    await zoom(500);
    const wide = await inspect();
    assert.ok(wide.checked > first.checked && wide.count > first.count);
    assert.equal(wide.known,first.known);
    await zoom(-500);
    assert.deepEqual(await inspect(),first);
    await page.setViewportSize({width:844,height:390});
    const rotated = await inspect();
    assert.ok(rotated.checked>0 && !rotated.retained);
    await page.evaluate(() => MapView.devRevealAll());
    await page.waitForTimeout(900);
    const rendering = await page.evaluate(() => {
      const hidden = [...document.querySelectorAll('#l-deco .ck')].filter(g=>g.style.display==='none');
      const ambient = [...document.querySelectorAll('#l-amb > *')].filter(g=>g.style.display==='none');
      const mobs = [...document.querySelectorAll('#l-mon .mon[data-i]')];
      const sp = MapView.map.spawns.find(s=>MapView.alive(s));
      const original = MapView.state.defeated[sp.id];
      MapView.state.defeated[sp.id] = Date.now()+60000;
      MapView.refreshMonsters();
      const retained = mobs.filter(e=>e.isConnected).length;
      const missing = !document.querySelector('#l-mon .mon[data-i="'+sp.idx+'"]');
      if (original === undefined) delete MapView.state.defeated[sp.id];
      else MapView.state.defeated[sp.id] = original;
      MapView.refreshMonsters();
      return {retained, total:mobs.length, missing,
        restored:!!document.querySelector('#l-mon .mon[data-i="'+sp.idx+'"]'),
        released:hidden.length>0 && hidden.every(g=>!g.childElementCount),
        sleeping:ambient.length, running:ambient.flatMap(g=>g.getAnimations({subtree:true})).length};
    });
    console.log('Map rendering',JSON.stringify(rendering));
    assert.ok(rendering.missing && rendering.restored && rendering.retained>0 && rendering.released);
    assert.ok(rendering.sleeping>0 && rendering.running===0);
    await page.evaluate(()=>MapView.devEnterTower(1));
    const tower = await inspect();
    assert.ok(tower.checked>0);
    assert.deepEqual(errors,[]);
    console.log('Map window OK',JSON.stringify({first,far,wide,rotated,tower}));
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
