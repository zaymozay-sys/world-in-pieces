// Регрессия компактных интерфейсов: узкий телефон, обе ориентации, планшет.
const controlOverlap = require('./control-overlap.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('../tools/browser.js');
const base = process.env.WIP_URL || 'file://' + path.join(__dirname, '..', 'index.html');
const sizes = [[320, 568], [390, 844], [568, 320], [844, 390], [768, 1024]];
const scenes = ['shop', 'forge', 'questJournal', 'today', 'tavern', 'mill', 'lighthouse', 'library', 'artistWorkshop', 'jeweler', 'junker', 'kennel', 'alchemist', 'market', 'village', 'arena', 'bank', 'valor', 'best', 'chest'];
function modalLayout() {
  const modal = document.querySelector('.modal-back > .modal');
  const header = modal.querySelector('header'), close = header.querySelector('button.close'), title = header.querySelector('h2');
  const body = modal.querySelector('.screen-body, .home-layout');
  const bounds = el => el && el.getBoundingClientRect();
  const inside = r => r && r.width > 0 && r.height > 0 && r.left >= -2 && r.right <= innerWidth + 2 && r.top >= -2 && r.bottom <= innerHeight + 2;
  const errors = [];
  if (!inside(bounds(modal))) errors.push('окно за экраном');
  const cr = bounds(close);
  if (!inside(cr)) errors.push('крестик за экраном');
  else {
    const hit = document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2);
    if (!hit || !close.contains(hit)) errors.push('крестик перекрыт');
    const minClose = matchMedia('(pointer: coarse)').matches ? 43 : 37;
    if (cr.width < minClose || cr.height < minClose) errors.push('маленький крестик');
  }
  if(header.classList.contains('window-head') && title && Math.abs((bounds(header).left+bounds(header).right-bounds(title).left-bounds(title).right)/2)>2)errors.push('заголовок не по центру');
  if (title && title.textContent.trim().length > 14 && bounds(title).width < 65) errors.push('слишком узкий заголовок: ' + Math.round(bounds(title).width));
  // Кошелёк, заголовок и кнопки не должны перекрывать друг друга.
  if (header.querySelector('.wallet-head')) {
    const items = [...header.querySelectorAll('h2, .wallet-head, .wiki-context-help, .valor-link, button.close')].filter(e => {
      const r = bounds(e); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
    });
    for (let i=0;i<items.length;i++) for (let j=i+1;j<items.length;j++) {
      const a=bounds(items[i]), b=bounds(items[j]);
      if (Math.min(a.right,b.right)-Math.max(a.left,b.left)>2 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2)
        errors.push('пересечение в шапке: '+(items[i].className||items[i].tagName)+' / '+(items[j].className||items[j].tagName));
    }
  }
  if (body) {
    if (body.clientHeight < 55) errors.push('нет места для содержимого: ' + body.clientHeight);
    if (body.scrollWidth > body.clientWidth + 3) {
      const br = bounds(body), offender = [...body.querySelectorAll('*')].find(e => {
        const r = bounds(e); return r.width > 0 && r.right > br.right + 4 && !e.closest('.tabs, .tier-picker');
      });
      errors.push('горизонтальное переполнение ' + body.scrollWidth + '/' + body.clientWidth + (offender ? ' ' + (offender.className.baseVal || offender.className || offender.tagName) : ''));
    }
  }
  if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('ширина страницы');
  return errors;
}
(async () => {
  const browser = await launch();
  const findings = [];
  try {
    for (const [width, height] of sizes) {
      const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      // На file:// разные query URL могут иметь отдельные области localStorage.
      // Задаём выбранную раскладку до запуска игры на каждом проверяемом URL.
      await ctx.addInitScript(() => { const mode = new URLSearchParams(location.search).get('audit'); if (mode === 'old' || mode === 'new') localStorage.setItem('wip-battle-dock', mode); });
      const p = await ctx.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.goto(base + '#dev-map-village');
      await p.waitForFunction(() => typeof Profile !== 'undefined' && Profile.data.testX10 === true && typeof MapView !== 'undefined' && !!MapView.map && document.body.classList.contains('mode-map'));
      // Впервые открытая подсказка читается целиком даже на телефоне лёжа.
      const hintVisible = await p.evaluate(() => {
        const wins = Profile.data.wins;
        Profile.data.wins = 0;
        Profile.data.tips = Profile.data.tips || {};
        delete Profile.data.tips['b:shop'];
        Screens.openShop();
        const box = document.querySelector('.modal .tip-box');
        const copy = box && box.querySelector('p');
        const pass = !!copy && box.getBoundingClientRect().height > 0 &&
          getComputedStyle(copy).webkitLineClamp === 'none' &&
          copy.scrollHeight <= copy.clientHeight + 2 && copy.scrollWidth <= copy.clientWidth + 2;
        Screens.close();
        Profile.data.wins = wins;
        return pass;
      });
      if (!hintVisible) findings.push(`${width}x${height} shop: подсказка обрезана или скрыта`);
      await p.evaluate(() => { Profile.data.wins = 100; Profile.data.xp = Hero.totalFor(51); Profile.data.coins = 10001234; });
      // Длинное сообщение помещается на экране, предупреждение не вытесняется обычным уведомлением.
      const notices = await p.evaluate(() => {
        const t = document.getElementById('map-toast');
        const message = 'Проверка: ' + 'Добыча возвращена. '.repeat(6);
        MapView.toast(message, 100);
        const r = t.getBoundingClientRect();
        const normal = t.textContent === message && !t.classList.contains('save-warning') && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && t.scrollWidth <= t.clientWidth + 2 && getComputedStyle(t).pointerEvents === 'none';
        MapView.toast('Проверка сохранения', 100, true);
        MapView.toast('Обычное сообщение', 100);
        const warning = t.classList.contains('save-warning') && t.textContent === 'Проверка сохранения';
        const keys = ['goal-strip', 'siege-strip'].every(id => {
          const n = document.getElementById(id); let clicks = 0;
          const capture = e => { e.stopImmediatePropagation(); clicks++; };
          n.addEventListener('click', capture, true);
          for (const key of ['Enter', ' ']) n.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles:true, cancelable:true}));
          n.removeEventListener('click', capture, true);
          return clicks === 2;
        });
        return { normal, warning, keys };
      });
      for (const [name, pass] of Object.entries(notices)) if (!pass) findings.push(`${width}x${height} map: уведомление/действие ${name}`);
      await p.waitForTimeout(120);
      // Название новой области помещается на экране, не перехватывает касания.
      const regions = await p.evaluate(() => {
        const map = MapView.map, start = MapView.state.pos;
        const target = map.cells.find(c => c.d > HexMap.VILLAGE_R && HexMap.TERRAIN[c.terrain]?.pass && !c.building && c.terrain !== 'village');
        if (!target) return { found: false };
        MapView.devTeleport(target.idx, 1);
        const banner = document.querySelector('.region-banner'), r = banner?.getBoundingClientRect();
        const result = { found: true, region: banner?.dataset.region === target.terrain && banner.textContent === HexMap.TERRAIN[target.terrain].name, bounds: !!r && r.width > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && getComputedStyle(banner).pointerEvents === 'none' };
        MapView.devTeleport(start, 1);
        const pin = document.getElementById('m-pin'), tip = document.getElementById('map-tip');
        pin.click();
        result.pinHint = tip.classList.contains('pin-hint') && tip.textContent.trim().length > 0;
        pin.click();
        result.normalHint = !tip.classList.contains('pin-hint') && tip.textContent.trim().length > 0;
        return result;
      });
      for (const [name, pass] of Object.entries(regions)) if (!pass) findings.push(`${width}x${height} map: область/подсказка ${name}`);
      // Погода: разные состояния, отдельное предупреждение и сохранение настроек.
      const weather = await p.evaluate(() => {
        const night = Sky.pref('night'), wx = Sky.pref('weather');
        const chip = document.getElementById('sky-chip'), win = document.getElementById('sky-win'), close = document.getElementById('sky-x'), toggle = document.getElementById('mm-skywin');
        const visible = !document.body.classList.contains('no-skywin');
        if (!visible) toggle.click();
        Sky.setPref('night', true); Sky.setPref('weather', true);
        MapView.devSky({hour:23,kind:'storm'});
        const r = win.getBoundingClientRect();
        const result = {
          states: !chip.hidden && chip.dataset.phase === 'night' && !!chip.querySelector('.sky-part-phase') && !!chip.querySelector('.sky-part-weather') && !!chip.querySelector('.sky-part-warning') && chip.classList.contains('warn'),
          bounds: r.width > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && chip.scrollWidth <= chip.clientWidth + 2,
          close: close.getBoundingClientRect().width >= 43
        };
        close.click();
        result.hidden = document.body.classList.contains('no-skywin') && localStorage.getItem('wip-skywin') === '0' && toggle.getAttribute('aria-pressed') === 'false';
        toggle.click();
        result.restored = !document.body.classList.contains('no-skywin') && toggle.getAttribute('aria-pressed') === 'true';
        Sky.setPref('night', false); Sky.setPref('weather', false); MapView.skyRefresh();
        result.disabled = chip.hidden;
        Sky.setPref('night', night); Sky.setPref('weather', wx); MapView.devSky(null);
        if (!visible) toggle.click();
        return result;
      });
      for (const [name, pass] of Object.entries(weather)) if (!pass) findings.push(`${width}x${height} map: погода ${name}`);
      // Мини-карта: крайняя сохранённая позиция не перекрывает нижнее управление.
      const mini = await p.evaluate(() => {
        const c = document.getElementById('map-mini'), toggle = document.getElementById('m-mini');
        const wasVisible = !c.hidden;
        if (!c.hidden) toggle.click();
        const previous = localStorage.getItem('wip-mini-pos');
        localStorage.setItem('wip-mini-pos', JSON.stringify({x:1,y:1}));
        toggle.click();
        const r = c.getBoundingClientRect(), top = document.querySelector('#map-view .map-top').getBoundingClientRect(), bottom = document.querySelector('#map-view .map-bottom').getBoundingClientRect();
        const fits = bottom.top - top.bottom >= r.height + 12;
        const result = { visible: !c.hidden && toggle.getAttribute('aria-pressed') === 'true', bounds: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= top.bottom - 1 && r.bottom <= innerHeight + 1 && (!fits || r.bottom <= bottom.top + 1) };
        toggle.click();
        result.hidden = c.hidden && toggle.getAttribute('aria-pressed') === 'false';
        if (previous === null) localStorage.removeItem('wip-mini-pos'); else localStorage.setItem('wip-mini-pos', previous);
        if (wasVisible) toggle.click();
        return result;
      });
      for (const [name, pass] of Object.entries(mini)) if (!pass) findings.push(`${width}x${height} map: мини-карта ${name}`);
      await p.locator('#m-more').click();
      for (const head of await p.locator('#map-menu .mm-head:not([hidden])').all()) {
        await head.click();
        const id = await head.getAttribute('aria-controls');
        assert.ok(await p.locator('#'+id).isVisible(), id);
        for (const issue of await p.evaluate(controlOverlap, '#map-menu')) findings.push(`${width}x${height} ${id}: ${issue}`);
        await head.click();
      }
      await p.locator('#mm-map-filters').click();
      const filters = p.locator('#mm-sub-map [data-map-filter]:not([data-map-filter="all"])');
      assert.equal(await filters.count(), 6);
      await p.locator('#mm-sub-map [data-map-filter="all"]').click();
      const ordinary = p.locator('#mm-sub-map [data-map-filter="ordinary"]');
      assert.equal(await ordinary.getAttribute('aria-pressed'), 'true');
      await ordinary.click();
      assert.equal(await ordinary.getAttribute('aria-pressed'), 'false');
      assert.equal(await p.locator('#map-view').evaluate(e => e.classList.contains('hide-map-ordinary')), true);
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('wip-map-filters')).ordinary), true);
      for (const filter of await filters.all()) {
        const layout = await filter.evaluate(e => ({ overflow: e.scrollWidth > e.clientWidth + 2, label: !!e.querySelector('.map-filter-label').textContent, state: !!e.querySelector('.map-filter-state').textContent }));
        if (layout.overflow || !layout.label || !layout.state) findings.push(`${width}x${height} map: неверная компоновка фильтра`);
      }
      await p.locator('#mm-sub-map [data-map-filter="all"]').click();
      assert.equal(await ordinary.getAttribute('aria-pressed'), 'true');
      assert.equal(await p.locator('#map-view').evaluate(e => e.classList.contains('hide-map-ordinary')), false);
      await p.locator('#map-menu .mm-head.g-gfx').click();
      for (const selector of ['#map-menu .mm-main', '#map-menu .mm-side']) {
        const r = await p.locator(selector).boundingBox();
        if (!r || r.x < -2 || r.y < -2 || r.x + r.width > width + 2 || r.y + r.height > height + 2) findings.push(`${width}x${height} map: меню за экраном ${selector}`);
      }
      await p.locator('#m-more').click();
      for (const scene of scenes) {
        await p.evaluate(id => { Screens.close(); Screens.open(id); }, scene);
        await p.locator('.modal-back > .modal').waitFor({ state: 'visible' });
        await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        for (const issue of await p.evaluate(controlOverlap, '.modal-back > .modal')) findings.push(`${width}x${height} ${scene}: ${issue}`);
        for (const issue of await p.evaluate(modalLayout)) findings.push(`${width}x${height} ${scene}: ${issue}`);
      }
      await p.evaluate(() => { Screens.close(); Inventory.open('left', { armory: true }); });
      const gear = p.locator('[data-itab="gear"]');
      if (await gear.isVisible()) await gear.click();
      for (const issue of await p.evaluate(modalLayout)) findings.push(`${width}x${height} armory: ${issue}`);
      await p.evaluate(() => Inventory.close());
      await p.evaluate(() => ItemInfo.open('base:sword-novice:1'));
      await p.locator('.icard .ic-nums').waitFor({state:'visible'});
      const prices=await p.locator('.icard .ic-nums').evaluate(e=>({count:e.children.length, cols:getComputedStyle(e).gridTemplateColumns.split(/\s+/).filter(track=>parseFloat(track)>0.5).length, overflow:e.scrollWidth>e.clientWidth+2}));
      if (prices.cols>prices.count || prices.overflow) findings.push(`${width}x${height} item: пустая колонка или переполнение ${JSON.stringify(prices)}`);
      await p.locator('.icard .ic-close').click();
      await p.locator('.item-info-back').waitFor({state:'detached'});
      for (const dock of ['old', 'new']) {
        await p.goto(base + '?audit=' + dock + '#dev-fight-wolf-1-solo');
        await p.waitForFunction(() => document.body.classList.contains('mode-battle') && !!document.querySelector('#board .tile'));
        await p.waitForFunction(() => Profile.data.testX10 === true);
        await p.evaluate(() => { for (let tier = 1; tier <= 10; tier++) { Profile.addElixir('health', tier, 2); Profile.addElixir('power', tier, 2); } for (const kind of ['scroll','scrollvenom','scrollregen','luck','dust','honeyjar','storm','stoneskin']) Profile.addConsumable(kind, 2); renderBag(); });
        await p.waitForFunction(() => document.querySelectorAll('#bagbar [data-elx]').length >= 20);
        await p.waitForTimeout(250);
        const bagMetrics = await p.evaluate(() => {
          const b = document.querySelector('#bagbar'), l = document.querySelector('.bag-arrow.l'), r = document.querySelector('.bag-arrow.r');
          const vertical = matchMedia('(orientation: landscape)').matches;
          const viewport = vertical ? b.parentElement : b;
          const hit = el => {
            const rect = el.getBoundingClientRect();
            const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
            return !!target && el.contains(target);
          };
          let reachable = true;
          if (vertical) {
            const last = b.querySelector('.bagitem:last-child');
            viewport.scrollTop = viewport.scrollHeight;
            reachable = viewport.scrollTop > 0 && !!last && hit(last);
            viewport.scrollTop = 0;
            reachable &&= hit(b.querySelector('.bagitem'));
          }
          return { vertical, reachable, width:b.clientWidth, scroll:b.scrollWidth, left:l.getBoundingClientRect().width, right:r.getBoundingClientRect().width, border:getComputedStyle(b.querySelector('.elixir')).borderTopWidth, scrollBorders:['scroll','scrollvenom','scrollregen','luck','dust','honeyjar','storm','stoneskin'].map(kind => { const e=b.querySelector('.'+kind); return e ? getComputedStyle(e).borderTopWidth : null; }) };
        });
        const scrollOk = bagMetrics.vertical
          ? bagMetrics.reachable && bagMetrics.scroll <= bagMetrics.width + 1 && !bagMetrics.left && !bagMetrics.right
          : bagMetrics.scroll > bagMetrics.width && bagMetrics.left && bagMetrics.right;
        if (!scrollOk || bagMetrics.border !== '0px' || bagMetrics.scrollBorders.some(x => x !== '0px')) findings.push(`${width}x${height} battle/${dock}: неверная прокрутка расходников ${JSON.stringify(bagMetrics)}`);
        for (const side of ['left','right']) {
          await p.locator('#fighter-'+side+' .avatar').click();
          const info=p.locator('.fi-pop.at-card');
          await info.waitFor({state:'visible'});
          for(const stat of ['health','power','defense','block','ricochet','initiative']){
            const label=info.locator('[data-stat="'+stat+'"] .ui-stat-icon');
            if(await label.count()!==1)findings.push(`${width}x${height} battle/${dock}: отсутствует значок ${stat}`);
          }
          const r=await info.boundingBox();
          if(!r || r.x<2 || r.y<2 || r.x+r.width>width+1 || r.y+r.height>height+1) findings.push(`${width}x${height} battle/${dock}: карточка ${side} за экраном ${JSON.stringify(r)}`);
          await info.locator('.fi-close').click();
          await info.waitFor({state:'detached'});
        }
        const board = await p.locator('#board').boundingBox();
        if (!board || board.width < 120 || Math.abs(board.width - board.height) > 3 || board.x < -2 || board.y < -2 || board.x + board.width > width + 2 || board.y + board.height > height + 2) {
          findings.push(`${width}x${height} battle/${dock}: поле вне экрана ${JSON.stringify(board)}`);
        }
        const controls = await p.evaluate(() => {
          const visible = e => e && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
          const inside = e => { const r = e.getBoundingClientRect(); return r.left >= -2 && r.right <= innerWidth + 2 && r.top >= -2 && r.bottom <= innerHeight + 2; };
          const issues = [];
          for (const id of ['fighter-left','fighter-right']) {
            const f = document.getElementById(id), av = f.querySelector('.avatar'), hp = f.querySelector('.hpbar');
            if (!visible(av) || !inside(av) || !visible(hp) || !inside(hp)) issues.push(id+' портрет/здоровье');
          }
          if (document.documentElement.scrollWidth > innerWidth + 2) issues.push('горизонтальная прокрутка страницы');
          for (const id of ['spellbar','bagbar']) {
            const panel = document.getElementById(id);
            const viewport = id === 'bagbar' && matchMedia('(orientation: landscape)').matches ? panel.parentElement : panel;
            if (!visible(viewport) || !inside(viewport)) issues.push(id);
          }
          if (!['more', 'dock-menu'].some(id => { const e = document.getElementById(id); return visible(e) && inside(e); })) issues.push('меню боя');
          return issues;
        });
        for (const issue of controls) findings.push(`${width}x${height} battle/${dock}: недоступна панель ${issue}`);
        if (width > height && (width <= 700 || height <= 430)) {
          const effective = await p.evaluate(() => ({ old: document.body.classList.contains('old-dock'), saved: localStorage.getItem('wip-battle-dock') }));
          if (effective.old || effective.saved !== dock) findings.push(`${width}x${height} battle/${dock}: ошибка временной раскладки ${JSON.stringify(effective)}`);
          if (width === 568 && dock === 'old') {
            await p.setViewportSize({ width: 320, height: 568 });
            await p.waitForFunction(() => document.body.classList.contains('old-dock'));
            await p.setViewportSize({ width, height });
            await p.waitForFunction(() => !document.body.classList.contains('old-dock'));
          }
        }
      }
      await p.goto(base + '?audit=result#dev-result-win');
      await p.locator('.battle-result.result-win').waitFor({ state: 'visible', timeout: 20000 });
      const details = p.locator('.battle-result .rw-more');
      if (await details.count()) {
        assert.equal(await details.isVisible(), false);
        await p.locator('.battle-result .rw-more-btn').click();
        assert.equal(await details.isVisible(), true);
        await p.locator('.battle-result .rw-more-btn').click();
        assert.equal(await details.isVisible(), false);
      }
      assert.equal(await p.locator('.battle-result .to-map').evaluate(e => getComputedStyle(e).position), 'static');
      await p.locator('.battle-result .to-map').scrollIntoViewIfNeeded();
      const returnButton = await p.locator('.battle-result .to-map').boundingBox();
      if (!returnButton || returnButton.x < -2 || returnButton.y < -2 || returnButton.x + returnButton.width > width + 2 || returnButton.y + returnButton.height > height + 2) findings.push(`${width}x${height} result: кнопка возврата недоступна`);
      for (const error of errors) findings.push(`${width}x${height} JS: ${error}`);
      await ctx.close();
      console.log(`Проверено ${width}×${height}: ${scenes.length + 5} сцен`);
    }
    const desk = await browser.newContext({viewport:{width:1366,height:900},reducedMotion:'reduce'});
    const p = await desk.newPage();
    await p.goto(base+'#dev-map-village');
    await p.waitForFunction(() => typeof Profile !== 'undefined' && Profile.data.testX10 === true && typeof MapView !== 'undefined' && !!MapView.map && document.body.classList.contains('mode-map'));
    await p.evaluate(() => { Profile.data.wins = 100; Profile.data.xp = Hero.totalFor(51); Profile.data.coins = 10001234; });
    for (const scene of ['shop','forge','bank','valor','best']) {
      await p.evaluate(id => { Screens.close(); Screens.open(id); }, scene);
      await p.locator('.modal-back > .modal').waitFor({state:'visible'});
      for (const issue of await p.evaluate(modalLayout)) findings.push('1366x900 '+scene+': '+issue);
    }
    await p.evaluate(() => { Screens.close(); Inventory.open('left', { armory:true }); });
    for (const issue of await p.evaluate(modalLayout)) findings.push('1366x900 armory: '+issue);
    await p.evaluate(() => Inventory.close());
    await p.goto(base+'#dev-fight-wolf-3-solo');
    await p.waitForFunction(()=>document.body.classList.contains('mode-battle') && !document.body.classList.contains('phone') && Profile.data.testX10 === true && !!document.querySelector('#board .tile'));
    await p.evaluate(() => {
      for (let tier = 1; tier <= 10; tier++) { Profile.addElixir('health', tier, 2); Profile.addElixir('power', tier, 2); }
      renderBag();
    });
    await p.waitForFunction(() => document.querySelectorAll('#bagbar [data-elx]').length >= 20);
    await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const layout = await p.evaluate(() => {
      const bag = document.querySelector('#bagbar'), board = document.querySelector('#board');
      const b = bag.getBoundingClientRect(), f = board.getBoundingClientRect();
      return { left:b.left, right:b.right, top:b.top, bottom:b.bottom, boardLeft:f.left, boardRight:f.right, boardBottom:f.bottom, width:innerWidth, height:innerHeight, pageWidth:document.documentElement.scrollWidth, overflow:bag.scrollWidth > bag.clientWidth, scrollWidth:bag.scrollWidth, clientWidth:bag.clientWidth, count:bag.children.length, itemWidth:bag.firstElementChild?.getBoundingClientRect().width, classes:document.body.className };
    });
    assert.ok(layout.pageWidth <= layout.width + 2, 'Прокрутка всей страницы: '+JSON.stringify(layout));
    assert.ok(layout.left >= 0 && layout.right <= layout.width + 2 && layout.bottom <= layout.height + 2 && layout.top >= layout.boardBottom, 'Ранец должен помещаться под полем: '+JSON.stringify(layout));
    assert.ok(layout.overflow, 'Длинный список эликсиров должен прокручиваться: '+JSON.stringify(layout));
    await p.locator('.bag-arrow.r').click();
    await p.waitForFunction(() => document.querySelector('#bagbar').scrollLeft > 0);
    await p.locator('.bag-arrow.l').click();
    await p.waitForFunction(() => document.querySelector('#bagbar').scrollLeft <= 1);
    const controls=p.locator('.board-scale-control');
    await controls.waitFor({state:'visible'});
    assert.equal(await controls.locator('.board-scale-panel').isVisible(),false);
    await controls.locator('.board-scale-trigger').click();
    await controls.locator('.board-scale-value').click();
    await p.waitForTimeout(250);
    const full=(await p.locator('#board').boundingBox()).width;
    const minus=controls.locator('.board-scale-panel button').first();
    await minus.click(); await minus.click(); await minus.click(); await minus.click();
    await p.waitForTimeout(250);
    const small=(await p.locator('#board').boundingBox()).width;
    assert.ok(small<full,'Уменьшение поля должно менять размеры сетки');
    assert.equal(await p.evaluate(()=>localStorage.getItem('wip-board-scale')),'60');
    await controls.locator('.board-scale-value').click();
    assert.equal(await p.evaluate(()=>localStorage.getItem('wip-board-scale')),'100');
    await controls.locator('.board-scale-trigger').click();
    assert.equal(await controls.locator('.board-scale-panel').isVisible(),false);
    await p.locator('#fighter-right .avatar').click();
    await p.locator('.fi-pop .fi-health').waitFor({state:'visible'});
    await p.locator('.fi-pop .fi-close').click();
    assert.equal(await p.locator('.fi-pop').count(),0);
    await desk.close();
  } finally { await browser.close(); }
  assert.deepEqual(findings, [], findings.join('\n'));
})().catch(e => { console.error(e); process.exitCode = 1; });
