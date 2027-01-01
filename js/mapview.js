if (typeof _t === 'undefined' && typeof require === 'function') require('./i18n.js'); // i18n
/* Экран карты: отрисовка сот, камера (перетаскивание, колесо, щипок), туман войны,
   перемещение игрока по сотам, монстры и здания деревни, переход в бой и обратно.
   Состояние карты хранится в профиле: Profile.data.map = { seed, pos, revealed, defeated }. */

const MapView = (() => {
  const SIZE = 34;                        // радиус соты в пикселях карты
  const RESPAWN_MS = 4 * 60 * 1000;       // побеждённый монстр возвращается через 4 минуты
  const STEP_MS = 260;                    // время шага по лугу
  const MAX_S = 2.4;

  let map = null, st = null, revealed = null, spawnAt = null;
  let world = { lairs: [], events: [], elites: new Map(), landmarks: [] }, evAt = new Map(), lairAt = new Map(), lmAt = new Map(), pinMode = false;   // 1.5.4: события, логова, элитные (World.place)
  // 1.7.2: упрощённая графика карты — для слабых телефонов (меню ☰ «Графика карты»; хранится на устройстве, как скорость анимаций).
  // Без украшений на сотах, дыма и огней, облаков, осадков и покачивания существ; земля, дороги, здания и существа — как обычно.
  const LITE_KEY = 'wip-lite';
  let lite = false;
  try { lite = localStorage.getItem(LITE_KEY) === '1'; } catch (e) { /* без хранилища — обычная графика */ }
  // 1.7.6: окошко с временем суток и погодой — отдельное, его можно скрыть (меню ☰ или крестик в окошке)
  const SKYWIN_KEY = 'wip-skywin';
  let skyWinOn = true;
  try { skyWinOn = localStorage.getItem(SKYWIN_KEY) !== '0'; } catch (e) { /* без хранилища — окошко видно */ }
  const skyWinLabel = () => (skyWinOn ? _t("Окошко погоды: вкл") : _t("Окошко погоды: выкл"));
  function setSkyWin(on) {
    skyWinOn = !!on;
    try { localStorage.setItem(SKYWIN_KEY, skyWinOn ? '1' : '0'); } catch (e) { /* ничего */ }
    document.body.classList.toggle('no-skywin', !skyWinOn);
    const b = document.getElementById('mm-skywin'); if (b) { b.textContent = skyWinLabel(); b.setAttribute('aria-pressed', String(skyWinOn)); }
  }
  // 2.2.7: «Ускорение карты» — камера двигается CSS-преобразованием на отдельном слое (видеокарта сдвигает готовую картинку, а не рисует карту заново). По умолчанию выкл: на части устройств слой съедает память.
  const GPU_KEY = 'wip-gpumap';
  let gpuMap = false;
  try { gpuMap = localStorage.getItem(GPU_KEY) === '1'; } catch (e) { /* без хранилища — обычный режим */ }
  const gpuLabel = () => (gpuMap ? _t("Ускорение карты: вкл") : _t("Ускорение карты: выкл"));
  const liteLabel = () => (lite ? _t("Графика карты: упрощённая") : _t("Графика карты: высокая"));
  // 1.8.6: после поражения герой приходит в себя у Алтаря воскрешения (свободная сота рядом с ним), иначе — в центре деревни.
  // 2.3.8: после гибели герой отдыхает у Алтаря: минута ожидания (бесплатно) или символическая плата за мгновенное появление.
  // AD_HOOK: сюда можно подключить показ рекламы (Яндекс/ВК Игры) вместо ожидания; пока заглушка, реклама не подключена.
  const ALTAR_WAIT_S = 60;
  const altarFee = () => Math.max(1, Math.round(World.reviveCost(Hero.tierFloat(Profile.level())) / 4));
  function altarWait(back) {
    if (document.getElementById('altar-wait')) return;
    const fee = altarFee(); let left = ALTAR_WAIT_S;
    const o = document.createElement('div'); o.id = 'altar-wait'; o.className = 'overlay altar-wait';
    o.innerHTML = `<div class="altar-box"><img src="${Art.url('map/altar')}" alt=""><p>${_t("Вы отдыхаете у Алтаря воскрешения")}</p><p class="altar-t"></p>` +
      `<button type="button" class="revive-btn altar-pay">${_t("Вернуться к месту боя — {0}", [MonsterArt.moneyHtml(fee)])}</button></div>`;
    document.body.appendChild(o);
    const t = o.querySelector('.altar-t'), b = o.querySelector('.altar-pay');
    b.disabled = Profile.data.coins < fee;
    const done = () => { clearInterval(iv); o.remove(); };
    const tick = () => { t.textContent = _t("Осталось: {0} с", [left]); if (left <= 0) done(); left--; };
    const iv = setInterval(tick, 1000); tick();
    b.addEventListener('click', () => { if (Profile.spend(fee)) { done(); if (back != null && back !== st.pos) { st.pos = back; revealAround(st.pos); renderHud(); save(); centerOn(st.pos, false); refreshPlayerArt(); } } });
  }
  function respawnPos() {
    const a = map.buildings.find((b) => b.id === 'altar');
    if (!a) return HexMap.center(map);
    const home = HexMap.center(map);
    const near = HexMap.area(map, a.idx, 2).filter((i) => !map.cells[i].building && HexMap.passable(map, i)).sort((x, y) => HexMap.dist(map.cells[a.idx], map.cells[x]) - HexMap.dist(map.cells[a.idx], map.cells[y]) || x - y)[0];
    return near === undefined ? home : near;
  }
  const MAP_VER = 8;                 // версия раскладки карты: при смене номера сот сбрасывается исследование (1.7.2: радиус 30; 2.0.7: изменён состав спавна — этап C)
  const el = {};
  const cam = { x: 0, y: 0, s: 1 };
  const CAM_DEAD = 0.36;                                  // 2.2.9: камера стоит, пока герой в средних 72% экрана; сдвигается, только когда он подходит к краю (было 36%)
  let walking = null, stepping = false, battleSpawn = null, hoverIdx = -1, toastTimer = null;
  const fogEls = new Map();
  const mini = { canvas: null, ctx: null, base: null, dirty: true, raf: 0 }, fightFx = { scale: 0 };

  /* ---------- помощники ---------- */
  const px = (i) => HexMap.toPixel(map.cells[i].q, map.cells[i].r, SIZE);
  // Центр здания на карте — середина всех его сот (у здания из нескольких сот).
  const bCenter = (b) => { const cs = b.cells || [b.idx]; return cs.map(px).reduce((m, q) => ({ x: m.x + q.x / cs.length, y: m.y + q.y / cs.length }), { x: 0, y: 0 }); };
  const hexPts = (x, y, k = 1) => Array.from({ length: 6 }, (_, n) => {
    const a = Math.PI / 180 * (60 * n - 30);
    return `${(x + SIZE * k * Math.cos(a)).toFixed(1)},${(y + SIZE * k * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
  /* 1.7.2: карта большая (2791 сота, около 15 тысяч узлов), поэтому тяжёлые слои — земля, украшения, туман и существа —
     разложены на «лоскуты» примерно по 8×8 сот; лоскуты вне экрана скрываются (display: none) и не рисуются, пока камера
     не приблизится. Содержимое и порядок внутри лоскута те же, что и раньше. */
  const CK = 8 * SIZE * Math.sqrt(3), CK_PAD = 3 * SIZE;
  const ckLists = {};
  // Не пересоздаём SVG-узлы при повторном обновлении неизменившегося слоя.
  const layerMarkup = new WeakMap();
  function replaceLayer(layer, html) {
    const node = el[layer];
    if (layerMarkup.get(node) === html) return false;
    node.innerHTML = html;
    layerMarkup.set(node, html);
    return true;
  }
  const bucketPush = (b, p, html) => { const k = Math.floor(p.x / CK) + ',' + Math.floor(p.y / CK); let a = b.get(k); if (!a) b.set(k, a = []); a.push(html); };
  // Keep the SVG paint order fixed. Distant terrain and fog retain only cell indices.
  function virtualLayer(layer, buckets, polygon, tail = '') {
    el[layer].innerHTML = [...buckets.keys()].map(key => `<g class="ck" data-ck="${key}"></g>`).join('') + tail;
    ckIndex(layer, buckets, polygon);
  }
  let trimTimer;
  function trimChunks() {
    trimTimer = 0;
    for (const layer of ['l-terrain', 'l-fog', 'l-deco']) {
      for (const c of ckLists[layer] || []) {
        if (c.on || !c.loaded) continue;
        if (layer === 'l-fog') for (const i of c.ids) fogEls.delete(i);
        c.el.replaceChildren();
        c.loaded = false;
      }
    }
  }
  function ckIndex(layer, buckets, polygon) {
    const L = ckLists[layer] = [];
    for (const g of el[layer].children) {
      if (!g.getAttribute('data-ck')) continue;
      const [a, b] = g.getAttribute('data-ck').split(',').map(Number);
      L.push({ el: g, ids: buckets?.get(g.dataset.ck), polygon, x0: a * CK - CK_PAD, y0: b * CK - CK_PAD, x1: (a + 1) * CK + CK_PAD, y1: (b + 1) * CK + CK_PAD, on: g.style.display !== 'none' });
    }
    cull();
  }
  let culledX, culledY, culledScale;
  function cull() {
    culledX = cam.x; culledY = cam.y; culledScale = cam.s;
    let trim = false;
    const v = lastView || { width: window.innerWidth, height: window.innerHeight }, k = 1 / cam.s, pad = 40 * k;
    const X0 = -cam.x * k - pad, Y0 = -cam.y * k - pad, X1 = (v.width - cam.x) * k + pad, Y1 = (v.height - cam.y) * k + pad;
    for (const layer in ckLists) for (const c of ckLists[layer]) {
      const on = c.x1 >= X0 && c.x0 <= X1 && c.y1 >= Y0 && c.y0 <= Y1;
      if (on && c.ids && !c.loaded) {
        c.el.innerHTML = c.ids.map(c.polygon).join('');
        if (layer === 'l-fog') for (const f of c.el.children) fogEls.set(Number(f.dataset.i), f);
        c.loaded = true;
      }
      if (!on && c.loaded) trim = true;
      if (layer === "l-amb" && on !== c.on) c.el.classList.toggle("amb-offscreen", !on);
      if (on !== c.on) { c.on = on; c.el.style.display = on ? '' : 'none'; }
    }
    // Keep recently hidden cells during short reversals and pinch gestures.
    if (trim && !trimTimer) {
      trimTimer = setTimeout(trimChunks, 650);
    }
  }
  const known = (i) => revealed.has(i);
  const alive = (sp) => !(st.defeated[sp.id] > Date.now()) && st.pos !== sp.idx;
  const monsterAt = (i) => { const sp = spawnAt.get(i); return sp && alive(sp) ? sp : null; };
  const blocked = (i) => known(i) && !!monsterAt(i);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const tierOfCell = (i) => HexMap.tierAt(map.cells[i].d);
  const fac = () => Factions.get(Profile.data.faction) || Factions.get('dwarf');
  const myKind = () => Factions.heroKind(Profile.data.faction || 'dwarf', Profile.data.gender);
  // Герой для оценки опасности: те же постоянные характеристики, что в карточке героя.
  const myView = () => Profile.battlePreview();

  /* ---------- запуск и сохранение ---------- */
  /* 2.3.9: рисунки карты (<defs>) обновляются точечно. Раньше весь блок заменялся целиком трижды за запуск, и каждый раз
     браузер заново собирал все копии рисунков на карте (тысячи <use>). Теперь меняются только те рисунки, чей текст изменился. */
  function setDefs(html) {
    const d = el['map-defs'];
    if (!d.firstElementChild) { d.innerHTML = html; return; }
    const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    tmp.innerHTML = html;
    const cur = new Map(); for (const ch of d.children) if (ch.id) cur.set(ch.id, ch);
    const keep = new Set(); let anon = false;
    for (const ch of [...tmp.children]) {
      if (!ch.id) { anon = true; break; }
      keep.add(ch.id);
      const old = cur.get(ch.id);
      if (!old) d.appendChild(ch);
      else if (old.outerHTML !== ch.outerHTML) d.replaceChild(ch, old);
    }
    if (anon) { d.innerHTML = html; return; }               // на случай безымянных узлов — прежний способ
    for (const [id, old] of cur) if (!keep.has(id)) old.remove();
  }
  function init() {
    for (const id of ['map-view', 'map-svg', 'map-defs', 'map-world', 'l-terrain', 'l-roads', 'l-deco', 'l-village', 'l-fog', 'l-hover', 'l-path', 'l-ev', 'l-mon', 'l-player', 'l-amb', 'sky-tint', 'sky-chip', 'siege-strip', 'map-me', 'map-toast', 'map-tip', 'map-zones', 'map-card']) {
      el[id] = document.getElementById(id);
    }
    setDefs(MapArt.defs(new Set()));                       // 2.3.8: сначала только нужное для старта; остальное — после загрузки (см. ниже)
    el['map-zones'].innerHTML = _t("<span class=\"zl\">Цвет зон:</span>") + Tiers.LIST.map((t) => `<i${t.id >= 8 ? ' class="zsp"' : ''} style="--t:${t.color};--ti:${t.ink}" title="${t.id}: ${t.name}">${t.id >= 8 ? '<b></b>' : ''}${t.id}</i>`).join('');   // 2.3.9: <b> — окошко для блика (см. .zones i.zsp > b в css)
    bindInput();
    bindHud();
    initMini();
    bindMapFilters();
    load();
    setMode('map');
    syncDefs();                                            // рисунки местностей, открытых сейчас; остальные подгружаются по мере открытия земель
    // 1.5.4: новичок без народа сначала идёт в учебный бой (Tutorial.boot); народ выбирается после него.
    if (!Profile.data.faction && ((Profile.data.tutorial && Profile.data.tutorial.done) || Profile.data.wins > 0)) Screens.openFactions(true);
    if (!window.hmResume304 && Profile.data.faction && typeof Whatsnew !== 'undefined' && Whatsnew.check(Profile.data, GAME_VERSION)) { Profile.save(); setTimeout(() => Screens.open('whatsnew'), 900); }   // 2.0.9: «Что нового» один раз после обновления
    siegeReadyAt = Date.now() + 20000;                 // 1.7.0: осада не начинается в первые секунды после запуска
    setInterval(tick, 5000);
  }

  // Название области — отдельное, не перекрывающее управление уведомление.
  let regionKey = '', regionCandidate = '', regionTimer = 0;
  function regionAt() {
    const c = map && st && map.cells[st.pos];
    if (!c) return null;
    if (map.kind === 'island') return ['island', _t("Затерянный остров")];
    if (map.kind === 'castle') return ['castle', _t("Замок")];
    if (map.kind === 'tower') return ['tower:' + (map.floor || 1), _t("Подземелье") + ' · ' + (map.floor || 1)];
    const key = c.d <= HexMap.VILLAGE_R ? 'village' : c.terrain;
    return HexMap.TERRAIN[key] ? [key, HexMap.TERRAIN[key].name] : null;
  }
  function updateRegion(settled = false, initial = false) {
    const r = regionAt();
    if (!r) return;
    if (initial && !regionKey) { regionKey = r[0]; return; }
    if (r[0] === regionKey) { regionCandidate = ''; return; }
    // На границе двух местностей не мигаем на каждой соте.
    if (!settled && regionCandidate !== r[0]) { regionCandidate = r[0]; return; }
    regionKey = r[0]; regionCandidate = '';
    const parent = el['map-view'];
    if (!parent) return;
    let banner = parent.querySelector('.region-banner');
    if (!banner) {
      banner = document.createElement('div'); banner.className = 'region-banner';
      banner.setAttribute('role', 'status'); parent.append(banner);
    }
    banner.dataset.region = r[0].split(':')[0];
    banner.textContent = r[1]; banner.classList.add('show');
    clearTimeout(regionTimer);
    regionTimer = setTimeout(() => banner.classList.remove('show'), 2200);
  }

  function load() {
    const d = Profile.data;
    if (!d.map || typeof d.map.seed !== 'number') d.map = { seed: HexMap.sharedSeed(), pos: null, revealed: [], defeated: {}, ver: MAP_VER };
    if (!d.seen) d.seen = {};
    // 1.8.6: локации — отдельные карты со своим состоянием (d.loc = 'castle' | …); строятся при входе, при выходе отбрасываются
    if (d.castleOn && !d.loc) d.loc = 'castle';
    const loc = LOCS[d.loc] ? d.loc : null;
    if (!loc) d.loc = null;
    if (loc && (!d[loc] || typeof d[loc].seed !== 'number')) d[loc] = { seed: HexMap.sharedSeed(loc), pos: null, revealed: [], defeated: {}, ver: MAP_VER };
    st = loc ? d[loc] : d.map;
    st.defeated = st.defeated || {};
    // Версия 1.1.10: карта выросла (радиус 20, море, маяк) — номера сот сменились, поэтому старое исследование и
    // позиция сбрасываются (герой, вещи и прогресс остаются); весь мир доступен с самого начала, без кнопки «Новый мир».
    // 1.7.2: карта радиуса 30 — номера сот снова другие, сбрасывается и всё, что привязано к сотам (находки, метки, события, осада).
    if (st.ver !== MAP_VER) {
      st.ver = MAP_VER; st.revealed = []; st.defeated = {}; st.pos = null;
      st.found = {}; st.pins = []; st.evUsed = {}; st.lairCd = {}; st.swarm = {}; st.evShop = {}; st.siege = null;
    }
    if (loc === 'tower' && !(st.floor >= 1)) st.floor = 1;
    // The next map may be smaller. Never materialize indices from its predecessor.
    delete ckLists['l-terrain'];
    delete ckLists['l-fog'];
    delete ckLists['l-deco'];
    delete ckLists['l-amb'];
    fogEls.clear();
    map = loc === 'tower' ? HexMap.generate(st.seed, 'tower', st.floor) : HexMap.generate(st.seed, loc || undefined);
    world = loc ? { lairs: [], events: [], elites: loc === 'tower' ? World.pickElites(map, Dungeon.eliteShare(st.floor), (st.floor || 1) >= Dungeon.MIN_ELITE_LEVEL) : new Map(), landmarks: [] } : World.place(map);
    HexMap.ensureCoverage(map, [...world.events, ...world.lairs, ...world.landmarks].map(x => x.idx));
    HexMap.placeIslandClues(map);
    spawnAt = new Map(map.spawns.map(sp => [sp.idx, sp]));
    evAt = new Map(world.events.map((e) => [e.idx, e]));
    lairAt = new Map(world.lairs.map((l) => [l.idx, l]));
    lmAt = new Map((world.landmarks || []).map((m) => [m.idx, m]));
    oakCache = null; oakSpot();   // дуб: светлая земля вокруг него (когда местность уже разложена, после World.generate)
    const isO = (o) => o && typeof o === 'object' && !Array.isArray(o), nCells = map.cells.length;
    st.found = isO(st.found) ? st.found : {}; st.pins = (Array.isArray(st.pins) ? st.pins : []).filter((n) => Number.isInteger(n) && n >= 0 && n < nCells);
    if (!isO(st.defeated)) st.defeated = {};
    if (!isO(st.loot)) st.loot = {};                  // 2.0.4: трофейные эликсиры существ (Trophy)
    if (st.siege && !Siege.sane(st.siege)) st.siege = null;
    st.evUsed = isO(st.evUsed) ? st.evUsed : {}; st.lairCd = isO(st.lairCd) ? st.lairCd : {};
    if(!window.hmResume304)stripSpecial();                                   // перезагрузка посреди особого боя
    const home = map.start != null ? map.start : HexMap.center(map);
    if (st.pos == null || !map.cells[st.pos]) st.pos = home;
    else if (!HexMap.passable(map, st.pos)) {          // 1.7.1: на месте героя появилась река — встаём на ближайшую проходимую соту
      const me = map.cells[st.pos], near = HexMap.area(map, st.pos, 3).filter((i) => HexMap.passable(map, i)).sort((a, b) => HexMap.dist(me, map.cells[a]) - HexMap.dist(me, map.cells[b]) || a - b)[0];
      st.pos = near === undefined ? home : near;
    }
    revealed = new Set((Array.isArray(st.revealed) ? st.revealed : []).filter((n) => Number.isInteger(n) && n >= 0 && n < nCells));
    for (const i of HexMap.area(map, home, loc ? LOCS[loc].reveal : HexMap.VILLAGE_R + 2)) revealed.add(i);
    walking = null;
    guestList = []; skyNight = null; rareSp = null; rareKey = ''; syncRare();
    try { const bk = Profile.data.bank = Bank.clean(Profile.data.bank, Bank.capFor(Hero.priceScale(Profile.level()))); const g = Bank.visit(bk, Date.now(), Bank.capFor(Hero.priceScale(Profile.level()))); if (g > 0) { setTimeout(() => toast(_t("Банк начислил проценты на вклад: +{0}", [g]), 3500), 1800); } } catch (e) { /* банк не критичен */ }
    revealAround(st.pos);
    renderStatic();
    renderAmbient();
    renderFog();
    renderMonsters();
    placePlayer(false);
    updateRegion(true, true);
    renderHud();
    requestAnimationFrame(() => {
      if (view().width < 500) cam.s = 0.8;
      let target = st.pos;
      try {
        const saved = JSON.parse(sessionStorage.getItem('hm350-camera'));
        if (saved?.key === cameraKey() && [saved.x,saved.y,saved.scale].every(Number.isFinite)) {
          target = saved;
          cam.s = Math.max(minScale(), Math.min(MAX_S, saved.scale));
        }
      } catch {}
      centerOn(target, false);
      applyMiniVisible();
    });
    siegeOnLoad();
    skyTick(true);
    save();
    mini.dirty = true; drawMini();
  }

  /* 2.3.9: рисунки местности подгружаются по мере открытия карты. Раньше через полторы секунды после запуска скачивались и
     распаковывались в память все ~100 картинок карты (около 5 МБ), даже для земель под туманом, до которых игрок дойдёт
     через недели. Теперь берутся местности открытых клеток и двух колец вокруг них (туман на границе полупрозрачен —
     под ним должна быть настоящая текстура, а не запасная заливка). Качество картинок не меняется. */
  let defsMap = null, defsTerr = null, defsDone = null, defsNear = new Set();
  function syncDefs() {
    if (!map || !revealed) return;
    if (defsMap !== map) { defsMap = map; defsTerr = new Set(); defsDone = new Set(); defsNear = new Set(); }
    if (defsDone.size === revealed.size) return;
    const before = defsTerr.size;
    for (const i of revealed) {
      if (defsDone.has(i)) continue;
      defsDone.add(i);
      for (const n of HexMap.area(map, i, 2)) { defsTerr.add(map.cells[n].terrain); defsNear.add(n); }
    }
    if (map.kind === 'tower') { defsTerr.add('cave-floor'); defsTerr.add('cave-wall'); }   // 2.4.2: плитки пола и стен подземелья (с 2.3.9 не подключались — пол и стены были чёрными)
    if (defsTerr.size !== before || !el['map-defs'].firstElementChild) setDefs(MapArt.defs(defsTerr));
    // здания под туманом ждут без картинки (см. renderTerrain); как только земля рядом открыта — картинка подключается
    for (const g of el['l-village'].querySelectorAll('g.bldg[data-wait]')) {
      if (!String(g.dataset.wait).split(',').some((i) => defsNear.has(+i))) continue;
      for (const im of g.querySelectorAll('image[data-href]')) { im.setAttribute('href', im.dataset.href); im.removeAttribute('data-href'); }
      g.removeAttribute('data-wait');
    }
  }
  const bldNear = (b) => defsNear.has(b.idx) || (b.cells || []).some((c) => defsNear.has(c));

  function save() {
    syncDefs();
    st.revealed = [...revealed];
    Profile.save();
    if(window.hmWorldTap)window.dispatchEvent(new Event('hm-map-change'));
  }

  // Прогресс сброшен (новый профиль) — новая карта и снова выбор фракции.
  function reset() {
    if (!map) return;
    load();
    if (!Profile.data.faction) setTimeout(() => { if (typeof Tutorial !== 'undefined') { Profile.data.tutorial = null; Tutorial.boot(); } else Screens.openFactions(true); }, 50);
  }

  // Фракция выбрана или сменилась: флаги деревни, герой, панель.
  function onFactionChanged() {
    if (!map) return;
    renderStatic();
    refreshPlayerArt();
    renderHud();
    toast(_t("Вы — {0}: {1}", [fac().name, Factions.heroTitle(Profile.data.faction || 'dwarf', Profile.data.gender)]));
    // 2.4.1: возвращение после перерыва — одна лёгкая цель вместо списка накопившегося
    { const now = Date.now(), gap = Profile.data.lastSeen ? Math.floor((now - Profile.data.lastSeen) / 86400000) : 0;
      Profile.data.lastSeen = now; Profile.save();
      // 2.4.1: событие недели — предупреждение за день до смены и короткая сводка после смены
      try { const tz = new Date().getTimezoneOffset(), wk = Events.weekNo(now, tz), cur = Events.current(now, tz), nxt = Events.LIST[(wk + 1) % Events.LIST.length], left = Events.endsAt(now, tz) - now, d = Profile.data;
        if (d.evSeen != null && d.evSeen !== wk) setTimeout(() => toast(_t("Неделя событий сменилась. Теперь: «{0}» — {1}.", [cur.name(), cur.desc()]), 5000), 5200);
        else if (left < 86400000 && d.evWarn !== wk) { d.evWarn = wk; setTimeout(() => toast(_t("Завтра сменится событие недели. Следующее: «{0}».", [nxt.name()]), 5000), 5200); }
        d.evSeen = wk; Profile.save(); } catch (e) { /* события — необязательная часть */ }
      if (gap >= 5 && Profile.level() > 1) setTimeout(() => toast(_t("С возвращением! Вас не было {0}. Начните с лёгкого: кнопка «По силам» покажет существ вам под стать.", [_nn(gap, 'день', 'дня', 'дней')]), 6000), 3700); }
    if (!Profile.storageOk) setTimeout(() => { saveWarned = false; warnNoSave(); }, 3400);   // 1.8.3: «Вы — …» затирало предупреждение о том, что игра не сохраняется
  }

  function setMode(mode) {
    viewDirty();
    document.body.classList.toggle('mode-map', mode === 'map');
    document.body.classList.toggle('mode-battle', mode === 'battle');
    if (mode === 'battle' && typeof Screens !== 'undefined' && Screens.isOpen) { try { if (Screens.screen !== 'faction') Screens.close(); } catch (e) {} }   // 2.4.0: окно, оставшееся открытым (награда за заход), не должно перекрывать «Отступить»
  }

  /* ---------- отрисовка ---------- */
  // 1.7.1: реки — гладкая лента через центры речных сот (шире к устью); у озера или моря лента заканчивается на границе соты.
  function riverSvg() {
    if (!map.rivers || !map.rivers.length) return '';
    let bank = '', water = '', shine = '';
    for (const rv of map.rivers) {
      const pts = rv.cells.map((i) => px(i));
      const last = rv.cells.length - 1, tail = map.cells[rv.cells[last]].terrain;
      if (last > 0 && (tail === 'sea' || tail === 'water')) pts[last] = { x: (pts[last].x + pts[last - 1].x) / 2, y: (pts[last].y + pts[last - 1].y) / 2 };
      const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), f = (v) => v.toFixed(1);
      for (let k = 0; k < pts.length; k++) {
        const w = 8 + 8 * k / Math.max(1, pts.length - 1);
        let d;
        if (k === 0) { const m = mid(pts[0], pts[1] || pts[0]); d = `M${f(pts[0].x)} ${f(pts[0].y)} L${f(m.x)} ${f(m.y)}`; }
        else if (k === pts.length - 1) { const m = mid(pts[k - 1], pts[k]); d = `M${f(m.x)} ${f(m.y)} L${f(pts[k].x)} ${f(pts[k].y)}`; }
        else { const a = mid(pts[k - 1], pts[k]), b = mid(pts[k], pts[k + 1]); d = `M${f(a.x)} ${f(a.y)} Q${f(pts[k].x)} ${f(pts[k].y)} ${f(b.x)} ${f(b.y)}`; }
        bank += `<path d="${d}" stroke-width="${f(w + 5)}"/>`;
        water += `<path d="${d}" stroke-width="${f(w)}"/>`;
        shine += `<path d="${d}" stroke-width="${f(w * 0.3)}"/>`;
      }
    }
    // вода реки: своя текстура art/map/tex-river, иначе озёрная tex-water (чтобы река не отличалась от озера), иначе гладкий цвет
    const has = (k) => typeof Art !== 'undefined' && Art.has('map/tex-' + k);
    const fill = has('river') ? 'url(#t-river)' : has('water') ? 'url(#t-water)' : '#4f93bf';
    return `<g class="river" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#1d4268" opacity=".6">${bank}</g><g stroke="${fill}">${water}</g><g stroke="#b7e0f3" stroke-dasharray="2 8" opacity=".55">${shine}</g></g>`;
  }

  // «Вековой дуб»: свободная сота рядом с ближайшим к деревне жуком-точильщиком. Чтобы тёмная крона была видна на контрасте, земля вокруг
  // дуба (сота и всё в радиусе 2) делается светлой: пески. Меняется только местность вокруг; существа не двигаются. Один раз при построении
  // карты, после того как World.generate разложил местность.
  let oakCache = null;
  const OAK_PAINTABLE = ['meadow', 'forest', 'hills', 'field', 'tundra', 'snow', 'ash', 'swamp', 'darkwood', 'badlands'];
  function oakSpot() {
    if (!map || map.kind || map.radius == null) return null;
    if (oakCache && oakCache.map === map) return oakCache.v;
    let v = null;
    const beetles = map.spawns.filter((sp) => sp.species === 'beetle' && !sp.boss && !sp.zone && !sp.guest).sort((a, b) => (!!b.oak - !!a.oak) || (map.cells[a.idx].d - map.cells[b.idx].d) || (a.idx - b.idx));
    const busy = new Set(map.spawns.map((x) => x.idx)); for (const b of map.buildings) for (const i of b.cells || [b.idx]) busy.add(i);
    for (const sp of beetles.slice(0, 6)) {
      const at = HexMap.neighbors(map, sp.idx).filter((n) => { const c = map.cells[n]; return !busy.has(n) && !c.road && !c.building && OAK_PAINTABLE.includes(c.terrain); }).sort((a, b) => a - b)[0];
      if (at !== undefined) { v = { idx: at, spawn: sp.id }; break; }
    }
    if (v) {                                                         // светлая земля под кроной
      const o = map.cells[v.idx];
      for (const c of map.cells) if (HexMap.dist(o, c) <= 2 && !c.building && OAK_PAINTABLE.includes(c.terrain)) c.terrain = 'sand';
    }
    oakCache = { map, v };
    return v;
  }
  /* 2.3.9: украшения земли (деревья, камни, трава — около 5 тысяч <use>, с их копиями рисунков это половина всех узлов карты)
     рисуются только у открытых сот и на 2 соты вокруг них: под непрозрачным туманом они не видны. При открытии новых земель
     недостающие украшения добавляются в свой лоскут на своё место (порядок внутри лоскута — по номеру соты, как раньше). */
  const decoSeen = new Set(), decoDone = new Set();
  let decoCaves = false, decoQueued = false;
  function decoHtml(c) {
    if (lite || (decoCaves && c.terrain === 'mountain')) return '';
    const d = MapArt.deco(c, HexMap.rng((st.seed ^ Math.imul(c.idx + 1, 2654435761)) >>> 0));
    if (!d) return '';
    const p = px(c.idx);
    return `<g data-i="${c.idx}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">${d}</g>`;
  }
  function syncDeco() {
    decoQueued = false;
    // Revealed cells only grow within a map. renderStatic resets both indices.
    if (!map || !ckLists['l-deco'] || !el['l-deco'] || lite || decoSeen.size === revealed.size) return;
    const add = [];
    for (const i of revealed) {
      if (decoSeen.has(i)) continue;
      decoSeen.add(i);
      for (const n of HexMap.area(map, i, 2)) if (!decoDone.has(n)) { decoDone.add(n); add.push(n); }
    }
    if (!add.length) return;
    add.sort((a, b) => a - b);
    // Unmounted chunks read decoDone when the camera approaches them.
    const mounted = new Map(ckLists['l-deco'].filter(c => c.loaded).map(c => [c.el.dataset.ck, c.el]));
    const byCk = new Map();
    for (const n of add) bucketPush(byCk, px(n), n);
    for (const [k, ids] of byCk) {
      const g = mounted.get(k);
      if (!g) continue;
      const list = ids.map(n => [n, decoHtml(map.cells[n])]).filter(pair => pair[1]);
      if (!list.length) continue;
      const markup = list.map((x) => x[1]).join('');
      if (!g.firstElementChild) { g.innerHTML = markup; continue; }
      // Parse once per chunk, then merge two sorted lists without recreating visible nodes.
      const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      tmp.innerHTML = markup;
      let before = g.firstElementChild;
      for (const [n] of list) {
        while (before && Number(before.getAttribute('data-i')) < n) before = before.nextElementSibling;
        g.insertBefore(tmp.firstElementChild, before);
      }
    }
  }
  const queueDeco = () => { if (!decoQueued) { decoQueued = true; Promise.resolve().then(syncDeco); } };
  function renderStatic() {
    syncDefs();                                            // 2.3.9: какие земли открыты — от этого зависит, какие картинки подключать
    const terr = new Map(), roads = [], vil = [], labels = [];
    const caves = map.kind === 'tower' && typeof Art !== 'undefined' && Art.has('map/tex-cave-floor') && Art.has('map/tex-cave-wall');   // 2.0.9: плитки подземелья (art/map/tex-cave-floor, tex-cave-wall)
    for (const c of map.cells) {
      const p = px(c.idx);
      bucketPush(terr, p, c.idx);
    }
    decoCaves = caves; decoSeen.clear(); decoDone.clear();

    const riverHtml = riverSvg();
    // дороги и мосты: отрезки между соседними дорожными сотами
    const seg = (a, b) => { const p = px(a), q = px(b); return `M${p.x.toFixed(1)} ${p.y.toFixed(1)} L${q.x.toFixed(1)} ${q.y.toFixed(1)}`; };
    // 1.7.1: мост через реку — три рисунка по направлению дороги (art/map/bridge-e: запад–восток, bridge-ne: юго-запад–северо-восток,
    // bridge-se: северо-запад–юго-восток); пока их нет — досчатый мост линией. Дорога доходит до центра моста и продолжается рисунком.
    const bridgeArt = typeof Art !== 'undefined' && Art.has('map/bridge-e') && Art.has('map/bridge-ne') && Art.has('map/bridge-se');
    let road = '', bridge = '', bridgeImgs = '';
    for (const c of map.cells) {
      if (!c.road) continue;
      for (const n of HexMap.neighbors(map, c.idx)) {
        if (n < c.idx || !map.cells[n].road) continue;
        if ((c.bridge || map.cells[n].bridge) && !bridgeArt) bridge += seg(c.idx, n); else road += seg(c.idx, n);
      }
      if (bridgeArt && c.bridge && c.terrain === 'river') {
        const rn = HexMap.neighbors(map, c.idx).filter((n) => map.cells[n].road), p0 = px(c.idx);
        const a = px(rn[0] === undefined ? c.idx : rn[0]), b = px(rn[1] === undefined ? c.idx : rn[1]);
        let ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; if (ang < 0) ang += 180; if (ang >= 180) ang -= 180;
        const key = ang < 30 || ang >= 150 ? 'e' : ang < 90 ? 'se' : 'ne', z = 70;
        bridgeImgs += `<image href="${Art.url('map/bridge-' + key)}" x="${(p0.x - z / 2).toFixed(1)}" y="${(p0.y - z / 2 - 3).toFixed(1)}" width="${z}" height="${z}" preserveAspectRatio="xMidYMid meet"/>`;
      }
    }
    // улицы деревни: от ворот к площади
    const home = HexMap.center(map);
    let street = '';
    for (const g of map.gates) {
      const c = map.cells[g];
      const mid = map.index.get(HexMap.key(Math.round(c.q / 2), Math.round(c.r / 2)));
      street += seg(g, mid) + seg(mid, home);
    }
    void street;   // 1.6.7: полоса-«улица» не рисуется (мешала мощёной площади)
    roads.push(
      `<path d="${road}" class="road-edge"/><path d="${road}" class="road"${typeof Art !== 'undefined' && Art.has('map/tex-road') ? ' style="stroke:url(#t-road)"' : ''}/><path d="${road}" class="road-ruts"/>`,
      `<path d="${bridge}" class="bridge-edge"/><path d="${bridge}" class="bridge"/>`, bridgeImgs);

    // частокол по границе деревни (кроме ворот)
    // 1.6.7: если есть рисунки (art/map/fence-*, gate-tower) — частокол и башни ворот рисуются ими, иначе — векторные
    const sprites = typeof Art !== 'undefined' && Art.has('map/fence-down') && Art.has('map/fence-up') && Art.has('map/fence-side');
    let fence = '';
    const fenceImgs = [];
    for (const c of map.cells) {
      if (c.d !== HexMap.VILLAGE_R || map.kind) continue;
      const p = px(c.idx);
      for (const n of HexMap.neighbors(map, c.idx)) {
        const nc = map.cells[n];
        if (nc.d !== HexMap.VILLAGE_R + 1 || (map.gates.includes(c.idx) && nc.road)) continue;
        const q = px(n), ang = Math.atan2(q.y - p.y, q.x - p.x);
        const a1 = ang - Math.PI / 6, a2 = ang + Math.PI / 6, R = SIZE * 0.98;
        fence += `M${(p.x + R * Math.cos(a1)).toFixed(1)} ${(p.y + R * Math.sin(a1)).toFixed(1)} L${(p.x + R * Math.cos(a2)).toFixed(1)} ${(p.y + R * Math.sin(a2)).toFixed(1)}`;
        // середина ребра и его направление: вертикальное, «вниз-вправо» или «вверх-вправо»
        const mx = p.x + R * Math.cos(ang) * 0.866, my = p.y + R * Math.sin(ang) * 0.866;
        const t = (((ang * 180 / Math.PI + 90) % 180) + 180) % 180;
        const kind = Math.abs(t - 90) < 15 ? 'side' : (t < 90 ? 'down' : 'up');
        fenceImgs.push({ kind, x: mx, y: my });
      }
    }
    if (sprites) {
      fenceImgs.sort((a, b) => a.y - b.y);   // нижние перекрывают верхние
      for (const f of fenceImgs) {
        const z = f.kind === 'side' ? 50 : 54, dy = f.kind === 'side' ? 0.46 : 0.30;
        vil.push(`<image class="fence-img" href="${Art.url('map/fence-' + f.kind)}" x="${(f.x - z / 2).toFixed(1)}" y="${(f.y - z * (1 - dy)).toFixed(1)}" width="${z}" height="${z}" preserveAspectRatio="xMidYMid meet"/>`);
      }
    } else {
      vil.push(`<path d="${fence}" class="fence-edge"/><path d="${fence}" class="fence"/>`);
    }
    // ворота: башенки по бокам проёма
    for (const g of map.gates) {
      const p = px(g), c = map.cells[g], ang = Math.atan2(p.y, p.x);
      for (const s of [-1, 1]) {
        const a = ang + s * Math.PI / 6, x = p.x + SIZE * Math.cos(a), y = p.y + SIZE * Math.sin(a);
        if (typeof Art !== 'undefined' && Art.has('map/gate-tower')) {
          vil.push(`<image class="gate-tower" href="${Art.url('map/gate-tower')}" x="${(x - 28).toFixed(1)}" y="${(y - 47).toFixed(1)}" width="56" height="56" preserveAspectRatio="xMidYMid meet"/>`);
          continue;
        }
        vil.push(`<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><rect x="-4" y="-9" width="8" height="12" fill="#6b4a2b" stroke="#1b1510"/><path d="M-5.5 -9 L0 -15 L5.5 -9Z" fill="#8a3a2a" stroke="#1b1510"/><path d="M0 -15 V-26" stroke="#1b1510" stroke-width="1.2"/><path d="M0 -26 L9 -23 L0 -20Z" fill="${fac().color}" stroke="#1b1510" stroke-width=".7"/></g>`);
      }
      void c;
    }
    // Здания (1.2.6): усадьба занимает несколько сот — под ней мощёный двор, рисунок по центру и крупнее.
    for (const b of map.buildings) {
      const info = HexMap.BUILDINGS[b.id], p = bCenter(b), k = (info.scale || 1.35) / 1.35;
      if ((b.cells || []).length > 1) for (const c of b.cells) { const q = px(c); vil.push(`<polygon points="${hexPts(q.x, q.y, 0.97)}" class="yard"/>`); }
      const far = !bldNear(b), art = MapArt.building(b.id, info.soon);   // 2.3.9: картинка здания под туманом не скачивается, пока земля не открыта
      vil.push(`<g class="bldg" data-b="${b.id}"${far ? ` data-wait="${[b.idx, ...(b.cells || [])].join(',')}"` : ''} transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(${k.toFixed(3)})">${far ? art.replace(/<image href="/g, '<image data-href="') : art}</g>`);
      labels.push(MapArt.label(info.label || info.name, p.x, p.y + 21 * (k - 1)).replace('class="map-label-g"', `class="map-label-g" data-lb="${b.id}"`));
    }

    virtualLayer('l-terrain', terr, i => {
      const c = map.cells[i], p = px(i);
      // 1.3.0: маленький город — земля деревни, а главная улица и площадь вокруг Ратуши вымощены
      const paved = (c.terrain === 'village' || c.terrain === 'castle') && (c.street || c.d <= 2);
      return `<polygon class="hx${c.terrain === 'village' || c.terrain === 'castle' ? ' hx-town' : ''}${caves && c.terrain === 'mountain' ? ' hx-wall' : ''}" points="${hexPts(p.x, p.y)}" fill="url(#t-${caves ? (c.terrain === 'mountain' ? 'cave-wall' : 'cave-floor') : c.terrain === 'castle' && hasArt('map/tex-castle') ? (paved || !hasArt('map/tex-castle-grass') ? 'castle' : 'castle-grass') : paved ? 'cobble' : c.terrain === 'castle' ? 'village' : c.terrain === 'river' ? (c.base === 'mountain' ? 'hills' : c.base || 'meadow') : c.terrain})"/>`;
    }, riverHtml);
    virtualLayer('l-deco', terr, i => decoDone.has(i) ? decoHtml(map.cells[i]) : '');
    el['l-roads'].innerHTML = roads.join('');
    { const o = oakSpot(); if (o && !lite && Art.has('map/oak-ancient')) { const p = px(o.idx); vil.push(`<g class="oak" transform="translate(${p.x.toFixed(1)} ${(p.y - 44).toFixed(1)}) scale(5.8)"><use href="#s-oak"/></g>`); } }  
    el['l-village'].innerHTML = vil.join('') + `<g class="labels">${labels.join('')}</g>`;
    syncDeco();
  }

  function renderFog() {
    fogEls.clear();
    const out = new Map();
    for (const c of map.cells) {
      if (known(c.idx)) continue;
      const p = px(c.idx);
      bucketPush(out, p, c.idx);
    }
    syncDeco();
    virtualLayer('l-fog', out, i => {
      if (known(i)) return '';
      const p = px(i);
      return `<polygon data-i="${i}" points="${hexPts(p.x, p.y, 1.04)}"/>`;
    });
  }

  // 1.8.5: новые земли открываются волной от героя (чем дальше сота — тем позже), туман тает ~1 с, существа проявляются следом.
  const freshIdx = new Set();
  function lift(i, from) {
    const f = fogEls.get(i);
    if (!f) return;
    fogEls.delete(i);
    const d = from != null && map.cells[from] ? Math.max(0, Math.round(HexMap.dist ? HexMap.dist(map.cells[from], map.cells[i]) : 0)) : 0;
    f.style.transitionDelay = (d * 110) + 'ms';
    queueDeco();
    f.classList.add('lift');
    freshIdx.add(i);
    setTimeout(() => { f.style.display = 'none'; }, 1000 + d * 110);   // 2.2.10: не remove() — удаление узла из карты пересчитывало весь SVG (~150 мс), и экран дёргался
  }

  function syncToolsHead() { const h = document.getElementById('m-tools'); if (h) h.classList.toggle('on', !!document.querySelector('#m-pin.on, #m-mini.on, #m-fit.on')); }

  // Фигурки боссов (1.7.7): art/map/boss-<b1..b5|z1..z9>. Нет картинки — старый круглый жетон с бюстом.
  const hasArt = (k) => typeof Art !== 'undefined' && Art.has(k);
  function bossFigure(sp) {
    const k = sp.boss || sp.zone;
    if (typeof Art === 'undefined') return null;
    if (k) return Art.has('map/boss-' + k) ? 'map/boss-' + k : null;
    return sp.species && !sp.castle && Art.has('map/mob-' + sp.species) ? 'map/mob-' + sp.species : null;   // фигурки обычных существ: art/map/mob-<вид>
  }
  function figureToken(key, sp, col) {
    const ring = sp.zone ? '#c9d3e6' : '#f2c94c';
    const big = /^scorp/.test(sp.species || '') && !sp.zone && !sp.boss;   // скорпионы подземелья крупнее обычных существ
    const w = big ? 88 : 62, ox = -w / 2, oy = (sp.boss || sp.zone ? 8 : 14) - w;
    // Верхний край обводки основания ниже рисунка даже с учётом толщины линии.
    const base = sp.boss || sp.zone ? 17 : 12;
    return `<ellipse cy="${base}" rx="22" ry="7" fill="none" stroke="${ring}" stroke-width="2.4" stroke-dasharray="5 3" opacity=".9"/><ellipse cy="${base}" rx="17" ry="5" fill="none" stroke="${col}" stroke-width="2.2"/>` +
      `<image href="${Art.url(key)}" x="${ox}" y="${oy}" width="${w}" height="${w}" preserveAspectRatio="xMidYMid meet" style="filter:drop-shadow(0 2px 2px rgba(0,0,0,.55))"/>`;
  }
  function monsterArt(sp) {
    const art = sp.boss === 'b5' && Art.hasMonster('ancient-dragon') ? Art.monster('ancient-dragon', Tiers.get(sp.tier).color) : MonsterArt.bust(sp.species, sp.tier);
    return art.replace('<svg ', '<svg x="-21" y="-21" width="42" height="42" ');
  }
  // 1.8.6: дух замка носит призрачные доспехи героя: шлем с гребнем и наплечники цвета набора, который герой надел чаще всего
  // у каждого духа — полный комплект одного из наборов, доступных игроку (нейтральные и набор его фракции); выбор стабилен для духа
  function spiritSet(sp) {
    const f = Profile.data.faction, ids = Object.keys(Gear.SETS).filter((id) => (!Gear.SETS[id].faction || Gear.SETS[id].faction === f) && Gear.ITEMS.some((i) => i.set === id)).sort();
    if (!ids.length) return null;
    return ids[Math.abs((sp.id * 2654435761 + st.seed) | 0) % ids.length];
  }
  function ghostColor(sp) { const s = spiritSet(sp); return (s && Gear.SETS[s].color) || '#9fb4c8'; }
  function castleArmour(sp) {
    if (!sp.castle || sp.boss) return '';
    const c = ghostColor(sp);
    return `<g class="ghost-armour" opacity=".82"><path d="M-12 -4 Q-12 -19 0 -19 Q12 -19 12 -4 L8 -4 L8 -9 Q0 -12 -8 -9 L-8 -4Z" fill="#aab6c4" stroke="#27303c" stroke-width="1.2"/>
      <path d="M0 -19 Q-3 -26 4 -26 Q1 -22 3 -19Z" fill="${c}" stroke="#27303c" stroke-width=".8"/><path d="M-3 -9 H3" stroke="#27303c" stroke-width="1.2"/>
      <path d="M-19 8 Q-14 2 -8 6 L-9 12 Q-15 12 -19 8Z M19 8 Q14 2 8 6 L9 12 Q15 12 19 8Z" fill="${c}" stroke="#27303c" stroke-width="1"/>
      <path d="M-10 16 H10 V19 H-10Z" fill="${c}" stroke="#27303c" stroke-width="1"/><rect x="-2.2" y="15.6" width="4.4" height="4" fill="#e8d28a" stroke="#27303c" stroke-width=".7"/></g>`;
  }

  let fitOn = false; try { fitOn = localStorage.getItem('wip-map-fit') === '1'; } catch (e) {}   // 2.4.0: фильтр «по силам» (±3 уровня), запоминается
  // Фильтры — только визуальные предпочтения; состояние мира и сохранение героя не меняются.
  const mapFilters = { ordinary: _t("Обычные существа"), elite: _t("Элитные противники"), boss: _t("Боссы и стражи"), events: _t("События карты"), landmarks: _t("Достопримечательности"), labels: _t("Подписи зданий") };
  let mapHidden = {};
  try { const p = JSON.parse(localStorage.getItem('wip-map-filters') || '{}'); for (const k of Object.keys(mapFilters)) if (p?.[k] === true) mapHidden[k] = true; } catch (e) { /* defaults */ }
  function paintMapFilters() {
    const panel = document.getElementById('mm-sub-map');
    for (const [k, label] of Object.entries(mapFilters)) {
      el['map-view'].classList.toggle('hide-map-' + k, !!mapHidden[k]);
      const b = panel?.querySelector('[data-map-filter="' + k + '"]');
      if (b) {
        const visible = !mapHidden[k];
        b.setAttribute('aria-pressed', String(visible));
        b.setAttribute('aria-label', label);
        b.querySelector('.map-filter-label').textContent = label;
        b.querySelector('.map-filter-state').textContent = visible ? _t("вкл") : _t("выкл");
      }
    }
    const head = document.getElementById('mm-map-filters');
    if (head) head.textContent = _t("Фильтры карты") + (Object.values(mapHidden).some(Boolean) ? ' · ' + Object.values(mapHidden).filter(Boolean).length : '');
    mini.dirty = true; drawMini();
  }
  function bindMapFilters() {
    const panel = document.getElementById('mm-sub-map');
    if (!panel) return;
    for (const k of Object.keys(mapFilters)) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.mapFilter = k;
      const label = document.createElement('span'); label.className = 'map-filter-label';
      const state = document.createElement('span'); state.className = 'map-filter-state'; state.setAttribute('aria-hidden', 'true');
      b.append(label, state); panel.append(b);
    }
    const reset = document.createElement('button'); reset.type = 'button'; reset.dataset.mapFilter = 'all'; reset.textContent = _t("Показать всё"); panel.append(reset);
    panel.addEventListener('click', e => {
      const k = e.target.closest('[data-map-filter]')?.dataset.mapFilter;
      if (!k) return;
      if (k === 'all') mapHidden = {}; else if (Object.prototype.hasOwnProperty.call(mapFilters,k)) mapHidden[k] = !mapHidden[k]; else return;
      try { localStorage.setItem('wip-map-filters', JSON.stringify(mapHidden)); } catch (err) { /* без хранилища */ }
      paintMapFilters();
    });
    paintMapFilters();
  }
  const FIT_BAND = 3;
  // Preserve animation and focus on unchanged chunks. Siege tokens paint last.
  function updateMobChunks(buckets, siege) {
    const root = el['l-mon'];
    const old = new Map([...root.children].filter(g => g.hasAttribute('data-ck')).map(g => [g.dataset.ck, g]));
    let changed = false;
    for (const [key, group] of old) {
      if (!buckets.has(key)) { group.remove(); changed = true; }
    }
    let cursor = root.firstElementChild;
    for (const [key, parts] of buckets) {
      let group = old.get(key);
      if (!group) {
        group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        group.setAttribute('class', 'ck');
        group.dataset.ck = key;
      }
      const html = parts.join('');
      if (layerMarkup.get(group) !== html) {
        group.innerHTML = html;
        layerMarkup.set(group, html);
      }
      if (cursor !== group) { root.insertBefore(group, cursor); changed = true; }
      cursor = group.nextElementSibling;
    }
    if (layerMarkup.get(root) !== siege) {
      for (const node of [...root.children]) if (!node.hasAttribute('data-ck')) node.remove();
      if (siege) root.insertAdjacentHTML('beforeend', siege);
      layerMarkup.set(root, siege);
    }
    if (changed || !ckLists['l-mon']) ckIndex('l-mon');
  }
  function renderMonsters() {
    syncDeco();
    const out = [], mb = new Map();
    const now = Date.now();
    let want = null; try { want = Screens.markedSpecies(); } catch (e) { want = null; }   // 2.4.5: источники ресурсов для отмеченных рецептов
    for (const sp of [...map.spawns, ...guestList, ...(rareSp ? [rareSp] : [])]) {
      if (!known(sp.idx)) continue;
      const p = px(sp.idx), T = Tiers.get(sp.tier), col = T.edge;
      if (!alive(sp)) {
        if (st.defeated[sp.id] > now) {
          bucketPush(mb, p, `<g class="bones" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})"><path d="M-8 -6 L8 6 M8 -6 L-8 6" stroke="#e8dcc0" stroke-width="3" stroke-linecap="round"/><circle cx="0" cy="-2" r="4.5" fill="#e8dcc0" stroke="#3a3228"/></g>`);
        }
        continue;
      }
      const elite = eliteOf(sp), fig = bossFigure(sp);
      bucketPush(mb, p, `<g data-i="${sp.idx}" class="mon${freshIdx.has(sp.idx) ? ' fresh' : ''}${sp.idx === nextMonIdx ? ' next-step' : ''}${sp.boss || sp.zone ? ' boss' : ''}${sp.zone ? ' zone' : ''}${elite ? ' elite' : ''}${sp.guest ? ' guest' : ''}${sp.rare ? ' rare' : ''}${want && want.has(sp.species + ':' + sp.tier) ? ' want' : ''}${fitOn && Math.abs(HexMap.lvlOf(sp) - Profile.level()) > FIT_BAND ? ' far' : ''}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})${sp.boss || sp.zone ? ' scale(1.25)' : ''}">
        <ellipse cy="18" rx="15" ry="4" fill="#000" opacity=".45"/>
        <g class="bob" style="animation-delay:${-((sp.guest ? sp.idx : sp.id) % 7) * 0.37}s">
          ${fig ? figureToken(fig, sp, col) : `<circle r="21" fill="#1b1c20"/><g clip-path="url(#clip-token)">${monsterArt(sp)}</g>${castleArmour(sp)}
          <circle r="${sp.boss || sp.zone ? 22 : 21}" fill="none" stroke="${col}" stroke-width="${sp.boss || sp.zone ? 2 : 3}"/>`}${!fig && (sp.boss || sp.zone) ? ((cr) => `<circle r="25" fill="none" stroke="${cr}" stroke-width="2.5" stroke-dasharray="5 3"/><path class="boss-crown" d="M-11 -22 L-7 -31 L-2 -24 L0 -33 L2 -24 L7 -31 L11 -22Z" fill="${cr}" stroke="#3a2a08" stroke-width="1.2"/>`)(sp.zone ? '#c9d3e6' : '#f2c94c') : ''}${elite ? '<circle r="24.5" fill="none" stroke="#f2c94c" stroke-width="2"/><g class="elite-star" transform="translate(-15 -15)"><circle r="7.5" fill="#2a1f05" stroke="#f2c94c" stroke-width="1.3"/><path d="M0 -4.6 L1.3 -1.4 L4.6 -1.4 L2 0.7 L2.9 4 L0 2.1 L-2.9 4 L-2 0.7 L-4.6 -1.4 L-1.3 -1.4Z" fill="#f2c94c"/></g>' : ''}
          ${lvlBadge(T, col, HexMap.lvlOf(sp), !!(sp.boss || sp.zone))}${sp.leader ? '<g class="leader-mark" transform="translate(-15 -16)"><circle r="7" fill="#c9a24a" stroke="#fff3c4" stroke-width="1.2"/><path d="M-4 2 L-4 -2 L-2 0 L0 -3 L2 0 L4 -2 L4 2 Z" fill="#3a2a08"/></g>' : ''}
        </g></g>`);
    }
    renderSiegeTokens(out);
    updateMobChunks(mb, out.join(''));
    syncNextGlow();
    setTimeout(() => freshIdx.clear(), 1600);
    renderEvents();
  }

  /* ---------- 1.5.4: события и логова ---------- */
  const EV_GLYPH = {
    cache: '<path d="M-11 -5 Q0 -13 11 -5Z" fill="#a06a35" stroke="#f2c94c" stroke-width="1.5"/><rect x="-11" y="-5" width="22" height="13" rx="2" fill="#8a5a2b" stroke="#f2c94c" stroke-width="1.5"/><path d="M-11 0 H11" stroke="#f2c94c" stroke-width="1.5"/><rect x="-2.5" y="-2" width="5" height="5" fill="#f2c94c"/>',
    altar: '<path d="M-10 10 H10 L7 4 H-7Z" fill="#7b7f8c" stroke="#d9e2ff" stroke-width="1.3"/><rect x="-5" y="-5" width="10" height="9" fill="#9aa0b0" stroke="#d9e2ff" stroke-width="1.3"/><path d="M0 -15 Q6 -9 0 -6 Q-6 -9 0 -15Z" fill="#7fd0ff"/>',
    cart: '<rect x="-11" y="-7" width="18" height="10" rx="2" fill="#b07a3a" stroke="#ffe0a0" stroke-width="1.3"/><circle cx="-6" cy="6" r="3.5" fill="#3a2a18" stroke="#ffe0a0" stroke-width="1.3"/><circle cx="4" cy="6" r="3.5" fill="#3a2a18" stroke="#ffe0a0" stroke-width="1.3"/><path d="M7 -3 L12 -9" stroke="#ffe0a0" stroke-width="1.8" stroke-linecap="round"/>',
    paw: '<ellipse cx="0" cy="4" rx="6" ry="5" fill="#e9d6b8"/><circle cx="-7" cy="-3" r="2.6" fill="#e9d6b8"/><circle cx="-2.5" cy="-7.5" r="2.6" fill="#e9d6b8"/><circle cx="2.5" cy="-7.5" r="2.6" fill="#e9d6b8"/><circle cx="7" cy="-3" r="2.6" fill="#e9d6b8"/><path d="M6 9 L12 3" stroke="#ff6b6b" stroke-width="2.2" stroke-linecap="round"/>',
    bush: '<circle cx="-6" cy="3" r="6" fill="#3f7a3a"/><circle cx="5" cy="3" r="6.5" fill="#4b8a44"/><circle cx="0" cy="-3" r="7" fill="#5aa052"/><text y="5" text-anchor="middle" font-size="11" font-weight="700" fill="#fff4c0">?</text>',
    ruins: '<path d="M-11 10 V-2 H-6 V-9 H-1 V10Z" fill="#8c8678" stroke="#e8e0cc" stroke-width="1.3"/><path d="M2 10 V-4 L7 -6 V10Z" fill="#a39c8a" stroke="#e8e0cc" stroke-width="1.3"/><path d="M-13 10 H12" stroke="#e8e0cc" stroke-width="1.6"/>',
    cavern: '<path d="M-14 11 Q-13 -11 0 -12 Q13 -11 14 11Z" fill="#4a4a55" stroke="#aab4ff" stroke-width="1.5"/><path d="M-6 11 Q-5 -2 0 -3 Q5 -2 6 11Z" fill="#0c0c14"/><path d="M-1 -8 l1.5 3 l-3 0Z M5 -6 l1 2 l-2 0Z" fill="#aab4ff"/>',
    obelisk: '<path d="M-5 10 L-3 -10 L0 -15 L3 -10 L5 10Z" fill="#5a6a9a" stroke="#cfe0ff" stroke-width="1.4"/><path d="M-9 10 H9" stroke="#cfe0ff" stroke-width="1.8"/><path d="M0 -6 l1.8 3 l-3.6 0Z" fill="#ffe27a"/>',
    spring: '<ellipse cx="0" cy="6" rx="12" ry="5" fill="#2f6fa0" stroke="#bfe9ff" stroke-width="1.4"/><path d="M0 -12 Q6 -4 0 0 Q-6 -4 0 -12Z" fill="#7fd0ff" stroke="#e6f6ff" stroke-width="1"/>',
    wreck: '<path d="M-13 4 Q0 12 13 4 L9 -2 H-9Z" fill="#7a5530" stroke="#e8c98a" stroke-width="1.3"/><path d="M0 -2 V-14" stroke="#e8c98a" stroke-width="1.8"/><path d="M0 -14 L8 -9 H0Z" fill="#d7d0c0" stroke="#e8c98a" stroke-width="1"/>',
    watch: '<path d="M-6 10 L-4 -4 H4 L6 10Z" fill="#7a6a4a" stroke="#e8d9b0" stroke-width="1.3"/><path d="M-8 -4 H8 L5 -10 H-5Z" fill="#9a4a3a" stroke="#e8d9b0" stroke-width="1.3"/><rect x="-1.6" y="0" width="3.2" height="6" fill="#1b1510"/>',
    lair: '<path d="M-16 11 Q-15 -13 0 -14 Q15 -13 16 11Z" fill="#5b5048" stroke="#cfc0a8" stroke-width="1.5"/><path d="M-7 11 Q-6 -3 0 -4 Q6 -3 7 11Z" fill="#111"/><circle cx="-2.5" cy="3" r="1.4" fill="#ff5d3a"/><circle cx="2.5" cy="3" r="1.4" fill="#ff5d3a"/>',
  };
  // Картинка объекта карты (art/map/ev-<имя>.webp, 128×128, прозрачный фон) или запасной вектор, пока картинки нет.
  const evIcon = (g) => (typeof Art !== 'undefined' && Art.has('map/ev-' + g)
    ? `<image href="${Art.url('map/ev-' + g)}" x="-17" y="-19" width="34" height="34" preserveAspectRatio="xMidYMid meet"/>`
    : EV_GLYPH[g]);
  const evActive = (e) => !(st.evUsed[e.id] > Date.now());
  const lairReady = (l) => !(st.lairCd[l.id] > Date.now()) || (Profile.data.lair && Profile.data.lair.id === l.id);
  const eliteOf = (sp) => world.elites.get(sp.id) || null;
  function renderEvents() {
    if (!el['l-ev']) return;
    const out = [];
    for (const e of world.events) {
      if (!known(e.idx) || !evActive(e) || monsterAt(e.idx)) continue;
      const p = px(e.idx);
      out.push(`<g class="ev ev-${e.kind}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})"><circle r="17" fill="#1b1c20" opacity=".88"/><circle r="17" fill="none" stroke="#e8c76a" stroke-width="2" stroke-dasharray="4 3"/>${evIcon(World.EVENTS[e.kind].glyph)}</g>`);
    }
    for (const l of world.lairs) {
      if (!known(l.idx)) continue;
      const p = px(l.idx), T = Tiers.get(l.tier), ready = lairReady(l);
      out.push(`<g class="ev lair${ready ? '' : ' cold'}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})"><circle r="21" fill="#1b1c20" opacity=".9"/><circle r="21" fill="none" stroke="${T.edge}" stroke-width="3"/>${evIcon('lair')}
        <g class="tier-badge" transform="translate(15 14)"><circle r="7.5" fill="${T.color}" stroke="${T.edge}" stroke-width="1.3"/><text y="3.4" fill="${T.ink}">${l.tier}</text></g></g>`);
    }
    for (const m of world.landmarks || []) {
      if (!known(m.idx)) continue;
      const p = px(m.idx), done = !!st.found[m.id], L = World.LANDMARKS[m.kind];
      out.push(`<g class="ev lm${done ? ' done' : ''}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})"><circle r="17" fill="#17222a" opacity=".9"/><circle r="17" fill="none" stroke="${done ? '#6f8a7a' : '#7fd0ff'}" stroke-width="2"/>${evIcon(L.glyph)}${done ? '<path d="M7 9 l3 3 l6 -7" fill="none" stroke="#9be09b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' : ''}</g>`);
    }
    (st.pins || []).forEach((i, n) => {
      const p = px(i);
      out.push(`<g class="pin" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})"><path d="M0 0 V-26" stroke="#2b1d10" stroke-width="2.4" stroke-linecap="round"/><path d="M0 -26 L15 -21 L0 -15Z" fill="#e0452f" stroke="#2b1d10" stroke-width="1.3" stroke-linejoin="round"/><circle r="3" fill="#2b1d10"/><text x="6" y="-17.5" font-size="8" font-weight="700" fill="#fff">${st.pinNames && st.pinNames[i] ? st.pinNames[i].slice(0, 12) : n + 1}</text></g>`);
    });
    replaceLayer('l-ev', out.join(''));
    mini.dirty = true; drawMini();
  }

  function placePlayer(animate, ms = STEP_MS) {
    const g = el['l-player'];
    if (!g.firstChild) {
      const heroKey = 'map/hero-' + myKind();
      if (window.HMFaces?.valid(window.hmLook) || Figures.wearsGift(myKind()) || (typeof Art !== 'undefined' && Art.has(heroKey))) {   // фигурка героя (1.7.7): стоит на подставке, голубое кольцо — «это я»
        g.innerHTML = `<g id="pl"><ellipse cy="13" rx="19" ry="5.5" fill="#000" opacity=".5"/><ellipse cy="12" rx="25" ry="8" class="pl-pulse" style="fill:none"/>
          <ellipse cy="12" rx="21" ry="6.5" fill="none" stroke="#7fa2ff" stroke-width="3"/>
          ${window.HMFaces?.valid(window.hmLook) ? window.HMFaces.svg(window.hmLook,true) : Figures.wearsGift(myKind()) ? Figures.winterFigure(myKind(),true) : `<image href="${Art.url(heroKey)}" x="-30" y="-47" width="60" height="60" preserveAspectRatio="xMidYMid meet" style="filter:drop-shadow(0 2px 2px rgba(0,0,0,.55))"/>`}</g>`;
      } else {
      const avatar = Figures.ownAvatar(myKind(), Profile.gear()).replace('<svg ', '<svg x="-21" y="-21" width="42" height="42" ');
      g.innerHTML = `<g id="pl"><ellipse cy="19" rx="16" ry="4.5" fill="#000" opacity=".5"/><circle r="28" class="pl-pulse"/>
        <circle r="22" fill="#2f3a52"/><g clip-path="url(#clip-token)">${avatar}</g><circle r="22" fill="none" stroke="#7fa2ff" stroke-width="3.5"/></g>`;
      }
    }
    const pl = g.firstChild, p = px(st.pos);
    pl.style.transition = animate ? `transform ${ms}ms linear` : 'none';
    pl.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    petToken(p.x, p.y, animate ? ms : 0);
  }
  // 2.2.1: питомец на карте — идёт следом за героем, по касанию «говорит» и раз за выход что-нибудь находит
  let petFound = false;
  function petToken(x, y, ms) {
    const g = el['l-player'];
    let t = document.getElementById('pet-tok');
    const pet = (typeof Profile !== 'undefined' && Profile.petsOpen && Profile.petsOpen()) ? Profile.homePet() : null;
    if (!pet || typeof Art === 'undefined' || !Art.has('pets/' + pet.speciesId)) { if (t) t.remove(); return; }
    if (!t) {
      t = document.createElementNS('http://www.w3.org/2000/svg', 'g'); t.id = 'pet-tok'; t.style.cursor = 'pointer';
      t.innerHTML = `<ellipse cy="9" rx="13" ry="4" fill="#000" opacity=".45"/><image href="${Art.url('pets/' + pet.speciesId)}" x="-19" y="-29" width="38" height="38" preserveAspectRatio="xMidYMid meet" style="filter:drop-shadow(0 2px 2px rgba(0,0,0,.55))"/><rect x="-24" y="-34" width="48" height="48" fill="transparent"/>`;
      t.addEventListener('click', (e) => { e.stopPropagation(); petTap(); });
      g.appendChild(t);
    }
    t.style.transition = ms ? `transform ${ms}ms linear` : 'none';
    t.style.transform = `translate(${(x - 26).toFixed(1)}px, ${(y + 6).toFixed(1)}px)`;
  }
  function petTap() {
    const pet = Profile.homePet(); if (!pet) return;
    const name = Pets.petTitle(pet), tr = Pets.trustOf(pet);
    const lines = tr >= 150 ? [_t("{0} трётся о ногу и не отходит ни на шаг.", [name]), _t("{0} смотрит на вас с обожанием.", [name])]
      : tr >= 50 ? [_t("{0} довольно семенит рядом.", [name]), _t("{0} принюхивается и поглядывает по сторонам.", [name])]
      : [_t("{0} осторожно держится рядом.", [name]), _t("{0} присматривается к вам.", [name])];
    let msg = lines[Math.floor(Math.random() * lines.length)];
    if (!petFound) {
      petFound = true;
      const chance = Math.min(0.9, 0.3 + tr / 400 + (Pets.talentRank(pet, 'nose') ? 0.2 : 0));
      if (Math.random() < chance) {
        const n = Math.max(1, Math.round((3 + Math.random() * 6) * (1 + Hero.levelOf(Profile.data ? Profile.data.xp : 0).level / 20)));
        Profile.addCoins(n); msg += ' ' + _t("И находит монеты: {0}.", [n]);
      }
    }
    toast(msg, 3600);
  }
  // Плавный шаг (1.4.9): позиция фигуры и камера меняются каждый кадр (rAF), без пауз между сотами.
  // Skip only intermediate repaints. Always finish at the original time and position.
  function deferMapFrame(t, previous, progress) {
    return previous > 0 && progress < 1 && t - previous < 33 &&
      (document.body.classList.contains('meet-eco') || document.documentElement.classList.contains('hm-economy'));
  }
  let glideEnd = 0;
  function glide(a, b, ms) {
    const pl = el['l-player'].firstChild;
    if (!pl) return sleep(ms);
    pl.style.transition = 'none';
    const pt = document.getElementById('pet-tok'); if (pt) pt.style.transition = 'none';
    let prevT = 0;
    return new Promise((res) => {
      const now = performance.now(), t0 = (glideEnd > now - 40 && glideEnd <= now + 16) ? glideEnd : now;
      glideEnd = t0 + ms;
      const frame = (t) => {
        const k = Math.max(0, Math.min(1, (t - t0) / ms));
        if (deferMapFrame(t, prevT, k)) { requestAnimationFrame(frame); return; }
        const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k;
        // 1.8.8: «шаг» — лёгкий подскок и покачивание с каждой соты
        const hop = k < 1 ? Math.abs(Math.sin(k * Math.PI)) * 5 : 0, sway = k < 1 ? Math.sin(k * Math.PI * 2) * 3 : 0;
        pl.style.transform = `translate(${x.toFixed(1)}px, ${(y - hop).toFixed(1)}px) rotate(${sway.toFixed(1)}deg)`;
        if (pt) { const kk = Math.max(0, k - 0.3), hop2 = kk < 1 ? Math.abs(Math.sin(kk * Math.PI * 2)) * 4 : 0; pt.style.transform = `translate(${(a.x + (b.x - a.x) * kk - 26).toFixed(1)}px, ${(a.y + (b.y - a.y) * kk + 6 - hop2).toFixed(1)}px)`; }
        const v = walkView || view(), sx = x * cam.s + cam.x, sy = y * cam.s + cam.y;
        const dx = sx - v.width / 2, dy = sy - v.height / 2, zx = v.width * CAM_DEAD, zy = v.height * CAM_DEAD;
        const ox = Math.abs(dx) > zx ? dx - Math.sign(dx) * zx : 0, oy = Math.abs(dy) > zy ? dy - Math.sign(dy) * zy : 0;
        const dt = prevT ? Math.min(64, t - prevT) : 16; prevT = t;
        if (ox || oy) { const f = 1 - Math.exp(-dt / 120); cam.x -= ox * f; cam.y -= oy * f; clampCam(); applyCam(true); }   // 2.2.7: плавность не зависит от частоты кадров
        if (k < 1) requestAnimationFrame(frame); else res();
      };
      requestAnimationFrame(frame);
    });
  }
  function refreshPlayerArt() { if (!map) return; el['l-player'].innerHTML = ''; placePlayer(false); }

  // 2.2.10: линия пути — два постоянных узла, меняются только атрибуты (замена узлов на каждом шаге пересчитывала весь SVG карты)
  let pathEls = null;
  function drawPath(path) {
    const root = el['l-path'];
    if (!pathEls || !pathEls.line.isConnected || pathEls.line.parentNode !== root) {
      root.innerHTML = '<polyline class="path" points="" style="display:none"/><circle r="9" class="path-goal" style="display:none"/>';
      pathEls = { line: root.firstChild, goal: root.lastChild };
    }
    if (!path || !path.length) { pathEls.line.style.display = 'none'; pathEls.goal.style.display = 'none'; return; }
    const pts = [st.pos, ...path].map((i) => { const p = px(i); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' ');
    const g = px(path[path.length - 1]);
    pathEls.line.setAttribute('points', pts); pathEls.goal.setAttribute('cx', g.x.toFixed(1)); pathEls.goal.setAttribute('cy', g.y.toFixed(1));
    pathEls.line.style.display = ''; pathEls.goal.style.display = '';
  }

  /* ---------- туман войны ---------- */
  // Видно на 3 соты вокруг, с холмов — на 4.
  function revealAround(i) {
    const r = Math.max(2, (map.cells[i].terrain === 'hills' ? 4 : 3) - Sky.visionPenalty(Sky.kindAt()));   // густой туман — обзор меньше
    let changed = false;
    for (const n of HexMap.area(map, i, r)) {
      if (revealed.has(n)) continue;
      revealed.add(n);
      changed = true;
      if (fogEls.size) lift(n, i);
    }
    // Встреченные существа попадают в бестиарий. Проверяем все открытые
    // точки появления (включая возрождённых и ночных гостей), но обходим
    // меньшую из двух коллекций — не всю исследованную карту на каждом шаге.
    const seen = Profile.data.seen;
    const candidates = revealed.size <= spawnAt.size ? revealed : spawnAt.keys();
    for (const n of candidates) {
      if (!revealed.has(n)) continue;
      const sp = spawnAt.get(n);
      if (sp && alive(sp) && !(seen[sp.species] >= sp.tier)) seen[sp.species] = sp.tier;
    }
    return changed;
  }

  /* ---------- камера ---------- */
  let lastView = null;                  // размеры поля карты с прошлого замера (cull() не должен заставлять браузер пересчитывать вёрстку)
  /* 2.3.9: размеры поля карты запоминаются. Раньше они измерялись при каждом движении пальца или мыши — сразу после сдвига
     карты, и браузер был вынужден тут же пересчитывать страницу (при перетаскивании на это уходила заметная часть кадра).
     Замер сбрасывается, когда поле действительно может измениться: размер окна, поворот, полный экран, смена режима,
     начало нового жеста. */
  let viewOk = false;
  const viewDirty = () => { viewOk = false; };
  const view = () => { if (!viewOk || !lastView) { lastView = el['map-svg'].getBoundingClientRect(); viewOk = lastView.width > 0; } return lastView; };
  // 2.2.7: во время ходьбы (light) каждый кадр двигается только сама карта; отсечение невидимого и миникарта — не чаще раза в 180 мс
  // 2.2.10: пока карта едет (шаг героя, перетаскивание, масштаб) — фоновые анимации (покачивание зверей, дым, облака, погода) стоят,
  // иначе каждый кадр пересчитывает стили десятков тысяч узлов и картинка дёргается. Через 0,35 с покоя всё оживает.
  let movingOn = false, movingTimer = 0;
  function setMoving(on, hold = 350) {
    clearTimeout(movingTimer); movingTimer = 0;
    if (on) { if (!movingOn) { movingOn = true; document.body.classList.add('map-moving'); } return; }
    movingTimer = setTimeout(() => { movingTimer = 0; if (stepping) return; movingOn = false; document.body.classList.remove('map-moving'); }, hold);
  }
  let heavyAt = 0, heavyTimer = 0, miniAt = 0;
  function camHeavy(full = false) {
    // A frame can reach the deadline before a pending timer is dispatched.
    clearTimeout(heavyTimer);
    heavyTimer = 0;
    heavyAt = performance.now();
    el['map-svg'].classList.toggle('far', cam.s < 0.62);
    cull();
    if (full || !movingOn || heavyAt - miniAt > 600) { miniAt = heavyAt; drawMini(); }
  }
  function cameraKey() {
    return JSON.stringify([Profile.data.name,Profile.data.loc,st.seed,st.ver,st.floor,st.pos]);
  }
  function rememberCamera() {
    if (!map || !st || !document.body.classList.contains('mode-map')) return;
    try {
      const v = view();
      sessionStorage.setItem('hm350-camera',JSON.stringify({key:cameraKey(),scale:cam.s,
        x:(v.width/2-cam.x)/cam.s,y:(v.height/2-cam.y)/cam.s}));
    } catch {}
  }
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('pagehide',rememberCamera);
  function applyCam(light) {
    const world = el['map-world'];
    if (gpuMap) world.style.transform = `translate(${cam.x.toFixed(1)}px, ${cam.y.toFixed(1)}px) scale(${cam.s.toFixed(3)})`;
    else {
      const next = `translate(${cam.x.toFixed(1)} ${cam.y.toFixed(1)}) scale(${cam.s.toFixed(3)})`;
      if (world.getAttribute('transform') !== next) world.setAttribute('transform', next);
    }
    if (!light) return camHeavy(true);
    // Never outrun the 40px overscan during a fast drag or a zoom.
    if (cam.s !== culledScale || Math.abs(cam.x - culledX) >= 40 || Math.abs(cam.y - culledY) >= 40) return camHeavy();
    const remaining = 180 - (performance.now() - heavyAt);
    if (remaining <= 0) camHeavy();
    else if (!heavyTimer) heavyTimer = setTimeout(camHeavy, remaining);
  }
  let walkView = null;                  // 2.2.7: на время ходьбы размеры поля замеряются один раз — иначе каждый кадр заставлял браузер пересчитывать вёрстку
  function clampCam() {
    const v = walkView || view(), R = HexMap.RADIUS + 1;
    const w = SIZE * Math.sqrt(3) * R * cam.s, h = SIZE * 1.5 * R * cam.s;
    cam.x = Math.min(v.width / 2 + w, Math.max(v.width / 2 - w, cam.x));
    cam.y = Math.min(v.height / 2 + h, Math.max(v.height / 2 - h, cam.y));
  }
  let camAnim = 0;
  function centerOn(i, smooth = true, anchor = null) {
    const v = view(), p = typeof i === 'object' ? i : px(i);   // номер соты или точка карты {x, y}
    const tx = (anchor?.x ?? v.width / 2) - p.x * cam.s, ty = (anchor?.y ?? v.height / 2) - p.y * cam.s;
    cancelAnimationFrame(camAnim);
    if (!smooth) { cam.x = tx; cam.y = ty; clampCam(); applyCam(); return; }
    const x0 = cam.x, y0 = cam.y, t0 = performance.now();
    setMoving(true);
    let lastPaint = 0;
    const stepFn = (t) => {
      const k = Math.min(1, (t - t0) / 350), e = 1 - Math.pow(1 - k, 3);
      if (deferMapFrame(t, lastPaint, k)) { camAnim = requestAnimationFrame(stepFn); return; }
      lastPaint = t;
      cam.x = x0 + (tx - x0) * e; cam.y = y0 + (ty - y0) * e;
      clampCam(); applyCam(k < 1);
      if (k < 1) camAnim = requestAnimationFrame(stepFn); else setMoving(false);
    };
    camAnim = requestAnimationFrame(stepFn);
  }
  // Наименьший масштаб — чтобы вся карта помещалась на экране.
  function minScale() {
    const v = view(), R = HexMap.RADIUS + 1;
    return Math.max(0.15, Math.min(v.width / (SIZE * Math.sqrt(3) * 2 * R), v.height / (SIZE * 3 * R)) * 0.95);
  }
  function zoomAt(sx, sy, factor) {
    const s2 = Math.max(minScale(), Math.min(MAX_S, cam.s * factor));
    const wx = (sx - cam.x) / cam.s, wy = (sy - cam.y) / cam.s;
    cam.s = s2;
    cam.x = sx - wx * s2; cam.y = sy - wy * s2;
    setMoving(true); setMoving(false, 450);
    clampCam(); applyCam(true);
  }
  // Следим за игроком: если он ушёл к краю экрана — плавно подтягиваем камеру.
  function follow() {
    const v = view(), p = px(st.pos);
    const sx = p.x * cam.s + cam.x, sy = p.y * cam.s + cam.y;
    if (sx < v.width * (0.5 - CAM_DEAD) || sx > v.width * (0.5 + CAM_DEAD) || sy < v.height * (0.5 - CAM_DEAD) || sy > v.height * (0.5 + CAM_DEAD)) centerOn(st.pos);
  }

  /* ---------- ввод ---------- */
  function cellAt(clientX, clientY) {
    const v = view();
    const wx = (clientX - v.left - cam.x) / cam.s, wy = (clientY - v.top - cam.y) / cam.s;
    const h = HexMap.fromPixel(wx, wy, SIZE);
    const i = map.index.get(HexMap.key(h.q, h.r));
    // Рисунок здания выше своей соты (крыша, труба, флаг заходят на соту сверху). Клик по любой видимой части
    // здания должен открывать само здание, а не вести героя на соседнюю пустую соту (так «не входилось»
    // в Кузницу и к Охотникам). Рамка рисунка — как в MapArt.building: x ±30, y от −40 до +19 от центра соты.
    if (i === undefined || (!map.cells[i].building && !map.cells[i].street && !monsterAt(i))) {
      for (const b of map.buildings) {    // рамка растёт вместе с рисунком (scale здания), центр — середина его сот
        const p = bCenter(b), k = (HexMap.BUILDINGS[b.id].scale || 1.35) / 1.35;
        if (Math.abs(wx - p.x) <= 26 * k && wy - p.y >= -40 * k && wy - p.y <= 4 * k) return b.idx;   // 1.2.9: только крыша, не ряд под зданием
      }
    }
    return i === undefined ? -1 : i;
  }

  function bindInput() {
    const svg = el['map-svg'];
    const pointers = new Map();
    let drag = null, pinch = null, panFrame = 0;
    // Pointer events can outpace the display. Paint the latest position once per frame.
    function cancelPan() {
      if (panFrame) cancelAnimationFrame(panFrame);
      panFrame = 0;
    }

    for (const ev of ['resize', 'orientationchange']) window.addEventListener(ev, viewDirty);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && trimTimer) { clearTimeout(trimTimer); trimChunks(); }
    });
    for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, viewDirty);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(viewDirty).observe(svg);
    svg.addEventListener('pointerdown', (e) => {
      viewDirty();
      svg.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false };
      if (pointers.size === 2) {
        if (panFrame) { cancelPan(); clampCam(); applyCam(true); }
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: cam.s };
        if (drag) drag.moved = true;
      }
    });
    svg.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) {
        if (e.pointerType === 'mouse') hover(cellAt(e.clientX, e.clientY));
        return;
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2 && pinch) {
        const [a, b] = [...pointers.values()], v = view();
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        zoomAt((a.x + b.x) / 2 - v.left, (a.y + b.y) / 2 - v.top, (pinch.s * d / pinch.d) / cam.s);
        return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 7) drag.moved = true;
      if (drag.moved) {
        cam.x = drag.cx + dx; cam.y = drag.cy + dy;
        if (!panFrame) {
          setMoving(true);
          svg.classList.add('dragging');
          panFrame = requestAnimationFrame(() => { panFrame = 0; clampCam(); applyCam(true); });
        }
      }
    });
    const up = (e) => {
      if (!pointers.has(e.pointerId)) return;
      if (panFrame) { cancelPan(); clampCam(); }
      pointers.delete(e.pointerId);
      svg.classList.remove('dragging');
      if (!pointers.size) { setMoving(false); applyCam(); }
      if (pointers.size === 1) {
        const [p] = [...pointers.values()];
        drag = { x: p.x, y: p.y, cx: cam.x, cy: cam.y, moved: true };
        pinch = null;
        return;
      }
      if (pointers.size === 0) {
        if (drag && !drag.moved && e.type === 'pointerup' && !window.hmWorldTap?.(e.clientX,e.clientY)) tap(cellAt(e.clientX, e.clientY));
        drag = null; pinch = null;
      }
    };
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('pointerleave', () => hover(-1));
    svg.addEventListener('contextmenu', (e) => { e.preventDefault(); togglePin(cellAt(e.clientX, e.clientY)); });
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const v = view();
      zoomAt(e.clientX - v.left, e.clientY - v.top, Math.pow(1.0015, -e.deltaY));
    }, { passive: false });
    window.addEventListener('resize', () => { if (document.body.classList.contains('mode-map')) {
      viewOk = false;
      clampCam(); applyCam();
      frameEncounter(document.querySelector('#map-card .mcv'));
    } });
    /* 1.6.4 (WIP-09): карта с клавиатуры. Tab выводит на карту; стрелки двигают курсор по сотам, Ввод или Пробел — то же,
       что касание соты (войти в здание, начать бой, идти), Escape закрывает карточку. Что под курсором — читает скринридер (aria-live). */
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('role', 'application');
    svg.setAttribute('aria-label', _t("Карта. Стрелки — выбрать соту, Ввод — действие, плюс и минус — масштаб."));
    let live = document.getElementById('map-live');
    if (!live) { live = document.createElement('div'); live.id = 'map-live'; live.className = 'sr-only'; live.setAttribute('aria-live', 'polite'); document.body.appendChild(live); }
    let kb = -1;
    const kbMove = (dx, dy) => {
      if (kb < 0 || kb >= map.cells.length) kb = st.pos;
      const a = px(kb), len = Math.hypot(dx, dy);
      let best = -1, bs = 0.35;
      for (const n of HexMap.neighbors(map, kb)) {
        const b = px(n), d = Math.hypot(b.x - a.x, b.y - a.y) || 1, sc = ((b.x - a.x) * dx + (b.y - a.y) * dy) / (d * len);
        if (sc > bs) { bs = sc; best = n; }
      }
      if (best < 0) return;
      kb = best; hoverIdx = -2; hover(kb);
      const v = view(), p = px(kb), sx = cam.x + p.x * cam.s, sy = cam.y + p.y * cam.s;
      if (sx < 40 || sy < 40 || sx > v.width - 40 || sy > v.height - 40) centerOn(kb);
      live.textContent = (el['map-tip'].textContent || '').trim();
    };
    svg.addEventListener('focus', () => { if (kb < 0) kb = st.pos; });
    svg.addEventListener('blur', () => { hover(-1); });
    document.addEventListener('keydown', (e) => {
      if (e.target !== svg || !document.body.classList.contains('mode-map') || Screens.isOpen || Inventory.isOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (dir) { e.preventDefault(); kbMove(dir[0], dir[1]); }
      else if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); if (kb < 0) kb = st.pos; tap(kb); }
    });
    document.addEventListener('keydown', (e) => {
      if (!document.body.classList.contains('mode-map') || Screens.isOpen || Inventory.isOpen) return;
      if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
      const v = view();
      if (e.key === 'Escape') closeCard();
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {      // 1.5.5: I — сумка, B — бестиарий, Home — в деревню (по коду клавиши: и в русской раскладке)
        const go = { KeyI: 'm-gear', KeyB: 'm-best', Home: 'm-home', KeyJ: 'm-log', KeyP: 'm-pin', KeyM: 'm-mini' }[e.code];
        if (go) { e.preventDefault(); document.getElementById(go).click(); }
      }
      if (e.key === '+' || e.key === '=') zoomAt(v.width / 2, v.height / 2, 1.2);
      if (e.key === '-') zoomAt(v.width / 2, v.height / 2, 1 / 1.2);
    });
  }

  // 1.3.1: при наведении на здание светится контур самого здания (рисунок), а не сота под ним.
  function hover(i) {
    if (i === hoverIdx) return;
    hoverIdx = i;
    const lit = el['l-village'].querySelector('.bldg.lit');
    if (lit) lit.classList.remove('lit');
    el['map-svg'].classList.remove('over-bldg');
    if (i < 0) {
      el['l-hover'].innerHTML = '';
      if (!pinMode) el['map-tip'].textContent = _t("Нажмите на соту, чтобы идти. Нажмите на существо, чтобы узнать о нём и напасть.");
      return;
    }
    const bid = known(i) && map.cells[i].building;
    if (bid && !monsterAt(i)) {
      const g = el['l-village'].querySelector(`.bldg[data-b="${bid}"]`);
      if (g) { g.classList.add('lit'); el['map-svg'].classList.add('over-bldg'); }
      el['l-hover'].innerHTML = '';
      const info = HexMap.BUILDINGS[bid];
      if (!pinMode) el['map-tip'].innerHTML = _t("<b>{0}</b> — {1} Нажмите, чтобы войти.", [info.name, info.desc]);
      return;
    }
    const p = px(i);
    el['l-hover'].innerHTML = `<polygon points="${hexPts(p.x, p.y, 0.94)}" class="hover-hex"/>`;
    if (!pinMode) el['map-tip'].innerHTML = describe(i);
  }

  // 2.3.6: заметная вспышка на сете (переход из журнала к метке/достопримечательности) — туман не трогает,
  // просто привлекает взгляд на 1.2с, чтобы переход с центровкой камеры был явно виден.
  function flashCell(i) {
    if (i < 0) return;
    const p = px(i), id = 'flash' + Math.random().toString(36).slice(2, 8);
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.id = id;
    g.innerHTML = `<polygon points="${hexPts(p.x, p.y, 0.94)}" class="jump-flash"/>`;
    el['l-ev'].appendChild(g);
    setTimeout(() => { const n = document.getElementById(id); if (n) n.remove(); }, 1300);
  }

  function describe(i) {
    if (!known(i)) return _t("Неизведанная земля");
    const t = tierOfCell(i), sp = monsterAt(i);
    const zone = t ? _t(" · зона <b style=\"color:{0}\">{1}</b>", [Tiers.get(t).edge, Tiers.get(t).name]) : '';
    if (sp) return `<b>${Bestiary.MONSTERS[sp.species].name}</b> ${tierChip(sp.tier, Growth.steps(st, sp), HexMap.lvlOf(sp))}${sp.leader ? _t(" · Вожак") : ''}${zone}`;
    { const o = oakSpot(); if (o && o.idx === i && Art.has('map/oak-ancient')) return _t("<b>Вековой дуб</b> · рядом живёт жук-точильщик") + zone; }
    const sg = siegeAt(i);
    if (sg) return `<b>${Bestiary.MONSTERS[sg.r.species].name}</b> ${tierChip(sg.r.tier)}${sg.looter ? _t(" · похититель") : _t(" · осада")}${zone}`;
    const lm = lmAt.get(i);
    if (lm) return `<b>${World.LANDMARKS[lm.kind].name}</b>${st.found[lm.id] ? _t(" · осмотрено") : _t(" · можно осмотреть")}${zone}`;
    const s = spawnAt.get(i);
    if (s && st.defeated[s.id] > Date.now()) return _t("{0} · {1} вернётся через {2} мин.{3}", [HexMap.terrainName(map, i), Bestiary.MONSTERS[s.species].name, Math.ceil((st.defeated[s.id] - Date.now()) / 60000), zone]);
    return `${HexMap.terrainName(map, i)}${zone}`;
  }

  function tap(i) {
    if (i < 0) return;
    // Queue permits ordinary pathfinding and fog discovery only.
    if (window.hmMapSearch) {
      if (window.hmOfferPending || i === st.pos || !map.cells[i]) return;
      if (known(i) && (map.cells[i].building || monsterAt(i) || siegeAt(i) ||
          evAt.has(i) || lairAt.has(i) || lmAt.has(i))) {
        toast(_t("Во время поиска можно только перемещаться по карте."));
        return;
      }
      walkTo(i);
      return;
    }
    closeCard();
    if (pinMode) { setPinMode(false); el['map-tip'].innerHTML = describe(i); return togglePin(i); }
    el['map-tip'].innerHTML = describe(i);
    const sg = known(i) ? siegeAt(i) : null;
    if (sg) return showRaider(sg.r, sg.looter);
    const sp = known(i) ? monsterAt(i) : null;
    if (sp) return showMonster(sp);
    const ev = known(i) && evAt.get(i);
    if (ev && evActive(ev)) return approach(i, () => showEvent(ev));
    const lr = known(i) && lairAt.get(i);
    if (lr) return approach(i, () => showLair(lr));
    const lm = known(i) && lmAt.get(i);
    if (lm) return approach(i, () => showLandmark(lm));
    if (i === st.pos) return Inventory.open('left');   // 1.3.6: нажатие на своего героя — карточка героя и сумка
    const c = map.cells[i];
    if (c.building) return goBuilding(c.building, i);
    if (known(i) && !HexMap.passable(map, i)) return toast(_t("{0}: сюда не пройти", [HexMap.terrainName(map, i)]));
    if (i === st.pos) return;
    walkTo(i);
  }

  /* ---------- ходьба ---------- */
  function walkTo(goal, onArrive, adjacent = false) {
    if (window.hmWorldTap) window.dispatchEvent(new Event('hm-manual-route'));
    walking = { goal, onArrive, adjacent };
    if (!stepping) stepLoop();
  }

  let monstersDirty = false;
  function flushMonsters() { if (monstersDirty) { monstersDirty = false; renderMonsters(); } }

  if (typeof window !== 'undefined') window.hmMapWalking = () => stepping;
  async function stepLoop() {
    stepping = true;
    walkView = view();
    setMoving(true);
    while (walking) {
      if (window.hmOfferPending) { walking = null; drawPath(null); break; }
      const w = walking;
      const arrived = w.adjacent ? HexMap.dist(map.cells[st.pos], map.cells[w.goal]) <= 1 : st.pos === w.goal;
      if (arrived) {
        walking = null;
        drawPath(null);
        flushMonsters();
        if (w.onArrive) w.onArrive();
        break;
      }
      const path = HexMap.findPath(map, st.pos, w.goal, known, w.exploredOnly ? i => !known(i) || blocked(i) : blocked);
      const stopAt = path && w.adjacent ? path.slice(0, -1) : path;
      if (!path || (!stopAt.length && !w.adjacent)) {
        walking = null;
        drawPath(null);
        toast(known(w.goal) ? _t("{0}: туда нет пути", [HexMap.terrainName(map, w.goal)]) : _t("Дальше не пройти"));
        break;
      }
      drawPath(stopAt);
      const next = path[0];
      const ms = STEP_MS;   // 1.8.8: ровный шаг — болото, брод и дождь героя больше не замедляют (дорога выбирается по стоимости, скорость одна)
      const from = px(st.pos);
      st.pos = next;
      const reveal = revealAround(next);
      if (reveal) monstersDirty = true;   // 2.2.10: зверей перерисуем один раз по окончании пути — перерисовка слоя на каждом шаге рвала движение
      await glide(from, px(next), ms);
      updateRegion();
    }
    flushMonsters();
    stepping = false; walkView = null;
    setMoving(false); applyCam();
    updateRegion(true);
    renderHud();
    save();
  }

  /* ---------- здания ---------- */
  // Здание из нескольких сот: если герой уже на любой из них — сразу внутрь, иначе идёт к ближайшей.
  function goBuilding(id, i) {
    const open = () => openBuilding(id);
    const b = map.buildings.find((x) => x.id === id), own = (b && b.cells) || [i];
    if (own.includes(st.pos)) return open();
    const near = own.reduce((m, c) => (HexMap.dist(map.cells[st.pos], map.cells[c]) < HexMap.dist(map.cells[st.pos], map.cells[m]) ? c : m), own[0]);
    walkTo(near, open);
  }

  // 1.6.2: медали за мир
  function worldMedal(kind, arg) {
    const ms = Profile.noteWorld(kind, arg, Hero.tierFor(Profile.level()));
    ms.forEach((m) => toast(_t("Медаль! {0}", [Medals.nameFor(m.id)]), 3500));
  }
  function openBuilding(id) {
    const b = HexMap.BUILDINGS[id];
    if (b.soon) return toast(`${b.name}: ${b.desc}`);
    if (id === 'arena' && window.hmEnterArena && !Unlocks.isOpen(Profile.data,id)) return Screens.open('arena');
    if (!Unlocks.isOpen(Profile.data, id)) return toast(Unlocks.reason(Profile.data, id));
    worldMedal('visit', id);
    const existing = new Set(document.querySelectorAll('.modal-back,.overlay'));
    queueMicrotask(() => {
      const dialog = Array.from(document.querySelectorAll('.modal-back,.overlay')).find(n => !existing.has(n));
      if (dialog) dialog.dataset.hmVenue = id;
    });
    if (id === 'shop') return Screens.openShop();
    if (id === 'forge') return Screens.openForge();
    if (id === 'hunter') return showHunter();
    if (id === 'home') return Inventory.open('left', { armory: true });
    if (id === 'hall') return showHall();
    if (id === 'guardhouse') return showGuard();
    if (id === 'bank') return Screens.open('bank');
    if (id === 'castle') return enterCastle();
    if (id === 'castleExit') return leaveCastle();
    if (id === 'islandPier') return leaveIsland();
    if (id === 'dungeon') return enterTower();
    if (id === 'towerDoor') return towerDoor();
    if (id === 'towerStairs') return towerStairs();
    if (id === 'islandChest') return showIslandChest();
    if (['islandCamp','islandLookout','islandWreckage'].includes(id)) return showIslandClue(id);
    if (id === 'ruinHall') return showLord();
    if (id === 'ruinHouse' || id === 'ruinTower') return toast(`${b.name}: ${b.desc}`, 3500);
    if (id === 'tavern') return Screens.openTavern();
    if (id === 'mill') return Screens.openMill();
    if (id === 'mail') return Screens.openMail();
    if (id === 'junker') return Screens.openJunker();
    if (id === 'library') return Screens.openLibrary();
    if (id === 'jeweler') return Screens.openJeweler();
    if (id === 'artistWorkshop') return Screens.openArtistWorkshop();
    if (id === 'lighthouse') return openLighthouse();
    if (id === 'wreck') return Screens.openWreck();
    if (id === 'chest') return Screens.openChest('sapphire');
    if (id === 'chestRuby') return Screens.openChest('ruby');
    if (id === 'chestEmerald') return Screens.openChest('emerald');
    if (id === 'chestObsidian') return Screens.openChest('obsidian');
    if (id === 'kennel' || id === 'alchemist' || id === 'arena') return Screens.open(id);
  }

  // Маяк: смотритель зажигает огонь — открывается карта вокруг побережья (радиус 6), затем открывается его окно.
  function openLighthouse() {
    const b = map.buildings.find((x) => x.id === 'lighthouse');
    if (b) {
      let added = 0;
      for (const i of HexMap.area(map, b.idx, 6)) if (!revealed.has(i)) { revealed.add(i); added++; }
      if (added) { renderFog(); renderMonsters(); save(); toast(_t("Луч маяка осветил берег")); }
    }
    Screens.openLighthouse();
  }

  function showHall() {
    const explored = Math.round(revealed.size / map.cells.length * 100);
    const aliveCount = map.spawns.filter((sp) => alive(sp)).length;
    el['map-card'].innerHTML = _t("<div class=\"map-card\"><div class=\"mc-body\">\n      <b class=\"mc-title\">Ратуша</b><p class=\"hint\">{0} На площади у Ратуши — Торговые ряды: здесь выставляют объявления о продаже.</p>\n      <div class=\"stat-list\"><div><span>Уровень</span><b>{1}</b><small>опыт {2} / {3}</small></div>\n      <div><span>Побед</span><b>{4}</b><small>всего</small></div>\n      <div><span>Исследовано</span><b>{5}%</b><small>карты</small></div>\n      <div><span>Существ</span><b>{6}</b><small>сейчас на карте</small></div></div>\n      <p class=\"hint\">Чем дальше от деревни, тем выше цвет существ и богаче добыча.</p>\n      <div class=\"fac-row\">{7}<span>Ваша фракция: <b>{8}</b> ({9})</span></div>\n      <p class=\"hint\">Сохранение хранится в этом браузере. Чтобы перенести персонажа на другое устройство или в другой браузер — скачайте файл сохранения, а там загрузите его обратно.</p>\n      <div class=\"mc-act\">\n        <button type=\"button\" class=\"primary\" data-act=\"market\">Торговые ряды</button>\n        <button type=\"button\" data-act=\"faction\">Сменить фракцию</button>\n        <button type=\"button\" data-act=\"export-save\">Скачать сохранение</button>\n        <button type=\"button\" data-act=\"import-save\">Загрузить сохранение</button>\n        <button type=\"button\" data-act=\"close\">Закрыть</button>\n      </div>\n      <input type=\"file\" id=\"hall-import-input\" accept=\".json,application/json\" hidden></div></div>", [HexMap.BUILDINGS.hall.desc, Profile.level(), Profile.levelInfo().into, Profile.levelInfo().need === Infinity ? '—' : Profile.levelInfo().need, Profile.data.wins, explored, aliveCount, factionIcon(Profile.data.faction || 'dwarf', 'mini-emblem'), fac().name, fac().people]);
    const hallAct = el['map-card'].querySelector('.mc-act');
    if (hallAct) hallAct.insertAdjacentHTML('afterbegin', `<button type="button" class="primary" data-act="village">${_t("Улучшения деревни")}</button>`);   // 1.5.1: куда тратить золото
    if (hallAct && (Profile.backupSave('reset') || Profile.backupSave('previous') || Profile.backupSave('original'))) {
      hallAct.insertAdjacentHTML('afterend', `<div class="mc-act hall-backup" id="hall-backup"><b>${_t("Резервные сохранения")}</b>
        ${Profile.backupSave('previous') ? `<button type="button" data-act="backup-previous">${_t("Скачать предыдущего героя")}</button><button type="button" data-act="backup-restore">${_t("Восстановить предыдущего героя")}</button>` : ''}
        ${Profile.backupSave('reset') ? `<button type="button" data-act="backup-reset">${_t("Скачать героя до сброса")}</button>` : ''}
        ${Profile.backupSave('original') ? `<button type="button" data-act="backup-original">${_t("Скачать исходное сохранение")}</button>` : ''}</div>`);
    }
    // 1.9.0: если игра подключена к серверу — можно удалить свои данные на нём (152-ФЗ)
    try {
      const rem = typeof Net !== 'undefined' && Net.current && Net.current.remote;
      if (hallAct && rem && rem.enabled) hallAct.insertAdjacentHTML('beforebegin', `<p class="hint">${_t("Сохранение копируется на сервер игры. Если хотите, удалите свои данные с сервера: игра на этом устройстве останется, но копироваться на сервер больше не будет.")}</p><div class="mc-act" id="srv-box"><button type="button" data-act="srv-del">${_t("Удалить мои данные на сервере")}</button></div>`);
    } catch (e) { /* сервер не обязателен */ }
  }

  /* ---------- 1.8.9: стрелки компаса (js/compass.js): перенос на материке к Ратуше или к метке; нужен Пояс ---------- */
  const arrowsOk = () => !map.kind && !Profile.data.loc;
  function compassS() { return (Profile.data.compass = Compass.clean(Profile.data.compass)); }
  // A jump bypasses the step animation. Clear already mounted fog as well as saved visibility.
  function revealJump(idx, radius) {
    for (const n of HexMap.area(map, idx, radius)) {
      revealed.add(n);
      fogEls.get(n)?.remove();
      fogEls.delete(n);
    }
  }
  function arrowJump(kind, idx) {
    if (!arrowsOk() || !Compass.use(compassS(), kind, Profile.beltTier())) return toast(_t("Стрелки работают только на материке и только с Поясом"));
    closeCard(); walking = null; st.pos = idx;
    revealJump(idx, 3);
    renderMonsters(); placePlayer(false); centerOn(idx, false); drawPath(null); updateRegion(true); save(); renderHud();
    toast(kind === 'home' ? _t("Стрелка перенесла вас в деревню") : _t("Стрелка перенесла вас к метке"));
  }
  function goHome() {
    const h = map.start != null ? map.start : HexMap.center(map);
    if (st.pos === h) return toast(_t("Вы уже в деревне"));
    const C = compassS(), bt = Profile.beltTier();
    if (arrowsOk() && Compass.canUse(C, 'home', bt)) {
      el['map-card'].innerHTML = `<div class="map-card"><div class="mc-body"><b class="mc-title">${_t("Домой")}</b>
        <button type="button" class="primary" data-act="arrow-home">${_t("Стрелка домой (осталось {0})", [Compass.count(C, 'home')])}</button>
        <button type="button" class="primary" data-act="walk-home">${_t("Пойти пешком")}</button>
        <button type="button" data-act="close">${_t("Закрыть")}</button></div></div>`;
      return;
    }
    walkTo(h, () => toast(_t("Вы в деревне")));
  }

  // Скачивание сохранения. На обычном сайте (GitHub Pages и т.п.) — обычная ссылка-скачивание через blob.
  // Внутри предпросмотра на claude.ai обычная ссылка не срабатывает — там используется capability «downloads».
  async function exportSave(kind) {
    const json = kind ? Profile.backupSave(kind) : Profile.exportSave();
    if (!json) return;
    const stamp = new Date().toISOString().slice(0, 10);
    const nick = (Profile.data.name || 'save').trim().replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'save';
    const filename = `hrupkiy-mir-${kind || nick}-${stamp}.json`;
    if (typeof window !== 'undefined' && window.claude && typeof window.claude.use === 'function') {
      let downloads = null;
      try { downloads = await window.claude.use('downloads'); } catch (e) { downloads = null; }
      if (!downloads) { toast(_t("Скачивание здесь недоступно")); return; }
      try {
        await downloads.save({ filename, data: json });
        toast(_t("Сохранение скачано"));
      } catch (e) {
        if (!e || e.code !== 'declined') toast(_t("Не удалось скачать сохранение"));
      }
      return;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(_t("Сохранение скачано"));
  }

  function importSaveFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const ok = Profile.importSave(String(reader.result));
      if (!ok) { toast(_t("Не похоже на файл сохранения «Хрупкого мира»")); return; }
      closeCard();
      toast(_t("Сохранение загружено"));
      reset();
    };
    reader.onerror = () => toast(_t("Не удалось прочитать файл"));
    reader.readAsText(file);
  }

  /* ---------- монстры и бой ---------- */
  // Оценка опасности: модель шанса победы «среднего» игрока (combat.js, числа — balance.js, обучена на симуляторе).
  const DANGER = { easy: [_t("Лёгкий"), '#6ecb7a'], even: [_t("Равный"), '#e0c85a'], hard: [_t("Опасный"), '#f0913a'], deadly: [_t("Смертельный"), '#ff5d5d'] };
  // 2.0.4: оценка опасности учитывает трофейные эликсиры существа: броня и блок действуют 10 ходов (берём сильнейший), сила — один ход
  // (по доле ходов боя), жизнь — прибавка к ХП. Это среднее за бой, а не точный расчёт.
  const withLoot = (sc, loot) => {
    const out = { ...sc, stats: { ...sc.stats } };
    const FIGHT_TURNS = 7;
    let powerPct = 0;
    for (const [k, n] of Object.entries(loot)) {
      const { kind, tier } = Trophy.split(k);
      if (kind === 'power') powerPct += Elixirs.powerPct(tier) * Math.min(1, n / FIGHT_TURNS);
      else if (kind === 'defense') out.stats.defense = Math.max(out.stats.defense || 0, 0) + (n > 0 ? Elixirs.bonus(tier, 'defense') : 0);
      else if (kind === 'block') out.stats.block = (out.stats.block || 0) + (n > 0 ? Elixirs.bonus(tier, 'block') : 0);
      else if (kind === 'health') out.hp += Elixirs.heal(tier) * n;
    }
    if (powerPct > 0) out.stats.power = (out.stats.power || 0) + Combat.power({ dmg: sc.dmg, stats: sc.stats, buffs: [] }) * powerPct / 100;
    return out;
  };
  function spawnSwarm(sp) {
    if (!Bestiary.MONSTERS[sp.species].swarm) return 1;
    st.swarm = st.swarm || {};
    if (!st.swarm[sp.id]) {
      st.swarm[sp.id] = Bestiary.rollSwarmSize(sp.species, Math.random);
    }
    return st.swarm[sp.id] || 1;
  }
  const spawnScaled = (sp) => {
    const sc = scaleEnemy(sp.species, HexMap.lvlOf(sp), spawnSwarm(sp), {
      ...Sky.battleFx(), grow: Growth.steps(st, sp), depth: sp.depth,
      boss: sp.boss, zone: sp.zone, elite: eliteOf(sp), volley: sp.siegeV,
    });
    const loot = st.loot && st.loot[sp.id] && Trophy.eligible(sp) ? st.loot[sp.id] : null;
    return loot ? withLoot(sc, loot) : sc;
  };
  function danger(sp, sc = spawnScaled(sp)) {
    const habitat = HexMap.SPAWN[sp.species], m = Bestiary.MONSTERS[sp.species];
    const ordinary = !!habitat && !habitat.rare && !m.boss && !m.swarm && !sc.gearBudget &&
      !sp.boss && !sp.zone && !sp.guard && !sp.leader && !sp.rare && !sp.guest && !sp.castle && !sp.scorp && !sp.trait &&
      !(sp.depth > 1) && !(sp.siegeV > 0) && !eliteOf(sp) && !Growth.steps(st, sp) &&
      !(st.loot && st.loot[sp.id] && Trophy.eligible(sp));
    const p = Profile.dangerPreview({ max: sc.hp, dmg: sc.dmg, stats: sc.stats, ai: sc.ai }, sp.species, ordinary);
    return [...DANGER[Combat.dangerBand(p)], p];
  }

  function showMonster(sp) {
    const m = Bestiary.MONSTERS[sp.species], sc = spawnScaled(sp), col = Tiers.get(sp.tier).edge;
    const [dz, dcol, p] = danger(sp, sc);
    const ch = sp.boss && Story.BY_ID[sp.boss], story = Profile.data.story || {};
    const locked = ch && ch.final && !Story.finalOpen(story);
    const bossNote = ch ? _t("<p class=\"hint boss-note\">👑 <b>Страж осколка</b>: {0} {1}{2}</p>", [ch.lore, story.shards && story.shards[ch.id] ? _t("Осколок уже у вас — страж даёт двойные монеты.") : _t("За первую победу — осколок Великого Сердца и большая награда."), locked ? _t(" <b class=\"warn\">Спит, пока не собраны 4 осколка ({0}/4).</b>", [Story.shards(story)]) : '']) : '';
    const elite = eliteOf(sp), G = sp.boss && World.GUARDIANS[sp.boss];
    const ZB = sp.zone && World.ZONE_BOSSES[sp.zone], zoneWon = !!(Profile.data.zoneWon && Profile.data.zoneWon[sp.zone]);
    const zoneNote = ZB ? _t("<p class=\"hint boss-note\">👑 <b>Хозяин зоны</b>: {0} Добавочные приёмы: {1}. {2}</p>", [ZB.lore, ZB.affixes.map((a) => `«${World.AFFIXES[a].name}» — ${World.AFFIXES[a].desc}`).join('; '),
      zoneWon ? _t("Трофей уже взят — монеты за победу всё равно ×2.") : _t("За первую победу — трофей: монеты, опыт и редкая вещь вашего цвета.")]) + `<p class="hint boss-taunt"><i>${ZB.taunt}</i></p>` : '';
    const eliteNote = (elite ? _t("<p class=\"hint elite-note\">★ <b>Элитное существо</b>: свойство «{0}» — {1}. Крепче и злее, зато опыта ×{2} и монет ×{3}.</p>", [World.AFFIXES[World.affixFor(elite, m.ability)].name, World.AFFIXES[World.affixFor(elite, m.ability)].desc, World.ELITE.xp, World.ELITE.coins]) : '')
      + (G ? _t("<p class=\"hint elite-note\">👑 Особый приём стража — «{0}»: {1}.</p>", [G.name, G.desc]) : '');
    const xp = Math.round(Hero.xpReward(m, sp.tier, Profile.level(), HexMap.lvlOf(sp)) * (sp.scorp ? Balance.mobLevels.scorpReward : 1) * Growth.xpMul(Growth.steps(st, sp)) * (elite ? World.ELITE.xp : 1) * (Profile.perk('world') ? 1.15 : 1));
    const abil = Object.entries(sc.stats).filter(([, v]) => v > 0).map(([k, v]) => `<span class="chip mc-stat" data-stat="${k}">${uiStatIcon(k)}<span>${fmtStat(k, v)}</span></span>`).join('');
    const weakRes = Bestiary.resourcesWeak(sp.tier, Hero.tierFor(Profile.level()));   // 1.6.6: слабее вашего цвета — ресурсов нет
    const drops = weakRes ? `<span class="hint">${_t("ресурсы и снаряжение не выпадают: существо слабее на 2 цвета и больше")}</span>` : m.drops.map(([kind]) => MonsterArt.resIcon(kind, sp.tier)).join('');
    const near = HexMap.dist(map.cells[st.pos], map.cells[sp.idx]) <= 1;
    const art = sp.boss === 'b5' && Art.hasMonster('ancient-dragon') ? Art.monster('ancient-dragon', col) : MonsterArt.bust(sp.species, sp.tier);
    el['map-card'].innerHTML = _t("<div class=\"map-card\" style=\"--t:{0}\">\n      <div class=\"mc-art\">{1}</div>\n      <div class=\"mc-body\">\n        <b class=\"mc-title\">{2}</b> {3} <span class=\"danger\" style=\"--d:{4}\" title=\"Примерный шанс победы: {5}%\">{6} · ~{7}%</span>\n        <div class=\"mc-ability\">{8}{9} · приём <b>{10}</b>: {11}</div>\n        <p class=\"hint\">{12}</p>{13}\n        <div class=\"chips\"><span class=\"chip\">ХП {14}</span><span class=\"chip\">ИИ {15}</span>{16}</div>\n        <div class=\"mc-drops\"><span class=\"hint\">Добыча:</span>{17}<span class=\"hint\">монеты ~{18} · опыт +{19}</span></div>\n        <div class=\"mc-act\"><button type=\"button\" class=\"primary\" data-act=\"attack\" data-sp=\"{20}\" {21}>{22}</button><button type=\"button\" data-act=\"close\">Закрыть</button></div>\n      </div></div>", [col, art, sp.boss ? Story.bossName(sp.boss, m.name) : ZB ? ZB.title : m.name, tierChip(sp.tier, Growth.steps(st, sp), HexMap.lvlOf(sp)), dcol, Math.round(p * 100), dz, Math.round(p * 10) * 10, m.family, m.boss || ZB ? _t(" · босс") : '', Bestiary.ability(sp.species).name, Bestiary.ability(sp.species).desc, m.desc, bossNote + zoneNote + eliteNote + (ch ? `<p class="hint boss-taunt"><i>${ch.taunt}</i></p>` : '') + ((h) => (h ? `<p class="hint ammo-weak">🎯 ${h}</p>` : ''))(Ammo.hint(Profile.shotKind(), m.family)), sc.hp, sc.ai, abil, drops, MonsterArt.moneyHtml(Math.round(Bestiary.coinsAt(sp.species, sp.tier, HexMap.lvlOf(sp)) * (elite ? World.ELITE.coins : 1))), xp, sp.id, locked ? 'disabled' : '', near ? _t("В бой!") : _t("Подойти и напасть")]);
    const lootN = st.loot && st.loot[sp.id] && Trophy.eligible(sp) ? Trophy.total(st.loot[sp.id]) : 0;
    const grN = Growth.steps(st, sp);
    if (lootN > 0) {                                                  // 2.0.4: видно, что существо несёт трофеи героя
      const lnote = document.createElement('p'); lnote.className = 'hint grow-note';
      lnote.textContent = _t("Несёт трофеи, отнятые у героя: эликсиров {0}. Выпьет их в бою; убьёте — вернутся к вам.", [lootN]);
      const lb = el['map-card'].querySelector('.mc-body'); if (lb) lb.insertBefore(lnote, el['map-card'].querySelector('.mc-act'));
    }
    if (grN > 0) {                                                    // 2.0.0: видно, что существо выросло
      const note = document.createElement('p'); note.className = 'hint grow-note';
      note.textContent = _t("Окрепло после побед над героем (+{0}): здоровье и сила удара +{1}%, за победу больше опыта и монет.", [grN, Math.round(Growth.STEP * grN * 100 * 10) / 10]);
      const hb = el['map-card'].querySelector('.mc-body'); if (hb) hb.insertBefore(note, el['map-card'].querySelector('.mc-act'));
    }
    {                                                                // 2.4.0: словами — по силам ли существо; при первом показе объяснение точки
      const D = Balance.mobLevels.dot, dl = HexMap.lvlOf(sp) - Profile.level();
      const word = dl <= D.weak ? _t("Ниже вашего") : dl >= D.deadly ? _t("Намного выше вашего") : dl >= D.hard ? _t("Выше вашего") : _t("Близок к вашему");
      const lp = document.createElement('p'); lp.className = 'hint level-note'; lp.dataset.cmp = dl <= D.weak ? 'weak' : dl >= D.deadly ? 'deadly' : dl >= D.hard ? 'hard' : 'even';
      lp.textContent = _t("Уровень: {0} (существо {1}, герой {2}).", [word, HexMap.lvlOf(sp), Profile.level()]);
      if (!Profile.data.dotHintSeen) { lp.textContent += ' ' + _t("Точка у уровня показывает только разницу уровней, а прогноз победы учитывает характеристики."); Profile.data.dotHintSeen = 1; Profile.save(); }
      const nb = el['map-card'].querySelector('.mc-body'); if (nb) nb.insertBefore(lp, el['map-card'].querySelector('.mc-act'));
    }
    // 1.4.8: перед боем можно оставить питомца дома (он остаётся выбранным, просто не идёт в этот бой и следующие, пока галочка снята).
    if (Profile.hasUsablePet()) {
      const act = el['map-card'].querySelector('.mc-act');
      if (act) act.insertAdjacentHTML('beforebegin', `<label class="pet-toggle"><input type="checkbox" id="mc-pet"${Profile.petStay() ? '' : ' checked'}> ${_t("Взять питомца в бой: {0}", [Pets.petDisplayName(Profile.pet().speciesId)])}</label>`);
    }
    decorateMobCard(sp);
  }

  // Вид карточки существа: «Компакт» (по умолчанию), «Сбоку», «Портрет». Выбор — кнопка в углу карточки, хранится в браузере.
  const MC_SKINS = ['c', 'a', 'b'];
  const mcName = (v) => (v === 'a' ? _t("Сбоку") : v === 'b' ? _t("Портрет") : _t("Компакт"));
  const mcSkin = () => { try { const v = localStorage.getItem('gm-mob-card'); if (MC_SKINS.includes(v)) return v; } catch {} return smallCard.matches ? 'c' : 'b'; };
  // Keep commands outside the scrolling description on short screens.
  const smallCard = typeof matchMedia === 'function' && matchMedia('(max-width: 760px), (max-height: 520px)');
  function fitMonsterCard(card) {
    if (!card || !smallCard) return;
    const body = card.querySelector('.mc-body'), actions = card.querySelector('.mc-act');
    const more = card.querySelector('.mc-more');
    if (!actions || !more) return;
    if (smallCard.matches) {
      card.append(actions);
      actions.insertBefore(more, actions.lastElementChild);
    } else {
      body.querySelector('.mc-drops').after(more);
      body.append(actions);
    }
  }
  if (smallCard) smallCard.addEventListener?.('change', () => fitMonsterCard(document.querySelector('#map-card .mcv')));
  function decorateMobCard(sp) {
    const card = el['map-card'].querySelector('.map-card'); if (!card) return;
    const v = mcSkin();
    card.classList.add('mcv', 'mcv-' + v);
    card.insertAdjacentHTML('afterbegin', `<button type="button" class="mc-skin" data-mc-skin title="${_t("Вид карточки")}">${mcName(v)}</button>`);
    const abil = card.querySelector('.mc-ability'), mon = sp && Bestiary.MONSTERS[sp.species];
    if (abil && mon) abil.insertAdjacentHTML('afterbegin', Art.familyIcon(mon.family));
    if (abil) { const w = document.createElement('span'); w.className = 'mc-ab-t'; while (abil.firstChild && !(abil.firstChild.classList && abil.firstChild.classList.contains('fam-ic'))) w.appendChild(abil.firstChild); const ic = abil.firstChild; const rest = document.createDocumentFragment(); while (ic && ic.nextSibling) rest.appendChild(ic.nextSibling); w.appendChild(rest); abil.appendChild(w); }
    if (abil) {                                                       // плашка приёма растёт вместе с текстом: текст не обрезается
      let ph = 80, fs = 11.5; const tx = abil.querySelector('.mc-ab-t');
      const set = () => { abil.style.setProperty('--ph', ph + 'px'); abil.style.fontSize = fs + 'px'; };
      const fits = () => !tx || tx.offsetHeight <= ph * 0.62;
      set();
      while (!fits() && ph < 112) { ph += 8; set(); }         // сначала плашка растёт, потом шрифт мельчает, потом ещё немного растёт
      while (!fits() && fs > 9.5) { fs -= 0.5; set(); }
      while (!fits() && ph < 144) { ph += 8; set(); }
    }
    const chance = card.querySelector('.danger');
    if (chance) { chance.insertAdjacentHTML('beforebegin', `<span class="mc-chance-label">${_t("Прогноз боя")}: </span>`); }
    const hp = card.querySelector('.chips > .chip:first-child');
    if (hp) { hp.classList.add('mc-stat'); hp.dataset.stat = 'health'; hp.insertAdjacentHTML('afterbegin', uiStatIcon('health')); }
    const reward = card.querySelector('.mc-drops > .hint:last-child');
    if (reward) reward.classList.add('mc-reward-summary');
    const ttl = card.querySelector('.mc-title');
    if (ttl && sp && sp.zone) ttl.insertAdjacentHTML('beforebegin', Art.zoneIcon(sp.zone));
    const body = card.querySelector('.mc-body'), drops = card.querySelector('.mc-drops');
    if (body && drops) drops.insertAdjacentHTML('afterend', `<button type="button" class="mc-more" data-mc-more aria-expanded="false">${_t("Подробнее")} ▾</button>`);
    fitMonsterCard(card);
    card.dataset.targetCell = sp.idx;
    frameEncounter(card);
  }
  function frameEncounter(card) {
    if (!smallCard.matches || !card || !map.cells[card.dataset.targetCell]) return;
    const box = card.getBoundingClientRect(), v = view();
    const side = box.left > v.left + v.width * .35;
    const top = Math.min(90, v.height / 4);
    centerOn(Number(card.dataset.targetCell), true, {
      x: (side ? box.left - v.left : v.width) / 2,
      y: (top + (side ? v.height - 50 : box.top - v.top)) / 2
    });
  }
  function mcCycle(btn) {
    const card = btn.closest('.map-card'); if (!card) return;
    const cur = MC_SKINS.find((k) => card.classList.contains('mcv-' + k)) || 'c', nx = MC_SKINS[(MC_SKINS.indexOf(cur) + 1) % MC_SKINS.length];
    card.classList.remove('mcv-' + cur); card.classList.add('mcv-' + nx);
    btn.textContent = mcName(nx);
    frameEncounter(card);
    try { localStorage.setItem('gm-mob-card', nx); } catch (e) { /* без хранилища выбор не запомнится */ }
  }
  function mcMore(btn) {
    const card = btn.closest('.map-card'); if (!card) return;
    const on = card.classList.toggle('mc-open');
    frameEncounter(card);
    btn.setAttribute('aria-expanded',String(on));
    btn.textContent = (on ? _t("Свернуть") : _t("Подробнее")) + (on ? ' ▴' : ' ▾');
  }

  function closeCard() { el['map-card'].innerHTML = ''; }

  function attack(sp) {
    closeCard();
    if (!alive(sp)) return;
    if (sp.boss && Story.BY_ID[sp.boss].final && !Story.finalOpen(Profile.data.story)) return toast(_t("Древний дракон спит: сначала соберите 4 осколка Сердца"));
    if (HexMap.dist(map.cells[st.pos], map.cells[sp.idx]) <= 1) return startFight(sp);
    walkTo(sp.idx, () => startFight(sp), true);
  }

  // 1.6.9: перед боем камера плавно приближается к существу, а после боя масштаб возвращается
  function zoomIn(idx, done) {
    let fired = false;
    const go = () => { if (!fired) { fired = true; done(); } };
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return go();
    const v = view(), p = px(idx), s0 = cam.s, s1 = Math.min(MAX_S, s0 * 1.4), x0 = cam.x, y0 = cam.y, t0 = performance.now();
    const tx = v.width / 2 - p.x * s1, ty = v.height / 2 - p.y * s1;
    fightFx.scale = s0;
    cancelAnimationFrame(camAnim);
    const stepFn = (t) => {
      const k = Math.min(1, (t - t0) / 360), e = 1 - Math.pow(1 - k, 3);
      cam.s = s0 + (s1 - s0) * e; cam.x = x0 + (tx - x0) * e; cam.y = y0 + (ty - y0) * e;
      applyCam();
      if (k < 1) camAnim = requestAnimationFrame(stepFn); else go();
    };
    camAnim = requestAnimationFrame(stepFn);
    setTimeout(go, 700);
  }
  function startFight(sp) {
    walking = null;
    zoomIn(sp.idx, () => beginFight(sp));
  }
  function beginFight(sp) {
    walking = null;
    battleSpawn = sp;
    Profile.data.monster = Object.assign({ id: sp.species, castle: !!sp.castle, castleSet: sp.castle && !sp.boss ? spiritSet(sp) : null, trait: sp.trait || null, tier: sp.tier, lvl: HexMap.lvlOf(sp), leader: !!sp.leader, scorp: sp.scorp || 0, swarm: spawnSwarm(sp), grow: Growth.steps(st, sp), depth: sp.depth > 1 ? sp.depth : 0, loot: Trophy.eligible(sp) && st.loot && st.loot[sp.id] ? { ...st.loot[sp.id] } : null, boss: sp.boss || null, zone: sp.zone || null, elite: eliteOf(sp), stale: Profile.data.loc === 'tower' && !!(st.won && st.won[(st.floor || 1) + ':' + sp.id]) }, Sky.battleFx());   // 2.0.9: в подземелье вещи падают только в комнатах, где вы ещё не побеждали   // рой не перебрасывается отступлением
    save();
    setMode('battle');
    enterBattle();
    startBattle();
  }

  // Учебный бой с бобром-хранителем (см. Screens.library): не привязан к конкретному существу на карте,
  // поэтому просто выставляет лёгкого противника и запускает бой тем же путём, что и startFight (без sp —
  // returnFromBattle не начисляет respawn/добычу зоны, что и требуется для тренировки).
  function startTraining(monsterId, tier, extra) {
    closeCard();
    walking = null;
    battleSpawn = null;
    Profile.data.monster = Object.assign({ id: monsterId, tier }, extra || {});
    save();
    setMode('battle');
    enterBattle();
    startBattle();
  }

  // 1.5.4: бой без существа на карте — логово, засада, Арена теней, Испытание дня (sel — Profile.data.monster целиком).
  function startSpecial(sel) {
    closeCard();
    if (typeof Screens !== 'undefined' && Screens.isOpen) Screens.close();
    walking = null;
    battleSpawn = null;
    if (!sel.arena && !sel.run && !sel.challenge && !sel.siege && sel.night === undefined) Object.assign(sel, Sky.battleFx());   // 1.7.1: ночь и непогода — в логове и засаде; Арена, Испытание и осада — без них
    Profile.data.monster = sel;
    save();
    setMode('battle');
    enterBattle();
    startBattle();
  }
  // Особые пометки боя (арена, испытание, логово, засада) живут только в бою: на карте герой считается как обычно.
  function stripSpecial() { const m = Profile.data.monster; if (m) for (const k of ['arena', 'run', 'lord', 'lordId', 'castle', 'castleSet', 'trait', 'challenge', 'lair', 'lairHp', 'ambush', 'siege', 'siegeKind', 'volley', 'night', 'wx']) delete m[k]; }
  // Подойти к клетке (на неё или рядом) и тогда выполнить fn.
  function approach(i, fn) {
    if (st.pos === i || HexMap.dist(map.cells[st.pos], map.cells[i]) <= 1) return fn();
    walkTo(i, fn, true);
  }
  const discoveryHead = (glyph,title,tier='',status='') => `<header class="discovery-head"><img src="art/map/ev-${glyph}.webp" alt=""><div><b class="mc-title">${title}</b>${tier ? colorChip(tier) : ''}${status ? `<small>${status}</small>` : ''}</div></header>`;
  const resultCard = (title, html, extra = '', compact = false, glyph = '') => {
    el['map-card'].innerHTML = `<div class="map-card${compact ? ' mc-compact-loot' : ''}${glyph?' discovery-result':''}"><div class="mc-body">${glyph?discoveryHead(glyph,title):`<b class="mc-title">${title}</b>`}<div class="mc-result">${html}</div>${extra}<div class="mc-act"><button type="button" data-act="close">${_t("Закрыть")}</button></div></div></div>`;
  };
  // Добыча из тайника: настоящие игровые значки, цвет и количество; название доступно и без распознавания рисунка.
  function cacheLootHtml(coins, drops) {
    return `<div class="mc-loot-coins">${_t("Монеты: {0}", [MonsterArt.moneyHtml(coins)])}</div>${drops.length ? '<div class="mc-loot-res">' + drops.map(r => {
      const name = Bestiary.RESOURCES[r.kind].name + ' (' + Tiers.get(r.tier).name + ')';
      return `<span class="mc-loot-item" style="--loot-tier:${Tiers.get(r.tier).color}" title="${escText(name)}"><span class="mc-loot-icon">${MonsterArt.resIcon(r.kind,r.tier)}</span><span class="mc-loot-label">${escText(name)}<strong> ×${r.n}</strong></span></span>`;
    }).join('') + '</div>' : ''}`;
  }
  // Быстрый бой: подходит к существу и сразу побеждает (награда — quickReward в game.js).
  function quickFight(sp) {
    if (!World.QUICK.enabled) return;
    closeCard();
    if (sp.rare) return toast(_t("Редкого зверя быстрым боем не взять: сразитесь с ним сами."), 3500);
    if (!alive(sp)) return;
    approach(sp.idx, () => {
      if (!alive(sp)) return;
      const html = quickReward(sp.species, sp.tier, HexMap.lvlOf(sp), { ...Sky.battleFx(), grow: Growth.steps(st, sp) });
      Growth.reset(st, sp);
      st.defeated[sp.id] = Date.now() + (sp.guest ? GUEST_REST_MS : RESPAWN_MS);
      if (st.swarm) delete st.swarm[sp.id];
      renderMonsters(); renderHud(); marketNews(); save();
      if (typeof Sound !== 'undefined' && Sound.win) Sound.win();   // 2.3.9: было SND — имя из js/game.js, здесь его нет, и звук победы в быстром бою не играл
      resultCard(_t("Быстрый бой: {0} повержен", [Bestiary.MONSTERS[sp.species].name]), html);
    });
  }

  // Вид существа для цвета tier (как на карте; для засад и логов).
  function speciesFor(tier, rand = Math.random) {
    const pool = Object.entries(HexMap.SPAWN).filter(([id, s]) => !s.fixed && tier >= s.tiers[0] && tier <= s.tiers[1] && Bestiary.MONSTERS[id]).map(([id]) => id);
    return pool.length ? pool[Math.floor(rand() * pool.length)] : 'wolf';
  }
  const randomAffix = () => World.AFFIX_IDS[Math.floor(Math.random() * World.AFFIX_IDS.length)];
  const evTier = (tier) => tier;   // 2.0.8: цвет события, логова и осады не занижается до цвета героя + 1
  function useEvent(e) { st.evUsed[e.id] = Date.now() + World.EVENT_RESPAWN; renderEvents(); save(); }

  function showEvent(e) {
    const E = World.EVENTS[e.kind], T = evTier(e.tier), d = Profile.data;
    let body = '', act = '';
    if (e.kind === 'cache') {
      body = _t("Под корнями старого дерева что-то блестит — чей-то тайник. Схватить быстро: добычи больше на половину, но рядом может дремать страж. Вскрыть осторожно: безопасно, добыча обычная.");
      act = `<button type="button" class="primary discovery-choice risky" data-ev="take" data-mode="fast" data-e="${e.id}"><b>${_t("Схватить (+50%, риск)")}</b><span>${MonsterArt.moneyHtml(Math.round(World.cacheCoins(T)*1.5))}</span></button><button type="button" class="primary discovery-choice safe" data-ev="take" data-mode="safe" data-e="${e.id}"><b>${_t("Вскрыть осторожно")}</b><span>${MonsterArt.moneyHtml(World.cacheCoins(T))}</span></button>`;
    } else if (e.kind === 'altar') {
      body = _t("Камень с рунами тихо гудит. Можно попросить одно благословение на {0 обычный бой|обычных боя|обычных боёв}.", [World.BLESSINGS.might.fights])
        + (d.blessing && d.blessing.fights > 0 ? _t(" Сейчас на вас: {0} (ещё боёв: {1}) — новое заменит его.", [World.BLESSINGS[d.blessing.kind].name, d.blessing.fights]) : '');
      act = Object.entries(World.BLESSINGS).map(([k, b]) => `<button type="button" class="primary discovery-choice" data-ev="bless" data-k="${k}" data-e="${e.id}"><img src="art/ui/stat-${k==='might'?'power':'health'}.webp" alt=""><b>${b.name}</b><span>${b.desc}</span></button>`).join('');
    } else if (e.kind === 'merchant') {
      st.evShop = st.evShop || {};
      const offers = st.evShop[e.id] = st.evShop[e.id] || merchantOffers(e);
      body = _t("Торговец с тележкой распродаёт остатки — дешевле Лавки.");
      act = offers.map((o, n) => o.sold ? '' : `<button type="button" class="primary" data-ev="buy" data-n="${n}" data-e="${e.id}" ${d.coins >= offerPrice(o) ? '' : 'disabled'}>${Gear.CONSUMABLES[o.k].name} ×${o.n} — ${MonsterArt.moneyHtml(offerPrice(o))}</button>`).join('');
    } else if (e.kind === 'beast') {
      body = _t("В траве прячется раненый зверь. Если перевязать его, он может отблагодарить. Нужен 1 эликсир жизни.");
      act = `<button type="button" class="primary" data-ev="heal" data-e="${e.id}" ${Profile.elixirBag().some((x) => x.kind === 'health') ? '' : 'disabled'}>${_t("Перевязать (−1 эликсир жизни)")}</button>`;
    } else if (e.kind === 'ambush') {
      const id = speciesFor(T), affix = World.affixFor(randomAffix(), Bestiary.MONSTERS[id].ability);
      body = _t("Засада! Из кустов выскакивает {0} ★ — элитное существо со свойством «{1}»: {2}.", [Bestiary.MONSTERS[id].name, World.AFFIXES[affix].name, World.AFFIXES[affix].desc]);
      act = `<button type="button" class="primary" data-ev="ambush" data-id="${id}" data-affix="${affix}" data-t="${T}" data-e="${e.id}">${_t("В бой")}</button>`;
    }
    el['map-card'].innerHTML = `<div class="map-card discovery-card" data-discovery="${e.kind}"><div class="mc-body">${discoveryHead(E.glyph,E.name,T)}<p class="hint">${body}</p><div class="mc-act">${act}<button type="button" data-act="close">${_t("Уйти")}</button></div></div></div>`;
  }
  // 1.6.5 (A2-01): цена у торговца считается от цены расходника НА ВАШЕМ УРОВНЕ (как в Лавке), а не от базовой: раньше на 46-м уровне
  // за 348 меди давали товар, который Лавка продаёт за ~12 000. Цена не хранится в предложении — старые сохранённые предложения тоже исправляются.
  const offerPrice = (o) => Math.round(Gear.bulkPrice(Profile.consumablePrice(o.k), o.n) * 0.6);
  function merchantOffers(e) {
    const round = Math.floor(Date.now() / World.EVENT_RESPAWN);
    const kinds = Object.keys(Gear.CONSUMABLES).filter((k) => !Gear.CONSUMABLES[k].alchemy)
      .sort((a, b) => World.hash(st.seed, e.id, round, a) - World.hash(st.seed, e.id, round, b));   // три разных товара
    const out = [];
    for (let n = 0; n < Math.min(3, kinds.length); n++) {
      const k = kinds[n];
      const cnt = 1 + Math.floor(World.hash(e.id, n, 'n') * 3);
      out.push({ k, n: cnt, sold: false });
    }
    return out;
  }
  function eventAction(b) {
    const e = world.events.find((x) => x.id === b.dataset.e);
    if (!e || !evActive(e)) return closeCard();
    const T = evTier(e.tier), d = Profile.data, k = b.dataset.ev;
    if (k === 'take') {
      const fast = b.dataset.mode === 'fast';
      if (fast && Math.random() < 0.3) {                              // 1.8.9: рядом дремал страж — тайник охраняет элитный зверь
        const id = speciesFor(T), affix = World.affixFor(randomAffix(), Bestiary.MONSTERS[id].ability);
        useEvent(e);
        return startSpecial({ id, tier: T, elite: affix, ambush: e.id });
      }
      worldMedal('cache');
      const coins = Math.round(World.cacheCoins(T) * (fast ? 1.5 : 1));
      Profile.addCoins(coins);
      const drops = Bestiary.rollDrops(speciesFor(T), T, Math.random, d.faction, Hero.tierFor(Profile.level())).resources;
      for (const r of drops) Profile.addRes(r.kind, r.tier, r.n);
      useEvent(e); renderHud(); if (typeof onEconomyChanged === 'function') onEconomyChanged();
      return resultCard(_t("Тайник"), cacheLootHtml(coins, drops), '', true,'cache');
    }
    if (k === 'bless') {
      worldMedal('altar');
      d.blessing = { kind: b.dataset.k, fights: World.BLESSINGS[b.dataset.k].fights };
      useEvent(e);
      return resultCard(_t("Древний алтарь"), _t("Благословение: {0} — {1} на {2 обычный бой|обычных боя|обычных боёв}.", [World.BLESSINGS[b.dataset.k].name, World.BLESSINGS[b.dataset.k].desc, d.blessing.fights]),'',false,'altar');
    }
    if (k === 'buy') {
      const offers = (st.evShop || {})[e.id]; const o = offers && offers[Number(b.dataset.n)];
      if (!o || o.sold || !Profile.spend(offerPrice(o))) return;
      Profile.addConsumable(o.k, o.n); o.sold = true;
      if (offers.every((x) => x.sold)) { delete st.evShop[e.id]; useEvent(e); closeCard(); toast(_t("Торговец распродал всё и уехал")); }
      else { save(); showEvent(e); }
      renderHud(); if (typeof onEconomyChanged === 'function') onEconomyChanged();
      return;
    }
    if (k === 'heal') {
      const hx = Profile.elixirBag().find((x) => x.kind === 'health');   // берётся самый слабый цвет
      if (!hx || !Profile.takeElixir('health', hx.tier)) return;
      const lines = [];
      const eggs = Object.keys(Pets.EGGS);
      if (Math.random() < 0.3) { const egg = eggs[Math.floor(Math.random() * eggs.length)]; Profile.addEgg(egg); lines.push(_t("<b class=\"lvlup\">Находка!</b> Зверь привёл вас к гнезду: {0} — высиживается в Питомнике", [Pets.EGGS[egg].name])); }
      const drops = Bestiary.rollDrops(speciesFor(T), T, Math.random, d.faction, Hero.tierFor(Profile.level())).resources.slice(0, 1);
      for (const r of drops) { Profile.addRes(r.kind, r.tier, r.n); lines.push(_t("Зверь оставил подарок: {0}", [`${Bestiary.RESOURCES[r.kind].name} (${Tiers.get(r.tier).name}) ×${r.n}`])); }
      if (!lines.length) { const c = World.cacheCoins(T); Profile.addCoins(c); lines.push(_t("Рядом нашлись монеты: {0}", [MonsterArt.moneyHtml(c)])); }
      useEvent(e); renderHud();
      return resultCard(_t("Раненый зверь"), _t("Зверь благодарно лизнул руку и убежал.") + '<br>' + lines.join('<br>'));
    }
    if (k === 'ambush') {
      useEvent(e);
      return startSpecial({ id: b.dataset.id, tier: Number(b.dataset.t), elite: b.dataset.affix, ambush: e.id });
    }
  }


  /* ---------- 1.6.9: достопримечательности ---------- */
  const LM_TEXT = {
    ruins: _t("Среди заросших плит лежит то, что не успели растащить. Здесь можно порыться."),
    cave: _t("В пещере сухо и тихо. На стенах блестят жилы, а на полу валяются следы чужого привала."),
    obelisk: _t("Камень покрыт звёздной резьбой. Стоит коснуться, и перед глазами раскинется вся округа."),
    spring: _t("Вода бьёт из-под камня и пахнет мятой. Родник дарует силу или стойкость."),
    wreck: _t("Корабль давно сел на мель. В трюме что-то осталось — прилив добрался не до всего."),
    watch: _t("На вышке ещё держится лестница. Сверху видно далеко, а в караулке остались вещи."),
  };
  function showLandmark(m) {
    const L = World.LANDMARKS[m.kind], done = !!st.found[m.id], T = evTier(m.tier);
    const xp = done ? 0 : World.landmarkXp(m.kind, T, Profile.level());
    const act = done ? '' : m.kind === 'spring'
      ? Object.entries(World.BLESSINGS).map(([k, b]) => `<button type="button" class="primary" data-lm="look" data-m="${m.id}" data-k="${k}">${b.name}: ${b.desc}</button>`).join('')
      : `<button type="button" class="primary" data-lm="look" data-m="${m.id}">${_t("Осмотреть")}</button>`;
    el['map-card'].innerHTML = `<div class="map-card discovery-card" data-discovery="${m.kind}" data-discovered="${done}"><div class="mc-body">${discoveryHead(L.glyph,L.name,T,done?_t("осмотрено"):_t("не осмотрено"))}<p class="hint">${LM_TEXT[m.kind]}${done ? ' ' + _t("Вы здесь уже всё осмотрели.") : ''}${!done && m.kind === 'spring' ? ' ' + _t("Выберите благословение; новое заменит прежнее.") : ''}</p>${done?'':`<div class="discovery-xp">${_t("Опыт: +{0}",[xp])}</div>`}<div class="mc-act">${act}<button type="button" data-act="close">${done ? _t("Закрыть") : _t("Уйти")}</button></div></div></div>`;
  }
  function revealArea(center, r) {
    let added = 0;
    for (const n of HexMap.area(map, center, r)) if (!revealed.has(n)) { revealed.add(n); added++; lift(n, center); }
    if (added) { renderMonsters(); mini.dirty = true; }
    return added;
  }
  function landmarkAction(b) {
    const m = (world.landmarks || []).find((x) => x.id === b.dataset.m);
    if (!m || st.found[m.id]) return closeCard();
    const T = evTier(m.tier), d = Profile.data, lines = [], L = World.LANDMARKS[m.kind];
    st.found[m.id] = true;
    const loot = (n, share = 1) => {
      for (let k = 0; k < n; k++) {
        const drops = Bestiary.rollDrops(speciesFor(T), T, Math.random, d.faction, Hero.tierFor(Profile.level())).resources;
        for (const r of drops) { Profile.addRes(r.kind, r.tier, r.n); lines.push(`<span class="discovery-loot">${MonsterArt.resIcon(r.kind,r.tier)}<span>${Bestiary.RESOURCES[r.kind].name} (${Tiers.get(r.tier).name}) ×${r.n}</span></span>`); }
      }
    };
    const coins = (mult) => { const c = Math.round(World.cacheCoins(T) * mult); Profile.addCoins(c); lines.unshift(_t("Монеты: {0}", [MonsterArt.moneyHtml(c)])); };
    if (m.kind === 'ruins') { coins(2.5); loot(1); }
    else if (m.kind === 'cave') { coins(1); loot(2); }
    else if (m.kind === 'obelisk') { const n = revealArea(m.idx, World.LANDMARK_REVEAL.obelisk); lines.push(_t("Открыто сот на карте: {0}", [n])); coins(0.6); }
    else if (m.kind === 'watch') { const n = revealArea(m.idx, World.LANDMARK_REVEAL.watch); lines.push(_t("Открыто сот на карте: {0}", [n])); coins(1); }
    else if (m.kind === 'spring') {
      const k = World.BLESSINGS[b.dataset.k] ? b.dataset.k : World.hash(st.seed, m.id, 'bl') < 0.5 ? 'might' : 'stone';
      d.blessing = { kind: k, fights: World.BLESSINGS[k].fights };
      lines.push(_t("Благословение: {0} — {1} на {2 обычный бой|обычных боя|обычных боёв}.", [World.BLESSINGS[k].name, World.BLESSINGS[k].desc, d.blessing.fights]));
    } else if (m.kind === 'wreck') {
      coins(3);
      const kinds = Object.keys(Gear.CONSUMABLES).filter((k) => !Gear.CONSUMABLES[k].alchemy);
      const k = kinds[Math.floor(World.hash(st.seed, m.id, 'cons') * kinds.length)];
      Profile.addConsumable(k, 2); lines.push(`${Gear.CONSUMABLES[k].name} ×2`);
    }
    Daily.registerPeaceful();
    const xp = World.landmarkXp(m.kind, T, Profile.level());
    if (xp > 0) {
      const beforeOpen = Unlocks.openIds(Profile.data);
      const up = Profile.addXp(xp);
      lines.push(_t("Опыт: +{0}", [xp]));
      if (up.to > up.from) lines.push(levelUpCard(up.from, up.to, beforeOpen));
    }
    renderEvents(); renderFog(); renderHud(); save();
    if (typeof onEconomyChanged === 'function') onEconomyChanged();
    toast(_t("Найдено: {0} ({1} из {2})", [L.name, Object.keys(st.found).length, world.landmarks.length]), 3200);
    resultCard(L.name, lines.join('<br>') || _t("Ничего ценного, но место запомнилось."),'',false,L.glyph);
  }

  /* ---------- 1.6.9: закладки на карте ---------- */
  const PIN_MAX = 5;
  function setPinMode(on) {
    pinMode = !!on;
    document.getElementById('m-pin').classList.toggle('on', pinMode); syncToolsHead();
    el['map-svg'].classList.toggle('pin-mode', pinMode);
    el['map-tip'].classList.toggle('pin-hint', pinMode);
    if (pinMode) el['map-tip'].textContent = _t("Нажмите на соту, чтобы поставить или снять метку.");
    else el['map-tip'].innerHTML = hoverIdx >= 0 ? describe(hoverIdx) : _t("Нажмите на соту, чтобы идти. Нажмите на существо, чтобы узнать о нём и напасть.");
  }
  function togglePin(i) {
    if (i < 0) return;
    const at = st.pins.indexOf(i);
    if (at >= 0) st.pins.splice(at, 1);
    else if (!known(i)) return toast(_t("Метку можно ставить только на открытую землю"));
    else if (st.pins.length >= PIN_MAX) return toast(_t("Меток не больше {0} — снимите одну", [PIN_MAX]));
    else st.pins.push(i);
    if (st.pinNames) Compass.prune(st.pinNames, st.pins);
    renderEvents(); save();
  }

  /* ---------- 1.6.9: мини-карта ---------- */
  const MINI = 160;
  const MINI_COL = { meadow: '#6f9a4a', forest: '#2f6a3a', hills: '#a08e5a', swamp: '#4f6038', water: '#3f78a8', mountain: '#808088', village: '#c2a66a', sea: '#244a7a', beach: '#dcc88e', river: '#4a8db4', field: '#b8a850', tundra: '#a9b592', snow: '#e4edf5', sand: '#dcbd72', badlands: '#b3764a', darkwood: '#2d3d38', ash: '#68635e' };
  function miniK() { const R = HexMap.RADIUS + 1; return Math.min(MINI / (2 * SIZE * Math.sqrt(3) * R), MINI / (2 * SIZE * 1.5 * R)); }
  // 1.7.1: мини-карту можно перетащить в удобное место (мышью или пальцем); положение запоминается на устройстве
  // (доли свободного места — переживает поворот экрана и смену размера окна). Нажатие без сдвига, как и раньше, переносит камеру;
  // двойное нажатие возвращает мини-карту на прежнее место.
  const MINI_POS_KEY = 'wip-mini-pos', MINI_GAP = 6;
  const miniClamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // Где мини-карту можно ставить: весь экран карты, кроме верхней полосы с героем и кнопками (она выше мини-карты).
  function miniBounds() {
    const c = mini.canvas, v = document.getElementById('map-view'), top = v.querySelector('.map-top'), bottom = v.querySelector('.map-bottom');
    const vr = v.getBoundingClientRect(), tb = top ? Math.ceil(top.getBoundingClientRect().bottom - vr.top) + MINI_GAP : MINI_GAP;
    const bb = bottom ? Math.floor(bottom.getBoundingClientRect().top - vr.top) : v.clientHeight;
    const w = c.offsetWidth, h = c.offsetHeight, y0 = Math.max(MINI_GAP, tb);
    return { x0: MINI_GAP, y0, x1: Math.max(MINI_GAP, v.clientWidth - w - MINI_GAP), y1: Math.max(y0, Math.min(v.clientHeight, bb) - h - MINI_GAP) };
  }
  function avoidMapTools(c, bounds) {
    const tools = document.getElementById('map-tools');
    if (!tools?.offsetWidth) return;
    const a = c.getBoundingClientRect(), t = tools.getBoundingClientRect();
    if (a.right <= t.left || a.left >= t.right || a.bottom <= t.top || a.top >= t.bottom) return;
    const below = c.offsetTop + t.bottom - a.top + MINI_GAP;
    const beside = c.offsetLeft + t.left - a.right - MINI_GAP;
    if (below <= bounds.y1) c.style.top = below + 'px';
    else if (beside >= bounds.x0) {
      c.style.left = beside + 'px';
      c.style.right = 'auto';
    }
  }
  function miniPlace() {
    const c = mini.canvas;
    if (!c || c.hidden) return;
    let pos = null;
    try { pos = JSON.parse(localStorage.getItem(MINI_POS_KEY) || 'null'); } catch (e) { /* без хранилища — на месте */ }
    const b = miniBounds();
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      c.style.left = c.style.top = c.style.right = '';
      // Штатная позиция из CSS тоже ограничена свободной частью карты.
      c.style.top = miniClamp(c.offsetTop, b.y0, b.y1) + 'px';
      avoidMapTools(c, b);
      return;
    }
    c.style.left = (b.x0 + miniClamp(pos.x, 0, 1) * (b.x1 - b.x0)).toFixed(0) + 'px';
    c.style.top = (b.y0 + miniClamp(pos.y, 0, 1) * (b.y1 - b.y0)).toFixed(0) + 'px';
    c.style.right = 'auto';
    avoidMapTools(c, b);
  }
  function miniSavePos() {
    const c = mini.canvas, b = miniBounds();
    const pos = { x: miniClamp((c.offsetLeft - b.x0) / Math.max(1, b.x1 - b.x0), 0, 1), y: miniClamp((c.offsetTop - b.y0) / Math.max(1, b.y1 - b.y0), 0, 1) };
    try { localStorage.setItem(MINI_POS_KEY, JSON.stringify(pos)); } catch (e) { /* не страшно */ }
  }
  function miniReset() {
    try { localStorage.removeItem(MINI_POS_KEY); } catch (e) { /* не страшно */ }
    miniPlace();
  }
  function initMini() {
    const c = document.createElement('canvas');
    c.id = 'map-mini'; c.className = 'map-mini'; c.width = MINI; c.height = MINI;
    c.setAttribute('aria-hidden', 'true');
    c.title = _t("Нажмите — перейти туда. Перетащите — переместить мини-карту. Двойное нажатие — вернуть на место.");
    document.getElementById('map-view').appendChild(c);
    mini.canvas = c; mini.ctx = c.getContext('2d');
    let drag = null, lastTap = { t: 0, x: 0, y: 0 };
    c.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, left: c.offsetLeft, top: c.offsetTop, moved: false };
      try { c.setPointerCapture(e.pointerId); } catch (err) { /* не страшно */ }
    });
    c.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag.moved = true; c.classList.add('dragging');
      const b = miniBounds();
      c.style.right = 'auto';
      c.style.left = miniClamp(drag.left + dx, b.x0, b.x1).toFixed(0) + 'px';
      c.style.top = miniClamp(drag.top + dy, b.y0, b.y1).toFixed(0) + 'px';
    });
    const finish = (e, cancelled) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null; c.classList.remove('dragging');
      try { c.releasePointerCapture(e.pointerId); } catch (err) { /* не страшно */ }
      if (d.moved) { miniSavePos(); miniPlace(); return; }
      if (cancelled) return;
      const now = Date.now();
      if (now - lastTap.t < 380 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 24) { lastTap.t = 0; miniReset(); return; }   // двойное нажатие
      lastTap = { t: now, x: e.clientX, y: e.clientY };
      const r = c.getBoundingClientRect(), k = miniK();
      const x = miniClamp((e.clientX - r.left - c.clientLeft) / Math.max(1, c.clientWidth), 0, 1);
      const y = miniClamp((e.clientY - r.top - c.clientTop) / Math.max(1, c.clientHeight), 0, 1);
      centerOn({ x: (x * MINI - MINI / 2) / k, y: (y * MINI - MINI / 2) / k });
    };
    c.addEventListener('pointerup', (e) => finish(e, false));
    c.addEventListener('pointercancel', (e) => finish(e, true));
    window.addEventListener('resize', miniPlace);
    window.addEventListener('medal', (e) => { const ids = (e.detail || []).map((id) => Medals.nameFor(id)); if (ids.length) setTimeout(() => toast(_t("Новая медаль: {0}", [ids.join(', ')]), 4200), 900); });   // 2.0.7: мастерские медали
    window.addEventListener('orientationchange', miniPlace);
  }
  function applyMiniVisible() {
    if (!mini.canvas) return;
    const wide = view().width >= 700;
    const on = st.mini === undefined ? wide : !!st.mini;
    mini.canvas.hidden = !on;
    const button = document.getElementById('m-mini');
    button.classList.toggle('on', on); button.setAttribute('aria-pressed', String(on)); syncToolsHead();
    if (on) { miniPlace(); mini.dirty = true; drawMini(); }
  }
  function drawMini() {
    if (!mini.canvas || mini.canvas.hidden || !map || mini.raf) return;
    mini.raf = requestAnimationFrame(() => { mini.raf = 0; paintMini(); });
  }
  function paintMini() {
    if (!map || !st) return;
    const k = miniK(), ctx = mini.ctx, half = MINI / 2, cs = SIZE * 1.78 * k;
    if (mini.dirty || !mini.base) {
      const b = document.createElement('canvas'); b.width = b.height = MINI; const bx = b.getContext('2d');
      bx.fillStyle = 'rgba(14,15,18,.82)'; bx.fillRect(0, 0, MINI, MINI);
      for (const c of map.cells) {
        const p = px(c.idx);
        bx.fillStyle = revealed.has(c.idx) ? (MINI_COL[c.terrain] || '#777') : '#202228';
        bx.fillRect(half + p.x * k - cs / 2, half + p.y * k - cs / 2, cs, cs);
      }
      mini.base = b; mini.dirty = false;
    }
    ctx.clearRect(0, 0, MINI, MINI);
    ctx.drawImage(mini.base, 0, 0);
    const dot = (i, col, r) => { const p = px(i); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(half + p.x * k, half + p.y * k, r, 0, 6.2832); ctx.fill(); };
    for (const m of world.landmarks || []) if (!mapHidden.landmarks && known(m.idx)) dot(m.idx, st.found[m.id] ? '#6f8a7a' : '#7fd0ff', 2.2);
    for (const l of world.lairs) if (!mapHidden.landmarks && known(l.idx)) dot(l.idx, '#e0652f', 2.4);
    for (const t of siegeTargets()) dot(t.r.idx, t.looter ? '#ffb347' : '#ff3b2f', 3.2);
    // Метки отличаются формой от событий и не раскрывают туман.
    for (const i of st.pins) if (known(i)) {
      const p = px(i), x = half + p.x * k, y = half + p.y * k;
      ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 3.5, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 3.5, y); ctx.closePath();
      ctx.fillStyle = '#f5ae63'; ctx.fill(); ctx.strokeStyle = '#26170b'; ctx.lineWidth = 1; ctx.stroke();
    }
    if (typeof window !== 'undefined') for (const p of window.hmWorldDots || []) {
      if (p.pos !== st.pos && map.cells[p.pos] && known(p.pos)) dot(p.pos, p.friend ? '#ffd554' : '#38e8ed', 3);
    }
    dot(st.pos, '#fff3c7', 4); ctx.strokeStyle = '#17100b'; ctx.lineWidth = 1.5; ctx.stroke();
    dot(st.pos, '#fff', 1.5);
    const v = view();
    if (v.width) {
      const x0 = half + (-cam.x / cam.s) * k, y0 = half + (-cam.y / cam.s) * k, w = v.width / cam.s * k, h = v.height / cam.s * k;
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.2; ctx.strokeRect(x0, y0, w, h);
    }
  }

  /* ---------- 1.6.9: журнал исследователя ---------- */
  function showJournal() {
    const total = new Array(11).fill(0), seen = new Array(11).fill(0);
    for (const c of map.cells) {
      const t = tierOfCell(c.idx);
      if (!t || !HexMap.passable(map, c.idx)) continue;
      total[t]++; if (known(c.idx)) seen[t]++;
    }
    const all = total.reduce((a, b) => a + b, 0), got = seen.reduce((a, b) => a + b, 0);
    if (all && got >= all && !Profile.data.explored100) { Profile.data.explored100 = true; Profile.save(); }   // 1.8.4: титул «Исследователь»
    const bars = Tiers.LIST.map((T, n) => {
      const t = n + 1, pct = total[t] ? Math.round(seen[t] / total[t] * 100) : 0;
      return `<div class="jr-row"><i class="jr-chip" style="--t:${T.color};--ti:${T.ink}">${T.id}</i><span class="jr-bar"><b style="width:${pct}%;background:${T.edge}"></b></span><small>${pct}%</small></div>`;
    }).join('');
    // 1.7.7: график побед над существами по цветам; при наведении на линию — «изучено N обитателей»
    const ts = Profile.tierStats(), wmax = Math.max(1, ...ts.wins);
    const winChart = Tiers.LIST.map((T, n) => {
      const t = n + 1, w = ts.wins[t], pct = Math.round(w / wmax * 100);
      return `<div class="jr-row jr-win" tabindex="0" data-tip="${_t("изучено {0 обитателя|обитателей|обитателей}", [ts.species[t]])}"><i class="jr-chip" style="--t:${T.color};--ti:${T.ink}">${T.id}</i><span class="jr-bar"><b style="width:${w ? Math.max(pct, 3) : 0}%;background:${T.edge}"></b></span><small>${w}</small><small class="jr-sp" title="${_t("изучено {0 обитателя|обитателей|обитателей}", [ts.species[t]])}">${ts.species[t]}</small></div>`;
    }).join('');
    const lms = world.landmarks || [];
    const doneN = lms.filter((m) => st.found[m.id]).length;
    const lmRows = lms.filter((m) => known(m.idx)).map((m) => `<li><button type="button" class="jr-go" data-jump="${m.idx}">${World.LANDMARKS[m.kind].name}</button> <span class="${st.found[m.id] ? 'jr-ok' : 'jr-new'}">${st.found[m.id] ? _t("осмотрено") : _t("не осмотрено")}</span></li>`).join('')
      + (lms.some((m) => !known(m.idx)) ? `<li class="jr-unk">${_t("Ещё не найдено: {0}", [lms.filter((m) => !known(m.idx)).length])}</li>` : '');
    const pinRows = st.pins.length ? st.pins.map((i, n) => {
      const dd = HexMap.dist(map.cells[st.pos], map.cells[i]);
      const nm = (st.pinNames || {})[i], C = compassS(), bt = Profile.beltTier();
      const arrow = arrowsOk() && Compass.canUse(C, 'mark', bt) ? `<button type="button" class="jr-go" data-arrow-pin="${i}">${_t("Стрелка ({0})", [Compass.count(C, 'mark')])}</button>` : '';
      const nameIn = C.diary ? `<input type="text" class="jr-name" data-pinname="${i}" maxlength="${Compass.NAME_MAX}" value="${nm || ''}" placeholder="${_t("Название")}" aria-label="${_t("Название метки")}">` : '';
      return `<li><button type="button" class="jr-go" data-jump="${i}">${nm || _t("Метка {0}", [n + 1])}</button> <span>${HexMap.terrainName(map, i)} · ${_t("{0 сота|соты|сот} отсюда", [dd])}</span> ${arrow} ${nameIn} <button type="button" class="jr-del" data-delpin="${i}" aria-label="${_t("Снять метку")}">×</button></li>`;
    }).join('') : `<li class="jr-unk">${_t("Меток нет. Кнопка «Метка» ставит их на карту.")}</li>`;
    const chronAll = typeof Chron !== 'undefined' ? Chron.list(Profile.data) : [];
    const chronArt = { win:'medal-arena', level:'rank-1', shard:'shard-1', pet:'medal-hatch', place:'medal-visit', lord:'medal-giant', ship:'medal-visit', belt:'medal-caches', floor:'medal-depth', rare:'medal-elite', chest:'medal-chests', lh:'medal-daily' };
    const chronRows = chronAll.length ? chronAll.slice(0, 20).map((e) => `<li class="jr-event" data-event="${e.k}"><img class="jr-event-art" src="art/ui/${chronArt[e.k]}.webp" alt=""><span class="jr-event-copy"><small>${Chron.dateStr(e.t)}</small><span>${escText(Chron.text(e))}</span></span></li>`).join('') + (chronAll.length > 20 ? `<li class="jr-unk">${_t("Ещё записей: {0}", [chronAll.length - 20])}</li>` : '') : `<li class="jr-unk">${_t("Пока пусто: первые события появятся после боёв и находок.")}</li>`;
    const explored = all ? Math.round(got / all * 100) : 0;
    const totalBattles = Math.max((Profile.data.stats && Profile.data.stats.battles) || 0, Profile.data.wins || 0);
    el['map-card'].innerHTML = `<div class="map-card jr-card"><div class="mc-body"><header class="jr-cover"><b class="mc-title">${_t("Журнал исследователя")}</b><p>${_t("Исследовано: {0}% суши", [explored])}</p><progress value="${explored}" max="100" aria-label="${_t("Исследовано: {0}% суши", [explored])}"></progress><div class="jr-summary"><span>${_t("Достопримечательности: {0} из {1}", [doneN, lms.length])}</span><span>${_t("Всего боёв: {0}", [totalBattles])}</span></div></header>
      <div class="jr-grid"><section class="jr-section"><b class="jr-h">${_t("Исследовано: {0}% суши", [explored])}</b><div class="jr-bars">${bars}</div></section>
      <section class="jr-section"><b class="jr-h">${_t("Победы над существами по цветам")}</b><p class="hint">${_t("Справа: побед и изучено обитателей")}</p><div class="jr-bars jr-wins">${winChart}</div></section>
      <section class="jr-section"><b class="jr-h">${_t("Достопримечательности: {0} из {1}", [doneN, lms.length])}</b><ul class="jr-list">${lmRows}</ul></section>
      <section class="jr-section"><b class="jr-h">${_t("Метки: {0} из {1}", [st.pins.length, PIN_MAX])}</b><ul class="jr-list">${pinRows}</ul></section></div>
      ${rareSp ? `<section class="jr-section"><b class="jr-h">${_t("Охота за редким зверем")}</b><p class="hint">${rareHint()}</p></section>` : ''}
      <section class="jr-section jr-chronicle"><b class="jr-h">${_t("Журнал судьбы героя")}</b><ul class="jr-list jr-chron">${chronRows}</ul></section>
      <div class="mc-act"><button type="button" data-act="herocard">${_t("Легенда героя")}</button><button type="button" data-act="close">${_t("Закрыть")}</button></div></div></div>`;
  }

  /* ---------- 1.6.9: живой фон карты (дым, огни, облака) ---------- */
  const SMOKY = ['forge', 'tavern', 'home', 'alchemist'];   // дымят только дома с трубой — меньше анимаций, легче телефону
  function renderAmbient() {
    if (!el['l-amb']) return;
    const out = [], centers = [];
    const emit = (point, html) => { centers.push(point); out.push(html); };
    map.buildings.forEach((b, n) => {
      if (!SMOKY.includes(b.id)) return;
      const p = bCenter(b);
      for (let k = 0; k < 1; k++) emit(p, `<g transform="translate(${(p.x + 9).toFixed(1)} ${(p.y - 34).toFixed(1)})"><circle class="smoke" r="3" style="animation-delay:${(-((n * 1.7 + k * 3.1) % 6)).toFixed(2)}s"/></g>`);
    });
    // 1.7.1: тёплое свечение окон зданий (видно только ночью) и штормовой флажок над мельницей (виден при предупреждении)
    for (const b of map.buildings) {
      const info = HexMap.BUILDINGS[b.id];
      if (!info || info.soon) continue;
      const p = bCenter(b), r = 14 + 7 * (info.scale || 3) / 1.35;
      emit(p, `<circle class="winlight" cx="${p.x.toFixed(1)}" cy="${(p.y + 4).toFixed(1)}" r="${r.toFixed(0)}" fill="url(#glow-win)"/>`);
      if (b.id === 'mill') emit(p, typeof Art !== 'undefined' && Art.has('map/flag-storm')
        ? `<g class="storm-flag"><image href="${Art.url('map/flag-storm')}" x="${(p.x + 14).toFixed(1)}" y="${(p.y - 62).toFixed(1)}" width="30" height="40" preserveAspectRatio="xMidYMax meet"/></g>`   // 1.7.1: рисунок флага, если файл есть
        : `<g class="storm-flag" transform="translate(${(p.x + 26).toFixed(1)} ${(p.y - 48).toFixed(1)}) scale(1.25)"><rect x="-1" y="0" width="2" height="24" fill="#4a3320" stroke="#1b1510" stroke-width=".6"/><g class="cloth"><path d="M1 1 L21 6.5 L1 13Z" fill="#d6372b" stroke="#2a1410" stroke-width=".8"/></g></g>`);
    }
    for (const g of map.gates) {
      const p = px(g), ang = Math.atan2(p.y, p.x);
      for (const sgn of [-1, 1]) {
        const a = ang + sgn * Math.PI / 6;
        emit(p, `<g transform="translate(${(p.x + SIZE * Math.cos(a)).toFixed(1)} ${(p.y + SIZE * Math.sin(a) - 38).toFixed(1)})"><circle class="torch-halo" r="9"/><circle class="torch" r="3"/></g>`);
      }
    }
    el['l-amb'].innerHTML = out.join('');
    // Smoke, windows, flags and torches share the camera's overscan. Keep SVG order.
    ckLists['l-amb'] = [...el['l-amb'].children].map((node, i) => {
      const {x, y} = centers[i];
      return {el:node, x0:x-CK_PAD, y0:y-CK_PAD, x1:x+CK_PAD, y1:y+CK_PAD, on:true};
    });
    cull();
  }

  /* ---------- логова ---------- */
  function lairState(l) { const L = Profile.data.lair; return L && L.id === l.id ? L : null; }
  function showLair(l) {
    const T = evTier(l.tier), run = lairState(l), len = World.lairLength(l.tier);
    if (!run && !lairReady(l)) {
      return resultCard(_t("Логово"), _t("Логово пусто. Звери вернутся через {0} мин.", [Math.ceil((st.lairCd[l.id] - Date.now()) / 60000)]));
    }
    if (!run) {
      const other = Profile.data.lair;
      el['map-card'].innerHTML = `<div class="map-card"><div class="mc-body"><b class="mc-title">${_t("Логово")}</b> ${tierChip(T)}
        <p class="hint">${_t("{0} подряд. ХП между боями не восстанавливается — зелья пить можно. После каждого боя развилка: тихий путь (обычное существо) или опасный (элитное, добыча больше). В конце — сундук с вещью. Уйти можно после любого боя: добыча остаётся, сундук — нет.", [_nn(len, 'бой', 'боя', 'боёв')])}</p>
        ${other ? `<p class="hint">${_t("Сейчас вы в другом логове — вход сюда закончит ту вылазку.")}</p>` : ''}
        <div class="mc-act"><button type="button" class="primary" data-lair="enter" data-l="${l.id}">${_t("Войти")}</button><button type="button" data-act="close">${_t("Уйти")}</button></div></div></div>`;
      return;
    }
    el['map-card'].innerHTML = `<div class="map-card"><div class="mc-body"><b class="mc-title">${_t("Логово: бой {0} из {1} позади", [run.step, run.len])}</b> ${tierChip(T)}
      <p class="hint">${_t("Осталось ХП: {0} из {1}. Впереди развилка.", [Math.round(run.hp), Math.round(myView().max)])}</p>
      <div class="mc-act"><button type="button" class="primary" data-lair="quiet" data-l="${l.id}">${_t("Тихий путь")}</button><button type="button" class="primary" data-lair="danger" data-l="${l.id}">${_t("Опасный путь ★")}</button><button type="button" data-lair="leave" data-l="${l.id}">${_t("Уйти с добычей")}</button></div></div></div>`;
  }
  function lairAction(b) {
    const l = world.lairs.find((x) => x.id === b.dataset.l);
    if (!l) return closeCard();
    const k = b.dataset.lair, T = evTier(l.tier);
    if (k === 'enter') {
      Profile.data.lair = { id: l.id, tier: T, len: World.lairLength(l.tier), step: 0, hp: null };
      return lairFight(l, false);
    }
    if (k === 'leave') { endLair(l); closeCard(); return toast(_t("Вы покинули логово с добычей")); }
    if (k === 'quiet' || k === 'danger') return lairFight(l, k === 'danger');
  }
  function lairFight(l, danger) {
    const run = Profile.data.lair, id = speciesFor(run.tier);
    startSpecial({ id, tier: run.tier, lair: l.id, elite: danger ? World.affixFor(randomAffix(), Bestiary.MONSTERS[id].ability) : null, lairHp: run.hp });
  }
  function endLair(l) {
    Profile.data.lair = null;
    st.lairCd[l.id] = Date.now() + World.LAIR_COOLDOWN;
    renderEvents(); save();
  }
  function lairChest(l, run) {
    const coins = World.lairChestCoins(run.tier, run.len);
    Profile.addCoins(coins);
    const pool = Gear.itemsFor(Profile.data.faction || 'dwarf').filter((i) => !i.set);
    const entry = Gear.makeEntry(pool[Math.floor(Math.random() * pool.length)].id, run.tier);
    Profile.addItem(entry);
    const it = Gear.item(entry);
    endLair(l);
    renderHud();
    return [_t("Монеты: {0}", [MonsterArt.moneyHtml(coins)]), _t("Вещь: {0} ({1})", [it.name, Tiers.get(it.tier).name])].join('<br>');
  }

  // Вызывается из боя: result — 'win', 'loss' или 'flee'.
  function returnFromBattle(result) {
    const sp = battleSpawn;
    battleSpawn = null;
    if (!Profile.storageOk) setTimeout(warnNoSave, 1500);     // 1.6.5: запись сломалась во время боя
    const sel = { ...(Profile.data.monster || {}) };
    if (sp && Growth.eligible(sp)) {                                   // 2.0.0: существо, победившее героя, набирает шаг; убитое — обнуляется
      if (result === 'loss') { const n = Growth.bump(st, sp); if (n) setTimeout(() => toast(_t("{0} окреп после победы: +{1}", [Bestiary.MONSTERS[sp.species].name, n]), 3500), 3600); }
      else if (result === 'win') Growth.reset(st, sp);
    }
    if (sp && Trophy.eligible(sp)) {                                   // 2.0.4: трофейные эликсиры существа (см. js/trophy.js)
      st.loot = st.loot && typeof st.loot === 'object' ? st.loot : {};
      const left = sel.loot && typeof sel.loot === 'object' ? sel.loot : {};         // то, что существо не успело выпить в бою
      if (result === 'loss') {
        const bag = {}; for (const e of Profile.elixirBag()) bag[Elixirs.key(e.kind, e.tier)] = e.n;
        const taken = Trophy.steal(bag, sp.tier);
        for (const [k, n] of Object.entries(taken)) { const e = Elixirs.split(k); for (let i = 0; i < n; i++) Profile.takeElixir(e.kind, e.tier); }
        st.loot[sp.id] = Trophy.add(left, taken);
        const n = Trophy.total(taken); if (n) setTimeout(() => toast(_t("{0} забрал у вас эликсиры: {1}", [Bestiary.MONSTERS[sp.species].name, n]), 4000), 600);
      } else if (result === 'win') {
        const back = Trophy.total(left);
        for (const [k, n] of Object.entries(left)) { const e = Elixirs.split(k); Profile.addElixir(e.kind, e.tier, n); }
        delete st.loot[sp.id];
        if (back) setTimeout(() => toast(_t("Трофей: вернулись эликсиры: {0}", [back]), 4000), 600);
      } else if (Trophy.total(left)) st.loot[sp.id] = left; else delete st.loot[sp.id];
    }
    if (st.siege && !st.siege.over) st.siege.t1 = Math.max(st.siege.t1, Date.now() + Siege.GRACE_MS);   // 1.7.0: бой не съедает время осады
    // 1.5.4: благословение алтаря тратится за каждый обычный бой, где оно действовало
    if (Profile.data.blessing && typeof fighters !== 'undefined' && fighters.left.bless) {
      Profile.data.blessing.fights--;
      if (Profile.data.blessing.fights <= 0) { Profile.data.blessing = null; setTimeout(() => toast(_t("Благословение алтаря иссякло")), 3400); }
    }
    if ((sel.arena || sel.run || sel.challenge || sel.lord) && result === 'flee' && typeof specialResult === 'function') specialResult(false);
    stripSpecial();
    const heroHp = typeof fighters !== 'undefined' ? fighters.left.hp : null;
    leaveBattle();
    setMode('map');
    if (fightFx.scale) { cam.s = fightFx.scale; fightFx.scale = 0; clampCam(); applyCam(); }
    const fromLoc = map.kind;
    if (result === 'win' && typeof Chron !== 'undefined' && Chron.levelMarks(Profile.data, Profile.level())) Profile.save();
    if (result === 'loss' && map.kind === 'tower') {      // 2.4.1: «идти глубже с риском» — поражение после контрольного этажа (5, 10, …) отнимает монеты, найденные ниже него
      const tw = Profile.data.tower;
      if (tw && typeof tw.cp === 'number' && Profile.data.coins > tw.cp) { const lost = Profile.data.coins - tw.cp; Profile.data.coins = tw.cp; setTimeout(() => toast(_t("Поражение в глубине: потеряны монеты, найденные ниже контрольного этажа: {0}", [lost]), 4500), 700); }
      if (tw) tw.cp = null;
    }
    if (result === 'loss' && (map.kind === 'castle' || map.kind === 'tower')) { gateReturn(map.kind === 'castle' ? 'castle' : 'dungeon'); }
    else if (result === 'loss' && map.kind) { st.pos = map.start; load(); toast(_t("Вы очнулись у начала локации"), 3000); }       // 1.8.6: проигрыш в замке — герой очнётся в деревне, у Алтаря воскрешения
    if (sel.lord) {
      if (result === 'win' && sel.lordId != null) { Profile.chron('lord', 1); st.defeated[sel.lordId] = Date.now() + 20 * 3600000; toast(_t("Хозяин замка повержен!"), 4500); }
      else if (result === 'loss' && fromLoc) { /* герой уже у ворот замка (gateReturn) */ }
      else if (result === 'loss') { const lastPos = st.pos; st.pos = respawnPos(); revealAround(st.pos); toast(_t("Вы проиграли и очнулись у Алтаря воскрешения")); altarWait(lastPos); }
      refreshPlayerArt(); renderMonsters(); renderHud(); save();
      requestAnimationFrame(() => centerOn(st.pos, false));
      return;
    }
    if (sel.arena || sel.run || sel.challenge) {
      refreshPlayerArt(); renderHud(); save();
      requestAnimationFrame(() => centerOn(st.pos, false));
      setTimeout(() => Screens.open('arena'), 60);
      return;
    }
    if (sel.lair) {
      const l = world.lairs.find((x) => x.id === sel.lair), run = Profile.data.lair;
      if (l && run && run.id === l.id) {
        if (result === 'win') {
          run.step++; run.hp = heroHp;
          if (run.step >= run.len) { const html = lairChest(l, run); resultCard(_t("Сундук логова!"), html); }
          else { save(); showLair(l); }
        } else {
          endLair(l);
          if (result === 'loss') { const lastPos = st.pos; st.pos = respawnPos(); revealAround(st.pos); toast(_t("Вы проиграли и очнулись у Алтаря воскрешения")); altarWait(lastPos); }
          else toast(_t("Вы покинули логово с добычей"));
        }
      }
      refreshPlayerArt(); renderMonsters(); renderHud(); marketNews();
      requestAnimationFrame(() => centerOn(st.pos, false));
      save();
      return;
    }
    if (result === 'win' && sp) {
      st.defeated[sp.id] = sp.rare ? sp.endsAt : Date.now() + (sp.guest ? GUEST_REST_MS : RESPAWN_MS);
      if (st.swarm) delete st.swarm[sp.id];
      if (Profile.data.loc === 'tower') { st.won = st.won || {}; st.won[(st.floor || 1) + ':' + sp.id] = 1; }   // 2.0.9: комната больше не «новая»
      if (sp.guard && sp.gc) guardDrop(sp.gc);
      if (sp.scorp) { Profile.addConsumable('scrollvenom', 1); setTimeout(() => toast(_t("Жало скорпиона: свиток отравы!"), 3600), 400); }   // 2.4.0: жало — всегда
      if (sp.scorp && Math.random() < Stones.scorpChance(st.floor || 1)) scorpDrop(sp.scorp);   // 2.0.7: скорпион подземелья
      if (sp.deep) deepWon(st.floor || 1);
      if (sp.rare) rareWon(sp); else toast(sp.guest ? _t("{0} повержен. Ночной гость больше не вернётся этой ночью.", [Bestiary.MONSTERS[sp.species].name]) : _t("{0} повержен. Существо вернётся через {1} мин.", [Bestiary.MONSTERS[sp.species].name, RESPAWN_MS / 60000]));
    } else if (result === 'win' && sel.siege) {
      siegeWon(sel);
    } else if (result === 'win' && sel.ambush) {
      toast(_t("Засада отбита!"));
    } else if (result === 'win') {
      // Учебный бой (см. startTraining) — sp всегда null, своя реплика вместо «Вы отступили».
      toast(Profile.data.monster && Profile.data.monster.deep ? _t("Щука побеждена! Сундук ваш") : _t("Учебный бой выигран!"));
    } else if (result === 'revive') {
      toast(_t("Вы воскресли на месте гибели"));       // оплаченное воскрешение: герой остаётся на соте, существо ждёт
    } else if (result === 'loss') {
      const lastPos = st.pos; st.pos = respawnPos();
      revealAround(st.pos);
      toast(_t("Вы проиграли и очнулись у Алтаря воскрешения")); altarWait(lastPos);
    } else {
      toast(_t("Вы отступили"));
    }
    refreshPlayerArt();
    renderMonsters();
    renderHud();
    marketNews();
    requestAnimationFrame(() => centerOn(st.pos, false));
    save();
    if (typeof Tutorial !== 'undefined') Tutorial.event('map');
  }

  // Обучение (js/tutorial.js): камера к зданию и пульсирующее кольцо вокруг него; null — убрать кольцо.
  function coachRing(id, target) {
    const old = el['l-village'] && el['l-village'].querySelector('.coach-ring');
    if (old) old.remove();
    if (!id || !map) return;
    const b = target || map.buildings.find((x) => x.id === id);
    if (!b) return;
    const p = bCenter(b), k = (HexMap.BUILDINGS[id].scale || 1.35) / 1.35;
    el['l-village'].insertAdjacentHTML('beforeend', `<circle class="coach-ring" cx="${p.x.toFixed(1)}" cy="${(p.y - 10 * k).toFixed(1)}" r="${(34 * k).toFixed(1)}"/>`);
    centerOn(p);
  }

  // «Что дальше?»: нажатие на строку цели — камера и кольцо на нужном здании либо ближайший живой зверь.
  let nextTimer = 0;
  function focusQuestGiver(id, target) {
    if (!map || battleSpawn) return false;
    if (!map.buildings.some(b => b.id === id)) {
      toast(_t("Собеседник находится в другой локации."));
      return false;
    }
    closeCard(); clearTimeout(nextTimer);
    coachRing(id, target); nextTimer = setTimeout(() => coachRing(null), 6000);
    toast(_t("Вам сюда: {0}", [(HexMap.BUILDINGS[id] && HexMap.BUILDINGS[id].name) || id]));
    return true;
  }
  let mapFocusTimer = 0;
  function highlightMapTarget(idx) {
    for (const n of el['l-mon'].querySelectorAll('.map-focus')) n.classList.remove('map-focus');
    const token = el['l-mon'].querySelector('.mon[data-i="' + idx + '"]');
    if (token) token.classList.add('map-focus');
    clearTimeout(mapFocusTimer);
    mapFocusTimer = setTimeout(() => { if (token) token.classList.remove('map-focus'); }, 6000);
    flashCell(idx);
  }
  function focusQuest(q) {
    if (!map || !st || !document.body.classList.contains('mode-map')) return false;
    const d = Profile.data, t = Unlocks.questTarget(d, q);
    if (!t) return false;
    if (t.kind === 'island') {
      if (map.kind !== 'island') {
        if (!map.kind) return focusQuestGiver('wreck');
        toast(_t("Вернитесь на материк, затем отправляйтесь к бригантине.")); return false;
      }
      if (t.quest==='isle-3') return focusQuestGiver('islandChest');
      if (t.quest==='isle-4'||t.quest==='isle-5') {const next=Quests.islandObjectives(d,t.quest).find(g=>!g.done);return next?focusQuestGiver(next.building):focusQuestGiver('islandPier');}
      const missing=new Set(Quests.islandObjectives(d,t.quest).filter(g=>!g.done).map(g=>g.species));
      const candidates=map.spawns.filter(sp=>missing.has(sp.species) && !sp.guard && (t.quest==='isle-1'||alive(sp)));
      candidates.sort((a,b)=>Number(known(b.idx))-Number(known(a.idx)) || HexMap.dist(map.cells[st.pos],map.cells[a.idx])-HexMap.dist(map.cells[st.pos],map.cells[b.idx]));
      const target=candidates[0];
      if(!target){toast(_t("Подходящие существа пока не появились. Дождитесь их возвращения."));return false;}
      closeCard();centerOn(target.idx);highlightMapTarget(target.idx);
      if (known(target.idx)&&alive(target)) showMonster(target);
      else toast(_t("Цель в неисследованной области — подойдите ближе"));
      return true;
    }
    if (t.kind === 'building') {
      if (map.kind==='island' && t.id==='lighthouse') return focusQuestGiver('islandPier');
      if (!Unlocks.isOpen(d, t.id)) { toast(Unlocks.reason(d, t.id)); return false; }
      return focusQuestGiver(t.id);
    }
    if (t.kind === 'species') return focusSpecies(t.id);
    if (t.kind === 'hunt') {
      const cands = map.spawns.filter(sp => known(sp.idx) && alive(sp) && !sp.boss && !sp.zone &&
        (!t.distinct || !(d.bestiary?.[sp.species]?.wins)) &&
        (!t.resource || (!Bestiary.resourcesWeak(sp.tier, Hero.tierFor(Profile.level())) &&
          Bestiary.MONSTERS[sp.species]?.drops.some(drop => drop[1] > 0 && drop[2] > 0))));
      cands.sort((a,b) => HexMap.dist(map.cells[st.pos], map.cells[a.idx]) - HexMap.dist(map.cells[st.pos], map.cells[b.idx]) || a.idx - b.idx);
      if (cands.length) { closeCard(); centerOn(cands[0].idx); showMonster(cands[0]); highlightMapTarget(cands[0].idx); return true; }
      toast(_t("В этой локации подходящих целей не найдено")); return false;
    }
    toast(q.desc, 6500); return false;
  }
  function whatNext() {
    if (!map || battleSpawn) return;
    if (map.kind === 'tower') {
      const guard = map.spawns.find(x=>x.guard && alive(x));
      if (guard && known(guard.idx)) { centerOn(guard.idx); showMonster(guard); highlightMapTarget(guard.idx); return; }
      const stairs=map.buildings.find(b=>b.id==='towerStairs');
      if (!guard && stairs && known(stairs.idx)) { centerOn(stairs.idx); highlightMapTarget(stairs.idx); return; }
      return toast(guard ? _t("Лестницу стережёт страж. Победите его.") : _t("Вы вошли в подземелье. Уровень {0}: ищите лестницу вниз на востоке.",[st.floor||1]));
    }
    const d = Profile.data, list = Quests.list(d), t = Unlocks.target(d, list);
    const q = list.find(x => x.accepted && x.done && !x.claimed) || list.find(x => x.accepted && !x.done && !x.claimed);
    if ((d.wins || 0) > 0 && q) return focusQuest(q);
    clearTimeout(nextTimer);
    if (t.kind === 'building' && map.buildings.find((b) => b.id === t.id)) {
      coachRing(t.id); nextTimer = setTimeout(() => coachRing(null), 6000);
      return toast(_t("Вам сюда: {0}", [Unlocks.NAMES[t.id] || (HexMap.BUILDINGS[t.id] && HexMap.BUILDINGS[t.id].name) || t.id]));
    }
    const cands = map.spawns.filter((sp) => !sp.boss && known(sp.idx) && alive(sp) && ((d.wins || 0) > 0 || (!sp.zone && !sp.guest && !sp.guard && !sp.rare)));
    if (!cands.length) return toast(_t("Исследуйте карту — рядом пока никого нет"));
    // 2.2.7: новичку в первую очередь советуем ещё не побеждённый вид (для заданий на бестиарий) и не слишком грозного зверя
    const beaten = (sp) => !!(d.bestiary && d.bestiary[sp.species] && d.bestiary[sp.species].wins);
    const dist = (sp) => HexMap.dist(map.cells[st.pos], map.cells[sp.idx]);
    const oak = oakSpot(), isOak = (sp) => !!(oak && sp.id === oak.spawn && !beaten(sp));
    cands.sort((a, b) => ((d.wins || 0) < 1 ? HexMap.lvlOf(a) - HexMap.lvlOf(b) : 0) || (isOak(b) - isOak(a)) || (beaten(a) - beaten(b)) || (dist(a) - dist(b)));
    centerOn(cands[0].idx); showMonster(cands[0]); highlightMapTarget(cands[0].idx);
  }

  // Летопись Бобра: показать стража осколка на карте (если место уже открыто) или подсказать направление.
  function reviveBosses() { for (const sp of map.spawns) if (sp.boss) delete st.defeated[sp.id]; save(); renderMonsters(); }
  function focusBoss(id) {
    const sp = map.spawns.find((x) => x.boss === id), ch = Story.BY_ID[id];
    if (!sp) return toast(`${ch.title}: ${ch.where}`);
    if (!known(sp.idx)) { centerOn(sp.idx); return toast(_t("{0} где-то здесь, {1} — подойдите ближе, туман скрывает", [ch.title, ch.where])); }
    centerOn(sp.idx);
    if (alive(sp)) showMonster(sp); else toast(_t("{0} повержен и вернётся позже", [ch.title]));
  }

  /* ---------- режим разработчика (1.5.0): прыжки для чек-листа (js/devjump.js) ---------- */
  function devTeleport(idx, radius = 7) {
    closeCard(); walking = null;
    st.pos = idx;
    revealJump(idx, radius);
    renderMonsters(); placePlayer(false); centerOn(idx, false); drawPath(null); updateRegion(true); save();
  }
  // Открывает всю карту (проверки и снимки для рекламки): туман снимается, мини-карта перерисовывается.
  function devRevealAll() { for (const c of map.cells) revealed.add(c.idx); renderFog(); renderMonsters(); mini.dirty = true; drawMini(); save(); }
  function devFindTerrain(terrain) {
    const me = map.cells[st.pos];
    const ok = map.cells.map((c, i) => [c, i]).filter(([c, i]) => c.terrain === terrain && !blocked(i));
    ok.sort((a, b) => HexMap.dist(me, a[0]) - HexMap.dist(me, b[0]));
    return ok.length ? ok[0][1] : -1;
  }
  function devBuilding(id) {
    const b = map.buildings.find((x) => x.id === id);
    if (!b) return false;
    devTeleport((b.cells && b.cells[0]) || b.idx || 0, 5);
    openBuilding(id);
    return true;
  }

  // Торговые ряды: купцы могли купить лоты, пока вы были в бою или вне игры.
  function marketNews() {
    const sold = Profile.marketTick ? Profile.marketTick() : [];
    if (sold.length) setTimeout(() => toast(_t("Торговые ряды: продано {0} — деньги уже у вас", [sold.length === 1 ? sold[0].name : sold.length + _t(" лота")])), 1200);
    renderHud();
  }

  /* ---------- интерфейс поверх карты ---------- */
  // Закрытые здания затемнены; новое открытое — сообщение. Первый запуск у старого героя — молча.
  function refreshLocks() {
    if (!map) return;
    const d = Profile.data, open = Unlocks.openIds(d), first = !d.unlockSeen;
    d.unlockSeen = d.unlockSeen || [];
    const fresh = open.filter((id) => !d.unlockSeen.includes(id));
    if (fresh.length) { d.unlockSeen.push(...fresh); if (!first) toast(_t("Открыто: ") + fresh.map((id) => Unlocks.hint(id)).join('; ')); save(); }
    for (const id of Object.keys(Unlocks.NEED)) { const g = el['l-village'] && el['l-village'].querySelector(`.bldg[data-b="${id}"]`); const open2 = (id === 'arena' && !!window.hmEnterArena) || Unlocks.isOpen(d, id); if (g) { g.classList.toggle('locked', !open2); if (open2 && fresh.includes(id) && !first) { g.classList.remove('unlock-flash'); requestAnimationFrame(() => g.classList.add('unlock-flash')); } } const lg = el['l-village'] && el['l-village'].querySelector(`.map-label-g[data-lb="${id}"]`); if (lg) { lg.classList.toggle('locked', !open2); const tx = lg.querySelector('text'); if (tx) { const base = tx.textContent.replace(/^🔒 /, ''); tx.textContent = open2 ? base : '🔒 ' + base; } } }
    const gs = document.getElementById('goal-strip');
    if (gs) {
      const floor=st.floor||1, guard=map.kind==='tower'&&map.spawns.find(x=>x.guard&&alive(x));
      const gt = map.kind==='tower' ? Dungeon.levelText(floor)+' · '+_t("Лучший уровень подземелья: {0}",[(d.tower&&d.tower.best)||floor]) : Unlocks.goal(d, Quests.list(d));
      gs.classList.toggle('dungeon-goal',map.kind==='tower');
      if(map.kind==='tower') gs.dataset.guard=guard?'true':'false';else delete gs.dataset.guard;
      if (gs.dataset.t !== gt) { gs.dataset.t = gt; gs.classList.remove('flash'); requestAnimationFrame(() => gs.classList.add('flash')); }   // 2.2.10: без принудительного пересчёта вёрстки (void offsetWidth)
      if (gs.textContent !== gt) gs.textContent = gt;
      if (gt) gs.setAttribute('aria-label', gt); else gs.removeAttribute('aria-label');
    }
    if (!first && (d.wins || 0) >= 6 && !battleSpawn && Tips.fire(d, 'zone')) save();   // 2.2.7: после шестой победы — один раз подсказка про дальние зоны
    markNext(d);
  }
  // 1.8.3: «один явный следующий шаг» — мягкое свечение на том, что строка цели просит сделать: ближайший зверь (до первой победы) или здание с готовой / новой наградой-заданием
  let nextMonIdx = -1;
  function markNext(d) {
    if (!map || !el['l-village']) return;
    for (const g of document.querySelectorAll('.next-step')) g.classList.remove('next-step');
    let target = null; nextMonIdx = -1;
    if ((d.wins || 0) < 1) {
      const me = st.pos, cand = map.spawns.filter((sp) => alive(sp) && known(sp.idx) && !sp.boss && !sp.zone && !sp.guest && !sp.guard && !sp.rare).sort((x, y) => HexMap.lvlOf(x) - HexMap.lvlOf(y) || HexMap.dist(map.cells[x.idx], map.cells[me]) - HexMap.dist(map.cells[y.idx], map.cells[me]));
      // 1.8.4: подсвечиваем ближайшего из тех, кого новичок видит целиком (не у самого края и не под кнопками); если таких нет — просто ближайшего
      const seen = (sp) => { const e = document.querySelector(`.mon[data-i="${sp.idx}"]`); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= 4 && r.right <= innerWidth - 4 && r.top >= 70 && r.bottom <= innerHeight - 70; };
      const vis = cand.slice(0, 40).find(seen), near = vis || cand[0];
      if (!vis && !markNext.retry) { markNext.retry = setTimeout(() => { markNext.retry = 0; if (map && (Profile.data.wins || 0) < 1) markNext(Profile.data); }, 900); }
      if (near) { nextMonIdx = near.idx; target = document.querySelector(`.mon[data-i="${near.idx}"]`); }
    } else {
      const list = Quests.list(d), isOpen = (q) => !(Unlocks.GIVERS && Unlocks.GIVERS[q.giver]) || Unlocks.isOpen(d, Unlocks.GIVERS[q.giver][0]);
      const q = list.find((x) => x.accepted && x.done && !x.claimed) || list.find((x) => !x.accepted && !x.claimed && isOpen(x));
      if (q) target = el['l-village'].querySelector(`.bldg[data-b="${(Unlocks.GIVERS && Unlocks.GIVERS[q.giver]) ? Unlocks.GIVERS[q.giver][0] : q.giver}"]`);
    }
    if (target) target.classList.add('next-step');
    syncNextGlow();
  }
  // 2.3.9: копия подсвеченной фигурки с сильным свечением поверх оригинала (см. .next-glow в css/style.css).
  // Копия не ловит нажатия и не несёт data-i/data-b; её покачивание выставляется в такт оригиналу, иначе фигурка двоится.
  function syncNextGlow() {
    for (const g of document.querySelectorAll('.next-glow')) g.remove();
    for (const t of document.querySelectorAll('.next-step')) {
      let c = null;
      try {
        c = t.cloneNode(true);
        c.classList.remove('next-step', 'fresh'); c.classList.add('next-glow');
        c.removeAttribute('data-i'); c.removeAttribute('data-b'); c.setAttribute('aria-hidden', 'true');
        t.after(c);
        const A = t.getAnimations({ subtree: true }), B = c.getAnimations({ subtree: true }).filter((x) => x.animationName !== 'next-glow');
        for (let i = 0; i < Math.min(A.length, B.length); i++) if (A[i].animationName === B[i].animationName) B[i].currentTime = A[i].currentTime;
      } catch (e) { if (c) c.remove(); }                     // старый браузер без getAnimations — остаётся неподвижное слабое свечение
    }
  }

  // 2.4.2: значок на фишке существа показывает уровень (1–100), а не номер цвета; кружок и шрифт растут для двух и трёх цифр
  const lvlBadge = (T, stroke, n, boss = false) => { const t = String(n), r = t.length > 2 ? 10 : t.length > 1 ? 9 : 7.5, fs = t.length > 2 ? 8 : t.length > 1 ? 9.5 : 10.5; return `<g class="tier-badge" transform="translate(${boss ? 25 : r > 8 ? 13 : 15} ${boss ? 20 : r > 8 ? 13 : 14})"><circle r="${r}" fill="${T.color}" stroke="${stroke}" stroke-width="1.3"/><text y="${(fs * .34).toFixed(1)}" fill="${T.ink}" style="font-size:${fs}px">${t}</text></g>`; };
  // 2.4.8: точка на кнопке «Задания дня», пока есть незакрытые задания (обновляется с HUD и раз в несколько секунд)
  function updateTodayDot() {
    const pend = Screens.todayPending ? Screens.todayPending() : 0;
    const pendingQuests = Screens.questPending ? Screens.questPending() : 0;
    for (const b of [document.getElementById('m-quests'), document.querySelector('[data-mdo="m-quests"]')]) if (b) {
      b.classList.toggle('has-dot', pendingQuests > 0);
      b.textContent = _t("Журнал заданий") + (pendingQuests ? ' · ' + pendingQuests : '');
    }
    for (const b of [document.getElementById('m-today'), document.querySelector('[data-mdo="m-today"]')]) if (b) b.classList.toggle('has-dot', pend > 0);
  }
  { const tmr = setInterval(updateTodayDot, 4000); if (tmr && tmr.unref) tmr.unref(); }
  function renderHud() {
    if (!map || !el['map-me']) return;
    if(typeof HeartWorld!=='undefined')HeartWorld.visit(Profile.data);
    refreshLocks();
    updateTodayDot();
    const me = myView(), F = fac(), lv = Profile.levelInfo();
    const pct = lv.need === Infinity ? 100 : Math.round(lv.into / lv.need * 100);
    el['map-me'].style.setProperty('--lc', Tiers.get(Hero.tierFor(Profile.level())).color); el['map-me'].style.setProperty('--li', Tiers.get(Hero.tierFor(Profile.level())).ink);
    el['map-me'].innerHTML = _t("<span class=\"me-av\" style=\"border-color:{0}\">{1}<i class=\"me-lvl\">{2}</i></span>\n      <span class=\"me-txt\"><b>{3}</b><small class=\"me-fac\">{4}{5} · ур. {6}</small>\n        <span class=\"xpbar\" title=\"Опыт: {7} / {8}\"><i style=\"width:{9}%\"></i></span>\n        <small>ХП {10} · побед {11}</small>{12}</span>", [F.color, Figures.ownAvatar(myKind(), Profile.gear()), lv.level, (escText(Profile.data.name && Profile.heroName()) || Factions.heroTitle(Profile.data.faction || 'dwarf', Profile.data.gender)) + Profile.favBadges(), factionIcon(Profile.data.faction || 'dwarf', 'mini-emblem'), F.name, lv.level, lv.into, lv.need === Infinity ? _t("максимум") : lv.need, pct, me.max, Profile.data.wins, MonsterArt.moneyHtml(Profile.data.coins)]);
    applyFrame(el['map-me'].querySelector('.me-av'));            // 1.5.1: рамка портрета из гардероба
  }

  // Рамка портрета (куплена в Ратуше → «Гардероб»): цветная кайма и свечение.
  function applyFrame(n) {
    const c = Village.frameColor(Profile.data.cosmetics);
    if (!n || !c) return;
    n.style.borderColor = c; n.style.boxShadow = `0 0 10px 2px ${c}`;
  }

  let saveWarned = false;
  function warnNoSave() {
    if (saveWarned || Profile.storageOk) return;
    saveWarned = true;
    toast(_t("Браузер не даёт сохранять игру — прогресс пропадёт при закрытии вкладки. Скачать сохранение можно в Ратуше."), 8000, true);
  }
  let saveWarningUntil = 0;
  const messages = [];
  function renderMessages() {
    const feed = document.getElementById('mm-feed');
    if (!feed) return;
    feed.replaceChildren();
    for (const entry of messages) {
      const line = document.createElement('p');
      const stamp = document.createElement('span');
      stamp.className = 'notice-time';
      stamp.textContent = entry.time;
      const message = document.createElement('span');
      message.textContent = entry.text;
      line.append(stamp, message);
      feed.append(line);
    }
    if (!messages.length) feed.textContent = _t("Пока нет сообщений за эту сессию.");
    const clear = document.querySelector('[data-mdo="clear-notices"]');
    if (clear) clear.disabled = !messages.length;
  }
  function toast(text, ms, saveWarning = false) {
    if (!saveWarning && Date.now() < saveWarningUntil) return;
    if (saveWarning) saveWarningUntil = Date.now() + (ms || 8000);
    const t = el['map-toast'];
    if (!t) return;
    t.textContent = text;
    t.classList.toggle('save-warning', saveWarning);
    if (messages[0]?.text === t.textContent) messages.shift();
    messages.unshift({text:t.textContent,time:new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})});
    if (messages.length > 30) messages.pop();
    if (document.getElementById('mm-sub-notices')?.hidden === false) renderMessages();
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || 3200);
  }

  function bindHud() {
    const on = (id, fn) => document.getElementById(id).addEventListener('click', fn);
    on('m-gear', () => Inventory.open('left'));
    on('m-legend', () => Screens.openLegend());
    on('m-legendsettings', () => Screens.openLegendSettings());
    const bindMapAction = (node, action) => {
      if (!node) return;
      node.addEventListener('click', action);
      node.addEventListener('keydown', e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault(); e.stopPropagation();
        if (!e.repeat) node.click();
      });
    };
    bindMapAction(el['siege-strip'], siegeFocus);
    bindMapAction(document.getElementById('goal-strip'), whatNext);
    const sx = document.getElementById('sky-x'); if (sx) sx.addEventListener('click', (e) => { e.stopPropagation(); setSkyWin(false); toast(_t("Окошко погоды скрыто: вернуть можно в меню ☰")); });
    bindMapAction(el['sky-chip'], skyCard);
    // 2.3.7: на телефоне в портрете кружок героя сворачивает длинную полоску прогресса — тап открывает/закрывает её;
    // в остальных режимах (ландшафт, десктоп) полоска всегда видна, и клик по ней по-старому открывает Сумку.
    el['map-me'].style.cursor = 'pointer';
    el['map-me'].addEventListener('click', (e) => {
      if (document.body.classList.contains('phone') && innerWidth <= 700 && innerHeight > 520) {
        e.stopPropagation();
        el['map-me'].classList.toggle('me-open');
        return;
      }
      Inventory.open('left');
    });
    document.addEventListener('click', (e) => { if (el['map-me'].classList.contains('me-open') && !el['map-me'].contains(e.target)) el['map-me'].classList.remove('me-open'); });
    on('m-best', () => Screens.openBestiary());
    { try { window.GEM_FAST = localStorage.getItem('gem-fast') === '1'; } catch (e) { /* без хранилища */ } }
    const fastLabel = () => { const t = window.GEM_FAST ? _t("Бой: быстрый") : _t("Бой: обычный"); for (const id of ['m-fast', 'mm-fast']) { const b = document.getElementById(id); if (b) b.textContent = t; } };
    fastLabel();
    on('m-fast', () => { window.GEM_FAST = !window.GEM_FAST; try { localStorage.setItem('gem-fast', window.GEM_FAST ? '1' : '0'); } catch (e) { /* без хранилища */ } fastLabel(); });
    on('m-mute', () => { Sound.setMuted(!Sound.muted); renderMute(); muteLabel(); });
    on('m-fs', () => toggleFullscreen());
    on('m-today', () => Screens.openToday());
    on('m-quests', () => Screens.openQuestJournal());
    on('m-help', () => Screens.open('help'));
    on('m-wiki', () => Screens.open('wiki'));
    on('m-whatsnew', () => Screens.open('whatsnew'));
    on('m-battlelogs', () => BattleLog.open());
    on('m-sparks', () => Screens.openSparks());
    on('m-report', () => Telemetry.open());
    on('m-lang', () => I18N.setLang(I18N.lang === 'ru' ? 'en' : 'ru'));
    document.getElementById('m-lang').textContent = I18N.lang === 'ru' ? 'EN' : 'RU';   // кнопка показывает язык, на который переключит
    on('m-credits', () => Screens.openCredits());
    // 1.5.3: на телефоне редкие кнопки спрятаны в меню ☰; плашка внизу раскрывается нажатием
    const menu = document.getElementById('map-menu'), mbtn = document.getElementById('m-more');
    // Only share the public introduction, never the player's URL or hero.
    const promoUrl = 'https://wipgame.ru/about';
    const helpMenu = menu.querySelector('#mm-sub-help');
    if (helpMenu && !document.getElementById('mm-promo')) {
      const ru = I18N.lang === 'ru';
      const about = document.createElement('button'), invite = document.createElement('button');
      about.type = invite.type = 'button';
      about.id = 'mm-promo';
      invite.id = 'mm-invite';
      about.textContent = ru ? 'Об игре' : 'About the game';
      invite.textContent = ru ? 'Пригласить друга' : 'Invite a friend';
      about.onclick = () => window.open(promoUrl, '_blank', 'noopener,noreferrer');
      invite.onclick = async () => {
        if (navigator.share) {
          try {
            await navigator.share({ title: ru ? 'Хрупкий мир' : 'World in Pieces', url: promoUrl });
            return;
          } catch (err) { if (err.name === 'AbortError') return; }
        }
        try {
          await navigator.clipboard.writeText(promoUrl);
          toast(ru ? 'Ссылка на страницу игры скопирована' : 'Game introduction link copied');
        } catch {
          window.prompt(ru ? 'Скопируйте ссылку для друга' : 'Copy this link for your friend', promoUrl);
        }
      };
      helpMenu.append(about, invite);
      if (typeof Treasury !== 'undefined') {
        const feedback=document.createElement('details'), title=document.createElement('summary');
        title.textContent=ru?'Что мешает играть?':'What makes playing difficult?';
        const select=document.createElement('select'), save=document.createElement('button');
        select.setAttribute('aria-label',title.textContent);
        const labels=ru?['Без ответа','Высокие цены','Сложные бои','Управление','Связь с сервером','Нет времени','Другое']:
          ['No answer','High prices','Hard fights','Controls','Connection','Lack of time','Other'];
        ['',...Treasury.reasons].forEach((v,i)=>select.add(new Option(labels[i],v)));
        select.value=Profile.data.playBarrier?.[1]||'';
        save.type='button';
        save.textContent=ru?'Сохранить ответ':'Save answer';
        save.onclick=()=>{
          const previous=Profile.data.playBarrier;
          if(!Treasury.feedback(Profile.data,select.value))return;
          const ok=Profile.save();
          if(!ok){
            if(previous)Profile.data.playBarrier=previous;
            else delete Profile.data.playBarrier;
            select.value=previous?.[1]||'';
          }
          toast(ok?(ru?'Ответ сохранён':'Answer saved'):(ru?'Не удалось сохранить':'Could not save'));
        };
        const note=document.createElement('p');
        note.textContent=ru?'По желанию. Ответ хранится в профиле для статистики. «Без ответа» удаляет его.':
          'Optional. Stored in your profile for statistics. Select No answer to remove it.';
        feedback.className='play-barrier';
        feedback.append(title,note,select,save);
        helpMenu.append(feedback);
      }
    }
    document.getElementById('mm-lang').textContent = I18N.lang === 'ru' ? 'English' : 'Русский';
    document.getElementById('mm-anim').textContent = AnimSpeed.label();
    document.getElementById('mm-text').textContent = TextSize.label();
    document.body.classList.toggle('map-lite', lite); document.getElementById('mm-lite').textContent = liteLabel();   // 1.7.2
    document.body.classList.toggle('map-gpu', gpuMap); document.getElementById('mm-gpu').textContent = gpuLabel();
    const pressed = (id, on) => document.getElementById(id)?.setAttribute('aria-pressed', String(!!on));
    pressed('mm-gpu', gpuMap);
    // Эффекты карты по блокам: облака, осадки, дым/флаги, покачивание существ (сохраняется в браузере)
    const FX = { clouds: _t("Облака"), weather: _t("Осадки и туман"), amb: _t("Дым и флаги"), bob: _t("Покачивание существ") };
    let fxOff = {}; try { fxOff = JSON.parse(localStorage.getItem('gm_fx') || '{}') || {}; } catch (e) { fxOff = {}; }
    const fxPaint = () => Object.keys(FX).forEach((k) => {
      document.body.classList.toggle('fx-no-' + k, !!fxOff[k]);
      const bt = document.getElementById('mm-fx-' + k); if (bt) { bt.textContent = FX[k] + ': ' + (fxOff[k] ? _t("выкл") : _t("вкл")); pressed(bt.id, !fxOff[k]); }
    });
    fxPaint();
    Object.keys(FX).forEach((k) => document.getElementById('mm-fx-' + k).addEventListener('click', (e) => {
      e.stopPropagation(); fxOff[k] = !fxOff[k];
      try { localStorage.setItem('gm_fx', JSON.stringify(fxOff)); } catch (er) { /* ничего */ }
      fxPaint();
    }));
    setSkyWin(skyWinOn);   // 1.7.6
    document.getElementById('mm-night').textContent = skyLabel('night'); document.getElementById('mm-wx').textContent = skyLabel('weather');   // 1.7.1
    pressed('mm-night', Sky.pref('night')); pressed('mm-wx', Sky.pref('weather'));
    const timerLabel = () => { document.getElementById('mm-timer').textContent = TurnTimerSetting.label(); pressed('mm-timer', TurnTimerSetting.on); };
    timerLabel(); window.addEventListener('turn-timer-changed', timerLabel);
    document.getElementById('map-ver').textContent = _t("Версия: {0} (Обновлено: {1})", [GAME_VERSION, GAME_UPDATED]);   // 1.6.4: мелкая надпись в меню
    // Главное меню всегда одной колонкой у правого края экрана;
    // активный подраздел — отдельной колонкой слева, обе панели прокручиваются независимо.
    const menuSide = menu.querySelector('.mm-side');
    const menuTitle = document.createElement('div'), sideTitle = document.createElement('div');
    menuTitle.className = sideTitle.className = 'mm-panel-title';
    menuTitle.textContent = mbtn.title;
    menu.querySelector('.mm-main').prepend(menuTitle);
    menuSide.prepend(sideTitle);
    const directory = menu.querySelector('#mm-buildings');
    const directoryToggle = menu.querySelector('[data-mdo="buildings"]');
    const discovered = b => b.cells?.some(known) || known(b.idx);
    function showDirectory(open) {
      directory.hidden = !open;
      directoryToggle.setAttribute('aria-expanded', String(open));
      directory.replaceChildren();
      if (!open) return;
      const seen = new Set();
      const entries = map.buildings.filter(b => HexMap.BUILDINGS[b.id] && discovered(b))
        .sort((a,b) => HexMap.BUILDINGS[a.id].name.localeCompare(HexMap.BUILDINGS[b.id].name));
      for (const building of entries) {
        const id = building.id;
        if (seen.has(id)) continue;
        seen.add(id);
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.mdo = 'locate';
        button.dataset.building = id;
        button.textContent = HexMap.BUILDINGS[id].name;
        directory.append(button);
      }
      if (!seen.size) directory.textContent = _t("Здания ещё не обнаружены.");
    }
    const collapseSubmenus = () => {
      showDirectory(false);
      menu.querySelectorAll('.mm-sub').forEach((item) => { item.hidden = true; });
      menu.querySelectorAll('.mm-head').forEach((item) => { item.setAttribute('aria-expanded', 'false'); });
      menuSide.hidden = true;
    };
    const closeMenu = () => { menu.hidden = true; mbtn.setAttribute('aria-expanded', 'false'); collapseSubmenus(); };
    const placeMenu = () => {
      const rect = mbtn.getBoundingClientRect();
      const top = Math.max(6, Math.round(rect.bottom) + 6);
      menu.style.position = 'fixed';
      menu.style.left = 'auto';
      menu.style.right = 'calc(8px + env(safe-area-inset-right, 0px))';
      menu.style.top = top + 'px';
      menu.style.maxHeight = 'none';
      menu.style.setProperty('--mm-avail', 'calc(100dvh - ' + (top + 8) + 'px)');
    };
    mbtn.setAttribute('aria-expanded', 'false');
    mbtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!menu.hidden) return closeMenu();
      menu.hidden = false;
      mbtn.setAttribute('aria-expanded', 'true');
      placeMenu();
    });
    window.addEventListener('resize', () => { if (!menu.hidden) placeMenu(); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !menu.hidden) { closeMenu(); mbtn.focus({preventScroll:true}); }
    });
    // Some map controls (including the portrait) consume clicks before bubbling.
    document.addEventListener('click', (e) => {
      if (e.isTrusted && !menu.hidden && !menu.contains(e.target) && !mbtn.contains(e.target)) closeMenu();
    }, true);
    menu.addEventListener('click', (e) => {
      const hd = e.target.closest('.mm-head');
      if (hd) {
        const sub = document.getElementById(hd.getAttribute('aria-controls'));
        if (!sub) return;
        const open = sub.hidden;
        if (open && sub.id === 'mm-sub-notices') renderMessages();
        collapseSubmenus();
        sub.hidden = !open;
        menuSide.hidden = !open;
        hd.setAttribute('aria-expanded', String(open));
        if (open) { sideTitle.textContent = hd.textContent; menuSide.scrollTop = 0; }
        return;
      }
      const b = e.target.closest('button[data-mdo]'); if (!b) return;
      if (b.dataset.mdo === 'clear-notices') {
        messages.length = 0;
        return renderMessages();
      }
      if (b === directoryToggle) return showDirectory(directory.hidden);
      if (b.dataset.mdo === 'locate') {
        const target = map.buildings.find(item => item.id === b.dataset.building && discovered(item));
        closeMenu();
        return target && focusQuestGiver(target.id, target);
      }
      if (b.dataset.mdo === 'find-arena') {
        closeMenu();
        const building = map.buildings.find(item => item.id === 'arena');
        if (!building) return toast(_t("Арена находится на материке."));
        return focusQuestGiver('arena');
      }
      if (b.dataset.mdo === 'gear-tab') { closeMenu(); return Inventory.open('left',{field:true,armory:Inventory.fieldAllowed(),section:'gear'}); }
      if (b.dataset.mdo === 'achievements') { closeMenu(); return Screens.openValor(); }
      if (b.dataset.mdo === 'heart') { closeMenu(); return HeartWorld.open(Profile.data); }
      if (b.dataset.mdo === 'reset-ui') {
        if (window.hmCanLeave && !window.hmCanLeave()) return toast(_t("Дождитесь сохранения героя."));
        if (!confirm(_t("Сбросить вид карты, размер текста, звук и раскладку боя? Герой и прогресс сохранятся."))) return;
        try {
          for (const key of [LITE_KEY,GPU_KEY,SKYWIN_KEY,MINI_POS_KEY,'wip-board-scale','wip-battle-dock','wip-text','wip-map-fit','wip-map-filters','gm_fx','gem-muted','wip-anim']) localStorage.removeItem(key);
        } catch { return toast(_t("Настройки недоступны.")); }
        return location.reload();
      }
      if (b.dataset.mdo === 'm-timer') { TurnTimerSetting.toggle(); return; }     // 1.6.5: таймер хода (по умолчанию выкл), меню остаётся открытым
      if (b.dataset.mdo === 'm-night' || b.dataset.mdo === 'm-wx') {       // 1.7.1: время суток и погоду можно выключить, меню остаётся открытым
        const nm = b.dataset.mdo === 'm-night' ? 'night' : 'weather';
        Sky.setPref(nm, !Sky.pref(nm)); b.textContent = skyLabel(nm); pressed(b.id, Sky.pref(nm)); skyRefresh();
        toast(Sky.pref(nm) ? (nm === 'night' ? _t("Время суток включено") : _t("Погода включена")) : (nm === 'night' ? _t("Время суток выключено: ночь не влияет на игру") : _t("Погода выключена: непогода не влияет на игру")));
        return;
      }
      if (b.dataset.mdo === 'm-skywin') { setSkyWin(!skyWinOn); toast(skyWinOn ? _t("Окошко погоды включено") : _t("Окошко погоды скрыто")); return; }   // меню остаётся открытым
      if (b.dataset.mdo === 'm-gpu') {                                     // 2.2.7: ускорение карты, меню остаётся открытым
        gpuMap = !gpuMap;
        try { localStorage.setItem(GPU_KEY, gpuMap ? '1' : '0'); } catch (e) { /* ничего */ }
        document.body.classList.toggle('map-gpu', gpuMap); b.textContent = gpuLabel(); pressed(b.id, gpuMap);
        if (!gpuMap) el['map-world'].style.transform = '';
        applyCam();
        toast(gpuMap ? _t("Ускорение карты включено: камера движется на отдельном слое") : _t("Ускорение карты выключено"));
        return;
      }
      if (b.dataset.mdo === 'm-lite') {                                    // 1.7.2: упрощённая графика карты, меню остаётся открытым
        lite = !lite;
        try { localStorage.setItem(LITE_KEY, lite ? '1' : '0'); } catch (e) { /* ничего */ }
        document.body.classList.toggle('map-lite', lite); b.textContent = liteLabel();
        if (map) { renderStatic(); renderMonsters(); }
        toast(lite ? _t("Упрощённая графика: без украшений, дыма, облаков и осадков") : _t("Обычная графика карты"));
        return;
      }
      if (b.dataset.mdo === 'm-text') { TextSize.toggle(); b.textContent = TextSize.label(); return; }
      if (b.dataset.mdo === 'm-anim') { AnimSpeed.cycle(); b.textContent = AnimSpeed.label(); return; }     // 1.6.4: скорость анимаций, меню остаётся открытым
      if (b.dataset.mdo !== 'm-mute') closeMenu();     // звук переключается, не закрывая меню
      document.getElementById(b.dataset.mdo).click();
    });
    if (!Profile.storageOk) setTimeout(warnNoSave, 2500);
    // 1.6.6: вкладку закрыли посреди боя — это поражение: прочность надетых вещей −2
    const intr = Profile.interrupted;
    if (intr) { Profile.clearInterrupted(); setTimeout(() => toast(_t("Игра закрыта посреди боя — это поражение: прочность надетых вещей −2") + (intr.broken.length ? _t(". Сломались: {0}. Чинятся в Кузнице", [intr.broken.join(', ')]) : ''), 7000), 2800); }
    // 1.6.5 (A2-09): запись сломалась уже посреди игры — то же предупреждение; во время боя оно покажется по возвращении на карту
    window.addEventListener('profile-save-recovered', () => {
      saveWarned = false;
      if (Date.now() < saveWarningUntil) { saveWarningUntil = 0; el['map-toast']?.classList.remove('show','save-warning'); }
    });
    window.addEventListener('profile-save-failed', () => { if (!document.body.classList.contains('mode-battle')) warnNoSave(); });
    const inf = document.querySelector('.map-info');
    if (inf) inf.addEventListener('click', () => inf.classList.toggle('open'));
    on('m-zin', () => { const v = view(); zoomAt(v.width / 2, v.height / 2, 1.25); });
    on('m-zout', () => { const v = view(); zoomAt(v.width / 2, v.height / 2, 1 / 1.25); });
    on('m-me', () => centerOn(st.pos));
    on('m-tools', () => { const box = document.getElementById('map-tools'), closed = box.classList.toggle('closed'); document.getElementById('m-tools').setAttribute('aria-expanded', String(!closed)); miniPlace(); });
    on('m-pin', () => setPinMode(!pinMode));
    { const fb = document.getElementById('m-fit'); const sync = () => { if (fb) { fb.classList.toggle('on', fitOn); fb.setAttribute('aria-pressed', String(fitOn)); } };
      sync(); on('m-fit', () => { fitOn = !fitOn; try { localStorage.setItem('wip-map-fit', fitOn ? '1' : '0'); } catch (e) {} sync(); renderMonsters(); }); }
    on('m-log', () => { closeCard(); showJournal(); });
    on('m-mini', () => { const on2 = mini.canvas.hidden; st.mini = on2; applyMiniVisible(); save(); });
    on('m-home', goHome);
    el['map-card'].addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-mc-skin')) return mcCycle(b);
      if (b.hasAttribute('data-mc-more')) return mcMore(b);
      if (b.dataset.act === 'close') closeCard();
      if (b.dataset.act === 'faction') { closeCard(); Screens.openFactions(false); }
      if (b.dataset.act === 'market') { closeCard(); Screens.open('market'); }
      if (b.dataset.act === 'village') { closeCard(); Screens.open('village'); }
      if (b.dataset.act === 'arrow-home') arrowJump('home', map.start != null ? map.start : HexMap.center(map));
      if (b.dataset.act === 'walk-home') { closeCard(); walkTo(map.start != null ? map.start : HexMap.center(map), () => toast(_t("Вы в деревне"))); }
      if (b.dataset.arrowPin) arrowJump('mark', Number(b.dataset.arrowPin));
      if (b.dataset.act === 'tower-start') { closeCard(); swapMap(true, 'tower'); }
      if (b.dataset.act === 'tower-seal') towerSeal(Number(b.dataset.c));
      if (b.dataset.act === 'guard') callGuard();
      if (b.dataset.act === 'lord') fightLord();
      if (b.dataset.act === 'isl-chest') takeIslandChest();
      if (b.dataset.islandSignal) answerIslandSignal(b.dataset.islandSignal);
      if (b.dataset.act === 'herocard') { closeCard(); Screens.openLegend(); }
      if (b.dataset.act === 'hq-accept') { Quests.accept('hn-belt'); showHunter(); }
      if (b.dataset.act === 'hq-claim') { if (Quests.claim('hn-belt')) { Profile.chron('belt', 1); toast(_t("Вы получили Пояс охотника!"), 3500); Profile.save(); } showHunter(); }
      if (b.dataset.act === 'hq-open') { closeCard(); Screens.openBestiary(); }
      if (b.dataset.act === 'attack') attack(spById(b.dataset.sp));
      if (b.dataset.act === 'quick') quickFight(spById(b.dataset.sp));
      if (b.dataset.act === 'siege') siegeFight(b.dataset.siege, b.dataset.k);
      if (b.dataset.ev) eventAction(b);
      if (b.dataset.lair) lairAction(b);
      if (b.dataset.lm) landmarkAction(b);
      if (b.dataset.jump) { const i = Number(b.dataset.jump); closeCard(); centerOn(i); hover(-2); hover(i); flashCell(i); }
      if (b.dataset.delpin) { togglePin(Number(b.dataset.delpin)); showJournal(); }
      if (b.dataset.act === 'srv-del') { const bx = document.getElementById('srv-box'); if (bx) bx.innerHTML = `<span class="hint">${_t("Удалить данные на сервере безвозвратно?")}</span><button type="button" data-act="srv-del-yes">${_t("Да, удалить")}</button><button type="button" data-act="srv-del-no">${_t("Отмена")}</button>`; }
      if (b.dataset.act === 'srv-del-no') { const bx = document.getElementById('srv-box'); if (bx) bx.innerHTML = `<button type="button" data-act="srv-del">${_t("Удалить мои данные на сервере")}</button>`; }
      if (b.dataset.act === 'srv-del-yes') {
        const bx = document.getElementById('srv-box'); if (bx) bx.innerHTML = `<span class="hint">${_t("Удаляем…")}</span>`;
        Promise.resolve(Net.current && Net.current.remote ? Net.current.remote.deleteMe() : false).then((ok) => { if (bx) bx.innerHTML = `<span class="hint">${ok ? _t("Данные на сервере удалены. Копирование на сервер выключено.") : _t("Не получилось удалить: нет связи с сервером. Попробуйте позже.")}</span>`; }).catch(() => { if (bx) bx.innerHTML = `<span class="hint">${_t("Не получилось удалить: нет связи с сервером. Попробуйте позже.")}</span>`; });
      }
      if (b.dataset.act === 'export-save') exportSave();
      if (b.dataset.act === 'backup-previous') exportSave('previous');
      if (b.dataset.act === 'backup-reset') exportSave('reset');
      if (b.dataset.act === 'backup-original') exportSave('original');
      if (b.dataset.act === 'backup-restore') {
        const box = document.getElementById('hall-backup');
        if (box) box.innerHTML = `<span class="hint">${_t("Заменить текущего героя предыдущим сохранением? Сначала скачайте текущую копию.")}</span><button type="button" data-act="export-save">${_t("Скачать сохранение")}</button><button type="button" data-act="backup-restore-yes">${_t("Восстановить")}</button><button type="button" data-act="backup-restore-no">${_t("Отмена")}</button>`;
      }
      if (b.dataset.act === 'backup-restore-no') showHall();
      if (b.dataset.act === 'backup-restore-yes') {
        if (Profile.restorePreviousSave()) { closeCard(); toast(_t("Сохранение загружено")); reset(); }
        else { toast(_t("Не удалось восстановить сохранение")); showHall(); }
      }
      if (b.dataset.act === 'import-save') { const inp = document.getElementById('hall-import-input'); if (inp) inp.click(); }
    });
    el['map-card'].addEventListener('change', (e) => {
      const pn = e.target.closest('[data-pinname]');
      if (pn && compassS().diary) { st.pinNames = st.pinNames || {}; Compass.setName(st.pinNames, Number(pn.dataset.pinname), pn.value); save(); renderEvents(); return; }
      const pt = e.target.closest('#mc-pet');
      if (pt) { Profile.setPetStay(!pt.checked); return; }
      const inp = e.target.closest('#hall-import-input');
      if (!inp || !inp.files || !inp.files[0]) return;
      importSaveFile(inp.files[0]);
    });
    const muteLabel = () => { const t = Sound.muted ? _t("Звук: выкл") : _t("Звук: вкл"); document.getElementById('m-mute').textContent = t; document.getElementById('mm-mute').textContent = t; pressed('mm-mute', !Sound.muted); };
    muteLabel();
  }


  /* ---------- 1.7.0: осада деревни ---------- */
  // К воротам приходит волна существ (js/siege.js), бои обычные. Башни перед боем снимают часть ХП с врага, забор держит осаду дольше
  // и прячет часть добычи — всё растёт с уровнем Ратуши. Не отбили за срок — враги уносят часть монет и ресурсов и убегают:
  // «похитители» стоят на карте ещё полчаса, победа над ними возвращает добычу.
  let siegeIv = null, siegeReadyAt = 0;
  const hallLevel = () => Village.lvl(Profile.data.village, 'hall');
  const fmtMs = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const lootText = (l, plain = false) => [l && l.coins > 0 ? (plain ? Tiers.moneyText(l.coins) : MonsterArt.moneyHtml(l.coins)) : '', l && l.res ? `${Bestiary.RESOURCES[l.res.kind].name} (${Tiers.get(l.res.tier).name}) ×${l.res.n}` : ''].filter(Boolean).join(' · ');

  // Враги на карте: [{ r, looter }]
  function siegeTargets() {
    const s = st && st.siege;
    if (!s) return [];
    if (!s.over) return s.raiders.filter((r) => !r.dead).map((r) => ({ r, looter: false }));
    return Siege.liveLooters(s, Date.now()).map((r) => ({ r, looter: true }));
  }
  const siegeAt = (i) => siegeTargets().find((t) => t.r.idx === i && st.pos !== i) || null;

  function siegeToken(r, looter) {
    const p = px(r.idx), col = Tiers.get(r.tier).edge, T = Tiers.get(r.tier);
    const mark = looter
      ? '<g transform="translate(-15 -15)"><circle r="7" fill="#5a3b0c" stroke="#ffb347" stroke-width="1.2"/><circle r="3" fill="#ffd27a"/></g>'
      : '<g transform="translate(-15 -15)"><circle r="7" fill="#6a1410" stroke="#ff4a36" stroke-width="1.2"/><path d="M-3.5 -3.5 L3.5 3.5 M3.5 -3.5 L-3.5 3.5" stroke="#ffd2c8" stroke-width="1.6" stroke-linecap="round"/></g>';
    return `<g class="mon ${looter ? 'looter' : 'siege'}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(1.14)">
      <ellipse cy="18" rx="15" ry="4" fill="#000" opacity=".45"/>
      <g class="bob" style="animation-delay:${-(r.idx % 7) * 0.37}s">
        <circle r="21" fill="#1b1c20"/><g clip-path="url(#clip-token)">${monsterArt(r)}</g>
        <circle r="21" fill="none" stroke="${col}" stroke-width="3"/>
        <circle class="siege-ring" r="26" fill="none" stroke="${looter ? '#5fd0ff' : '#ffd23a'}" stroke-width="3" stroke-dasharray="6 3"/>
        ${lvlBadge(T, col, HexMap.lvlOf(r))}
        ${mark}
      </g></g>`;
  }
  function renderSiegeTokens(out) { for (const t of siegeTargets()) out.push(siegeToken(t.r, t.looter)); }

  // Полоса над подсказкой: ход осады или похитители; красные огни у ворот на время осады.
  function updateSiegeUi() {
    const s = st && st.siege, now = Date.now(), strip = el['siege-strip'];
    const act = Siege.active(s), looters = s && s.over ? Siege.liveLooters(s, now) : [];
    if (el['l-amb']) el['l-amb'].classList.toggle('siege', act);
    if (strip) {
      if (act) {
        const done=s.total-Siege.remaining(s);
        if(strip.dataset.siegeState!=='active') strip.innerHTML='<span class="siege-summary"></span><progress class="siege-progress"></progress>';
        strip.dataset.siegeState='active';
        const label=_t("⚔ Осада: отбито {0} из {1} · осталось {2}", [done, s.total, fmtMs(Siege.timeLeft(s, now))]);
        strip.querySelector('.siege-summary').textContent=label;
        const meter=strip.querySelector('.siege-progress');meter.max=s.total;meter.value=done;meter.setAttribute('aria-label',label);
        strip.title = _t("Нажмите, чтобы найти врага");
        strip.hidden = false;
      } else if (looters.length) {
        strip.dataset.siegeState='looters';
        strip.textContent = _t("Похитители уходят с вашей добычей: {0} · ещё {1} мин.", [looters.length, Math.ceil((s.lootEnds - now) / 60000)]);
        strip.title = _t("Нажмите, чтобы найти похитителей");
        strip.hidden = false;
      } else {strip.hidden = true;delete strip.dataset.siegeState;}
    }
    if (s && s.over && !looters.length && !act) { st.siege = null; save(); }
    const need = !!st.siege && (act || looters.length > 0);
    if (need && !siegeIv) siegeIv = setInterval(siegeSecond, 1000);
    if (!need && siegeIv) { clearInterval(siegeIv); siegeIv = null; }
  }
  function siegeSecond() {
    if (!map || !st || !st.siege) return updateSiegeUi();
    const now = Date.now(), s = st.siege;
    if (document.body.classList.contains('mode-map')) {
      if (Siege.expired(s, now)) return siegeExpire();
      if (s.over && now >= s.lootEnds) { st.siege = null; save(); renderMonsters(); updateSiegeUi(); return toast(_t("Похитители скрылись вместе с добычей")); }
    }
    updateSiegeUi();
  }
  function siegeFocus() {
    const t = siegeTargets().sort((a, b) => HexMap.dist(map.cells[st.pos], map.cells[a.r.idx]) - HexMap.dist(map.cells[st.pos], map.cells[b.r.idx]))[0];
    if (!t) return;
    closeCard(); centerOn(t.r.idx); hover(-2); hover(t.r.idx);
  }

  // После загрузки страницы: осада, закончившаяся без игрока, просто ушла (без потерь).
  function siegeOnLoad() {
    const s = st.siege, now = Date.now();
    if (s) {
      if (!s.over && now >= s.t1) { st.siege = null; setTimeout(() => toast(_t("Осада закончилась, пока вас не было: враги ушли")), 1500); }
      else if (s.over && now >= s.lootEnds) st.siege = null;
    }
    if (siegeIv) { clearInterval(siegeIv); siegeIv = null; }
    updateSiegeUi();
  }

  // Свободные соты снаружи частокола у двух случайных ворот (видимые с самого начала).
  function siegeCells() {
    const taken = new Set([...spawnAt.keys(), ...evAt.keys(), ...lairAt.keys(), ...lmAt.keys(), st.pos]);
    const R = HexMap.VILLAGE_R, gates = [...map.gates].sort(() => Math.random() - 0.5).slice(0, 2);
    const lists = gates.map((g) => HexMap.area(map, g, 3).filter((i) => {
      const c = map.cells[i];
      return c.d > R && c.d <= R + 2 && !c.building && HexMap.passable(map, i) && !taken.has(i);
    }).map((i) => [i, HexMap.dist(map.cells[g], map.cells[i]) + Math.random()]).sort((a, b) => a[1] - b[1]).map((x) => x[0]));
    const out = [], seen = new Set();
    for (let k = 0; out.length < 5 && k < 8; k++) for (const l of lists) { const i = l.find((x) => !seen.has(x)); if (i !== undefined) { seen.add(i); out.push(i); } }
    return out;
  }

  function siegeStart() {
    if (!map || !st || Siege.active(st.siege)) return false;
    const cells = siegeCells();
    if (cells.length < 3) return false;
    const now = Date.now(), heroTier = Hero.tierFor(Profile.level());
    st.siege = Siege.make(Math.random, heroTier, cells, speciesFor, now, hallLevel());
    st.siegeLast = Siege.started(st.siegeLast, now, Profile.data.wins || 0);
    save(); renderMonsters(); updateSiegeUi(); mini.dirty = true; drawMini();
    toast(_t("К воротам идут существа! Отбейте осаду: врагов {0}, времени {1} мин. Башни обстреляют каждого перед боем.", [st.siege.total, Siege.defense(hallLevel()).minutes]), 6000);
    return true;
  }
  function siegeCheck() {
    if (!map || !st || map.kind || /^#dev-/.test(location.hash)) return;
    if (!document.body.classList.contains('mode-map') || Date.now() < siegeReadyAt || Siege.active(st.siege)) return;
    const d = Profile.data;
    if (!d.faction || d.lair || (typeof Screens !== 'undefined' && Screens.isOpen) || (typeof Inventory !== 'undefined' && Inventory.isOpen)) return;
    if (Siege.due(st.siegeLast, Date.now(), d.wins || 0)) siegeStart();
  }
  // Для проверок: начать осаду немедленно.
  function devSiege() { if (!st) return null; st.siegeLast = null; siegeStart(); return st.siege; }

  // Срок вышел: оставшиеся враги уносят долю монет и пачку ресурсов и убегают.
  function siegeExpire() {
    const s = st.siege, d = Profile.data;
    const loot = Siege.theft(hallLevel(), Siege.remaining(s), s.total, d.coins, Profile.resList());
    if (loot.coins > 0) Profile.spend(loot.coins); else loot.coins = 0;
    if (loot.res && !Profile.takeRes(loot.res.kind, loot.res.tier, loot.res.n)) loot.res = null;
    if (!loot.coins && !loot.res) {
      st.siege = null; save(); renderMonsters(); updateSiegeUi(); renderHud();
      return toast(_t("Осада не отбита, но врагам нечего было взять — они ушли ни с чем"), 5000);
    }
    Siege.expire(s, Date.now(), loot);
    save(); renderMonsters(); updateSiegeUi(); renderHud(); mini.dirty = true; drawMini();
    siegeResult(_t("Осада не отбита!"), `${_t("Враги ворвались и ушли с добычей: {0}.", [lootText(loot)])}<br>${_t("Похитители ещё полчаса стоят у деревни. Победите их, и добыча вернётся.")}`,'loss');
  }

  // Карточка врага осады: та же, что у обычного существа, но без быстрого боя и с обстрелом башен.
  function showRaider(r, looter) {
    const D = Siege.defense(hallLevel());
    showMonster({ id: r.id, idx: r.idx, species: r.species, tier: r.tier, siegeV: looter ? 0 : D.volley });
    const card = el['map-card'], a = card.querySelector('[data-act="attack"]');
    if (a) { a.dataset.act = 'siege'; a.dataset.siege = r.id; a.dataset.k = looter ? 'looter' : 'raider'; a.removeAttribute('data-sp'); }
    const q = card.querySelector('[data-act="quick"]'); if (q) q.remove();
    const note = looter
      ? _t("Похититель убегает с вашей добычей: {0}. Победите его, и добыча вернётся.", [lootText(r.loot) || _t("ничего")])
      : _t("Осада! Башни у ворот обстреляют врага перед боем: −{0}% ХП. Забор держит осаду {1} мин. и прячет добычу: унесут не больше {2}%.", [Math.round(D.volley * 100), D.minutes, Math.round(D.theft * 100)]);
    const chips = card.querySelector('.chips');
    if (chips) chips.insertAdjacentHTML('beforebegin', `<p class="hint siege-note">${note}</p>`);
  }

  function siegeFight(id, kind) {
    const s = st.siege;
    const r = s && (kind === 'looter' ? (s.looters || []).find((x) => x.id === id && !x.dead) : s.raiders.find((x) => x.id === id && !x.dead));
    closeCard();
    if (!r || (kind === 'looter' ? !(s.over && Date.now() < s.lootEnds) : s.over)) return;
    approach(r.idx, () => {
      if (!st.siege) return;
      zoomIn(r.idx, () => {
        walking = null;
        startSpecial({ id: r.species, tier: r.tier, siege: r.id, siegeKind: kind, volley: kind === 'raider' ? Siege.defense(hallLevel()).volley : 0 });
      });
    });
  }

  // Победа в бою с врагом осады (вызывается из returnFromBattle).
  function siegeWon(sel) {
    const s = st.siege;
    if (!s) return toast(_t("Враг повержен"));
    if (sel.siegeKind === 'looter') {
      const loot = Siege.killLooter(s, sel.siege);
      if (loot) {
        if (loot.coins > 0) Profile.addCoins(loot.coins);
        if (loot.res) Profile.addRes(loot.res.kind, loot.res.tier, loot.res.n);
        toast(_t("Добыча возвращена: {0}", [lootText(loot, true) || _t("ничего")]), 4500);
      }
      updateSiegeUi();
      return;
    }
    const k = Siege.kill(s, sel.siege);
    if (k.won) return siegeVictory();
    toast(_t("Враг повержен. Отбито {0} из {1}", [s.total - Siege.remaining(s), s.total]), 3500);
    updateSiegeUi();
  }

  // 1.8.6: Сторожка городской стражи. Во время набега можно нанять стражу: она отбивает всех оставшихся врагов за плату.
  function guardFeeNow() { const s = st.siege; return Siege.guardFee(hallLevel(), Siege.remaining(s), s.total, Profile.data.coins); }
  function showGuard() {
    const s = st.siege, act = Siege.active(s), B = HexMap.BUILDINGS.guardhouse;
    let body = `<p class="hint">${B.desc}</p>`, btn = '';
    if (act) {
      const fee = guardFeeNow(), can = Profile.data.coins >= fee;
      body += `<p>${_t("Идёт набег: врагов осталось {0}. Стража отобьёт их за {1}.", [Siege.remaining(s), MonsterArt.moneyHtml(fee)])}</p>`;
      btn = `<button type="button" class="primary" data-act="guard"${can ? '' : ' disabled'}>${can ? _t("Позвать стражу") : _t("Не хватает монет")}</button>`;
    } else body += `<p class="hint">${_t("Сейчас всё спокойно. Набег приходит раз в сутки; стража стоит дешевле, чем потеря добычи.")}</p>`;
    el['map-card'].innerHTML = `<div class="map-card siege-guard-card" data-siege-state="${act?'active':'peace'}"><div class="mc-body"><header class="siege-card-head"><img src="art/map/guardhouse.webp" alt=""><b class="mc-title">${B.name}</b></header>${body}${act?`<progress value="${s.total-Siege.remaining(s)}" max="${s.total}" aria-label="${_t("Нажмите, чтобы найти врага")}"></progress>`:''}<div class="mc-act">${btn}<button type="button" data-act="close">${_t("Закрыть")}</button></div></div></div>`;
  }
  // 1.8.6: Охотничий дом — первое поручение охотников выдаёт Пояс охотника; потом окно сразу открывает бестиарий.
  function showHunter() {
    const q = Quests.find('hn-belt'), L = Quests.list(Profile.data, 'hunter')[0];
    if (!L || L.claimed) return Screens.openBestiary();
    let act;
    if (!L.accepted) act = `<button type="button" class="primary" data-act="hq-accept">${_t("Взять задание")}</button>`;
    else if (L.done) act = `<button type="button" class="primary" data-act="hq-claim">${_t("Забрать пояс")}</button>`;
    else act = `<span class="quest-progress">${_t("Видов побеждено: {0} / {1}", [L.value, L.goal])}</span>`;
    el['map-card'].innerHTML = `<div class="map-card"><div class="mc-body"><b class="mc-title">${HexMap.BUILDINGS.hunter.name}</b><p class="hint">${q.title}: ${q.desc}</p><p>${act}</p><div class="mc-act"><button type="button" data-act="hq-open">${_t("Бестиарий")}</button><button type="button" data-act="close">${_t("Закрыть")}</button></div></div></div>`;
  }
  // 1.8.6: Замок — отдельная карта. Вход на северной границе деревни (для героев от 8 уровня), выход — в конце главной улицы.
  const CASTLE_LEVEL = 1;      // ВРЕМЕННО на время тестов (было 8): вернуть 8 после тестов
  const TOWER_LEVEL = 1;      // ВРЕМЕННО на время тестов (было 10): вернуть 10 после тестов
  const LOCS = { castle: { level: CASTLE_LEVEL, reveal: 4 }, island: { level: 1, reveal: 6 }, tower: { level: TOWER_LEVEL, reveal: 3 } };      // реестр локаций: остров и Башня добавляются сюда
  function swapMap(onCastle, to) {
    const loc = onCastle ? (to || 'castle') : null;
    Profile.data.loc = loc; Profile.data.castleOn = loc === 'castle';
    if (loc !== 'tower' && Profile.data.tower) Profile.data.tower.cp = null;   // 2.4.1: выход из подземелья «закрепляет» найденное
    if (loc) Profile.chron('place', loc);
    map = null; world = null; spawnAt = evAt = lairAt = lmAt = null;   // старая карта освобождается до построения новой
    save();
    closeCard();
    load();
    toast(loc === 'tower' ? _t("Вы вошли в подземелье. Уровень {0}: ищите лестницу вниз на востоке.", [st.floor || 1]) + ((st.best || 1) > 1 ? ' ' + _t("Лучший уровень подземелья: {0}", [st.best]) : '') + (Stones.guardColor(st.floor || 1) ? ' ' + _t("Здесь ждёт страж: камень «{0}».", [Stones.name(Stones.guardColor(st.floor || 1))]) : '') : loc === 'island' ? _t("Вы высадились на Затерянном острове. Бригантина ждёт у западного берега.") : loc ? _t("Вы вошли в Замок: здесь бродят духи воинов. Выход — на западе, в конце главной улицы.") : _t("Вы вернулись на материк"), 4200);
  }
  function enterCastle() {
    if (map.kind === 'castle') return;
    if (Profile.level() < CASTLE_LEVEL) return toast(_t("Ворота замка закрыты: нужен {0}-й уровень героя", [CASTLE_LEVEL]), 4200);
    swapMap(true);
  }
  function leaveCastle() { if (map.kind === 'castle') swapMap(false); }
  // 1.8.7: Затерянный остров — плывёт починенная бригантина (экран «Кораблекрушение»), причал на острове возвращает на материк
  function enterIsland(force) { if (!map.kind && (force || (Profile.data.ship && Profile.data.ship.fixed))) swapMap(true, 'island'); }      // force — ВРЕМЕННЫЙ тестовый телепорт
  function leaveIsland() { if (map.kind === 'island') swapMap(false); }
  // 1.8.7: Башня — бесконечные этажи; лестница вверх на востоке, дверь на западе (на 1-м этаже — выход)
  // поражение в замке или Башне: герой очнётся на материке у ворот этой локации (замок — «Ворота замка», Башня — «Врата подземелья»)
  function gateReturn(id) {
    Profile.data.castleOn = false; Profile.data.loc = null; load();
    const b = map.buildings.find((x) => x.id === id);
    if (b) {
      const near = HexMap.area(map, b.idx, 2).filter((i) => HexMap.passable(map, i) && !map.cells[i].building && i !== b.idx).sort((x, y) => HexMap.dist(map.cells[b.idx], map.cells[x]) - HexMap.dist(map.cells[b.idx], map.cells[y]) || x - y)[0];
      if (near !== undefined) { st.pos = near; load(); }
    }
    toast(id === 'castle' ? _t("Вы очнулись у ворот замка") : _t("Вы очнулись у врат подземелья"), 3500);
  }
  // 1.8.9: страж роняет самоцвет своего цвета (Stones)
  function guardDrop(c) {
    const n = Stones.dropCount(Math.random()), S = Profile.stones();
    Stones.add(S, c, n); Profile.save();
    setTimeout(() => toast(_t("Страж рассыпался. Самоцвет: {0} × {1}", [Stones.name(c), n]), 4500), 900);
  }
  // 2.0.7: скорпион подземелья роняет один самоцвет своего цвета (шанс малый, от уровня героя не зависит)
  function scorpDrop(c) {
    const S = Profile.stones(); Stones.add(S, c, 1); Profile.save();
    setTimeout(() => toast(_t("Из панциря скорпиона выпал самоцвет: {0}!", [Stones.name(c)]), 5000), 900);
  }
  // 1.9.4: Хранитель глубин повержен — награда Dungeon.deepReward
  function deepWon(f) {
    const r = Dungeon.deepReward(f), T = Math.max(1, Hero.tierFor(Profile.level()));
    Profile.addCoins(r.coins);
    for (const [k, n] of r.res) Profile.addRes(k, T, n);
    for (const k of Object.keys(r.cons)) if (r.cons[k]) Profile.addConsumable(k, r.cons[k]);
    Profile.chron('floor', f); Profile.save();
    const bd = Profile.lockedDrop('bastion', T, 0.3, 4);                            // 2.0.7: Бастион — трофей Хранителя глубин
    if (bd) setTimeout(() => toast(_t("Трофей Хранителя: {0} (комплект «Бастион»)", [Gear.item(bd).name]), 5000), 3400);
    if (T >= 6 && Profile.grantEndure('deep' + T)) setTimeout(() => toast(_t("Награда стража: эликсир «Стойкость»!"), 5000), 2600);   // 2.0.7: первый Хранитель на каждом цвете 6–10
    setTimeout(() => toast(_t("Хранитель глубин повержен! Добыча: {0 монета|монеты|монет}, ресурсы и расходники.", [r.coins]), 5000), 1800);
  }
  function enterTower() {
    if (map.kind) return;
    if (Profile.level() < LOCS.tower.level) return toast(_t("Врата подземелья закрыты: нужен {0}-й уровень героя", [LOCS.tower.level]), 4200);
    const S = Profile.stones(), best = (Profile.data.tower && Profile.data.tower.best) || 1;
    const seals = [];
    for (let c = 1; c <= Stones.COLORS; c++) if (Stones.canSeal(S, c, best)) seals.push(c);
    if (!seals.length) return swapMap(true, 'tower');
    // 1.8.9: есть печати — выбор: с 1-го этажа или сразу на этаж стража
    el['map-card'].innerHTML = `<div class="map-card dungeon-entry"><div class="mc-body"><header class="dungeon-entry-head"><img src="art/map/tower.webp" alt=""><div><b class="mc-title">${_t("Дверь подземелья")}</b><p>${_t("Лучший уровень подземелья: {0}", [best])}</p></div></header><p class="hint">${_t("Печать стража сразу переносит на его этаж. Печать сгорает.")}</p>
      <button type="button" class="primary dungeon-start" data-act="tower-start">${_t("С первого этажа")}</button>
      <div class="dungeon-seals">${seals.map((c) => `<button type="button" class="dungeon-seal" style="--seal-color:${Stones.HEX[c-1]}" data-act="tower-seal" data-c="${c}"><img src="art/items/seal-stone.webp" alt=""><span>${_t("Печать «{0}»: этаж {1} (осталось {2})", [Stones.name(c), Stones.sealFloor(c), S.seals[c]])}</span></button>`).join('')}</div>
      <div class="mc-act"><button type="button" data-act="close">${_t("Закрыть")}</button></div></div></div>`;
  }
  function towerSeal(c) {
    const S = Profile.stones(), t = Profile.data.tower = Profile.data.tower || { floor: 1, best: 1 };
    const f = Stones.useSeal(S, c, t.best || 1); if (!f) return;
    t.floor = f; t.pos = null; t.revealed = []; t.defeated = {}; t.found = {}; t.pins = [];
    closeCard(); swapMap(true, 'tower');
  }
  function towerFloor(to) {
    const t = Profile.data.tower; if (!t) return;
    t.floor = Math.max(1, to); t.best = Math.max(t.best || 1, t.floor);
    t.pos = null; t.revealed = []; t.defeated = {}; t.found = {}; t.pins = [];
    if (t.floor > 5 && (t.floor - 1) % 5 === 0) { t.cp = Profile.data.coins; setTimeout(() => toast(_t("Контрольный этаж пройден. Дальше — с риском: при поражении потеряете найденные ниже монеты. Выход из подземелья сохраняет всё."), 4200), 1800); }   // 2.4.1
    if (t.floor >= 5 && t.floor % 5 === 0) Profile.chron('floor', t.floor);
    save(); closeCard(); load();
    Profile.noteMaster('depth', t.best, false);
    toast(Dungeon.levelText(t.floor), 2500);
    for (const e of Profile.legendAward(t.best, Math.max(1, Hero.tierFor(Profile.level())))) setTimeout(() => toast(_t("Награда за глубину: {0} (комплект «Легенда Подземелий»)", [Gear.item(e).name]), 5000), 2700);
  }
  // 1.8.8: награда за новый уровень подземелья (Dungeon.reward): монеты, на каждом 5-м уровне — сундук с ресурсами и расходниками
  function towerReward(f) {
    const r = Dungeon.reward(f), T = Math.max(1, Hero.tierFor(Profile.level()));
    Profile.addCoins(r.coins);
    for (const [k, n] of r.res) Profile.addRes(k, T, n);
    for (const k of Object.keys(r.cons)) Profile.addConsumable(k, r.cons[k]);
    if (r.egg) Profile.addEgg('dragon');
    toast(r.chest ? _t("Новый уровень подземелья! Награда: {0} и сундук стража — ресурсы и расходники{1}.", [Tiers.moneyText(r.coins), r.egg ? _t(" (и драконье яйцо)") : '']) : _t("Новый уровень подземелья! Награда: {0}", [Tiers.moneyText(r.coins)]), 3800);
  }
  function towerStairs() {
    const g = map.spawns.find((x) => x.guard);
    if (g && !(st.defeated[g.id] > Date.now())) return toast(_t("Лестницу стережёт страж. Победите его."), 3500);
    const d = Profile.data, f = st.floor || 1;
    const first = f >= (d.tower.best || 1);
    towerFloor(f + 1);
    if (first) towerReward(f);          // сообщение о награде показывается после «Уровень N»
  }
  function towerDoor() { if ((st.floor || 1) <= 1) swapMap(false); else towerFloor(st.floor - 1); }
  const islandGuard = () => map.spawns.find((s) => s.guard);
  function islandSignalHere() {return map.kind==='island'&&map.buildings.some(b=>b.id==='islandLookout'&&(b.cells||[b.idx]).includes(st.pos));}
  function showIslandSignal(message='') {
    if(!islandSignalHere())return;
    const d=Profile.data;
    if(d.island?.signalSolved)return resultCard(_t("Затерянный остров: последний сигнал"),_t("Под камнем обнаружилась последняя запись: команда вернулась к вышке, чтобы подать сигнал кораблям. Дальнейшая судьба людей неизвестна."),'',true);
    if(!d.accepted?.['isle-5']||!d.quests?.['isle-4'])return;
    const answers=[['light-storm-depart',_t("Свечение → шторм → попытка отплыть")],['depart-light-storm',_t("Попытка отплыть → свечение → шторм")],['storm-light-depart',_t("Шторм → свечение → попытка отплыть")]];
    resultCard(_t("Затерянный остров: последний сигнал"),_t("На камне у вышки вырезаны три символа. В каком порядке происходили события из дневника?")+(message?'<p class="hint">'+message+'</p>':'')+'<div class="mc-act" style="flex-direction:column">'+answers.map(([id,label])=>`<button type="button" data-island-signal="${id}">${label}</button>`).join('')+'</div>','',true);
  }
  function answerIslandSignal(answer){
    if(!islandSignalHere())return;
    if(Quests.solveIslandSignal(Profile.data,answer)){Profile.save();renderHud();return showIslandSignal();}
    showIslandSignal(_t("Порядок не совпадает с дневником. Попробуйте ещё раз."));
  }
  function showIslandClue(id) {
    const b=map.buildings.find(b=>b.id===id);
    if(map.kind!=='island'||!b||!(b.cells||[b.idx]).includes(st.pos))return;
    const info=HexMap.BUILDINGS[id], d=Profile.data;
    if(id==='islandLookout'&&d.accepted?.['isle-5']&&d.quests?.['isle-4'])return showIslandSignal();
    if(Quests.recordIslandClue(d,id)){Profile.save();renderHud();return resultCard(info.name,info.desc,'',true);}
    return resultCard(info.name,d.island?.clues?.[id]===true?info.desc:_t("Здесь видны следы старой экспедиции. Сначала поговорите со смотрителем маяка."),'',true);
  }
  function showIslandChest() {
    const d = Profile.data, isl = d.island || {}, g = islandGuard(), guarded = g && !(st.defeated[g.id] > Date.now()) && !isl.chestTaken;
    let body;
    if (isl.chestTaken) body = _t("Сундук пуст: старый капитан давно всё растратил.");
    else if (guarded) body = _t("Сундук прикопан под корнями, а рядом ходит страж. Сначала придётся с ним разобраться.");
    else body = `<div class="mc-act"><button type="button" class="primary" data-act="isl-chest">${_t("Открыть сундук")}</button></div>`;
    el['map-card'].innerHTML = `<div class="map-card"><div class="mc-body"><b class="mc-title">${HexMap.BUILDINGS.islandChest.name}</b><p class="hint">${body}</p><div class="mc-act"><button type="button" data-act="close">${_t("Закрыть")}</button></div></div></div>`;
  }
  function takeIslandChest() {
    const d = Profile.data; d.island = d.island || {};
    if (d.island.chestTaken) return closeCard();
    d.island.chestTaken = true; Profile.chron('chest', _t("Сундук пирата"));
    const tier = Math.max(1, Hero.tierFor(Profile.level())), e = Gear.makeEntry('sea-belt', tier);
    Profile.addItem(e); Profile.addCoins(Quests.ISLAND_CHEST_COINS); Profile.addConsumable('elixir', 3); Profile.addEgg('dragon');
    Profile.save(); closeCard();
    toast(_t("В сундуке: {0}, {1}, 3 эликсира и драконье яйцо.", [Tiers.moneyText(Quests.ISLAND_CHEST_COINS), Gear.item(e).name]), 5200);
  }
  // Хозяин замка — тень прежнего героя: копия вашего героя, сильнее вас на несколько уровней.
  function lordShadow() {
    const L = Math.min(100, Profile.level() + 5), d = Profile.data;
    return { nick: _t("Владыка замка"), faction: d.faction || 'dwarf', gender: d.gender, level: L, ai: Math.min(95, 55 + Profile.level()), seed: st.seed, rule: null };
  }
  function lordSpawn() { return map.spawns.find((s) => s.boss === 'castleLord'); }
  function showLord() {
    const sp = lordSpawn(), down = sp && st.defeated[sp.id] > Date.now();
    el['map-card'].innerHTML = `<div class="map-card"><div class="mc-body"><b class="mc-title">${HexMap.BUILDINGS.ruinHall.name}</b><p class="hint">${_t("Здесь ждёт хозяин замка — тень прежнего героя, который когда-то правил этой деревней. Он сражается вашими приёмами.")}</p><div class="mc-act">${down ? `<span class="hint">${_t("Хозяин замка повержен, он вернётся позже.")}</span>` : `<button type="button" class="primary" data-act="lord">${_t("Вызвать хозяина")}</button>`}<button type="button" data-act="close">${_t("Закрыть")}</button></div></div></div>`;
  }
  // 1.9.3: Владыка — настоящий игрок: берём с сервера сильнейшего из ближайших по уровню (его вещи и умения), иначе — тень вашего героя
  async function realLordShadow() {
    const rem = typeof Net !== 'undefined' && Net.current && Net.current.remote; if (!rem || !rem.opponents) return null;
    try {
      const list = await Promise.race([rem.opponents(Math.min(100, Profile.level() + 5)), new Promise((r) => setTimeout(() => r(null), 3500))]);
      if (!Array.isArray(list) || !list.length) return null;
      const best = list.filter((o) => o && o.card).sort((a, b) => (b.card.level - a.card.level) || ((b.card.rank || 0) - (a.card.rank || 0)))[0];
      if (!best) return null;
      const sh = Duel.toShadow(best.card, Gear.SLOTS, (e) => { try { return !!Gear.item(e); } catch (er) { return false; } });
      if (!sh) return null;
      sh.rule = null; sh.lordReal = true; sh.nick = _t("Владыка замка · {0}", [sh.nick]);
      return sh;
    } catch (e) { return null; }
  }
  let lordBusy = false;
  async function fightLord() {
    const sp = lordSpawn();
    if (!sp || st.defeated[sp.id] > Date.now() || lordBusy) return closeCard();
    lordBusy = true;
    try {
      const real = await realLordShadow();
      closeCard();
      const sh = real || lordShadow();
      if (real) toast(_t("Владыку замка ведёт настоящий игрок: {0}", [real.nick.replace(/^[^·]*· /, '')]), 3500);
      startSpecial({ id: 'bandit', tier: Hero.tierFor(sh.level), lord: sh, lordId: sp.id, castle: true });
    } finally { lordBusy = false; }
  }
  let guardIv = null;
  function callGuard() {
    const s = st.siege;
    if (!Siege.active(s) || guardIv) return closeCard();
    const fee = guardFeeNow();
    if (!Profile.spend(fee)) return;
    closeCard(); renderHud();
    toast(_t("Стража выступила: −{0 монета|монеты|монет}. Враги бегут!", [fee]), 3500);
    guardIv = setInterval(() => {
      const left = st.siege && st.siege.raiders.find((r) => !r.dead);
      if (!left) { clearInterval(guardIv); guardIv = null; return; }
      const k = Siege.kill(st.siege, left.id);
      renderMonsters(); updateSiegeUi();
      if (k.won) {
        clearInterval(guardIv); guardIv = null;
        st.siege = null; save(); renderMonsters(); updateSiegeUi(); renderHud();
        siegeResult(_t("Набег отбит стражей"), _t("Городская стража прогнала врагов. Добычи за набег нет, зато деревня цела."),'guard');
      }
    }, 700);
  }

  function siegeResult(title,html,state) {
    resultCard(title,html);
    const card=el['map-card'].querySelector('.map-card'),head=card.querySelector('.mc-title');
    card.classList.add('siege-result');card.dataset.siegeState=state;
    head.outerHTML=`<header class="siege-card-head"><img src="art/${state==='loss'?'map/guardhouse':'ui/medal-arena'}.webp" alt="">${head.outerHTML}</header>`;
  }
  function siegeVictory() {
    const s = st.siege, T = s.tier, lines = [];
    const coins = Siege.rewardCoins(World.cacheCoins(T), s.total);
    Profile.addCoins(coins);
    lines.push(_t("Монеты: {0}", [MonsterArt.moneyHtml(coins)]));
    const drops = Bestiary.rollDrops(s.raiders[0].species, T, Math.random, Profile.data.faction, Hero.tierFor(Profile.level())).resources.slice(0, 2);
    for (const r of drops) { Profile.addRes(r.kind, r.tier, r.n); lines.push(`<span class="siege-reward-resource">${MonsterArt.resIcon(r.kind,r.tier)}<span>${Bestiary.RESOURCES[r.kind].name} (${Tiers.get(r.tier).name}) ×${r.n}</span></span>`); }
    st.siege = null;
    save(); renderMonsters(); updateSiegeUi(); renderHud(); mini.dirty = true; drawMini();
    siegeResult(_t("Осада отбита!"), `${_t("Деревня цела, жители благодарят.")}<br>${lines.join('<br>')}`,'victory');
  }

  // Раз в несколько секунд: вернулись ли побеждённые существа.
  /* ---------- 1.7.1: время суток, погода, ночные гости, штормовое предупреждение (js/sky.js) ---------- */
  // 1.8.8: охота за редким зверем — раз в неделю на три дня на карте бродит один редкий зверь (см. js/rarehunt.js)
  let rareSp = null, rareKey = '';
  function syncRare() {
    if (!map || map.kind) { rareSp = null; return; }
    const w = RareHunt.at(Date.now(), new Date().getTimezoneOffset()), key = w.active ? w.cycle + ':' + w.species : '';
    if (key === rareKey && (!rareSp || spawnAt.get(rareSp.idx) === rareSp)) return;
    if (rareSp && spawnAt.get(rareSp.idx) === rareSp) spawnAt.delete(rareSp.idx);
    rareKey = key; rareSp = null;
    if (w.active && Bestiary.MONSTERS[w.species]) {
      const busy = new Set([...spawnAt.keys(), ...evAt.keys(), ...lairAt.keys(), ...lmAt.keys()]), cands = [];
      for (const c of map.cells) {
        if (c.d <= HexMap.VILLAGE_R + 2 || c.road || c.building || c.bridge || c.ford || busy.has(c.idx) || !map.reachable.has(c.idx)) continue;
        if (c.terrain === 'beach' || !HexMap.TERRAIN[c.terrain].pass) continue;
        cands.push(c.idx);
      }
      const idx = RareHunt.pick(cands, st.seed, w.cycle);
      if (idx != null) { rareSp = { id: 'rare-' + w.cycle, idx, species: w.species, tier: Math.max(1, Math.min(10, Hero.tierFor(Profile.level()) + 1)), rare: true, endsAt: w.endsAt }; spawnAt.set(idx, rareSp); }
    }
    if (document.body.classList.contains('mode-map')) renderMonsters();
  }
  // победа над редким зверем: монеты, ресурсы и трофей
  function rareWon(sp) {
    const T = Math.max(1, Hero.tierFor(Profile.level())), r = RareHunt.reward(World.cacheCoins(T));
    Profile.addCoins(r.coins);
    for (const [k, n] of r.res) Profile.addRes(k, T, n);
    RareHunt.trophy(Profile.data, sp.species);
    Profile.chron('rare', Bestiary.MONSTERS[sp.species].name);
    save();
    toast(_t("Редкий зверь повержен: {0}! Трофей получен, добыча: {1 монета|монеты|монет} и ресурсы.", [Bestiary.MONSTERS[sp.species].name, r.coins]), 5200);
  }
  // подсказка охотнику: где примерно бродит зверь (расстояние в сотах и сторона света от героя)
  function rareHint() {
    if (!rareSp || !map) return '';
    const sp = rareSp, from = map.cells[st.pos], to = map.cells[sp.idx], name = Bestiary.MONSTERS[sp.species].name;
    if (st.defeated[sp.id] > Date.now()) return _t("Редкий зверь {0} повержен — до следующей охоты.", [name]);
    const a = Math.atan2(to.r * 1.5 - from.r * 1.5, (to.q + to.r / 2) - (from.q + from.r / 2));       // экранные оси: x вправо, y вниз
    const dirs = [_t("востоку"), _t("юго-востоку"), _t("югу"), _t("юго-западу"), _t("западу"), _t("северо-западу"), _t("северу"), _t("северо-востоку")];
    const dir = dirs[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
    return _t("Редкий зверь {0} бродит примерно в {1 соте|сотах|сотах} к {2}. Уйдёт {3}.", [name, HexMap.dist(from, to), dir, new Date(sp.endsAt).toLocaleDateString('ru-RU')]);
  }
  const GUEST_REST_MS = 9 * 3600 * 1000;           // побеждённый ночной гость больше не возвращается до утра
  let guestList = [], skyNight = null, skyChip = '';
  const PHASE_NAME = { night: _t("Ночь"), dawn: _t("Рассвет"), day: _t("День"), dusk: _t("Вечер") };
  const spById = (id) => (/^\d+$/.test(String(id)) ? map.spawns[Number(id)] : (rareSp && String(rareSp.id) === String(id) ? rareSp : guestList.find((g) => String(g.id) === String(id))));
  const skyHere = () => { const c = map && map.cells[st.pos]; return Sky.local(Sky.kindAt(), Sky.biomeOf(c ? c.terrain : '')); };

  // По ночам на карте появляются ночные гости (лунные мотыльки, огоньки, тени, призраки): дюжина на ночь, всё — на свободных сотах.
  function syncGuests(night, force) {
    const key = night ? Sky.nightKey() : '';
    if (!force && key === skyNight) return false;
    skyNight = key;
    for (const g of guestList) if (spawnAt.get(g.idx) === g) spawnAt.delete(g.idx);
    guestList = [];
    if (night) {
      const busy = new Set([...spawnAt.keys(), ...evAt.keys(), ...lairAt.keys(), ...lmAt.keys(), st.pos]), cells = [];
      for (const c of map.cells) {
        if (c.d <= HexMap.VILLAGE_R + 2 || c.road || c.building || c.bridge || c.ford || busy.has(c.idx) || !map.reachable.has(c.idx)) continue;
        if (c.terrain === 'beach' || !HexMap.TERRAIN[c.terrain].pass) continue;
        cells.push({ idx: c.idx, q: c.q, r: c.r, tier: tierOfCell(c.idx) });
      }
      let h = (st.seed ^ 0x6e17) >>> 0;
      for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
      guestList = Sky.guests(cells, HexMap.rng(h || 1), key, HexMap.dist);
      for (const g of guestList) spawnAt.set(g.idx, g);
    }
    return true;
  }

  const warnText = (w) => (w.active ? _t("{0}: идёт, ещё {1}", [Sky.NAMES[w.kind], Sky.span(w.left)]) : _t("{0} через {1}", [Sky.NAMES[w.kind], Sky.span(w.minutes)]));
  function skyTick(force) {
    if (!map || !el['sky-tint']) return;
    const t = Sky.now(), night = Sky.isNight(t), loc = skyHere(), w = Sky.warning(t), mv = el['map-view'];
    el['sky-tint'].setAttribute('fill', map && map.kind === 'tower' ? 'rgba(0,0,0,0)' : Sky.lightCss(t));   // 2.4.2: под землёй ночь не темнит карту — иначе пол и стены сливаются
    if (mv.dataset.wx !== loc.vis) mv.dataset.wx = loc.vis;
    mv.classList.toggle('is-night', night && !(map && map.kind === 'tower'));
    if (el['l-amb']) el['l-amb'].classList.toggle('warn', !!w);
    const chip = el['sky-chip'];
    if (chip) {
      const parts = [];
      if (Sky.pref('night')) parts.push(['phase', PHASE_NAME[Sky.phase(t)]]);
      if (Sky.pref('weather')) parts.push(['weather', loc.name]);
      if (w) parts.push(['warning', w.active ? _t("ещё {0}", [Sky.span(w.left)]) : `${Sky.NAMES[w.kind]} ${_t("через {0}", [Sky.span(w.minutes)])}`]);
      const key = JSON.stringify(parts);
      if (key !== skyChip) {
        skyChip = key;
        chip.replaceChildren(...parts.map(([type, label]) => {
          const span = document.createElement('span');
          span.className = 'sky-part sky-part-' + type;
          const icon = document.createElement('span'); icon.className = 'sky-part-icon'; icon.setAttribute('aria-hidden', 'true');
          span.append(icon, document.createTextNode(label));
          return span;
        }));
      }
      chip.dataset.phase = Sky.phase(t);
      chip.dataset.weather = loc.vis;
      chip.classList.toggle('warn', !!w || loc.severe);
      chip.title = Sky.effectLines(Sky.kindAt(t), night, loc.name).join('\n') || _t("Нажмите, чтобы узнать подробнее");
      chip.setAttribute('aria-label', parts.map(([type, label]) => type === 'warning' ? _t("Штормовое предупреждение") + ': ' + label : label).join(' · '));
      chip.hidden = !(Profile.data.wins >= 1) || !parts.length;
    }
    if (syncGuests(night, force) && document.body.classList.contains('mode-map')) renderMonsters();
    // предупреждение всплывает один раз на каждую непогоду
    if (w && document.body.classList.contains('mode-map') && !force) {
      const key = `${w.kind}|${w.from}|${w.active ? 1 : 0}`;
      if (st.skyNote !== key) {
        st.skyNote = key;
        toast(w.active ? `⚠ ${Sky.effectLines(w.kind, false, loc.name).slice(-1)[0] || loc.name}` : _t("Штормовое предупреждение: {0}. Подробности — у мельника", [warnText(w)]));
        save();
      }
    }
  }
  function skyCard() {
    const t = Sky.now(), kind = Sky.kindAt(t), night = Sky.isNight(t), loc = skyHere(), w = Sky.warning(t);
    const lines = Sky.effectLines(kind, night, loc.name);
    const head = [Sky.pref('night') ? PHASE_NAME[Sky.phase(t)] : '', Sky.pref('weather') ? loc.name : ''].filter(Boolean).join(' · ');
    const body = `<p><b>${head}</b></p>`
      + (lines.length ? lines.map((x) => `<p class="hint">${x}</p>`).join('') : `<p class="hint">${_t("Спокойно: ни ночь, ни погода на бои не влияют.")}</p>`)
      + (w ? `<p class="hint sky-warn">⚠ ${_t("Штормовое предупреждение")}: ${warnText(w)}</p>` : '')
      + `<p class="hint">${_t("Прогноз на сутки вперёд читает мельник — загляните на Мельницу.")}</p>`;
    resultCard(_t("Небо над картой"), body);
  }
  // Разработчику: подмена часов и явления (MapView.devSky({hour: 23, kind: 'storm'}), без аргумента — обычное небо).
  function devSky(o) { Sky.setDev(o || null); skyNight = null; skyChip = ''; skyTick(true); renderMonsters(); return Sky.dev; }
  // Настройки «Время суток» и «Погода» (меню ☰): применить сразу — перерисовать небо, чип и гостей.
  function skyRefresh() { skyNight = null; skyChip = ''; if (map) { skyTick(true); renderMonsters(); } }
  const skyLabel = (name) => (name === 'night' ? (Sky.pref('night') ? _t("Время суток: вкл") : _t("Время суток: выкл")) : (Sky.pref('weather') ? _t("Погода: вкл") : _t("Погода: выкл")));

  function tick() {
    if (!map) return;
    syncRare();
    let changed = false;
    for (const [id, t] of Object.entries(st.defeated)) {
      if (t <= Date.now()) { delete st.defeated[id]; changed = true; }
    }
    if (changed && document.body.classList.contains('mode-map')) { renderMonsters(); revealAround(st.pos); save(); }
    siegeCheck();
    skyTick();
  }

  // Поиск добычи и существ в текущей локации без раскрытия тумана.
  function focusMob(species, tier, resource) {
    if (!map || !st) return false;
    if (resource && tier && Bestiary.resourcesWeak(tier, Hero.tierFor(Profile.level()))) {
      toast(_t("Слишком низкий цвет: в бою этот ресурс не выпадет. Ищите его в лавке или на рынке."), 5500);
      return false;
    }
    const candidates = [...map.spawns, ...guestList, ...(rareSp ? [rareSp] : [])].filter(sp =>
      (!sp.rare && !sp.guest || known(sp.idx)) &&
      (!species || sp.species === species) && (!tier || sp.tier === tier) &&
      (!resource || (!Bestiary.resourcesWeak(sp.tier, Hero.tierFor(Profile.level())) && Bestiary.MONSTERS[sp.species]?.drops.some(d => d[0] === resource && d[1] > 0 && d[3] > 0))));
    candidates.sort((a, b) => HexMap.dist(map.cells[st.pos], map.cells[a.idx]) - HexMap.dist(map.cells[st.pos], map.cells[b.idx]) || a.idx - b.idx);
    const sp = candidates.find(s => known(s.idx) && alive(s)) || candidates.find(s => alive(s)) || candidates.find(s => known(s.idx));
    if (!sp) {
      toast(resource && Bestiary.DEEP_RESOURCES.includes(resource) ? _t("Все восемь минералов гарантированно добываются на этажах 3 (цвет 8), 7 (цвет 9) и 8 (цвет 10).") : _t("В этой локации подходящих целей не найдено"));
      return false;
    }
    centerOn(sp.idx);
    if (!known(sp.idx)) { toast(_t("Цель в неисследованной области — подойдите ближе")); return true; }
    if (!alive(sp)) { toast(_t("Цель побеждена — дождитесь возрождения")); return true; }
    showMonster(sp);
    highlightMapTarget(sp.idx);
    return true;
  }
  const focusSpecies = (species, tier = 0) => focusMob(species, tier, null);
  const focusResource = (resource, tier = 0) => focusMob(null, tier, resource);

  return {
    refreshMonsters() { if (map) renderMonsters(); },
    spawn304:()=>battleSpawn,
    resume304(frame){
      closeCard();walking=null;
      battleSpawn=frame.spawn?(map.spawns.find(x=>x.id===frame.spawn.id&&x.idx===frame.spawn.idx)||frame.spawn):null;
      setMode('battle');enterBattle();restore304(frame);
    },
    init, reset, returnFromBattle, focusSpecies, focusResource, focusQuestGiver, focusQuest, whatNext, renderHud, refreshPlayerArt, onFactionChanged, startTraining, coachRing, toast,
    get inBattle() { return !!battleSpawn; }, reviveOk() { if (!World.REVIVE_ON) return false; const sl = Profile.data.monster || {}; return !sl.arena && !sl.challenge && !sl.lair && (!!battleSpawn || !!sl.ambush); }, marketNews, focusBoss, reviveBosses,
    devEnterTower(f) { const t = Profile.data.tower = Profile.data.tower || { floor: 1, best: 1 }; if (typeof t.seed !== 'number') t.seed = HexMap.sharedSeed('tower'); t.floor = Math.max(1, f | 0); t.best = Math.max(t.best || 1, t.floor); t.pos = null; t.revealed = []; t.defeated = {}; swapMap(true, 'tower'); },
    devTeleport, devBuilding, devFindTerrain, devRevealAll, enterIsland, devShowMonster: showMonster, get oakCell() { return oakSpot(); },
    // для тестов
    stopFollowing() {
      if (walking?.exploredOnly) { walking = null; drawPath(null); }
    },
    walkToFriend(i) {
      if (stepping || !map?.cells[i] || !known(i) || window.hmOfferPending || window.hmMapSearch) return false;
      if (HexMap.dist(map.cells[st.pos],map.cells[i]) <= 1) return true;
      if (!HexMap.findPath(map,st.pos,i,known,n=>!known(n)||blocked(n))) return false;
      if (!document.getElementById('map-menu').hidden) document.getElementById('m-more').click();
      closeCard();
      walking = { goal:i, adjacent:true, exploredOnly:true };
      stepLoop();
      return true;
    },
    focusPlayer(i) {
      if(!map?.cells[i] || !known(i))return false;
      if(!document.getElementById('map-menu').hidden)document.getElementById('m-more').click();
      centerOn(i,!matchMedia('(prefers-reduced-motion: reduce)').matches);
      flashCell(i);return true;
    },
    refreshPeople: drawMini, worldPoint: i=>map?.cells[i]&&(i===st.pos||known(i))?px(i):null, get state() { return st; }, get map() { return map; }, known, alive, walkTo, tap, attack, fightLord,
    // 1.5.4
    startSpecial, withLoot, quickFight, devSiege, devSky, skyRefresh, skyLabel, get guests() { return guestList; }, get siege() { return st && st.siege; }, get world() { return world; }, showEvent, showLair, eliteOf,
  };
})();
