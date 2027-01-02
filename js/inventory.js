if (typeof _t === 'undefined' && typeof require === 'function') require('./i18n.js'); // i18n
/* Профиль игрока (прогресс, деньги, вещи, ресурсы, бестиарий) и окно «Ранец и экипировка».
   Профиль хранится в браузере (localStorage), если он доступен. */

const I_PT = (typeof Pets !== 'undefined') ? Pets : require('./pets.js');
const artVar = (name, key) => (typeof Art !== 'undefined' && Art.has(key)) ? `--${name}:url('${new URL(Art.url(key), location.href).href}');` : '';
const cardArtVars = () => artVar('seal', 'ui/card-seal') + artVar('frame', 'ui/card-frame') + artVar('divider', 'ui/card-divider');

// Общие пиктограммы служебных действий. Только фиксированные SVG, подписи локализованы.
const uiActionIcon = (key) => {
  const shapes = {grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',list:'<path d="M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1"/>',reset:'<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',back:'<path d="M20 12H4m7-7-7 7 7 7"/>'};
  return Object.prototype.hasOwnProperty.call(shapes,key) ? '<svg class="ui-action-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+shapes[key]+'</svg>' : '';
};
const uiIconButton = (btn,key,label) => {
  btn.title=label; btn.setAttribute('aria-label',label);
  const icon=uiActionIcon(key);
  if(!icon){btn.textContent=label;return;}
  btn.classList.add('ui-icon-button'); btn.innerHTML=icon;
};

const Profile = (() => {
  const KEY = 'gem-match-profile-v2';
  const OLD_KEY = 'gem-match-profile';
  const START_KIT = { 'sword-novice': 'main', 'shield-wood': 'off', 'leather-head': 'head', 'leather-chest': 'chest', 'leather-arms': 'arms', 'leather-legs': 'legs' };

  const fresh = () => {
    const items = [], loadout = Gear.emptyLoadout();
    for (const [id, slot] of Object.entries(START_KIT)) {
      const e = Gear.makeEntry(id, 1);
      items.push(e);
      loadout[slot] = e.uid;
    }
    return {
      wins: 0,
      records: null, // личные рекорды, появляются после первого учтённого боя
      xp: 0,                                       // опыт героя; уровень считается из него (hero.js)
      coins: 500,                                  // в медных монетах
      equipmentPresets: [],
      hammerSeen: [],
      stockBasis: {cons:{},ammo:{}},  // стоимость партий расходников при получении
      favoriteItems: [],                           // uid вещей, защищённых от продажи
      items,                                       // все вещи игрока: { uid, id, tier }
      loadout,                                     // ячейка → uid надетой вещи
      resources: {},                               // 'вид:уровень' → количество
      backpack: { dust: 1, scroll: 1 },
      bestiary: {},                                // вид → { wins, tier } (tier — высший открытый уровень)
      quests: {},                                  // задания трактирщика: id → true (награда уже получена)
      accepted: {},                                // задания, которые игрок взял (см. js/quests.js): id → true
      daily: { date: '', wins: 0, questClaimed: false, lottery: false },   // ежедневные механики (см. js/daily.js)
      elixirs: { active: {}, bag: {} },            // 1.3.6: эликсиры — действующие и в сумке
      village: {},                                 // 1.5.1: уровни улучшений зданий (js/village.js)
      cosmetics: { titles: [], frames: [], title: null, frame: null },   // 1.5.1: титулы и рамки портрета
      talents: {},                                 // 2.0.9: таланты — id → ступени (js/talents.js)
      medals: { earned: [], fiveStreaks: 0, strikeKills: 0, styleV3: true, shotV2: true, careerV2: true, styleProgress: {} },   // медали: полученные { id, tier }, счётчик линий из 5
                                                     // камней и счётчик добиваний Ударом (js/medals.js)
      monster: { id: 'rat', tier: 1 },             // текущий (последний) противник
      name: '',                                    // ник игрока; выбирается при первом запуске
      faction: null,                               // фракция игрока (см. factions.js); выбирается при первом запуске
      gender: null,                                // 'm' или 'f' — какой фигурой рисуется герой; выбирается при первом запуске
      seen: {},                                    // встреченные на карте виды: вид → высший цвет
      map: null,                                   // состояние карты (см. mapview.js)
      shop: null,
      ui: 'columns',                               // оформление экрана боя: 'classic' (старое), 'modern' (новое) или 'columns' (колонки)
      uiVer: 2,                                    // 2 = оформление боя «колонки» по умолчанию (см. миграцию ниже)
      stable: [],                                   // запасные питомцы зверинца (активный — pet); число мест 1 + купленные слоты (Spark)
      pet: null,                                    // прирученный питомец: { speciesId, tier, durability, maxDurability } (см. pets.js) или null
      runeBag: {},                                  // запас рун (см. runes.js): id руны → количество
      ammo: {},                                     // 1.3.0: боеприпасы в сумке (см. ammo.js): вид → количество
      brewMade: 0,                                  // 2.2.9: сколько штук заряда сварено в Кузнице (мастерство варки)
      shotSel: '',                                  // выбранный для боя запас: 'вид' или 'вид:свойство' (пусто — обычный)
      ammoStart: false,                             // выдана ли первая пачка боеприпасов своего народа
      market: { lots: [], log: [] },                // 1.3.0: Торговые ряды (см. market.js)
      story: { shards: {} },                        // 1.3.0: осколки Великого Сердца (см. story.js): id стража → true
      battle: null,                                 // 1.6.6: бой идёт — { moved }: закрытие вкладки после первого хода считается поражением
    };
  };

  // История первого сбора Молота: учитываем старые вещи и выставленные лоты.
  function hammerHistory(d) {
    const allowed = new Set(Gear.ITEMS.filter(i => i.set === 'hammer').map(i => i.id));
    const ids = Array.isArray(d.hammerSeen) ? d.hammerSeen : [];
    const items = Array.isArray(d.items) ? d.items : [];
    const lots = Array.isArray(d.market?.lots) ? d.market.lots : [];
    return [...new Set([...ids, ...items.map(e => e?.id), ...lots.map(l => l?.entry?.id)].filter(id => allowed.has(id)))];
  }

  // 1.5.4: поле неверного типа (правленный руками файл, битое сохранение) берётся из нового профиля, а не роняет игру.
  // Поля, которые в новом профиле null (карта, питомец, народ…), бывают разных видов — их не проверяем.
  const kindOf = (v) => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
  function sanitize(saved) {
    const base = fresh(), out = {};
    for (const [k, v] of Object.entries(saved)) {
      if (!(k in base) || base[k] === null) { out[k] = v; continue; }
      const want = kindOf(base[k]);
      if (kindOf(v) === want && !(want === 'number' && !Number.isFinite(v))) out[k] = v;
    }
    if (out.faction && typeof Factions !== 'undefined' && !Factions.ORDER.includes(out.faction)) out.faction = null;
    return out;
  }

  // 1.6.5: сборка профиля из сохранённого — один путь для загрузки при старте и для «Загрузить сохранение» (раньше импорт пропускал миграции).
  // Недостающие поля достраиваются значениями нового профиля; старые форматы приводятся к текущему.
  function migrate(saved, notes) {
    const d = { ...fresh(), ...saved };
    if (typeof PersonalRecords !== 'undefined' && d.records) d.records = PersonalRecords.clean(d.records);
    d.loadout = { ...Gear.emptyLoadout(), ...(saved.loadout || {}) };
    if (!saved.uiVer) d.ui = 'columns';               // с 1.1.8 оформление боя «колонки» — по умолчанию и для старых сохранений
    // старые сохранения могли не знать о счётчике добиваний Ударом (см. Medals.STRIKE_MILESTONES)
    d.medals = { earned: [], fiveStreaks: 0, strikeKills: 0, ...(saved.medals || {}) };
    const earned = Array.isArray(d.medals.earned) ? d.medals.earned.filter(m => m && typeof m.id === 'string') : [];
    if (!Array.isArray(d.medals.earned) || earned.length !== d.medals.earned.length) notes.push('медали: повреждённые записи');
    d.medals.earned = earned;
    // Отмечаем именно завершённую старую коллекцию: отдельный старый «Алхимик»
    // не заменяет нового «Тактика», но уже полученная стойка не исчезает.
    if(Array.isArray(d.medals.earned)){
      const old=d.medals.earned.find(m=>m&&m.id==='style:alchemist');
      if(old&&old.legacyStyleComplete===undefined)old.legacyStyleComplete=['flawless','swift','nomagic','onespell','alchemist'].every(k=>d.medals.earned.some(m=>m&&m.id==='style:'+k));
    }
    if (!d.medals.styleV3) {
      const earned = Array.isArray(d.medals.earned) ? d.medals.earned : [];
      const tac = earned.find(m=>m?.id==='style:tactician');
      if (tac && ['flawless','swift','nomagic','onespell','tactician'].every(k=>earned.some(m=>m?.id==='style:'+k))) tac.legacyStyleComplete = true;
      d.medals.styleV3 = true;
    }
    d.medals.styleProgress = Medals.cleanStyleProgress(d.medals.styleProgress);
    d.talents = Talents.clean(saved.talents, Hero.levelOf(d.xp || 0).level);
    d.spells = Array.isArray(saved.spells) ? saved.spells.filter((k) => typeof k === 'string').slice(0, 12) : null;   // 2.0.9: магии, взятые в бой (null — подбор по умолчанию)
    d.elixirs = { active: {}, bag: {}, ...(saved.elixirs || {}) };
    if (kindOf(d.elixirs.bag) !== 'object') {
      notes.push('эликсиры: повреждённый запас');
      d.elixirs.bag = {};
    }
    d.elixirs.active = {};                                           // 1.6.0: эликсиры действуют только в бою
    for (const k of Object.keys(d.elixirs.bag)) if (k.startsWith('initiative:')) {   // 1.6.0: «Инициатива» → «Хитрость»
      const nk = 'cunning:' + k.split(':')[1];
      d.elixirs.bag[nk] = (d.elixirs.bag[nk] || 0) + d.elixirs.bag[k]; delete d.elixirs.bag[k];
    }
    d.village = { ...(saved.village || {}) };
    d.cosmetics = { titles: [], frames: [], title: null, frame: null, ...(saved.cosmetics || {}) };
    // прогресс из версии без уровней: опыт по числу побед (примерно 4 победы на уровень)
    if (saved.xp === undefined) d.xp = Hero.totalFor(1 + Math.floor((saved.wins || 0) / 4));
    if (!d.medals.shotV2) {
      const tier = Hero.tierFor(Hero.levelOf(d.xp || 0).level);
      Medals.migrateShotMedals(d.medals, tier);
      if (Medals.groupDone('shot', d.medals.earned)) {
        d.medals.relics = d.medals.relics || {};
        if (!d.medals.relics.shot && Array.isArray(d.items) && !d.items.some(e => e.id === 'relic-shot')) d.items.push(Gear.makeEntry('relic-shot', tier));
        d.medals.relics.shot = true;
      }
    }
    if (!d.medals.careerV2) {
      const tier=Hero.tierFor(Hero.levelOf(d.xp || 0).level);
      const reward=Medals.migrateCareerMedals(d.medals,tier);
      if(reward.endure>0){
        const key=Elixirs.key('endure',1);
        d.elixirs.bag[key]=(Number(d.elixirs.bag[key])||0)+reward.endure;
      }
      d.medals.relics=d.medals.relics||{};
      for(const group of ['strike','elixir']){
        if(!Medals.groupDone(group,d.medals.earned)||d.medals.relics[group])continue;
        d.medals.relics[group]=true;
        const rid=Medals.relicId(group);
        if(Array.isArray(d.items)&&!d.items.some(e=>e.id===rid))d.items.push(Gear.makeEntry(rid,tier));
      }
    }
    d.hammerSeen = hammerHistory(d);
    return d;
  }

  // Приводит профиль в порядок после загрузки или импорта: боеприпасы старта, проверка содержимого списков (saveguard.js), снятие лишнего.
  let lastFixes = [];
  let interrupted = null;                          // 1.6.6: вкладку закрыли посреди боя — { broken: [...] }; карта один раз сообщает об этом
  // 1.6.6: износ — все надетые вещи (кроме сумки) теряют n пунктов прочности; дошедшая до 0 снимается. Без записи на диск.
  function wearItems(n) {
    const out = { worn: 0, broken: [] };
    for (const slot of Gear.SLOTS) {
      if (Gear.WEAR_SLOTS_SKIP.includes(slot)) continue;
      const uid = data.loadout[slot]; if (!uid) continue;
      const e = data.items.find((i) => i.uid === uid); if (!e) continue;
      const left = Math.max(0, Gear.durOf(e).cur - n);
      e.dur = left; out.worn++;
      if (left <= 0) { data.loadout[slot] = null; out.broken.push(Gear.item(e).name); }
    }
    return out;
  }
  function settle() {
    // 1.3.0: старым героям — первая пачка боеприпасов своего народа.
    if (data.faction && !data.ammoStart && typeof Ammo !== 'undefined') { data.ammoStart = true; data.ammo = { ...(data.ammo || {}), [Ammo.forFaction(data.faction)]: ((data.ammo || {})[Ammo.forFaction(data.faction)] || 0) + Ammo.PACK }; }
    // 1.6.5: битые записи внутри списков (вещь с неизвестным id, null, лот без вещи…) убираются, а не роняют окна и запуск
    lastFixes = (typeof SaveGuard !== 'undefined') ? SaveGuard.normalize(data).notes : [];
    if (typeof Treasury !== "undefined") Treasury.start(data);
    // 1.6.6: вкладку закрыли посреди боя (после первого хода) — это поражение со штрафом 2; до первого хода — просто отметка снимается
    interrupted = null;
    if (data.battle) {
      const moved = data.battle.moved, recordEligible = data.battle.recordEligible; data.battle = null;
      // A lair battle counts as a loss only after the first committed player action.
      const id = data.monster?.lair;
      if (moved && typeof id === 'string' && /^L[0-9]+$/.test(id) && data.lair?.id === id &&
          data.map && typeof data.map === 'object' && typeof World !== 'undefined') {
        const cd = data.map.lairCd;
        data.map.lairCd = { ...(cd && typeof cd === 'object' ? cd : {}), [id]: Date.now() + World.LAIR_COOLDOWN };
        data.lair = null;
        delete data.monster.lair;
        delete data.monster.lairHp;
      }
      if (moved) { if (recordEligible && typeof PersonalRecords !== 'undefined') PersonalRecords.breakStreak(data); interrupted = wearItems(2); }
    }
    if (typeof Market !== 'undefined' && Market.syncStockBasis) Market.syncStockBasis(data,true);
    fitLoadout();
  }

  // При загрузке применяем те же правила экипировки, что и при выборе комплекта.
  // Несовместимая вещь остаётся в сумке (например, после перехода со старой версии).
  function fitLoadout() {
    const L = Hero.levelOf(data.xp).level;
    const worn = () => Gear.SLOTS.filter((s) => data.loadout[s]).map((s) => ({ s, e: data.items.find((i) => i.uid === data.loadout[s]) }));
    const gear = Gear.emptyLoadout();
    for (const { s, e } of worn()) {
      const check = Gear.canEquip(gear, e, s, data.faction, L);
      if (!check.ok) { data.loadout[s] = null; lastFixes.push('экипировка: снята вещь из ячейки ' + s); }
      else gear[s] = e;
    }
    const cost = () => worn().reduce((sum, { e }) => sum + Gear.item(e).cost, 0);
    while (Hero.pointsOn() && cost() > Hero.budget(L)) {
      const top = worn().sort((a, b) => Gear.item(b.e).cost - Gear.item(a.e).cost)[0];
      data.loadout[top.s] = null;
    }
  }

  const recentGear = new WeakMap();
  let data = fresh(), raw = null, gearUndo = null, loadFailed = false;
  const migrationNotes = [];
  try {
    raw = localStorage.getItem(KEY);
    let saved = JSON.parse(raw || 'null');
    if (raw !== null && (!saved || typeof saved !== 'object' || Array.isArray(saved))) { loadFailed = true; saved = null; }
    if (saved) saved = sanitize(saved);
    if (saved) data = migrate(saved, migrationNotes);
    else {
      // перенос прогресса из первой версии (там вещи хранились по id)
      const old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');
      if (old) {
        data.wins = old.wins || 0;
        data.backpack = { ...data.backpack, ...(old.backpack || {}) };
        data.coins = 500 + data.wins * 100;
      }
    }
  } catch (e) { loadFailed = raw !== null; }
  try { settle(); }
  catch (e) { data = fresh(); settle(); lastFixes = ['загрузка: сохранение не удалось привести в порядок']; }   // крайний случай: игра запускается, а не зависает
  // Если что-то пришлось чинить, исходный текст сохранения кладётся рядом (на случай, если починка убрала что-то нужное): ключ …-v2-bak
  lastFixes.unshift(...migrationNotes);
  if (loadFailed) lastFixes.unshift('загрузка: исходное сохранение не удалось прочитать');
  if (lastFixes.length && raw) { try { localStorage.setItem(KEY + '-bak', raw); } catch (e) { /* нет места — не страшно */ } }

  if (interrupted) { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* не страшно */ } }   // 1.6.6: штраф за закрытую вкладку записывается сразу, чтобы второй перезапуск не списал его повторно
  let sandboxed = false;   // 1.6.4 (WIP-06): режим разработчика работает только в памяти — настоящее сохранение не трогается
  /* 1.6.6: две вкладки. Если профиль записала другая вкладка (событие storage), эта — устаревшая: писать из неё нельзя,
     иначе она затрёт чужой прогресс. Показываем окно «игра открыта в другой вкладке» с кнопкой «Обновить». */
  let stale = false;
  function markStale() {
    if (stale || sandboxed) return;
    stale = true;
    try {
      if (typeof document === 'undefined' || !document.body) return;
      const d = document.createElement('div'); d.className = 'stale-tab'; d.setAttribute('role', 'alertdialog');
      d.innerHTML = '<div class="stale-card"><b></b><p></p><button type="button" class="primary"></button></div>';
      d.querySelector('b').textContent = _t("Игра открыта в другой вкладке");
      d.querySelector('p').textContent = _t("Прогресс сохраняет та вкладка, где вы играли последней. Закройте лишнюю и обновите эту страницу — иначе прогресс может потеряться.");
      const btn = d.querySelector('button'); btn.textContent = _t("Обновить"); btn.addEventListener('click', () => location.reload());
      document.body.appendChild(d);
    } catch (e) { /* не страшно */ }
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('storage', (ev) => { if (ev.key === KEY || ev.key === null) markStale(); });
  }
  // 1.8.4: титулы за достижения выдаются сами, как только условие выполнено (медали, цвет героя, боссы, исследование карты)
  let syncing = false;
  function syncTitles() {
    if (syncing || !data || typeof Village === 'undefined' || !Village.syncTitles) return;
    syncing = true;
    try {
      data.cosmetics = data.cosmetics || { titles: [], frames: [], title: null, frame: null };
      const fresh = Village.syncTitles(data.cosmetics, { earned: data.medals ? data.medals.earned : [], tier: Hero.tierFor(Hero.levelOf(data.xp).level), bestiary: data.bestiary, explored: data.explored100, masterBest: data.run?.masterBest || 0, decor: (typeof Decor !== 'undefined' && data.decor) ? Decor.filled(Decor.clean(data.decor)) : 0, decorOwn: (typeof Decor !== 'undefined' && data.decor) ? Decor.ownCount(Decor.clean(data.decor)) : 0, stones: (typeof Stones !== 'undefined' && data.stones) ? Stones.seenCount(Stones.clean(data.stones)) : 0 });
      if (fresh.length && typeof MapView !== 'undefined' && MapView.toast) MapView.toast(_t("Новый титул: {0} — наденьте в Гардеробе Ратуши", [fresh.length > 3 ? fresh.slice(0, 3).join(', ') + _t(" и ещё {0}", [fresh.length - 3]) : fresh.join(', ')]));
    } catch (e) { /* титулы не критичны */ }
    syncing = false;
  }
  const save = () => {
    if (typeof Market !== 'undefined' && Market.syncStockBasis) Market.syncStockBasis(data);
    syncTitles();
    if (sandboxed || stale) return false;
    try {
      if (typeof Treasury !== 'undefined') Treasury.sample(data,typeof Screens==='undefined'?null:Screens.screen,Hero.levelOf);
    } catch { /* Analytics must never block a save. */ }
    try { if (typeof Net !== 'undefined') { if (!Net.validPid(data.pid)) data.pid = Net.newPid(); } } catch (e) { /* 1.9.0: внутренний номер игрока — не критично */ }
    try {
      const json = JSON.stringify(data);
      localStorage.setItem(KEY, json);
      if (!data.battle) {
        try { window.WipCloud?.capture('hm', data); } catch {} // Local writes must survive cloud failures.
      }
      if (!storageOk) {
        storageOk = true;
        try { window.dispatchEvent(new Event('profile-save-recovered')); } catch (e) { /* headless */ }
      }
      try { if (typeof Funnel !== 'undefined' && typeof Net !== 'undefined' && Net.current) Funnel.sync(data, Net.current.remote); } catch (e4) { /* статистика игре не мешает */ }
      try { if (typeof Net !== 'undefined' && Net.current) Net.current.mirror(json); } catch (e3) { /* 1.9.0: копия на площадку (если адаптер умеет) игре не мешает */ }
      return true;
    }
    catch (e) {
      // 1.6.5 (A2-09): запись перестала получаться посреди игры (нет места, запрет сайта) — раньше это молчало; теперь один раз сообщаем игре
      if (storageOk) { storageOk = false; try { if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new Event('profile-save-failed')); } catch (e2) { /* не страшно */ } }
      return false;
    }
  };
  const findItem = (uid) => data.items.find((i) => i.uid === uid) || null;
  const resKey = (kind, tier) => kind + ':' + tier;
  const rnd = (n) => Math.floor(Math.random() * n);

  // Ассортимент лавки: обновляется после каждого боя; вещи цвета вашего уровня и на цвет ниже.
  function makeShop() {
    const top = Hero.tierFor(Hero.levelOf(data.xp).level);
    const pool = [];
    for (const it of Gear.itemsFor(data.faction)) for (let k = 0; k < { common: 6, rare: 3, epic: 1 }[it.rarity]; k++) pool.push(it);
    const stock = [];
    for (let i = 0; i < 8; i++) stock.push(Gear.makeEntry(pool[rnd(pool.length)].id, Math.max(1, top - rnd(2))));
    return { top, stock };
  }

  // 1.5.4: браузер не даёт хранить данные (приватный режим, запрет сайта) — карта предупредит, что прогресс не сохранится.
  let storageOk = true;
  try { localStorage.setItem('wip-probe', '1'); localStorage.removeItem('wip-probe'); } catch (e) { storageOk = false; }
  const api = {
    get data() { return data; },
    get storageOk() { return storageOk; },
    get stale() { return stale; },                   // 1.6.6: профиль записала другая вкладка — эта только читает
    get saveFixes() { return lastFixes; },
    get interrupted() { return interrupted; },       // 1.6.6: итог закрытой посреди боя вкладки ({worn, broken}) или null
    clearInterrupted() { interrupted = null; },          // 1.6.5: что убрала проверка сохранения при последней загрузке (для разработчика и тестов)
    save,
    reset() {
      if (stale) return false;
      if (sandboxed) { data = fresh(); return true; }
      const previous = data;
      try { localStorage.setItem(KEY + '-before-reset', JSON.stringify(previous)); }
      catch (e) { return false; }
      data = fresh();
      if (save()) return true;
      data = previous;
      return false;
    },

    // Вещи и снаряжение
    item: findItem,
    // Снаряжение в виде «ячейка → экземпляр» (для расчётов и рисунков).
    // 2.2.9: запасы боеприпаса героя (обычный и усиленные) и выбранный для выстрела.
    shotStocks() { const k = this.shotKind(); return Ammo.stocks((x) => (data.ammo || {})[x] > 0 && Ammo.parse(x).kind === k); },
    shotKey() { const k = this.shotKind(), sel = data.shotSel; return sel && Ammo.parse(sel).kind === k && (data.ammo || {})[sel] > 0 ? sel : k; },
    cycleShot() { const list = this.shotStocks(), cur = this.shotKey(); if (list.length < 2) { data.shotSel = ''; return this.shotKey(); } data.shotSel = list[(Math.max(0, list.indexOf(cur)) + 1) % list.length]; save(); return data.shotSel; },
    brewLevel() { return Ammo.brewLevel(data.brewMade); },
    noteBrew(n) { if (Number.isFinite(n) && n > 0) { data.brewMade = (Number(data.brewMade) || 0) + Math.floor(n); save(); } },
    shotKind() { return (typeof Gear.shotKind === 'function' && Gear.shotKind(this.gear())) || Ammo.forFaction(data.faction); },
    gear() {
      const g = Gear.emptyLoadout();
      for (const s of Gear.SLOTS) g[s] = data.loadout[s] ? findItem(data.loadout[s]) : null;
      return g;
    },
    equippedUid: (uid) => Gear.SLOTS.find((s) => data.loadout[s] === uid) || null,
    recentItems() { return recentGear.get(data) || []; },
    addItem(entry) {
      data.items.push(entry);
      recentGear.set(data, [entry.uid, ...this.recentItems().filter(u => u !== entry.uid)].slice(0,8));
      save();
    },
    isFavorite(uid) { return Array.isArray(data.favoriteItems) && data.favoriteItems.includes(uid); },
    toggleFavorite(uid) {
      if (!findItem(uid)) return false;
      const list = Array.isArray(data.favoriteItems) ? data.favoriteItems : [];
      data.favoriteItems = list.includes(uid) ? list.filter(x => x !== uid) : [...list, uid];
      save(); return this.isFavorite(uid);
    },
    presetNamesFor(uid) { return (data.equipmentPresets || []).filter(p => p && p.slots && Gear.SLOTS.some(k => p.slots[k] === uid)).map(p => p.name); },
    canSellItem(uid) { return !!findItem(uid) && !this.equippedUid(uid) && !this.isFavorite(uid) && !this.presetNamesFor(uid).length; },
    savePreset(name, index = -1) {
      if (typeof canEditGear !== 'function' || !canEditGear()) return false;
      const list = data.equipmentPresets || (data.equipmentPresets = []);
      name = String(name || '').trim().slice(0,32);
      if (!name || list.some((p,i) => i!==index && p.name.toLowerCase()===name.toLowerCase())) return false;
      const p = {name, slots:{...data.loadout}};
      if (index>=0 && list[index]) list[index]=p; else if(index===-1 && list.length<5) list.push(p); else return false;
      save(); return true;
    },
    presetCheck(index) {
      const p = (data.equipmentPresets || [])[index], gear = Gear.emptyLoadout(), slots = Gear.emptyLoadout();
      if (!p || !p.slots) return {error:_t("Комплект не найден")};
      for (const slot of Gear.SLOTS) {
        const uid=p.slots[slot]; if(!uid) continue;
        const e=findItem(uid); if(!e) return {error:_t("В комплекте отсутствует предмет")};
        const check=Gear.canEquip(gear,e,slot,data.faction,this.level()); if(!check.ok) return {error:check.reason};
        gear[slot]=e; slots[slot]=uid;
      }
      return {slots};
    },
    applyPreset(index) {
      if (typeof canEditGear !== 'function' || !canEditGear()) return _t("Менять снаряжение можно вне боя.");
      const next=this.presetCheck(index); if(next.error) return next.error;
      data.loadout=next.slots; save(); return null;
    },
    deletePreset(index) {
      if (!Array.isArray(data.equipmentPresets) || !data.equipmentPresets[index]) return false;
      data.equipmentPresets.splice(index,1); save(); return true;
    },
    // Массовая продажа: единый расчёт и сохранение, без частичного удаления.
    saleQuote(uids) {
      if (!Array.isArray(uids) || !uids.length || new Set(uids).size !== uids.length) return null;
      let total = 0;
      for (const uid of uids) {
        if (!this.canSellItem(uid)) return null;
        const entry = findItem(uid), it = Gear.item(entry);
        if (!it) return null;
        const value = Gear.sellValue(Math.round(it.price * Gear.wearFactor(entry)), it.tier);
        if (!Number.isSafeInteger(value) || value < 0) return null;
        total += value;
      }
      return Number.isSafeInteger(total) ? {uids:[...uids], total} : null;
    },
    sellItems(uids, expectedTotal) {
      const quote = this.saleQuote(uids);
      if (!quote || quote.total !== expectedTotal || !Number.isSafeInteger(data.coins + quote.total)) return null;
      const selected = new Set(quote.uids);
      data.items = data.items.filter(e => !selected.has(e.uid));
      data.coins += quote.total;
      save();
      return quote;
    },
    takeSaleItem(uid) { if (!this.canSellItem(uid)) return false; this.removeItem(uid); return true; },
    removeItem(uid) {
      for (const s of Gear.SLOTS) if (data.loadout[s] === uid) data.loadout[s] = null;
      data.items = data.items.filter((i) => i.uid !== uid);
      if (Array.isArray(data.favoriteItems)) data.favoriteItems = data.favoriteItems.filter(x => x !== uid);
      save();
    },
    // Уровень героя и опыт.
    level: () => Hero.levelOf(data.xp).level,
    levelInfo: () => Hero.levelOf(data.xp),
    // Магии в бою (без Удара): открытые по цвету, не больше слотов; пока игрок не выбирал — первые открытые.
    spellPool() { const L = Hero.levelOf(data.xp).level; return ['lightning'].concat(Object.keys(Balance.spellUnlock)).filter((k) => Hero.isSpellUnlocked(k, L)); },
    spellLoadout() {
      const L = Hero.levelOf(data.xp).level, slots = Hero.spellSlots(L), pool = this.spellPool();
      const chosen = Array.isArray(data.spells) ? [...new Set(data.spells.filter((k) => pool.includes(k)))] : pool;
      return chosen.slice(0, slots);
    },
    toggleSpell(k) {
      const L = Hero.levelOf(data.xp).level, pool = this.spellPool();
      if (!pool.includes(k)) return false;
      const cur = this.spellLoadout();
      if (cur.includes(k)) data.spells = cur.filter((x) => x !== k);
      else if (cur.length < Hero.spellSlots(L)) data.spells = cur.concat(k);
      else return false;
      save(); return true;
    },
    // Таланты: очки за уровни, выбор игрока, платный сброс.
    talentLeft: () => Talents.left(data.talents, Hero.levelOf(data.xp).level),
    addTalent(id) { const L = Hero.levelOf(data.xp).level; if (!Talents.canAdd(data.talents, L, id)) return false; data.talents = Talents.add(data.talents, L, id); save(); return true; },
    resetTalents() { const L = Hero.levelOf(data.xp).level, c = Talents.respecCost(L); if (!Talents.spent(data.talents)) return 'none'; if (data.coins < c) return 'coins'; data.coins -= c; data.talents = {}; save(); return 'ok'; },
    xpTip(lv) {
      if (lv.need === Infinity) return '';
      // Оценка по обычному противнику именно текущего уровня, а не первого уровня цвета.
      const per = Math.max(1, Hero.xpReward({ xp: 1 }, Hero.tierFor(lv.level), lv.level, lv.level));
      return _t("Опыт: {0} / {1} · ещё ≈{2 бой|боя|боёв}", [lv.into, lv.need, Math.ceil((lv.need - lv.into) / per)]);
    },
    // Добавляет опыт. Возвращает { from, to } — уровень до и после.
    addXp(n) { const from = Hero.levelOf(data.xp).level; if (Number.isFinite(n) && n > 0) data.xp += n; save();   // 1.6.5: NaN/отрицательное не портят опыт
      return { from, to: Hero.levelOf(data.xp).level }; },
    // Лимит очков снаряжения растёт с уровнем.
    budget: () => (Hero.pointsOn() ? Hero.budget(Hero.levelOf(data.xp).level) : Infinity),
    // Цена расходника растёт с уровнем (вместе с доходом).
    consumablePrice: (k) => Hero.battleConsumablePrice(Gear.CONSUMABLES[Gear.parseCons(k).base].price, Hero.levelOf(data.xp).level),

    // Деньги
    addCoins(n) { if (!Number.isFinite(n) || n <= 0) return; data.coins += n; save(); },   // 1.6.4: NaN/отрицательное не портят кошелёк
    spend(n) { if (!Number.isFinite(n) || n < 0 || data.coins < n) return false;   // 1.6.4: NaN/отрицательная цена — отказ, не «бесплатные монеты»
       data.coins -= n; save(); if (n >= 100 * 10000) api.noteSecret({ spent: n }); return true; },
    // 1.5.1: улучшения деревни и косметика (js/village.js)
    village() { return data.village; },
    buyVillage(id) { const p = Village.buy(data.village, id, Hero.tierFor(api.level()), data.coins); if (!p) return false; data.coins -= p; save(); return true; },
    buyCosmetic(kind, id) { const p = Village.buyCosmetic(data.cosmetics, kind, id, data.coins, !!(data.story && data.story.shards && data.story.shards.b5)); if (!p) return false; data.coins -= p; save(); return true; },
    equipCosmetic(kind, id) { const ok = Village.equip(data.cosmetics, kind, id); if (ok) save(); return ok; },
    heroName() { return Village.fullName(data.name || '', data.cosmetics); },

    // Ресурсы
    res: (kind, tier) => data.resources[resKey(kind, tier)] || 0,
    addRes(kind, tier, n) { if (!Number.isFinite(n) || n <= 0) return; data.resources[resKey(kind, tier)] = (data.resources[resKey(kind, tier)] || 0) + n; save(); },   // 1.6.5: как addCoins
    takeRes(kind, tier, n) {
      if (!Number.isFinite(n) || n < 0 || (data.resources[resKey(kind, tier)] || 0) < n) return false;   // 1.6.5: отрицательное «взять» не выдаёт ресурсы
      data.resources[resKey(kind, tier)] -= n;
      if (!data.resources[resKey(kind, tier)]) delete data.resources[resKey(kind, tier)];
      save();
      return true;
    },
    // 2.0.6: обмен цветов ресурса — проверка и пересчёт здесь, одно сохранение (всё или ничего). Возвращает котировку или null.
    exchange(kind, from, to, take) {
      const q = Bestiary.exchangeQuote(kind, from, to, take);
      if (stale) return null;   // профиль записала другая вкладка: из этой писать нельзя, обмен не выполняется
      if (!q || !q.ok || (data.resources[resKey(kind, from)] || 0) < take) return null;
      data.resources[resKey(kind, from)] -= take;
      if (!data.resources[resKey(kind, from)]) delete data.resources[resKey(kind, from)];
      data.resources[resKey(kind, to)] = (data.resources[resKey(kind, to)] || 0) + q.give;
      save();
      return q;
    },
    resList() {
      return Object.entries(data.resources).map(([k, n]) => { const [kind, tier] = k.split(':'); return { kind, tier: Number(tier), n }; })
        .sort((a, b) => a.tier - b.tier || a.kind.localeCompare(b.kind));
    },

    // Эликсиры (1.3.6)
    // 2.0.9: свой порядок эликсиров и расходников (перетаскивание в сумке): список ключей «вид:цвет» и «c:расходник»
    bagOrder() { return Array.isArray(data.elixirs.order) ? data.elixirs.order : []; },
    setBagOrder(keys) { data.elixirs.order = keys.filter((k) => typeof k === 'string').slice(0, 200); save(); },
    sortByBagOrder(list, keyOf) { const o = Array.isArray(data.elixirs.order) ? data.elixirs.order : [], pos = (x) => { const i = o.indexOf(keyOf(x)); return i < 0 ? 1e6 : i; }; return list.map((x, i) => [x, i]).sort((u, v) => pos(u[0]) - pos(v[0]) || u[1] - v[1]).map((u) => u[0]); },
    elixirBag() { return Profile.sortByBagOrder(Object.entries(data.elixirs.bag).filter(([, n]) => n > 0).map(([k, n]) => ({ ...Elixirs.split(k), n })).sort((a, b) => a.tier - b.tier || Elixirs.ORDER.indexOf(a.kind) - Elixirs.ORDER.indexOf(b.kind)), (e) => `${e.kind}:${e.tier}`); },
    addElixir(kind, tier, n = 1) { if (!Number.isFinite(n) || n <= 0) return; const k = Elixirs.key(kind, tier); data.elixirs.bag[k] = (data.elixirs.bag[k] || 0) + n; save(); },
    // 1.6.0: эликсиры пьются только в бою (game.js: useElixir) и действуют до его конца — в профиле не хранятся
    takeElixir(kind, tier) {
      const k = Elixirs.key(kind, tier);
      if (!(data.elixirs.bag[k] > 0)) return false;
      data.elixirs.bag[k]--; save(); return true;
    },
    // Расходники
    // 2.4.8: Зелье здоровья / Боевой настой = Эликсир жизни / силы (цвет героя); свитки и настои без цвета берут цвет героя
    addConsumable(kind, n = 1) {
      if (!Number.isFinite(n) || n <= 0) return;
      const { base, tier } = Gear.parseCons(kind), ht = tier || Hero.tierFor(Hero.levelOf(data.xp).level);
      if (base === 'potion' || base === 'elixir') return api.addElixir(base === 'potion' ? 'health' : 'power', ht, n);
      const key = (Gear.COLORED.includes(base) && !tier) ? Gear.tierKey(base, ht) : kind;
      data.backpack[key] = (data.backpack[key] || 0) + n; save();
    },

    stockUnit(kind,key,n=1) { return Market.stockQuote(data,kind,key,n)?.unit || 0; },
    takeTradeStock(kind,key,n) { const q=Market.takeStock(data,kind,key,n); if(q)save(); return q; },
    returnTradeStock(kind,key,n,basis) {
      if(kind==='cons'){
        const {base,tier}=Gear.parseCons(key);
        // Старые лоты, созданные до переноса зелий в отдельную сумку.
        if(base==='potion'||base==='elixir'){api.addConsumable(key,n);return true;}
        if(Gear.COLORED.includes(base)&&!tier){
          key=Gear.tierKey(base,Hero.tierFor(api.level()));
          if(!basis)basis=[{n,unit:Hero.battleConsumablePrice(Gear.CONSUMABLES[base].price,1)}];
        }
      }
      const ok=Market.returnStock(data,kind,key,n,basis); if(ok)save(); return ok;
    },

    // Торговые ряды (см. market.js): проверка проданных лотов. Возвращает список проданных лотов.
    marketTick(now = Date.now()) {
      if (typeof Market === 'undefined') return [];
      data.market = data.market || { lots: [], log: [] };
      const { sold, left } = Market.tick(data.market.lots, now);
      data.market.lots = left;
      for (const lot of sold) {
        data.coins += lot.price;
        data.market.log.unshift({ at: now, name: lot.name, n: lot.n, price: lot.price });
      }
      data.market.log = data.market.log.slice(0, 15);
      save();
      return sold;
    },

    // Боеприпасы (см. ammo.js)
    ammo: (k) => (data.ammo || {})[k] || 0,
    addAmmo(k, n = 1) { if (!Number.isFinite(n) || n <= 0) return; data.ammo = data.ammo || {}; data.ammo[k] = (data.ammo[k] || 0) + n; save(); },
    takeAmmo(k) { if (!((data.ammo || {})[k] > 0)) return false; data.ammo[k]--; save(); return true; },

    // Руны (см. runes.js): хранятся в запасе, пока не вставлены в вещь (см. ItemInfo в этом файле).
    rune: (id) => (data.runeBag || {})[id] || 0,
    // 2.0.8: Журавль сплавляет две руны мощи в двойную (в двуручное оружие) за монеты
    fuseRunes(fee) {
      const bag = data.runeBag || (data.runeBag = {});
      if ((bag['rune-might'] || 0) < 2 || !Number.isFinite(fee) || fee < 0 || data.coins < fee) return false;
      data.coins -= fee; bag['rune-might'] -= 2; if (!bag['rune-might']) delete bag['rune-might'];
      bag['rune-might2'] = (bag['rune-might2'] || 0) + 1;
      save(); return true;
    },
    addRune(id, n = 1) { if (!Number.isFinite(n) || n <= 0) return; data.runeBag = data.runeBag || {}; data.runeBag[id] = (data.runeBag[id] || 0) + n; save(); },

    // Бестиарий: вид попадает в него, когда вы встретили его на карте (или уже побеждали).
    species: () => Bestiary.ORDER.filter((id) => (data.seen && data.seen[id]) || data.bestiary[id]),
    // Высший цвет вида, который можно посмотреть в бестиарии: встреченный или следующий за побеждённым.
    maxTier: (id) => Math.max(data.bestiary[id] ? data.bestiary[id].tier : 1, (data.seen && data.seen[id]) || 1),
    // 1.7.7: победы по цветам: { wins[t], species[t] }. Старые сохранения без byTier: считаем по одной победе на каждый цвет ниже достигнутого.
    tierStats() {
      const wins = new Array(Tiers.MAX + 1).fill(0), sp = new Array(Tiers.MAX + 1).fill(0);
      for (const id of Object.keys(data.bestiary)) {
        const rec = data.bestiary[id], bt = rec.byTier;
        for (let t = 1; t <= Tiers.MAX; t++) {
          const n = bt ? (bt[t] || 0) : (t < rec.tier ? 1 : 0);
          if (n > 0) { wins[t] += n; sp[t]++; }
        }
      }
      return { wins, species: sp };
    },
    // 1.8.6: «Пояс охотника» — 5 побед подряд с ним на поясе заряжают пояс: следующий бой +25% урона и добычи.
    stones() { return (data.stones = Stones.clean(data.stones)); },
    // 2.0.7: гнездо самоцвета — сверление (пробойник + смола), вставка и извлечение самоцвета, покупка пробойника
    gemStack(tier) { const dc = Stones.fixCost(tier); return Profile.resList().filter((r) => r.kind === 'resin' && r.tier >= dc.resinTier && r.n >= dc.resin).sort((a, b) => a.tier - b.tier)[0] || null; },
    // 2.4.1: бесплатная отмена ошибочной вставки/сверления/руны в течение минуты (снимок вещи, камней, рун и ресурсов; не хранится в сохранении)
    snapGear(uid) { gearUndo = { uid, at: Date.now(), items: JSON.stringify(data.items), stones: JSON.stringify(data.stones), runeBag: JSON.stringify(data.runeBag || {}), res: JSON.stringify(data.resources || {}) }; },
    canUndoGear(uid) { return !!(gearUndo && gearUndo.uid === uid && Date.now() - gearUndo.at < 60000); },
    undoGear(uid) {
      if (!api.canUndoGear(uid)) return false;
      data.items = JSON.parse(gearUndo.items); data.stones = JSON.parse(gearUndo.stones); data.runeBag = JSON.parse(gearUndo.runeBag); data.resources = JSON.parse(gearUndo.res);
      gearUndo = null; save(); return true;
    },
    buyPunch(heroTier) { const S = Profile.stones(), price = Stones.punchPrice(heroTier); if (!Profile.spend(price)) return false; S.punch += 1; save(); return true; },
    drillItem(uid) {
      const e = data.items.find((i) => i.uid === uid), S = Profile.stones();
      if (!e) return { ok: false, err: 'bad' };
      const g = e.gems = Stones.gemList(e).slice(); delete e.hole; delete e.gem;
      if (g.length >= Stones.maxHoles(data.thirdGem)) { if (!g.length) delete e.gems; return { ok: false, err: 'max' }; }
      const dc = Stones.drillCost(e.tier || 1);
      if (S.punch < dc.punch) return { ok: false, err: 'punch' };
      S.punch -= dc.punch; g.push(0); save(); return { ok: true };
    },
    insertGem(uid, c, slot) {
      const e = data.items.find((i) => i.uid === uid), S = Profile.stones();
      if (!e || !Stones.valid(c) || (S.bag[c] || 0) < 1) return false;
      const g = Stones.gemList(e).slice(), k = slot === undefined ? g.findIndex((v) => !v) : slot;
      if (k < 0 || k >= g.length || g[k]) return false;
      const fc = Stones.fixCost(e.tier || 1), r = Profile.gemStack(e.tier || 1);
      if (!r || !Profile.takeRes('resin', r.tier, fc.resin)) return false;      // самоцвет крепится смолой
      Stones.take(S, c, 1); g[k] = c; e.gems = g; delete e.hole; delete e.gem; save(); api.noteMaster('cut', 1); return true;
    },
    removeGem(uid, slot = 0) {
      const e = data.items.find((i) => i.uid === uid), S = Profile.stones();
      const g = Stones.gemList(e).slice();
      if (!e || !Stones.valid(g[slot])) return false;
      Stones.add(S, g[slot], 1); g[slot] = 0; e.gems = g; delete e.hole; delete e.gem; save(); return true;
    },
   // 1.8.9: самоцветы стражей
    beltTier() { const u = data.loadout && data.loadout.belt, e = u && data.items.find((i) => i.uid === u); return e ? Math.max(1, (e.tier | 0) + (typeof Stones !== 'undefined' ? Stones.beltCap(e.cut) : 0)) : 0; },   // 1.8.9: цвет надетого пояса (0 — пояса нет); нужен стрелкам компаса
    huntBelt() { const u = data.loadout && data.loadout.belt, e = u && data.items.find((i) => i.uid === u); return !!(e && e.id === 'belt-hunter'); },
    huntWin() {
      const h = data.hunt = (data.hunt && typeof data.hunt === 'object') ? data.hunt : { streak: 0, ready: false };
      if (!api.huntBelt()) { h.streak = 0; return false; }
      if (++h.streak >= 5) { h.streak = 0; h.ready = true; return true; }
      return false;
    },
    // 1.8.8: дневник питомца — записи за время вашего отсутствия (см. js/petdiary.js)
    petDiaryTick() {
      if (typeof PetDiary === 'undefined') return [];
      const pet = api.pet(), r = PetDiary.tick(data.petDiary, pet && pet.speciesId, pet ? I_PT.petTitle(pet) : '', data.petDiaryAt, Date.now());
      data.petDiary = r.diary; data.petDiaryAt = r.last; if (r.added || !Number.isFinite(data.petDiaryAt)) save();
      return r.diary;
    },
    noteBattle() { const s = data.stats = (data.stats && typeof data.stats === 'object') ? data.stats : {}; s.battles = (Number.isFinite(s.battles) ? s.battles : 0) + 1; },   // 1.8.8: все бои (победы и поражения)
    chron(k, a) { if (typeof Chron === 'undefined') return null; const e = Chron.add(data, k, a); if (e) save(); return e; },   // 1.8.8: журнал судьбы героя
    huntLoss() { if (data.hunt) data.hunt.streak = 0; },
    huntTake() { const h = data.hunt; if (!h || !h.ready || !api.huntBelt()) return false; h.ready = false; return true; },
    recordWin(id, tier) {
      const rec = data.bestiary[id] || { wins: 0, tier: 1 };
      rec.wins++;
      rec.byTier = rec.byTier || {}; rec.byTier[tier] = (rec.byTier[tier] || 0) + 1;   // 1.7.7: победы по цветам (для графика в журнале)
      if (tier >= rec.tier) rec.tier = Math.min(Tiers.MAX, tier + 1);
      data.bestiary[id] = rec;
      (Array.isArray(data.stable) ? data.stable : []).forEach(I_PT.errandTick);   // 2.2.2: запасные питомцы на поручениях
      if (data.incubator && data.incubator.left > 0) data.incubator.left--;   // 1.3.9: яйцо согревается боями
      save();
    },

    // Медали (см. js/medals.js). tier — цвет героя на момент получения, для свечения медали в интерфейсе.
    medals: () => data.medals.earned,
    hasMedal: (id) => data.medals.earned.some((m) => m.id === id),
    grantMedal(id, tier) {
      if (api.hasMedal(id)) return null;
      const m = { id, tier: Tiers.clamp(tier) };
      data.medals.earned.push(m);
      // 1.6.3: собранный комплект медалей выдаёт реликвию (один раз)
      // 1.6.5 (A2-06): «один раз» теперь запоминается (medals.relics), а не выводится из того, лежит ли реликвия в сумке: раньше проданную или сданную
      // реликвию выдавало заново при получении любой следующей медали. Реликвии, проданные до 1.6.5, выдаются ещё один раз и после этого запоминаются.
      data.medals.relics = data.medals.relics || {};
      for (const k of Medals.GROUP_ORDER) {
        const rid = Medals.relicId(k);
        if (!Medals.groupDone(k, data.medals.earned) || data.medals.relics[k]) continue;
        data.medals.relics[k] = true;
        if (!data.items.some((x) => x.id === rid)) { data.items.push(Gear.makeEntry(rid, Tiers.clamp(tier))); m.relic = rid; }
      }
      save();
      return m;
    },
    // 2.0.7: «мастерские» медали (js/medals.js MASTER): add — прибавить к счётчику, иначе взять максимум (рекордный этаж)
    noteMaster(series, value, add = true) {
      const c = data.medals.cnt = data.medals.cnt || {}, t = Hero.tierFor(api.level());
      c[series] = add ? (c[series] || 0) + value : Math.max(c[series] || 0, value);
      const out = Medals.checkMaster(series, c[series], data.medals.earned).map((id) => api.grantMedal(id, t)).filter(Boolean);
      save();
      if (out.length && typeof window !== 'undefined' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('medal', { detail: out.map((m) => m.id) }));
      return out;
    },
    masterCount: (series) => (data.medals.cnt || {})[series] || 0,
    // 1.7.5: выпит эликсир вида kind (в бою) → медаль «Алхимик». Возвращает медаль или null.
    noteElixir(kind, tier) {
      const t = Hero.tierFor(api.level()), out = [];
      data.medals.drunk = (data.medals.drunk || 0) + 1;
      const kid = Medals.checkElixirMedal(kind, data.medals.earned);
      if (kid) out.push(api.grantMedal(kid, t));
      const did = Medals.checkDrunkMedal(data.medals.drunk, data.medals.earned);
      if (did) { out.push(api.grantMedal(did, t)); if (Medals.ENDURE_AT && Medals.ENDURE_AT.includes(Number(did.slice(6)))) api.addElixir('endure', 1, 1); }   // 2.0.7: «Стойкость» за 3-ю, 6-ю и 9-ю веху
      save();
      return out.filter(Boolean);
    },
    // 2.0.7: «Стойкость» выдаётся за заслуги, каждая причина — один раз (ключ записывается в профиль)
    // 2.0.7: добыча закрытых комплектов. Шанс за победу, гарантия на n-й попытке; возвращает выпавшую вещь или null
    lockedDrop(setId, tier, chance, pity) {
      if (tier < Gear.LATE_MIN_TIER && ['hammer', 'bastion', 'legend'].includes(setId)) return null;   // 2.0.10: особые комплекты — с 8-го цвета
      const pc = data.lockedPity = data.lockedPity || {};
      pc[setId] = (pc[setId] || 0) + 1;
      if (pc[setId] < pity && Math.random() >= chance) { save(); return null; }
      pc[setId] = 0;
      let pieces = Gear.ITEMS.filter((i) => i.set === setId);
      if (!pieces.length) return null;
      if (setId === 'hammer') {
        data.hammerSeen = hammerHistory(data);
        const missing = pieces.filter(i => !data.hammerSeen.includes(i.id));
        if (missing.length) pieces = missing;
      }
      const e = Gear.makeEntry(pieces[Math.floor(Math.random() * pieces.length)].id, Math.max(1, tier));
      if (setId === 'hammer' && !data.hammerSeen.includes(e.id)) data.hammerSeen.push(e.id);
      data.items.push(e); save(); return e;
    },
    // 2.0.7: «Легенда Подземелий» — по вещи за рекордные этажи 10, 15, 20, 25, 30, 35, 40; возвращает список новых вещей
    legendAward(best, tier) {
      const got = data.legendGiven = data.legendGiven || {}, out = [];
      if (tier < Gear.LATE_MIN_TIER) return out;
      const ids = ['legend-blade', 'legend-crown', 'legend-robe', 'legend-gloves', 'legend-amulet', 'legend-legs', 'legend-shoulders'];
      [10, 15, 20, 25, 30, 35, 40].forEach((f, i) => {
        if (best >= f && !got[f]) { got[f] = true; const e = Gear.makeEntry(ids[i], Math.max(1, tier)); data.items.push(e); out.push(e); }
      });
      if (out.length) save();
      return out;
    },
    grantEndure(key) { data.endureGiven = data.endureGiven || {}; if (data.endureGiven[key]) return false; data.endureGiven[key] = true; api.addElixir('endure', 1, 1); save(); return true; },
    // 2.0.7: «Тоник дороги» держится ещё несколько боёв (счётчик в профиле; поле только добавляется)
    setRoad(tier, fights) { data.elixirs.road = { tier, fights }; save(); },
    takeRoad() { const r = data.elixirs.road; if (!r || !(r.fights > 0)) return null; r.fights--; save(); return { tier: r.tier }; },
    elixirsDrunk: () => data.medals.drunk || 0,
    // После победы: если это первая победа над видом, выдаёт медаль. Возвращает медаль или null.
    checkKillMedal(id, tier) {
      const wonId = Medals.checkKillMedal(id, data.bestiary, data.medals.earned);
      if (wonId) { const m = api.grantMedal(wonId, tier); data.medals.killLv = data.medals.killLv || {}; data.medals.killLv[id] = Medals.rankOf(id, data.bestiary); return m; }
      // 2.3.8: новая ступень лесенки по виду (цвет кружка) — только уведомление, медаль уже выдана
      const lv = Medals.rankOf(id, data.bestiary), kl = data.medals.killLv = data.medals.killLv || {};
      if (kl[id] == null) { kl[id] = lv; return null; }
      if (lv > kl[id]) { kl[id] = lv; save(); return { id: Medals.killMedalId(id), level: lv }; }
      return null;
    },
    // Вызывается при сборе линии из 5 камней (см. resolveBoard в game.js). Считает и, если пройдена
    // очередная веха, выдаёт медаль. Возвращает медаль или null.
    registerFiveStreak(tier) {
      data.medals.fiveStreaks++;
      const wonId = Medals.checkFiveStreakMedal(data.medals.fiveStreaks, data.medals.earned);
      const m = wonId ? api.grantMedal(wonId, tier) : null;
      save();
      return m;
    },
    // Вызывается, когда монстр добит заклинанием Удар (см. game.js/dealDamage). Считает и, если пройдена
    // очередная веха (Medals.STRIKE_MILESTONES), выдаёт медаль. Возвращает медаль или null.
    // 2.0.4: «Чародей» — заклинания, применённые в победном бою (n штук); выдаёт очередную веху Medals.SPELL_MILESTONES.
    registerSpellWins(n, tier) {
      if (!Number.isFinite(n) || n <= 0) return null;
      data.medals.spellWins = (data.medals.spellWins || 0) + Math.floor(n);
      const wonId = Medals.checkSpellMedal(data.medals.spellWins, data.medals.earned);
      const m = wonId ? api.grantMedal(wonId, tier) : null;
      save();
      return m;
    },
    spellWins: () => data.medals.spellWins || 0,
    registerStrikeKill(tier) {
      data.medals.strikeKills = (data.medals.strikeKills || 0) + 1;
      const wonId = Medals.checkStrikeMedal(data.medals.strikeKills, data.medals.earned);
      const m = wonId ? api.grantMedal(wonId, tier) : null;
      save();
      return m;
    },
    strikeKills: () => data.medals.strikeKills || 0,
    registerShotKill(tier) {
      data.medals.shotKills = (data.medals.shotKills || 0) + 1;
      const wonId = Medals.checkShotMedal(data.medals.shotKills, data.medals.earned);
      const m = wonId ? api.grantMedal(wonId, tier) : null;
      save();
      return m;
    },
    shotKills: () => data.medals.shotKills || 0,
    // 1.6.2: после победы над существом — медали за стиль боя. Возвращает массив полученных медалей.
    // 1.6.2: события мира (здание посещено, тайник, алтарь, сундук) → медали за мир. Возвращает массив полученных медалей.
    noteWorld(kind, arg, tier) {
      const w = data.medals.world = data.medals.world || { visited: {}, caches: 0, altars: 0 };
      if (kind === 'visit' && arg) w.visited[arg] = 1;
      else if (kind === 'cache') w.caches = (w.caches || 0) + 1;
      else if (kind === 'altar') w.altars = (w.altars || 0) + 1;
      const out = Medals.checkWorldMedals(w, data, data.medals.earned).map((id) => api.grantMedal(id, tier)).filter(Boolean);
      save();
      return out;
    },
    // 1.6.2: скрытые медали. ctx — { win, hpLeft, tier, heroTier, spent }; серия поражений ведётся здесь же.
    noteSecret(ctx) {
      const m = data.medals;
      if (ctx.win === true) m.lossStreak = 0; else if (ctx.win === false) m.lossStreak = (m.lossStreak || 0) + 1;
      const got = Medals.checkSecretMedals({ ...ctx, lossStreak: m.lossStreak || 0 }, m.earned).map((id) => api.grantMedal(id, Hero.tierFor(api.level()))).filter(Boolean);
      for (const g of got) if (typeof api.onMedal === 'function') api.onMedal(g);
      save();
      return got;
    },
    // 1.6.2: избранные медали (до трёх) — значки рядом с именем героя (карточка героя, карта)
    favMedals: () => (data.medals.fav || []).filter((id) => api.hasMedal(id)).slice(0, 3),
    toggleFavMedal(id) {
      const fav = (data.medals.fav || []).filter((x) => api.hasMedal(x));
      const i = fav.indexOf(id);
      if (i >= 0) fav.splice(i, 1); else if (api.hasMedal(id) && fav.length < 3) fav.push(id); else return false;
      data.medals.fav = fav; save(); return true;
    },
    favBadges() {
      const earned = data.medals.earned, f = api.favMedals();
      return f.length ? `<span class="fav-badges">${f.map((id) => { const m = earned.find((x) => x.id === id); return `<i class="fav-badge" style="--t:${Tiers.get(m ? m.tier : 1).color}" title="${Medals.nameFor(id).replace(/"/g, '&quot;')}">★</i>`; }).join('')}</span>` : '';
    },
    // 1.6.2: победа в Испытании дня в день day → серия дней подряд → медаль. Возвращает медаль или null.
    registerChallengeWin(day) {
      data.medals.daily = Medals.dailyStep(data.medals.daily, day);
      const id = Medals.checkDailyMedal(data.medals.daily.n, data.medals.earned);
      const m = id ? api.grantMedal(id, Hero.tierFor(api.level())) : null;
      save();
      return m;
    },
    dailyStreak: () => (data.medals.daily && data.medals.daily.n) || 0,
    worldStats: () => data.medals.world || { visited: {}, caches: 0, altars: 0 },
    registerBattleStyle(stats, tier) {
      const prev=Medals.tacticianCount(data.medals);
      data.medals.tactician=Medals.tacticianStep(data.medals,stats);
      const progress = data.medals.styleProgress = Medals.cleanStyleProgress(data.medals.styleProgress);
      const before = JSON.stringify(progress);
      const out = Medals.checkStyleMedals({...stats,tacticianCount:data.medals.tactician.length}, data.medals.earned, progress).map((id) => api.grantMedal(id, tier)).filter(Boolean);
      if(data.medals.tactician.length!==prev || before!==JSON.stringify(progress))save();
      return out;
    },
    // Суммарный постоянный бонус характеристик от всех полученных медалей (см. recalcStats в game.js).
    perk: (k) => Medals.hasPerk(data.medals.earned, k),
    sandbox: (on) => { sandboxed = !!on; },
    isSandbox: () => sandboxed,
    medalsBonus: () => { const s = Medals.bonusStats(data.medals.earned, data.bestiary); if (s.defense) s.defense = Math.max(1, Math.round(s.defense * Combat.armorUnit(Hero.dmgMult(Profile.level())))); return Gear.combine(s, Talents.bonus(data.talents)); },   // 2.0.9: сюда же добавлены таланты   // 2.0.7: Броня медалей — плоская, растёт с уровнем героя

    // Приручение и питомец (см. pets.js). Только один активный питомец за раз.
    canTame: (id) => api.petsOpen() && I_PT.canTame(data.bestiary, id),
    // 1.3.9: домашний питомец фракции (создаётся при первом обращении) и выбор, кто идёт в бой: 'home' | 'tamed' | 'none'.
    // 2.1.7: питомцы открываются на 11-м уровне; питомец из прежнего сохранения (уже растёт) остаётся
    petsOpen: () => Unlocks.isOpen(data, 'kennel'),
    homePet() {
      if (!api.petsOpen()) return null;
      // 1.6.0: с появлением питомца у героя есть поводок — выдаём верёвочный (один раз) и надеваем, если слот пуст.
      if (data.faction && !data.leashGiven) {
        data.leashGiven = true;
        if (!data.items.some((x) => (Gear.item(x) || {}).type === 'leash')) { const e = Gear.makeEntry('leash-rope', 1); data.items.push(e); if (!data.loadout.leash) data.loadout.leash = e.uid; }
        save();
      }
      if (!data.homePet && data.faction) { const h = I_PT.homeFor(data.faction); if (h) { data.homePet = I_PT.makePet(h, Hero.tierFor(Profile.level()), Math.random); save(); } }
      return data.homePet || null;
    },
    petChoice: () => data.petChoice || (data.pet ? 'tamed' : 'home'),
    setPetChoice(c) { data.petChoice = c; save(); },
    pet() { if (!api.petsOpen()) return null; const c = api.petChoice(); return c === 'none' ? null : c === 'home' ? api.homePet() : data.pet; },
    tamedPet: () => data.pet,
    // Зверинец: всего мест 1 + купленные слоты. Прежний питомец уходит в запас, если место есть, иначе заменяется.
    renamePet(c) { const p = api.pet(); if (!p || !I_PT.setName(p, c)) return false; save(); return true; },
    stableCap: () => (typeof Spark !== 'undefined' ? Spark.slotsOwned() : 1),
    stable: () => (data.stable = Array.isArray(data.stable) ? data.stable : []),
    stashPet() { if (data.pet && api.stable().length + 1 < api.stableCap()) api.stable().push(data.pet); },
    // поменять активного питомца местом с запасным (i — номер в запасе)
    swapPet(i) { const s = api.stable(); if (!s[i]) return false; const old = data.pet; data.pet = s[i]; if (old) s[i] = old; else s.splice(i, 1); data.petChoice = 'tamed'; save(); return true; },
    sendErrand(i, kind) { const p = api.stable()[i]; if (!p || !I_PT.sendErrand(p, kind)) return false; save(); return true; },
    takeErrand(i) { const p = api.stable()[i], r = p && I_PT.errandTake(p); if (!r) return null; if (r.coins) api.addCoins(r.coins); else api.addRes(r.res, r.tier, r.n); save(); return r; },
    releasePet(i) { const s = api.stable(); if (!s[i]) return false; s.splice(i, 1); save(); return true; },
    hasUsablePet() { return I_PT.isUsable(api.pet()); },
    // 1.4.8: «оставить питомца дома» на один выход (переключатель перед боем): питомец остаётся выбранным, но в бой не идёт.
    petStay: () => !!data.petStay,
    setPetStay(v) { data.petStay = !!v; save(); },
    petInBattle() { return api.hasUsablePet() && !data.petStay; },
    // Яйца и инкубатор (1.3.9)
    eggs: () => data.eggs || {},
    addEgg(k) { data.eggs = data.eggs || {}; data.eggs[k] = (data.eggs[k] || 0) + 1; save(); },
    // Поводок и компас (1.3.9): статы надетой вещи этого вида (или нули).
    slotStats(type) { const it = Gear.equipped(api.gear()).find((x) => x.type === type); return it ? it.stats : {}; },
    // Компас: каждое очко Хитрости добавляет 1% к шансу яйца.
    rollEgg(monsterId, rand = Math.random) { const k = I_PT.eggFrom(monsterId); if (k && rand() < I_PT.EGG_DROP + 0.01 * (api.slotStats('compass').cunning || 0)) { api.addEgg(k); return k; } return null; },
    incubator: () => data.incubator || null,
    startHatch(k, tier) {
      if (data.incubator || !((data.eggs || {})[k] > 0)) return false;
      const c = I_PT.hatchCost(tier); if (!api.spend(c)) return false;
      data.eggs[k]--; data.incubator = { egg: k, left: I_PT.HATCH_BATTLES }; save(); return true;
    },
    // Вылупившийся питомец заменяет прирученного.
    collectHatch(tier) {
      const inc = data.incubator; if (!inc || inc.left > 0) return null;
      api.stashPet(); data.pet = I_PT.makePet(I_PT.EGGS[inc.egg].species, tier, Math.random); data.incubator = null; data.petChoice = 'tamed'; api.noteMaster('hatch', 1); api.chron('pet', I_PT.petDisplayName(data.pet.speciesId)); save(); return data.pet;
    },
    // Приручает вид (заменяет текущего питомца, если был). Возвращает false, если условия ещё не выполнены.
    tame(id, tier) {
      if (!api.canTame(id)) return false;
      api.stashPet(); data.pet = I_PT.makePet(id, tier, Math.random);
      api.chron('pet', I_PT.petDisplayName(id));
      data.petChoice = 'tamed';
      save();
      return true;
    },
    // Питомец проиграл бой вместе с героем — теряет 1 прочность (см. pets.js: loseDurability).
    petLoseDurability() { const p = api.pet(); if (p) { I_PT.loseDurability(p); save(); } },
    // 2.4.4: настроение питомца 0..4 — растёт от побед рядом с героем, падает от поражений
    petMood(delta) { const p = api.pet(); if (!p) return null; p.mood = Math.max(0, Math.min(4, (p.mood == null ? 2 : p.mood) + (delta || 0))); if (delta) save(); return p.mood; },
    repairPet() { const p = api.pet(); if (p) { I_PT.repair(p); save(); } },

    /* ---------- 1.6.6: прочность вещей и «бой идёт» ---------- */
    // Поражение: все надетые вещи (кроме сумки) теряют n пунктов; дошедшая до 0 снимается. Возвращает { worn, broken: [имена] }.
    wearLoss(n = 1) { const out = wearItems(n); save(); return out; },
    // Починка pts пунктов (без аргумента — всех недостающих). cost — цена со скидкой Кузницы, которую уже посчитал экран (по умолчанию базовая).
    repairItem(uid, pts, cost) {
      const e = data.items.find((i) => i.uid === uid); if (!e) return false;
      const d = Gear.durOf(e), miss = d.max - d.cur; if (miss <= 0) return false;
      const n = pts === undefined ? miss : Math.max(0, Math.min(miss, Math.floor(pts))); if (n <= 0) return false;
      const price = cost !== undefined ? cost : Gear.repairCost(e, n);
      if (!api.spend(price)) return false;
      const now = d.cur + n;
      if (now >= d.max) delete e.dur; else e.dur = now;
      save();
      return true;
    },
    // Бой начинается / сделан первый ход / бой кончился. Нужно, чтобы закрытие вкладки посреди боя не обходило износ.
    battleStart(o = {}) { data.battle = o.recordEligible ? { moved: false, recordEligible: true } : { moved: false }; save(); },
    notePersonalBattle(info) { if (typeof PersonalRecords === 'undefined' || !data.battle || !data.battle.recordEligible) return []; const keys=PersonalRecords.record(data,info); data.battle.recordEligible=false; save(); return keys; },
    battleMoved() { if (data.battle && !data.battle.moved) { data.battle.moved = true; save(); } },
    // result: 'win' — отметка снимается; 'loss' и 'flee' (сдача; до первого хода — просто уход) — износ 1.
    battleEnd(result, o = {}) {
      const b = data.battle; if (!b) return null;
      data.battle = null;
      if (result === 'flee' && b.moved && b.recordEligible && typeof PersonalRecords !== 'undefined') PersonalRecords.breakStreak(data);
      const lost = !o.noWear && (result === 'loss' || (result === 'flee' && b.moved));   // o.noWear: бой турнира — свои вещи не участвуют
      const r = lost ? api.wearLoss(1) : (save(), null);
      return r;
    },

    // Лавка. 1.6.5: ассортимент — постоянный каталог по комплектам (см. Screens: shop), случайная витрина `data.shop` больше не показывается и
    // после боя не обновляется; shop()/refreshShop()/removeFromShop() оставлены для старых тестов и инструментов и для чтения старых сохранений.
    shop() { if (!data.shop) { data.shop = makeShop(); save(); } return data.shop; },
    refreshShop() { data.shop = makeShop(); save(); },
    removeFromShop(uid) { if (data.shop) data.shop.stock = data.shop.stock.filter((e) => e.uid !== uid); save(); },
    // Высший цвет вещей, доступный в Лавке сейчас (цвет вашего уровня); раньше он запоминался вместе с витриной при её обновлении после боя.
    shopTop() { return Hero.tierFor(Hero.levelOf(data.xp).level); },
    // 1.6.5: итоговые характеристики героя для заданного снаряжения (так же, как на экране персонажа, без эликсиров): вещи и комплекты, народ, руны, медали.
    // Нужно примерке в Лавке и Кузнице: «было → станет» считается одной и той же формулой.
    totalStats(gear) {
      const lv = Hero.levelOf(data.xp).level;
      return Gear.combine(Gear.combine(Gear.combine(Gear.statsFor(gear, lv), Factions.statsAt(data.faction || 'dwarf', Hero.tierFloat(lv))), Runes.bonusForGear(gear)), api.medalsBonus ? api.medalsBonus() : {});
    },
    battlePreview() {
      const lv = api.level(), mult = data.testX10 ? 10 : 1;
      return Combat.heroPreview(Hero.baseHp(lv), Hero.dmgMult(lv), api.totalStats(api.gear()), mult);
    },
    // Калибровка только прогноза для обычных встреч на карте. Не влияет на бой.
    // Независимые выборки: docs/solo-audit-292.md. Особые встречи сохраняют прежнюю оценку.
    dangerPreview(mon, species, ordinary = false) {
      const p = Combat.winChance(api.battlePreview(), mon, species);
      if (!ordinary || data.testX10) return p;
      const z = Math.log(Math.max(0.0001, p) / Math.max(0.0001, 1 - p));
      return 1 / (1 + Math.exp(-(-0.12994 + 0.84962 * z)));
    },

    // Перенос сохранения: выгрузка в файл и загрузка обратно (например, на другом устройстве или в другом браузере).
    exportSave() { return JSON.stringify(data, null, 2); },
    backupSave(kind) {
      const suffix = kind === 'reset' ? '-before-reset' : kind === 'previous' ? '-before-import' : kind === 'original' ? '-bak' : null;
      if (!suffix || sandboxed || stale) return null;
      try { return localStorage.getItem(KEY + suffix); } catch (e) { return null; }
    },
    restorePreviousSave() {
      if (!storageOk || sandboxed || stale) return false;
      const json = api.backupSave('previous');
      return !!json && api.importSave(json, true);
    },
    // json — текст файла сохранения. Возвращает true при успехе, false — если файл не похож на сохранение
    // «Хрупкого мира» (сохранение не трогается). Недостающие поля достраиваются значениями нового профиля.
    importSave(json, requireBackup = false) {
      let parsed;
      try { parsed = JSON.parse(json); } catch (e) { return false; }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
      if (typeof parsed.coins !== 'number' || !Array.isArray(parsed.items) || typeof parsed.loadout !== 'object') return false;
      parsed = sanitize(parsed);
      const prev = data, prevFixes = lastFixes, prevInterrupted = interrupted;
      const rollback = () => { data = prev; lastFixes = prevFixes; interrupted = prevInterrupted; };
      const notes = [];
      try { data = migrate(parsed, notes); settle(); lastFixes.unshift(...notes); }
      catch (e) { rollback(); return false; }        // 1.6.5: файл, который не удалось привести в порядок, не портит текущее сохранение
      // Отдельный снимок предыдущего героя перед успешным импортом; не заменяет копию повреждённого файла.
      if (!sandboxed && !stale) {
        try { localStorage.setItem(KEY + '-before-import', JSON.stringify(prev)); }
        catch (e) { if (requireBackup) { rollback(); return false; } }
      }
      if (!save() && requireBackup) {
        rollback();
        try { localStorage.setItem(KEY + '-before-import', json); } catch (e) { /* исходная копия остаётся в памяти до выхода */ }
        return false;
      }
      return true;
    },
  };
  return api;
})();

/* ---------- общие кусочки интерфейса ---------- */

// Экранирование текста от игрока (ник) перед вставкой в innerHTML.
const escText = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Цвет уровня для обводок и свечения (у обсидиана — светлый отблеск, чтобы было видно на тёмном).
const tierColor = (t) => Tiers.get(t).edge;

// Сила вещей бывает дробной (десятые): запятая в русском, точка в английском
const num1 = (x) => String(Math.round(x * 10) / 10).replace('.', (typeof I18N !== 'undefined' && I18N.lang === 'en') ? '.' : ',');
const fmtStat = (k, v) => ({
  pet: _t("Усиление питомца"),
  power: _t("+{0} Сила", [Math.round(v)]), health: _t("+{0} Здоровье", [v]), defense: _t("+{0} Броня", [v]),
  initiative: _t("+{0}% Проворство", [v]), ricochet: _t("+{0}% Рикошет", [v]), block: _t("+{0}% Блок", [v]), fury: _t("+{0}% Ярость", [v]),
  cunning: _t("+{0}% Хитрость", [v]), venom: _t("+{0}% Отрава", [v]), leech: _t("+{0}% Шанс регенерации", [v]), leechPower: _t("+{0}% Сила регенерации", [v]),
}[k]);
// Общая иллюстрация характеристики: те же изображения, что в карточке героя.
const uiStatIcon = (key, cls = 'ui-stat-icon') => typeof Art !== 'undefined' && Art.has('ui/stat-' + key) ? `<img class="${cls}" src="${Art.url('ui/stat-' + key)}" alt="" draggable="false">` : '';
const uiStatUnit = (key) => ['power','health','defense'].includes(key) ? '' : '%';
const uiStatDelta = (key, delta) => (delta > 0 ? '+' : '−') + num1(Math.abs(delta)) + uiStatUnit(key);
const fmtBonus = (b) => Object.entries(b).map(([k, v]) => fmtStat(k, v)).join(', ');
const statChips = (stats) => Object.entries(stats).map(([k, v]) => `<span class="chip">${fmtStat(k, v)}</span>`).join('');
// Цвет 1–10 показывается как уровень на единой шкале с героем: цвет N — уровни N·10−9…N·10; существо начинает с низа диапазона и растёт внутри цвета.
const lvl2 = (n) => (n < 10 ? '0' + n : String(n));   // «Ур.01»…«Ур.99»; сотый уровень — единственный трёхзначный (исключение)
const tierChip = (t, grow = 0, lvl = 0) => {   // 2.4.0: разметка в коде, в переводе только текст
  const T = Tiers.get(t), n = lvl > 0 ? lvl : lvl2(t * 10 - 9 + grow);
  let cmp = '';
  if (lvl > 0) { const D = Balance.mobLevels.dot, d = lvl - (typeof Profile !== 'undefined' && Profile.level ? Profile.level() : lvl); cmp = d <= D.weak ? 'weak' : d >= D.deadly ? 'deadly' : d >= D.hard ? 'hard' : 'even'; }
  const title = grow > 0 ? _t("Базовый уровень {0}, окреп на {1}", [t * 10 - 9, grow]) : _t("Цвет {0}: силой как герои {1}–{2} уровня", [t, t * 10 - 9, t * 10]);
  return `<span class="tier-chip" data-tier="${t}" data-cmp="${cmp}" style="--t:${T.color};--ti:${T.ink}" title="${title}">${_t("Ур.{0}", [n])} <span class="tc-name">${T.name}</span></span>`;
};
// Вещь: «Ур.31 Зелёный» — с какого уровня героя её можно надеть (Hero.itemLevel).
const itemChip = (t) => { const L = Hero.itemLevel(t); return _t("<span class=\"tier-chip\" data-tier=\"{0}\" style=\"--t:{1};--ti:{2}\" title=\"{5}\">Ур.{3} {4}</span>", [t, Tiers.get(t).color, Tiers.get(t).ink, lvl2(L), `<span class="tc-name">${Tiers.get(t).name}</span>`, _t("Надеть можно с {0}-го уровня героя", [L])]); };
// Питомцы и места — просто номер цвета 1–10.
const colorChip = (t) => _t("<span class=\"tier-chip\" data-tier=\"{0}\" style=\"--t:{1};--ti:{2}\" title=\"{5}\">Цвет {3} {4}</span>", [t, Tiers.get(t).color, Tiers.get(t).ink, t, `<span class="tc-name">${Tiers.get(t).name}</span>`, _t("Цвет {0} из 10", [t])]);

// Карточка предмета: иконка со свечением цвета уровня, название, характеристики и произвольная нижняя строка.
// Если у предмета есть uid (это экземпляр игрока/противника, не абстрактный образец из энциклопедии),
// в правом верхнем углу карточки при наведении появляется значок «i» — открывает подробности (см. ItemInfo).
function itemCard(it, foot = '', actions = '', cls = '') {
  const set = it.set ? `<span class="tag" style="--c:${Gear.SETS[it.set].color}">${Gear.SETS[it.set].name}</span>` : '';
  const hands = it.type === 'weapon2' ? _t("<span class=\"tag hand\">2 руки</span>") : it.type === 'weapon1' ? _t("<span class=\"tag hand\">1 рука</span>") : '';
  const runeBadge = (it.runes || []).filter((id) => id && Runes.CATALOG[id])
    .map((id) => Runes.icon(id, 'rune-badge')).join('');
  const product = cls === 'shop-product' || cls === 'sale-product';
  const infoId = it.uid || `base:${it.id}:${it.tier}`;
  const details = product ? ` role="button" tabindex="0" data-info-item="${escText(infoId)}" title="${_t("Подробнее")}" aria-label="${_t("Подробнее")}: ${escText(it.name)}"` : '';
  const info = product ? '' : _t("<span role=\"button\" tabindex=\"0\" class=\"card-info\" data-info-item=\"{0}\" title=\"Карточка предмета\" aria-label=\"Карточка предмета\">i</span>", [escText(infoId)]);
  const favorite = it.uid && Profile.isFavorite(it.uid) ? '<span class="item-favorite-mark" title="' + _t("Защищено от продажи") + '">★</span>' : '';
  const durTag = it.uid && it.dur < it.maxDur ? `<span class="tag dur ${it.broken ? 'broken' : it.dur / it.maxDur <= 0.1 ? 'low' : ''}">${it.broken ? _t("Сломано") : _t("Прочность {0}/{1}", [it.dur, it.maxDur])}</span>` : '';
  return `<div class="card r-${it.rarity} ${cls}" data-tier="${it.tier}" style="--t:${tierColor(it.tier)}">
    <span class="icon-wrap"${details}>${itemIcon(it.type, '', it.id)}${runeBadge}${favorite}</span>
    <div class="card-body"><span class="item-title">${it.name} ${itemChip(it.tier)} ${set}${hands}${durTag}</span>
      <span class="chips">${statChips(it.stats)}</span>${foot ? `<span class="item-foot">${foot}</span>` : ''}</div>
    ${actions ? `<div class="card-act">${actions}</div>` : ''}${info}</div>`;
}

// 2.3.6: название цвета — в своём <span class="tc-name"> вместе с разделителем, чтобы на телефоне всё спрятать разом
// (цвет и так виден по обводке карточки/значка), не оставляя висящую точку «·».
const resLabel = (kind, tier) => `${Bestiary.RESOURCES[kind].name}<span class="tc-name"> · ${Tiers.get(tier).name}</span>`;

/* ---------- всплывающие подробности о предмете (значок «i» на карточке) + вставка рун ---------- */

/* 1.6.0: карточка ресурса — с кого падает, для чего нужен. Открывается из добычи боя, приза билета и ячеек сумки. */
const ResInfo = (() => {
  let pop = null, curTier = 1;
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nameOf = (k) => (typeof Elixirs !== 'undefined' && Elixirs.KINDS[k]) ? Elixirs.KINDS[k].name : ((Gear.CONSUMABLES[k] || {}).name || k);
  function open(kind, tier) {
    const R = Bestiary.RESOURCES[kind]; if (!R) return;
    tier = Number(tier) || 1; curTier = tier;
    const usage = kind === "honey" ? _t("Ингредиент для Алхимика. Сам по себе мёд не лечит. Из него можно изготовить Эликсир жизни для восстановления здоровья или Настой стойкости, который увеличивает запас здоровья до конца боя либо блокирует следующий удар.") : "";
    if (!pop || !pop.isConnected) { pop = document.createElement('div'); pop.className = 'modal-back item-info-back resource-info-back'; pop.addEventListener('click', (e) => { if (e.target === pop || e.target.closest('[data-rc]')) { close(); return; }
      const lk = e.target.closest('[data-lk]');
      if (lk) { e.preventDefault(); const k = lk.dataset.lk, box = pop.querySelector('.res-tip'); if (!box) return;
        const same = box.dataset.k === k && !box.hidden; box.dataset.k = k; box.hidden = same;
        if (!same) { const K = typeof Elixirs !== 'undefined' && Elixirs.KINDS[k]; box.innerHTML = `<b>${esc(nameOf(k))}</b><br>${esc(K ? Elixirs.describe(k, curTier) : ((Gear.CONSUMABLES[k] || {}).desc || ''))}`; } } }); document.body.appendChild(pop); }
    pop.innerHTML = `<div class="modal icard-modal res-card" role="dialog" aria-label="${esc(R.name)}" style="--t:${Tiers.get(tier).color};${typeof Art !== 'undefined' && Art.has('ui/parchment') ? `--parch:url('${new URL(Art.url('ui/parchment'), location.href).href}')` : ''}"><div class="loot-card"><span class="lc-ico">${MonsterArt.resIcon(kind, tier)}</span><b>${esc(R.name)} (${esc(Tiers.get(tier).name)})</b>
      ${usage ? `<p class="resource-use">${esc(usage)}</p>` : ""}
      <p><span class="hint">${_t("Цена в Лавке:")}</span> ${MonsterArt.moneyHtml(Bestiary.resPrice(kind, tier))}</p><p class="res-tip" hidden></p></div>
      <div class="reset"><button type="button" class="primary" data-rc="1">${_t("Закрыть")}</button></div></div>`;
    pop.querySelector('[data-rc]').focus({preventScroll:true});
  }
  function close() { if (pop) { pop.remove(); pop = null; } }
  return { open, close };
})();

const ItemInfo = (() => {
  let pop = null, uid = null;

  function findOwner(id) {
    // Предмет может принадлежать игроку или быть снаряжением текущего противника в бою.
    const mine = Profile.item(id);
    if (mine) return { entry: mine, owner: 'left' };
    if (typeof fighters !== 'undefined' && fighters.right && fighters.right.gear) {
      for (const s of Gear.SLOTS) {
        const e = fighters.right.gear[s];
        if (e && typeof e === 'object' && e.uid === id) return { entry: e, owner: 'right' };
      }
    }
    return null;
  }

  // 1.3.2: карточка предмета — развёрнутый свиток пергамента (замысел оформления). Крупный рисунок со свечением цвета уровня, бейджи редкости и уровня, строка типа
  // и набора, требование уровня и фракции, характеристики с пояснением и сравнением с надетой вещью, бонусы набора,
  // руны, цена и действия (в оружейной — надеть / снять). Открывается значком «i» на любой карточке вещи:
  // у вещей игрока и противника — по uid, у образцов Лавки, Кузницы и Библиотеки — по «id:цвет» (base).
  const STAT_HELP = {
    power: _t("прибавляется к каждому удару"), health: _t("к максимуму здоровья"), defense: _t("вычитается из каждого удара"),
 initiative: _t("шанс ходить первым"),
    ricochet: _t("шанс отразить удар в нападающего"), block: _t("шанс полностью отбить удар"),
    fury: _t("шанс нанести двойной урон"), cunning: _t("шанс забрать половину магических камней врага"), venom: _t("шанс, что удар отравит врага: он теряет ХП несколько ходов"),
    leech: _t("шанс, что удар вернёт вам часть нанесённого урона здоровьем"), leechPower: _t("какая доля нанесённого урона возвращается здоровьем"),
  };
  const STAT_SCALE = { power: 30, health: 30, defense: 20, initiative: 15, ricochet: 12, block: 15, fury: 15, cunning: 12, venom: 12, leech: 12, leechPower: 12 };
  const STAT_ORDER = ['power', 'health', 'defense', 'block', 'initiative', 'ricochet', 'fury', 'cunning', 'venom', 'leech', 'leechPower'];
  const SET_LORE = {
    crown: _t("Знамёна Вольных городов: сталь, позолота и синяя эмаль."), rune: _t("Кованое железо подгорных кланов; руны тлеют, как угли горна."),
    grove: _t("Кора, листья и серебряная нить Лесных домов — лёгкое, как утро."), scale: _t("Панцири, кости и болотный яд племён Чешуи."),
    guard: _t("Тяжёлая броня городской стражи: держать удар и стоять до конца."), berserk: _t("Для тех, кто бьёт первым и не считает ран."),
    mage: _t("Ткань и камни, послушные магии Грани."), wanderer: _t("Дорожное снаряжение: всего понемногу, ничего лишнего."),
    swift: _t("Лёгкая крылатая броня: быстрый защитник, который уходит от ударов."), archer: _t("Зелёная кожа и перья: хитрость, меткость и быстрые руки."),
    moon: _t("Лёгкий комплект из лунного камня: инициатива и хитрость. Делается только в Кузнице из селенита и флюорита глубин."), granite: _t("Тяжёлый комплект из гранита и слюды: броня, блок и жизнь. Делается только в Кузнице из минералов подземелья."),
    ancient: _t("Панцирь и рога древнего зверя: толстая шкура, много жизни и брони."), tracker: _t("Снаряжение охотника: чутьё, выносливость и верный питомец."),
    hammer: _t("Грубая кованая сталь: весь бонус в урон и ярость."), bastion: _t("Тяжёлые шипастые плиты: непробиваемый блок и отражение ударов."),
    legend: _t("Тёмное золото и руны, выдаётся стражами подземелий."),
    sea: _t("Редкий набор побережья: его носили команды пропавших кораблей."),
  };
  const slotFor = (it) => (it.type === 'weapon1' || it.type === 'weapon2' ? 'main' : it.type === 'shield' ? 'off' : it.type);

  let base = null;     // { id, tier } — образец без хозяина

  function render() {
    if (!pop) return;
    let entry, owner;
    if (base) { entry = { id: base.id, tier: base.tier }; owner = 'none'; }
    else {
      const found = findOwner(uid);
      if (!found) return close();
      ({ entry, owner } = found);
    }
    const it = Gear.item(entry);
    if (!it) return close();
    const mine = owner === 'left';
    const T = Tiers.get(it.tier);
    const setInfo = it.set && Gear.SETS[it.set];
    const worn = mine ? Profile.equippedUid(uid) : owner === 'right' ? Gear.SLOTS.find((s) => fighters.right.gear[s] && fighters.right.gear[s].uid === uid) : null;
    const locked = worn && typeof canEditGear === 'function' && !canEditGear();
    const level = Profile.level ? Profile.level() : 1;
    const fac = Profile.data.faction;
    const lowLv = !Hero.canWear(it.wt, level);
    const alien = it.faction && it.faction !== fac;

    // Сравнение с тем, что сейчас надето на герое в этой ячейке (для вещей не на герое).
    const gear = Profile.gear();
    const slot = worn || slotFor(it);
    const cur = !worn && owner !== 'right' && gear[slot] ? Gear.item(gear[slot]) : null;
    const keys = STAT_ORDER.filter((k) => (it.stats[k] || 0) || (cur && cur.stats[k]));
    const stats = keys.map((k) => {
      const v = it.stats[k] || 0, d = cur ? v - (cur.stats[k] || 0) : 0;
      const delta = cur && d ? `<span class="ic-d ${d > 0 ? 'up' : 'down'}">${uiStatDelta(k,d)}</span>` : '';
      const pct = Math.min(100, Math.round(v / STAT_SCALE[k] * 100));
      const help = k === 'defense' && v ? _t("вычитается из каждого удара") + ": " + Combat.armorAt(v) : STAT_HELP[k];
      return `<li class="ic-stat s-${k} ${v ? '' : 'zero'}" title="${String(help).replace(/"/g, '&quot;')}">${uiStatIcon(k,'stat-ic')}<span class="ic-sv">${v ? fmtStat(k, v) : _t("{0}: нет", [Gear.STAT_NAMES[k]])}</span>${delta}
        <i class="ic-bar"><b style="width:${pct}%"></b></i><small>${help}</small></li>`;
    }).join('');

    // Набор: сколько надето у героя и какие бонусы горят.
    let setBlock = '';
    if (setInfo) {
      const prog = mine || owner === 'none' ? Gear.setProgress(gear).find((p) => p.id === it.set) : null;
      const have = prog ? prog.count : 0;
      const total = Gear.setMaxPieces(it.set);
      const rows = Object.entries(setInfo.bonuses).map(([need, b]) => `<li class="${have >= Number(need) ? 'on' : ''}"><b>${need}</b><span>${fmtBonus(b)}</span></li>`).join('');
      setBlock = _t("<section class=\"ic-set\" style=\"--s:{0}\"><h3>Набор «{1}» <span>{2} / {3} надето</span></h3>\n        {4}<ul>{5}</ul></section>", [setInfo.color, setInfo.name, have, total, SET_LORE[it.set] ? `<p class="ic-lore">${SET_LORE[it.set]}</p>` : '', rows]);
    }

    let runeBlock = '';
    if (mine && Runes.socketsFor(it) === 0) {
      runeBlock = `<section class="ic-runes ic-locked"><p class="hint">🔒 ${_t("Руны — с 3-го цвета (жёлтого)")}</p></section>`;   // 2.0.5
    } else if (mine) {
      const sockets = Runes.socketsFor(it);
      const bag = Profile.data.runeBag || {};
      const owned = Runes.ORDER.filter((id) => bag[id] > 0 && Runes.allows(entry, id)), mightHeld = ['rune-might', 'rune-might2'].some((id) => !Runes.allows(entry, id) && bag[id] > 0);
      const heroRank = Runes.clampRank(Hero.tierFor(Profile.level()));
      const upPrice = (rk) => Math.round(140 * Tiers.PRICE_MULT[heroRank - 1] * Factions.perk(Profile.data.faction, 'shop'));
      const slots = Array.from({ length: sockets }, (_, k) => {
        const runeId = entry.runes && entry.runes[k];
        const r = runeId && Runes.CATALOG[runeId];
        if (r) {
          const rk = Runes.rankOf(entry, k), old = Runes.improves(runeId, rk, heroRank);
          return `<div class="ic-socket full ic-rune-card" style="--r:${r.color}">${Runes.icon(runeId, 'rune-badge')}<span><b>${r.name}</b><small class="ic-rune-compare">${uiStatIcon(r.stat)}<strong>${Runes.descAt(runeId, rk)}</strong>${old ? `<i aria-hidden="true">→</i><strong class="ic-rune-next">${Runes.descAt(runeId, heroRank)}</strong>` : ''}</small></span>`
            + (old ? `<button type="button" data-rune-up="${k}" ${locked || Profile.data.coins < upPrice() ? 'disabled' : ''}>${_t("Обновить")} · ${MonsterArt.moneyHtml(upPrice())}</button>` : '')
            + `<button type="button" data-rune-remove="${k}" ${locked ? 'disabled' : ''}>${_t("Извлечь")}</button></div>`;
        }
        return `<div class="ic-socket ic-rune-card"><i class="ic-hole"></i><span><b>${_t("Место для руны свободно")}</b>${owned.length ? `<small>${owned.map((id) => `<button type="button" class="itembtn-inline" data-rune-insert="${id}" data-rune-slot="${k}" ${locked ? 'disabled' : ''}>${Runes.icon(id, 'rune-dot')} ${Runes.CATALOG[id].name} × ${bag[id]} (${Runes.descAt(id, heroRank)})</button>`).join(' ')}</small>` : `<small>${_t("Руны продаются в Мастерской художника.")}</small>`}</span></div>`;
      }).join('');
      runeBlock = `<section class="ic-runes"><h3>${_t("Руны")} · ${Runes.ORDER.length ? sockets + '/' + Runes.socketsFor({ tier: 10 }) : ''}</h3>${slots}${mightHeld ? `<p class="hint">${_t("Руна мощи — только в одноручное оружие, двойная руна мощи — только в двуручное.")}</p>` : ''}${locked ? `<p class="hint warn">${_t("Руну можно менять до первого хода боя или после его окончания.")}</p>` : ''}</section>`;
    } else if (entry.runes && entry.runes.length) {
      runeBlock = _t("<section class=\"ic-runes\"><h3>Руны</h3>{0}</section>", [entry.runes.filter((id) => Runes.CATALOG[id]).map((id) => `<div class="ic-socket full">${Runes.icon(id, 'rune-badge')}<span><b>${Runes.CATALOG[id].name}</b><small>${Runes.descAt(id, Runes.rankOf(entry, (entry.runes || []).indexOf(id)))}</small></span></div>`).join('')]);
    }

    // 2.0.7: гнёзда самоцветов (отдельно от рун и огранки): гнездо появляется после «Пробить гнездо», на вещи их 2 (третье — за заслуги)
    {
      const gl = Stones.gemList(entry), maxH = Stones.maxHoles(Profile.data.thirdGem);
      const dot = (c) => `<i class="gem-dot" style="background:${Stones.HEX[c - 1]}"></i>`;
      const bon = (c) => fmtBonus(Stones.gemBonus(c));
      if (mine) {
        const S = Profile.stones(), dc = Stones.drillCost(it.tier || 1), fc = Stones.fixCost(it.tier || 1), rs = Profile.gemStack(it.tier || 1);
        const own = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((c) => S.bag[c] > 0);
        const rows = gl.map((c, k) => c
          ? `<div class="ic-socket full">${dot(c)}<span><b>${Stones.name(c)}</b><small>${bon(c)}</small></span><button type="button" data-gem="remove" data-gem-slot="${k}" ${locked ? 'disabled' : ''}>${_t("Извлечь")}</button></div>`
          : `<div class="ic-socket"><i class="ic-hole"></i><span><b>${_t("Гнездо пустое")}</b>${own.length ? `<small>${_t("Крепление смолой: {0} × {1}{2}", [Bestiary.RESOURCES.resin.name.toLowerCase(), fc.resin, rs ? '' : _t(" — смолы не хватает")])}<br>${own.map((g) => `<button type="button" class="itembtn-inline" data-gem-insert="${g}" data-gem-slot="${k}" ${locked || !rs ? 'disabled' : ''}>${dot(g)} ${Stones.name(g)}: ${bon(g)}</button>`).join(' ')}</small>` : `<small>${_t("Нет самоцветов: их роняют стражи подземелья и скорпионы.")}</small>`}</span></div>`).join('');
        const drill = gl.length < maxH
          ? _t("<p class=\"hint\">Пробейте в вещи гнездо: нужен пробойник × {0} (есть {1}). Самоцвет в гнезде крепится смолой. Пробойник продаёт Журавль-художник.</p><div class=\"reset\"><button type=\"button\" data-gem=\"drill\" {2}>Пробить гнездо</button></div>", [dc.punch, S.punch, S.punch >= dc.punch && !locked ? '' : 'disabled'])
          : `<p class="hint">${Profile.data.thirdGem ? _t("Все три гнезда пробиты.") : _t("Два гнезда пробиты. Третье открывается за особые заслуги.")}</p>`;
        runeBlock += `<section class="ic-runes ic-gem"><h3>${_t("Гнёзда самоцветов")} · ${gl.length}/${maxH}</h3>${rows}${drill}${locked ? `<p class="hint warn">${_t("Снаряжение можно менять до первого хода в бою.")}</p>` : ''}</section>`;
      } else if (gl.length) {
        runeBlock += `<section class="ic-runes ic-gem"><h3>${_t("Гнёзда самоцветов")}</h3>${gl.map((c) => `<div class="ic-socket ${c ? 'full' : ''}">${c ? `${dot(c)}<span><b>${Stones.name(c)}</b><small>${bon(c)}</small></span>` : `<i class="ic-hole"></i><span><b>${_t("Гнездо пустое")}</b></span>`}</div>`).join('')}</section>`;
      }
    }


    const reqs = [
      _t("<li class=\"{0}\">{1} Уровень героя {2}+</li>", [lowLv ? 'bad' : 'ok', lowLv ? '🔒' : '✓', Hero.itemLevel(it.wt)]),
      it.faction ? _t("<li class=\"{0}\">{1} Только {2} · {3}</li>", [alien ? 'bad' : 'ok', alien ? '✗' : '✓', Factions.get(it.faction).name.toLowerCase(), Factions.get(it.faction).people]) : _t("<li class=\"ok\">✓ Любая фракция</li>"),
      `<li>${it.type === 'weapon2' ? _t("Занимает обе руки") : it.type === 'weapon1' ? _t("Одна рука: правая или левая") : _t("Ячейка: {0}", [Gear.SLOT_NAMES[slotFor(it)]])}</li>`,
    ].join('');

    const inArmory = typeof Inventory !== 'undefined' && Inventory.inArmory;
    let act = '';
    if (mine && (inArmory || (!worn && Inventory.fieldAllowed() && Profile.item(uid)))) act = worn
      ? _t("<button type=\"button\" data-ic=\"unequip\" data-slot-name=\"{0}\" {1}>Снять в ячейку хранения</button>", [worn, locked ? 'disabled' : ''])
      : _t("<button type=\"button\" class=\"primary\" data-ic=\"equip\" {0}>Надеть{1}</button>", [lowLv || alien ? 'disabled' : '', cur ? _t(" вместо «{0}»", [cur.name]) : '']);
    const durNote = (mine && it.dur < it.maxDur) ? ` <span class="ic-cmp">${it.broken ? _t("Сломано") : _t("Прочность {0}/{1}", [it.dur, it.maxDur])}</span>` : '';   // 1.6.6
    const status = (worn ? `<span class="ic-worn">${owner === 'right' ? _t("На противнике") : _t("Надето")}: ${Gear.SLOT_NAMES[worn]}</span>`
      : cur ? _t("<span class=\"ic-cmp\">Сравнение с надетым: <b>{0}</b></span>", [cur.name]) : '') + durNote;

    if (mine && !worn && it.stats ) {       // 2.4.1: главное одной строкой — лучше или хуже надетого по Силе
      try { const sl = it.type === 'weapon2' || it.type === 'weapon1' ? 'main' : it.type === 'shield' ? 'off' : it.type, cur = Profile.data.loadout[sl] && Profile.item(Profile.data.loadout[sl]), d = Math.round(it.stats.power || 0) - (cur ? Math.round((Gear.item(cur).stats || {}).power || 0) : 0);
        runeBlock = `<div class="ic-verdict ${d > 0 ? 'up' : d < 0 ? 'down' : 'same'}">${d > 0 ? '▲ ' + _t("Сильнее надетого: +{0} Силы", [d]) : d < 0 ? '▼ ' + _t("Слабее надетого: {0} Силы", [d]) : '＝ ' + _t("Как надетое по Силе")}</div>` + runeBlock; } catch (e) { /* подсказка необязательна */ }
    }
    if (mine && Profile.canUndoGear(uid)) runeBlock += `<div class="ic-undo"><button type="button" data-gem="undo">${_t("Отменить последнее изменение (1 мин)")}</button></div>`;
    pop.innerHTML = _t("<div class=\"modal icard-modal\" role=\"dialog\" aria-label=\"Карточка предмета: {0}\">\n      <div class=\"scroll\"{1}><i class=\"roll\" aria-hidden=\"true\"></i>\n      <article class=\"icard r-{2}\" data-tier=\"{3}\" style=\"--t:{4};--tc:{5};--s:{6}\">\n        <button type=\"button\" class=\"ic-close\" data-act=\"close\" aria-label=\"Закрыть\">✕</button>\n        <div class=\"ic-head\">\n          <div class=\"ic-art\"><span class=\"ic-rar\">{7}</span>{8}\n            <div class=\"ic-pic\">{9}</div>\n            {10}</div>\n          <div class=\"ic-title\"><h2>{11}</h2>\n            <p class=\"ic-type\">{12}{13}</p>\n            {14}\n            <ul class=\"ic-req\">{15}</ul>\n            <div class=\"ic-nums\"><span><small>Очки снаряжения</small><b>{16}</b></span><span><small>Цена в Лавке</small><b>{17}</b></span><span><small>Продать</small><b>{18}</b></span></div>\n          </div>\n        </div>\n        <div class=\"ic-body\">\n          <section class=\"ic-stats\"><h3>Характеристики</h3><ul>{19}</ul></section>\n          {20}{21}\n        </div>\n        {22}\n      </article><i class=\"roll\" aria-hidden=\"true\"></i></div></div>", [it.name, typeof Art !== 'undefined' && Art.has('ui/parchment') ? ` style="--paper:url('${new URL(Art.url('ui/parchment'), location.href).href}');${cardArtVars()}"` : '', it.rarity, it.tier, tierColor(it.tier), T.color, setInfo ? setInfo.color : Gear.NEUTRAL_COLOR, Gear.RARITY_NAMES[it.rarity], itemChip(it.tier), itemIcon(it.type, '', it.id), it.perk ? _t("<span class=\"ic-perk\">Особый приём</span>") : '', it.name, Gear.TYPE_NAMES[it.type], setInfo ? ` · <b style="color:${setInfo.color}">«${setInfo.name}»</b>` : _t(" · без набора"), status, reqs, it.cost, MonsterArt.moneyHtml(it.price), MonsterArt.moneyHtml(Gear.sellValue(Math.round(it.price * Gear.wearFactor(entry)), it.tier)), stats, setBlock, runeBlock, act ? `<footer class="ic-act">${act}</footer>` : '']);
    // При выключенных очках оставляем в карточке только покупную и продажную цены.
    if (!Hero.pointsOn()) { const points = pop.querySelector('.ic-nums > span:first-child'); if (points) points.remove(); }
    if (mine && uid && Profile.item(uid)) {
      const f = document.createElement('button'); f.type = 'button'; f.className = 'ic-favorite';
      const on = Profile.isFavorite(uid); f.dataset.ic = 'favorite'; f.setAttribute('aria-pressed', String(on));
      f.textContent = on ? '★ ' + _t("Защищено от продажи") : '☆ ' + _t("В избранное");
      pop.querySelector('.ic-title').append(f);
      const names=Profile.presetNamesFor(uid); if(names.length){const note=document.createElement('small'); note.className='ic-preset-note'; note.textContent=_t("В сохранённых комплектах: {0}",[names.join(', ')]); pop.querySelector('.ic-title').append(note);}
    }
    // Сравнение с надетой вещью — сразу под названием: что изменится, если надеть
    if (cur) {
      const diffs = STAT_ORDER.map((k) => [k, (it.stats[k] || 0) - (cur.stats[k] || 0)]).filter(([, d]) => d);
      const nums = pop.querySelector('.ic-nums');
      if (nums) {
        const sum = document.createElement('div'); sum.className = 'ic-sum';
        sum.innerHTML = diffs.length
          ? diffs.map(([k, d]) => `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲ +' : '▼ −'}${Math.abs(d)} ${Gear.STAT_NAMES[k]}</span>`).join('')
          : `<span>${_t("Без отличий от надетого")}</span>`;
        nums.insertAdjacentElement('beforebegin', sum);
      }
    }
    // Бонусы набора свёрнуты: раскрываются по нажатию на заголовок (у надетых вещей — открыты)
    const setEl = pop.querySelector('.ic-set');
    if (setEl) {
      setEl.classList.toggle('collapsed', !worn);
      setEl.querySelector('h3').addEventListener('click', () => setEl.classList.toggle('collapsed'));
    }
  }

  function open(id) {
    uid = id; base = null;
    if (typeof id === 'string' && id.startsWith('base:')) { const [, bid, t] = id.split(':'); base = { id: bid, tier: Number(t) || 1 }; uid = null; }
    if (!pop) {
      pop = document.createElement('div');
      pop.className = 'modal-back item-info-back';
      pop.addEventListener('click', onClick);
      document.body.appendChild(pop);
    }
    render();
  }
  function close() { if (pop) { pop.remove(); pop = null; } uid = null; }
  function onClick(e) {
    if (e.target === pop) return close();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.act === 'close') return close();
    if (b.dataset.ic === 'favorite') {
      Profile.toggleFavorite(uid);
      if (typeof Inventory !== 'undefined' && Inventory.isOpen) Inventory.refresh();
      if (typeof Screens !== 'undefined' && Screens.isOpen) Screens.refresh();
      return render();
    }
    if (b.dataset.ic === 'equip') { const err = Inventory.equipUid(uid); if (err) { b.textContent = err; b.disabled = true; return; } return render(); }
    if (b.dataset.ic === 'unequip') { Inventory.unequipSlot(b.dataset.slotName); return render(); }
    if (b.dataset.gem === 'undo') { if (Profile.undoGear(uid) && typeof onGearChanged === 'function') onGearChanged(); return render(); }
    if (b.dataset.gem === 'drill' || b.dataset.gem === 'remove' || b.dataset.gemInsert || b.dataset.runeInsert) Profile.snapGear(uid);
    if (b.dataset.gem === 'drill') { const r = Profile.drillItem(uid); if (r.ok && typeof onGearChanged === 'function') onGearChanged(); return render(); }
    if (b.dataset.gem === 'remove') { if (Profile.removeGem(uid, Number(b.dataset.gemSlot) || 0) && typeof onGearChanged === 'function') onGearChanged(); return render(); }
    if (b.dataset.gemInsert) { if (Profile.insertGem(uid, Number(b.dataset.gemInsert), Number(b.dataset.gemSlot)) && typeof onGearChanged === 'function') onGearChanged(); return render(); }
    if (b.dataset.runeInsert) {
      const entry = Profile.item(uid);
      if (!entry) return;
      const bag = Profile.data.runeBag || (Profile.data.runeBag = {});
      const id = b.dataset.runeInsert, slot = Number(b.dataset.runeSlot) || 0;
      if (!(bag[id] > 0)) return;
      const prev = entry.runes && entry.runes[slot];
      if (prev && Runes.CATALOG[prev]) { bag[prev] = (bag[prev] || 0) + 1; }   // прежняя руна на этом месте — обратно в запас
      Runes.insert(entry, id, slot, Hero.tierFor(Profile.level()));
      bag[id]--;
      if (!bag[id]) delete bag[id];
      Profile.save(); Profile.noteMaster('rune', 1);
      if (typeof onGearChanged === 'function') onGearChanged();
      return render();
    }
    if (b.dataset.runeUp !== undefined) {
      const entry = Profile.item(uid), slot = Number(b.dataset.runeUp) || 0, rk = Runes.clampRank(Hero.tierFor(Profile.level()));
      if (!entry || !entry.runes || !Runes.improves(entry.runes[slot], Runes.rankOf(entry, slot), rk)) return;
      const price = Math.round(140 * Tiers.PRICE_MULT[rk - 1] * Factions.perk(Profile.data.faction, 'shop'));
      if (!Profile.spend(price)) return;
      Runes.upgrade(entry, slot, rk); Profile.save(); Profile.noteMaster('rune', 1);
      if (typeof onGearChanged === 'function') onGearChanged();
      return render();
    }
    if (b.dataset.runeRemove !== undefined) {
      const entry = Profile.item(uid);
      const slot = Number(b.dataset.runeRemove) || 0;
      const runeId = entry && entry.runes && entry.runes[slot];
      if (!runeId) return;
      const bag = Profile.data.runeBag || (Profile.data.runeBag = {});
      bag[runeId] = (bag[runeId] || 0) + 1;
      Runes.remove(entry, slot);
      Profile.save();
      if (typeof onGearChanged === 'function') onGearChanged();
      return render();
    }
  }
  return { open, close };
})();

// Изображение в Лавке или значок «i» в других окнах открывает подробности, не задевая клик по самой карточке/кнопке вокруг неё
// (карточки часто вложены в свою собственную кнопку выбора — см. itembtn в Inventory/Screens), поэтому
// слушаем клик на фазе погружения (capture) и останавливаем его раньше, чем он дойдёт до внешней кнопки.
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-info-item]');
    if (!b) return;
    e.stopPropagation();
    e.preventDefault();
    ItemInfo.open(b.dataset.infoItem);
  }, true);
  // значок — <span role="button"> (кнопка внутри кнопки ломает разметку окон), поэтому Enter/пробел вручную
  document.addEventListener('keydown', (e) => {
    const b = e.target.closest && e.target.closest('[data-info-item]');
    if (!b || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault(); e.stopPropagation();
    ItemInfo.open(b.dataset.infoItem);
  }, true);
}

/* ---------- окно «Ранец и экипировка» ---------- */

const Inventory = (() => {
  let root = null;
  let tab = 'left';          // чьё снаряжение смотрим: 'left' (игрок) или 'right' (противник)
  let sel = 'main';          // выбранная ячейка
  let toast = '';
  let resetArmed = false;
  // 1.3.0: armory — окно открыто в Вашем доме (оружейная: сундук с вещами, кладовая, смена снаряжения);
  // иначе это сумка в дороге: только эликсиры, расходники и боеприпасы, снаряжение посмотреть, но не сменить.
  let armory = false, field = false;
  let bagTab = 'elix';       // 1.5.7: подвкладки сумки: elix (эликсиры) | res (ресурсы)
  let invTab = 'hero';       // вкладки окна на телефоне: hero | gear | pack (на широком экране показано всё сразу)

  function open(which = 'left', opts = {}) {
    armory = !!opts.armory; field = armory && !!opts.field;
    tab = which;
    sel = which === 'left' ? null : 'main'; invTab = opts.section === 'gear' ? 'gear' : 'hero';
    pick = null;
    toast = '';
    resetArmed = false;
    if (!root) {
      root = document.createElement('div');
      root.className = 'modal-back';
      root.addEventListener('click', onClick);
      BagDrag.attach(root, () => render());
      document.body.appendChild(root);
      document.addEventListener('keydown', onKey);
      ModalFocus.open(root);
    }
    render();
  }

  function close() {
    statBase = null;                                  // 1.8.4: подсветка изменений живёт, пока открыта карточка героя
    if (root) { ModalFocus.close(root); root.remove(); root = null; }
    document.removeEventListener('keydown', onKey);
  }
  const onKey = (e) => { if (e.key === 'Escape') close(); };

  let statBase = null;       // характеристики героя на момент открытия карточки (для зелёного/красного)
  // 1.6.0: рядом с каждой характеристикой — во что она превращается на деле (числа для героя этого уровня; who — боец-противник)
  function statsBlock(stats, who) {
    const dmg = who ? who.dmg : Hero.dmgMult(Profile.level()), base = who ? who.base : Hero.baseHp(Profile.level());
    const stone = dmg * Balance.damage.stone, N = Gear.STAT_NAMES;
    const nth = (p) => Math.max(1, Math.round(100 / p));
    const fmt1 = (x) => String(Math.round(x));   // 2.0.5: Сила — целая
    // 1.8.4: что изменилось с момента открытия карточки — плюс зелёным, минус красным (пока карточка не закрыта)
    if (!who && !statBase) statBase = { ...stats };
    const delta = (k) => (who || !statBase) ? 0 : (stats[k] || 0) - (statBase[k] || 0);
    const row = (name, big, small, k) => { if (k && Gear.CAPS && Gear.CAPS[k] && (stats[k] || 0) >= Gear.CAPS[k]) small += ' · ' + _t("предел достигнут"); const d = k ? delta(k) : 0; const cls=d>0?' stat-up':d<0?' stat-down':'';const key='ui/stat-'+k, icon=typeof Art!=='undefined'&&Art.has(key)?`<img class="fighter-stat-icon" src="${Art.url(key)}" alt="" draggable="false">`:'<span class="fighter-stat-icon stat-fallback">◆</span>'; return `<article class="fighter-stat${!(stats[k]>0)?' neutral':''}">${icon}<span class="fighter-stat-name">${name}</span><b class="fighter-stat-value${cls}">${big}${d?` <i>(${d>0?'+':'−'}${Math.abs(d)})</i>`:''}</b><small>${small}</small></article>`; };
    const arm = Combat.armorAt(stats.defense), cap = '';
    return `<div class="stat-list fighter-info-grid">${[
      row(N.power, `+${fmt1(stats.power + Combat.levelPower(dmg))}`, (!who && stats.power > 0 ? _t("к каждому удару: +{0} (с Силой уровня +{1})", [fmt1(stats.power + Combat.levelPower(dmg)), fmt1(Combat.levelPower(dmg))]) : _t("к каждому удару: +{0}", [fmt1(stats.power + Combat.levelPower(dmg))])), 'power'),
      row(N.health, `${base + stats.health}`, (!who && stats.health > 0 ? _t("ХП всего: {0} (без вещей {1})", [base + stats.health, base]) : _t("ХП всего: {0}", [base + stats.health])), 'health'),
      row(N.defense, String(arm), _t("вычитается из каждого удара; не меньше 20% удара"), 'defense'),
      row(N.initiative, `+${stats.initiative}%`, _t("шанс первого хода"), 'initiative'),
      row(N.ricochet, `${stats.ricochet}%`, stats.ricochet > 0 ? _t("с вероятностью {0}% удар отлетает в нападающего", [stats.ricochet]) : _t("удар отлетает в нападающего: пока нет"), 'ricochet'),
      row(N.block, `${stats.block}%`, stats.block > 0 ? _t("с вероятностью {0}% удар блокируется полностью", [stats.block]) : _t("полный блок удара: пока нет"), 'block'),
      row(N.fury, `${stats.fury}%`, stats.fury > 0 ? _t("с вероятностью {0}% удар наносит двойной урон", [stats.fury]) : _t("двойной урон: пока нет"), 'fury'),
      row(N.cunning, `${stats.cunning || 0}%`, stats.cunning > 0 ? _t("с вероятностью {0}% за ход отнимает половину магических камней противника", [stats.cunning]) : _t("кража магических камней противника: пока нет"), 'cunning'),
    ].concat([row(N.leech, `${stats.leech || 0}%`, _t("с вероятностью {0}% удар лечит", [stats.leech || 0]), 'leech'), row(N.leechPower, `${stats.leechPower || 0}%`, _t("от нанесённого урона возвращается здоровьем"), 'leechPower')]).concat([row(N.venom, `${stats.venom || 0}%`, _t("с вероятностью {0}% удар отравляет цель", [stats.venom || 0]), 'venom')]).join('')}</div>`;
  }

  // Уровень, опыт, ХП и урон героя.
  function spellPicker(lv) {
    if (typeof MAGICS === 'undefined') return '';
    const pool = Profile.spellPool(), cur = Profile.spellLoadout(), slots = Hero.spellSlots(lv.level);
    const chips = pool.filter((k) => MAGICS[k]).map((k) => { const ico = typeof spellIconHtml === 'function' ? spellIconHtml(k) : (MAGICS[k].icon ? MAGICS[k].icon() : ''); return `<button type="button" class="sp-chip${cur.includes(k) ? ' on' : ''}" data-spell="${k}" aria-pressed="${cur.includes(k)}" title="${String(MAGICS[k].tip || '').replace(/"/g, '&quot;')}">${ico}<span>${MAGICS[k].name}</span></button>`; }).join('');
    const guide = pool.filter(k => MAGICS[k]).map(k => {
      const cost = Combat.spellCost({buffs: []}, k);
      const info = _t("{0}: {1} (по {2} каждого вида)", [MAGICS[k].name, MAGICS[k].tip, _nn(cost, 'камень', 'камня', 'камней')]);
      return `<p>${info}</p>`;
    }).join('');
    const help = guide ? `<details class="spell-guide"><summary>${_t("Характеристики и магия")}</summary>${guide}</details>` : '';
    return _t("<div class=\"spell-pick\"><b>Магии в бою: {0} / {1}</b><div class=\"sp-chips\">{2}</div><small>Нажмите, чтобы взять магию в бой или убрать её. Менять можно вне боя. Новые магии открываются с новым цветом.</small></div>", [cur.length, slots, chips]) + help;
  }
  function talentPicker(lv) {
    const t = Profile.data.talents || {}, left = Talents.left(t, lv.level), cost = Talents.respecCost(lv.level);
    const branch = (b) => `<div class="tal-branch"><b>${b.name}</b>${b.list.map((id) => {
      const r = t[id] || 0;
      return `<button type="button" class="tal${r ? ' on' : ''}" data-talent="${id}" ${left > 0 && r < Talents.RANK_MAX ? '' : 'disabled'} title="${_t("+{0} за ступень", [Talents.PER[id]])}">${Talents.NAMES[id]} <small>${r}/${Talents.RANK_MAX}</small></button>`;
    }).join('')}</div>`;
    return _t("<div class=\"talent-pick\"><b>Таланты: свободных очков {0}</b> <small>(очко за каждые {1 уровень|уровня|уровней})</small><div class=\"tal-branches\">{2}</div><button type=\"button\" data-act=\"talreset\" {3}>Сбросить таланты — {4}</button></div>", [left, Talents.EVERY, Talents.TREE.map(branch).join(''), Talents.spent(t) ? '' : 'disabled', MonsterArt.moneyHtml(cost)]);
  }
  function heroLine(lv, stats) {
    const pct = lv.need === Infinity ? 100 : Math.round(lv.into / lv.need * 100);
    return _t("<div class=\"hero-level\"><b>Уровень {0}</b><span>{1}</span>\n      <div class=\"xpbar\"><i style=\"width:{2}%\"></i></div>\n      <small>ХП {3} · Сила уровня +{4} · вещи до цвета «{5}»</small></div>", [lv.level, lv.need === Infinity ? _t("максимальный") : _t("опыт {0} / {1}", [lv.into, lv.need]), pct, Hero.baseHp(lv.level) + stats.health, Math.round(Hero.levelPower(lv.level) * 10) / 10, Tiers.get(Hero.tierFor(lv.level)).name]).replace('class="xpbar"', `class="xpbar" style="--xp:${Tiers.get(Hero.tierFor(lv.level)).color}" title="${Profile.xpTip(lv)}"`) + spellPicker(lv) + talentPicker(lv);
  }

  function render() {
    if (!root) return;
    if (tab === 'left') return renderMine();
    renderEnemy();
  }

  function renderEnemy() {
    const mine = tab === 'left';
    const monsterId = fighters.right.monsterId;
    const dragon = monsterId === 'dragon';
    const showGear = mine || dragon;           // у остальных существ снаряжения нет
    const gear = mine ? Profile.gear() : fighters.right.gear;
    const fac = Factions.get(Profile.data.faction) || Factions.get('dwarf');
    const lv = Profile.levelInfo();
    const stats = mine ? Gear.combine(Gear.combine(Gear.statsFor(gear, lv.level), Factions.statsAt(Profile.data.faction || 'dwarf', Hero.tierFloat(lv.level))), Runes.bonusForGear(gear)) : fighters.right.stats;
    const used = Gear.totalCost(gear);
    const budget = mine ? Profile.budget() : fighters.right.gearBudget;
    const editable = mine && canEditGear();
    const mainItem = Gear.item(gear.main);
    const twoHand = mainItem && mainItem.type === 'weapon2';

    const slots = Gear.SLOTS.map((s) => {
      const it = Gear.item(gear[s]);
      const blocked = s === 'off' && twoHand;
      return `<button type="button" class="slot ${sel === s ? 'sel' : ''} ${it ? 'filled' : ''}" data-slot="${s}"
          ${it ? `style="--c:${tierColor(it.tier)}"` : ''}>
        ${it ? itemIcon(it.type, '', it.id) : slotIcon(s)}
        <span class="slot-name">${Gear.SLOT_NAMES[s]}</span>
        <span class="slot-item">${it ? it.name : blocked ? _t("Занято двуручным") : _t("Пусто")}</span></button>`;
    }).join('');

    let list = '';
    if (mine) {
      const own = Profile.data.items.filter((e) => Gear.fits(sel, Gear.item(e).type))
        .map((e) => Gear.item(e))
        .sort((a, b) => b.tier - a.tier || a.name.localeCompare(b.name));
      list = own.map((it) => {
        const worn = Profile.equippedUid(it.uid);
        const on = Profile.data.loadout[sel] === it.uid;
        const alien = it.faction && it.faction !== Profile.data.faction;
        const low = !Hero.canWear(it.wt, lv.level);
        const foot = Hero.noPts(_t("{0} · {1} оч.{2}{3}{4}", [Gear.RARITY_NAMES[it.rarity], it.cost, worn && !on ? _t(" · надет: {0}", [Gear.SLOT_NAMES[worn]]) : '', alien ? _t(" · только для фракции «{0}»", [Factions.get(it.faction).name]) : '', low ? _t(" · <b class=\"warn\">с {0}-го уровня</b>", [Hero.itemLevel(it.tier)]) : '']));
        return `<button type="button" class="itembtn ${on ? 'on' : ''}" data-item="${it.uid}" ${editable ? '' : 'disabled'}>${itemCard(it, foot)}</button>`;
      }).join('') || _t("<p class=\"hint\">Нет подходящих вещей. Их можно купить в Лавке, создать в Кузнице или получить после боя.</p>");
    }

    const sets = Gear.setProgress(gear).map((p) => _t("\n      <div class=\"set\" style=\"--c:{0}\"><b>Набор «{1}» {2}/{3}</b>\n        {4}\n        {5}\n      </div>", [p.color, p.name, p.count, p.total, p.active.map((a) => _t("<div class=\"on\">{0} шт.: {1}</div>", [a.need, fmtBonus(a.bonus)])).join(''), p.next.slice(0, 1).map((a) => _t("<div class=\"off\">ещё до {0} шт.: {1}</div>", [a.need, fmtBonus(a.bonus)])).join('')])).join('') || _t("<p class=\"hint\">Наборов нет: собирайте предметы одного набора — они усиливают друг друга.</p>");

    const bag = mine ? Profile.data.backpack : fighters.right.bag;
    const bagHtml = Gear.heldCons(bag).map(([k, c]) => `
      <div class="bag-row">${itemIcon(k)}<span><b>${c.name}</b> × ${bag[k]}<br><small>${c.desc}</small></span></div>`).join('') || _t("<p class=\"hint\">Расходников нет.</p>");   // 2.4.8: только то, что есть в наличии
    const resHtml = mine ? (Profile.resList().map((r) => `<div class="bag-row">${MonsterArt.resIcon(r.kind, r.tier)}<span><b>${resLabel(r.kind, r.tier)}</b> × ${r.n}</span></div>`).join('') || _t("<p class=\"hint\">Ресурсов пока нет: они выпадают из монстров.</p>")) : '';

    const pct = budget ? Math.min(100, Math.round(used / budget * 100)) : 0;
    const enemyName = (Bestiary.MONSTERS[monsterId] || {}).name || fighters.right.name || '—';   // у Бобра-учителя записи в бестиарии нет
    let left = '';
    if (dragon && !mine && typeof Art !== 'undefined' && Art.has('monsters/dragon-body')) left = `<div class="figure-box"><img class="dragon-pic" src="${Art.url('monsters/dragon-body')}" alt=""></div>`;   // 1.7.6: портрет дракона целиком
    else if (dragon || mine) left = `<div class="figure-box">${Figures.figure(mine ? Factions.heroKind(Profile.data.faction || 'dwarf', Profile.data.gender) : 'dragon', gear)}</div>`;
    else left = `<div class="figure-box monster-box">${MonsterArt.bust(monsterId, fighters.right.tier)}</div>`;

    root.innerHTML = _t("\n      <div class=\"modal\" role=\"dialog\" aria-label=\"Ранец и экипировка\">\n        <header>\n          <h2>Ранец и экипировка</h2>\n          <span class=\"wallet-head\">{0}</span>\n          {1}\n          <button type=\"button\" class=\"close\" data-act=\"close\">Закрыть</button>\n        </header>\n        <div class=\"tabs\">\n          <button type=\"button\" class=\"{2}\" data-tab=\"left\">{3}</button>\n          <button type=\"button\" class=\"{4}\" data-tab=\"right\">Противник: {5}</button>\n        </div>\n        <div class=\"gear-layout\">\n          <section class=\"gear-left\">\n            {6}\n            {7}\n            {8}\n          </section>\n          <section class=\"gear-right\">\n            {9}\n            {10}\n            {11}\n            <div class=\"gear-toast\">{12}</div>\n            {13}\n            {14}\n            <h3>Ранец</h3>{15}\n            {16}\n            {17}\n          </section>\n        </div>\n      </div>", [MonsterArt.moneyHtml(Profile.data.coins), mine ? _t("<button type=\"button\" class=\"valor-link\" data-act=\"valor\">Стена доблести</button>") : '', mine ? 'on' : '', Profile.data.name ? escText(Profile.data.name) : fac.name + ': ' + Factions.heroTitle(Profile.data.faction || 'dwarf', Profile.data.gender), mine ? '' : 'on', enemyName, left, mine ? heroLine(lv, stats) : '', statsBlock(stats, mine ? undefined : fighters.right), showGear && Hero.pointsOn() ? _t("<div class=\"budget\"><div class=\"budget-bar\"><i style=\"width:{0}%\" class=\"{1}\"></i></div>\n              <span>Очки снаряжения: <b>{2}</b> / {3}{4}</span></div>", [pct, used > budget ? 'over' : '', used, budget, mine ? _t(" (растут с уровнем)") : '']) : '', mine && !editable ? _t("<p class=\"hint warn\">Менять снаряжение можно до первого хода боя или после его окончания.</p>") : '', showGear ? `<div class="slots">${slots}</div>` : _t("<p class=\"hint\">{0}<br>У этого существа нет снаряжения — только врождённые способности (слева).</p>", [((Bestiary.MONSTERS[monsterId] || {}).desc || '')]), toast, mine ? _t("<h3>{0}: ваши вещи</h3><div class=\"item-list\">{1}</div>", [Gear.SLOT_NAMES[sel], list]) : '', showGear ? _t("<h3>Наборы</h3>{0}", [sets]) : '', bagHtml, mine ? _t("<h3>Ресурсы</h3>{0}", [resHtml]) : '', mine ? `<div class="reset"><button type="button" data-act="reset">${resetArmed ? _t("Точно сбросить? Нажмите ещё раз") : _t("Сбросить весь прогресс")}</button></div>` : '']);
  }


  /* ---------- «Мой дом»: герой в полный рост, вокруг надетые вещи; справа — сумка ---------- */
  // Ячейки вокруг фигуры: слева голова/грудь/наручи, справа амулет/поножи, внизу — правая рука, спец. снаряд
  // (пока в разработке, пустой) и левая рука. Двуручное оружие занимает обе руки.
  let pick = null;            // uid выбранной вещи в сумке
  // 2.2.9: нижний ряд карточки героя — четыре равные ячейки с подписью под каждой (вместо пустых промежутков)
  const handCell = (slotHtml, s) => `<div class="hand-cell" data-hand="${s}">${slotHtml}<i class="hand-cap">${Gear.SLOT_NAMES[s]}</i></div>`;
  function dollSlot(gear, s, editable) {
    const it = Gear.item(gear[s]);
    const main = Gear.item(gear.main);
    const twoHand = s === 'off' && main && main.type === 'weapon2';
    const shown = twoHand ? main : it;
    const name = shown ? shown.name : _t("Пусто");
    // 1.3.6: в ячейке только рисунок вещи по центру; название — всплывающая подсказка; уровень — свечением цвета
    return `<button type="button" class="dslot ${sel === s ? 'sel' : ''} ${shown ? 'filled' : ''} ${twoHand ? 'twohand' : ''}" data-slot="${s}"
        ${shown ? `style="--c:${tierColor(shown.tier)}"` : ''} aria-label="${Gear.SLOT_NAMES[s]}: ${name}"
        title="${Gear.SLOT_NAMES[s]}: ${name}${shown ? ` · ${Tiers.get(shown.tier).name}` : ''}${twoHand ? _t(" (двуручное — занимает обе руки)") : ''}">
      ${shown ? itemIcon(shown.type, '', shown.id) : slotIcon(s)}</button>`;
  }
  // Куда надевать вещь: двуручное — в правую руку; одноручное — в выбранную руку, иначе в свободную; щит — в левую.
  function targetSlot(gear, it, auto = false) {
    if (it.type === 'weapon2') return 'main';
    if (it.type === 'shield') return 'off';
    if (it.type === 'weapon1') {
      if (!auto && (sel === 'main' || sel === 'off')) return sel;
      const main = Gear.item(gear.main);
      if (!gear.main) return 'main';
      if (!gear.off && !(main && main.type === 'weapon2')) return 'off';
      return 'main';
    }
    return it.type;
  }
  /* 1.3.1: ячейки хранения оружейной. Profile.data.stash — массив uid по ячейкам (null — пусто); снятая вещь
     встаёт в первую свободную ячейку, надетая освобождает свою. Вещь без места (добыча, покупка) — тоже в первую свободную. */
  const STASH_MIN = 30, STASH_ROW = 6, STASH_MAX_ROWS = 10;
  // 1.3.2: ячейки можно докупать рядами по 6 (Profile.data.stashRows — сколько рядов куплено). Цена растёт с каждым рядом.
  const stashCap = () => STASH_MIN + STASH_ROW * (Profile.data.stashRows || 0);
  const rowPrice = (k = Profile.data.stashRows || 0) => 300 + 300 * k + 100 * k * k;
  function stashLayout() {
    const d = Profile.data;
    const loose = new Set(d.items.filter((e) => !Profile.equippedUid(e.uid)).map((e) => e.uid));
    let st = Array.isArray(d.stash) ? d.stash.map((u) => (u && loose.has(u) ? u : null)) : [];
    const placed = new Set(st.filter(Boolean));
    for (const u of loose) if (!placed.has(u)) { const k = st.indexOf(null); if (k >= 0) st[k] = u; else st.push(u); }
    // Ячеек столько, сколько куплено; если вещей больше (добыча при полном сундуке) — лишние лежат «сверх места»,
    // ничего не пропадает, но окно просит докупить ячейки или продать лишнее.
    while (st.length > stashCap() && st[st.length - 1] === null) st.pop();
    while (st.length < stashCap()) st.push(null);
    d.stash = st;
    return st;
  }
  // Снять вещь из ячейки героя в сундук (в первую свободную ячейку хранения).
  function toStash(slot) {
    const uid = Profile.data.loadout[slot];
    if (!uid) return false;
    Profile.data.loadout[slot] = null;
    const st = stashLayout();
    if (!st.includes(uid)) { const k = st.indexOf(null); if (k >= 0) st[k] = uid; else st.push(uid); }
    Profile.save();
    return true;
  }
  // Надеть вещь из ячейки хранения k: место выбирается само; снятая взамен вещь встаёт на её место в сундуке.
  function fromStash(k, preferredSlot = null) {
    const st = stashLayout(), uid = st[k], entry = uid && Profile.item(uid);
    if (!entry) return _t("Ячейка пуста");
    const gear = Profile.gear(), it = Gear.item(entry), slot = preferredSlot || targetSlot(gear, it, true);
    const check = Gear.canEquip(gear, entry, slot, Profile.data.faction, Profile.level());
    if (!check.ok) return check.reason;
    const next = Gear.equip(gear, entry, slot);
    if (Gear.totalCost(next) > Profile.budget()) return _t("Не хватает очков снаряжения: нужно {0}, лимит {1}", [Gear.totalCost(next), Profile.budget()]);
    const load = Profile.data.loadout, prev = load[slot], prevOff = (slot === 'main' && it.type === 'weapon2') ? load.off : null;
    load[slot] = uid;
    if (gear.off && !next.off) load.off = null;
    st[k] = prev || null;                               // снятая вещь — на место надетой
    if (prevOff && prevOff !== prev) { const j = st.indexOf(null); if (j >= 0) st[j] = prevOff; else st.push(prevOff); }
    Profile.save();
    return null;
  }

  function gearEstimate(gear) {
    return `<details class="gear-estimate"><summary>${_t("Мощь снаряжения")} · ${GearValue.equipped(gear)}</summary>
      ${_t("Приблизительная оценка характеристик на вашем уровне с учётом комплектов и рун. Не учитывает особые приёмы оружия и питомцев.")}
    </details>`;
  }
  function renderMine() {
    const gear = Profile.gear();
    const lv = Profile.levelInfo();
    const stats0 = Gear.combine(Gear.combine(Gear.combine(Gear.statsFor(gear, lv.level), Factions.statsAt(Profile.data.faction || 'dwarf', Hero.tierFloat(lv.level))), Runes.bonusForGear(gear)), Profile.medalsBonus ? Profile.medalsBonus() : {});
    const stats = Gear.combine(stats0, (typeof inBattle !== 'undefined' && inBattle && fighters.left.elx) ? Elixirs.bonusStats(fighters.left.elx) : {});   // эликсиры, выпитые в этом бою
    const used = Gear.totalCost(gear), budget = Profile.budget();
    const editable = armory && canEditGear();
    const fac = Factions.get(Profile.data.faction) || Factions.get('dwarf');
    const pct = budget ? Math.min(100, Math.round(used / budget * 100)) : 0;
    const ak = Profile.shotKind(), AM = Ammo.CATALOG[ak], an = Profile.ammo(ak);

    const heroName = (typeof Profile.data.name === 'string' && Profile.data.name && escText(Profile.heroName())) || Factions.heroTitle(Profile.data.faction || 'dwarf', Profile.data.gender);
    const doll = _t("<div class=\"doll\">\n      <div class=\"df-cap\"><b>{0}</b><span>Уровень {1}</span></div>\n      <div class=\"doll-frame{4}\">\n        <div class=\"df-col l\">{5}</div>\n        <div class=\"doll-fig\">{6}</div>\n        <div class=\"df-col r\">{7}</div>\n        <div class=\"df-hands\">{8}\n          {9}\n          {10}</div>\n      </div>\n    </div>", [heroName + Profile.favBadges(), lv.level, used, budget, typeof Art !== 'undefined' && Art.has('ui/hero-panel-5') ? ' p5' : '', ['head', 'shoulders', 'chest', 'arms', 'leash'].map((s) => dollSlot(gear, s, editable)).join(''), Figures.figure(Factions.heroKind(Profile.data.faction || 'dwarf', Profile.data.gender), gear), ['amulet', 'gloves', 'legs', 'bag', 'compass'].map((s) => dollSlot(gear, s, editable)).join(''), handCell(dollSlot(gear, 'main', editable), 'main'), handCell(dollSlot(gear, 'ranged', editable).replace('</button>', `<b class="ammo-n" title="${AM.name} × ${an}">${an}</b></button>`), 'ranged'), handCell(dollSlot(gear, 'off', editable), 'off') + handCell(dollSlot(gear, 'belt', editable).replace('class="dslot ', 'class="dslot beltslot '), 'belt')]);

    // Подробности: выбранная вещь из сумки (надеть) или надетая в выбранной ячейке (снять).
    let detail = '';
    const pickEntry = pick && Profile.item(pick);
    if (false && pickEntry && !Profile.equippedUid(pick)) {
      const it = Gear.item(pickEntry);
      const slot = targetSlot(gear, it);
      const check = Gear.canEquip(gear, pickEntry, slot, Profile.data.faction, lv.level);
      const next = check.ok ? Gear.equip(gear, pickEntry, slot) : gear;
      const over = check.ok && Gear.totalCost(next) > budget;
      const why = !check.ok ? check.reason : over ? _t("Не хватает очков снаряжения: нужно {0}, лимит {1}", [Gear.totalCost(next), budget]) : '';
      detail = _t("<div class=\"pick-detail\">{0}\n        <div class=\"pick-act\">{1}\n          <button type=\"button\" class=\"primary\" data-equip=\"{2}\" data-to=\"{3}\" {4}>Надеть</button>\n          <button type=\"button\" data-act=\"unpick\">Отмена</button></div></div>", [itemCard(it, _t("{0} · {1} · {2} оч. · место: {3}", [Gear.RARITY_NAMES[it.rarity], Gear.TYPE_NAMES[it.type], it.cost, Gear.SLOT_NAMES[slot]])), why ? `<p class="hint warn">${why}</p>` : '', pick, slot, why || !editable ? 'disabled' : '']);
    } else if (sel && gear[sel] && Gear.item(gear[sel])) {
      const it = Gear.item(gear[sel]);
      detail = `<div class="pick-detail">${itemCard(it, Hero.noPts(_t("Надето: {0} · {1} оч.", [Gear.SLOT_NAMES[sel], it.cost])))}
        <div class="pick-act">${armory ? _t("<button type=\"button\" data-unequip=\"{0}\" {1}>Снять в сундук</button>", [sel, editable ? '' : 'disabled']) : _t("<p class=\"hint\">Снять или сменить — в оружейной вашего дома.</p>")}</div></div>`;
    }

    const stash = stashLayout();
    const tiles = stash.map((uid, k) => {
      const e = uid && Profile.item(uid), it = e && Gear.item(e);
      const over = k >= stashCap() ? ' over' : '';
      if (!it) return `<div class="stash-cell empty${over}" aria-hidden="true"></div>`;
      const low = !Hero.canWear(it.wt, lv.level);
      const alien = it.faction && it.faction !== Profile.data.faction;
      return _t("<button type=\"button\" class=\"stash-cell btile{0} {1}\" data-stash=\"{2}\" style=\"--c:{3}\"\n          title=\"{4} · {5} · {6} · {7} оч.{8}{9} — нажмите, чтобы надеть\">\n        {10}{11}</button>", [over + (Profile.recentItems().includes(uid) ? ' field-new' : ''), low || alien ? 'nofit' : '', k, tierColor(it.tier), it.name, Tiers.get(it.tier).name, Gear.TYPE_NAMES[it.type], it.cost, low ? _t(" · с {0}-го уровня", [Hero.itemLevel(it.tier)]) : '', alien ? _t(" · чужая фракция") : '', itemIcon(it.type, '', it.id), low ? '<b class="lock">🔒</b>' : '']);
    }).join('');

    const bag = Profile.data.backpack || {};
    const ammoRow = Ammo.stocks((x) => Ammo.parse(x).kind === ak ? Profile.ammo(x) : 0).concat(Profile.ammo(ak) > 0 ? [] : [ak]).map((x) => { const V = Ammo.parse(x).variant; return _t("<div class=\"bag-row\">{0}<span><b>{1}</b> × {2}<br><small>{3} Выстрел хода не тратит, один за ход.</small></span></div>", [Ammo.icon(x), Ammo.stockName(x), Profile.ammo(x), AM.desc + (V ? ' ' + Ammo.VDESC[V] : '')]); }).join('');
    const cons = Gear.heldCons(bag)
      .map(([k, c]) => `<div class="bag-row" data-bkey="c:${k}">${itemIcon(k)}<span><b>${c.name}</b> × ${bag[k]}<br><small>${c.desc}</small></span></div>`).join('')
      || _t("<p class=\"hint\">Эликсиров и расходников нет.</p>");
    const exAct = (typeof inBattle !== 'undefined' && inBattle && fighters.left.elx) || {};
    const exActive = Object.entries(exAct).filter(([, a]) => a && a.left > 0)
      .map(([k, a]) => _t("<div class=\"bag-row\">{0}<span><b>{1}</b> · ещё {2}<br><small>{3}</small></span></div>", [Elixirs.icon(k, a.tier), Elixirs.KINDS[k].name, _nn(a.left, 'ход', 'хода', 'ходов'), Elixirs.describe(k, a.tier)])).join('');
    // 1.6.0: эликсир пьётся только в бою (до первого хода); на карте — лишь те, у кого прямо указано KINDS[вид].mapOk
    const canDrink = (kind, tier) => (typeof inBattle !== 'undefined' && inBattle && typeof elxWhy === 'function' && !elxWhy(kind, tier));
    const exBag = Profile.elixirBag().map((e) => {
      const key=e.kind+':'+e.tier;
      const action=typeof inBattle !== 'undefined' && inBattle ? `<button type="button" data-drink="${key}" ${canDrink(e.kind,e.tier)?'':'disabled'}>${_t("Выпить")}</button>`:'';
      return `<div class="bag-row bag-elixir-row" data-bkey="${key}" style="--bag-tier:${tierColor(e.tier)}">${Elixirs.icon(e.kind,e.tier)}<span><b>${Elixirs.KINDS[e.kind].name}</b> · ${_t("цвет «{0}» × {1}",[Tiers.get(e.tier).name,e.n])}<br><small>${Elixirs.describe(e.kind,e.tier)}</small></span>${action}</div>`;
    }).join('');
    const runeBag = Profile.data.runeBag || {};
    const runes = (typeof Runes !== 'undefined' ? Runes.ORDER : []).filter((id) => runeBag[id] > 0)
      .map((id) => `<div class="bag-row">${Runes.icon(id, 'rune-dot')}<span><b>${Runes.CATALOG[id].name}</b> × ${runeBag[id]}<br><small>${Runes.CATALOG[id].desc}</small></span></div>`).join('');
    const res = Profile.resList().map((r) => `<div class="bag-row bag-resource-row" data-bkey="r:${r.kind}:${r.tier}" style="--bag-tier:${tierColor(r.tier)}">${MonsterArt.resIcon(r.kind, r.tier)}<span><b>${resLabel(r.kind, r.tier)}</b></span><b class="bag-resource-count">× ${r.n}</b></div>`).join('')
      || _t("<p class=\"hint\">Ресурсов пока нет: они выпадают из монстров.</p>");
    // 1.5.7: сумка — две подвкладки с ячейками (эликсиры и расходники / ресурсы); под ячейками — список с описаниями
    const inB = typeof inBattle !== 'undefined' && inBattle;
    const tabsBattle = inB ? `<div class="tabs"><button type="button" class="on" data-tab="left">${Profile.data.name ? escText(Profile.data.name) : fac.name + ': ' + Factions.heroTitle(Profile.data.faction || 'dwarf', Profile.data.gender)}</button>${_t("<button type=\"button\" data-tab=\"right\">Противник: {0}</button>", [Bestiary.MONSTERS[fighters.right.monsterId] ? Bestiary.MONSTERS[fighters.right.monsterId].name : '—'])}</div>` : '';
    const BAG_ROW = 6, BAG_MIN = 12;
    const bagGrid = (cells) => {
      const total = Math.max(BAG_MIN, Math.ceil(cells.length / BAG_ROW) * BAG_ROW);
      let h = '';
      for (let i = 0; i < total; i++) {
        const c = cells[i];
        h += c ? `<button type="button" class="stash-cell btile bag-cell${c.key.startsWith('r:') ? '' : ' drag-cell'}" data-bcell="${c.key}" style="--c:${c.color}" aria-label="${String(c.title).replace(/<[^>]*>/g, '').replace(/"/g, '&quot;')}" title="${String(c.title).replace(/<[^>]*>/g, '').replace(/"/g, '&quot;')}">${c.icon}<b class="bc-n">${c.n}</b></button>` : '<div class="stash-cell empty" aria-hidden="true"></div>';
      }
      return `<div class="stash-grid bag-grid">${h}</div>`;
    };
    const elixCells = Profile.sortByBagOrder([
      ...Profile.elixirBag().map((e) => ({ key: `${e.kind}:${e.tier}`, icon: Elixirs.icon(e.kind, e.tier), n: e.n, color: tierColor(e.tier), title: _t("{0} · цвет «{1}» × {2}", [Elixirs.KINDS[e.kind].name, Tiers.get(e.tier).name, e.n]) })),
      ...Gear.heldCons(bag).map(([k, c]) => ({ key: 'c:' + k, icon: itemIcon(k), n: bag[k], color: c.tier ? tierColor(c.tier) : '#c9b48a', title: `${c.name} × ${bag[k]}` })),
    ], (c) => c.key);
    const resCells = Profile.resList().map((r) => ({ key: `r:${r.kind}:${r.tier}`, icon: MonsterArt.resIcon(r.kind, r.tier), n: r.n, color: tierColor(r.tier), title: `${resLabel(r.kind, r.tier)} × ${r.n}` }));
    const bagTabsHtml = `<div class="tabs bag-tabs">${[['elix', _t("Эликсиры")], ['res', _t("Ресурсы")]].map(([k, l]) => `<button type="button" class="${bagTab === k ? 'on' : ''}" data-btab="${k}">${l}</button>`).join('')}</div>`;
    const paneElix = `<div class="bp-pane" data-p="elix">${!inB && elixCells.length>1 ? '<p class="hint">'+_t("Перетащите эликсиры и расходники, чтобы изменить их порядок в бою.")+'</p>' : ''}${exActive ? _t("<h3>Действуют эликсиры</h3>") + exActive : ''}${bagGrid(elixCells)}${exBag ? _t("<h3>Сумка: эликсиры (варит Тётушка Жабка)</h3>") + exBag : ''}${_t("<h3>Сумка: расходники</h3>")}${cons}${_t("<h3>Сумка: боеприпасы</h3>")}${ammoRow}${keyItemsHtml()}</div>`;
    const paneRes = `<div class="bp-pane" data-p="res">${bagGrid(resCells)}${_t("<h3>Список ресурсов</h3>{0}", [res])}${armory && runes ? _t("<h3>Кладовая: руны</h3>{0}", [runes]) : ''}</div>`;
    const sets = Gear.setProgress(gear).map((p) => _t("\n      <div class=\"set\" style=\"--c:{0}\"><b>Набор «{1}» {2}/{3}</b>\n        {4}\n        {5}\n      </div>", [p.color, p.name, p.count, p.total, p.active.map((a) => _t("<div class=\"on\">{0} шт.: {1}</div>", [a.need, fmtBonus(a.bonus)])).join(''), p.next.slice(0, 1).map((a) => _t("<div class=\"off\">ещё до {0} шт.: {1}</div>", [a.need, fmtBonus(a.bonus)])).join('')])).join('') || _t("<p class=\"hint\">Наборов нет: собирайте предметы одного набора — они усиливают друг друга.</p>");

    root.innerHTML = _t("\n      <div class=\"modal home-modal{0}\" role=\"dialog\" aria-label=\"Ранец и экипировка\" style=\"{1}\">\n        <header>\n          <h2>{2}</h2>\n          <span class=\"wallet-head\">{3}</span>\n          <button type=\"button\" class=\"valor-link\" data-act=\"valor\">Стена доблести</button>\n          <button type=\"button\" class=\"close\" data-act=\"close\">Закрыть</button>\n        </header>\n        {4}{5}\n        <div class=\"tabs inv-tabs\">{6}</div>\n        <div class=\"gear-toast toast-phone\">{7}</div>\n        <div class=\"home-layout\" data-itab=\"{8}\" data-arm=\"{9}\">\n          <section class=\"home-hero\">\n            {10}\n            {11}\n            <div class=\"budget\"><div class=\"budget-bar\"><i style=\"width:{12}%\" class=\"{13}\"></i></div>\n              <span>Очки снаряжения: <b>{14}</b> / {15} (растут с уровнем)</span></div>\n          </section>\n          <section class=\"home-stats\">\n            {16}\n            {17}\n            <h3>Наборы</h3>{18}\n          </section>\n          <section class=\"home-bag\">\n            <div class=\"gear-toast toast-desk\">{19}</div>\n            <div class=\"bag-gear\">\n            {20}\n {21}\n            </div>\n            <div class=\"bag-pack\" data-btab=\"{22}\">\n            {23}\n            {24}\n            {25}\n            <h3>Деньги</h3><div class=\"bag-row money-row\">{26}</div>\n            {27}\n          </div>\n          </section>\n        </div>\n      </div>", [armory && typeof Art !== 'undefined' && Art.hasScene('home') ? ' has-scene' : '', typeof Art !== 'undefined' ? artVar('scene', 'ui/bg-home') + artVar('hpanel', typeof Art !== 'undefined' && Art.has('ui/hero-panel-5') ? 'ui/hero-panel-5' : 'ui/hero-panel') + artVar('sframe', 'ui/slot-frame') + artVar('bagbg', 'ui/bg-bag') : '', field ? _t("Походная оружейная") : armory ? _t("Ваш дом · Оружейная") : _t("Сумка"), MonsterArt.moneyHtml(Profile.data.coins), tabsBattle, '', [['hero', _t("Герой")], ...(armory ? [['gear', _t("Вещи")]] : []), ['pack', _t("Сумка")]].map(([k, l]) => `<button type="button" class="${(invTab === k || (!armory && invTab === 'gear' && k === 'pack')) ? 'on' : ''}" data-itab="${k}">${l}</button>`).join('') + `<button type="button" class="pet-tab" data-act="kennel">${_t("Питомец")}</button>`, toast, !armory && invTab === 'gear' ? 'pack' : invTab, armory ? 1 : 0, doll, !armory ? _t("<p class=\"hint\">Снаряжение можно менять дома или через «Персонаж → Экипировка» на карте.</p>") : !editable ? _t("<p class=\"hint warn\">Менять снаряжение можно вне боя.</p>") : '', pct, used > budget ? 'over' : '', used, budget, heroLine(lv, stats) + (typeof GearValue === 'undefined' ? '' : gearEstimate(gear)), statsBlock(stats), sets, toast, detail, armory ? _t("<h3>Ячейки хранения · {0} / {1}</h3>\n            <p class=\"hint\">Нажмите на вещь — откроется её карточка с кнопкой «Надеть» или «Снять». Название вещи видно при наведении, цвет уровня — свечение вокруг.</p>\n            <div class=\"stash-grid\">{2}</div>\n            {3}\n            <div class=\"stash-buy\">{4}</div>", [stash.filter(Boolean).length, stashCap(), tiles, stash.length > stashCap() ? _t("<p class=\"hint warn\">Сундук переполнен: {0} на {1}. Докупите ячейки или продайте лишнее в Лавке.</p>", [_nn(stash.filter(Boolean).length, 'вещь', 'вещи', 'вещей'), _nn(stashCap(), 'ячейка', 'ячейки', 'ячеек')]) : '', (Profile.data.stashRows || 0) < STASH_MAX_ROWS
              ? _t("<button type=\"button\" data-act=\"buyrow\" {0}>Докупить ряд ячеек (+{1}) — {2}</button>", [Profile.data.coins >= rowPrice() ? '' : 'disabled', STASH_ROW, MonsterArt.moneyHtml(rowPrice())])
              : _t("<span class=\"hint\">Куплены все ряды ячеек.</span>")]) : _t("<p class=\"hint\">Это сумка: эликсиры, расходники, боеприпасы и ресурсы. Для смены снаряжения откройте «Персонаж → Экипировка» на карте.</p>"), bagTab, bagTabsHtml, paneElix, paneRes, MonsterArt.moneyHtml(Profile.data.coins), armory ? `<div class="reset"><button type="button" data-act="reset">${resetArmed ? _t("Точно сбросить? Нажмите ещё раз") : _t("Сбросить весь прогресс")}</button></div>` : '']);
    const fc = Village.frameColor(Profile.data.cosmetics), dfr = root.querySelector('.doll-frame');   // 1.5.1: рамка из гардероба
    if (fc && dfr) dfr.style.boxShadow = `0 0 0 3px ${fc}, 0 0 14px 4px ${fc}`;
    if (!Hero.pointsOn()) {
      const oldBudget = root.querySelector('.budget'); if (oldBudget) oldBudget.remove();
      for (const cell of root.querySelectorAll('.stash-cell[data-stash]')) cell.title = Hero.noPts(cell.title);
    }
    // Декоративная плашка заголовка свободна: переход к медалям в отдельной строке.
    const head=root.querySelector('.home-modal > header'), valor=head?.querySelector('.valor-link');
    if(valor){const actions=document.createElement('div');actions.className='inventory-actions';actions.append(valor);head.after(actions);}
    const nav = root.querySelector('.inventory-actions');
    const statsPanel = root.querySelector('.home-stats .fighter-info-grid');
    if (nav && statsPanel) {
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.textContent = _t("Характеристики");
      jump.className = 'stats-jump';
      jump.onclick = event => {
        event.stopPropagation();
        statsPanel.tabIndex = -1;
        statsPanel.focus({preventScroll:true});
        statsPanel.scrollIntoView({block:'start'});
      };
      nav.prepend(jump);
    }
    stashSearch(stash); bestBtn(); presetPanel();
    // Rebuilding the inventory resets the horizontal scroll of both tab strips.
    for (const strip of root.querySelectorAll('.inv-tabs,.bag-tabs')) {
      const active = strip.querySelector('button.on');
      if (!active || strip.scrollWidth <= strip.clientWidth) continue;
      const r = active.getBoundingClientRect(), box = strip.getBoundingClientRect();
      strip.scrollLeft += r.left - box.left - (box.width - r.width) / 2;
    }
  }
  function presetPanel() {
    if (!armory || !canEditGear()) return;
    const grid=root.querySelector('.bag-gear .stash-grid'); if(!grid) return;
    const panel=document.createElement('section'); panel.className='gear-presets';
    const heading=document.createElement('h3'); heading.textContent=_t("Комплекты экипировки"); panel.append(heading);
    const hint=document.createElement('p'); hint.className='hint'; hint.textContent=_t("Вещи сохранённых комплектов защищены от продажи."); panel.append(hint);
    const button=(label,act,fn)=>{const b=document.createElement('button'); b.type='button'; b.textContent=label; b.dataset.presetAct=act; b.addEventListener('click',e=>{e.stopPropagation(); if(armory&&canEditGear()) fn();}); return b;};
    const list=Profile.data.equipmentPresets||[];
    list.forEach((p,i)=>{
      const row=document.createElement('div'); row.className='preset-row'; row.dataset.preset=String(i);
      const name=document.createElement('b'); name.textContent=p.name; row.append(name);
      const status=document.createElement('small'), check=Profile.presetCheck(i);
      const active=!check.error&&Gear.SLOTS.every(k=>(Profile.data.loadout[k]||null)===(p.slots[k]||null));
      status.textContent=check.error||(active?_t("Надето"):_t("Вещей: {0}",[Gear.SLOTS.filter(k=>p.slots[k]).length])); row.append(status);
      const actions=document.createElement('div'); actions.className='preset-actions';
      const apply=button(_t("Надеть"),'apply',()=>{const err=Profile.applyPreset(i); if(err)return say(err); stashLayout(); Profile.save(); onGearChanged(); say(_t("Комплект надет"));});
      apply.disabled=!!check.error||active;
      actions.append(apply,button(_t("Обновить комплект"),'update',()=>{if(Profile.savePreset(p.name,i))say(_t("Комплект сохранён"));}),button(_t("Удалить комплект"),'delete',()=>{Profile.deletePreset(i);render();}));
      row.append(actions); panel.append(row);
    });
    if(list.length<5){
      const form=document.createElement('div'); form.className='preset-actions';
      const name=document.createElement('input'); name.type='text'; name.maxLength=32; name.placeholder=_t("Название комплекта"); name.setAttribute('aria-label',name.placeholder);
      const add=button(_t("Сохранить комплект"),'save',()=>{if(Profile.savePreset(name.value))say(_t("Комплект сохранён"));else{name.setCustomValidity(_t("Введите уникальное название комплекта"));name.reportValidity();}});
      name.addEventListener('input',()=>name.setCustomValidity('')); form.append(name,add); panel.append(form);
    }
    grid.after(panel);
  }
  function bestBtn() {
    if (!armory || !canEditGear()) return;
    const grid = root.querySelector('.stash-grid'); if (!grid) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'equip-best'; b.textContent = _t("Надеть лучшее");
    b.addEventListener('click', () => { equipBest(); });
    grid.insertAdjacentElement('beforebegin', b);
  }
  // Фильтры и сортировка меняют только представление: data-stash всегда указывает на исходную ячейку.
  const stashFilters = { q: '', type: '', tier: '', sort: '', favorite: '', set: '', condition: '', view: 'grid' };
  function stashSearch(stash) {
    const grid = root.querySelector('.bag-gear .stash-grid');
    if (!grid) return;
    const original = [...grid.children];
    const rows = original.filter((c) => c.dataset.stash !== undefined).map((c) => ({
      cell: c, item: Gear.item(Profile.item(stash[Number(c.dataset.stash)])),
    })).filter((r) => r.item);
    const empty = original.filter((c) => c.dataset.stash === undefined);
    const panel = document.createElement('div');
    panel.className = 'stash-controls';
    const inp = document.createElement('input');
    inp.type = 'search'; inp.className = 'stash-search'; inp.value = stashFilters.q; inp.placeholder = _t("Поиск вещей");
    inp.setAttribute('aria-label', _t("Поиск вещей"));
    panel.append(inp);
    const filters = document.createElement('div'); filters.className = 'stash-filter-row';
    const select = (key, label, options) => {
      const el = document.createElement('select'); el.setAttribute('aria-label', label);
      for (const [value, name] of options) { const o = document.createElement('option'); o.value = value; o.textContent = name; el.append(o); }
      el.value = stashFilters[key];
      el.addEventListener('change', () => { stashFilters[key] = el.value; apply(); });
      filters.append(el); return el;
    };
    const type = select('type', _t("Тип"), [['', _t("Все виды")], ...Object.entries(Gear.TYPE_NAMES)]);
    const tier = select('tier', _t("Цвет вещей"), [['', _t("Все цвета")], ...Array.from({ length: 10 }, (_, i) => [String(i + 1), Tiers.get(i + 1).name])]);
    const sort = select('sort', _t("Сортировка"), [['', _t("В порядке хранения")], ['name', _t("По названию")], ['tier', _t("По цвету")], ['price', _t("По стоимости")]]);
    const favorite = select('favorite', _t("Избранные предметы"), [['', _t("Все вещи")], ['yes', _t("Избранные предметы")]]);
    const set = select('set', _t("Комплект"), [['', _t("Все комплекты")], ['none', _t("Без комплекта")], ...Object.entries(Gear.SETS).filter(([id])=>rows.some(r=>r.item.set===id)).map(([id,info])=>[id,info.name])]);
    if (!Array.from(set.options).some(o=>o.value===stashFilters.set)) { stashFilters.set=''; set.value=''; }
    const condition = select('condition', _t("Состояние предмета"), [['',_t("Любое состояние")],['wear',_t("Можно надеть")],['repair',_t("Нужен ремонт")],['protected',_t("Защищённые вещи")]]);
    const views=document.createElement('div'); views.className='stash-views';
    for(const [id,label] of [['grid',_t("Значки")],['list',_t("Список")]]) {
      const b=document.createElement('button'); b.type='button'; b.dataset.stashView=id; uiIconButton(b,id,label);
      b.addEventListener('click',()=>{stashFilters.view=id;apply();}); views.append(b);
    }
    panel.append(views);
    const gear=Profile.gear(), faction=Profile.data.faction, level=Profile.level();
    for (const row of rows) {
      const {cell,item}=row, entry=Profile.item(item.uid);
      row.protected=!Profile.canSellItem(item.uid);
      row.wearable=Gear.SLOTS.some(slot=>Gear.canEquip(gear,entry,slot,faction,level).ok);
      const favorite=Profile.isFavorite(item.uid), presets=Profile.presetNamesFor(item.uid);
      if(favorite || presets.length){
        const badge=document.createElement('span'); badge.className='item-favorite-mark'; badge.textContent=favorite?'★':'◆';
        badge.title=presets.length?_t("В сохранённых комплектах: {0}",[presets.join(', ')]):_t("Защищено от продажи"); cell.append(badge);
      }
      const info=document.createElement('span'); info.className='stash-item-info';
      const name=document.createElement('b'); name.textContent=item.name; info.append(name);
      const meta=document.createElement('small'); meta.textContent=[Gear.TYPE_NAMES[item.type],Tiers.get(item.tier).name,item.set&&Gear.SETS[item.set]?.name].filter(Boolean).join(' · '); info.append(meta);
      const stats=document.createElement('small'); stats.className='stash-stat-list';
      for(const [key,value] of Object.entries(item.stats)){
        const text=fmtStat(key,value); if(!text)continue;
        const chip=document.createElement('span'); chip.className='ui-stat-label'; chip.innerHTML=uiStatIcon(key);
        chip.append(document.createTextNode(text)); stats.append(chip);
      }
      info.append(stats);
      const durability=document.createElement('small'); durability.textContent=_t("Прочность {0}/{1}",[item.dur,item.maxDur]); if(item.dur<item.maxDur) durability.className='stash-wear'; info.append(durability);
      cell.append(info);
    }
    panel.append(filters);
    if (typeof ShopRevision !== "undefined") ShopRevision.fold("stash", [views, filters]);
    const summary = document.createElement('div'); summary.className = 'stash-summary'; summary.setAttribute('role', 'status');
    const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'stash-reset'; uiIconButton(reset,'reset',_t("Сбросить фильтры"));
    const statusRow=document.createElement('div'); statusRow.className='stash-status-row'; statusRow.append(summary,reset); panel.append(statusRow);
    function apply() {
      const { q, type, tier, sort, favorite, set, condition, view } = stashFilters, query = q.trim().toLowerCase();
      const filtering = !!(query || type || tier || favorite || set || condition);
      grid.classList.toggle('stash-list-view',view==='list');
      for(const b of views.children) { const active=b.dataset.stashView===view; b.classList.toggle('on',active); b.setAttribute('aria-pressed',String(active)); }
      let found = 0;
      for (const { cell, item, protected: locked, wearable } of rows) {
        const search = [item.name, Gear.TYPE_NAMES[item.type], Tiers.get(item.tier).name, item.set && Gear.SETS[item.set]?.name, fmtBonus(item.stats), cell.title].join(' ').toLowerCase();
        const match = (!query || search.includes(query)) && (!type || item.type === type) && (!tier || String(item.tier) === tier) && (!favorite || Profile.isFavorite(item.uid)) && (!set || (set==='none' ? !item.set : item.set===set)) && (!condition || (condition==='wear' ? wearable : condition==='repair' ? item.dur<item.maxDur : locked));
        cell.hidden = !match; if (match) found++;
      }
      for (const cell of empty) cell.hidden = filtering || view==='list';
      const sorted = [...rows];
      if (sort === 'name') sorted.sort((a, b) => a.item.name.localeCompare(b.item.name));
      if (sort === 'tier') sorted.sort((a, b) => b.item.tier - a.item.tier);
      if (sort === 'price') sorted.sort((a, b) => b.item.price - a.item.price);
      for (const cell of sort ? [...sorted.map((r) => r.cell), ...empty] : original) grid.append(cell);
      summary.textContent = found ? _t("Найдено вещей: {0} из {1}", [found, rows.length]) : rows.length ? _t("Нет подходящих вещей") : _t("Оружейная пуста");
      reset.hidden = !(filtering || sort);
    }
    inp.addEventListener('input', () => { stashFilters.q = inp.value; apply(); });
    reset.addEventListener('click', () => { Object.assign(stashFilters, { q: '', type: '', tier: '', sort: '', favorite: '', set:'', condition:'' }); inp.value = type.value = tier.value = sort.value = favorite.value = set.value = condition.value = ''; apply(); });
    grid.before(panel); apply();
  }

  // Особые предметы квестов: ключи к сундукам побережья, «Морской дневник», зелье подводного дыхания
  function keyItemsHtml() {
    const d = Profile.data, xk = d.xkeys || {}, xc = d.xchests || {}, out = [];
    const row = (glyph, name, desc, art) => `<div class="bag-row"><span class="key-glyph" aria-hidden="true">${art && typeof Art !== 'undefined' && Art.has(art) ? `<img class="key-img" src="${Art.url(art)}" alt="" draggable="false">` : glyph}</span><span><b>${name}</b><br><small>${desc}</small></span></div>`;
    if (d.chestKey && !d.chestOpened) out.push(row('🔑', _t("Ключ-сапфир"), _t("Отпирает сапфировый сундук у бригантины."), 'items/key-sapphire'));
    if (xk.ruby && !xc.ruby) out.push(row('🔑', _t("Ржавый ключ"), _t("Отпирает рубиновый сундук на восточных камнях."), 'items/key-ruby'));
    if (xk.emerald && !xc.emerald) out.push(row('🌿', _t("Живой ключ"), _t("Отпирает изумрудный сундук у маяка."), 'items/key-emerald'));
    if (d.diary) out.push(row(typeof Art !== 'undefined' && Art.has('items/sea-diary') ? `<img src="${Art.url('items/sea-diary')}" alt="">` : '📖', _t("Морской дневник"), _t("Дневник Капитана: рецепт зелья подводного дыхания и путь к серебряному сундуку.")));
    if (d.breath) out.push(row('🫧', _t("Зелье подводного дыхания"), _t("Хватит на один нырок к серебряному сундуку.")));
    return out.length ? _t("<h3>Сумка: особые предметы</h3>{0}", [out.join('')]) : '';
  }

  function say(text) { toast = text; render(); }

  function onClick(e) {
    if (e.target === root) return close();
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.talent) { if (!canEditGear()) return say(_t("Менять таланты можно вне боя.")); if (Profile.addTalent(t.dataset.talent)) render(); return; }
    if (t.dataset.act === 'talreset') { if (!canEditGear()) return say(_t("Менять таланты можно вне боя.")); const r = Profile.resetTalents(); return r === 'coins' ? say(_t("Не хватает денег на сброс талантов.")) : render(); }
    if (t.dataset.spell) { if (!canEditGear()) return say(_t("Менять магии можно вне боя.")); if (!Profile.toggleSpell(t.dataset.spell)) say(_t("Все слоты магий заняты: уберите одну, чтобы взять другую.")); else { const sc = root && root.scrollTop; render(); if (root && sc != null) root.scrollTop = sc; } return; }
    if (t.dataset.act === 'close') return close();
    if (t.dataset.act === 'kennel') { if (typeof Screens !== 'undefined') Screens.open('kennel'); return; }
    if (t.dataset.act === 'valor') { if (typeof Screens !== 'undefined') Screens.openValor(); return; }
    if (t.dataset.itab) { invTab = t.dataset.itab; return render(); }
    if (t.dataset.btab) { bagTab = t.dataset.btab; return render(); }
    if (t.dataset.bcell && t.dataset.bcell.startsWith('r:')) { const [, rk, rt] = t.dataset.bcell.split(':'); return ResInfo.open(rk, rt); }
    if (t.dataset.bcell) {   // ячейка сумки: показываем и подсвечиваем её строку в списке ниже
      const k = t.dataset.bcell, drink = root.querySelector(`[data-drink="${k}"]`);
      const row = drink ? drink.closest('.bag-row') : root.querySelector(`.bag-row[data-bkey="${k}"]`);
      if (row) { row.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 1000); }
      return;
    }

    if (t.dataset.tab) { tab = t.dataset.tab; sel = tab === 'left' ? null : 'main'; pick = null; toast = ''; return render(); }
    if (t.dataset.drink) {
      const { kind, tier } = Elixirs.split(t.dataset.drink);
      if (!(typeof inBattle !== 'undefined' && inBattle)) return say(_t("Эликсиры пьются только в бою — в любой свой ход"));
      const why = elxWhy(kind, tier);
      if (why) return say(why);
      useElixir(kind, tier);
      return render();
    }
    if (t.dataset.stash !== undefined) {
      const uid = stashLayout()[Number(t.dataset.stash)];
      if (uid) ItemInfo.open(uid);
      return;
    }
    if (t.dataset.slot && tab === 'left' && armory) {
      sel = null; pick = null; resetArmed = false;
      const wuid = Profile.data.loadout[t.dataset.slot];
      if (wuid) return ItemInfo.open(wuid);
      invTab = 'gear';
      return say(_t("Ячейка «{0}» пуста — нажмите вещь в ячейках хранения и выберите «Надеть»", [Gear.SLOT_NAMES[t.dataset.slot]]));
    }
    if (t.dataset.slot && tab === 'left' && !armory) {   // 1.5.7: карточка героя вне дома — нажатие на надетую вещь открывает её карточку (только просмотр)
      const wuid = Profile.data.loadout[t.dataset.slot];
      if (wuid) return ItemInfo.open(wuid);
      return say(_t("Ячейка «{0}» пуста. На карте откройте «Персонаж → Экипировка».", [Gear.SLOT_NAMES[t.dataset.slot]]));
    }
    if (t.dataset.slot) { sel = (tab === 'left' && sel === t.dataset.slot) ? null : t.dataset.slot; pick = null; toast = ''; resetArmed = false; return render(); }
    if (t.dataset.pick) { pick = pick === t.dataset.pick ? null : t.dataset.pick; toast = ''; return render(); }
    if (t.dataset.act === 'unpick') { pick = null; return render(); }
    if (t.dataset.act === 'buyrow') {
      if (!armory) return;
      if ((Profile.data.stashRows || 0) >= STASH_MAX_ROWS) return say(_t("Куплены все ряды ячеек"));
      const price = rowPrice();
      if (!Profile.spend(price)) return say(_t("Не хватает монет: нужно {0}", [Tiers.moneyText(price)]));
      Profile.data.stashRows = (Profile.data.stashRows || 0) + 1;
      Profile.save();
      if (typeof onEconomyChanged === 'function') onEconomyChanged();
      return say(_t("Куплен ряд из {0 ячейки|ячеек|ячеек}", [STASH_ROW]));
    }
    if (t.dataset.act === 'allslots') { sel = null; return render(); }
    if (t.dataset.equip) { sel = t.dataset.to; const u = t.dataset.equip; pick = null; return equipItem(u); }
    if (t.dataset.unequip) {
      if (!armory || !canEditGear()) return;
      toStash(t.dataset.unequip);
      onGearChanged();
      return say(_t("Вещь убрана в ячейку хранения"));
    }
    if (t.dataset.act === 'reset') {
      if (!resetArmed) { resetArmed = true; return render(); }
      resetArmed = false;
      if (!Profile.reset()) return say(_t("Сброс отменён. Не удалось сохранить данные."));
      MapView.reset();
      onGearChanged();
      return say(_t("Прогресс сброшен"));
    }
    if (t.dataset.item) equipItem(t.dataset.item);
  }

  function equipItem(uid) {
    if (!canEditGear()) return say(_t("Менять снаряжение можно вне боя."));
    if (!armory) return say(_t("Снаряжение меняется в оружейной вашего дома"));
    const load = Profile.data.loadout;
    if (load[sel] === uid) {                         // повторный клик снимает вещь
      load[sel] = null;
      Profile.save();
      onGearChanged();
      return say(_t("Вещь снята"));
    }
    const gear = Profile.gear();
    const entry = Profile.item(uid);
    const check = Gear.canEquip(gear, entry, sel, Profile.data.faction, Profile.level());
    if (!check.ok) return say(check.reason);
    const next = Gear.equip(gear, entry, sel);
    const cost = Gear.totalCost(next);
    if (cost > Profile.budget()) return say(_t("Не хватает очков: нужно {0}, лимит {1}", [cost, Profile.budget()]));
    const dropped = gear.off && !next.off;
    load[sel] = uid;
    if (dropped) load.off = null;
    Profile.save();
    onGearChanged();
    say(dropped ? _t("Двуручное оружие заняло обе руки: левая рука освобождена") : _t("Надето"));
  }

  // Для карточки предмета (ItemInfo): надеть вещь из ячейки хранения / снять в ячейку. Возвращает текст ошибки или null.
  function fieldAllowed() {
    return typeof canEditGear === 'function' && canEditGear() &&
      (typeof inBattle === 'undefined' || !inBattle || (typeof over !== 'undefined' && over));
  }
  function equipUid(u) {
    if (!Profile.item(u) || Profile.equippedUid(u)) return _t("Вещь не найдена в ячейках");
    if (!(root && armory && !field ? canEditGear() : fieldAllowed())) return _t("Менять снаряжение можно вне боя.");
    const k = stashLayout().indexOf(u);
    if (k < 0) return _t("Вещь не найдена в ячейках");
    const err = fromStash(k);
    if (!err) { onGearChanged(); render(); }
    return err;
  }
  // Заполняем все доступные слоты, затем улучшаем их. Для одноручного оружия
  // проверяем обе руки независимо, а не только автоматически выбранную.
  function equipBest() {
    if (!armory || !canEditGear()) return 0;
    let n = 0;
    const limit = Math.max(32, (Profile.data.items || []).length * 3);
    for (let pass = 0; pass < limit; pass++) {
      const st = stashLayout(), gear = Profile.gear();
      let best = null;
      st.forEach((uid, k) => {
        const e = uid && Profile.item(uid); if (!e) return;
        const it = Gear.item(e); if (!it) return;
        const slots = it.type === 'weapon1' ? ['main', 'off'] : [targetSlot(gear, it, true)];
        slots.forEach((slot) => {
          const cur = gear[slot], oldPower = cur ? ((cur.stats || {}).power || 0) : 0;
          const power = ((it.stats || {}).power || 0);
          const gain = power - oldPower;
          // Пустую ячейку заполняем даже предметом с нулевой Силой.
          if (cur && gain <= 0) return;
          const check = Gear.canEquip(gear, e, slot, Profile.data.faction, Profile.level());
          if (!check.ok) return;
          const next = Gear.equip(gear, e, slot);
          if (Gear.totalCost(next) > Profile.budget()) return;
          // Сначала заполняем пустые ячейки; внутри группы выбираем лучшую вещь.
          const priority = cur ? 0 : 1;
          if (!best || priority > best.priority || (priority === best.priority && gain > best.gain))
            best = { k, slot, gain, priority };
        });
      });
      if (!best || fromStash(best.k, best.slot)) break;
      n++;
    }
    if (n) { onGearChanged(); render(); }
    return n;
  }
  function unequipSlot(slot) {
    if (!armory || !canEditGear()) return;
    if (toStash(slot)) { onGearChanged(); render(); }
  }

  return { open, close, fieldAllowed, equipUid, unequipSlot, refresh: () => render(), get isOpen() { return !!root; }, get inArmory() { return !!root && armory; } };
})();


// 2.0.9: перетаскивание ячеек сумки (эликсиры и расходники): мышью — сразу, пальцем — после короткого удержания.
// Порядок хранится в профиле (Profile.setBagOrder) и действует и в сумке, и в бою.
const BagDrag = (() => {
  const HOLD = 320, MOVE = 8;
  function attach(root, rerender) {
    let st = null, swallow = false;
    const cells = () => [...root.querySelectorAll('.bag-grid .drag-cell')];
    const cleanup = () => { if (!st) return; clearTimeout(st.timer); if (st.ghost) st.ghost.remove(); root.querySelectorAll('.drag-over,.dragging').forEach((x) => x.classList.remove('drag-over', 'dragging')); st = null; };
    const start = () => {
      if (!st || st.on) return;
      st.on = true;
      st.src.classList.add('dragging');
      const g = st.src.cloneNode(true); g.classList.add('drag-ghost'); g.removeAttribute('data-bcell'); document.body.appendChild(g); st.ghost = g;
      move(st.x, st.y);
      if (navigator.vibrate) { try { navigator.vibrate(12); } catch (er) { /* не страшно */ } }
    };
    const targetAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('.bag-grid .stash-cell') : null; };
    function move(x, y) {
      if (!st || !st.on) return;
      st.ghost.style.left = (x - 24) + 'px'; st.ghost.style.top = (y - 24) + 'px';
      root.querySelectorAll('.drag-over').forEach((c) => c.classList.remove('drag-over'));
      const t = targetAt(x, y); if (t && t !== st.src) t.classList.add('drag-over');
    }
    root.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || (typeof inBattle !== 'undefined' && inBattle)) return;
      const c = e.target.closest && e.target.closest('.bag-grid .drag-cell');
      if (!c) return;
      st = { src: c, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, on: false, touch: e.pointerType !== 'mouse', id: e.pointerId };
      if (st.touch) st.timer = setTimeout(start, HOLD);
    });
    root.addEventListener('pointermove', (e) => {
      if (!st) return;
      st.x = e.clientX; st.y = e.clientY;
      if (!st.on) {
        if (Math.hypot(st.x - st.sx, st.y - st.sy) > MOVE) { if (st.touch) cleanup(); else start(); }
        return;
      }
      move(st.x, st.y);
    });
    // пока тащим пальцем — страница не прокручивается
    root.addEventListener('touchmove', (e) => { if (st && st.on) e.preventDefault(); }, { passive: false });
    const finish = (e) => {
      if (!st) return;
      const was = st.on;
      if (was) {
        const t = targetAt(e.clientX, e.clientY), keys = cells().map((c) => c.dataset.bcell), from = keys.indexOf(st.src.dataset.bcell);
        const to = t ? keys.indexOf(t.dataset.bcell) : -1;
        if (from >= 0 && to >= 0 && from !== to) {
          const k = keys.splice(from, 1)[0]; keys.splice(to, 0, k);
          Profile.setBagOrder(keys);
        }
        swallow = true; setTimeout(() => { swallow = false; }, 0);
      }
      cleanup();
      if (was) rerender();
    };
    root.addEventListener('pointerup', finish);
    root.addEventListener('pointercancel', () => cleanup());
    root.addEventListener('click', (e) => { if (swallow) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    root.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('.drag-cell')) e.preventDefault(); });
  }
  return { attach };
})();
