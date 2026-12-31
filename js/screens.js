if (typeof _t === 'undefined' && typeof require === 'function') require('./i18n.js'); // i18n
/* Экраны: Лавка (покупка и продажа), Кузница (улучшение цвета и создание вещей), Бестиарий (выбор противника).
   Все они — окна поверх игры; данные берутся из Profile (inventory.js), Gear (items.js) и Bestiary (bestiary.js). */

const Screens = (() => {
  let root = null;
  let cur = null;
  const QTY_STEPS = [1, 5, 10, 25];
  const st = {
    wiki:  { q: '', art: null, filter: 'all' },
    questJournal: { tab: 'active' },
    shop:  { tab: 'buy', section: 'gear', sort: 'order', saleQ: '', saleKind: 'all', saleTier: 'all', saleSort: 'tier', saleSelected: new Set(), saleConfirm: null, resTier: 1, msg: '', basket: {}, consQty: {}, resQty: {}, set: null, kind: 'all', tier: 0 },
    forge: { tab: 'upgrade', view: 'list', sel: null, filter: 'weapon', msg: '', craftTier: 0, choice: {} },
    best:  { sel: null, tier: 1, q: '', f: 'all', fam: '', view: 'list' },
    // fac: при первом запуске (first) — черновик регистрации (ник, пол, выбранная фракция) до нажатия «Начать игру»,
    // в два шага (step): 'crest' — только гербы фракций, 'detail' — герои выбранной фракции и пол;
    // иначе (обычная смена фракции в Ратуше) — один экран со всеми фракциями, без ника и пола.
    fac:   { first: false, step: 'crest', msg: '', name: '', gender: null, picked: null },
    tavern: { msg: '' },
    mill: { msg: '' },
    lighthouse: { msg: '', tab: 'quests', game: null },
    wreck: { msg: '' },
    chest: { msg: '' },
    junker: { msg: '' },
    login: { msg: '' },
    library: { tab: 'npc', filter: 'weapon', itemTier: 1, msg: '', spellPick: false, basket: {} },
    artistWorkshop: { msg: '' },
    jeweler: { tab: 'cut', msg: '', cutColor: 0 },
    kennel: { msg: '', tab: 'pet' },
    sparkshop: { msg: '', busy: false },
    alchemist: { msg: '', basket: {}, receipt: null },
    market: { tab: 'lots', kind: 'item', sel: null, mult: 1, qty: 1, msg: '' },
    village: { tab: 'build', msg: '' },
    arena: { tab: 'shadows', msg: '' },
    valor: { filter: 'all', q: '', open: {}, size: (() => { try { return localStorage.getItem('wip-valor-size') || ''; } catch (e) { return ''; } })() || 'm', info: false },
    duel: { list: null, busy: false, msg: '' },
    bank: { msg: '' },
    herocard: { msg: '' },
  };
  const money = (n) => MonsterArt.moneyHtml(n);
  // 2.3.6: картинки награды (монеты, расходники, предмет, ключ) — чтобы награду было видно, а не только читать её текстом.
  function rewardBadges(reward) {
    if (!reward) return '';
    const parts = [];
    if (reward.coins) parts.push(`<span class="rw-badge">${money(reward.coins)}</span>`);
    for (const [k, n] of Object.entries(reward.cons || {})) {
      if (!Gear.CONSUMABLES[k]) continue;
      parts.push(`<span class="rw-badge" title="${Gear.CONSUMABLES[k].name}">${itemIcon(k)}<b>× ${n}</b></span>`);
    }
    if (reward.item) {
      const it = Gear.item(reward.item);
      if (it) parts.push(`<span class="rw-badge" title="${it.name}">${itemIcon(it.type, '', it.id)}</span>`);
    }
    if (reward.key || reward.keyRuby) parts.push(`<span class="rw-badge" title="${_t("Ключ")}">${typeof Art !== 'undefined' && Art.has('items/key') ? Art.icon('items/key') : '🔑'}</span>`);
    if (reward.diary) parts.push(`<span class="rw-badge" title="${_t("Морской дневник")}">${typeof Art !== 'undefined' && Art.has('items/sea-diary') ? Art.icon('items/sea-diary') : '📖'}</span>`);
    return parts.length ? `<span class="rw-badges">${parts.join('')}</span>` : '';
  }
  const RES_BUY_MARKUP = 3;            // ресурсы в лавке дороже, чем при продаже
  // Руны (js/runes.js): продаёт Журавль-художник в Мастерской художника (см. SCREENS.artistWorkshop
  // ниже) — раньше, пока здания не было, руны временно продавались в Лавке. Цена — между дорогим
  // расходником и дешёвой вещью 1-го цвета: руна слабее целого предмета, но действует постоянно.
  const RUNE_PRICE = 140;
  // Бонусы фракции: люди покупают дешевле, у гномов дешевле работа кузницы.
  const runeRank = () => Runes.clampRank(Hero.tierFor(Profile.level()));          // 2.0.7: Журавль рисует руну под цвет героя
  const runePrice = () => Math.round(buyPrice(RUNE_PRICE) * Tiers.PRICE_MULT[runeRank() - 1]);
  const buyPrice = (p) => Math.round(p * Factions.perk(Profile.data.faction, 'shop'));
  const consPrice = (k) => Profile.consumablePrice(k);       // растёт с уровнем героя
  // 2.4.8: сколько таких расходников у героя на его цвете (зелье/настой — это эликсиры жизни/силы)
  const consHave = (k) => {
    const ht = Hero.tierFor(Hero.levelOf(Profile.data.xp).level), bag = Profile.data.backpack;
    if (k === 'potion' || k === 'elixir') return Profile.data.elixirs.bag[Elixirs.key(k === 'potion' ? 'health' : 'power', ht)] || 0;
    return bag[Gear.COLORED.includes(k) ? Gear.tierKey(k, ht) : k] || 0;
  };
  // 2.2.9: расход ресурсов на боеприпасы растёт с ценой штуки, чтобы изготовление было дешевле покупки в Лавке на ~35%, а выручка в Рядах не превышала вход
  const ammoNeed = (kind, tier, k) => Ammo.brewNeed(null, ammoPrice(k), Bestiary.resPrice(kind, tier));
  const ammoPrice = (k) => Hero.battleConsumablePrice(Ammo.CATALOG[k].price, Profile.level());   // боеприпасы
  const levelNote = (it) => (Hero.canWear(it.wt, Profile.level()) ? '' : _t(" · <b class=\"warn\">надеть можно с {0}-го уровня</b>", [Hero.itemLevel(it.wt)]));
  const repairPrice = (e, pts) => { const c = Gear.repairCost(e, pts); return c > 0 ? Math.max(1, Math.round(c * Factions.perk(Profile.data.faction, 'forge'))) : 0; };   // 1.6.6: цена починки со скидкой народа
  const junkOf = (it) => Gear.junkValue(Math.round(it.price * Gear.wearFactor(Profile.item(it.uid))));   // 1.6.6: изношенная вещь дешевле
  const forgeCost = (c) => (c ? { ...c, coins: Math.round(c.coins * Factions.perk(Profile.data.faction, 'forge')) } : c);
  /* 2.0.7: расчёт Кузницы — Forge.plan; в состоянии экрана хранятся только индексы выбранных вариантов материалов */
  const planKey = (ref) => (ref.mode === 'craft' ? `c:${ref.itemId}:${ref.tier}` : `u:${ref.entry.uid}:${ref.entry.tier}`);
  const refOfKey = (key) => {
    const [m, a, t] = key.split(':');
    if (m === 'c') return { mode: 'craft', itemId: a, tier: Number(t) };
    const e = Profile.item(a); return e && e.tier === Number(t) ? { mode: 'upgrade', entry: e } : null;
  };
  function planOfRef(ref) {
    const key = planKey(ref), saved = (st.forge.choice || {})[key];
    let p = saved ? Forge.plan(ref, saved) : null;
    if (!p || p.err === 'bad-choice') p = Forge.plan(ref, Forge.autopick(ref, (k, t) => Profile.res(k, t), coins => Math.round(coins * Factions.perk(Profile.data.faction, 'forge')) <= Profile.data.coins));
    return p;
  }
  const craftPlan = (id, tier) => forgeCost(planOfRef({ mode: 'craft', itemId: id, tier }));

  /* Общий значок медали — используется и на вкладке «Медали» в Библиотеке, и на Стене доблести у дома
     (см. SCREENS.valor ниже), чтобы не дублировать разметку/логику в двух местах.
     earned — запись { id, tier } из Profile.medals(), если медаль уже получена, иначе null.
     progress/need — для ещё не полученной медали: текущий счётчик и порог следующей вехи/вида (для title).
     Тир-бейдж «открывается» (получает цвет своего тира по CSS data-tier, см. tier-glow в css/style.css)
     только когда уровень героя достиг Medals.tierUnlockLevel(id) — до этого показывается нейтральным,
     даже если сама медаль уже получена (см. ТЗ «Стена доблести»). */
  const medalIco = (n) => (typeof Art !== 'undefined' && Art.has('ui/medal-' + n)) ? `<img class="mg-img" src="${Art.url('ui/medal-' + n)}" alt="" draggable="false">` : '';
  const medalSign = (id, got) => {
    const part = (n, lbl) => { const im = medalIco(n); return im ? `<span class="mg-num mg-icon">${im}${lbl ? `<small>${lbl}</small>` : ''}</span>` : ''; };
    if (id === undefined) return '';
    let k;
    if (id.startsWith('spell:')) return part('spell', id.slice(6) >= 1000 ? (id.slice(6) / 1000) + 'k' : id.slice(6));
    if (id.startsWith('drunk:')) return part('drunk', id.slice(6));
    if (id.startsWith('daily:')) return part('daily', id.slice(6));
    if (Medals.elixirKey(id)) return part('elixir');
    if ((k = Medals.styleKey(id))) return part(k);
    if ((k = Medals.worldKey(id)) === 'altars') return part('altars');
    if ((k = Medals.secretKey(id)) && got) return part(k);
    if (id.startsWith('m:')) { const mm = Medals.masterOf(id); return mm && ['cut', 'craft', 'depth', 'elite', 'hatch', 'arena', 'pvp', 'scorp'].includes(mm.s) ? part(mm.s, mm.n) : ''; }
    return '';
  };
  function medalTile(id, earned, level, progress, need) {
    const unlockLvl = Medals.tierUnlockLevel(id);
    const tierOpen = level >= unlockLvl;
    const tier = earned ? (Medals.killSpecies(id) ? Math.max(1, Medals.rankOf(Medals.killSpecies(id), Profile.data.bestiary)) : earned.tier) : 1;
    const got = !!earned;
    const bonusText = got ? Object.entries(Medals.bonusFor(id, Profile.data.bestiary) || {}).map(([k, v]) => `${STAT_NAMES_RU[k] || k} +${v}`).join(', ') : '';
    // 1.6.2: ступень медали за вид (бронза/серебро/золото) — по числу побед над видом
    const sp0 = Medals.killSpecies(id), wins0 = sp0 ? ((Profile.data.bestiary[sp0] && Profile.data.bestiary[sp0].wins) || 0) : 0;
    const rank = sp0 && got ? Medals.rankOf(sp0, Profile.data.bestiary) : 0, nxt = sp0 && got ? Medals.nextRankWins(wins0, sp0) : null;
    const rankText = rank ? ' ' + _t("Ступень: {0}.", [Medals.rankNames()[rank - 1]]) + (nxt ? ' ' + _t("До следующей: {0 победа|победы|побед}.", [nxt - wins0]) : '') : '';
    const hiddenSecret = Medals.secretKey(id) && !got;                           // 1.6.2: скрытая медаль до получения
    const title = hiddenSecret ? _t("Скрытая медаль — условие неизвестно") : Medals.nameFor(id) + rankText + ' — ' + (got
      ? (_t("получена") + (tierOpen ? '' : _t("; цвет откроется на уровне {0} (сейчас {1})", [unlockLvl, level])) + (bonusText ? _t(". Бонус: {0}", [bonusText]) : ''))
      : _t("не открыта. Прогресс: {0} / {1}", [progress, need]));
    // значок внутри кружка: для медалей за виды — портрет существа, для остальных — число
    let glyph;
    const species = Medals.killSpecies(id), sign = species ? '' : medalSign(id, got);
    if (species) glyph = (typeof MonsterArt !== 'undefined' && MonsterArt.bust(species, 1)) || `<span class="mg-num">${(Medals.nameFor(id).split(': ')[1] || '?').slice(0, 2)}</span>`;
    else if (sign) glyph = sign;
    else if (Medals.styleKey(id)) glyph = `<span class="mg-num mg-style">${{ flawless: '✚', swift: '⚡', nomagic: '✋', onespell: '◎', alchemist: '⚗', tactician: '♜', unbroken: '⛨' }[Medals.styleKey(id)] || '★'}</span>`;
    else if (id.startsWith('daily:')) glyph = _t("<span class=\"mg-num\">{0}<small>дней</small></span>", [id.slice(6)]);
    else if (id.startsWith('spell:')) glyph = _t("<span class=\"mg-num\">{0}<small>закл.</small></span>", [id.slice(6) >= 1000 ? (id.slice(6) / 1000) + 'k' : id.slice(6)]);
    else if (id.startsWith('m:')) { const mm = Medals.masterOf(id); glyph = `<span class="mg-num">${mm ? mm.n : ''}<small>${{ craft: '⚒', depth: '▼', cut: '◆', rune: 'ᚱ', elite: '★', hatch: '🥚', arena: '⚔', pvp: '♛' }[mm && mm.s] || ''}</small></span>`; }
    else if (id.startsWith('drunk:')) glyph = _t("<span class=\"mg-num\">{0}<small>эликс.</small></span>", [id.slice(6)]);
    else if (Medals.elixirKey(id)) glyph = `<span class="mg-num mg-style">⚗</span>`;
    else if (Medals.secretKey(id)) glyph = `<span class="mg-num mg-style">${got ? '✧' : '?'}</span>`;
    else if (Medals.worldKey(id)) glyph = `<span class="mg-num mg-style">${{ visit: '⌂', chests: '🗝', caches: '◈', altars: '✦' }[Medals.worldKey(id)] || '★'}</span>`;
    else if (id.startsWith('strike:')) glyph = _t("<span class=\"mg-num\">{0}<small>Удар</small></span>", [id.slice(7)]);
    else if (id.startsWith('shot:')) glyph = _t("<span class=\"mg-num\">{0}<small>Выстрел</small></span>", [id.slice(5)]);
    else glyph = _t("<span class=\"mg-num\">{0}<small>линий</small></span>", [id.slice(id.indexOf(':') + 1)]);
    const round = `<div class="medal-round ${got ? 'got' : 'todo'} ${tierOpen ? '' : 'locked'}" data-rank="${rank}" data-tier="${tierOpen ? tier : 0}"
        style="--t:${tierColor(tier)}" data-medal="${id}" data-prog="${progress}" data-need="${need}" data-tip="${title.replace(/"/g, '&quot;')}" tabindex="0" role="button" aria-label="${title.replace(/"/g, '&quot;')}">${glyph}</div>`;
    return round;
  }
  // 1.5.9: нажатие на медаль на Стене доблести — окно «за что дают медаль»
  // 1.6.0: приз билета оформлен как награда за бой — окно с «чипами» добычи; по нажатию на вещь открывается её карточка.
  function ticketReward(r) {
    const p = r.prize || {}, chips = [], tier = Hero.tierFor(Profile.level());
    if (p.res) chips.push(`<button type="button" class="loot-chip" data-rkind="${p.res.kind}" data-rtier="${p.res.tier}" data-cap="${Bestiary.RESOURCES[p.res.kind].name} (${Tiers.get(p.res.tier).name}) ×${p.res.n}">${MonsterArt.resIcon(p.res.kind, p.res.tier)}<b>×${p.res.n}</b></button>`);
    if (p.cons) chips.push(`<button type="button" class="loot-chip" data-cap="${Gear.CONSUMABLES[p.cons].name}: ${Gear.CONSUMABLES[p.cons].desc}">${itemIcon(p.cons)}<b>+1</b></button>`);
    const it = p.item && Profile.item(p.item) ? Gear.item(Profile.item(p.item)) : null;
    if (it) chips.push(`<button type="button" class="loot-chip item r-${it.rarity}" data-uid="${p.item}" data-cap="${it.name}" style="--t:${Tiers.get(it.tier).color}">${itemIcon(it.type, '', it.id)}</button>`);
    const coins = p.coins ? `<p>${_t("Монеты: {0}", [MonsterArt.moneyHtml(p.coins)])}</p>` : '';
    const o = document.createElement('div'); o.className = 'overlay ticket-reward';
    o.innerHTML = `<div><h2>${r.kind === 'jackpot' ? _t("Джекпот!") : _t("Билет сыграл!")}</h2>${coins}${chips.length ? `<div class="loot">${chips.join('')}</div><div class="loot-cap">${it ? it.name : ''}</div>` : ''}<button type="button" class="primary to-map" data-tr-close="1">${_t("Забрать")}</button></div>`;
    o.addEventListener('click', (e) => {
      if (e.target.closest('[data-tr-close]')) return o.remove();
      const c = e.target.closest('.loot-chip'); if (!c) return;
      if (c.dataset.uid) return ItemInfo.open(c.dataset.uid);
      if (c.dataset.rkind) return ResInfo.open(c.dataset.rkind, c.dataset.rtier);
      o.querySelector('.loot-cap').textContent = c.dataset.cap || '';
    });
    document.body.appendChild(o);
  }
  function medalHow(id, got) {
    const species = Medals.killSpecies(id), n = id.slice(id.indexOf(':') + 1);
    const mm = Medals.masterOf(id);
    if (mm) return mm.s === 'craft' ? _t("Выдаётся за {0 изделие|изделия|изделий}, созданных и закалённых в Кузнице, за всё время игры.", [mm.n]) : mm.s === 'depth' ? _t("Выдаётся за достижение {0}-го этажа подземелья.", [mm.n]) : mm.s === 'cut' ? _t("Выдаётся за {0 огранка|огранки|огранок} камней и самоцветов, вставленных в гнёзда вещей.", [mm.n]) : _t("Выдаётся за {0 руна|руны|рун}, нанесённых на вещи и обновлённых у Журавля.", [mm.n]);
    return id.startsWith('spell:') ? _t("Выдаётся за {0 заклинание|заклинания|заклинаний}, применённых в победных боях, за всё время игры.", [n]) : id.startsWith('drunk:') ? _t("Выдаётся за {0 выпитый в бою эликсир|выпитых в боях эликсира|выпитых в боях эликсиров} любого вида за всё время игры.", [n]) : Medals.elixirKey(id) ? _t("Выдаётся один раз — за первый выпитый в бою «{0}».", [Elixirs.KINDS[Medals.elixirKey(id)].name]) : id.startsWith('daily:') ? _t("Выдаётся за {0 день|дня|дней} подряд, в каждый из которых вы победили в «Испытании дня».", [n]) : Medals.secretKey(id) ? (got ? _t("Секретная медаль: {0}.", [Medals.SECRET[Medals.secretKey(id)].desc]) : _t("Скрытая медаль. Условие не известно: её нужно открыть самому.")) : Medals.worldKey(id) ? _t("Выдаётся один раз: {0}.", [Medals.WORLD[Medals.worldKey(id)].desc]) : Medals.styleKey(id) ? _t("{0}. Засчитываются разные виды противников не ниже уровня героя, только полноценные победы.", [Medals.STYLE[Medals.styleKey(id)].desc]) : species ? _t("Выдаётся один раз — за первую победу над существом «{0}».", [(Medals.nameFor(id).split(': ')[1] || species)])
      : id.startsWith('strike:') ? _t("Выдаётся за {0 добивание|добивания|добиваний} противника заклинанием «Удар» за всё время игры.", [n])
      : id.startsWith('shot:') ? _t("Выдаётся за {0 добивание|добивания|добиваний} противника Выстрелом (боеприпасом) за всё время игры.", [n])
      : _t("Выдаётся за {0 собранную линию|собранные линии|собранных линий} из 5 камней за всё время игры.", [n]);
  }
  // 1.8.5: подпись медали для окна победы: название, условие, бонус
  function medalCaption(id) {
    const got = !!Profile.medals().find((m) => m.id === id);
    const bonus = Object.entries(Medals.bonusFor(id, Profile.data.bestiary) || {}).map(([k, v]) => `${STAT_NAMES_RU[k] || k} +${v}`).join(', ');
    return Medals.nameFor(id) + ' — ' + medalHow(id, got) + (bonus ? ' ' + _t("Награда: постоянный бонус {0}.", [bonus]) : '');
  }
  function medalPop(el) {
    const id = el.dataset.medal, prog = Number(el.dataset.prog) || 0, need = Number(el.dataset.need) || 1;
    const level = Profile.level(), earned = Profile.medals().find((m) => m.id === id), got = !!earned;
    const unlockLvl = Medals.tierUnlockLevel(id), species = Medals.killSpecies(id), n = id.slice(id.indexOf(':') + 1);
    const how = medalHow(id, got);
    const bonus = Object.entries(Medals.bonusFor(id, Profile.data.bestiary) || {}).map(([k, v]) => `${STAT_NAMES_RU[k] || k} +${v}`).join(', ');
    const status = got ? _t("Получена") : _t("Прогресс: {0} / {1}", [prog, need]);
    const rankLine = species ? `<p class="hint">${_t("Ступени по победам над видом (цвет кружка): {0}. Сейчас побед: {1}.", [Medals.winsLadder(species).join(', '), (Profile.data.bestiary[species] && Profile.data.bestiary[species].wins) || 0])}</p>` : '';
    const favBtn = (mid) => { const isFav = Profile.favMedals().includes(mid), full = !isFav && Profile.favMedals().length >= 3; return `<button type="button" data-act="medal-fav" data-mid="${mid}" ${full ? 'disabled' : ''}>${isFav ? _t("Убрать из избранного") : full ? _t("Избранное занято (3 из 3)") : _t("★ В избранное")}</button> `; };
    const lock = got && level < unlockLvl ? `<p class="hint">${_t("Цвет значка откроется на уровне {0} (сейчас {1}).", [unlockLvl, level])}</p>` : '';
    const html = `<div class="medal-pop-back"><div class="medal-pop" role="dialog" aria-label="${Medals.nameFor(id).replace(/"/g, '&quot;')}">
        ${id==='style:tactician'&&medalIco('tactician')?`<div class="medal-detail-art">${medalIco('tactician')}</div>`:''}<h3>${Medals.secretKey(id) && !got ? '???' : Medals.nameFor(id)}</h3><p>${how}</p>${rankLine}${bonus ? `<p>${_t("Награда: постоянный бонус {0}.", [bonus])}</p>` : ''}
        <p class="mp-status ${got ? 'got' : ''}">${status}</p><progress class="dialog-progress" max="${Math.max(1, need)}" value="${got ? Math.max(1, need) : Math.max(0, Math.min(prog, need))}" aria-label="${status}"></progress>${lock}<div class="dialog-actions">${got ? favBtn(id) : ''}<button type="button" class="primary" data-act="medal-close">${_t("Понятно")}</button></div></div></div>`;
    const old = root.querySelector('.medal-pop-back'); if (old) old.remove();
    root.querySelector('.modal').insertAdjacentHTML('beforeend', html);
  }
  const STAT_NAMES_RU = { power: _t("Сила"), health: _t("Здоровье"), armor: _t("Броня"), initiative: _t("Проворство"), ricochet: _t("Рикошет"), block: _t("Блок"), rage: _t("Ярость"), fury: _t("Ярость"), defense: _t("Броня"), cunning: _t("Хитрость") };
  const mustChoose = () => cur === 'faction' && st.fac.first;

  function mount() {
    if (root) return;
    root = document.createElement('div');
    root.className = 'modal-back';
    root.addEventListener('click', (e) => {
      const bb = e.target.closest && e.target.closest('button');
      keepScroll = !!(bb && Object.keys(bb.dataset).some((k) => /^(buy|vgCos|k?Treat|tryon|vchoice|sh$)/.test(k)));
      purchaseCoins.set(e, Profile.data.coins);
    }, true);
    root.addEventListener('click', onClick);
    root.addEventListener('click', markBought);
    root.addEventListener('toggle', (e) => { const d = e.target; if (d.classList && d.classList.contains('tgroup')) titleOpen[d.dataset.g] = d.open; if (d.classList && d.classList.contains('res-fold')) st.forgeResOpen = d.open; }, true);
    root.addEventListener('input', onInput);
    root.addEventListener('change', (e) => {
      if (cur !== 'best' || !e.target.dataset) return;
      const d = e.target.dataset;
      if (d.bsort !== undefined) st.best.sort = e.target.value;
      else if (d.btier !== undefined) st.best.findTier = e.target.value;
      else if (d.bres !== undefined) st.best.findRes = e.target.value;
      else return;
      st.best.view = 'list'; render();
    });
    // 2.0.9: свайп вниз по шапке окна закрывает его (телефон); кнопка «Закрыть» и Esc остаются
    lhDrag(root);
    let sw = null;
    root.addEventListener('touchstart', (e) => { const h = e.target.closest && e.target.closest('.modal > header'); sw = h && e.touches.length === 1 ? { y: e.touches[0].clientY, x: e.touches[0].clientX } : null; }, { passive: true });
    root.addEventListener('touchend', (e) => { if (!sw) return; const t = e.changedTouches[0]; const dy = t.clientY - sw.y, dx = Math.abs(t.clientX - sw.x); sw = null; if (dy > 90 && dx < 60 && !mustChoose()) close(); }, { passive: true });
    const drawAlbum = box => {
      const select = box.querySelector('[data-album]');
      box.querySelector('.album-body').innerHTML = albumPage(select.value);
    };
    root.addEventListener('toggle', e => {
      if (e.target.matches('details.heritage') && e.target.open) drawAlbum(e.target);
    }, true);
    root.addEventListener('change', e => {
      if (e.target.matches('[data-album]')) drawAlbum(e.target.closest('.heritage'));
    });
    root.addEventListener('change', (e) => { const sel = e.target.dataset && e.target.dataset.catsel; if (!sel) return; if (cur !== 'shop') return; if (sel === 'set') st.shop.set = e.target.value; else if (sel === 'kind') st.shop.kind = e.target.value; else if (sel === 'sort') st.shop.sort = e.target.value; else return; render(); });
    root.addEventListener('change', (e) => {
      if (cur !== 'shop' || st.shop.tab !== 'sell') return;
      const key = e.target.dataset && e.target.dataset.saleFilter;
      if (!['saleKind','saleTier','saleSort'].includes(key)) return;
      st.shop[key] = e.target.value; clearSale(st.shop); render();
    });
    root.addEventListener('change', (e) => { const id = e.target.dataset && e.target.dataset.gfNote; if (!id) return; const gg = giftsState(); if (Gifts.setNote(gg, id, e.target.value)) Profile.save(); });
    document.body.appendChild(root);
    document.addEventListener('keydown', onKey);
    ModalFocus.open(root);
  }
  function close() {
    if ((cur === 'lighthouse' || wikiReturnScreen === 'lighthouse') && !lhMayLeave()) return;
    if (wikiReturnScreen === 'lighthouse') lhLeave(st.lighthouse);
    clearCatalog();
    rememberPosition();
    if (fabIO) { fabIO.disconnect(); fabIO = null; }
    if (cur === 'lighthouse') lhLeave(st.lighthouse);
    st.alchemist.receipt = null;
    st.alchemist.msg = '';
    if (root) { ModalFocus.close(root); root.remove(); root = null; }
    document.removeEventListener('keydown', onKey);
    cur = null;
    wikiReturnScreen = null;
    try { if (typeof MapView !== 'undefined' && MapView.refreshMonsters) MapView.refreshMonsters(); } catch (e) { /* вне карты */ }   // 2.4.5: подсветка источников для закладок рецептов
  }
  const onKey = (e) => {
    if (e.key !== 'Escape' || mustChoose()) return;
    const preview = root?.querySelector('.tryon-back');
    if (preview) preview.remove(); else close();
  };
  let wikiReturnScreen = null;
  const wikiHelpTopics = { shop: 'gear', forge: 'forge', best: 'bestiary', kennel: 'pets', alchemist: 'elixirs', village: 'village', arena: 'arena', library: 'runes', jeweler: 'gems', lighthouse: 'lighthouse', market: 'resources' };
  function openWikiHelp(from) {
    if (!wikiHelpTopics[from] || !Wiki.find(wikiHelpTopics[from])) return;
    rememberPosition();
    wikiReturnScreen = from;
    st.wiki.art = wikiHelpTopics[from];
    st.wiki.hist = [];
    st.wiki.positions = [];
    cur = 'wiki';
    render();
    const body = root && root.querySelector('.screen-body'); if (body) body.scrollTop = 0;
  }
  function returnWikiHelp() {
    if (!wikiReturnScreen) return false;
    const previous = wikiReturnScreen;
    wikiReturnScreen = null;
    st.wiki.art = null;
    st.wiki.hist = [];
    st.wiki.positions = [];
    cur = previous;
    render();
    restorePosition();
    return true;
  }
  // Позиция списков хранится только на время игровой сессии, отдельно для каждого раздела.
  // Не вмешиваемся в мини-игры, регистрацию и собственную историю навигации базы знаний.
  const scrollScreens = new Set(['shop', 'forge', 'library', 'market', 'kennel', 'alchemist', 'village', 'valor', 'best', 'jeweler']);
  const scrollPositions = new Map();
  function positionKey() {
    if (!scrollScreens.has(cur)) return null;
    const s = st[cur] || {};
    return [cur, s.tab || '', s.view || '', s.sel || '', s.section || ''].join(':');
  }
  function rememberPosition() {
    const key = positionKey(), body = root && root.querySelector('.screen-body');
    if (key && body) scrollPositions.set(key, body.scrollTop);
  }
  function restorePosition() {
    const key = positionKey(), body = root && root.querySelector('.screen-body');
    if (key && body && scrollPositions.has(key)) body.scrollTop = scrollPositions.get(key);
  }
  function open(id, shopSection) {
    if ((cur === 'lighthouse' || wikiReturnScreen === 'lighthouse') && id !== cur && id !== 'lighthouse') {
      if (!lhMayLeave()) return;
      lhLeave(st.lighthouse);
    }
    if (root && id !== cur) rememberPosition();
    if (id !== 'alchemist') st.alchemist.receipt = null;
    if (id === 'shop' && (id !== cur || shopSection)) { st.shop.section = shopSection || 'gear'; clearSale(st.shop); }
    mount();
    if (id !== 'wiki') wikiReturnScreen = null;
    cur = id;
    render();
    restorePosition();
  }
  const titleOpen = {};      // 1.8.4: какие группы титулов развёрнуты (запоминается, пока открыта страница)
  let keepScroll = false;
  // 2.1.2: рядом с «Купить» в Лавке появляется «за ✦N» (расходники и ресурсы)
  // Значки лакомств, яиц, амулетов и снаряжения питомца: подставляются в карточки зверинца по названию.
  function petIcons() {
    if (typeof Art === 'undefined' || typeof Pets === 'undefined' || !root.querySelector('.card-list')) return;
    const map = new Map();
    const add = (obj, pre) => Object.keys(obj || {}).forEach((k) => { if (obj[k] && obj[k].name && Art.has('items/pet-' + pre + '-' + k)) map.set(obj[k].name, 'items/pet-' + pre + '-' + k); });
    add(Pets.TREATS, 'treat'); add(Pets.AMULETS, 'amulet'); add(Pets.GEAR, 'gear'); add(Pets.EGGS, 'egg');
    root.querySelectorAll('.card .item-title').forEach((t) => {
      const card = t.closest('.card'); if (!card || card.querySelector(':scope > .pet-ic')) return;
      const txt = t.textContent.trim();
      for (const [name, key] of map) if (txt === name || txt.startsWith(name + ' ')) { card.insertAdjacentHTML('afterbegin', `<img class="pet-ic" src="${Art.url(key)}" alt="" draggable="false">`); break; }
    });
  }
  function sparkButtons() {
    if (cur !== 'shop' || st.shop.tab !== 'buy' || !Spark.available()) return;
    if (!Spark.state.loaded) { Spark.refresh().then(() => { if (cur === 'shop') render(); }); return; }
    root.querySelectorAll('[data-buy-cons],[data-buy-res]').forEach((btn) => {
      const d = btn.dataset, n = Math.max(1, Number(d.n) || 1);
      const total = d.buyCons ? buyPrice(Gear.bulkPrice(consPrice(d.buyCons), n)) : Gear.bulkPrice(buyPrice(Bestiary.resPrice(d.buyRes, Math.min(st.shop.resTier, Profile.shopTop())) * RES_BUY_MARKUP), n);
      const sp = Spark.sparksFor(total), nb = document.createElement('button');
      nb.type = 'button'; nb.className = 'spark-buy'; nb.dataset[d.buyCons ? 'spCons' : 'spRes'] = d.buyCons || d.buyRes; nb.dataset.n = n; nb.dataset.sp = sp;
      nb.innerHTML = Spark.html(sp); nb.disabled = Spark.state.balance < sp; btn.after(nb);
    });
  }
  // 2.4.3: «умная» перерисовка мини-игр: новое дерево собирается отдельно и накладывается на прежнее — неизменные клетки, картинки и фон остаются теми же узлами (не мигают).
  // Узлы с анимацией (падение, обмен, всплеск) заменяются целиком, чтобы анимация проигрывалась заново.
  const ANIM = /\b(swap|fall|pop|plus|flash|hit|boom)\b/;
  function morph(a, b) {
    const ac = [...a.childNodes], bc = [...b.childNodes];
    for (let i = 0; i < bc.length; i++) {
      const x = ac[i], y = bc[i];
      if (!x) { a.appendChild(y); continue; }
      if (x.nodeType !== y.nodeType || (x.nodeType === 1 && (x.tagName !== y.tagName || ANIM.test(y.getAttribute('class') || '') || y.hasAttribute('data-lhfresh')))) { a.replaceChild(y, x); continue; }
      if (x.nodeType === 3 || x.nodeType === 8) { if (x.data !== y.data) x.data = y.data; continue; }
      for (const at of [...x.attributes]) if (!y.hasAttribute(at.name)) x.removeAttribute(at.name);
      for (const at of [...y.attributes]) if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
      if (x.tagName === 'INPUT' || x.tagName === 'TEXTAREA') continue;
      morph(x, y);
    }
    for (let i = ac.length - 1; i >= bc.length; i--) a.removeChild(ac[i]);
  }
  function patchRender(html) {
    const real = root, tmp = document.createElement('div'); tmp.innerHTML = html;
    root = tmp;
    try { addTip(); addScene(); markNeeds(); markToasts(); } finally { root = real; }
    morph(real, tmp);
  }
  function render() {
    if (root && cur) {
      const keepNow = keepScroll || !!root.querySelector('.ch-board');   // 2.0.9: шахматы — поле не прыгает после хода/нажатия
      const sb = keepNow && root.querySelector('.screen-body'), top = sb ? sb.scrollTop : 0;
      clearCatalog();
      const html = SCREENS[cur].html();
      if (html.includes('lh-board') && root.querySelector('.lh-board') && !root.querySelector('.ch-board')) patchRender(html);   // 2.4.3: мини-игры не пересоздаются целиком после каждого хода — иначе мигают
      else { root.innerHTML = html; addTip(); addScene(); markNeeds(); petIcons(); sparkButtons(); markToasts(); chessAnimate(); basketFab(); if (cur === 'valor') valorDecorate(); }
      if (cur === 'lighthouse' && st.lighthouse.game?.demo) {
        const cells = root.querySelectorAll('.lh-stage .lh-cell');
        st.lighthouse.game.example.forEach((i,n) => { if (cells[i]) { cells[i].classList.add('lh-example'); cells[i].dataset.guide = n; } });
      }
      if (root.querySelector('.ch-promo')) root.querySelector('.ch-promo').scrollIntoView({block:'nearest'});
      decorateWorkshop();
      decorateBrewReceipt();
      decorateKennel();
      if (cur === 'market') applyMarketQuery();
      if (cur === 'shop' && st.shop.tab === 'sell') applySaleQuery();
      root.querySelectorAll('.tabs:not(.sub)').forEach((t) => { const on = t.querySelector('button.on'); if (on && t.scrollWidth > t.clientWidth + 2) t.scrollLeft = Math.max(0, on.offsetLeft - 24); });   // 2.0.9: активная вкладка видна
      if (keepNow) { const nb = root.querySelector('.screen-body'); if (nb) nb.scrollTop = top; keepScroll = false; }
    }
  }
  // Однократное подтверждение фактически совершённой покупки или работы.
  let workshopSuccess = null;
  // Оригинальные предметные иллюстрации для рабочих мест кузницы; заголовки берём из самих вкладок.
  const FORGE_ART = {
    upgrade: 'gems/ruby', craft: 'ui/medal-craft', temper: 'spells/temper', refit: 'items/hammer',
    ammo: 'items/ammo-bolt', compass: 'items/arrow-home', swap: 'resources/ore', repair: 'items/ancient-shield'
  };
  const FORGE_SAY = {
    upgrade: () => _t("Выбирай вещь, чтобы увидеть улучшение заранее."),
    craft: () => _t("Проверь чертёж и подготовь материалы."),
    temper: () => _t("Закалка усилит вещь до доступного предела."),
    refit: () => _t("Перековка позволит надеть вещь раньше."),
    ammo: () => _t("Выбирай подходящий ресурс для варки."),
    compass: () => _t("Подготовь стрелки для дальней дороги."),
    swap: () => _t("Здесь можно обменять ресурсы соседних цветов."),
    repair: () => _t("Вернём снаряжению прочность.")
  };
  function decorateForgeStations(modal) {
    const nav = modal.querySelector('.tabs:not(.sub)');
    if (!nav) return;
    nav.classList.add('forge-stations');
    for (const btn of nav.querySelectorAll('button[data-tab]')) {
      const art = FORGE_ART[btn.dataset.tab];
      btn.setAttribute('aria-pressed', String(btn.classList.contains('on')));
      if (!art || !Art.has(art)) continue;
      const img = document.createElement('img'); img.loading = 'lazy'; img.decoding = 'async'; img.src = Art.url(art); img.alt = ''; img.draggable = false;
      const label = document.createElement('span'); label.textContent = btn.textContent;
      btn.replaceChildren(img, label);
    }
    const selected = nav.querySelector('button.on');
    const stock = modal.querySelector('.screen-body > .stock-line');
    if (selected && stock) {
      const scene = document.createElement('div'); scene.className = 'forge-scene-banner';
      const title = document.createElement('strong'); title.textContent = selected.textContent;
      const portrait = document.createElement('img'); portrait.className = 'forge-master-portrait'; portrait.src = Art.url('npc/forge-master-portrait'); portrait.alt = '';
      const speech = document.createElement('div'); speech.className = 'forge-master-speech';
      const line = document.createElement('p'); const phrase = FORGE_SAY[selected.dataset.tab]; line.textContent = phrase ? phrase() : '';
      speech.append(title, line); scene.append(portrait, speech);
      const tip = modal.querySelector('.screen-body > .tip-q');
      if (tip) scene.append(tip);
      stock.before(scene);
      requestAnimationFrame(() => {
        for(const strip of [nav,modal.querySelector(".forge-filter + .tabs.sub")]) {
          if(!strip?.isConnected || strip.scrollWidth <= strip.clientWidth) continue;
          const active = strip.querySelector("button.on");
          if (!active) continue;
          const tab = active.getBoundingClientRect(), box = strip.getBoundingClientRect();
          strip.scrollLeft += tab.left + tab.width / 2 - box.left - box.width / 2;
        }
      });
    }
  }
  function decorateWorkshop() {
    if (cur !== 'forge' && cur !== 'shop') return;
    const modal = root.querySelector('.modal');
    if (!modal) return;
    modal.classList.add(cur === 'forge' ? 'forge-workshop' : 'shop-workshop');
    if (workshopSuccess === cur) {
      const notice = modal.querySelector('.gear-toast');
      workshopSuccess = null;
      if (notice) {
        notice.classList.add('workshop-success', cur === 'forge' ? 'forge-spark' : 'shop-seal');
        notice.setAttribute('role', 'status');
        if (cur === 'forge' && typeof Sound !== 'undefined' && typeof Sound.forge === 'function') Sound.forge();
      }
    }
    if (cur === 'forge') {
      modal.dataset.forgeTab = st.forge.tab;
      for (const info of modal.querySelectorAll(".card > .card-info[data-info-item]")) {
        const icon = info.parentElement.querySelector(":scope > .icon-wrap");
        if (!icon) continue;
        for (const key of ["role","tabindex","title","aria-label","data-info-item"]) {
          if (info.hasAttribute(key)) icon.setAttribute(key, info.getAttribute(key));
        }
        info.remove();
      }
      decorateForgeStations(modal);
      const split = modal.querySelector('.forge-split'), detail = split && split.querySelector('.forge-detail');
      if (!detail) return;
      const cards = [...detail.querySelectorAll(':scope > .card')];
      if (cards.length === 2) {
        cards[0].classList.add('forge-before'); cards[1].classList.add('forge-result');
        for (const [i, label] of [[0, _t("было")], [1, _t("станет")]]) {
          const tag = document.createElement('span'); tag.className = 'forge-stage-label'; tag.textContent = label; cards[i].prepend(tag);
        }
        detail.classList.add('forge-comparing');
      }
      if (st.forge.tab !== 'upgrade') return;
      const costs = detail.querySelector('.costs');
      if (!costs) return;
      const materials = document.createElement('section'); materials.className = 'forge-materials forge-upgrade-materials';
      const entry = Profile.item(st.forge.sel);
      const ref = { mode: 'upgrade', entry };
      const cost = entry && (Forge.hasPlan(ref) ? forgeCost(planOfRef(ref)) : forgeCost(Gear.upgradeCost(entry)));
      if (cost) materials.insertAdjacentHTML('beforeend', forgeSummary(cost));
      const heading = costs.previousElementSibling;
      if (heading && heading.tagName === 'H3') materials.append(heading);
      for (const node of [...detail.children].slice([...detail.children].indexOf(costs))) materials.append(node);
      detail.append(materials);
      detail.classList.add('forge-detail-workbench');

    } else if (st.shop.tab === 'buy') {
      const list = modal.querySelector('.cat-search');
      const catalog = list && modal.querySelector('.cat-search ~ .card-list');
      if (!catalog) return;
      catalog.classList.add('shop-catalog');
      catalog.classList.toggle('shop-grid-view', st.shop.catalogView !== 'list');
      const bar = document.createElement('div'); bar.className = 'shop-view-controls';
      for (const [key, label] of [['grid', _t("Витрина")], ['list', _t("Список")], ['affordable', _t("По карману")]]) {
        const btn = document.createElement('button'); btn.type = 'button'; btn.dataset.shopView = key; uiIconButton(btn,key,label);
        const active = key === 'affordable' ? !!st.shop.affordable : (st.shop.catalogView || 'grid') === key;
        btn.classList.toggle('on', active); btn.setAttribute('aria-pressed', String(active)); bar.append(btn);
      }
      const sort = document.createElement('label'); sort.className = 'shop-sort'; sort.textContent = _t("Сортировка") + ' ';
      const select = document.createElement('select'); select.dataset.catsel = 'sort';
      for (const [value, name] of [['order', _t("По порядку")], ['name', _t("По названию")], ['price', _t("По стоимости") + ' ↑'], ['price-desc', _t("По стоимости") + ' ↓']]) { const opt = document.createElement('option'); opt.value = value; opt.textContent = name; select.append(opt); }
      select.value = st.shop.sort || 'order'; sort.append(select); bar.append(sort);
      const reset = document.createElement('button'); reset.type = 'button'; reset.dataset.shopView = 'reset'; uiIconButton(reset,'reset',_t("Сбросить фильтры")); bar.append(reset);
      list.after(bar); applyShopQuery();
      if (typeof ShopRevision !== "undefined") ShopRevision.enhance(modal, st.shop);
    }
  }
  // 1.8.1: у окон без своего фона (деревня, справка, стена доблести) он подхватывается, как только картинка ui/bg-<имя> есть в игре
  // Индивидуальные акценты зданий на существующих фонах и портретах.
  const SCENE_THEMES = new Set(['tavern', 'mill', 'lighthouse', 'library', 'artistWorkshop', 'jeweler', 'junker', 'kennel', 'alchemist', 'market', 'village', 'arena', 'bank', 'valor', 'best']);
  function addScene() {
    const modal = root.querySelector('.modal');
    if (modal && SCENE_THEMES.has(cur)) {
      modal.classList.add('scene-theme');
      modal.dataset.scene = cur;
    }
    const b = root.querySelector('.screen-body');
    if (!b || b.getAttribute('style') || typeof Art === 'undefined' || !Art.hasScene(cur)) return;
    b.style.cssText = `background-image:linear-gradient(180deg, rgba(20,16,10,.7), rgba(20,16,10,.88)), url('${Art.sceneUrl(cur)}');background-size:cover;background-position:center`;
  }
  // Иллюстрации питомника из существующей коллекции, без изменения действий.
  function decorateKennel() {
    if (cur !== 'kennel') return;
    const modal = root.querySelector('.modal');
    if (!modal) return;
    const pet = Profile.pet(), inc = Profile.incubator();
    const addArt = (button, key, kind) => {
      const card = button.closest('.card');
      if (!card || !Art.has(key)) return;
      card.classList.add('kennel-illustrated');
      card.dataset.kennelKind = kind;
      if (card.querySelector('.kennel-art')) return;
      const art = document.createElement('span');
      art.className = 'kennel-art'; art.setAttribute('aria-hidden','true');
      const img = document.createElement('img'); img.loading = 'lazy'; img.decoding = 'async'; img.src = Art.url(key); img.alt = ''; img.draggable = false;
      art.append(img); card.prepend(art);
      card.querySelector('.act-ic')?.remove();
      card.querySelector(':scope > .pet-ic')?.remove();
    };
    modal.querySelectorAll('[data-k-act],[data-k-study],[data-k-treat],[data-k-hatch],[data-k-collect]').forEach(b => {
      const d = b.dataset;
      if (d.kAct || (d.kStudy && pet)) addArt(b, 'ui/act-' + (d.kAct || pet.studyKind || 'study'), 'activity');
      else if (d.kTreat) addArt(b, 'items/pet-treat-' + d.kTreat, 'treat');
      else if (d.kHatch || (d.kCollect && inc)) addArt(b, 'items/pet-egg-' + (d.kHatch || inc.egg), 'egg');
    });
    const chooser = modal.querySelector('[data-k-choose]')?.parentElement;
    if (chooser) { chooser.classList.add('kennel-companions'); chooser.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed',String(b.classList.contains('on')))); }
    const diary = modal.querySelector('.pet-diary'), overview = modal.querySelector('.pet-overview');
    if (diary && overview) overview.after(diary);
    if (inc) {
      const card = modal.querySelector('[data-k-collect]')?.closest('.card');
      if (card) {
        const progress = document.createElement('progress');
        progress.className = 'kennel-hatch-progress'; progress.max = Pets.HATCH_BATTLES;
        progress.value = Math.max(0,Math.min(Pets.HATCH_BATTLES,Pets.HATCH_BATTLES-inc.left));
        progress.setAttribute('aria-label',Pets.EGGS[inc.egg].name); card.querySelector('.card-body')?.append(progress);
      }
    }
  }
  // 1.8.4: после нажатия «Купить» строка на секунду загорается зелёным, на кнопке — «✓ Куплено»: видно, куда ушла покупка, даже если список длинный.
  const purchaseCoins = new WeakMap();
  function markBought(e) {
    const b = e.target.closest && e.target.closest('button');
    if (!b || !root || !(Profile.data.coins < purchaseCoins.get(e))) return;
    const ent = Object.entries(b.dataset).find(([k]) => /^(buy|vgCos|k?Treat)/.test(k));
    if (!ent) return;
    const attr = 'data-' + ent[0].replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), val = ent[1];
    const nb = [...root.querySelectorAll('[' + attr + ']')].find((x) => x.getAttribute(attr) === val && x.dataset.n === b.dataset.n);
    if (!nb) return;
    const row = nb.closest('.card, .shop-row, li, .row') || nb.parentNode;
    if (nb === b) return;
    row.classList.add('just-bought');
    // Не менять содержимое кнопки: цена, значки и обработчики остаются на месте.
    nb.classList.add('bought-flash');
    setTimeout(() => { nb.classList.remove('bought-flash'); row.classList.remove('just-bought'); }, 1600);
  }
  // 1.8.4: плашка подтверждения зелёная с галочкой; сообщения-отказы («Не хватает…», «нельзя…») — жёлтые, без галочки
  function markToasts() {
    for (const t of root.querySelectorAll('.gear-toast')) {
      t.classList.toggle('warn', /не хват|нельзя|недоступ|нет |нужн|сначала|не получ|не удал|уже |not enough|cannot|can't|unavailable|\bneed\b|\bfirst\b|\balready\b|failed/i.test(t.textContent));
      t.setAttribute('role', 'status');
      t.setAttribute('aria-atomic', 'true');
    }
  }
  // 1.8.1: недоступная «Сварить» подписывает причину прямо на кнопке
  function markNeeds() {
    for (const bt of root.querySelectorAll('button[data-why]')) { bt.classList.add('need'); bt.textContent = bt.dataset.why === 'coin' ? _t("Не хватает монет") : _t("Не хватает ресурсов"); }
  }
  // 1.5.4: подсказка при первом входе в здание (вместо экскурсии по деревне в обучении). Опытным героям — не показываем.
  const TIPS = {
    shop: _t("<b>Лавка.</b> Покупка и продажа вещей, зелий, свитков и ресурсов. Весь ассортимент всегда в продаже; вещи собраны по комплектам, есть примерка."),
    forge: _t("<b>Кузница.</b> Улучшает цвет вещей (от Красного до Обсидианового) и создаёт новые из ресурсов, что выпадают из существ."),
    tavern: _t("<b>Таверна.</b> Гоблин-трактирщик даёт задания — первое уже ждёт тебя: «Первая кровь». Ещё задания есть у Мельника-мыша на Мельнице."),
    best: _t("<b>Охотники.</b> Бестиарий: всё о встреченных существах — их приёмы, добыча и твой шанс на победу."),
    library: _t("<b>Библиотека</b> — мой дом. Здесь летопись <b>осколков Великого Сердца</b>: их хранят стражи с коронами на карте — собери четыре, и проснётся последний. Ещё тут поручение дня и учебные бои. Если что-то забудешь — приходи, проведу обучение заново."),
    jeweler: _t("<b>Ювелирная лавка.</b> Сорока-ювелир гранит самоцветы стражей подземелья, сплавляет печати и скупает камни."),
    artistWorkshop: _t("<b>Мастерская художника.</b> Журавль рисует руны под ваш уровень, наносит их на вещи (до двух на вещь) и обновляет старые. Он же продаёт пробойник для гнёзд под самоцветы."),
    mill: _t("<b>Мельница.</b> Мельник-мышь даёт задания и делится мышиной мудростью."),
    junker: _t("<b>Хижина старьёвщика.</b> Скупает ненужные вещи разом — дешевле Лавки, зато не глядя."),
    market: _t("<b>Торговые ряды.</b> Выставляйте вещи и ресурсы на продажу — покупатели находятся со временем."),
    village: _t("<b>Улучшения деревни.</b> Золото можно вложить в здания — улучшения остаются навсегда. В Гардеробе — титулы и рамки портрета."),
    arena: _t("<b>Арена.</b> Тени — копии героев других народов: побеждайте, чтобы подниматься в рангах и получать титулы. А Испытание дня — одно поле и один противник на всех."),
    // 2.0.9: подсказки к окнам, где их не было
    lighthouse: _t("<b>Маяк.</b> Хранитель предлагает мини-игры: за каждый раунд даются жетоны, на жетоны — билеты и украшения визитки. Боевых вещей здесь нет. Подробности — в «Базе знаний»."),
    wreck: _t("<b>Кораблекрушение.</b> Бригантину нужно починить материалами и вытащить с мели — тогда можно плыть на Затерянный остров."),
    bank: _t("<b>Банк.</b> Вклад приносит проценты за серию заходов. Вклад ограничен потолком, который растёт вместе с вами."),
    valor: _t("<b>Доблесть.</b> Здесь собраны медали за подвиги. Любимую медаль можно отметить — она будет на виду."),
    kennel: _t("<b>Питомник.</b> Победив зверя достаточное число раз, его можно приручить. Здесь выбирают спутника для боя, ухаживают за ним и высиживают яйца."),
    alchemist: _t("<b>Алхимик.</b> Превращает ресурсы в зелья и эликсиры за небольшую плату."),
  };
  function addTip() {
    const t = TIPS[cur], d = Profile.data;
    if (!t || ((d.wins || 0) >= 30 && !(d.tips && d.tips['b:' + cur]))) return;   // закрытая подсказка остаётся печатью «?»
    const body = root.querySelector('.screen-body');
    if (body && !body.querySelector('.ch-board, .lh-stage, .puzzle-room')) body.insertAdjacentHTML('afterbegin', tipBox('b:' + cur, t));
  }
  function onClick(e) {
    if (e.target === root) { if (!mustChoose()) close(); return; }
    const fb = e.target.closest('[data-act=medal-fav]');
    if (fb) { Profile.toggleFavMedal(fb.dataset.mid); const pb = root.querySelector('.medal-pop-back'); if (pb) pb.remove(); if (typeof onEconomyChanged === 'function') onEconomyChanged(); return render(); }
    const mp = e.target.closest('.medal-pop-back');
    if (mp && (e.target === mp || e.target.closest('[data-act=medal-close]'))) { mp.remove(); return; }
    const mt = e.target.closest('[data-medal]');
    if (mt && cur === 'valor') return medalPop(mt);
    const tb = e.target.closest('.tryon-back');                          // 1.6.5: примерка — закрыть по подложке или кнопке «Назад»
    if (tb && (e.target === tb || e.target.closest('[data-act=tryon-close]'))) { tb.remove(); return; }
    const tp = e.target.closest('.tip-box p');                           // 1.8.2: подсказка обрезана — тап раскрывает целиком
    if (tp) { tp.parentNode.classList.toggle('open'); return; }
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.act === 'wiki-context') return openWikiHelp(cur);
    if (b.dataset.act === 'close') { if (cur === 'wiki' && returnWikiHelp()) return; return close(); }
    if (b.dataset.materialFind && cur === 'forge') {
      const [kind, tierText] = b.dataset.materialFind.split(':'), tier = Number(tierText);
      if (!Bestiary.RESOURCES[kind] || !Number.isInteger(tier) || tier < 1 || tier > Tiers.MAX || MapView.inBattle) return;
      if (Bestiary.resourcesWeak(tier, Hero.tierFor(Profile.level()))) {
        st.shop.tab = 'buy'; st.shop.resTier = tier; open('shop', 'resources');
        const target = root.querySelector('[data-buy-res="' + kind + '"]')?.closest('.card');
        if (target) { target.classList.add('material-target'); target.scrollIntoView({block:'center'}); }
        return;
      }
      close(); MapView.focusResource(kind,tier); return;
    }
    if (b.dataset.wearUid) {
      if (!root?.contains(b)) return;
      const err = Inventory.equipUid(b.dataset.wearUid);
      if (err) { b.textContent = err; b.disabled = true; return; }
      st[cur].msg = _t("Надето");
      return changed();
    }
    if (b.dataset.tryon && cur) return openTryOn(b.dataset.tryon);
    if (b.dataset.tipShow) { if (Profile.data.tips) delete Profile.data.tips[b.dataset.tipShow]; Profile.save(); return render(); }
    if (b.dataset.tip) { Profile.data.tips = Profile.data.tips || {}; Profile.data.tips[b.dataset.tip] = true; Profile.save(); return render(); }
    if (!SCREENS[cur]) return;                    // 1.6.5 (A2-17): окно уже закрыто, а кнопка ещё жива — клик ничего не делает, а не бросает ошибку
    SCREENS[cur].click(b);
  }
  // Ввод ника: правим состояние и вручную включаем/выключаем кнопку «Начать», не перерисовывая
  // весь экран (иначе поле теряет фокус и курсор при каждой букве).
  // 2.0.9: плавающая кнопка «Корзина (N) · цена», пока сама корзина ниже экрана
  let fabIO = null;
  function basketFab() {
    if (fabIO) { fabIO.disconnect(); fabIO = null; }
    root.querySelectorAll('.sh-fab').forEach((x) => x.remove());
    const bk = root.querySelector('.sh-basket:not(.empty)');
    if (!bk || typeof IntersectionObserver !== 'function') return;
    const n = bk.querySelectorAll('.sh-line').length, tot = bk.querySelector('.sh-total span');
    const fab = document.createElement('button');
    fab.type = 'button'; fab.className = 'sh-fab'; fab.hidden = true;
    fab.textContent = _t("Корзина ({0}) · {1}", [n, (tot ? tot.textContent.replace(/^[^:]*:\s*/, '') : '')]);
    fab.addEventListener('click', () => bk.scrollIntoView({ block: 'end', behavior: 'smooth' }));
    (root.querySelector('.modal') || root).appendChild(fab);
    fabIO = new IntersectionObserver((es) => { fab.hidden = es[0].isIntersecting; });
    fabIO.observe(bk);
  }
  let batch = null, catalogObserver = null;
  function clearCatalog() {
    if (catalogObserver) catalogObserver.disconnect();
    catalogObserver = batch = null;
  }
  function loadMoreProducts(all = false) {
    if (!batch || !batch.more?.isConnected) return;
    const { bases, card, more } = batch;
    const end = all ? bases.length : Math.min(bases.length, batch.offset + 12);
    more.insertAdjacentHTML('beforebegin', bases.slice(batch.offset, end).map(card).join(''));
    batch.offset = end;
    st.shop.loaded = end;
    if (end === bases.length) { more.remove(); clearCatalog(); }
  }
  function applyShopQuery() {
    const q = (cur === 'shop' && st.shop.q || '').trim().toLowerCase();
    if (cur !== 'shop' || st.shop.tab !== 'buy') return;
    const catalog = root.querySelector('.shop-gear .cat-search ~ .card-list'); if (!catalog) return;
    if (batch && (q || st.shop.affordable)) loadMoreProducts(true);
    if (batch && !batch.more) {
      const more = document.createElement('button');
      more.type = 'button'; more.textContent = _t("Показать ещё товары");
      more.className = 'catalog-more'; more.style.gridColumn = '1 / -1';
      batch.more = more;
      catalog.append(more);
      more.addEventListener('click', () => loadMoreProducts());
      if (typeof IntersectionObserver !== 'undefined') {
        catalogObserver = new IntersectionObserver(entries => {
          if (batch?.more === more && entries.some(e => e.isIntersecting)) loadMoreProducts();
        }, {root: catalog.closest('.screen-body'), rootMargin:'350px'});
        catalogObserver.observe(more);
      }
    }
    const cards = [...catalog.querySelectorAll(':scope > .card')].filter(c => c.querySelector('[data-buy-cat]'));
    for (const c of cards) {
      const buy = c.querySelector('[data-buy-cat]');
      c.hidden = (!!q && !(typeof Wiki !== 'undefined' && Wiki.qmatch ? Wiki.qmatch(c.textContent, q) : c.textContent.toLowerCase().includes(q))) || !!(st.shop.affordable && buy.disabled);
    }
    const summary = root.querySelector('.shop-count');
    const total = batch ? batch.bases.length : cards.length;
    const found = batch ? total : cards.filter(c => !c.hidden).length;
    if (summary) summary.textContent = found ? _t("Найдено вещей: {0} из {1}", [found, total]) : _t("Нет подходящих вещей");
  }
  function onInput(e) {
    if (cur === 'market' && e.target.dataset.mkq !== undefined) { st.market.q = e.target.value; applyMarketQuery(); return; }
    if (cur === 'valor' && e.target.dataset.vq !== undefined) { st.valor.q = e.target.value; valorFilter(); return; }
    if (cur === 'shop' && e.target.dataset.saleSearch !== undefined) {
      st.shop.saleQ = e.target.value; clearSale(st.shop); applySaleQuery(); return;
    }
    if (cur === 'shop' && e.target.dataset.shq !== undefined) {
      st.shop.q = e.target.value;
      if (st.shop.q.trim() && st.shop.set !== 'all') {   // 2.2.7: поиск ищет по всем комплектам, а не только по выбранному
        st.shop.set = 'all'; render();
        const i = root.querySelector('[data-shq]'); if (i) { i.focus(); try { i.setSelectionRange(i.value.length, i.value.length); } catch (er) { /* не поле ввода */ } }
      }
      applyShopQuery(); return;
    }
    if (cur === 'best' && (e.target.dataset.bq !== undefined || e.target.dataset.bfam !== undefined)) {   // поиск и семейство: обновляем только плитки, чтобы не терять ввод
      const bs = st.best;
      if (e.target.dataset.bq !== undefined) bs.q = e.target.value; else bs.fam = e.target.value;
      const lst = root.querySelector('.beast-list');
      if (lst) lst.innerHTML = bestTiles(bs, Profile.species());
      const count=root.querySelector('.beast-result-count');if(count)count.textContent=_t("Найдено: {0}",[bestVisible(bs,Profile.species()).length]);
      return;
    }
    if (cur === 'wiki' && e.target.dataset.wq !== undefined) {
      st.wiki.q = e.target.value;
      const r = root.querySelector('.wiki-res'); if (r) r.innerHTML = wikiList(st.wiki.q);
      return;
    }
    if (cur !== 'faction' || e.target.dataset.nick === undefined) return;
    st.fac.name = e.target.value;
    const btn = root.querySelector('[data-act="start"]');
    if (btn) btn.disabled = !canStartGame();
    const why = root.querySelector('.start-why');
    if (why) { why.textContent = startStatus(); why.classList.toggle('ok', canStartGame()); }
  }
  const canStartGame = () => !!(st.fac.name && st.fac.name.trim() && st.fac.gender && st.fac.picked);
  const startStatus = () => canStartGame() ? _t("Всё готово — нажмите «Начать игру!»") : !st.fac.name.trim() && !st.fac.gender ? _t("Введите ник и выберите пол героя") : !st.fac.name.trim() ? _t("Введите ник героя") : _t("Выберите пол героя");
  const head = (title, wallet=money(Profile.data.coins)) => `<header class="window-head"><div class="window-head-left"><span class="wallet-head">${wallet}</span></div><h2>${title}</h2><div class="window-head-right">${wikiHelpTopics[cur] ? `<button type="button" class="wiki-context-help" data-act="wiki-context" title="${_t("Открыть статью в базе знаний")}" aria-label="${_t("Открыть статью в базе знаний")}">?</button>` : ''}<button type="button" class="close" data-act="close">${_t("Закрыть")}</button></div></header>`;
  const tabs = (items, active) => `<div class="tabs">${items.map((it) => !it ? '<span class="tab-sep" aria-hidden="true"></span>' : (([k, label]) => `<button type="button" class="${k === active ? 'on' : ''}" data-tab="${k}">${label}</button>`)(it)).join('')}</div>`;
  const tierPicker = (max, active, attr) => `<div class="tier-picker">${Tiers.LIST.map((t) => `<button type="button" class="tp ${t.id === active ? 'on' : ''}" data-tier="${t.id}" style="--t:${t.color};--ti:${t.ink}" ${t.id > max ? 'disabled' : ''} data-${attr}="${t.id}" title="${t.name}">${t.id}</button>`).join('')}</div>`;
  // Короткая подсказка при первом открытии окна; гаснет по кнопке «Понятно» (Profile.data.tips)
  const tipBox = (id, text) => (Profile.data.tips && Profile.data.tips[id]) ? `<button type="button" class="tip-q" data-tip-show="${id}" title="${_t("Подсказка")}" aria-label="${_t("Подсказка")}">?</button>` : _t("<div class=\"tip-box\"><p><b>Подсказка.</b> {0}</p><button type=\"button\" data-tip=\"{1}\">Понятно</button></div>", [text, id]);
  const changed = () => { if (typeof onEconomyChanged === 'function') onEconomyChanged(); render(); };
  // Приручение (см. pets.js): прогресс/кнопка в карточке вида бестиария, показывается только для приручаемого
  // семейства («Звери»). Текущий питомец (если это его вид) — с прочностью и кнопкой ремонта.
  function tameBox(id) {
    if (!Pets.isTameableSpecies(id)) return '';
    const cur = Profile.tamedPet();
    if (cur && cur.speciesId === id) {
      const dur = `${cur.durability}/${cur.maxDurability}`;
      return _t("<div class=\"ability-box\"><b>Питомец: {0}</b><span>Прочность: {1}{2}</span>\n        {3}</div>", [Pets.petDisplayName(id), dur, Pets.isUsable(cur) ? '' : _t(" — не может выйти в бой, пока не восстановлена"), Pets.isUsable(cur) ? '' : _t("<p class=\"hint warn\">Подлечить питомца можно в Питомнике.</p>")]);
    }
    const wins = Pets.tameProgress(Profile.data.bestiary, id), need = Pets.TAME_WINS;
    if (Pets.canTame(Profile.data.bestiary, id)) {
      return _t("<div class=\"ability-box\"><b>Приручение: готово</b><span>Побед над видом: {0}/{1}</span>\n        <div class=\"reset\"><button type=\"button\" class=\"primary\" data-tame=\"{2}\">Приручить</button></div></div>", [wins, need, id]);
    }
    return _t("<div class=\"ability-box\"><b>Приручение</b><span>Побед над видом: {0}/{1} — приручается после {2}</span></div>", [Math.min(wins, need), need, _nn(need, 'победы', 'побед', 'побед')]);
  }
  const haveNeed = (kind, tier, n) => {
    const have = Profile.res(kind, tier);
    return `<span class="need ${have >= n ? 'ok' : 'no'}">${MonsterArt.resIcon(kind, tier)}${cur === 'forge' ? `<span class="forge-cost-label">${Bestiary.RESOURCES[kind].name}<b>${have}/${n}</b></span>` : `${Bestiary.RESOURCES[kind].name} ${have}/${n}`}</span>`;
  };

  /* =============== 1.6.5: ПОСТОЯННЫЙ КАТАЛОГ ЛАВКИ И ПРИМЕРКА =============== */
  const CAT_KINDS = [
    ['all', _t("Все виды"), () => true],
    ['weapon', _t("Оружие"), (t) => t === 'weapon1' || t === 'weapon2' || t === 'ranged'],
    ['shield', _t("Щиты"), (t) => t === 'shield'],
    ['armor', _t("Броня"), (t) => ['head', 'chest', 'arms', 'legs', 'shoulders', 'gloves'].includes(t)],
    ['other', _t("Украшения и прочее"), (t) => ['amulet', 'bag', 'leash', 'compass', 'belt'].includes(t)],
  ];
  const CAT_TYPE_ORDER = ['weapon1', 'weapon2', 'ranged', 'shield', 'head', 'chest', 'arms', 'legs', 'shoulders', 'gloves', 'amulet', 'bag', 'leash', 'compass', 'belt'];
  // Вкладки комплектов (с числом надетых вещей), виды, цвет (все до вашего) и список карточек. s — состояние окна Лавки (меняется: set/kind/tier).
  function catalogView(s, top) {
    const faction = Profile.data.faction, all = Gear.itemsFor(faction).filter((i) => i.rarity !== 'epic');      // 1.6.6: эпические вещи в Лавке не продаются (Кузница, добыча, события)
    const setIds = Object.keys(Gear.SETS).filter((id) => all.some((i) => i.set === id));
    const hasNone = all.some((i) => !i.set);
    const own = 'guide';
    if (!(s.set === own || s.set === 'all' || (s.set === 'none' && hasNone) || setIds.includes(s.set))) s.set = own;
    if (!CAT_KINDS.some((k) => k[0] === s.kind)) s.kind = 'all';
    const tier = (s.tier >= 1 && s.tier <= top) ? s.tier : Profile.shopTop();
    s.tier = tier;
    const worn = Object.fromEntries(Gear.setProgress(Profile.gear()).map((p) => [p.id, p.count]));
    const setBtn = (id, label, color, extra) => `<button type="button" class="${id === s.set ? 'on' : ''}" data-catset="${id}" ${color ? `style="--c:${color}"` : ''}>${label}${extra}</button>`;
    const setsHtml = `<div class="tabs sub cat-sets">${setBtn('guide', _t("По уровню"), '', '')}${setBtn('all', _t("Все"), '', '')}${setIds.map((id) => setBtn(id, Gear.SETS[id].name, Gear.SETS[id].color, ` <small>${worn[id] || 0}/${Gear.setMaxPieces(id)}</small>`)).join('')}${hasNone ? setBtn('none', _t("Без комплекта"), '', '') : ''}</div>`;
    const kindsHtml = `<div class="tabs sub cat-kinds">${CAT_KINDS.map(([k, label]) => `<button type="button" class="${k === s.kind ? 'on' : ''}" data-catkind="${k}">${label}</button>`).join('')}</div>`;
    // 2.0.9: на телефоне вместо двух рядов кнопок — два выпадающих списка (CSS прячет то, что не нужно)
    const opt = (v, label, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${label}</option>`;
    const dropHtml = `<div class="cat-drops"><label>${_t("Комплект")}<select data-catsel="set">${opt('guide', _t("По уровню"), s.set)}${opt('all', _t("Все"), s.set)}${setIds.map((id) => opt(id, `${Gear.SETS[id].name} ${worn[id] || 0}/${Gear.setMaxPieces(id)}`, s.set)).join('')}${hasNone ? opt('none', _t("Без комплекта"), s.set) : ''}</select></label><label>${_t("Тип")}<select data-catsel="kind">${CAT_KINDS.map(([k, label]) => opt(k, label, s.kind)).join('')}</select></label></div>`;
    const tiers = Array.from({ length: top }, (_, i) => i + 1);
    const tierHtml = `<div class="tier-picker cat-tiers">${tiers.map((t) => { const T = Tiers.get(t); return `<button type="button" class="tp ${t === tier ? 'on' : ''}" data-cattier="${t}" style="--t:${T.color};--ti:${T.ink}" title="${T.name}">${t}</button>`; }).join('')}<span class="hint">${_t("Цвет вещей: {0}", [Tiers.get(tier).name])}</span></div>`;
    let info = '';
    // Recommend by wearable colour, even when the next colour is on presale.
    const {current,end,picks,active,next} = GearPath.guide(setIds,Profile.level());
    const covered = new Set(all.filter(i => active.includes(i.set)).map(i => i.type));
    if (s.set === 'guide') {
      const links = picks.map(id => {
        const set = Gear.SETS[id];
        const [need, bonus] = Object.entries(set.bonuses)[0];
        return `<button type="button" data-guide-set="${id}">${set.name} · ${_t("{0} шт.: {1}", [need, albumBonus(bonus,Math.min(end,Gear.SET_WINDOWS[id][1]))])}</button>`;
      }).join('');
      const note = current > end ? _t("Ближайшие комплекты Лавки. На вашем цвете бонусы снижены.") :
        _t("Комплекты для вашего уровня. Остальные доступны во вкладке «Все».");
      const path = next.length ? _t("Дальше в подборке с уровня {0} · {1}",[GearPath.start(next[0]),next.map(id=>Gear.SETS[id].name).join(', ')]) : (current >= 8 ? _t("В Кузнице доступны Лунный и Гранитный комплекты.") : _t("С уровня 71 ищите новые комплекты в Кузнице."));
      info = `<div class="gear-guide"><p class="hint">${note}</p><div class="path-next">${path}</div><details><summary>${_t("Сравнить первые бонусы")}</summary>${links}</details></div>`;
    } else if (s.set !== 'all' && s.set !== 'none') {
      const S = Gear.SETS[s.set], total = Gear.setMaxPieces(s.set), n = worn[s.set] || 0;
      const rows = Object.entries(S.bonuses).map(([need, b]) => `<span class="${n >= Number(need) ? 'on' : ''}">${_t("{0} шт.: {1}", [need, albumBonus(b,Math.max(Gear.SET_WINDOWS[s.set][0],Math.min(tier,Gear.SET_WINDOWS[s.set][1])))])}</span>`).join('');
      const styleKeys = [...new Set(Object.values(S.bonuses).flatMap((b) => Object.keys(b)))].filter((k) => Gear.STAT_NAMES[k] && k !== 'power' && k !== 'health'), styleTxt = styleKeys.length ? `<div class="set-style">${_t("Стиль")}: ${styleKeys.slice(0, 4).map((k) => Gear.STAT_NAMES[k]).join(', ')}</div>` : '';   // 2.4.1: фишка комплекта одной строкой
      const win = Gear.SET_WINDOWS && Gear.SET_WINDOWS[s.set], winTxt = styleTxt + (win ? `<div class="set-window">${_t("Сильнее всего на цветах {0}–{1}", [win[0], win[1]])}</div>` : '');
      info = `<div class="set-info" style="--c:${S.color}"><b>${S.name}</b> · ${_t("надето {0} из {1}", [n, total])}${winTxt}<details class="set-more"><summary>${_t("Бонусы в диапазоне полной силы")}</summary><div class="set-bonuses">${rows}</div></details></div>`;
    }
    const kindFn = CAT_KINDS.find((k) => k[0] === s.kind)[2];
    const recommended = i => i.set ? active.includes(i.set) : !covered.has(i.type);
    const bases = all.filter((i) => (s.set === 'guide' ? recommended(i) : s.set === 'all' || (s.set === 'none' ? !i.set : i.set === s.set)) && kindFn(i.type))
      .sort((a, b) => {
        if (s.sort === 'name') return Gear.item({id:a.id,tier}).name.localeCompare(Gear.item({id:b.id,tier}).name);
        if (s.sort === 'price' || s.sort === 'price-desc') return (s.sort === 'price' ? 1 : -1) * (buyPrice(Gear.item({id:a.id,tier}).price) - buyPrice(Gear.item({id:b.id,tier}).price));
        return CAT_TYPE_ORDER.indexOf(a.type) - CAT_TYPE_ORDER.indexOf(b.type) || a.cost - b.cost;
      });
    // Снимок текущего снаряжения: предварительное сравнение не изменяет профиль.
    const gear = Profile.gear(), before = Profile.totalStats(gear), level = Profile.level();
    const owned = new Map();
    for (const entry of Profile.data.items) {
      const key = entry.id + ':' + (entry.tier || 1);
      const group = owned.get(key) || {count:0, worn:0};
      group.count++;
      if (Profile.equippedUid(entry.uid)) group.worn++;
      owned.set(key, group);
    }
    const card = (b) => {
      const it = Gear.item({ id: b.id, tier }), price = buyPrice(it.price);
      // 2.3.6: надеваемая вещь — одна штука на слот, счётчик количества тут не нужен (убран; кнопка «Купить» берёт сразу 1 шт.)
      const afford = Profile.data.coins >= price, have = owned.get(b.id + ':' + tier);
      const entry = {id:b.id, tier, uid:'tryon-probe'};
      const slot = tryOnSlot(gear, it), check = Gear.canEquip(gear, entry, slot, faction, level);
      // Unwearable items display only the reason, not a stat comparison.
      const after = check.ok ? Profile.totalStats(Gear.equip(gear, entry, slot)) : before;
      const keys = [...new Set([...TRY_STATS.map(([k]) => k), ...Object.keys(before), ...Object.keys(after)])];
      const changes = keys.filter(k => Gear.STAT_NAMES[k] && (after[k] || 0) !== (before[k] || 0)).map(k => {
        const d = (after[k] || 0) - (before[k] || 0);
        const unit = (TRY_STATS.find(([key]) => key === k) || [k,''])[1];
        return `<span class="shop-delta ${d > 0 ? 'up' : 'down'}" data-stat="${k}" data-delta="${d}">${uiStatIcon(k)}<span>${Gear.STAT_NAMES[k]} ${uiStatDelta(k,d)}</span></span>`;
      });
      const comparison = check.ok
        ? `<span class="shop-compare-label">${_t("Изменение характеристик героя")}</span><span class="shop-deltas">${changes.slice(0,3).join('') || _t("Характеристики не изменятся")}${changes.length > 3 ? '<span>+' + (changes.length - 3) + '</span>' : ''}</span>`
        : `<span class="shop-unavailable">${escText(check.reason)}</span>`;
      const collection = it.set ? `<span class="shop-set-progress">${_t("В комплекте надето {0}/{1}", [worn[it.set] || 0, Gear.setMaxPieces(it.set)])}</span>` : '';
      const possession = have ? `<span class="shop-owned">${_t("Уже есть: {0}", [have.count])}${have.worn ? ' · ' + _t("Надето") : ''}</span>` : '';
      const foot = `<span class="shop-meta">${possession}${collection}</span><span class="shop-comparison">${comparison}</span><span class="shop-price"><small>${_t("Цена")}</small>${money(price)}</span>${afford ? '' : '<span class="shop-unavailable">' + _t("Не хватает монет") + '</span>'}`;
      const act = `<button type="button" data-tryon="shop:${b.id}:${tier}">${_t("Примерить")}</button><button type="button" class="primary" data-buy-cat="${b.id}:${tier}" ${afford ? '' : 'disabled'}>${_t("Купить")}</button>${quickButton(entry, afford)}`;
      return itemCard(it, foot, act, 'shop-product');
    };
    const key = JSON.stringify([s.set,s.kind,s.sort,tier,current,Profile.level()]);
    if (key !== s.batchKey) { s.batchKey = key; s.loaded = 12; }
    const offset = s.q?.trim() || s.affordable ? bases.length : Math.min(bases.length, s.loaded || 12);
    if (offset < bases.length) batch = { bases, card, offset };
    const list = bases.slice(0,offset).map(card).join('');
    const searchHtml = `<input type="search" class="cat-search" data-shq="1" value="${escText(s.q || '')}" placeholder="${_t("Поиск по названию")}" aria-label="${_t("Поиск по названию")}">`;
    return { head: album() + searchHtml + dropHtml + setsHtml + kindsHtml + tierHtml + info + '<p class="hint shop-count" role="status"></p>', list };
  }

  // Примерка: портрет героя в обновке и «было → станет» по итоговым характеристикам (так же, как на экране персонажа), смена бонусов комплектов
  // и лимит очков снаряжения. Ничего не покупает и не меняет в профиле.
  const TRY_STATS = [['power', ''], ['health', ''], ['defense', ''], ['initiative', '%'], ['ricochet', '%'], ['block', '%'], ['fury', '%'], ['cunning', '%']];
  const tryBtn = (kind, arg) => `<button type="button" class="tryon-btn" data-tryon="${kind}:${arg}">${_t("Примерить")}</button>`;
  function tryOnSlot(gear, it) {
    if (it.type === 'weapon2') return 'main';
    if (it.type === 'shield') return 'off';
    if (it.type === 'weapon1') {
      const main = Gear.item(gear.main);
      if (!gear.main) return 'main';
      if (!gear.off && !(main && main.type === 'weapon2')) return 'off';
      return 'main';
    }
    return it.type;
  }
  let lastPurchase = '', repeatAfter = 0;
  function wearable(entry) {
    if (!Inventory.fieldAllowed()) return false;
    const gear = Profile.gear(), slot = tryOnSlot(gear, Gear.item(entry));
    return Gear.canEquip(gear, entry, slot, Profile.data.faction, Profile.level()).ok &&
      Gear.totalCost(Gear.equip(gear, entry, slot)) <= Profile.budget();
  }
  function quickButton(entry, afford) {
    return `<button type="button" class="field-buy" data-buy-wear="${entry.id}:${entry.tier}" ${afford && wearable({...entry,uid:'tryon-probe'}) ? '' : 'disabled'}><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path fill="#dba749" stroke="#704115" d="M7 2l-6 4 3 5 2-1 1 10 5 2 5-2 1-10 2 1 3-5-6-4q-5 7-10 0Z"/><path fill="none" stroke="#fff2ae" d="M7 8l5 4 5-4m-5 4v7"/></svg> ${_t("Купить и надеть")}</button>`;
  }
  function received(entries) {
    changed();
    const items = entries.filter(e => e && Profile.item(e.uid) && !Profile.equippedUid(e.uid));
    if (!items.length || !root) return;
    function show(i) {
      const e = items[i];
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'primary';
      action.textContent = _t("Надеть");
      action.dataset.wearUid = e.uid;
      action.disabled = !wearable(e);
      root.querySelector('.tryon-back')?.remove();
      root.querySelector('.modal').insertAdjacentHTML('beforeend', tryOnHtml(e,{receipt:true,action:action.outerHTML}));
      if (items.length > 1) {
        const next = document.createElement('button');
        next.type = 'button';
        next.textContent = `${i+1} / ${items.length} →`;
        next.onclick = ev => { ev.stopPropagation(); show((i+1)%items.length); };
        root.querySelector('.tryon-act').append(next);
      }
    }
    show(0);
  }
  function tryOnHtml(entry, opts = {}) {
    const it = Gear.item(entry); if (!it) return '';
    const gear = Profile.gear(), lv = Profile.level();
    const slot = (opts.replaceUid && Gear.SLOTS.find((x) => gear[x] && gear[x].uid === opts.replaceUid)) || tryOnSlot(gear, it);
    const probe = { ...entry, uid: entry.uid || 'tryon-probe' };
    const next = Gear.equip(gear, probe, slot);
    const before = Profile.totalStats(gear), after = Profile.totalStats(next);
    const check = Gear.canEquip(gear, probe, slot, Profile.data.faction, lv);
    let estimate = '';
    if (typeof GearValue !== 'undefined') {
      const from = GearValue.equipped(gear), to = GearValue.equipped(next);
      estimate = `<div class="gear-estimate" data-power-change="${to-from}">${_t("Мощь снаряжения")} ≈ ${from} → ${to} (${to>from?'+':''}${to-from})</div>`;
    }
    const used0 = Gear.totalCost(gear), used1 = Gear.totalCost(next), budget = Profile.budget();
    const rows = TRY_STATS.filter(([k]) => before[k] || after[k])
      .sort(([a],[b]) => Number(before[b] !== after[b]) - Number(before[a] !== after[a])).map(([k, u]) => {
      const d = after[k] - before[k], cls = d > 0 ? 'up' : d < 0 ? 'down' : '';
      return `<tr class="${cls}" data-stat="${k}"><th><span class="ui-stat-label">${uiStatIcon(k)}<span>${Gear.STAT_NAMES[k]}</span></span></th><td>${before[k]}${u}</td><td>→</td><td>${after[k]}${u}</td><td>${d ? uiStatDelta(k,d) : ''}</td></tr>`;
    }).join('');
    const sets0 = Object.fromEntries(Gear.setProgress(gear).map((p) => [p.id, p])), sets1 = Gear.setProgress(next);
    const setLines = sets1.filter((p) => !sets0[p.id] || sets0[p.id].count !== p.count || sets0[p.id].active.length !== p.active.length).map((p) => {
      const was = sets0[p.id] ? sets0[p.id].count : 0, bonus = p.active.length ? p.active[p.active.length - 1] : null;
      return `<li style="--c:${p.color}"><b>${p.name}</b>: ${_t("{0} → {1} из {2}", [was, p.count, p.total])}${bonus ? ' · ' + _t("бонус при {0} шт.: {1}", [bonus.need, fmtBonus(bonus.bonus)]) : ''}</li>`;
    }).join('');
    const lostSets = Object.values(sets0).filter((p) => !sets1.some((q) => q.id === p.id)).map((p) => `<li style="--c:${p.color}"><b>${p.name}</b>: ${_t("{0} → 0", [p.count])}</li>`).join('');
    const warn = [];
    if (!check.ok) warn.push(check.reason);
    if (Hero.pointsOn() && used1 > budget) warn.push(_t("Не хватает очков снаряжения: нужно {0}, лимит {1}", [used1, budget]));
    const kind = Factions.heroKind(Profile.data.faction || 'dwarf', Profile.data.gender);
    return `<div class="tryon-back"><div class="tryon" role="dialog" aria-label="${_t("Примерка")}">
      <h3>${opts.receipt ? _t("Получено: {0}", [it.name]) : _t("Примерка: {0}", [it.name])} ${itemChip(it.tier)}</h3>
      ${estimate}
      <div class="tryon-body"><div class="tryon-fig figure-box">${Figures.figure(kind, next)}</div>
        <div class="tryon-stats"><table><caption>${_t("Изменения показаны первыми")}</caption><thead><tr><th></th><td>${_t("было")}</td><td></td><td>${_t("станет")}</td><td></td></tr></thead><tbody>${rows || `<tr><td colspan="5">${_t("Характеристики не изменятся")}</td></tr>`}</tbody></table>
        ${(setLines || lostSets) ? `<ul class="tryon-sets">${setLines}${lostSets}</ul>` : ''}</div></div>
      <p class="hint">${Hero.pointsOn() ? _t("Очки снаряжения: {0} → {1} из {2}", [used0, used1, budget]) : ''}${Gear.SLOT_NAMES[slot] ? (Hero.pointsOn() ? ' · ' : '') + _t("ячейка: {0}", [Gear.SLOT_NAMES[slot]]) : ''}</p>
      ${warn.length ? `<p class="hint warn">${warn.join(' · ')}</p>` : ''}
      ${opts.cost ? opts.cost : ''}
      <div class="tryon-act"><button type="button" data-act="tryon-close">${opts.receipt ? _t("Оставить в ранце") : _t("Назад")}</button>${opts.action || ''}</div>
    </div></div>`;
  }
  // Открыть примерку по описанию «вид:аргументы» (кнопки data-tryon в Лавке и Кузнице)
  function openTryOn(spec) {
    const [kind, a, b] = spec.split(':');
    let entry = null, opts = {};
    const mainBtn = (sel) => root.querySelector(sel);
    if (kind === 'shop') {
      entry = { id: a, tier: Number(b) };
      const it = Gear.item(entry), price = buyPrice(it.price), btn = mainBtn(`[data-buy-cat="${a}:${b}"]`);
      opts.action = `<button type="button" class="primary" data-buy-cat="${a}:${b}" ${btn && !btn.disabled ? '' : 'disabled'}>${_t("Купить за {0}", [money(price)])}</button>`;
      opts.action += quickButton(entry, btn && !btn.disabled);
    } else if (kind === 'craft') {
      entry = { id: a, tier: st.forge.craftTier || 1 };
      const cost = craftPlan(a, entry.tier), btn = mainBtn(`[data-craft="${a}"]`);
      opts.cost = costHtml(cost);
      opts.action = `<button type="button" class="primary" data-craft="${a}" ${btn && !btn.disabled ? '' : 'disabled'}>${_t("Создать")}</button>`;
    } else if (kind === 'upgrade' || kind === 'refit' || kind === 'temper') {
      const e = Profile.item(a); if (!e) return;
      if (kind === 'upgrade') { entry = { ...e, tier: Math.min(10, (e.tier || 1) + 1) }; opts.action = null; }
      else if (kind === 'refit') { entry = { ...e, fit: true }; }
      else { const tc = Gear.temperCost(e); if (!tc) return; entry = { ...e, plus: tc.plus }; }
      opts.replaceUid = e.uid;
      const attr = { upgrade: 'data-do-upgrade', refit: 'data-do-refit', temper: 'data-do-temper' }[kind], btn = mainBtn(`[${attr}]`);
      const label = { upgrade: _t("Улучшить"), refit: _t("Перековать"), temper: _t("Закалить") }[kind];
      opts.action = `<button type="button" class="primary" ${attr}="1" ${btn && !btn.disabled ? '' : 'disabled'}>${label}</button>`;
    } else return;
    const old = root.querySelector('.tryon-back'); if (old) old.remove();
    const html = tryOnHtml(entry, opts);
    if (html) root.querySelector('.modal').insertAdjacentHTML('beforeend', html);
  }

  /* =============== ЛАВКА =============== */
  // 2.0.7: уникальные комплекты лежат на полке под замком: купить нельзя, подписано, как их получить
  const LOCKED_HOW = { hammer: _t("Выпадает на Арене в бою с тенью (5% за победу, гарантия на 25-й). Только с 8-го цвета."), bastion: _t("Выпадает у Хранителей глубин (30%, гарантия на каждом 4-м). Только с 8-го цвета."), legend: _t("Награда за рекордный этаж подземелья: 10, 15, 20, 25 и 30-й. Только с 8-го цвета."), sea: _t("Добыча особых морских боссов.") };
  // Build a display-only loadout. Never create UIDs or write to the profile.
  function albumBonus(bonus,tier) {
    const copy = {...bonus};
    if (copy.defense) copy.defense = Math.max(1,Math.round(copy.defense * Tiers.ARMOR_UNIT[tier-1]));
    return fmtBonus(copy);
  }
  function forgeComparison(entry,plan) {
    const c=WorldEconomy.compare(entry,plan,Profile.level(),Profile.data.faction,
      (k,t)=>Profile.res(k,t),Profile.saleQuote([entry.uid])?.total??null,RES_BUY_MARKUP);
    if(!c)return '';
    const row=(label,v)=>`<div><span>${label}</span><b>${money(v)}</b></div>`;
    const lines=[row(_t("Работа кузнеца"),c.fee)];
    if(c.upgrade===null)lines.push(_t("Недостающие материалы нельзя купить сейчас."));
    else lines.push(row(_t("Докупить материалы"),c.missing),row(_t("Всего за улучшение"),c.upgrade));
    if(c.price===null)lines.push(_t("Вещи следующего цвета сейчас нет в Лавке."));
    else {
      lines.push(row(_t("Новая вещь в Лавке"),c.price));
      if(c.sale===null)lines.push(_t("Продажа недоступна. Выручка не учтена."));
      else lines.push(row(_t("Выручка за старую вещь"),c.sale),row(_t("Замена после продажи"),c.replace));
      if(c.upgrade!==null){
        const d=c.replace-c.upgrade;
        lines.push(d===0?_t("Затраты одинаковы"):row(d>0?_t("Выгоднее улучшить на"):_t("Выгоднее заменить на"),Math.abs(d)));
      }
    }
    return `<details class="forge-comparison"><summary>${_t("Улучшить или заменить?")}</summary>
      ${lines.join('')}<small>${_t("Сравниваются расходы в монетах. Новая вещь без доработок. Покупка и продажа выполняются отдельно.")}</small></details>`;
  }
  function savingsPlan(need) {
    const level=Profile.level();
    const p=WorldEconomy.forecast(level,Profile.data.faction||'dwarf',Profile.gear(),need);
    const row=(name,s)=>`<li><span>${name}</span><strong>${s.battles===null?_t("Нет накоплений"):_t("≈ {0} боёв",[s.battles])}</strong></li>`;
    return `<section class="savings-plan">
      <h4>${_t("Сколько копить")}</h4>
      <p>${_t("{0} · уровень {1} · за победу около {2}",[Bestiary.MONSTERS[p.foe].name,level,money(p.reward)])}</p>
      <p>${_t("Ремонт после поражения · {0}",[money(p.repair)])}</p>
      <p>${Gear.CONSUMABLES.scroll.name} · ${money(p.scroll)}</p>
      <ul>${row(_t("Только победы"),p.perfect)}${row(_t("4 победы из 5"),p.regular)}${row(_t("4 из 5 · свиток раз в 5 боёв"),p.occasional)}${row(_t("4 из 5 · свиток каждый бой"),p.frequent)}</ul>
      <small>${_t("Только монеты. Обычные дневные бои на текущем уровне без продажи добычи, бонусов и сбора материалов.")}</small>
    </section>`;
  }
  function albumQuote(id,tier) {
    const faction=Profile.data.faction || 'dwarf';
    const q=GearPath.quote(id,tier,faction,Profile.data.items,buyPrice,craftPlan);
    const parts=[];
    if (!q.missing) parts.push(_t("Все вещи этого цвета уже собраны."));
    else if (q.drops) parts.push(LOCKED_HOW[id]);
    else if (q.unknown) parts.push(_t("Для этого героя расчёт недоступен."));
    else {
      if (q.shop) parts.push(_t("Лавка")+' · '+money(q.shop));
      if (q.recipes) {
        parts.push(_t("Кузница")+' · '+money(q.forge));
        if (earlyGame()) parts.push(_t("Все рецепты откроются после {0} побед.",[EARLY_WINS]));
        if (tier>Profile.shopTop()) parts.push(_t("Изготовление с уровня {0}",[Hero.itemLevel(tier)]));
        parts.push(_t("Материалы · есть / нужно"));
        parts.push(q.materials.map(r=>`<div>${Bestiary.RESOURCES[r.kind].name} · ${Tiers.get(r.tier).name} · ${Profile.res(r.kind,r.tier)}/${r.n}</div>`).join(''));
      }
      const total=q.shop+q.forge;
      parts.push(_t("Всего монет")+' · '+money(total));
      if (total>Profile.data.coins) parts.push(_t("Не хватает монет")+' · '+money(total-Profile.data.coins));
      if (total>Profile.data.coins) parts.push(savingsPlan(total-Profile.data.coins));
    }
    return `<details class="path-quote"><summary>${_t("До комплекта · цвет {0} · не хватает вещей {1}",[tier,q.missing])}</summary>
      ${parts.map(p=>`<div>${p}</div>`).join('')}</details>`;
  }
  function albumPage(id) {
    const set = Gear.SETS[id], items = Gear.ITEMS.filter(b => b.set === id);
    const [lo,hi] = Gear.SET_WINDOWS[id];
    const tier = Math.max(set.minTier || (Gear.LOCKED_SETS.has(id) ? lo : 1),Profile.shopTop());
    const faction = set.faction || Profile.data.faction || 'dwarf';
    const gear = Gear.emptyLoadout();
    const found = new Set(Profile.data.items.filter(e=>(e.tier||1)===tier).map(e => e.id));
    const worn = new Set(Gear.equipped(Profile.gear()).filter(i=>i.tier===tier).map(i => i.id));
    const rows = items.map(b => {
      const slot = b.type === 'shield' ? 'off' : b.type === 'weapon1' ? (gear.main ? 'off' : 'main') :
        b.type === 'weapon2' ? 'main' : b.type;
      const alternate = id === 'sea' && b.type === 'weapon2';
      if (!alternate) gear[slot] = {id:b.id,tier};
      const source = LOCKED_HOW[id] || (set.forge ? _t("Кузница с цвета {0}",[set.minTier]) :
        b.rarity === 'epic' ? _t("Кузница") : _t("Лавка"));
      const status = worn.has(b.id) ? _t("Надето") : found.has(b.id) ? _t("В ранце") : source;
      return `<li class="${found.has(b.id) ? 'collected' : ''}">${itemIcon(b.type,'',b.id)}<div>${b.name}${alternate ? ' · '+_t("Вариант") : ''}<small>${status}</small></div></li>`;
    }).join('');
    const complete = Gear.setProgress(gear)[0];
    const previewLevel = Math.max(Profile.level(),Hero.itemLevel(tier));
    const stats = Gear.statsFor(gear,previewLevel);
    const roles = {
      guard:'block defense',berserk:'power fury',mage:'power ricochet',crown:'initiative block',
      rune:'defense block',grove:'leech ricochet',scale:'ricochet block',sea:'initiative cunning',
      wanderer:'health cunning',swift:'initiative defense',archer:'venom ricochet',ancient:'health defense',
      tracker:'cunning leech',hammer:'power fury',bastion:'block ricochet',legend:'venom leech',
      moon:'initiative cunning',granite:'health block'
    };
    const tactics = {
      guard: _t("Собирайте блок и броню, чтобы чаще переживать серию ударов."),
      swift: _t("Проворство помогает ходить первым, броня смягчает ответ."),
      archer: _t("Отравляйте соперника и возвращайте ему часть ударов."),
      wanderer: _t("Запас здоровья даёт время для кражи камней."),
      ancient: _t("Большой запас здоровья и броня для затяжных боёв."),
      crown: _t("Сочетайте ранний ход с блоком ответных атак."),
      grove: _t("Регенерация за нанесённый урон сочетается с отражением ударов."),
      rune: _t("Броня уменьшает урон ударов, прошедших сквозь блок."),
      scale: _t("Повышайте силу удара и отражайте атаки соперника."),
      mage: _t("Усиливайте собственные удары и обращайте чужие против врага."),
      berserk: _t("Проворство и ярость помогают нанести двойной урон в начале боя."),
      tracker: _t("Пять вещей усиливают питомца. Хитрость помогает красть камни."),
      hammer: _t("Сильные удары с шансом удвоить урон за счёт ярости."),
      bastion: _t("Даже заблокированный удар может отразиться во врага."),
      legend: _t("Отрава ослабляет врага, регенерация восстанавливает здоровье."),
      moon: _t("Получайте первый ход чаще и перехватывайте камни соперника."),
      granite: _t("Блок и запас здоровья страхуют от сильных ударов."),
      sea: _t("Проворство и хитрость работают с обоими вариантами оружия."),
    };
    const style = roles[id].split(' ').map(k=>Gear.STAT_NAMES[k]).join(' · ');
    const highlights = Object.entries(stats).filter(([k,v])=>v>0 && Gear.STAT_NAMES[k]).sort((a,b)=>b[1]-a[1]).slice(0,4);
    const owned = items.filter(i=>found.has(i.id)).length;
    const kind = Factions.heroKind(faction, Profile.data.gender);
    const skin = !gear.gloves && gear.chest;
    const preview = skin ? {...gear,gloves:{id:'leather-gloves',tier}} : gear;
    const powers = complete.active.map(b=>`<li>${_t("{0} шт.: {1}", [b.need,albumBonus(b.bonus,tier)])}</li>`).join('');
    return `<section class="heritage-page" style="--accent:${set.color}">
      <div class="heritage-hero">${Figures.figure(kind,preview,true)}</div>
      <div><h3>${set.name} · ${owned}/${items.length}</h3>
      <b>${style}</b> ${set.faction ? ' · '+Factions.get(set.faction).name : ''}
      <p class="album-tactic">${tactics[id]}</p>
      <p>${_t("Полная сила на уровнях {0}–{1}",[Hero.itemLevel(lo),Hero.itemLevel(hi+1)-1])}</p>
      <b>${_t("Примерка · цвет {0} · вещей {1}",[tier,complete.count])}</b>
      <p>${fmtBonus(Object.fromEntries(highlights))}</p>
      <p>${_t("Мощь снаряжения")} ≈ ${Math.round(GearValue.value(stats,previewLevel))} · ${_t("Уровень {0}",[previewLevel])}</p>
      <details><summary>${_t("Бонусы комплекта")}</summary><ul>${powers}</ul></details></div>
      ${skin ? `<div class="heritage-skin">${Parts.gloveEmblem(id)}${_t("Кожаные перчатки в цвет доспеха. Только облик, без бонуса и учёта в примерке.")}</div>` : ''}
      ${albumQuote(id,tier)}
      <ul class="heritage-items">${rows}</ul></section>`;
  }
  function album() {
    const options = Object.entries(Gear.SETS).map(([id,s])=>`<option value="${id}">${s.name}</option>`).join('');
    return `<details class="heritage"><summary>${_t("Альбом комплектов")}</summary><select aria-label="${_t("Комплект")}" data-album>${options}</select><div class="album-body"></div></details>`;
  }
  function lockedShelf() {
    const sets = [...Gear.LOCKED_SETS].filter((id) => Gear.SETS[id] && Gear.ITEMS.some((i) => i.set === id));
    if (!sets.length) return '';
    return `<h3>${_t("Под замком")}</h3><div class="sh-grid">${sets.map((id) => {
      const S = Gear.SETS[id], ids = Gear.ITEMS.filter((i) => i.set === id);
      return `<div class="sh-card locked" style="--t:${S.color}"><div class="sh-body"><span class="item-title">${S.name}</span><span class="sh-strip">${ids.map((i) => `<span class="sh-mini">${itemIcon('', '', i.id)}</span>`).join('')}</span>
        <span class="sh-lockline">${lockSvg}${LOCKED_HOW[id] || _t("Выдаётся за заслуги.")}</span></div></div>`;
    }).join('')}</div>`;
  }
  const shopSections = () => [['gear', _t("Вещи")], ['cons', _t("Расходники")], ['resources', _t("Ресурсы")]];
  const SHOP_SECTION_ART = { gear:'items/guard-shield', cons:'items/elixir', resources:'resources/ore' };
  const shopSectionTabs = (s) => '<nav class="shop-sections" aria-label="' + _t("Лавка") + '">' + shopSections().map(([id, label]) => `<button type="button" data-shop-section="${id}" aria-pressed="${s.section === id}" class="${s.section === id ? 'on' : ''}"><img src="${Art.url(SHOP_SECTION_ART[id])}" alt="" draggable="false"><span>${label}</span></button>`).join('') + '</nav>';
  const shopCounter = (s) => `<section class="shop-counter-scene" aria-label="${_t("Лавка")}"><div><strong>${s.tab === 'sell' ? _t("Приём товаров") : _t("Витрина лавки")}</strong><p>${s.tab === 'sell' ? _t("Выберите вещи, которые хотите продать.") : _t("Выберите раздел и осмотрите товары.")}</p></div></section>`;
  const shopSection = (s, id, html) => `<section class="shop-section shop-${id}" ${s.section === id ? '' : 'hidden'}>${html}</section>`;
  function clearSale(s) { s.saleSelected.clear(); s.saleConfirm = null; }
  const saleValue = (entry, it) => Gear.sellValue(Math.round(it.price * Gear.wearFactor(entry)), it.tier);
  function saleRows(s) {
    const kind = (CAT_KINDS.find(([id]) => id === s.saleKind) || CAT_KINDS[0])[2];
    return Profile.data.items.filter(e => Profile.canSellItem(e.uid)).map(entry => ({entry,it:Gear.item(entry)}))
      .filter(({it}) => it && kind(it.type) && (s.saleTier === 'all' || String(it.tier) === s.saleTier))
      .sort((a,b) => s.saleSort === 'name' ? a.it.name.localeCompare(b.it.name) :
        s.saleSort === 'price' ? saleValue(a.entry,a.it)-saleValue(b.entry,b.it) :
        s.saleSort === 'price-desc' ? saleValue(b.entry,b.it)-saleValue(a.entry,a.it) : b.it.tier-a.it.tier);
  }
  function salePanel(s) {
    const select = (key,label,options) => `<label>${label}<select data-sale-filter="${key}">${options.map(([id,name]) => `<option value="${id}"${String(s[key])===String(id)?' selected':''}>${name}</option>`).join('')}</select></label>`;
    const rows = saleRows(s);
    const protectedCount = Profile.data.items.filter(e => !Profile.canSellItem(e.uid)).length;
    const controls = `<div class="sale-filters"><input type="search" data-sale-search="1" aria-label="${_t("Поиск по названию")}" placeholder="${_t("Поиск по названию")}" value="${escText(s.saleQ)}">${select('saleKind',_t("Тип"),CAT_KINDS.map(([id,name])=>[id,name]))}${select('saleTier',_t("Цвет"),[['all',_t("Все")],...Tiers.LIST.map(x=>[x.id,x.name])])}${select('saleSort',_t("Сортировка"),[['tier',_t("По цвету")],['name',_t("По названию")],['price',_t("По стоимости")+' ↑'],['price-desc',_t("По стоимости")+' ↓']])}</div>`;
    const list = rows.map(({entry,it}) => {
      const uid = escText(it.uid), selected = s.saleSelected.has(it.uid);
      const actions = `<button type="button" data-sale-pick="${uid}" aria-pressed="${selected}">${selected?'✓ ':''}${_t("Выбрать")}</button><button type="button" data-sell-item="${uid}">${_t("Продать")}</button>`;
      return itemCard(it, _t("Продать за: {0}",[money(saleValue(entry,it))]), actions, 'sale-product');
    }).join('');
    return controls + `<p class="hint">${_t("Защищено от продажи: {0}",[protectedCount])}</p><p class="hint sale-count" role="status"></p><div class="sale-summary"></div><div class="card-list sale-catalog">${list}</div>`;
  }
  function saleVisible() {
    return [...root.querySelectorAll('.sale-catalog > .sale-product:not([hidden]) [data-sale-pick]')].map(b=>b.dataset.salePick);
  }
  function refreshSaleSummary() {
    const s=st.shop, summary=root.querySelector('.sale-summary'); if (!summary) return;
    const quote=Profile.saleQuote([...s.saleSelected]), count=quote?quote.uids.length:0;
    if (!quote) clearSale(s);
    const confirming = s.saleConfirm && quote;
    summary.innerHTML = `<div class="sale-totals" aria-live="polite"><b>${_t("Выбрано вещей: {0}",[count])}</b><span>${_t("Вы получите: {0}",[money(quote?quote.total:0)])}</span></div><div class="sale-actions">${confirming ? `<strong class="sale-warning">${_t("Продать выбранные вещи? Отменить продажу нельзя.")}</strong><button type="button" class="primary" data-sale-act="confirm">${_t("Подтвердить продажу")}</button><button type="button" data-sale-act="cancel">${_t("Отмена")}</button>` : `<button type="button" data-sale-act="all" ${saleVisible().length?'':'disabled'}>${_t("Выбрать найденные")}</button><button type="button" data-sale-act="clear" ${count?'':'disabled'}>${_t("Снять выбор")}</button><button type="button" class="primary" data-sale-act="review" ${count?'':'disabled'}>${_t("Продать выбранные")}</button>`}</div>`;
    if (confirming) summary.scrollIntoView({block:"center", behavior:"instant"});
    for (const b of root.querySelectorAll('[data-sale-pick]')) {
      const on=s.saleSelected.has(b.dataset.salePick);
      b.setAttribute('aria-pressed',String(on)); b.textContent=(on?'✓ ':'')+_t("Выбрать");
      b.closest('.sale-product').classList.toggle('selected',on);
    }
  }
  function applySaleQuery() {
    const s=st.shop, q=s.saleQ.trim().toLowerCase(), cards=[...root.querySelectorAll('.sale-catalog > .sale-product')];
    for (const card of cards) card.hidden=!!q && !card.textContent.toLowerCase().includes(q);
    const n=cards.filter(c=>!c.hidden).length, label=root.querySelector('.sale-count');
    if(label) label.textContent=n?_t("Найдено вещей: {0} из {1}",[n,cards.length]):_t("Нет подходящих вещей");
    refreshSaleSummary();
  }
  const shop = {
    html() {
      const s = st.shop;
      let body = '';
      if (s.tab === 'buy') {
        // 2.3.6: надеваемые вещи покупаются по одной кнопкой «Купить» — корзина заказа (была нужна для счётчика ×N) здесь больше не нужна
        const top = Profile.shopTop(), gearTop = Hero.shopGearTier(Profile.level()), cat = s.section === 'gear' ? catalogView(s, gearTop) : { head: '', list: '' };
        if (gearTop > top) cat.head = '<p class="hint">' + _t("Вещи следующего цвета уже доступны для подготовки. Надеть их можно с {0}-го уровня или после перековки в Кузнице.", [Hero.itemLevel(gearTop)]) + '</p>' + cat.head;
        const items = cat.list || _t("<p class=\"hint\">В этой вкладке нет вещей.</p>");
        const qtyPicker = (kind, key, active) => `<div class="qty-picker">${QTY_STEPS.map((n) => `<button type="button" class="qs ${n === active ? 'on' : ''}" data-qty="${kind}" data-qty-key="${key}" data-qty-n="${n}">×${n}</button>`).join('')}</div>`;
        const cons = s.section !== 'cons' ? '' : Object.entries(Gear.CONSUMABLES).filter(([, c]) => !c.alchemy).map(([k, c]) => {
          const qty = s.consQty[k] || 1, total = buyPrice(Gear.bulkPrice(consPrice(k), qty));
          return _t("<div class=\"card\" style=\"--t:#c9b48a\">{0}<div class=\"card-body\"><span class=\"item-title\">{1}</span><span class=\"item-foot\">{2}</span><span class=\"item-foot\">Цена: {3} за шт. · в ранце: {4}</span></div>\n          <div class=\"card-act\">{5}<button type=\"button\" data-buy-cons=\"{6}\" data-n=\"{7}\" {8}>Купить ×{9} за {10}</button></div></div>", [itemIcon(k), c.name, c.desc, money(buyPrice(consPrice(k))), consHave(k), qtyPicker('cons', k, qty), k, qty, Profile.data.coins >= total ? '' : 'disabled', qty, money(total)]);
        }).join('');
        const ak = Profile.shotKind(), AM = Ammo.CATALOG[ak], aq = s.ammoQty || Ammo.PACK, atot = buyPrice(Gear.bulkPrice(ammoPrice(ak), aq));
        const ammoCard = s.section !== 'cons' ? '' : _t("<div class=\"card\" style=\"--t:#c9b48a\">{0}<div class=\"card-body\"><span class=\"item-title\">{1}</span><span class=\"item-foot\">{2} Выстрел хода не тратит, один за ход.</span><span class=\"item-foot\">Цена: {3} за шт. · в сумке: {4}</span></div>\n          <div class=\"card-act\"><div class=\"qty-picker\">{5}</div><button type=\"button\" data-buy-ammo=\"{6}\" data-n=\"{7}\" {8}>Купить ×{9} за {10}</button></div></div>", [Ammo.icon(ak), AM.name, AM.desc, money(buyPrice(ammoPrice(ak))), Profile.ammo(ak), [5, 10, 25].map((n) => `<button type="button" class="qs ${n === aq ? 'on' : ''}" data-ammo-qty="${n}">×${n}</button>`).join(''), ak, aq, Profile.data.coins >= atot ? '' : 'disabled', aq, money(atot)]);
        const rt = Math.min(s.resTier, top);
        const res = s.section !== 'resources' ? '' : Object.entries(Bestiary.RESOURCES).map(([k]) => {
          const unit = buyPrice(Bestiary.resPrice(k, rt) * RES_BUY_MARKUP), qty = s.resQty[k] || 1, total = Gear.bulkPrice(unit, qty);
          return _t("<div class=\"card\" style=\"--t:{0}\">{1}<div class=\"card-body\"><span class=\"item-title\">{2}</span><span class=\"item-foot\">Цена: {3} за шт. · у вас: {4}</span></div>\n            <div class=\"card-act\">{5}<button type=\"button\" data-buy-res=\"{6}\" data-n=\"{7}\" {8}>Купить ×{9} за {10}</button></div></div>", [tierColor(rt), MonsterArt.resIcon(k, rt), resLabel(k, rt), money(unit), Profile.res(k, rt), qtyPicker('res', k, qty), k, qty, Profile.data.coins >= total ? '' : 'disabled', qty, money(total)]);
        }).join('');
        body = shopSectionTabs(s) + shopSection(s, 'gear', s.section === 'gear' ? cat.head + '<div class="card-list">' + items + '</div>' + lockedShelf() : '')
          + shopSection(s, 'cons', '<h3>' + _t("Боеприпасы вашего народа") + '</h3><div class="card-list">' + ammoCard + '</div><h3>' + _t("Расходники") + '</h3><div class="card-list">' + cons + '</div>')
          + shopSection(s, 'resources', tierPicker(top, rt, 'restier') + '<div class="card-list">' + res + '</div>');
      } else {
        const items = s.section === 'gear' ? salePanel(s) : '';
        const cons = s.section !== 'cons' ? '' : Gear.heldCons(Profile.data.backpack).map(([k, c]) => _t("\n          <div class=\"card\" style=\"--t:#c9b48a\">{0}<div class=\"card-body\"><span class=\"item-title\">{1} × {2}</span><span class=\"item-foot\">За штуку: {3}</span></div>\n          <div class=\"card-act\"><button type=\"button\" data-sell-cons=\"{4}\">Продать 1</button></div></div>", [itemIcon(k), c.name, Profile.data.backpack[k], money(Gear.sellValue(Profile.stockUnit('cons',k))), k])).join('') || EmptyArt.html('flask', _t("Расходников нет"));
        const res = s.section !== 'resources' ? '' : Profile.resList().map((r) => {
          const p = Bestiary.resSellPrice(r.kind, r.tier);
          return _t("<div class=\"card\" style=\"--t:{0}\">{1}<div class=\"card-body\"><span class=\"item-title\">{2} × {3}</span><span class=\"item-foot\">За штуку: {4}</span></div>\n            <div class=\"card-act\"><button type=\"button\" data-sell-res=\"{5}:{6}\" data-n=\"1\">×1</button><button type=\"button\" data-sell-res=\"{7}:{8}\" data-n=\"all\">Все</button></div></div>", [tierColor(r.tier), MonsterArt.resIcon(r.kind, r.tier), resLabel(r.kind, r.tier), r.n, money(p), r.kind, r.tier, r.kind, r.tier]);
        }).join('') || _t("<p class=\"hint\">Ресурсов нет. Они выпадают из монстров.</p>");
        body = shopSectionTabs(s) + shopSection(s, 'gear', items)
          + shopSection(s, 'cons', '<div class="card-list">' + cons + '</div>')
          + shopSection(s, 'resources', '<div class="card-list">' + res + '</div>');
      }
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Лавка\">{0}{1}\n        <div class=\"screen-body tavern-body\"{2}>{3}{4}</div></div>", [head(_t("Лавка")), tabs([['buy', _t("Купить")], ['sell', _t("Продать")]], s.tab), sceneStyle('shop'), s.msg ? `<div class="gear-toast">${s.msg}</div>` : '', shopCounter(s) + body]);
    },
    click(b) {
      const s = st.shop, d = b.dataset;
      if (d.shopSection && shopSections().some(([id]) => id === d.shopSection)) {
        clearSale(s); s.section = d.shopSection; s.msg = ''; return render();
      }
      if (s.tab === 'sell' && s.section === 'gear' && (d.salePick || d.saleAct)) {
        if (d.salePick) {
          s.saleConfirm=null;
          if (Profile.canSellItem(d.salePick) && saleVisible().includes(d.salePick)) {
            if(s.saleSelected.has(d.salePick)) s.saleSelected.delete(d.salePick); else s.saleSelected.add(d.salePick);
          }
        } else if (d.saleAct==='all') { s.saleConfirm=null; s.saleSelected=new Set(saleVisible().filter(uid=>Profile.canSellItem(uid))); }
        else if(d.saleAct==='clear') clearSale(s);
        else if(d.saleAct==='review') s.saleConfirm=Profile.saleQuote([...s.saleSelected]);
        else if(d.saleAct==='cancel') s.saleConfirm=null;
        else if(d.saleAct==='confirm' && s.saleConfirm) {
          const quote=s.saleConfirm;
          clearSale(s);
          const sold=Profile.sellItems(quote.uids,quote.total);
          s.msg=sold?_t("Продано вещей: {0}. Получено: {1}",[sold.uids.length,money(sold.total)]):_t("Продажа отменена: состав или стоимость вещей изменились.");
          return changed();
        }
        return refreshSaleSummary();
      }
      if (d.shopView) {
        if (d.shopView === 'affordable') s.affordable = !s.affordable;
        else if (d.shopView === 'reset') Object.assign(s, {q:'', set:'all', kind:'all', tier:0, sort:'order', affordable:false});
        else if (d.shopView === 'grid' || d.shopView === 'list') s.catalogView = d.shopView;
        return render();
      }
      if (shelfClick(d)) return;
      if (d.sh === 'pay' && d.shId === 'shop') {
        const top = Hero.shopGearTier(Profile.level()), bk = basketOf('shop'); let total = 0; const picks = [];
        for (const [key, q] of Object.entries(bk)) {
          const [id, tr] = key.split(':'), tier = Number(tr);
          if (!Gear.itemsFor(Profile.data.faction).some((x) => x.id === id && x.rarity !== 'epic') || !(tier >= 1 && tier <= top)) return;
          total += buyPrice(Gear.item({ id, tier }).price) * q; picks.push([id, tier, q]);
        }
        if (!picks.length || !Profile.spend(total)) return;
        let n = 0; for (const [id, tier, q] of picks) for (let i = 0; i < q; i++) { Profile.addItem(Gear.makeEntry(id, tier)); n++; }
        s.basket = {};
        workshopSuccess = 'shop'; s.msg = _t("Куплено вещей: {0}", [n]);
        return received(Profile.data.items.slice(-n));
      }
      if (d.tab) { clearSale(s); s.tab = d.tab; s.msg = ''; return render(); }
      if (d.restier) { s.resTier = Number(d.restier); return render(); }
      if (d.catset || d.guideSet) { s.set = d.catset || d.guideSet; return render(); }
      if (d.catkind) { s.kind = d.catkind; return render(); }
      if (d.cattier) { s.tier = Number(d.cattier); return render(); }
      if (d.buyCat || d.buyWear) {
        const [id, tr] = (d.buyCat || d.buyWear).split(':'), tier = Number(tr), top = Hero.shopGearTier(Profile.level());
        if (!Gear.itemsFor(Profile.data.faction).some((x) => x.id === id && x.rarity !== 'epic') || !(tier >= 1 && tier <= top)) return;
        const it = Gear.item({ id, tier });
        const key = id + ':' + tier;
        if (!root?.contains(b) || (key === lastPurchase && performance.now() < repeatAfter)) return;
        if (d.buyWear && !wearable({id,tier,uid:'tryon-probe'})) return;
        if (!Profile.spend(buyPrice(it.price))) return;
        lastPurchase = key;
        repeatAfter = Infinity;
        try {
          const acquired = Gear.makeEntry(id, tier); Profile.addItem(acquired);
          workshopSuccess = 'shop'; s.msg = _t("Куплено: {0} ({1})", [it.name, Tiers.get(it.tier).name]);
          if (!d.buyWear) return received([acquired]);
          const err = Inventory.equipUid(acquired.uid);
          s.msg += ' · ' + (err || _t("Надето"));
          return changed();
        } finally { repeatAfter = performance.now() + 600; }
      }
      if (d.qty) {
        const store = d.qty === 'cons' ? s.consQty : s.resQty;
        store[d.qtyKey] = Number(d.qtyN);
        return render();
      }
      if (d.buyItem) {                                // устарело (1.6.5): кнопки случайной витрины больше нет; обработчик оставлен для старых тестов
        const e = Profile.shop().stock.find((x) => x.uid === d.buyItem), it = Gear.item(e);
        if (!e || !it) return;
        if (!Profile.spend(buyPrice(it.price))) return;
        Profile.removeFromShop(e.uid); Profile.addItem(e);
        workshopSuccess = 'shop'; s.msg = _t("Куплено: {0} ({1})", [it.name, Tiers.get(it.tier).name]);
        return changed();
      }
      if (d.ammoQty) { s.ammoQty = Number(d.ammoQty); return render(); }
      if (d.buyAmmo) {
        const n = Math.max(1, Number(d.n) || 1), total = buyPrice(Gear.bulkPrice(ammoPrice(d.buyAmmo), n));
        if (!Profile.spend(total)) return;
        Profile.addAmmo(d.buyAmmo, n);
        workshopSuccess = 'shop'; s.msg = _t("Куплено: {0} × {1}", [Ammo.CATALOG[d.buyAmmo].name, n]);
        return changed();
      }
      if (d.spCons || d.spRes) {          // покупка за искры: сначала списание на сервере, потом выдача товара
        const n = Math.max(1, Number(d.n) || 1), sp = Math.max(1, Number(d.sp) || 1), id = d.spCons || d.spRes, rt = Math.min(s.resTier, Profile.shopTop());
        Spark.spend({ kind: 'goods', item: id, n: sp }).then((r) => {
          if (r && r.ok) { if (d.spCons) { Profile.addConsumable(id, n); s.msg = _t("Куплено за искры: {0} × {1}", [Gear.CONSUMABLES[id].name, n]); } else { Profile.addRes(id, rt, n); s.msg = _t("Куплено за искры: {0} × {1}", [resLabel(id, rt), n]); } }
          else s.msg = _t("Не получилось: проверьте подключение и баланс.");
          changed();
        });
        return;
      }
      if (d.buyCons) {
        const c = Gear.CONSUMABLES[d.buyCons], n = Math.max(1, Number(d.n) || 1), total = buyPrice(Gear.bulkPrice(consPrice(d.buyCons), n));
        if (!Profile.spend(total)) return;
        Profile.addConsumable(d.buyCons, n);
        workshopSuccess = 'shop'; s.msg = _t("Куплено: {0} × {1}", [c.name, n]);
        return changed();
      }
      if (d.buyRes) {
        const n = Math.max(1, Number(d.n) || 1), rt = Math.min(s.resTier, Profile.shopTop());
        const total = Gear.bulkPrice(buyPrice(Bestiary.resPrice(d.buyRes, rt) * RES_BUY_MARKUP), n);
        if (!Profile.spend(total)) return;
        Profile.addRes(d.buyRes, rt, n);
        workshopSuccess = 'shop'; s.msg = _t("Куплено: {0} × {1}", [resLabel(d.buyRes, rt), n]);
        return changed();
      }
      if (d.sellItem) {
        clearSale(s);
        if (!Profile.canSellItem(d.sellItem)) return;   // 1.6.4: повторный (устаревший) клик по уже проданной вещи не платит второй раз
        const ent = Profile.item(d.sellItem), it = Gear.item(ent), wf = Gear.wearFactor(ent);     // 1.6.6: изношенная вещь дешевле
        if (!Profile.takeSaleItem(d.sellItem)) return;
        Profile.addCoins(Gear.sellValue(Math.round(it.price * wf), it.tier));
        s.msg = _t("Продано: {0}", [it.name]);
        return changed();
      }
      if (d.sellCons) {
        const c = Gear.consOf(d.sellCons);
        if (!c || !(Profile.data.backpack[d.sellCons] > 0)) return;
        const q = Profile.takeTradeStock('cons',d.sellCons,1); if (!q) return;
        Profile.addCoins(Gear.sellValue(q.unit));
        s.msg = _t("Продано: {0}", [c.name]);
        return changed();
      }
      if (d.sellRes) {
        const [kind, tier] = d.sellRes.split(':'), have = Profile.res(kind, Number(tier));
        const n = d.n === 'all' ? have : 1;
        if (!Profile.takeRes(kind, Number(tier), n)) return;
        Profile.addCoins(Bestiary.resSellPrice(kind, Number(tier)) * n);
        s.msg = _t("Продано: {0} × {1}", [resLabel(kind, Number(tier)), n]);
        return changed();
      }
    },
  };

  /* =============== КУЗНИЦА =============== */
  const FILTERS = [
    ['weapon', _t("Оружие"), (t) => t === 'weapon1' || t === 'weapon2'], ['shield', _t("Щиты"), (t) => t === 'shield'],
    ['head', _t("Шлемы"), (t) => t === 'head'], ['chest', _t("Нагрудники"), (t) => t === 'chest'], ['arms', _t("Наручи"), (t) => t === 'arms'],
    ['shoulders', _t("Наплечники"), (t) => t === 'shoulders'], ['gloves', _t("Перчатки"), (t) => t === 'gloves'],
    ['legs', _t("Поножи"), (t) => t === 'legs'], ['amulet', _t("Амулеты"), (t) => t === 'amulet'], ['bag', _t("Сумки"), (t) => t === 'bag'], ['leash', _t("Поводки"), (t) => t === 'leash'], ['compass', _t("Компасы"), (t) => t === 'compass'], ['belt', _t("Пояса"), (t) => t === 'belt'], ['ranged', _t("Метательное"), (t) => t === 'ranged'],
  ];
  // 2.0.7: позиция с двумя вариантами материала — два переключателя (data-vchoice = «ключ|позиция|вариант»); остальные — обычные счётчики
  const slotsHtml = (c, key) => c.slots.map((sl, i) => (sl.opts.length < 2 ? haveNeed(sl.opts[0].kind, c.tier, c.res.find((r) => r.kind === sl.opts[0].kind).n)
    : `<span class="vgroup" role="group" aria-label="${_t("Материал на выбор")}">${sl.opts.map((o, k) => { const have = Profile.res(o.kind, c.tier); return `<button type="button" class="vopt ${k === sl.chosen ? 'on' : ''} ${have >= o.n ? 'ok' : 'no'}" aria-pressed="${k === sl.chosen}" data-vchoice="${key}|${i}|${k}">${MonsterArt.resIcon(o.kind, c.tier)}<span class="forge-cost-label">${Bestiary.RESOURCES[o.kind].name}<b>${have}/${o.n}</b></span></button>`; }).join('')}</span>`)).join('');
  const costBase = (c, key) => _t("<div class=\"costs\"><span class=\"need {0}\">Монеты: {1}</span>{2}</div>", [Profile.data.coins >= c.coins ? 'ok' : 'no', money(c.coins), c.slots && key ? slotsHtml(c, key) : c.res.map((r) => haveNeed(r.kind, r.tier, r.n)).join('')]);
  // 2.0.9: если не хватает — одной строкой, чего именно (вместо молча серой кнопки)
  const lackHtml = (c) => {
    const miss = [];
    const coinsLack = Math.max(0, (c.coins || 0) - Profile.data.coins);
    if (coinsLack > 0) miss.push(_t("монет: {0}", [money(coinsLack)]));
    for (const r of (c.res || [])) {
      const lack = r.n - Profile.res(r.kind, r.tier);
      if (lack <= 0) continue;
      const weak = Bestiary.resourcesWeak(r.tier, Hero.tierFor(Profile.level()));
      const label = Bestiary.RESOURCES[r.kind].name + ' (' + Tiers.get(r.tier).name + ') ×' + lack;
      const kn = Profile.species(), src = weak ? '' : Bestiary.sourcesOf(r.kind).filter(id => kn.includes(id)).slice(0,3).map(id => Bestiary.MONSTERS[id].name).join(', ');
      miss.push('<div class="lack-material"><span>' + MonsterArt.resIcon(r.kind,r.tier) + ' ' + label + (src ? ' — ' + _t("падает с") + ': ' + src : '') + '</span>' +
        '<button type="button" data-material-find="' + r.kind + ':' + r.tier + '">' + (weak ? _t("Найти в лавке") : _t("Найти источник на карте")) + '</button></div>');
    }
    return miss.length ? '<div class="lack"><b>' + _t("Не хватает") + ':</b> ' + miss.join(' ') + '</div>' : '';
  };
  const costHtml = (c, key) => costBase(c, key) + lackHtml(c);
  // Отдельные ярлыки только для изменившихся характеристик.
  const forgeStatDelta = (before, after) => {
    const changed = Object.keys(after.stats).filter(k => after.stats[k] !== before.stats[k]);
    return changed.length ? `<div class="forge-stat-deltas">${changed.map(k => {
      const a = before.stats[k] || 0, b = after.stats[k] || 0;
      return `<span class="forge-stat-delta"><span>${Gear.STAT_NAMES[k] || k}</span><span>${a} → <b class="${b > a ? 'gain' : 'loss'}">${b}</b></span></span>`;
    }).join('')}</div>` : '';
  };
  const forgeSummary = (c) => {
    const total = c.res.length + 1;
    const ready = c.res.filter((r) => Profile.res(r.kind, r.tier) >= r.n).length + Number(Profile.data.coins >= c.coins);
    return `<div class="forge-readiness ${canPay(c) ? 'ready' : ''}"><b>${_t("Материалы и монеты")}</b><span>${ready} / ${total}</span><progress max="${total}" value="${ready}" aria-label="${_t("Материалы и монеты")}"></progress></div>`;
  };
  // 2.4.5: закладки рецептов («id:цвет»): звёздочка в Кузнице, существа-источники недостающих ресурсов подсвечиваются на карте
  const marks = () => (Profile.data.marks = Array.isArray(Profile.data.marks) ? Profile.data.marks : []);
  const markBtn = (id, tier) => { const k = id + ':' + tier, on = marks().includes(k); return `<button type="button" class="mark-btn${on ? ' on' : ''}" data-mark="${k}" aria-pressed="${on}" title="${_t("Следить за рецептом: существа с нужными ресурсами подсветятся на карте")}">${on ? '★' : '☆'}</button>`; };
  function markedSpecies() {
    const out = new Set();
    for (const k of marks()) {
      const [id, t] = k.split(':'); let cost; try { cost = craftPlan(id, +t); } catch (e) { continue; }
      for (const r of ((cost && cost.res) || [])) if (r.n > Profile.res(r.kind, r.tier) && !Bestiary.resourcesWeak(r.tier, Hero.tierFor(Profile.level()))) for (const sp of Bestiary.sourcesOf(r.kind)) out.add(sp + ':' + r.tier);
    }
    return out;
  }
  const canPay = (c) => c.ok !== false && Profile.data.coins >= c.coins && c.res.every((r) => Profile.res(r.kind, r.tier) >= r.n);
  const pay = (c) => { Profile.spend(c.coins); for (const r of c.res) Profile.takeRes(r.kind, r.tier, r.n); };

  // 1.6.0: подсказки при первом открытии новых вкладок кузницы
  const forgeTip = (tab) => (tab === 'refit' ? tipBox('forge:refit', _t("Вещь цвета на один выше вашего можно перековать за монеты: тогда её можно надеть на 10 уровней раньше. Характеристики не меняются.")) : tab === 'temper' ? tipBox('forge:temper', _t("Закалка усиливает вещь до +5 за монеты. Предел шага растёт с улучшением Кузницы в деревне (Ратуша → «Улучшения деревни»).")) : '');
  /* =============== 1.8.9: стрелки компаса (Кузница) и путевой дневник (Библиотека); логика — js/compass.js =============== */
  const compassState = () => (Profile.data.compass = Compass.clean(Profile.data.compass));
  const cpFactor = () => (evNow().id === 'travel' ? 0.8 : 1);                 // «Неделя странников»: стрелки и дневник на 20% дешевле
  const resNeedHtml = (res) => Object.entries(res).map(([k, n]) => `<span class="need ${resAny(k) >= n ? 'ok' : 'no'}">${Bestiary.RESOURCES[k].name} ${resAny(k)}/${n}</span>`).join(' ');
  const resEnough = (res) => Object.entries(res).every(([k, n]) => resAny(k) >= n);
  function compassForgeBody() {
    const c = compassState(), bt = Profile.beltTier(), P = unitP();
    const intro = bt ? `<p class="hint">${_t("Стрелка переносит героя на материке: «домой» — к Ратуше, «к метке» — на любую вашу метку. Стрелки хранятся только в Поясе (запас каждого вида — {0}) и работают только с надетым Поясом.", [Compass.cap(bt)])}</p>`
      : `<p class="warn hint">${_t("Стрелки хранятся и работают только с Поясом, а пояса на вас нет. Пояс охотника выдаёт Охотничий дом за поручение «Первая добыча».")}</p>`;
    const cards = Compass.KINDS.map((k) => {
      const r = Compass.RECIPES[k], coins = Compass.cost(r, P, cpFactor()), room = Compass.room(c, k, bt);
      const can = bt > 0 && room > 0 && Profile.data.coins >= coins && resEnough(r.res);
      return `<div class="card" style="--t:#c9b48a"><div class="card-body"><span class="item-title">${Compass.NAME[k]()} · ${_t("в поясе {0} из {1}", [Compass.count(c, k), Compass.cap(bt)])}</span><span class="item-foot">${_t("Монеты: {0}", [money(coins)])} · ${resNeedHtml(r.res)}${bt && room <= 0 ? '<br><span class="hint warn">' + _t("Пояс полон") + '</span>' : ''}</span></div><div class="card-act"><button type="button" ${can ? '' : 'disabled'} data-cp-make="${k}">${_t("Сделать")}</button></div></div>`;
    }).join('');
    return `${evBanner()}${intro}<div class="card-list">${cards}</div>`;
  }
  function compassMake(kind) {
    const c = compassState(), bt = Profile.beltTier(), r = Compass.RECIPES[kind];
    if (!r || !Compass.canAdd(c, kind, bt)) return false;
    const coins = Compass.cost(r, unitP(), cpFactor());
    if (Profile.data.coins < coins || !resEnough(r.res)) return false;
    Profile.spend(coins); for (const [k, n] of Object.entries(r.res)) takeResAny(k, n);
    Compass.add(c, kind, bt); Profile.save(); return true;
  }
  function diaryBody() {
    const c = compassState(), P = unitP(), coins = Compass.cost(Compass.DIARY, P, cpFactor());
    if (c.diary) return `<p class="hint">${_t("Путевой дневник у вас уже есть. Откройте журнал на карте (кнопка «Журнал»): у каждой метки появится значок карандаша — название можно вписать.")}</p>`;
    const can = Profile.data.coins >= coins && resEnough(Compass.DIARY.res);
    return `<p class="hint">${_t("В путевом дневнике метки на карте получают названия вместо номеров. Дневник делается один раз.")}</p>
      <div class="card" style="--t:#c9b48a"><div class="card-body"><span class="item-title">${_t("Путевой дневник")}</span><span class="item-foot">${_t("Монеты: {0}", [money(coins)])} · ${resNeedHtml(Compass.DIARY.res)}</span></div><div class="card-act"><button type="button" ${can ? '' : 'disabled'} data-diary-make="1">${_t("Сделать")}</button></div></div>`;
  }
  function diaryMake() {
    const c = compassState(), coins = Compass.cost(Compass.DIARY, unitP(), cpFactor());
    if (c.diary || Profile.data.coins < coins || !resEnough(Compass.DIARY.res)) return false;
    Profile.spend(coins); for (const [k, n] of Object.entries(Compass.DIARY.res)) takeResAny(k, n);
    c.diary = true; Profile.save(); return true;
  }

  /* =============== 1.8.9: самоцветы стражей (Кузница «Огранка»), js/stones.js =============== */
  const gemDot = (c) => `<i class="gem-dot" style="background:${Stones.HEX[c - 1]}"></i>`;
  const jewStoneArt = (c) => Stones.valid(c) && Art.has('items/stone-' + c) ? Art.icon('items/stone-' + c, 'jew-stone-art') : gemDot(c);
  const jewSealArt = (c) => `<span class="jew-seal-art" style="--stone:${Stones.HEX[c - 1]}">${Art.has('items/seal-stone') ? Art.icon('items/seal-stone', 'jew-stone-art') : ''}${jewStoneArt(c)}</span>`;
  function jewelerBody(tab) {
    const S = Profile.stones(), J = st.jeweler, gear = Profile.gear(), P = unitP();
    const all = Array.from({ length: Stones.COLORS }, (_, i) => i + 1);
    if (tab === 'seals') {
      return `<p class="hint">${_t("Печать стража сплавляется из трёх самоцветов одного цвета. У двери подземелья она переносит сразу на этаж стража — если вы там уже бывали.")}</p><div class="card-list jew-list">${all.map((k) => `<div class="card jew-row" style="--stone:${Stones.HEX[k - 1]}"><div class="jew-art">${jewSealArt(k)}</div><div class="card-body"><span class="item-title">${_t("Печать «{0}»", [Stones.name(k)])} · ${_t("есть {0}", [S.seals[k]])}</span><span class="item-foot">${_t("{0 самоцвет|самоцвета|самоцветов} → этаж {1} подземелья", [Stones.SEAL_COST, Stones.sealFloor(k)])}</span><span class="jew-need" data-ready="${S.bag[k] >= Stones.SEAL_COST}">${jewStoneArt(k)} ${S.bag[k]} / ${Stones.SEAL_COST}</span></div><div class="card-act"><button type="button" ${S.bag[k] >= Stones.SEAL_COST ? '' : 'disabled'} data-seal-make="${k}">${_t("Сплавить")}</button></div></div>`).join('')}</div>`;
    }
    if (tab === 'sell') {
      const rows = all.filter((c) => S.bag[c] > 0).map((c) => `<div class="card jew-row" style="--stone:${Stones.HEX[c - 1]}"><div class="jew-art">${jewStoneArt(c)}</div><div class="card-body"><span class="item-title">${Stones.name(c)} × ${S.bag[c]}</span><span class="item-foot">${_t("Цена за штуку: {0}", [money(Stones.sellPrice(c, P))])}</span></div><div class="card-act"><button type="button" data-gem-sell="${c}">${_t("Продать 1")}</button></div></div>`).join('');
      return rows ? `<div class="card-list jew-list">${rows}</div>` : `<p class="hint">${_t("Самоцветов нет. Их роняют каменные стражи подземелья.")}</p>`;
    }
    const c = J.cutColor | 0, selected = Stones.valid(c);
    const bag = all.map((k) => `<button type="button" class="jew-stone ${c === k ? 'on' : ''}" style="--stone:${Stones.HEX[k - 1]}" data-cut-color="${k}" aria-pressed="${c === k}" ${S.bag[k] > 0 ? '' : 'disabled'}>${jewStoneArt(k)}<span>${Stones.name(k)}</span><b>${S.bag[k]}</b></button>`).join('');
    const rows = Object.entries(gear).filter(([, it]) => it && it.uid).map(([slot, it]) => {
      const current = it.cut || 0, belt = slot === 'belt', key = belt ? null : 'power';
      const value = k => belt ? Stones.beltCap(k) : (Stones.cutBonus(k) || {}).power || 0;
      const before = value(current), after = selected ? value(c) : before, delta = after - before;
      const label = belt ? _t("Запас стрелок") : Gear.STAT_NAMES.power;
      const status = !selected ? 'choose' : current === c ? 'same' : S.bag[c] < Stones.cutCost(c) ? 'missing' : 'ready';
      const item = Gear.item(it) || it;
      return `<div class="card jew-row jew-cut" data-cut-state="${status}" style="--stone:${selected ? Stones.HEX[c - 1] : '#c9b48a'}"><div class="jew-art">${itemIcon(item.type, '', item.id)}</div><div class="card-body"><span class="item-title">${item.name || it.id}</span><div class="jew-compare"><div><small>${_t("Сейчас")}</small><span>${current ? jewStoneArt(current) + Stones.name(current) : _t("без огранки")}</span><b>${key ? uiStatIcon(key) : ''}${label} +${before}</b></div>${selected ? `<span class="jew-arrow" aria-hidden="true">→</span><div><small>${_t("После огранки")}</small><span>${jewStoneArt(c)}${Stones.name(c)}</span><b>${key ? uiStatIcon(key) : ''}${label} +${after} <em data-delta="${delta > 0 ? 'up' : delta < 0 ? 'down' : 'same'}">${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta)}</em></b></div>` : ''}</div></div><div class="card-act">${selected ? `<span class="jew-need" data-ready="${S.bag[c] >= Stones.cutCost(c)}">${jewStoneArt(c)} ${S.bag[c]} / ${Stones.cutCost(c)}</span>` : ''}<button type="button" ${status === 'ready' ? '' : 'disabled'} data-cut-do="${it.uid}">${_t("Огранить")}</button></div></div>`;
    }).join('');
    return `<p class="hint">${_t("Выберите самоцвет, затем надетую вещь. Одна грань на вещь; новая заменяет старую, камень не возвращается. Пояс получает больший запас стрелок.")}</p><div class="jew-stones">${bag}</div><div class="card-list jew-list">${rows}</div>`;
  }
  function stoneCut(uid) {
    const S = Profile.stones(), c = st.jeweler.cutColor | 0, e = Profile.data.items.find((i) => i.uid === uid);
    if (!e || !Stones.valid(c) || e.cut === c || !Stones.take(S, c, Stones.cutCost(c))) return false;
    e.cut = c; Profile.save(); Profile.noteMaster('cut', 1); return true;
  }
  const MAGPIE_LINES = [_t("Блестит? Всё, что блестит, приносите мне. Огранить, сплавить, оценить — я сорока, а не слепая курица."), _t("Хороший камень! Видите, как играет?"), _t("Грань легла как по линейке. Теперь вещь сияет.")];
  const jeweler = {
    html() {
      const s = st.jeweler;
      const portrait = (typeof Art !== 'undefined' && Art.hasNpc('magpie-jeweler'))
        ? Art.npcPortrait('magpie-jeweler')
        : `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#1e1a24"/>
            <ellipse cx="50" cy="82" rx="28" ry="9" fill="#34303c"/>
            <path d="M30 80 Q28 50 44 38 Q46 24 56 22 Q66 24 64 38 Q74 52 70 80Z" fill="#1c1c24"/>
            <path d="M44 56 Q52 50 62 58 L60 76 Q50 80 42 74Z" fill="#f4f1e8"/>
            <circle cx="56" cy="30" r="9" fill="#1c1c24"/><circle cx="58" cy="28" r="2.2" fill="#fff"/><circle cx="58.6" cy="28" r="1" fill="#111"/>
            <path d="M63 31 L76 34 L63 37Z" fill="#c9a869"/>
            <path d="M26 40 L30 34 L34 40 L30 46Z" fill="#6aa8e8" stroke="#fff" stroke-width=".8"/>
            <path d="M70 60 L74 54 L78 60 L74 66Z" fill="#e0605a" stroke="#fff" stroke-width=".8"/></svg>`;
      const scene = (typeof Art !== 'undefined' && Art.hasScene('jeweler'))
        ? ` style="background-image:linear-gradient(180deg, rgba(20,16,10,.7), rgba(20,16,10,.88)), url('${Art.sceneUrl('jeweler')}');background-size:cover;background-position:center"` : '';
      const body = `<div class="npc-row"><span class="npc-portrait">${portrait}</span><div class="npc-say"><b>${_t("Сорока-ювелир")}</b><p class="hint">${s.msg || MAGPIE_LINES[0]}</p></div></div>${jewelerBody(s.tab)}`;
      return `<div class="modal" role="dialog" aria-label="${_t("Ювелирная лавка")}">${head(_t("Ювелирная лавка"))}${tabs([['cut', _t("Огранка")], ['seals', _t("Печати")], ['sell', _t("Скупка")]], s.tab)}<div class="screen-body tavern-body"${scene}>${body}</div></div>`;
    },
    click(b) {
      const s = st.jeweler, d = b.dataset;
      if (d.tab) { s.tab = d.tab; s.msg = ''; return render(); }
      if (d.cutColor) { s.cutColor = Number(d.cutColor); return render(); }
      if (d.cutDo) { s.msg = stoneCut(d.cutDo) ? MAGPIE_LINES[2] : _t("Не получилось."); return changed(); }
      if (d.sealMake) { s.msg = Stones.makeSeal(Profile.stones(), Number(d.sealMake)) ? (Profile.save(), _t("Печать сплавлена.")) : _t("Не хватает самоцветов."); return changed(); }
      if (d.gemSell) { const c = Number(d.gemSell), S = Profile.stones(); if (Stones.take(S, c, 1)) { Profile.addCoins(Stones.sellPrice(c, unitP())); Profile.save(); s.msg = MAGPIE_LINES[1]; } return changed(); }
    },
  };

  // Ранний слой игры: пока у героя меньше 10 побед, сложные экраны спрятаны (кузница в полном виде, Библиотека, медали, бестиарий).
  const EARLY_WINS = 10;
  const earlyGame = () => (Profile.data.wins || 0) < EARLY_WINS;
  const earlyLeft = () => Math.max(0, EARLY_WINS - (Profile.data.wins || 0));
  // 2.4.7: вкладки Кузницы открываются по ступеням (число побед); в тестовом режиме unlockAll открыто всё
  const FORGE_TABS = [['upgrade', 0], ['craft', 0], ['repair', 10], ['ammo', 10], ['temper', 15], ['compass', 15], ['refit', 20], ['swap', 20]];
  const forgeOpen = (id) => { const t = FORGE_TABS.find((x) => x[0] === id); return !t || (typeof Balance !== 'undefined' && Balance.unlockAll) || (Profile.data.wins || 0) >= t[1]; };
  const lockedModal = (title, text) => `<div class="modal" role="dialog" aria-label="${title}">${head(title)}<div class="screen-body"><p class="hint">${text}</p></div></div>`;
  const forge = {
    html() {
      const s = st.forge;
      const early = earlyGame();                                  // первые бои: только «Улучшить цвет» и «Создать вещь» (одна простая вещь)
      if (!forgeOpen(s.tab)) s.tab = 'upgrade';
      // «В кузнице научились…»: один раз сообщаем о новых вкладках (у старых сохранений — молча)
      const openNow = FORGE_TABS.filter((x) => forgeOpen(x[0])).map((x) => x[0]), seen = Profile.data.forgeSeen;
      let learned = '';
      if (!Array.isArray(seen)) { Profile.data.forgeSeen = early ? openNow : openNow.filter(() => true); }
      else { const nw = openNow.filter((x) => !seen.includes(x)); if (nw.length) { const NM = { repair: _t("Починка"), ammo: _t("Варка"), temper: _t("Закалка"), compass: _t("Стрелки"), refit: _t("Перековка"), swap: _t("Обмен") }; learned = nw.map((x) => NM[x]).filter(Boolean).join(', '); Profile.data.forgeSeen = openNow; Profile.save(); } }
      let body = '';
      if (s.tab === 'upgrade') {
        const items = Profile.data.items.map((e) => Gear.item(e)).sort((a, b) => b.tier - a.tier || a.name.localeCompare(b.name));
        if (!s.sel || !Profile.item(s.sel)) s.sel = items[0] ? items[0].uid : null;
        const list = items.map((it) => `<button type="button" class="itembtn ${s.sel === it.uid ? 'on' : ''}" data-pick="${it.uid}">${itemCard(it, Profile.equippedUid(it.uid) ? _t("в экипировке") : '')}</button>`).join('') || _t("<p class=\"hint\">У вас нет вещей.</p>");
        let detail = _t("<p class=\"hint\">Выберите вещь слева.</p>");
        if (s.sel) {
          const it = Gear.item(Profile.item(s.sel)), uref = { mode: 'upgrade', entry: Profile.item(s.sel) }, cost = Gear.upgradeCost(Profile.item(s.sel)) && (Forge.hasPlan(uref) ? forgeCost(planOfRef(uref)) : forgeCost(Gear.upgradeCost(Profile.item(s.sel))));
          if (!cost) detail = _t("{0}<p class=\"hint\">Эта вещь уже Обсидиановая — выше улучшать некуда.</p>", [itemCard(it, _t("Максимальный уровень"))]);
          else {
            const next = Gear.item({ ...Profile.item(s.sel), tier: it.tier + 1 });
            const lvlWarn = Hero.canWear(next.wt, Profile.level()) ? '' : _t("<p class=\"hint warn\">Вещь цвета «{0}» можно надеть с {1}-го уровня.</p>", [Tiers.get(next.tier).name, Hero.itemLevel(next.wt)]);
            const worn = Profile.equippedUid(it.uid), locked = worn && !canEditGear();
            detail = _t("{0}<div class=\"arrow-down\">повышение до {1}</div>{2}\n              <h3>Стоимость (ресурсы того же цвета, что у вещи)</h3>{3}{4}\n              {5}\n              <div class=\"reset\"><button type=\"button\" data-do-upgrade=\"1\" {6}>Улучшить</button></div>", [itemCard(it, _t("Сейчас")), itemChip(next.tier), itemCard(next, Hero.pointsOn() ? _t("В очках снаряжения: {0} → {1}", [it.cost, next.cost]) : '') + forgeStatDelta(it, next), costHtml(cost, Forge.hasPlan(uref) ? planKey(uref) : null), lvlWarn, locked ? _t("<p class=\"hint warn\">Надетую вещь можно улучшать до первого хода боя или после его окончания.</p>") : '', canPay(cost) && !locked ? '' : 'disabled']);
            if (Profile.item(it.uid).fit) detail += `<p class="hint">${_t("Перековка вещи сохранится после улучшения.")}</p>`;
            detail += forgeComparison(uref.entry,cost);
            detail += `<div class="reset">${tryBtn('upgrade', it.uid)}</div>`;
          }
        }
        body = `<div class="two-col forge-split" data-view="${s.view === 'detail' ? 'detail' : 'list'}"><div class="item-list tall">${list}</div><div class="forge-detail"><button type="button" class="forge-back" data-fback="1">${uiActionIcon('back')}<span>${_t("К списку")}</span></button>${detail}</div></div>`;
      } else if (s.tab === 'refit') {
        // 1.6.0: перековка — вещь следующего цвета за монеты становится носимой на цвет раньше
        const lv = Profile.level();
        const items = Profile.data.items.map((e) => Gear.item(e)).filter((it) => it.tier > 1 && (it.fit || !Hero.canWear(it.tier, lv))).sort((a, b) => b.tier - a.tier || a.name.localeCompare(b.name));
        if (!s.sel || !items.some((it) => it.uid === s.sel)) s.sel = items[0] ? items[0].uid : null;
        const list = items.map((it) => `<button type="button" class="itembtn ${s.sel === it.uid ? 'on' : ''}" data-pick="${it.uid}">${itemCard(it, it.fit ? _t("перекована") : '')}</button>`).join('') || `<p class="hint">${_t("Нет вещей, которые можно перековать: нужна вещь цвета на один выше вашего.")}</p>`;
        let detail = `<p class="hint">${_t("Перековка: вещь следующего цвета можно носить на {0 уровень|уровня|уровней} раньше. Характеристики не меняются.", [Balance.hero.levelsPerTier])}</p>`;
        if (s.sel && Profile.item(s.sel)) {
          const e = Profile.item(s.sel), it = Gear.item(e), fc = forgeCost(Gear.fitCost(e, lv));
          if (it.fit) detail = itemCard(it, _t("Уже перекована")) + `<p class="hint">${_t("Теперь её можно надеть с {0}-го уровня.", [Hero.itemLevel(it.wt)])}</p>`;
          else if (!fc) detail = itemCard(it, '') + `<p class="hint warn">${_t("Перековать можно только вещь на один цвет выше вашего.")}</p>`;
          else {
            const can = Profile.data.coins >= fc.coins;
            detail = `${itemCard(it, '')}<p class="hint">${_t("Сейчас: с {0}-го уровня → после перековки: с {1}-го.", [Hero.itemLevel(it.tier), Hero.itemLevel(it.tier - 1)])}</p>
              <div class="costs"><span class="need ${can ? 'ok' : 'no'}">${_t("Монеты: {0}", [money(fc.coins)])}</span></div>
              <div class="row"><button type="button" class="primary" data-do-refit="1" ${can ? '' : 'disabled'}>${_t("Перековать")}</button></div>`;
            detail += `<div class="row">${tryBtn('refit', it.uid)}</div>`;
          }
        }
        body = `<div class="two-col forge-split" data-view="${s.view === 'detail' ? 'detail' : 'list'}"><div class="item-list tall">${list}</div><div class="forge-detail"><button type="button" class="forge-back" data-fback="1">${uiActionIcon('back')}<span>${_t("К списку")}</span></button>${detail}</div></div>`;
      } else if (s.tab === 'temper') {
        // 1.5.1: закалка вещей за золото. Предел шага даёт улучшение Кузницы (Ратуша → «Улучшения деревни»).
        const cap = Math.min(Gear.TEMPER_MAX, Village.temperCap(Profile.data.village));
        const items = Profile.data.items.map((e) => Gear.item(e)).sort((a, b) => b.tier - a.tier || b.plus - a.plus || a.name.localeCompare(b.name));
        if (!s.sel || !Profile.item(s.sel)) s.sel = items[0] ? items[0].uid : null;
        const list = items.map((it) => `<button type="button" class="itembtn ${s.sel === it.uid ? 'on' : ''}" data-pick="${it.uid}">${itemCard(it, Profile.equippedUid(it.uid) ? _t("в экипировке") : '')}</button>`).join('') || `<p class="hint">${_t("Вещей нет")}</p>`;
        let detail = `<p class="hint">${_t("Выберите вещь слева.")}</p>`;
        if (s.sel && Profile.item(s.sel)) {
          const e = Profile.item(s.sel), it = Gear.item(e), tc = Gear.temperCost(e);
          const intro = cap <= 0 ? `<p class="hint warn">${_t("Закалка откроется после улучшения Кузницы: Ратуша → «Улучшения деревни».")}</p>` : `<p class="hint">${_t("Закалка до +{0} (больше — после улучшения Кузницы). Прибавка к исходным характеристикам — 4% за шаг с округлением; шаг без прироста бесплатный.", [cap])}</p>`;
          if (!tc) detail = itemCard(it, _t("Закалка +{0} — максимум", [it.plus])) + intro;
          else {
            const nx = Gear.item({ ...e, plus: tc.plus }), can = it.plus < cap && Profile.data.coins >= tc.coins;
            const delta = forgeStatDelta(it, nx);
            detail = `${itemCard(it, '')}<div class="arrow-down">${_t("закалка до +{0}", [tc.plus])}</div>${itemCard(nx, delta ? '' : _t("Без прироста характеристик — бесплатно"))}${delta}${intro}
              <div class="costs"><span class="need ${Profile.data.coins >= tc.coins ? 'ok' : 'no'}">${_t("Монеты: {0}", [money(tc.coins)])}</span></div>
              <div class="row"><button type="button" class="primary" data-do-temper="1" ${can ? '' : 'disabled'}>${_t("Закалить")}</button></div>`;
            detail += `<div class="row">${tryBtn('temper', it.uid)}</div>`;
          }
        }
        body = `<div class="two-col forge-split" data-view="${s.view === 'detail' ? 'detail' : 'list'}"><div class="item-list tall">${list}</div><div class="forge-detail"><button type="button" class="forge-back" data-fback="1">${uiActionIcon('back')}<span>${_t("К списку")}</span></button>${detail}</div></div>`;
      } else if (s.tab === 'repair') {
        // 1.6.6: починка — полный ремонт вещи стоит треть её цены, пункты пропорционально; скидка народа на Кузницу действует
        const worn = Profile.data.items.map((e) => Gear.item(e)).filter((it) => it.dur < it.maxDur).sort((a, b) => a.dur / a.maxDur - b.dur / b.maxDur || b.tier - a.tier);
        if (!s.sel || !worn.some((it) => it.uid === s.sel)) s.sel = worn[0] ? worn[0].uid : null;
        const list = worn.map((it) => `<button type="button" class="itembtn ${s.sel === it.uid ? 'on' : ''}" data-pick="${it.uid}">${itemCard(it, (Profile.equippedUid(it.uid) ? _t("в экипировке · ") : '') + _t("починка целиком: {0}", [money(repairPrice(Profile.item(it.uid)))]))}</button>`).join('') || `<p class="hint">${_t("Все вещи целы.")}</p>`;
        let detail = `<p class="hint">${_t("Каждое поражение снимает 1 пункт прочности с надетых вещей. Сломанная вещь (0) снимается и не надевается, пока её не починят. Полная починка стоит треть цены вещи.")}</p>`;
        if (s.sel && Profile.item(s.sel)) {
          const e = Profile.item(s.sel), it = Gear.item(e), miss = it.maxDur - it.dur;
          const btn = (n, label) => { const c = repairPrice(e, Math.min(n, miss)); return `<button type="button" data-do-repair="${n}" ${Profile.data.coins >= c && miss > 0 ? '' : 'disabled'}>${label} — ${money(c)}</button>`; };
          detail = `${itemCard(it, '')}<div class="budget-bar forge-durability" role="progressbar" aria-label="${_t("Прочность")}" aria-valuemin="0" aria-valuemax="${it.maxDur}" aria-valuenow="${it.dur}"><i style="width:${Math.round(100 * it.dur / it.maxDur)}%"></i></div>
            <p class="hint">${_t("Прочность {0} из {1}. Не хватает: {2}.", [it.dur, it.maxDur, miss])}</p>
            <div class="row">${[btn(1, '+1'), miss > 5 ? btn(5, '+5') : '', miss > 10 ? btn(10, '+10') : '', btn(miss, _t("Починить полностью"))].join('')}</div>`;
        }
        const allCost = worn.reduce((sum, it) => sum + repairPrice(Profile.item(it.uid)), 0);
        const all = worn.length > 1 ? `<div class="row"><button type="button" class="primary" data-do-repair-all="1" ${Profile.data.coins >= allCost ? '' : 'disabled'}>${_t("Починить всё ({0}) — {1}", [worn.length, money(allCost)])}</button></div>` : '';
        body = `<div class="two-col forge-split" data-view="${s.view === 'detail' ? 'detail' : 'list'}"><div class="item-list tall">${list}</div><div class="forge-detail"><button type="button" class="forge-back" data-fback="1">${uiActionIcon('back')}<span>${_t("К списку")}</span></button>${detail}</div></div>${all}`;
      } else if (s.tab === 'swap') {
        // 1.7.5: обмен цветов ресурсов и подсказка «где добыть»
        // 2.0.6: обмен по фактическим ценам, количество выбирает игрок; меньше minTake обмен недоступен (потеря не меньше 10%)
        const known = Profile.species();
        s.swapN = s.swapN || {};
        const rows = Profile.resList().map((r) => {
          const src = Bestiary.sourcesOf(r.kind).filter((id) => known.includes(id)).map((id) => Bestiary.MONSTERS[id].name).join(', ') || _t("пока неизвестно");
          const dirBlock = (dir) => {
            const to = dir === 'up' ? r.tier + 1 : r.tier - 1, q0 = Bestiary.exchangeQuote(r.kind, r.tier, to, 1);
            if (!q0) return '';
            const key = `${r.kind}:${r.tier}:${dir}`, enough = r.n >= q0.minTake;
            const cap = Math.min(r.n, Bestiary.EXCHANGE.maxTake), n = Math.max(q0.minTake, Math.min(Number(s.swapN[key]) || q0.minTake, Math.max(cap, q0.minTake)));
            const q = Bestiary.exchangeQuote(r.kind, r.tier, to, n);
            const label = dir === 'up' ? _t("Вверх → «{0}»", [Tiers.get(to).name]) : _t("Вниз → «{0}»", [Tiers.get(to).name]);
            const step = `<div class="qty-picker"><button type="button" class="qs" data-swapq="${key}:min" ${enough ? '' : 'disabled'}>${_t("мин.")}</button><button type="button" class="qs" data-swapq="${key}:-1" ${enough && n > q0.minTake ? '' : 'disabled'}>−</button><b class="swap-n">${n}</b><button type="button" class="qs" data-swapq="${key}:1" ${enough && n < cap ? '' : 'disabled'}>+</button><button type="button" class="qs" data-swapq="${key}:max" ${enough && n < cap ? '' : 'disabled'}>${_t("все")}</button></div>`;
            const go = enough ? `<button type="button" data-swap="${key}" ${q.ok && r.n >= n ? '' : 'disabled'}>${_t("Обменять: {0} → {1} (потеря {2}%)", [n, q.give, Math.round((100 - q.keepPct) * 10) / 10])}</button>` : `<span class="hint">${_t("Нужно не меньше {0} шт.", [q0.minTake])}</span>`;
            return `<div class="swap-dir"><span class="hint">${label}</span>${enough ? step : ''}${go}</div>`;
          };
          return `<div class="card" style="--t:${tierColor(r.tier)}">${MonsterArt.resIcon(r.kind, r.tier)}<div class="card-body"><span class="item-title">${resLabel(r.kind, r.tier)} × ${r.n}</span><span class="item-foot">${_t("Где добыть: {0}", [src])}</span>${dirBlock('up')}${dirBlock('down')}</div></div>`;
        }).join('') || _t("<p class=\"hint\">Ресурсов пока нет: они выпадают из существ.</p>");
        body = `<p class="hint">${_t("Обмен — только между соседними цветами одного ресурса, по ценам ресурсов и с потерей не меньше 10%. Монеты не нужны.")}</p><div class="card-list">${rows}</div>`;
      } else if (s.tab === 'compass') {
        body = compassForgeBody();
      } else if (s.tab === 'ammo') {
        // 2.2.9: «Варка» — обычный заряд из любого ресурса и усиленный из ресурса «своей» группы (см. Balance.brew)
        const ak = Profile.shotKind(), AM = Ammo.CATALOG[ak], top = Hero.tierFor(Profile.level());
        const unit = ammoPrice(ak), fee = Ammo.brewFee(unit), lvl = Profile.brewLevel(), lo = Math.max(1, top - 1), C = Ammo.CRAFT;
        const rows = Profile.resList().filter((r) => r.tier >= lo).map((r) => {
          const rp = Bestiary.resPrice(r.kind, r.tier), g = Ammo.groupOf(r.kind);
          const need0 = Ammo.brewNeed(null, unit, rp), can0 = r.n >= need0 && Profile.data.coins >= fee;
          let vBtn = '', vNote = '';
          if (g && Ammo.unlocked(g, lvl)) {
            const need = Ammo.brewNeed(g, unit, rp, lvl), out = Ammo.brewOut(g, lvl);
            vBtn = `<button type="button" data-craft-ammo="${r.kind}:${r.tier}:${g}" ${r.n >= need && Profile.data.coins >= fee ? '' : 'disabled'} title="${Ammo.VDESC[g]}">${Ammo.VNAME[g]}: ${need} → ${out}</button>`;
            vNote = `<span class="item-foot">${Ammo.VNAME[g]}: ${Ammo.VDESC[g]}</span>`;
          } else if (g) vNote = `<span class="item-foot hint">${_t("{0}: с уровня мастерства {1}", [Ammo.VNAME[g], Ammo.brewUnlockLevel(g)])}</span>`;
          return `<div class="card" style="--t:${tierColor(r.tier)}">${MonsterArt.resIcon(r.kind, r.tier)}<div class="card-body"><span class="item-title">${need0} × ${resLabel(r.kind, r.tier)} → ${C.out} × ${AM.short}</span><span class="item-foot">${_t("У вас: {0} · работа кузнеца: {1}", [r.n, money(fee)])}</span>${vNote}</div>
          <div class="card-act"><button type="button" data-craft-ammo="${r.kind}:${r.tier}:" ${can0 ? '' : 'disabled'}>${_t("Изготовить")}</button>${vBtn}</div></div>`;
        }).join('') || _t("<p class=\"hint\">Нужны ресурсы: цвет «{0}» или выше — они выпадают из существ.</p>", [Tiers.get(lo).name]);
        const stockLine = Ammo.stocks((x) => (Ammo.parse(x).kind === ak ? Profile.ammo(x) : 0)).map((x) => `${Ammo.icon(x)}<span class="need ok">${Ammo.stockName(x)} × ${Profile.ammo(x)}</span>`).join('');
        body = `<div class="card" style="--t:#c9b48a">${Ammo.icon(ak)}<div class="card-body"><span class="item-title">${AM.name}</span><span class="item-foot">${AM.desc}</span><span class="item-foot">${_t("Мастерство варки: уровень {0} · сварено {1} шт.", [lvl, Profile.data.brewMade || 0])}</span><div class="stock-line">${stockLine}</div></div></div>
          <h3>${_t("Изготовить из ресурсов")}</h3><div class="card-list">${rows}</div>`;
      } else {
        const f = FILTERS.find((x) => x[0] === s.filter);
        const top = Hero.tierFor(Profile.level());
        if (!s.craftTier || s.craftTier > top) s.craftTier = top;
        const ct = s.craftTier;
        const bases = early ? Gear.craftFor(Profile.data.faction, ct).sort((a, b) => a.cost - b.cost).slice(0, 1) : Gear.craftFor(Profile.data.faction, ct).filter((b) => f[2](b.type)).sort((a, b) => a.cost - b.cost);
        const recipes = bases.map((b) => ({ b, cost: craftPlan(b.id, ct) }));
        const visible = recipes.filter(({ cost }) => !s.readyOnly || early || canPay(cost));
        const list = visible.map(({ b, cost }) => {
          const it = Gear.item({ id: b.id, tier: ct }), ckey = planKey({ mode: 'craft', itemId: b.id, tier: ct });
          return `<div class="craft-unit forge-blueprint"><div class="forge-blueprint-heading"><span>${_t("Чертёж")}</span><i aria-hidden="true"></i><span>${Tiers.get(ct).name}</span></div>${itemCard(it, _t("{0} · из ресурсов цвета «{1}»", [Gear.RARITY_NAMES[b.rarity], Tiers.get(ct).name]), _t("<button type=\"button\" data-craft=\"{0}\" {1}>Создать</button>", [b.id, canPay(cost) ? '' : 'disabled']) + tryBtn('craft', b.id) + markBtn(b.id, ct))}<div class="forge-materials">${forgeSummary(cost)}${costHtml(cost, ckey)}</div></div>`;
        }).join('');
        body = early ? `<p class="hint">${_t("Для начала — одна простая вещь. Остальные вещи и вкладки Кузницы откроются после первых боёв.")}</p><div class="card-list">${list}</div>` : _t("<div class=\"tabs sub\">{0}</div>\n          <p class=\"hint\">Цвет новой вещи (до цвета вашего уровня):</p>{1}<div class=\"card-list\">{2}</div>", [FILTERS.map(([k, label]) => `<button type="button" class="${k === s.filter ? 'on' : ''}" data-filter="${k}">${label}</button>`).join(''), tierPicker(top, ct, 'crafttier'), list]);
      }
      // 2.4.7: список ресурсов свёрнут (одна строка «N ▾»), чтобы сразу были видны предметы, а не длинный перечень ресурсов
      if (s.tab === 'craft' && !early) {
        body = `<div class="forge-filter"><button type="button" data-forge-ready="1" aria-pressed="${!!s.readyOnly}" class="${s.readyOnly ? 'on' : ''}">${_t("Можно изготовить сейчас")}</button></div>` + body;
        if (!body.includes('craft-unit')) body += `<p class="hint">${_t("Нет подходящих рецептов")}</p>`;
      }
      const resList = Profile.resList(), resChips = resList.map((r) => `<span class="need ok">${MonsterArt.resIcon(r.kind, r.tier)}${resLabel(r.kind, r.tier)} × ${r.n}</span>`).join('');
      const res = resChips ? `<details class="res-fold"${st.forgeResOpen ? ' open' : ''}><summary>${resList.length} ▾</summary><div class="res-chips">${resChips}</div></details>` : _t("<span class=\"hint\">Ресурсов нет</span>");
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Кузница\">{0}{1}\n        <div class=\"screen-body tavern-body\"{2}>{3}<div class=\"stock-line\">Ваши ресурсы: {4}</div>{5}</div></div>", [head(_t("Кузница")), tabs((early ? [['upgrade', _t("Улучшить цвет")], ['craft', _t("Создать вещь")]] : [['upgrade', _t("Улучшить цвет")], ['craft', _t("Создать вещь")], ['temper', _t("Закалка")], ['refit', _t("Перековка")], null, ['ammo', _t("Варка")], ['compass', _t("Стрелки")], ['swap', _t("Обмен")], null, ['repair', _t("Починка")]].filter((x) => !x || forgeOpen(x[0]))), s.tab), sceneStyle('forge'), (s.msg ? `<div class="gear-toast">${s.msg}</div>` : '') + (learned ? `<div class="gear-toast">${_t("В кузнице научились: {0}", [learned])}</div>` : ''), res, forgeTip(s.tab) + body]);
    },
    click(b) {
      const s = st.forge, d = b.dataset;
      if (d.tab) { s.tab = d.tab; s.msg = ''; s.view = 'list'; return render(); }
      if (d.cpMake) { s.msg = compassMake(d.cpMake) ? _t("Стрелка в поясе.") : _t("Не получилось: нужен пояс со свободным местом, монеты и ресурсы."); return changed(); }
      if (d.filter) { s.filter = d.filter; return render(); }
      if (d.forgeReady) { s.readyOnly = !s.readyOnly; return render(); }
      if (d.crafttier) { s.craftTier = Number(d.crafttier); return render(); }
      if (d.fback) { s.view = 'list'; return render(); }
      if (d.pick) { s.sel = d.pick; s.msg = ''; s.view = 'detail'; return render(); }
      if (d.doRefit) {
        const e = Profile.item(s.sel), fc = e && forgeCost(Gear.fitCost(e, Profile.level()));
        if (!fc || !Profile.spend(fc.coins)) return;
        e.fit = true;
        Profile.save();
        workshopSuccess = 'forge'; s.msg = _t("Перекована: {0} — теперь можно надеть с {1}-го уровня", [Gear.item(e).name, Hero.itemLevel(Gear.item(e).wt)]);
        onGearChanged();
        return received([e]);
      }
      if (d.doRepair) {
        const e = Profile.item(s.sel); if (!e) return;
        const n = Math.max(1, Math.floor(Number(d.doRepair)) || 1), price = repairPrice(e, n);
        if (!price || !Profile.repairItem(e.uid, n, price)) return;
        workshopSuccess = 'forge'; s.msg = _t("Починено: {0}", [Gear.item(e).name]);
        onGearChanged();
        return changed();
      }
      if (d.doRepairAll) {
        const worn = Profile.data.items.filter((e) => Gear.durOf(e).cur < Gear.durOf(e).max);
        const total = worn.reduce((sum, e) => sum + repairPrice(e), 0);
        if (!worn.length || Profile.data.coins < total) return;
        for (const e of worn) Profile.repairItem(e.uid, undefined, repairPrice(e));
        workshopSuccess = 'forge'; s.msg = _t("Починено вещей: {0}", [worn.length]);
        onGearChanged();
        return changed();
      }
      if (d.doTemper) {
        const e = Profile.item(s.sel), tc = e && Gear.temperCost(e), cap = Math.min(Gear.TEMPER_MAX, Village.temperCap(Profile.data.village));
        if (!tc || tc.plus > cap || (tc.coins > 0 && !Profile.spend(tc.coins))) return;
        e.plus = tc.plus;
        Profile.save(); if (tc.coins > 0) Profile.noteMaster('craft', 1);
        workshopSuccess = 'forge'; s.msg = _t("Закалено: {0}", [Gear.item(e).name]);
        onGearChanged();
        return received([e]);
      }
      if (d.vchoice) {
        const [key, i, k] = d.vchoice.split('|'), ref = refOfKey(key); if (!ref) return;
        const cur = planOfRef(ref); if (!cur.ok && !cur.choice) return;
        const ch = cur.choice.slice(); ch[Number(i)] = Number(k);
        if (Forge.plan(ref, ch).err === 'bad-choice') return;
        (s.choice = s.choice || {})[key] = ch;
        return render();
      }
      if (d.doUpgrade) {
        const e = Profile.item(s.sel), uref = { mode: 'upgrade', entry: e }, cost = Forge.hasPlan(uref) ? forgeCost(planOfRef(uref)) : forgeCost(Gear.upgradeCost(e));
        if (!cost || !canPay(cost)) return;
        pay(cost);
        Gear.setTier(e, e.tier + 1);          // 1.6.6: прочность сохраняет долю
        Profile.save();
        const it = Gear.item(e);
        workshopSuccess = 'forge'; s.msg = _t("Улучшено: {0} — теперь {1}", [it.name, Tiers.get(it.tier).name]) + (e.fit ? ' ' + _t("Перековка сохранена.") : '');
        // если вещь надета и очки превышены — снимаем её
        const worn = Profile.equippedUid(e.uid);
        if (worn && !Hero.canWear(Gear.item(e).wt, Profile.level())) {
          Profile.data.loadout[worn] = null;
          Profile.save();
          s.msg += _t(". Такой цвет можно надеть только с {0}-го уровня — вещь снята в сумку", [Hero.itemLevel(Gear.item(e).wt)]);
        } else if (worn && Gear.totalCost(Profile.gear()) > Profile.budget()) {
          Profile.data.loadout[worn] = null;
          Profile.save();
          s.msg += _t(". Лимит очков превышен — вещь снята");
        }
        onGearChanged();
        return received([e]);
      }
      if (d.swapq) {
        const [kind, tier, dir, op] = d.swapq.split(':'), t = Number(tier), to = dir === 'up' ? t + 1 : t - 1;
        const q0 = Bestiary.exchangeQuote(kind, t, to, 1);
        if (!q0) return;
        const key = `${kind}:${tier}:${dir}`, have = Profile.res(kind, t);
        let n = Math.max(q0.minTake, Number((s.swapN || {})[key]) || q0.minTake);
        const cap = Math.min(have, Bestiary.EXCHANGE.maxTake);
        n = op === 'min' ? q0.minTake : op === 'max' ? cap : n + (Number(op) || 0);
        (s.swapN = s.swapN || {})[key] = Math.max(q0.minTake, Math.min(n, Math.max(cap, q0.minTake)));
        return render();
      }
      if (d.swap) {
        // количество и пересчёт — только здесь и в Profile.exchange; из разметки берутся лишь вид, цвет и направление
        const [kind, tier, dir] = d.swap.split(':'), t = Number(tier), to = dir === 'up' ? t + 1 : t - 1;
        const q0 = Bestiary.exchangeQuote(kind, t, to, 1);
        if (!q0) return;
        const n = Math.max(q0.minTake, Math.min(Number((s.swapN || {})[d.swap]) || q0.minTake, Profile.res(kind, t), Bestiary.EXCHANGE.maxTake));
        const q = Profile.exchange(kind, t, to, n);
        if (!q) return;
        s.msg = _t("Обмен: {0} × {1} → {2} × {3}", [resLabel(kind, t), q.take, resLabel(kind, to), q.give]);
        return render();
      }
      if (d.craftAmmo) {
        const [kind, tier, grp] = d.craftAmmo.split(':'), ak = Profile.shotKind(), unit = ammoPrice(ak), fee = Ammo.brewFee(unit), lvl = Profile.brewLevel();
        const g = grp || null;
        if (g && (Ammo.groupOf(kind) !== g || !Ammo.unlocked(g, lvl))) return;          // свойство — только из ресурса своей группы и с нужного уровня
        const need = Ammo.brewNeed(g, unit, Bestiary.resPrice(kind, Number(tier)), lvl), out = Ammo.brewOut(g, lvl);
        if (Profile.data.coins < fee || !Profile.takeRes(kind, Number(tier), need)) return;
        Profile.spend(fee);
        const key = Ammo.keyOf(ak, g);
        Profile.addAmmo(key, out); Profile.noteBrew(out);
        workshopSuccess = 'forge'; s.msg = _t("Изготовлено: {0} × {1}", [Ammo.stockName(key), out]);
        return changed();
      }
      if (d.mark) {
        const m = marks(), i = m.indexOf(d.mark);
        if (i >= 0) m.splice(i, 1); else { m.push(d.mark); if (m.length > 5) m.shift(); }
        Profile.save(); return changed();
      }
      if (d.craft) {
        const cost = craftPlan(d.craft, s.craftTier || 1);
        if (!canPay(cost)) return;
        pay(cost);
        const e = Gear.makeEntry(d.craft, s.craftTier || 1);
        Profile.addItem(e); Profile.noteMaster('craft', 1);
        workshopSuccess = 'forge'; s.msg = _t("Создано: {0}", [Gear.item(e).name]);
        return received([e]);
      }
    },
  };

  /* =============== БЕСТИАРИЙ =============== */
  /* 1.6.0: список бестиария — сетка портретов с поиском и фильтрами; на узком экране карточка существа открывается отдельным экраном */
  const bestOrdered = (known) => { const open = new Set(known); return [...Bestiary.ORDER.filter(x => open.has(x)), ...Bestiary.ORDER.filter(x => !open.has(x) && HexMap.SPAWN[x])]; };   // неизвестные — в конец (скрытых вроде щуки в списке нет)
  function bestVisible(s, known) {
    const q = (s.q || '').trim().toLowerCase(), opened = new Set(known);
    return bestOrdered(known).filter((id) => {
      const open = opened.has(id), m = Bestiary.MONSTERS[id];
      if (s.findTier && (!HexMap.SPAWN[id] || Number(s.findTier) < HexMap.SPAWN[id].tiers[0] || Number(s.findTier) > HexMap.SPAWN[id].tiers[1])) return false;
      if (s.findRes && !m.drops.some(d => d[0] === s.findRes && d[1] > 0 && d[2] > 0)) return false;
      if (s.f === 'open' && !open) return false;
      if (s.f === 'locked' && open) return false;
      if (s.fam && (!open || m.family !== s.fam)) return false;
      if (q && !(open && (typeof Wiki !== 'undefined' && Wiki.qmatch ? Wiki.qmatch(m.name, q) : m.name.toLowerCase().includes(q)))) return false;   // закрытых по имени не ищем
      return true;
    });
  }
  // 2.0.9: где искать закрытое существо: местность (или подземелье / особое место)
  function whereHint(id) {
    const sp = HexMap.SPAWN[id] || {};
    if (sp.tower) return _t("Подземелье");
    const tn = Object.keys(sp.terrain || {}).map((k) => HexMap.TERRAIN[k] && HexMap.TERRAIN[k].name).filter(Boolean);
    return tn.length ? tn.join(', ') : _t("особое место");
  }
  const BEST_SORTS = () => [['order', _t("По порядку")], ['name', _t("По имени")], ['family', _t("По семейству")], ['tier', _t("По цвету")]];
  function bestSorted(ids, s, known) {
    if (s.sort && s.sort !== 'order' && known) return [...bestSorted(ids.filter((x) => known.includes(x)), { sort: s.sort }), ...ids.filter((x) => !known.includes(x))];   // закрытые — в конец, чтобы порядок не выдавал имён
    const m = (id) => Bestiary.MONSTERS[id];
    if (s.sort === 'name') return [...ids].sort((a, b) => m(a).name.localeCompare(m(b).name));
    if (s.sort === 'family') return [...ids].sort((a, b) => m(a).family.localeCompare(m(b).family) || m(a).name.localeCompare(m(b).name));
    if (s.sort === 'tier') return [...ids].sort((a, b) => Profile.maxTier(b) - Profile.maxTier(a));
    return ids;
  }
  function bestTiles(s, known, ids = bestSorted(bestVisible(s, known), s, known)) {
    const opened = new Set(known);
    if (!ids.length) return EmptyArt.html('paw', _t("Никого не нашлось"), _t("Измените поиск или фильтр."));
    return ids.map((id) => {
      const m = Bestiary.MONSTERS[id], open = opened.has(id);
      const tier=open?Math.max(1,Profile.maxTier(id)||1):1,wins=open?Math.max(0,Number(((Profile.data.bestiary||{})[id]||{}).wins)||0):0, key='map/mob-'+id;
      const picture=!open?'':typeof Art!=='undefined'&&Art.has(key)?`<img src="${Art.url(key)}" alt="" loading="lazy" decoding="async">`:MonsterArt.has(id)?MonsterArt.bust(id,tier):Figures.avatar('dragon',null);
      return open
        ? `<button type="button" class="beast ${s.sel===id?'on':''}" data-species="${id}" style="--species-color:${tierColor(tier)}" title="${escText(m.name)}"><span class="beast-art">${picture}</span><span class="beast-entry-state ${wins?'defeated':'encountered'}">${wins?_t("Побеждено"):_t("Встречено")}</span><b>${escText(m.name)}</b><small class="beast-family">${typeof Art!=='undefined'?Art.familyIcon(m.family):''}${escText(m.family)}</small><span class="beast-tile-meta">${tierChip(tier)}<small>${_t("Победы")}: ${wins}</small></span></button>`
        : _t("<div class=\"beast locked\" title=\"{2}\"><span class=\"beast-art sil\">{0}</span><b>???</b><small>{1}</small></div>", [MonsterArt.has(id) ? MonsterArt.bust(id, 1) : Figures.avatar('dragon', null), (() => { const z = HexMap.SPAWN[id].tiers, lo = z[0], hi = z[z.length - 1]; const zone = lo === hi ? _t("зона {0}", [lo]) : _t("зоны {0}–{1}", [lo, hi]); return zone + '<br>' + whereHint(id); })(), _t("Ещё не встречен")]);
    }).join('');
  }
  function bestControls(s, known) {
    const all = bestOrdered(known), fams = [...new Set(known.map((id) => Bestiary.MONSTERS[id].family))];
    const chips = [['all', _t("Все")], ['open', _t("Открытые")], ['locked', _t("Не открыты")]].map(([k, l]) => `<button type="button" class="bchip ${s.f === k ? 'on' : ''}" data-bfilter="${k}">${l}</button>`).join('');
    const bg = (typeof Art !== 'undefined' && Art.has('ui/bg-bag')) ? `--bagbg:url('${new URL(Art.url('ui/bg-bag'), location.href).href}');` : '';
    const scrollImg = typeof Art !== 'undefined' && Art.has('ui/card-scroll') ? `--scrollimg:url('${new URL(Art.url('ui/card-scroll'), location.href).href}');` : '';   // 1.7.6: свиток-картинка для списка семейств
    // 1.6.9: список семейств — на свитке пергамента (раньше — системный выпадающий список белого цвета)
    const pop = s.famOpen ? `<div class="fam-pop"><button type="button" class="fam-back" data-bfampick="0" aria-label="${_t("Закрыть")}"></button><div class="fam-scroll${scrollImg ? ' img' : ''}" style="${bg}${scrollImg}" role="listbox" aria-label="${_t("Семейство")}"><div class="fam-in"><b class="fam-title">${_t("Семейство")}</b>
      <button type="button" class="fam-item ${s.fam ? '' : 'on'}" role="option" data-bfamval="">${_t("Все семейства")}</button>${fams.map((f) => `<button type="button" class="fam-item ${s.fam === f ? 'on' : ''}" role="option" data-bfamval="${escText(f)}">${escText(f)}</button>`).join('')}</div></div></div>` : '';
    return `<div class="beast-catalog-banner" data-bestiary-art="journal"><div class="beast-cover-copy"><small class="beast-eyebrow">${_t("Полевой журнал")}</small><h3>${_t("Бестиарий")}</h3><p>${_t("Следы, встречи и трофеи Хрупкого мира")}</p><div class="beast-cover-progress"><b>${known.length} / ${all.length}</b><small class="hint beast-count">${_t("Открыто {0} из {1}",[known.length,all.length])}</small><div class="beast-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${all.length}" aria-valuenow="${known.length}"><i style="width:${Math.round(100*known.length/Math.max(1,all.length))}%"></i></div></div></div></div><div class="beast-ctl"><div class="beast-search-heading">${_t("Поиск и фильтры")}</div><input type="search" class="beast-q" data-bq placeholder="${_t("Поиск по имени")}" value="${escText(s.q || '')}" aria-label="${_t("Поиск по имени")}">
      <div class="beast-chips">${chips}<button type="button" data-breset="1">${_t("Сбросить")}</button></div><button type="button" class="fam-btn" data-bfampick="1" aria-haspopup="listbox">${s.fam ? escText(s.fam) : _t("Все семейства")} <span aria-hidden="true">▾</span></button>${pop}
      <label class="beast-sort">${_t("Цвет поиска")} <select data-btier="1"><option value="">${_t("Все")}</option>${Array.from({length:10}, (_, i) => `<option value="${i+1}"${Number(s.findTier) === i+1 ? ' selected' : ''}>${i+1}</option>`).join('')}</select></label>
      <label class="beast-sort">${_t("Ресурс")} <select data-bres="1"><option value="">${_t("Все")}</option>${Object.entries(Bestiary.RESOURCES).map(([k,r]) => `<option value="${k}"${s.findRes === k ? ' selected' : ''}>${escText(r.name)}</option>`).join('')}</select></label>
      ${s.findRes && !inBattle ? `<button type="button" class="primary" data-bfindres="1">${_t("Найти источник на карте")}</button>` : ''}
      <label class="beast-sort">${_t("Сортировка")} <select data-bsort="1">${BEST_SORTS().map(([k, l]) => `<option value="${k}"${(s.sort || 'order') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>`;
  }
  const bestNav = (s, known, visible = bestSorted(bestVisible(s,known),s,known)) => {
    const opened=new Set(known), ids=visible.filter(id=>opened.has(id)), pos=ids.indexOf(s.sel);
    return `<div class="beast-nav"><button type="button" data-bback="1">‹ ${_t("К списку")}</button><span class="beast-page-index">${pos>=0?`${pos+1} / ${ids.length}`:'—'}</span><button type="button" data-bstep="-1" aria-label="${_t("Предыдущий")}" ${ids.length<2?'disabled':''}>‹</button><button type="button" data-bstep="1" aria-label="${_t("Следующий")}" ${ids.length<2?'disabled':''}>›</button></div>`;
  };

  // 1.7.5: в карточке существа у каждого ресурса — где ещё он выпадает (из уже встреченных видов).
  const alsoDrops = (kind, self, known) => {
    const o = Bestiary.sourcesOf(kind).filter((id) => id !== self && known.includes(id)).map((id) => Bestiary.MONSTERS[id].name);
    return o.length ? `<small class="beast-other-sources">${_t("Также выпадает у: {0}", [o.join(', ')])}</small>` : '';
  };
  const best = {
    html() {
      if (earlyGame()) return lockedModal(_t("Бестиарий"), _t("Сюда попадают существа, которых вы победили. Подробные карточки — слабые места, добыча, приёмы — откроются после {0 победы|побед|побед}.", [earlyLeft()]));
      const s = st.best, known = Profile.species();
      if (!known.length) {
        return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Бестиарий\">{0}<div class=\"screen-body\">\n          <p class=\"hint\">Вы ещё не встретили ни одного существа. Выйдите за частокол деревни — существа, которых вы увидите на карте, попадут в бестиарий.</p></div></div>", [head(_t("Бестиарий"))]);
      }
      if (!s.sel || !known.includes(s.sel)) s.sel = Profile.data.monster.id in Bestiary.MONSTERS && known.includes(Profile.data.monster.id) ? Profile.data.monster.id : known[0];
      const maxT = Profile.maxTier(s.sel);
      s.tier = Math.max(1, Math.min(s.tier, maxT));
      const visible = bestSorted(bestVisible(s, known), s, known);
      const list = bestTiles(s, known, visible);
      const m = Bestiary.MONSTERS[s.sel], sc = Bestiary.scaled(s.sel, s.tier);
      const portraitKey='monsters/'+s.sel,figureKey='map/mob-'+s.sel;
      const art = typeof Art!=='undefined' && Art.has(portraitKey) ? `<img class="beast-portrait-art" src="${Art.url(portraitKey)}" alt="${escText(m.name)}" draggable="false">` : MonsterArt.has(s.sel) ? MonsterArt.bust(s.sel, s.tier) : `<div class="dragon-art" style="--t:${tierColor(s.tier)}">${Figures.avatar('dragon', null)}</div>`;
      const figure=typeof Art!=='undefined' && Art.has(figureKey)?`<div class="beast-figure"><img src="${Art.url(figureKey)}" alt="" draggable="false"></div>`:'';
      const drops = m.drops.map(([kind,chance,min,max]) => {
        const pct=Math.round(chance*100),qty=min===max?min:min+'–'+max;
        return `<article class="beast-drop"><div class="beast-drop-icon">${MonsterArt.resIcon(kind,s.tier)}</div><div class="beast-drop-copy"><b>${resLabel(kind,s.tier)}</b><small>${_t("{0} шт.",[qty])} · ${pct}%</small><span class="beast-drop-meter" aria-hidden="true"><i style="width:${Math.max(0,Math.min(100,pct))}%"></i></span></div>${alsoDrops(kind,s.sel,known)}</article>`;
      }).join('');
      const coins = Math.round(Bestiary.coinsAt(s.sel, s.tier));
      const statArt=(key)=>typeof Art!=='undefined'&&Art.has(key)?`<img src="${Art.url(key)}" alt="" draggable="false">`:'<span class="beast-stat-fallback">◆</span>';
      const statTile=(key,label,value,note='')=>`<article class="beast-stat-tile">${statArt(key)}<span>${label}</span><b>${value}</b>${note?`<small>${note}</small>`:''}</article>`;
      const innate = Object.entries(sc.stats).filter(([,v])=>v>0).map(([k,v])=>statTile('ui/stat-'+k,Gear.STAT_NAMES[k]||k,('+'+Math.round(v*100)/100+(['power','health','defense'].includes(k)?'':'%')))).join('') || `<p class="hint">${_t("нет")}</p>`;
      const onMap = !inBattle;
      const habitat = HexMap.SPAWN[s.sel];
      const ordinary = !!habitat && !habitat.rare && !m.boss && !m.swarm && !sc.gearBudget && s.tier >= habitat.tiers[0] && s.tier <= habitat.tiers[1];
      const pWin = Profile.dangerPreview({ max: sc.hp, dmg: sc.dmg, stats: sc.stats, ai: sc.ai }, s.sel, ordinary);
      const band=Combat.dangerBand(pWin),danger = { label: { easy: _t("Лёгкий"), even: _t("Равный"), hard: _t("Опасный"), deadly: _t("Смертельный") }[band], pct: Math.round(pWin * 100) };
      const wins=Math.max(0,Number(((Profile.data.bestiary||{})[s.sel]||{}).wins)||0), ability=Bestiary.ability(s.sel)||{};
      const stats=[statTile('ui/stat-health',_t("ХП"),sc.hp,_t("здоровье существа")),statTile('ui/stat-cunning',_t("Уровень ИИ"),sc.ai,_t("глубина и точность ходов")),statTile('ui/medal-flawless',_t("Опыт"),'+'+Hero.xpReward(m,s.tier,Profile.level()),_t("за победу на вашем уровне")),statTile('ui/medal-strike',_t("Победы"),wins) ].join('');
      return `<div class="modal beast-modal" role="dialog" aria-label="${_t("Бестиарий")}">${head(_t("Бестиарий"))}
        <div class="screen-body two-col beast-layout beast-legend beast-field-journal" data-view="${s.view}"><div class="beast-side">${bestControls(s,known)}<small class="hint beast-result-count">${_t("Найдено: {0}",[visible.length])}</small><div class="beast-list">${list}</div></div>
        <div class="beast-detail" style="--t:${tierColor(s.tier)}">
          ${bestNav(s,known,visible)}<div class="beast-legend-head"><div class="beast-illustration"><div class="beast-hero">${art}</div>${figure}</div><div class="beast-identity"><small class="beast-eyebrow">${_t("Полевой журнал")}</small><h3 class="beast-name">${escText(m.name)}</h3><div class="beast-tier">${tierChip(s.tier)} ${typeof Art!=='undefined'?Art.familyIcon(m.family):''}<span>${escText(m.family)}</span></div><small class="beast-habitat">⌖ ${escText(whereHint(s.sel))}</small><p>${escText(m.desc)}</p><div class="beast-danger ${band}"><div><b>${danger.label}</b><span>${_t("шанс победы")} ~${danger.pct}%</span></div><i><em style="width:${Math.max(0,Math.min(100,danger.pct))}%"></em></i></div>${onMap?`<button type="button" class="primary beast-map-button" data-show="1">${_t("Показать на карте")}</button>`:''}</div></div>
          <section class="beast-journal-section"><h3 class="beast-section-title">${_t("Цвет существа")}</h3><div class="beast-color-panel">${tierPicker(maxT,s.tier,'tier')}<small class="hint">${_t("Доступны цвета, которые вы встречали. Чем дальше от деревни, тем выше цвет.")}</small></div></section>
          <section class="beast-journal-section"><h3 class="beast-section-title">${_t("Характеристики")}</h3><div class="beast-stat-grid">${stats}</div><div class="ability-box beast-ability"><b>${_t("Приём")}: ${escText(ability.name||'—')}</b><span>${escText(ability.desc||'')}</span></div></section>
          <section class="beast-journal-section"><h3 class="beast-section-title">${_t("Врождённые свойства")}</h3><div class="beast-innate-grid">${innate}</div></section>
          <section class="beast-journal-section"><h3 class="beast-section-title">${_t("Добыча")}</h3><div class="beast-loot"><div class="beast-reward-summary"><div><small>${_t("Монеты")} · ${_t("примерно")}</small><b>${money(coins)}</b></div><div><small>${_t("Шанс {0}%: вещь, чаще обычная",[Math.round(Balance.rewards.itemChance*100)])}</small></div></div><div class="beast-drop-grid">${drops}</div></div></section>
          ${tameBox(s.sel)}
        </div></div></div>`;
    },
    click(b) {
      const s = st.best, d = b.dataset;
      if (d.species) { s.sel = d.species; s.tier = Math.min(Number(s.findTier) || s.tier, Profile.maxTier(s.sel)); s.view = 'card'; return render(); }
      if (d.bfampick !== undefined) { s.famOpen = d.bfampick === '1'; return render(); }
      if (d.bfamval !== undefined) { s.fam = d.bfamval; s.famOpen = false; s.view = 'list'; return render(); }
      if (d.breset) { Object.assign(s,{q:'',f:'all',fam:'',findTier:'',findRes:'',sort:'order',famOpen:false,view:'list'}); return render(); }
      if (d.bfilter) { s.f = d.bfilter; s.view = 'list'; return render(); }
      if (d.bback) { s.view = 'list'; return render(); }
      if (d.bstep) {   // соседнее открытое существо из текущего списка (поиск и фильтры учитываются)
        const known = Profile.species(), ids = bestSorted(bestVisible(s, known),s,known).filter((x) => known.includes(x)), k = ids.indexOf(s.sel);
        if (ids.length) { s.sel = ids[k<0?(Number(d.bstep)>0?0:ids.length-1):(k + Number(d.bstep) + ids.length) % ids.length]; s.tier = Math.min(s.tier, Profile.maxTier(s.sel)); }
        return render();
      }
      if (d.tier) { s.tier = Number(d.tier); return render(); }
      if (d.bfindres && s.findRes && !MapView.inBattle) { close(); MapView.focusResource(s.findRes, Number(s.findTier) || 0); return; }
      if (d.show) { close(); MapView.focusSpecies(s.sel, s.tier); return; }
      if (d.tame) { if (Profile.tame(d.tame, s.tier)) render(); return; }
      if (d.repairPet) { Profile.repairPet(); return render(); }
    },
  };

  /* =============== ФРАКЦИЯ (и первая регистрация: ник, пол, фракция) ===============
     При первом запуске (s.first) — два шага: 'crest' (только гербы, выбор фракции) и 'detail'
     (герои выбранной фракции, оба пола, ник и «Начать игру»). Вне первого запуска (смена фракции
     из Ратуши) — как раньше, один экран сразу со всеми фракциями, без ника и пола. */
  const factionCrest = (id) => {
    const f = Factions.LIST[id], chosen = st.fac.picked === id;
    const art = (typeof Art !== 'undefined' && Art.has('ui/emblem-' + id))
      ? `<img class="fac-crest-img" src="${Art.url('ui/emblem-' + id)}" alt="">` : factionIcon(id, 'fac-crest-icon');
    return `<button type="button" class="fac-crest ${chosen ? 'on' : ''}" style="--fc:${f.color}" data-pick-faction="${id}">
      ${art}<b>${f.name}</b><small>${f.people}</small>${f.perkText ? `<em class="fac-perk">${f.perkText}</em>` : ''}</button>`;
  };
  const faction = {
    html() {
      const s = st.fac, curF = Profile.data.faction;
      if (s.first && s.step !== 'detail') {
        const cards = Factions.ORDER.map((id) => factionCrest(id)).join('');
        // 1.2.8: фон приветствия — иллюстрация деревни и округи (ui/map-overview), если есть
        const wscene = (typeof Art !== 'undefined' && Art.has('ui/map-overview'))
          ? ` style="background-image:linear-gradient(180deg, rgba(20,16,10,.25), rgba(20,16,10,.7)), url('${Art.url('ui/map-overview')}');background-size:cover;background-position:center"` : '';
        return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Добро пожаловать!\"><header><h2>Добро пожаловать!</h2></header>\n          <div class=\"screen-body\"{0}>\n            <p class=\"hint\">Мир «Грань»: Великий кристалл раскололся, и народы спорят за его осколки — камни на поле боя. Выберите герб фракции, за которую хотите играть. До выбора народа в обучении используется временный герой-гном. Полученные награды сохраняются.</p>\n            <div class=\"fac-crest-grid\">{1}</div>\n          </div></div>", [wscene, cards]);
      }
      const draftGender = s.first ? s.gender : Profile.data.gender;
      const ids = s.first ? [s.picked] : Factions.ORDER;
      const cards = ids.map((id) => {
        const f = Factions.LIST[id];
        const stats = Object.entries(f.stats).map(([k, v]) => `<span class="chip">${fmtStat(k, v)}</span>`).join('');
        const chosen = s.first ? true : curF === id;
        const fig = s.first
          ? ['m', 'f'].map((g) => `<button type="button" class="fac-fig-pick ${s.gender === g ? 'on' : ''}" data-gender="${g}" aria-label="${g === 'm' ? _t('Мужской') : _t('Женский')}">${Figures.figure(Factions.heroKind(id, g), null)}<small>${s.gender === g ? '✓ ' + _t('Выбран') : (g === 'm' ? _t('Мужской') : _t('Женский'))}</small></button>`).join('')
          : Figures.figure(Factions.heroKind(id, draftGender || 'm'), chosen ? Profile.gear() : null);
        const genderBtns = _t("<button type=\"button\" class=\"primary {0}\" data-gender=\"m\">Мужской</button><button type=\"button\" class=\"primary {1}\" data-gender=\"f\">Женский</button>", [s.gender === 'm' ? 'on' : '', s.gender === 'f' ? 'on' : '']);
        const btn = s.first ? `<div class="gender-pick">${genderBtns}</div>`
          : `<button type="button" class="primary" data-faction="${id}" ${chosen ? 'disabled' : ''}>${chosen ? _t("Ваша фракция") : _t("Выбрать")}</button>`;
        return _t("<div class=\"fac-card {0} {1}\" style=\"--fc:{2}\">\n          <div class=\"fac-fig\">{3}</div>\n          <div class=\"fac-body\">\n            <div class=\"fac-head\">{4}<span><b>{5}</b><small>{6} · герой: {7}</small></span></div>\n            <p class=\"hint\">{8}</p>\n            <div class=\"fac-row\"><span class=\"fac-gem\">{9}</span><span>Родной камень: <b>{10}</b> — заряжает приём</span></div>\n            <div class=\"ability-box\"><b>Приём «{11}»</b><span>{12}. Ход не тратит.</span></div>\n            <div class=\"chips\">{13}</div>\n            <p class=\"hint\">{14}</p>\n            {15}\n          </div></div>", [s.first ? 'pick-mode' : '', chosen ? 'on' : '', f.color, fig, factionIcon(id, 'fac-emblem'), f.name, f.people, Factions.heroTitle(id, draftGender || 'm'), f.desc, GEM_SVG[f.gem], GEM_NAMES[f.gem], Factions.abilityFor(f).name, Factions.abilityFor(f).desc, stats, f.perkText, btn]);
      }).join('');
      const title = s.first ? _t("{0}: выберите героя", [Factions.LIST[s.picked].name]) : _t("Фракция");
      const lead = s.first
        ? _t("Представьтесь и выберите, кем вы будете играть.")
        : _t("Сменить фракцию можно в любой момент в Ратуше. Вещи чужой фракции при этом снимаются.");
      const backBtn = s.first ? _t("<button type=\"button\" class=\"close\" data-act=\"back\">← Назад к гербам</button>") : '';
      const reg = s.first ? _t("<div class=\"reg-row\">\n          <label class=\"reg-field\"><span>Ваш ник</span><input type=\"text\" maxlength=\"20\" placeholder=\"Как вас называть?\" value=\"{0}\" data-nick></label>\n          <button type=\"button\" class=\"link-btn\" data-random-name=\"1\">Не знаю, как назваться → случайное имя</button>\n        </div>", [escText(s.name)]) : '';
      const startBtn = s.first ? _t("<div class=\"reset\">{1}<button type=\"button\" class=\"primary\" data-act=\"start\" {0}>Начать игру!</button></div>", [canStartGame() ? '' : 'disabled', `<small class="start-why${canStartGame() ? ' ok' : ''}" role="status">${startStatus()}</small>`]) : '';
      return `<div class="modal" role="dialog" aria-label="${title}"><header>${backBtn}<h2>${title}</h2>${s.first ? '' : _t("<button type=\"button\" class=\"close\" data-act=\"close\">Закрыть</button>")}</header>
        <div class="screen-body"><p class="hint">${lead}</p>${reg}${s.msg ? `<div class="gear-toast">${s.msg}</div>` : ''}<div class="fac-grid">${cards}</div>${startBtn}</div></div>`;
    },
    click(b) {
      const s = st.fac, d = b.dataset;
      if (d.pickFaction) { s.picked = d.pickFaction; if (s.first) s.step = 'detail'; return render(); }
      if (d.act === 'back') { s.step = 'crest'; return render(); }
      if (d.gender) { s.gender = d.gender; return render(); }
      if (d.randomName) { s.name = Names.randomStarName(); return render(); }
      if (d.act === 'start') {
        if (!canStartGame()) return;
        Profile.data.name = s.name.trim();
        Profile.data.gender = s.gender;
        chooseFaction(s.picked);
        s.first = false;
        close();
        if (typeof Tutorial !== 'undefined') { if (Tutorial.active) Tutorial.event('faction'); else Tutorial.maybeAutoStart(); }   // 1.5.4: народ выбран после учебного боя
        return;
      }
      if (!d.faction) return;
      chooseFaction(d.faction);
      close();
    },
  };

  /* =============== ТАВЕРНА (гоблин-трактирщик и его задания) =============== */
  const GOBLIN_LINES = [
    _t("Присаживайся, путник. Сорок лет наливаю эль и слушаю байки — со мной не соскучишься."),
    _t("За частоколом неспокойно, но такому, как ты, найдётся, чем поживиться. Дам пару советов задаром."),
    _t("Кружку с дороги? А, снаряжения на кружку не хватает — тогда вот с чем могу помочь."),
  ];
  // Small vector emblems are meaningful at game UI sizes; text remains the accessible status.
  const villageStateIcon = (state) => {
    const paths = {
      available: '<path d="M12 4v10m0 4v2"/><path d="M6 4h12l2 3v12H4V7z" opacity=".55"/>',
      active: '<path d="M6 3h12M6 21h12M8 3v4l4 5-4 5v4m8-18v4l-4 5 4 5v4"/>',
      claimable: '<path d="M3 8h18v12H3zM2 5h20v4H2zM12 5v15"/><path d="M12 5C4 5 6-1 12 5c6-6 8 0 0 0"/>',
      received: '<circle cx="12" cy="12" r="9"/><path d="m7 12 3 3 7-7"/>',
      ready: '<circle cx="12" cy="12" r="9"/><path d="m7 12 3 3 7-7"/>',
      res: '<path d="m12 3 8 7-8 11-8-11zM4 10h16M12 3l-3 7 3 11 3-11z"/>',
      coin: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 9v6"/>',
      locked: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
    };
    return '<svg class="village-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(paths[state]||'')+'</svg>';
  };
  const tavern = {
    html() {
      const s = st.tavern;
      const portrait = (typeof Art !== 'undefined' && Art.hasNpc('goblin-tavern'))
        ? Art.npcPortrait('goblin-tavern')
        : `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#241d15"/>
            <circle cx="50" cy="58" r="30" fill="#7a9a52"/><circle cx="38" cy="52" r="5" fill="#1c1c1c"/><circle cx="62" cy="52" r="5" fill="#1c1c1c"/>
            <path d="M36 70 Q50 82 64 70" stroke="#1c1c1c" stroke-width="3" fill="none" stroke-linecap="round"/>
            <path d="M20 44 L34 30 M80 44 L66 30" stroke="#5f7d3e" stroke-width="8" stroke-linecap="round"/></svg>`;
      const quests = questCards('tavern');
      const scene = (typeof Art !== 'undefined' && Art.hasScene('tavern'))
        ? ` style="background-image:linear-gradient(180deg, rgba(20,16,10,.7), rgba(20,16,10,.88)), url('${Art.sceneUrl('tavern')}');background-size:cover;background-position:center"` : '';
      // Билет лотереи: один в день, «беспроигрышный» — какой-то приз выпадает всегда (см. js/daily.js про баланс).
      const price = Daily.ticketPrice(), bought = !Daily.canBuyTicket(Profile.data);
      const ticketAct = bought ? _t("<span class=\"badge done\">Билет на сегодня уже куплен</span>")
        : _t("<button type=\"button\" class=\"primary\" data-buy-ticket=\"1\" {0}>Купить билет</button>", [Profile.data.coins >= price ? '' : 'disabled']);
      const lottery = _t("<h3>Лотерея</h3><div class=\"cards\"><div class=\"card quest-card\">\n          <div class=\"card-body\"><span class=\"item-title\">Билет удачи</span>\n            <span class=\"item-foot\">Один билет в день — приз выпадает всегда: ресурсы, монеты, расходник, реже вещь, совсем редко — джекпот.</span>\n            <span class=\"item-foot quest-reward\">Цена: {0}</span></div>\n          <div class=\"card-act\">{1}</div></div></div>", [money(price), ticketAct]);
      const lotteryCard = lottery.replace('class="card quest-card"', 'class="card quest-card tavern-lottery" data-ticket-state="' + (bought ? 'bought' : Profile.data.coins >= price ? 'available' : 'unavailable') + '"').replace('<div class="card-body">', '<span class="tavern-ticket-art" aria-hidden="true"><svg viewBox="0 0 100 78" fill="none"><path d="M8 11H92V25Q77 39 92 53V67H8V53Q23 39 8 25Z" fill="#a86a32" stroke="#f2d494" stroke-width="2"/><path d="M15 17H85V23Q72 39 85 55V61H15V55Q28 39 15 23Z" fill="#d5a969" stroke="#70441e"/><path d="M50 23L54 34L66 34L56 41L60 53L50 46L40 53L44 41L34 34L46 34Z" fill="#70441e" stroke="#f6e2ab"/><path d="M27 20V58M73 20V58" stroke="#70441e" stroke-dasharray="2 3"/><path d="M18 31l5 8-5 8-5-8zM82 31l5 8-5 8-5-8z" fill="#70441e" stroke="#f8e3ae" stroke-width=".7"/><path d="M31 20h38M31 58h38" stroke="#f8e3ae" stroke-width=".8"/><circle cx="50" cy="39" r="22" stroke="#70441e" stroke-width=".8" stroke-dasharray="1.5 2.5"/></svg></span><div class="card-body">');
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Таверна\">{0}\n        <div class=\"screen-body tavern-body\"{1}>\n          <div class=\"npc-row\"><span class=\"npc-portrait\">{2}</span>\n            <div class=\"npc-say\"><b>Старый гоблин-трактирщик</b><p class=\"hint\">{3}</p></div></div>\n          <h3>Задания</h3><div class=\"cards\">{4}</div>{5}\n        </div></div>", [head(_t("Таверна")), scene, portrait, s.msg || chainLine('tavern') || GOBLIN_LINES[0], quests, lotteryCard]);
    },
    click(b) {
      if (b.dataset.buyTicket) {
        const r = Daily.buyTicket();
        st.tavern.msg = r.ok ? _t("Билет сыграл: {0}! {1}", [r.text, GOBLIN_LINES[2]])
          : r.reason === 'coins' ? _t("Не хватает монет на билет — приходи, как разбогатеешь.")
          : _t("Билет на сегодня уже куплен — заходи завтра.");
        if (r.ok) ticketReward(r);
        return changed();
      }
      questClick(b, 'tavern');
    },
  };

  // 2.3.6: маленькие иконки награды задания рядом с текстом (монеты, вещь, расходники) — так награду видно с одного взгляда.
  function questRewardIcons(reward) {
    if (!reward) return '';
    const out = [];
    if (reward.coins) out.push(`<span class="qr-ico">${MonsterArt.coinIcon('copper')}</span>`);
    if (reward.item) out.push(`<span class="qr-ico">${itemIcon('', '', reward.item)}</span>`);
    if (reward.cons) Object.keys(reward.cons).forEach((k) => out.push(`<span class="qr-ico">${itemIcon(k)}</span>`));
    return out.length ? `<span class="quest-reward-icons">${out.join('')}</span>` : '';
  }
  // Остров: список конкретных целей и состояние всей цепочки.
  function islandQuestDetails(q) {
    if (!q.accepted || q.claimed) return '';
    const goals=Quests.islandObjectives(Profile.data,q.id);
    if (!goals.length) return '';
    return '<ul class="isle-objectives">'+goals.map(g=>{
      const label=g.species?Bestiary.MONSTERS[g.species].name:HexMap.BUILDINGS[g.building].name;
      return `<li class="${g.done?'done':''}"><span aria-label="${g.done?_t("Выполнено"):_t("Не выполнено")}">${g.done?'✓':'○'}</span> ${label}</li>`;
    }).join('')+'</ul>';
  }
  function islandChainPanel() {
    const chain=Quests.islandChain(Profile.data);
    if (!chain.some(q=>q.ready||q.accepted)) return '';
    return `<section class="isle-chain"><b>${_t("История Затерянного острова")}</b><div class="isle-chain-steps">${chain.map((q,i)=>`<div class="${q.claimed?'done':q.ready?'current':'locked'}"><span>${i+1}. ${q.title.replace(/^.*?: /,'')}</span><small>${q.claimed?_t("Завершено"):q.done&&q.accepted?_t("К сдаче"):q.accepted?_t("В работе"):q.ready?_t("Доступно"):_t("Закрыто")}</small></div>`).join('')}</div></section>`;
  }
  const chainStatus = state => ({done:_t("Завершено"),locked:_t("Закрыто"),active:_t("В работе"),claimable:_t("К сдаче"),available:_t("Доступно")})[state];
  function chainPanel(c) {
    if(!c||!c.started)return '';
    return `<details class="journal-chain chapter-chain" data-chain="${c.id}"><summary><div><b>${escText(c.title)}</b><span>${c.done} / ${c.total}</span></div><progress max="${c.total}" value="${c.done}" aria-label="${escText(c.title)}"></progress><small>${c.complete?_t("История завершена"):escText(c.next.title)}</small></summary><p class="chapter-intro">${escText(c.complete?c.ending:c.intro)}</p><ol class="chapter-steps">${c.steps.map((q,i)=>`<li data-chapter-state="${q.state}"><span>${q.state==='done'?'✓':i+1}</span><div><b>${escText(q.title)}</b><small>${chainStatus(q.state)}</small></div></li>`).join('')}</ol></details>`;
  }
  const characterChainPanel = giver => Quests.CHAINS.filter(c=>c.giver===giver&&c.id!=='isle-').map(c=>chainPanel(Quests.chainProgress(Profile.data,c.id))).join('');
  const chainLine = giver => {
    const c=Quests.CHAINS.find(c=>c.giver===giver);if(!c)return '';
    const p=Quests.chainProgress(Profile.data,c.id);if(!p.started)return '';
    if(p.complete)return p.ending;
    if(p.next.state==='claimable')return _t("Ты справился с поручением. Забери награду — продолжим историю.");
    if(p.next.state==='available')return _t("Следующая глава уже ждёт тебя.");
    return '';
  };
  // Общий рендер карточек заданий одного собеседника (giver — 'tavern' | 'mill').
  function questCards(giver) {
    // 2.2.7: у трактирщика новичку показываем не больше двух ещё не взятых заданий; остальные открываются по мере выполнения
    let free = 2, hidden = 0;
    const all = Quests.list(Profile.data, giver).filter((q) => {
      if (!q.ready && !q.accepted && !q.claimed) return false;
      if (giver !== 'tavern' || q.accepted || q.claimed) return true;
      if (free > 0) { free--; return true; }
      hidden++; return false;
    });
    return (giver==='lighthouse'?islandChainPanel():characterChainPanel(giver)) + all.map((q) => {
      let act;
      if (q.claimed) act = _t("<span class=\"badge done\">Получено</span>");
      else if (!q.accepted) act = _t("<button type=\"button\" class=\"primary\" data-accept=\"{0}\">Взять задание</button>", [q.id]);
      else if (q.done) act = _t("<button type=\"button\" class=\"primary\" data-claim=\"{0}\">Забрать награду</button>", [q.id]);
      else act = `<span class="quest-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${q.goal}" aria-valuenow="${q.value}">${q.value} / ${q.goal}<i style="--p:${Math.round(100*q.value/q.goal)}%"></i></span>`;
      const state = q.claimed ? 'received' : !q.accepted ? 'available' : q.done ? 'claimable' : 'active';
      const stateText = q.claimed ? _t("Получено") : !q.accepted ? _t("Доступно") : q.done ? _t("К сдаче") : _t("В работе");
      const stateBadge = giver === 'tavern' && stateText ? `<small class="tavern-quest-state">${villageStateIcon(state)}<span>${stateText}</span></small>` : '';
      return `<div class="card quest-card ${q.claimed?'is-done':''}"${giver === 'tavern' ? ` data-quest-state="${state}"` : ''}><div class="card-body">${stateBadge}<span class="item-title">${q.title}</span><span class="item-foot">${q.desc}</span>${islandQuestDetails(q)}<span class="item-foot quest-reward">${questRewardIcons(q.reward)}${_t("Награда:")} ${q.rewardText}</span></div><div class="card-act">${act}</div></div>`;
    }).join('') + (hidden ? `<p class="hint">${_t("Остальные задания трактирщик покажет, когда справитесь с этими.")}</p>` : '');
  }
  // Общий обработчик клика «Взять задание» / «Забрать награду» для экранов с заданиями. giver задаёт текст ответа.
  // Особые реплики отдельных поручений (иначе — общие по персонажу)
  const QUEST_SAY = {
    accept: {
      'fest-1': _t("Слышишь, как пусто на дороге? Гости не придут, пока боятся путей. Помоги вернуть им спокойствие."),
      'fest-2': _t("Принеси в дом немного тепла. Три украшения — и гостям будет куда возвращаться."),
      'fest-3': _t("У каждого гостя свой вкус. Собери разные припасы, чтобы никого не забыть."),
      'mel-1': _t("Не всё решается силой, дружок. Бобёр оставил головоломку — попробуй взглянуть на неё иначе."),
      'mel-2': _t("Жернова не останавливаются посреди работы. Попробуй выдержать три волны забега."),
      'mel-3': _t("Редкий зверь редко показывается путникам. Если встретишь его, вспомни о нашем договоре."),
      'bob-1': _t("Откроем первую страницу летописи. Две победы — и я покажу тебе прямую четвёрку."),
      'bob-2': _t("У каждого зверя своя повадка. Встреть четырёх разных, а я научу тебя видеть второй ход."),
      'bob-3': _t("Опыт растёт не от слов, а от дороги. Достигни пятого уровня, и мы займёмся каскадом."),
      'bob-4': _t("Каскад можно подготовить заранее. Пятнадцать побед помогут научиться замечать закономерности."),
      'bob-5': _t("Двенадцать встреч — двенадцать историй. Собери их, и мы откроем последнюю страницу уроков."),
      'isle-5': _t("Три страницы у нас. Вернись на вышку и восстанови порядок событий. Возможно, там осталась последняя запись."),
      'isle-4': _t("В дневнике капитана не хватает трёх страниц. Осмотри лагерь, вышку и обломки шлюпки. Не ищи боя без необходимости."),
      'isle-1': _t("Когда-то за горизонт ушла экспедиция. Капитан отметил остров в дневнике, но команда не вернулась. Для начала выясни, кто теперь живёт на острове."),
      'isle-2': _t("Ты видел всех пятерых. В старых записях они не упоминались. Проверь, насколько опасны эти существа, прежде чем искать следы экспедиции."),
      'isle-3': _t("Капитан писал о сундуке на острове. Возможно, там остался след пропавшей команды. Отыщи сундук и возвращайся ко мне."),
      'jk-keyshard': _t("Ключ, говоришь? Дело нехитрое: тащи десяток ненужного хлама, я из железок скую. Рубины на камнях ждать не любят."),
      'lh-three': _t("Три сундука на берегу — сапфировый, рубиновый и изумрудный. Открой все, и я расскажу про четвёртый."),
      'lh-diary': _t("Капитан сам расскажет, где что лежит — если его как следует попросить. Дневник всегда при нём."),
    },
    claim: {
      'fest-1': _t("Дороги снова открыты! Теперь нужно место, где гости почувствуют себя дома."),
      'fest-2': _t("Вот теперь уютно. Осталось наполнить стол припасами, и праздник состоится."),
      'fest-3': _t("Слышишь музыку? Это и твой праздник. Садись ближе к огню!"),
      'mel-1': _t("А ведь и правда, терпение важнее спешки! Теперь проверим твою выносливость."),
      'mel-2': _t("Три волны позади. Остался трофей, который я поставлю на полку над жерновами."),
      'mel-3': _t("Вот это находка! Пусть каждый, кто зайдёт на мельницу, знает историю нашего дела."),
      'bob-1': _t("Запись сделана. Теперь посмотрим, как из простых камней складывается дополнительный ход."),
      'bob-2': _t("Ты уже знаешь, что мир не повторяется. Вот следующий урок — учись видеть продолжение."),
      'bob-3': _t("Терпение окупилось. Теперь камни сами подскажут тебе путь к четвёрке."),
      'bob-4': _t("Хорошо. Последний урок потребует ещё больше наблюдательности."),
      'bob-5': _t("Теперь ты можешь сам учить других. Летопись открыта — продолжай свою историю."),
      'isle-5': _t("Теперь всё ясно. Команда укрылась на острове, а затем попыталась подать сигнал проходящим кораблям. Мы нашли их последнюю запись. Спасибо тебе."),
      'isle-4': _t("Теперь у нас все три страницы. Экспедиция пыталась уйти, но что-то заставило её вернуться в глубь острова. Это ещё не конец истории."),
      'isle-1': _t("Так вот кто поселился на острове. Твои наблюдения подтверждают: с тех пор, как капитан покинул эти воды, там многое изменилось."),
      'isle-2': _t("Теперь путь к сундуку будет не таким опасным. Не золото меня интересует — я хочу понять, почему экспедиция не вернулась."),
      'isle-3': _t("Сундук найден. Значит, капитан действительно побывал здесь. Но судьба команды всё ещё неизвестна. Дневник может подсказать, где искать дальше."),
      'jk-keyshard': _t("Ха! Десяток — как договаривались. Вот ключ: ржавый, зато крепкий. Рубиновый сундук на восточных камнях — твой."),
      'lh-three': _t("Все три открыты! Теперь слушай: под бригантиной, на дне, лежит серебряный сундук с обсидианом. Но без дневника Капитана туда не нырнуть."),
      'lh-diary': _t("Дневник! Тётушка Жабка по его записям сварит зелье подводного дыхания. А там уж и щуку навестишь."),
    },
  };
  const JUNKER_SALE = [
    _t("Забрал: %n. Железка к железке — глядишь, и ключ выйдет."),
    _t("%n? Сойдёт. Всё, что блестит, я в дело пущу. Остальное — в переплавку."),
    _t("Взял %n. Хлам для одних — клад для другого, вот мой девиз."),
    _t("Ага, %n. Не жалей, вещи без дела только пыль собирают."),
  ];
  function questClick(b, giver) {
    const d = b.dataset;
    if (d.accept) {
      if (!Quests.accept(d.accept)) return;
      st[giver].msg = QUEST_SAY.accept[d.accept] || (giver === 'lighthouse' ? _t("Добро. Огонь горит — вернёшься, когда управишься.") : giver === 'mill' ? _t("Заметано — как сделаешь, возвращайся за наградой.") : _t("По рукам. Сделаешь — возвращайся, не обижу."));
      changed();
      return;
    }
    if (!d.claim) return;
    const q = Quests.find(d.claim);
    if (!Quests.claim(d.claim)) return;
    const line = QUEST_SAY.claim[d.claim] || (giver === 'lighthouse' ? (q.reward.key ? _t("Вот ключ. Сундук на бригантине у восточного берега — не потеряй.") : _t("Держи — {0}. Море тебя не забудет.", [q.rewardText.toLowerCase()])) : giver === 'mill' ? _t("Держи — {0}. И заходи ещё, дело для тебя найдётся.", [q.rewardText.toLowerCase()])
      : _t("Держи — {0}. И заглядывай ещё, дело найдётся.", [q.rewardText.toLowerCase()]));
    st[giver].msg = line + rewardBadges(q.reward);
    changed();
  }

  /* =============== МЕЛЬНИЦА (мельник-мыш и его задания) =============== */
  const MOUSE_LINES = [
    _t("Заходи, заходи — мука свежая, жернова не скрипят. Тут для всякого дело найдётся."),
    _t("У нас в деревне без дела никто не сидит — даже мышь при работе. Помогу, чем смогу."),
    _t("Зерно берегу с осени, на всех хватит. А тебе, гляжу, амулет бы посерьёзнее не помешал."),
  ];

  // 1.7.1: прогноз погоды на сутки (восемь трёхчасовых блоков) и штормовое предупреждение; флаг на мельнице на карте краснеет в те же часы.
  const SKY_ICON = {
    clear: '<circle cx="12" cy="12" r="4.6" fill="#ffd36a"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" stroke="#ffd36a" stroke-width="1.7" stroke-linecap="round"/>',
    night: '<path d="M16.5 15.2A7.2 7.2 0 0 1 9 5.2a7.4 7.4 0 1 0 10.1 9.3 7.2 7.2 0 0 1-2.6.7z" fill="#cfd8ff"/>',
    cloudy: '<path d="M7 18.5h10.2a3.9 3.9 0 0 0 .5-7.8 5.6 5.6 0 0 0-10.7 1.3A3.3 3.3 0 0 0 7 18.5z" fill="#b8c3d6"/>',
    rain: '<path d="M7 14.5h10.2a3.6 3.6 0 0 0 .5-7.2 5.2 5.2 0 0 0-10 1.2A3 3 0 0 0 7 14.5z" fill="#9fb0c8"/><path d="M8.5 17l-1 3M12.5 17l-1 3M16.5 17l-1 3" stroke="#7fb4ff" stroke-width="1.7" stroke-linecap="round"/>',
    fog: '<path d="M4 9h14M6 13h14M4 17h12" stroke="#c9d3de" stroke-width="2.2" stroke-linecap="round"/>',
    storm: '<path d="M7 12.5h10.2a3.6 3.6 0 0 0 .5-7.2 5.2 5.2 0 0 0-10 1.2A3 3 0 0 0 7 12.5z" fill="#7d8aa6"/><path d="M12.8 12.5L9.6 18h2.8l-1.2 4 4.4-6.3h-2.8z" fill="#ffd84a"/>',
    downpour: '<path d="M7 12.5h10.2a3.6 3.6 0 0 0 .5-7.2 5.2 5.2 0 0 0-10 1.2A3 3 0 0 0 7 12.5z" fill="#6f7f9c"/><path d="M7.5 15l-1.4 5M11.5 15l-1.4 5M15.5 15l-1.4 5M19 15l-1.4 5" stroke="#5aa2ff" stroke-width="1.9" stroke-linecap="round"/>',
    thickfog: '<path d="M3.5 7h15M5.5 11h15M3.5 15h15M6 19h11" stroke="#e1e8ef" stroke-width="2.4" stroke-linecap="round"/>',
  };
  const millForecast = () => {
    if (!Sky.pref('weather')) return `<div class="sky-forecast"><h3>${_t("Погода на сутки")}</h3><p class="hint fc-note">${_t("Погода выключена в настройках (меню ☰ на карте): прогноза нет, непогода на игру не влияет.")}</p></div>`;
    const t = Sky.now(), fc = Sky.forecast(t, 8), w = Sky.warning(t);
    const hh = (ms) => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':00'; };
    const cells = fc.map((b) => {
      const ic = b.kind === 'clear' && Sky.isNight(b.from + 5400000) ? 'night' : b.kind;
      return `<div class="fc-cell${b.severe ? ' sev' : ''}${b.current ? ' now' : ''}" title="${Sky.NAMES[b.kind]}"><b>${b.current ? _t("Сейчас") : hh(b.from)}</b>${typeof Art !== 'undefined' && Art.has('ui/wx-' + ic) ? `<img src="${Art.url('ui/wx-' + ic)}" alt="">` : `<svg viewBox="0 0 24 24" aria-hidden="true">${SKY_ICON[ic] || SKY_ICON.cloudy}</svg>`}<span>${Sky.NAMES[b.kind]}</span></div>`;
    }).join('');
    const nextSevere = fc.find((b) => b.severe && !b.current);
    const note = w ? (w.active ? _t("Штормовое предупреждение: {0} — идёт, ещё {1}", [Sky.NAMES[w.kind], Sky.span(w.left)]) : _t("Штормовое предупреждение: {0} через {1}", [Sky.NAMES[w.kind], Sky.span(w.minutes)]))
      : nextSevere ? _t("Ближайшие три часа спокойны. Дальше возможна непогода: {0}, с {1}", [Sky.NAMES[nextSevere.kind], hh(nextSevere.from)])
      : _t("Ближайшие сутки спокойны: сильной непогоды не ожидается");
    return `<div class="sky-forecast${w ? ' warn' : ''}"><h3>${_t("Погода на сутки")}</h3><div class="fc-row">${cells}</div><p class="hint fc-note">${w ? '⚠ ' : ''}${note}</p></div>`;
  };
  const mill = {
    html() {
      const s = st.mill;
      const portrait = (typeof Art !== 'undefined' && Art.hasNpc('mouse-mill'))
        ? Art.npcPortrait('mouse-mill')
        : `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#241d15"/>
            <circle cx="28" cy="28" r="13" fill="#cdbca3"/><circle cx="72" cy="28" r="13" fill="#cdbca3"/>
            <circle cx="28" cy="28" r="6.5" fill="#e6c3c8"/><circle cx="72" cy="28" r="6.5" fill="#e6c3c8"/>
            <circle cx="50" cy="57" r="29" fill="#d9c7ab"/><circle cx="42" cy="52" r="4.2" fill="#1c1c1c"/><circle cx="58" cy="52" r="4.2" fill="#1c1c1c"/>
            <ellipse cx="50" cy="61" rx="4.5" ry="3.2" fill="#e08a9a"/>
            <path d="M18 60 L38 58 M18 67 L38 63 M82 60 L62 58 M82 67 L62 63" stroke="#a99878" stroke-width="1.4" stroke-linecap="round"/></svg>`;
      const quests = questCards('mill');
      const scene = (typeof Art !== 'undefined' && Art.hasScene('mill'))
        ? ` style="background-image:linear-gradient(180deg, rgba(20,16,10,.7), rgba(20,16,10,.88)), url('${Art.sceneUrl('mill')}');background-size:cover;background-position:center"` : '';
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Мельница\">{0}\n        <div class=\"screen-body tavern-body mill-body\"{1}>\n          <div class=\"npc-row\"><span class=\"npc-portrait\">{2}</span>\n            <div class=\"npc-say\"><b>Мельник-мыш</b><p class=\"hint\">{3}</p></div></div>\n          {5}\n          <h3>Задания</h3><div class=\"cards\">{4}</div>\n        </div></div>", [head(_t("Мельница")), scene, portrait, s.msg || chainLine('mill') || MOUSE_LINES[0], quests, millForecast()]);
    },
    click(b) { questClick(b, 'mill'); },
  };

  /* =============== МАЯК (тюлень-смотритель) и БРИГАНТИНА (сундук) — версия 1.1.10 =============== */
  const SEAL_LINES = [
    _t("Ух-х, гость! Огонь я берегу уже тридцать зим. Рыбаки спят спокойно, пока он горит. Поможешь — отплачу."),
    _t("Туман ползёт с моря, а я свечу. Береговая нечисть боится луча — но на одном луче дело не держится."),
    _t("На восточном берегу лежит бригантина. Сундук в ней заперт, а ключ у меня. Заслужи — отдам."),
  ];
  const sealLine = () => {
    const d = Profile.data;
    if (d.xchests && d.xchests.obsidian) return _t("Серебряный сундук твой. Больше нам с морем делить нечего — разве что чай.");
    if (d.breath) return _t("Дыхание готово? Ныряй к серебряному сундуку у бригантины. Щука там старая и злая — течение сковывает камни.");
    if (d.diary) return _t("Дневник у тебя? Отнеси тётушке Жабке: «Зелье подводного дыхания» варится по его записям.");
    if (chestsOpenedCount() >= 3) return _t("Три сундука открыты! Теперь слушай: под бригантиной в воде лежит ещё один, серебряный, с обсидианом. Сначала добудь у Капитана его дневник.");
    if (d.chestKey) return SEAL_LINES[2] + _t(" Ещё два сундука лежат на берегу: рубиновый — ключ у старьёвщика, изумрудный — ключ сварит алхимик.");
    return SEAL_LINES[0];
  };
  const chestsOpenedCount = () => { const d = Profile.data; return (d.chestOpened ? 1 : 0) + ['ruby', 'emerald'].filter((k) => d.xchests && d.xchests[k]).length; };
  const lighthouseQuests = {
    html() {
      const s = st.lighthouse;
      const portrait = (typeof Art !== 'undefined' && Art.hasNpc('seal-lighthouse'))
        ? Art.npcPortrait('seal-lighthouse')
        : `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#1d2a36"/>
            <ellipse cx="50" cy="62" rx="30" ry="27" fill="#8e98a2"/><circle cx="50" cy="46" r="24" fill="#a3adb7"/>
            <circle cx="41" cy="42" r="3.6" fill="#15161a"/><circle cx="59" cy="42" r="3.6" fill="#15161a"/>
            <ellipse cx="50" cy="52" rx="6" ry="4" fill="#2a2d33"/><path d="M50 56 V61 M44 60 Q50 64 56 60" stroke="#2a2d33" stroke-width="1.4" fill="none"/>
            <path d="M22 50 L38 52 M22 56 L38 56 M78 50 L62 52 M78 56 L62 56" stroke="#e8edf1" stroke-width="1.2"/>
            <path d="M30 28 Q50 8 70 28 L66 32 Q50 20 34 32Z" fill="#2d4a6e"/></svg>`;
      const scene = (typeof Art !== 'undefined' && Art.hasScene('lighthouse'))
        ? ` style="background-image:linear-gradient(180deg, rgba(14,20,28,.55), rgba(14,20,28,.85)), url('${Art.sceneUrl('lighthouse')}');background-size:cover;background-position:center"` : '';
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Маяк\">{0}\n        <div class=\"screen-body tavern-body mill-body\"{1}>\n          <div class=\"npc-row\"><span class=\"npc-portrait\">{2}</span>\n            <div class=\"npc-say\"><b>Тюлень-смотритель</b><p class=\"hint\">{3}</p></div></div>\n          <h3>Поручения</h3><div class=\"cards\">{4}</div>\n        </div></div>", [head(_t("Маяк")), scene, portrait, s.msg || chainLine('lighthouse') || sealLine(), questCards('lighthouse')]);
    },
    click(b) { questClick(b, 'lighthouse'); },
  };

  // ---- 1.8.8: мини-игры смотрителя маяка («Обвал», «Пирамида»), жетоны и лавка жетонов ----
  const lhData = () => (Profile.data.lh = LHGames.clean(Profile.data.lh));
  // камни мини-игр — те же рисунки, что на боевом поле (GEM_SVG); особый камень помечен значком поверх
  const lhStone = (t, sp, extra) => (t < 0 ? '<i class="lh-hole"></i>' : `<i class="lh-stone${extra || ''}">${typeof Art !== 'undefined' && Art.has('gems/' + GEM_TYPES[t]) ? `<img class="lh-gem-art" src="${Art.url('gems/' + GEM_TYPES[t])}" alt="" draggable="false">` : (typeof GEM_SVG !== 'undefined' && GEM_SVG[GEM_TYPES[t]]) || ''}${sp ? `<b class="lh-sp">${sp === 1 ? '✸' : '✦'}</b>` : ''}</i>`);
  // Уроки Бобра: поле 6×6 без новых камней, ходы ограничены; за первое прохождение — монеты и «способ»
  function lessonsBlock(s) {
    const lp = Profile.data.lessons = Lessons.clean(Profile.data.lessons);
    const rows = Lessons.LIST.map((l, i) => {
      const done = lp.done[l.id], open = Lessons.open(Profile.data, l.id);
      return `<div class="card quest-card ${done ? 'is-done' : ''}"><div class="card-body"><span class="item-title">${i + 1}. ${_t(l.name)}</span>
        <span class="item-foot">${done ? _t("Приём освоен") : open ? _t("Ходов: {0} · награда: {1}", [l.limit, money(scaled(l.coins))]) : _t("Откроется за поручение Бобра")}</span></div>
        <div class="card-act">${open ? `<button type="button" class="${done ? '' : 'primary'}" data-lesson="${l.id}">${done ? _t("Повторить") : _t("Учиться")}</button>` : ''}</div></div>`;
    }).join('');
    let play = '';
    const l = s.lesson && Lessons.byId(s.lesson);
    if (l) {
      const g = Lessons.game(lp, l.id), cells = [];
      for (let i = 0; i < 36; i++) cells.push(`<button type="button" class="lh-cell${s.lsSel === i ? ' sel' : ''}" data-lscell="${i}" ${g.won || g.failed ? 'disabled' : ''} aria-label="${_t("камень {0}", [i + 1])}">${lhStone(g.typ[i], 0)}</button>`);
      play = `<div class="lesson-play"><b class="lh-coach">${_t("Цель: четыре в ряд")}</b><p class="hint"><b>${_t(l.name)}.</b> ${_t(l.text)}</p>
        <div class="arena-rank"><small>${_t("Ходов осталось: {0}", [g.left])}</small></div>
        <div class="lh-board">${cells.join('')}</div>
        ${g.won ? `<p class="hint">${_t("Получилось! Четвёрка собрана.")}</p>` : g.failed ? `<p class="hint">${_t("Не вышло. Камни падают вниз и сдвигаются вправо — попробуй другой обмен.")}</p>` : ''}
        ${s.lsMsg ? `<p class="hint">${s.lsMsg}</p>` : ''}
        <div class="arena-act"><button type="button" data-lesson-reset="${l.id}">${_t("Начать заново")}</button></div></div>`;
    }
    return `<div class="arena-act"><button type="button" data-open-login="1">${_t("Награда за заход")}</button></div><h3>${_t("Поручения Бобра")}</h3><p class="hint">${_t("Четвёрка — это дополнительный ход. Бобёр учит собирать её не только «в лоб»: тройка, затем каскад. Наградой за каждое поручение становится новый урок.")}</p><div class="cards">${questCards('library')}</div><h3>${_t("Уроки Бобра")}</h3><div class="cards">${rows}</div>${play}`;
  }
  // Шахматы с Бобром: партия хранится в Profile.data.chess (см. js/chess.js)
  const CH_GLYPH = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙', k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  // фигура: рисунок из art/chess/ (w-k … b-p), если он есть, иначе символ шахматной фигуры
  const chPiece = (p) => {
    const w = Chess.isW(p), t = p.toLowerCase(), key = 'chess/' + (w ? 'w-' : 'b-') + t;
    if (typeof Art !== 'undefined' && Art.has(key)) return `<img class="ch-pic" data-t="${t}" src="${Art.url(key)}" alt="">`;
    return `<span class="${w ? 'cw' : 'cb'}" data-t="${t}">${CH_GLYPH[t]}\uFE0E</span>`;
  };
  const chTray = (list, white) => list.map((t) => `<i class="${white ? 'cw' : 'cb'}">${CH_GLYPH[t]}\uFE0E</i>`).join('');
  // 2.0.9: сверху две карточки — ваша (белые, слева) и Бобра (чёрные, справа); у того, чей ход, подсветка
  function chessDuel(s) {
    const g = (Profile.data.chess = Chess.clean(Profile.data.chess)).game, mine = !g || g.over || !s.cThink;
    const name = (Profile.data.name && Profile.heroName()) || Factions.heroTitle(Profile.data.faction || 'dwarf', Profile.data.gender);
    const me = Figures.ownAvatar(Factions.heroKind(Profile.data.faction || 'dwarf', Profile.data.gender), Profile.gear());
    const bob = typeof Art !== 'undefined' && Art.has('chess/bob') ? `<img src="${Art.url('chess/bob')}" alt="">` : '';
    return `<div class="ch-duel"><div class="ch-who${g && !g.over && mine ? ' turn' : ''}"><span class="ch-ava">${me}</span><b>${escText(name)}</b><small>${_t("белые")}</small></div><span class="ch-vs">VS</span><div class="ch-who${g && !g.over && !mine ? ' turn' : ''}"><span class="ch-ava">${bob}</span><b>${_t("Бобёр-хранитель")}</b><small>${_t("чёрные")}</small></div></div>`;
  }
  // 2.0.9: анимация хода — фигура плавно едет с одной клетки на другую (при перерисовке в течение 0,32 с анимация продолжается с того же места)
  let chAnim = null;
  const CH_ANIM_MS = 320;
  function chessAnimate() {
    if (!chAnim || !root) return;
    const el = Date.now() - chAnim.t;
    if (el >= CH_ANIM_MS) { chAnim = null; return; }
    const board = root.querySelector('.ch-board'); if (!board) return;
    const mv = chAnim.mv, from = Chess.sqOf(mv.slice(0, 2)), to = Chess.sqOf(mv.slice(2, 4));
    const slide = (a, b) => {
      const fa = board.querySelector(`[data-chcell="${a}"]`), fb = board.querySelector(`[data-chcell="${b}"]`);
      const pc = fb && fb.querySelector('[data-t]'); if (!fa || !pc) return;
      const ra = fa.getBoundingClientRect(), rb = fb.getBoundingClientRect();
      fb.style.zIndex = 4;
      try { const an = pc.animate([{ transform: `translate(${ra.left - rb.left}px, ${ra.top - rb.top}px)` }, { transform: 'none' }], { duration: CH_ANIM_MS, easing: 'ease-in-out' }); an.currentTime = el; } catch (e) { /* без анимации */ }
    };
    slide(from, to);
    const pc = board.querySelector(`[data-chcell="${to}"] [data-t]`);
    if (pc && pc.dataset.t === 'k' && Math.abs(from - to) === 2) { const row = Math.floor(from / 8) * 8; slide(row + (to > from ? 7 : 0), (from + to) / 2); }   // рокировка: ладья тоже едет
  }
  function chessBlock(s) {
    const cp = Profile.data.chess = Chess.clean(Profile.data.chess), g = cp.game;
    const T = (typeof Tiers !== 'undefined') ? Tiers.LIST : [];
    const lvName = (i) => (T[i] ? T[i].name : String(i + 1));
    const beaten = cp.first.filter(Boolean).length;
    const stats = _t("Побеждено уровней: {0} из {1} · побед {2}, ничьих {3}, поражений {4}", [beaten, Chess.NLEV, cp.wins.reduce((a, x) => a + x, 0), cp.draws.reduce((a, x) => a + x, 0), cp.losses.reduce((a, x) => a + x, 0)]);
    const pick = `<div class="ch-levels">${Array.from({ length: Chess.NLEV }, (_, i) => `<button type="button" class="ch-lv${cp.first[i] ? ' won' : ''}" style="--c:${T[i] ? T[i].color : '#888'};--ink:${T[i] ? T[i].ink : '#fff'}" data-chess-new="${i + 1}" title="${lvName(i)}"><b>${i + 1}</b><small>${lvName(i)}</small></button>`).join('')}</div>`;
    if (!g) return chessDuel(s) + `<p class="hint">${_t("Бобёр играет чёрными и учится у лучших: сыграем? Вы — белые. Выберите уровень по цвету — от красного (самый лёгкий) до обсидианового. За первую победу на каждом уровне — монеты.")}</p>${pick}<p class="hint">${stats}</p>`;
    const review = g.over && s.cReview;
    const view = review ? {moves:g.moves.slice(0,s.cPly)} : g;
    const { s: pos } = Chess.replay(view), st = Chess.status(pos), legal = Chess.legal(pos), sel = g.over ? null : s.cSel;
    const scrub = review ? `<div class="ch-scrub"><button type="button" data-ply="-1" aria-label="${_t("Назад")}" ${s.cPly ? '' : 'disabled'}>◀</button><b>${s.cPly} / ${g.moves.length}</b><button type="button" data-ply="1" aria-label="${_t("Далее")}" ${s.cPly===g.moves.length?'disabled':''}>▶</button></div>` : '';
    const last = view.moves.length ? view.moves[view.moves.length - 1] : '';
    const targets = sel !== undefined && sel !== null ? legal.filter((m) => m.from === sel).map((m) => m.to) : [];
    const boardArt = (typeof Art !== 'undefined' && Art.has('chess/sq-light') && Art.has('chess/sq-dark')) ? ` style="--sq-l:url('${Art.url('chess/sq-light')}');--sq-d:url('${Art.url('chess/sq-dark')}')"` : '';
    const cap = Chess.captured(pos), mlist = Chess.moveList(g);
    const hintCells = s.cHint ? [s.cHint.from, s.cHint.to] : [];
    const kingChk = st.check ? pos.b.indexOf(pos.turn === 'w' ? 'K' : 'k') : -1;
    const cells = [];
    for (let i = 0; i < 64; i++) {
      const p = pos.b[i], dark = (Math.floor(i / 8) + (i % 8)) % 2 === 1;
      const hl = last && (i === Chess.sqOf(last.slice(0, 2)) || i === Chess.sqOf(last.slice(2, 4)));
      cells.push(`<button type="button" class="ch-cell${dark ? ' ch-d' : ''}${sel === i ? ' sel' : ''}${targets.includes(i) ? ' tgt' : ''}${hl ? ' last' : ''}${i === kingChk ? ' chk' : ''}${hintCells.includes(i) ? ' hint' : ''}" data-chcell="${i}" ${g.over || s.cThink ? 'disabled' : ''} aria-label="${Chess.sqName(i)}${p ? ' ' + CH_GLYPH[p.toLowerCase()] : ''}">${p ? chPiece(p) : ''}${i % 8 === 0 ? `<i class="ch-co ch-rk">${8 - Math.floor(i / 8)}</i>` : ''}${i >= 56 ? `<i class="ch-co ch-fl">${'abcdefgh'[i % 8]}</i>` : ''}</button>`);
    }
    let line;
    if (g.over) line = g.result === 'w' ? _t("Победа! Бобёр пожимает вам лапу.") : g.result === 'b' ? (st.why === 'mate' ? _t("Мат. Бобёр выиграл — попробуйте ещё раз.") : _t("Вы сдались. Бобёр великодушно предлагает реванш.")) : _t("Ничья.");
    else line = s.cThink ? _t("Бобёр думает…") : st.check ? _t("Вам шах!") : _t("Ваш ход (белые).");
    // 2.0.9: доска занимает максимум места (квадрат), все панели — рядом (на широком экране справа, на узком под доской)
    return `<div class="ch-layout"><div class="ch-main"><div class="ch-board"${boardArt}>${cells.join('')}</div>${scrub}</div>
      <div class="ch-side">${chessDuel(s)}<p class="hint">${_t("Уровень: {0}. Ходов сыграно: {1}.", [lvName(g.level - 1), Math.ceil(g.moves.length / 2)])}</p>
      <div class="ch-trays"><div class="ch-tray">${chTray(cap.b, false)}${cap.diff > 0 ? `<b>+${cap.diff}</b>` : ''}</div><div class="ch-tray">${chTray(cap.w, true)}${cap.diff < 0 ? `<b>+${-cap.diff}</b>` : ''}</div></div>
      ${s.cPromo ? `<div class="ch-promo"><span>${_t("Превращение пешки:")}</span>${['q', 'r', 'b', 'n'].map((k) => `<button type="button" data-chpromo="${k}" aria-label="${({q:_t("Ферзь"),r:_t("Ладья"),b:_t("Слон"),n:_t("Конь")})[k]}">${CH_GLYPH[k]}\uFE0E</button>`).join('')}</div>` : ''}
      <p class="hint ch-line">${line}${s.cMsg ? ' ' + s.cMsg : ''}</p>
      ${g.over ? `<div class="arena-act">${g.moves.length > 1 ? `<button type="button" data-chess-review="1">${_t("Разбор партии")}</button>` : ''}</div>${chessReview(s)}${pick}` : `<div class="arena-act"><button type="button" data-chess-hint="1" ${s.cThink ? 'disabled' : ''}>${_t("Подсказка")}${g.hints ? ' (' + g.hints + ')' : ''}</button>${g.moves.length ? `<button type="button" data-chess-undo="1" ${s.cThink ? 'disabled' : ''}>${_t("Вернуть ход")}</button>` : ''}${s.cConfirm ? `<button type="button" data-chess-resign="1">${_t("Да, сдаюсь")}</button><button type="button" data-chess-resign-no="1">${_t("Продолжить")}</button>` : `<button type="button" data-chess-resign-ask="1">${_t("Сдаться")}</button>`}</div>${s.cHint ? `<p class="hint ch-line">${_t("Подсказка: {0}", [s.cHint.text])}${g.hints === 1 ? ' ' + _t("Партия с подсказками не даёт награды за первую победу.") : ''}</p>` : ''}`}${mlist.length ? `<div class="ch-moves" aria-label="${_t("Ходы партии")}">${mlist.map((m) => `<span><b>${m.n}.</b> ${m.w} ${m.b}</span>`).join('')}</div>` : ''}<p class="hint">${stats}</p></div></div>`;
  }
  // разбор партии: самые заметные неточности игрока с лучшим ходом
  function chessReview(s) {
    const r = s.cReview; if (!r) return '';
    const bad = r.filter((x) => x.kind !== 'ok').sort((a, b) => b.loss - a.loss).slice(0, 5).sort((a, b) => a.n - b.n);
    const acc = r.length ? Math.round(100 * r.filter((x) => x.kind === 'ok').length / r.length) : 100;
    const rows = bad.map((x) => `<li>${_t("Ход {0}: вы сыграли {1}, сильнее было {2} — {3}", [x.n, x.played, x.best, x.kind === 'blunder' ? _t("зевок") : _t("неточность")])}</li>`).join('');
    return `<div class="ch-review"><p class="hint"><b>${_t("Разбор партии")}</b>: ${_t("точных ходов {0}%, ходов всего {1}.", [acc, r.length])}${bad.length ? '' : ' ' + _t("Замечаний нет — отлично сыграно!")}</p>${rows ? `<ul class="ch-bad">${rows}</ul>` : ''}</div>`;
  }
  function chessBob(s) {
    s.cThink = true;
    setTimeout(() => {
      const cp = Profile.data.chess = Chess.clean(Profile.data.chess);
      const r = Chess.bobMove(cp); s.cThink = false; if (r && r.move) chAnim = { mv: r.move, t: Date.now() };
      chessAfter(s, cp);
      Profile.save(); if (Screens.isOpen) render();
    }, 700);
  }
  function chessAfter(s, cp) {
    const g = cp.game;
    if (g && g.over) { const r = Chess.settle(cp); if (r.coins) { r.coins = scaled(r.coins); Profile.addCoins(r.coins); s.cMsg = _t("Монеты: {0}", [money(r.coins)]); } }
  }
  function lhTabs(s) { return tabs([['quests', _t("Поручения")], ['games', _t("Игры")], ['shop', _t("Лавка жетонов")]], s.tab || 'quests'); }
  function lhFrame(inner) {
    const s = st.lighthouse;
    return `<div class="modal lh-house" role="dialog" aria-label="${_t("Маяк")}">${head(s.game ? LHGames.GAME_NAME[s.game.kind]() : _t("Маяк"))}${lhTabs(s)}<div class="screen-body tavern-body mill-body"${sceneStyle('lighthouse')}>${s.msg ? `<div class="gear-toast">${s.msg}</div>` : ''}${inner}</div></div>`;
  }
  function lhMayLeave() {
    const g = st.lighthouse.game;
    return !g || g.demo || g.res || confirm(_t("Завершить раунд? Очки будут засчитаны, попытка не вернётся."));
  }
  function lhStart(s, k, demo) {
    if (!LHGames.GAMES.includes(k) || (s.game && !s.game.res)) return;
    const d = demo ? null : lhData(), day = Daily.today();
    if (!demo) {
      if (!LHGames.canPlay(d,k,day)) return;
      if (!LHGames.left(d,k,day) && !confirm(_t("Потратить один билет на новый раунд?"))) return;
      if (!LHGames.begin(d,k,day)) return;
    }
    const a = LH_NEW[k](demo ? 73 : (Date.now() & 0x7fffffff) | 1);
    const g = { kind:k, s:a, demo, sel:null, fall:null, res:null };
    if (demo) {
      const pair = k === 'av' ? LHGames.avMoves(a)[0] : k === 'td' ? LHGames.tdMovesList(a.typ,6)[0] : null;
      g.example = pair ? [pair.a,pair.b] : k === 'mr' ? [LHGames.mrTrace(a.puz).path.find(i => a.puz.mir[i]) ?? a.puz.mir.findIndex(Boolean)] : k === 'rp' ? a.solution.slice(0,3) : [14];
    }
    s.msg = ''; s.game = g;
    if (!demo) Profile.save();
    render();
    const body = root.querySelector('.screen-body');
    if (body) body.scrollTop = 0;
  }
  function lhMeter(g) {
    const score = g.s.score, marks = LHGames.TIERS[g.kind], next = marks.find(n => n > score);
    const n = LHGames.tokensFor(g.kind,score);
    return `<div class="lh-meter"><progress max="${next || marks[4]}" value="${Math.min(score,marks[4])}"></progress><span>${next ? _t("До {0}-го жетона: {1}",[n+1,next-score]) : _t("Все пять жетонов")}</span></div>`;
  }
  function lhRoom(g) {
    const k = g.kind;
    const tips = {av:_t("Обменяйте выделенные камни."),td:_t("Обменяйте выделенные камни."),mr:_t("Поверните отмеченное зеркало."),rp:_t("Ведите от узла по выделенным клеткам."),dg:_t("Откройте выделенную клетку.")};
    const coach = g.demo ? `<p class="lh-coach">${_t("Тренировка без затрат и наград")} · ${g.example.length ? tips[k] : _t("Теперь попробуйте сами!")}</p>` : '';
    return `<section class="lh-game-room" data-lh-kind="${k}">${coach}${LH_HTML[k](g)}</section>`;
  }
  // Feed the same adjacent steps to the rules for both taps and drags.
  function lhDrag(host) {
    let drag;
    const stop = () => { drag = null; };
    host.addEventListener('pointerdown', e => {
      const cell = e.target.closest('[data-lhrp]');
      if (!cell || cell.disabled || !e.isPrimary || e.button !== 0) return;
      const board = cell.closest('.lh-board');
      drag = { board, id:e.pointerId, game:st.lighthouse.game, last:+cell.dataset.lhrp, moved:false };
    });
    host.addEventListener('pointermove', e => {
      if (!drag || drag.id !== e.pointerId) return;
      const {game:g,board,last} = drag;
      if (!board.isConnected || g !== st.lighthouse.game || g.s.done) return stop();
      const cell = document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-lhrp]');
      if (!cell || !board.contains(cell)) return;
      const i = +cell.dataset.lhrp;
      if (last === i || (i%6 !== last%6 && Math.floor(i/6) !== Math.floor(last/6))) return;
      if (!drag.moved) {
        board.setPointerCapture(e.pointerId);
        drag.moved = true;
        if (g.s.node[last] >= 0 || g.s.paths.some(p => p.includes(last))) LHGames.rpTap(g.s,last);
        if (g.s.done) { lhFinish(g); render(); return stop(); }
      }
      const step = Math.sign(i-last) * (i%6 === last%6 ? 6 : 1);
      for (let j=last+step; j!==i+step; j+=step) {
        const a = g.s.active;
        if (a < 0 || (g.s.node[j] >= 0 && g.s.node[j] !== a) || g.s.paths.some((p,n) => n!==a && p.includes(j))) break;
        if (!LHGames.rpTap(g.s,j).ok) break;
        drag.last = j;
        if (g.s.done) { lhFinish(g); break; }
      }
      if (g.demo) g.example = [];
      render();
    });
    host.addEventListener('pointercancel',stop);
    host.addEventListener('pointerup',stop);
  }
  // Engraved medallions over the painted Lighthouse backgrounds.
  function lhSeal(k, art) {
    const gold = 'url(#brass-'+k+')';
    const gems = [[16,28,'#53b3ef'],[33,25,'#e54039'],[47,32,'#6fcbda'],[27,44,'#62cd79'],[41,46,'#e49339']];
    const designs = {
      av: gems.map(([x,y,c]) => `<g transform="translate(${x} ${y})"><path fill="${c}" d="M-7 -3L-4 -7H4L7 -3 0 7Z"/><path fill="#fff9" stroke="none" d="M-6 -3L-3 -6H3L-1 -3Z"/><path fill="#2006" stroke="none" d="M-1 -3L6 -3 0 7Z"/></g>`).join('')+'<path d="M24 8l1 5 5 1-5 1-1 5-1-5-5-1 5-1Z"/>',
      mr: '<path fill="none" stroke="#ffde73" stroke-width="3" d="M6 39H26V17H50"/><path stroke-width="5" stroke="#aaedf4" d="M17 48L35 30M19 24L33 10"/><path d="M47 10l2 5 6 2-6 2-2 6-2-6-6-2 6-2Z"/>',
      td: '<circle cx="40" cy="20" r="9"/><path fill="#167694" d="M7 36Q14 43 24 29T49 28Q34 26 39 37T56 36Q51 55 29 55Q13 53 7 36Z"/><path fill="none" stroke="#adf5ff" stroke-width="3" d="M9 37Q19 43 25 30T48 27M17 45Q26 48 31 39Q40 52 50 43"/>',
      rp: '<path stroke="#f3bf52" stroke-width="6" fill="none" d="M15 20H41Q49 20 49 28V45"/><path stroke="#77d4c2" stroke-width="6" fill="none" d="M15 44H26Q33 44 33 37V31"/><circle cx="15" cy="20" r="6"/><circle cx="49" cy="45" r="6"/><circle fill="#87f6d4" cx="15" cy="44" r="6"/><circle fill="#87f6d4" cx="33" cy="31" r="6"/>',
      dg: '<path stroke-width="5" stroke="#b17b49" d="M17 51L41 15"/><path d="M15 13Q42 6 51 39L38 24 30 19Z"/><path fill="#39c991" d="M30 43L35 37H47L52 43 41 54Z"/><path fill="none" d="M30 43H52M35 37L41 54 47 37"/>'
    };
    return `<span class="lh-seal"><img src="${Art.url(art)}" alt="" draggable="false"><svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="brass-${k}" x2="0" y2="1"><stop stop-color="#fff6bd"/><stop offset=".52" stop-color="#db963b"/><stop offset="1" stop-color="#854720"/></linearGradient></defs><g stroke="#ffe0a0" fill="${gold}" stroke-linejoin="round">${designs[k]}</g></svg></span>`;
  }
  function lhGamesHtml() {
    const s = st.lighthouse;
    if (s.game) return lhRoom(s.game);
    const d = lhData(), day = Daily.today();
    const row = (k, text) => {
      const left = LHGames.left(d, k, day), can = LHGames.canPlay(d, k, day);
      const art = 'ui/lh-board-' + k;
      return `<article class="lh-game-card" data-lh-kind="${k}"><header class="lh-game-card-head">${lhSeal(k,art)}<span class="item-title">${LHGames.GAME_NAME[k]()}</span></header><div class="lh-game-card-body"><p class="lh-goal">${[ _t("Собирайте линии до истощения шахты."), _t("Направьте луч на самоцветы."), _t("Собирайте линии выше воды."), _t("Соедините одинаковые узлы."), _t("Найдите семь самоцветов.") ][LHGames.GAMES.indexOf(k)]}</p>
        <div class="lh-ledger"><b>${_t("Рекорд: {0}",[d.best[k]])}</b><span>${_t("Попытки: {0}/{1}",[left,LHGames.DAILY_PLAYS])}</span></div>
        <details><summary>${_t("Правила")}</summary><p class="hint lh-rules">${text}</p><p>${_t("Пороги жетонов")} · ${LHGames.TIERS[k].join(' · ')}</p></details>
        <div class="mc-act"><button type="button" data-lhdemo="${k}">${_t("Обучение")}</button><button type="button" class="primary" data-lhplay="${k}" ${can ? '' : 'disabled'}>${left > 0 ? _t("Играть") : d.tickets ? _t("За 1 билет") : _t("На сегодня всё")}</button></div></div></article>`;
    };
    return `<div class="lh-games-intro"><img src="${Art.url('ui/lh-token')}" alt=""><p>${_t("Жетонов маяка: {0}. Билетов: {1}.", [d.tokens,d.tickets])}</p></div><div class="lh-games-grid">
      ${row('av', _t("В шахте над полем 60 камней и больше нет. Меняйте соседние камни местами и собирайте линии: четыре в ряд дают взрывной камень ✸ (убирает соседей), пять — линейный ✦ (убирает строку или столбец). Запас кончится — раунд окончен."))}
      ${row('mr', _t("Лампа слева пускает луч вправо. Нажатие на зеркало переворачивает его: «/» на «\\» и обратно. Направьте луч так, чтобы он прошёл через все камни. Три поля подряд, чем меньше лишних нажатий, тем больше очков."))}
      ${row('td', _t("Меняйте соседние камни и собирайте линии, пока не затопило. Каждые три хода вода поднимается на ряд: камни под водой не двигаются. Линия из четырёх отгоняет воду на ряд, из пяти — на два. Вода дошла до четвёртого ряда — раунд окончен."))}
      ${row('rp', _t("Соедините верёвкой узлы одного цвета. Нажмите на узел, потом на соседние клетки по одной; верёвки не пересекаются. Все пары дают бонус, а если верёвки заполнили всё поле — ещё один."))}
      ${row('dg', _t("Под полем спрятано 7 самоцветов и 3 трещины. Копайте: открытая клетка показывает, сколько самоцветов и трещин рядом. Попыток 14, трещина отнимает ещё две."))}</div>
      <p class="hint">${_t("Раунд не сохраняется: если выйти раньше, засчитаются набранные очки.")}</p>`;
  }
  function lhResult(g) {
    if (!g.res) return g.demo ? '' : lhMeter(g);
    if (g.demo) return `<p class="lh-coach">${_t("Тренировка завершена")}</p>`;
    const delta = g.res.score - g.res.previous;
    return `${lhMeter(g)}<div class="gear-toast lh-round-result${g.res.record ? ' lh-record' : ''}" role="status"><img src="${Art.url('ui/lh-token')}" alt="" draggable="false"><div><b>${_t("Раунд окончен: {0 очко|очка|очков}. Жетонов: +{1}.", [g.res.score, g.res.tokens])}</b><small>${_t("К рекорду: {0}",[(delta>0?'+':'')+delta])}</small>${g.res.record ? `<span class="lh-record-label">${_t("Новый рекорд!")}</span>` : ''}</div></div>`;
  }
  // 2.0.9: оформление мини-игр маяка — рамки сцены, табло с чипами, всплывающие очки
  const LH_IC = {
    pick: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5c3-3 8-3 12 0M8 4l-1 10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    wave: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 6c2-2 3 2 5 0s3 2 5 0 3 2 5 0M1 11c2-2 3 2 5 0s3 2 5 0 3 2 5 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    gem: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l3-3h4l3 3-5 8z" fill="currentColor" opacity=".85"/></svg>',
  };
  function lhAgain(g) {
    if (!g.res) return '';
    const d = g.demo ? null : LHGames.clean(Profile.data.lh), k = g.kind, day = Daily.today();
    if (d && !LHGames.canPlay(d,k,day)) return '';
    return `<button type="button" class="primary" ${g.demo?'data-lhdemo':'data-lhplay'}="${k}">${g.demo || LHGames.left(d,k,day) ? _t("Ещё раз") : _t("За 1 билет")}</button>`;
  }
  function lhHud(g, chips) {
    const a = g.s; let pop = '', plus = '';
    if (g.sc === undefined) g.sc = a.score;
    if (a.score > g.sc) { pop = ' pop'; plus = `<b class="lh-plus">+${a.score - g.sc}</b>`; }
    g.sc = a.score;
    return `<div class="lh-hud"><span class="lh-chip main${pop}"><small>${_t("Очки")}</small><b>${a.score}</b>${plus}</span>${chips.map(([l, v, c]) => `<span class="lh-chip ${c || ''}"><small>${l}</small><b>${v}</b></span>`).join('')}</div>`;
  }
  const lhPips = (n, max, on) => Array.from({ length: max }, (_, i) => `<i class="lh-pip${i < n ? ' on' : ''}">${on || ''}</i>`).join('');
  function lhAvHtml(g) {
    const a = g.s, cells = [];
    for (let i = 0; i < 36; i++) cells.push(`<button type="button" class="lh-cell${g.sel === i ? ' sel' : ''}${fallCls(g, i)}" data-lhcell="${i}" ${a.done || g.preview ? 'disabled' : ''} aria-label="${_t("камень {0}", [i + 1])}">${lhStone(lhTyp(g)[i], lhSp(g)[i])}</button>`);
    return `${lhResult(g)}${lhHud(g, [[_t("Ходы"), a.moves], [_t("Шахта"), a.reserve.length, 'res'], ...(a.shuffles < 3 ? [[_t("Перемешиваний"), a.shuffles]] : [])])}
      <div class="lh-mine"><progress max="${LHGames.AV_RESERVE}" value="${a.reserve.length}"></progress><b>${g.combo>1?_t("Каскад ×{0}",[g.combo]):''}</b></div><div class="lh-stage av"><div class="lh-board">${cells.join('')}</div></div>
      <div class="mc-act">${lhAgain(g)}<button type="button" data-lhquit="1">${a.done ? _t("К списку игр") : _t("Закончить раунд")}</button></div>`;
  }
  // Анимация хода (как в основной игре): сначала два камня скользят друг к другу, затем собранные исчезают,
  // а оставшиеся и новые падают сверху. g.preview — кадр после обмена (до сборки), g.fall — камни, которые упали.
  const lhAnim = (g, i) => {
    const p = g.preview;
    if (p) {
      const w = p.kept[i];
      return w ? ` swap" style="--dx:${w.dx};--dy:${w.dy}` : '';
    }
    if (g.fall && g.fall.has(i)) return ` fall" style="--fd:${Math.floor(i / 6) * 40}ms`;
    return '';
  };
  const fallCls = lhAnim;
  const lhTyp = (g) => (g.preview ? g.preview.typ : g.s.typ), lhSp = (g) => (g.preview ? g.preview.sp : g.s.sp);
  function lhAfterMove(g, a, b, before, beforeSp) {
    const t = g.s.typ, rc = (i) => [Math.floor(i / 6), i % 6], [ra, ca] = rc(a), [rb, cb] = rc(b);
    const pt = Array.from(before), psp = beforeSp ? Array.from(beforeSp) : null;
    [pt[a], pt[b]] = [pt[b], pt[a]]; if (psp) [psp[a], psp[b]] = [psp[b], psp[a]];
    g.preview = { typ: pt, sp: psp || [], kept: { [a]: { dx: cb - ca, dy: rb - ra }, [b]: { dx: ca - cb, dy: ra - rb } } };
    const f = new Set();
    for (let i = 0; i < 36; i++) if (t[i] >= 0 && t[i] !== pt[i]) f.add(i);
    g.fall = f;
    setTimeout(() => { if (st.lighthouse && st.lighthouse.game === g && g.preview) { g.preview = null; render(); } }, 650);
  }
  function lhMrHtml(g) {
    const a = g.s, p = a.puz, tr = LHGames.mrTrace(p), cells = [];
    for (let i = 0; i < 36; i++) {
      const m = p.mir[i], lit = tr.lit[i];
      cells.push(`<button type="button" class="lh-cell mr${lit ? ' lit' : ''}${g.prevLight && !!g.prevLight[i] !== !!lit ? ' lh-flash' : ''}" data-lhmr="${i}" ${m && !a.done ? '' : 'disabled'} aria-label="${_t("клетка {0}", [i + 1])}">${p.gems[i] >= 0 ? lhStone(p.gems[i], 0) : ''}${m ? `<u class="lh-mir m${m}"></u>` : ''}</button>`);
    }
    const D = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const pts = [[-0.5, p.lampRow + 0.5], ...tr.path.map((i) => [i % 6 + 0.5, Math.floor(i / 6) + 0.5])];
    const e = tr.end; if (e[0] < 0 || e[0] > 5 || e[1] < 0 || e[1] > 5) { const l = tr.path[tr.path.length - 1]; pts.push([l % 6 + 0.5 + D[tr.dir][1] * 0.55, Math.floor(l / 6) + 0.5 + D[tr.dir][0] * 0.55]); }
    const beam = `<svg class="lh-beam" viewBox="0 0 6 6" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts.map((q) => q.join(',')).join(' ')}" class="b1"/><polyline points="${pts.map((q) => q.join(',')).join(' ')}" class="b2"/></svg>`;
    return `${lhResult(g)}${lhHud(g, [[_t("Поля"), a.solved + '/' + a.boards], [_t("Нажатий"), p.taps]])}
      <div class="lh-stage mr"><b class="lh-lamp" style="--lr:${(p.lampRow + 0.5) / 6}">☀</b><div class="lh-board mr">${cells.join('')}</div>${beam}</div>
      <div class="mc-act">${lhAgain(g)}<button type="button" data-lhquit="1">${a.done ? _t("К списку игр") : _t("Закончить раунд")}</button></div>`;
  }
  function lhTdHtml(g) {
    const a = g.s, cells = [], dry = 6 - a.water;
    for (let i = 0; i < 36; i++) {
      const flooded = Math.floor(i / 6) >= dry;
      cells.push(`<button type="button" class="lh-cell${g.sel === i ? ' sel' : ''}${flooded ? ' wet' : !a.done && Math.floor(i/6) === dry-1 ? ' lh-tide' : ''}${fallCls(g, i)}" data-lhtd="${i}" ${a.done || flooded || g.preview ? 'disabled' : ''} aria-label="${_t("камень {0}", [i + 1])}">${flooded ? '' : lhStone(lhTyp(g)[i], 0)}</button>`);
    }
    const left = a.done ? 0 : LHGames.TD_RISE - a.sinceRise;
    return `${lhResult(g)}${lhHud(g, [[_t("Вода"), a.water + '/' + LHGames.TD_MAX, 'water'], [_t("До прилива"), left + lhPips(LHGames.TD_RISE - left, LHGames.TD_RISE)]])}
      <div class="lh-stage td"><div class="lh-board td">${cells.join('')}</div><div class="lh-water" style="--lvl:${a.water / 6}"><i></i><i></i></div></div>
      <div class="mc-act">${lhAgain(g)}<button type="button" data-lhquit="1">${a.done ? _t("К списку игр") : _t("Закончить раунд")}</button></div>`;
  }
  const RP_COL = ['#e5534b', '#4aa3df', '#5cb85c', '#f0c14b', '#b567d6'];
  function lhRpHtml(g) {
    const a = g.s, cells = [];
    for (let i = 0; i < 36; i++) {
      const own = a.paths.findIndex((pa) => pa.includes(i)), k = a.node[i];
      const col = k >= 0 ? RP_COL[k] : own >= 0 ? RP_COL[own] : '';
      cells.push(`<button type="button" class="lh-cell rp${own >= 0 ? ' on' : ''}${a.active === (k >= 0 ? k : own) && own >= 0 ? ' act' : ''}" ${col ? `style="--c:${col}"` : ''} data-lhrp="${i}" ${a.done ? 'disabled' : ''} aria-label="${_t("клетка {0}", [i + 1])}">${k >= 0 ? `<i class="lh-knot${LHGames.rpLinked(a, k) ? ' ok' : ''}">${'◆●▲★✚'[k]}</i>` : ''}</button>`);
    }
    const linked = a.ends.filter((_, k) => LHGames.rpLinked(a, k)).length;
    const xy = (i) => `${i % 6 + 0.5},${Math.floor(i / 6) + 0.5}`;
    const ropes = a.paths.map((pa, k) => (pa.length > 1 ? `<g class="rope${a.active === k ? ' act' : ''}${LHGames.rpLinked(a, k) ? ' ok' : ''}" style="--c:${RP_COL[k]}"><polyline points="${pa.map(xy).join(' ')}" class="r0"/><polyline points="${pa.map(xy).join(' ')}" class="r1"/><polyline points="${pa.map(xy).join(' ')}" class="r2"/></g>` : '')).join('');
    return `${lhResult(g)}${lhHud(g, [[_t("Пары"), linked + '/' + a.ends.length], [_t("Нити"), a.ends.map((_, k) => `<i class="lh-peg${LHGames.rpLinked(a, k) ? ' on' : ''}" style="--c:${RP_COL[k]}"></i>`).join('')]])}
      <div class="lh-stage rp" data-noswipe><svg class="lh-ropes" viewBox="0 0 6 6" preserveAspectRatio="none" aria-hidden="true">${ropes}</svg><div class="lh-board rp">${cells.join('')}</div></div>
      <div class="mc-act"><button type="button" data-lhrpreset="1" ${a.done ? 'hidden disabled' : ''}>${_t("Распутать всё")}</button>${lhAgain(g)}<button type="button" data-lhquit="1">${a.done ? _t("К списку игр") : _t("Закончить раунд")}</button></div>`;
  }
  function lhDgHtml(g) {
    const a = g.s, cells = [];
    for (let i = 0; i < 36; i++) {
      let inner = '', cls = '';
      if (a.open[i] || a.done) {
        const k = a.kind[i], h = LHGames.dgHint(a, i);
        cls = a.open[i] ? ' dug' : ' ghost';
        const lvl = h.t >= 3 ? 3 : h.t;
        inner = k === 1 ? lhStone(a.gem[i], 0) : k === 2 ? '<b class="lh-crack">✕</b>' : `<b class="lh-hint h${lvl}">${h.t || h.x ? (h.t ? '◆'+h.t : '') + (h.x ? '<small>✕' + h.x + '</small>' : '') : ''}</b>`;
      }
      cells.push(`<button type="button" class="lh-cell dg${cls}${a.open[i] && a.kind[i] === 1 ? ' gem' : ''}" data-lhdg="${i}" ${a.open[i] || a.done ? 'disabled' : ''} aria-label="${_t("клетка {0}", [i + 1])}">${inner}</button>`);
    }
    return `${lhResult(g)}${lhHud(g, [[_t("Самоцветы"), `${a.found}/${LHGames.DG_TREAS}`, 'gems'], [_t("Попытки"), Math.max(0, a.digs)]])}
      <p class="hint lh-note">${_t("◆ Самоцветы рядом · ✕ Трещины рядом")}</p>
      <div class="lh-stage dg"><div class="lh-board dg">${cells.join('')}</div></div>
      <div class="mc-act">${lhAgain(g)}<button type="button" data-lhquit="1">${a.done ? _t("К списку игр") : _t("Закончить раунд")}</button></div>`;
  }
  const LH_HTML = { av: (g) => lhAvHtml(g), mr: lhMrHtml, td: lhTdHtml, rp: lhRpHtml, dg: lhDgHtml };
  const LH_NEW = { av: LHGames.avNew, mr: LHGames.mrNew, td: LHGames.tdNew, rp: LHGames.rpNew, dg: LHGames.dgNew };
  const LH_ART = { ticket: 'items/ticket-lh', lamp: 'items/badge-lamp', shell: 'items/badge-shell', pearl: 'items/badge-pearl', frame: 'ui/frame-rope' };
  function lhShopHtml() {
    const d = lhData(), items = LHGames.SHOP.map((it) => {
      const have = !it.repeat && d.bought[it.id];
      const key = LH_ART[it.id], pic = key && typeof Art !== 'undefined' && Art.has(key) ? Art.icon(key) : '';       // картинки лавки (если нарисованы): docs/art-prompts-1.8.8.md
      return `<div class="card"><div class="card-body"><span class="item-title">${pic}${it.name()}</span><p class="hint">${it.desc()}</p>
        <div class="mc-act"><button type="button" ${have ? 'disabled' : ''} data-lhbuy="${it.id}">${have ? _t("Есть") : _t("Взять за {0} жет.", [it.cost])}</button></div></div></div>`;
    }).join('');
    return `<p class="hint">${_t("Жетонов маяка: {0}. Билетов: {1}.", [d.tokens, d.tickets])}</p><div class="cards">${items}</div>`;
  }
  function lhFinish(g) {
    if (g.res) return;
    if (g.demo) { g.res = { score:g.s.score }; return; }
    const d = lhData(), previous = d.best[g.kind], r = LHGames.finish(d, g.kind, g.s.score);
    if (evNow().id === 'games' && r.tokens > 0) { d.tokens += 1; r.tokens += 1; }          // 1.8.9: «Неделя игр»
    g.res = { previous, score: g.s.score, tokens: r.tokens, record: r.record };
    if (typeof Chron !== 'undefined' && r.record && g.s.score > 0) Profile.chron('lh', LHGames.GAME_NAME[g.kind]() + ' ' + g.s.score);
    Profile.save();
  }
  // Закрытие окна и смена вкладки равнозначны кнопке завершения раунда.
  function lhLeave(s) { if (s.game) { lhFinish(s.game); s.game = null; } }
  const lighthouse = {
    html() {
      const s = st.lighthouse, tab = s.tab || 'quests';
      if (tab === 'quests') return lighthouseQuests.html().replace('</header>', '</header>' + lhTabs(s));
      return lhFrame(tab === 'games' ? lhGamesHtml() : lhShopHtml());
    },
    click(b) {
      const s = st.lighthouse, d = b.dataset;
      if (d.tab) { if (d.tab !== 'games') { if (!lhMayLeave()) return; lhLeave(s); } s.tab = d.tab; s.msg = ''; return render(); }
      if (d.lhplay || d.lhdemo) return lhStart(s,d.lhplay || d.lhdemo,!!d.lhdemo);
      const g = s.game;
      if (d.lhquit && g) { if (!lhMayLeave()) return; lhLeave(s); s.msg = ''; return render(); }
      if (d.lhbuy) { const r = LHGames.buy(lhData(), d.lhbuy); s.msg = r.ok ? _t("Готово.") : r.why === 'poor' ? _t("Не хватает жетонов.") : r.why === 'full' ? _t("Билетов уже много.") : _t("Уже есть."); if (r.ok) Profile.save(); return render(); }
      if (!g) return questClick(b, 'lighthouse');
      if (g.res) return;
      if (g.demo && g.example.length) {
        const cell = Number(d.lhcell ?? d.lhtd ?? d.lhmr ?? d.lhdg ?? d.lhrp);
        if (g.example.includes(cell)) g.example = g.example.filter(i => i !== cell);
      }
      if (d.lhcell !== undefined && g.kind === 'av') {
        const i = +d.lhcell;
        if (g.preview) return;
        g.fall = null;
        if (g.sel === null) g.sel = i;
        else if (g.sel === i) g.sel = null;
        else { const before = Array.from(g.s.typ), beforeSp = Array.from(g.s.sp), r = LHGames.avMove(g.s, g.sel, i); if (r.ok) { g.combo = r.combo; lhAfterMove(g, g.sel, i, before, beforeSp); } g.sel = r.ok ? null : i; if (g.s.done) lhFinish(g); }
        return render();
      }
      if (d.lhmr !== undefined && g.kind === 'mr') {
        const before = LHGames.mrTrace(g.s.puz).lit;
        const r = LHGames.mrTap(g.s, +d.lhmr);
        g.prevLight = r.solved ? null : before;
        if (r.solved) s.msg = _t("Поле решено: +{0}", [g.s.last]); else s.msg = '';
        if (g.s.done) lhFinish(g);
        return render();
      }
      if (d.lhtd !== undefined && g.kind === 'td') {
        const i = +d.lhtd; if (g.preview) return; g.fall = null;
        if (g.sel === null) g.sel = i;
        else if (g.sel === i) g.sel = null;
        else {
          const before = Array.from(g.s.typ), r = LHGames.tdMove(g.s, g.sel, i);
          if (r.ok) { lhAfterMove(g, g.sel, i, before); g.sel = null; s.msg = r.rose ? _t("Вода поднялась!") : r.back ? _t("Вода отступила.") : ''; if (g.s.done) lhFinish(g); } else g.sel = i;
        }
        return render();
      }
      if (d.lhrp !== undefined && g.kind === 'rp') { LHGames.rpTap(g.s, +d.lhrp); if (g.s.done) lhFinish(g); return render(); }
      if (d.lhrpreset && g.kind === 'rp') { if (!confirm(_t("Распутать все канаты?"))) return; LHGames.rpReset(g.s); return render(); }
      if (d.lhdg !== undefined && g.kind === 'dg') {
        const r = LHGames.dgDig(g.s, +d.lhdg);
        if (r.ok) s.msg = r.kind === 1 ? _t("Самоцвет!") : r.kind === 2 ? _t("Трещина: минус две попытки.") : '';
        if (g.s.done) lhFinish(g);
        return render();
      }
    },
  };
  // Награда сундука — один раз за профиль (Profile.data.chestOpened): монеты, расходники и три части набора «Морской волк».
  // 1.8.7: ремонт бригантины (доски, паутина, лом и монеты любого цвета) → плавание на Затерянный остров
  const SHIP_COST = { coins: 1500, res: { splinter: 20, silk: 10, scrap: 8 } };
  const resAny = (kind) => Profile.resList().filter((r) => r.kind === kind).reduce((n, r) => n + r.n, 0);
  function takeResAny(kind, n) {
    for (const r of Profile.resList()) { if (r.kind !== kind || n <= 0) continue; const t = Math.min(r.n, n); Profile.takeRes(kind, r.tier, t); n -= t; }
  }
  function shipBlock() {
    const d = Profile.data;
    const sh = d.ship || {};
    if (sh.paid && !sh.fixed) {
      const n = sh.pulls || 0;
      return `<h3>${_t("Вытащить бригантину")}</h3><p class="hint">${_t("Материалы вложены, но корабль крепко сидит на мели. Нужны сильные звери — кабаны, лоси, носороги, леопарды, рыси: их упряжка стащит бригантину в воду. Побед над ними: {0} / 5.", [n])}</p><div class="mc-act"><button type="button" class="primary" data-pull="1"${n >= 5 ? '' : ' disabled'}>${_t("Стащить в море")}</button></div>`;
    }
    if (d.ship && d.ship.fixed) return `<h3>${_t("Бригантина на плаву")}</h3><p class="hint">${_t("Бригантина на воде. Можно плыть на Затерянный остров.")}</p><div class="mc-act"><button type="button" class="primary" data-sail="1">${_t("Отплыть на остров")}</button></div>`;
    const rows = Object.entries(SHIP_COST.res).map(([k, n]) => `${Bestiary.RESOURCES[k].name}: ${resAny(k)} / ${n}`).join('; ');
    const ok = d.coins >= SHIP_COST.coins && Object.entries(SHIP_COST.res).every(([k, n]) => resAny(k) >= n);
    return `<h3>${_t("Починить бригантину")}</h3><p class="hint">${_t("Если вернуть кораблю ход, он дойдёт до Затерянного острова. Нужно: {0}; монеты: {1} / {2}.", [rows, d.coins, SHIP_COST.coins])}</p><div class="mc-act"><button type="button" class="primary" data-repair="1"${ok ? '' : ' disabled'}>${_t("Починить")}</button></div>`;
  }
  const wreck = {
    html() {
      const scene = (typeof Art !== 'undefined' && Art.hasScene('wreck'))
        ? ` style="background-image:linear-gradient(180deg, rgba(14,14,20,.5), rgba(14,14,20,.85)), url('${Art.sceneUrl('wreck')}');background-size:cover;background-position:center"` : '';
      const base = _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Кораблекрушение\">{0}\n        <div class=\"screen-body tavern-body\"{1}>\n          <p class=\"hint\">Бригантина лежит на боку, мачта сломана, рваный парус бьётся на ветру. Рядом на песке стоит запертый сундук, а берег охраняет Капитан — бывший командир этого корабля. Победите его, и он оставит части морского набора.</p>\n        </div></div>", [head(_t("Бригантина")), scene]);
      const tp = `<h3>Тест</h3><div class="mc-act"><button type="button" class="primary" data-tp="1">⚓ Телепорт на остров (временно)</button></div>`;   // ВРЕМЕННО: убрать после тестов
      return base.replace(/<\/div><\/div>\s*$/, shipBlock() + tp + '</div></div>');
    },
    click(b) {
      const d = Profile.data;
      if (b.dataset.repair) {
        if (d.ship && d.ship.fixed) return;
        if (d.coins < SHIP_COST.coins || !Object.entries(SHIP_COST.res).every(([k, n]) => resAny(k) >= n)) return;
        if (!Profile.spend(SHIP_COST.coins)) return;
        for (const [k, n] of Object.entries(SHIP_COST.res)) takeResAny(k, n);
        d.ship = { paid: true, pulls: 0 }; Profile.save(); return changed();
      }
      if (b.dataset.pull) {
        if (!d.ship || !d.ship.paid || d.ship.fixed || (d.ship.pulls || 0) < 5) return;
        d.ship = { fixed: true }; Profile.chron('ship', 1); Profile.save(); return changed();
      }
      if (b.dataset.tp) { close(); MapView.enterIsland(true); return; }   // ВРЕМЕННО
      if (b.dataset.sail && d.ship && d.ship.fixed) { close(); MapView.enterIsland(); }
    },
  };
  const CHEST_KINDS = {
    sapphire: { title: _t("Сапфировый сундук"), hold: _t("Тяжёлый сундук из тёмного дерева, в крышке — сапфиры."), keyHint: _t("Ключ, говорят, хранит тюлень-смотритель на западном маяке и отдаёт за поручения."),
      reward: { coins: 600, items: ['sea-cutlass', 'sea-head', 'sea-amulet'], cons: { potion: 3, elixir: 2, scroll: 2 }, egg: null } },
    ruby: { title: _t("Рубиновый сундук"), hold: _t("Сундук с рубинами в крышке, окованный красной медью."), keyHint: _t("Замок ржавый и хитрый. Ключ мастерит старьёвщик — за десять проданных ему вещей."),
      reward: { coins: 600, items: ['sea-harpoon', 'sea-arms'], cons: { elixir: 3, scroll: 1, potion: 2 } } },
    emerald: { title: _t("Изумрудный сундук"), hold: _t("Сундук, оплетённый зелёным мхом, с изумрудами в крышке."), keyHint: _t("Замок живой — металл ему не подходит. Нужен «Живой ключ», его варит алхимик Жабка."),
      reward: { coins: 600, items: ['sea-chest', 'sea-legs', 'sea-buckler'], cons: { potion: 6 } } },
    obsidian: { title: _t("Сундук на дне"), hold: _t("Серебряный сундук с чёрным обсидианом лежит на дне под бригантиной."), keyHint: '',
      reward: { coins: 1500, items: ['hammer', 'compass-star', 'leash-silver'], cons: { elixir: 2 }, egg: 'dragon' } },
  };
  // Сводка по четырём сундукам: что уже открыто и что делать дальше
  const chestColor = {sapphire:'#68a8e3',ruby:'#db7168',emerald:'#78d394',obsidian:'#c5d0dd'};
  const chestArtKey = k => k==='sapphire'?'map/chest':'map/chest-'+k;
  const chestArt = k => typeof Art!=='undefined'&&Art.has(chestArtKey(k))?`<img src="${Art.url(chestArtKey(k))}" alt="" draggable="false">`:'<span aria-hidden="true">◆</span>';
  function chestState(k) {
    const d=Profile.data;
    if(chestOpenedOf(k)) return ['opened',_t("Открыт"),_t("Награда уже получена")];
    if(k==='obsidian'){
      if(chestsOpenedCount()<3)return ['blocked',_t("Недоступен"),_t("Сначала откройте три цветных")];
      if(!d.diary)return ['blocked',_t("Недоступен"),_t("Нужен дневник Капитана")];
      if(!d.breath)return ['blocked',_t("Недоступен"),_t("Сварите зелье подводного дыхания")];
      return ['ready',_t("Готово к нырку"),_t("Последний сундук")];
    }
    if(chestHasKey(k))return ['key',_t("Ключ получен"),_t("Ключ есть — откройте сундук")];
    return ['missing',_t("Ключ не получен"),{sapphire:_t("Ключ у тюленя-смотрителя на маяке"),ruby:_t("Ключ мастерит старьёвщик за 10 проданных вещей"),emerald:_t("«Живой ключ» варит алхимик")}[k]];
  }
  function chestTracker(current) {
    const labels={sapphire:_t("Сапфировый (у бригантины)"),ruby:_t("Рубиновый (восточные камни)"),emerald:_t("Изумрудный (у маяка)"),obsidian:_t("Серебряный (на дне)")};
    const rows=Object.keys(labels).map(k=>{
      const [state,label,next]=chestState(k),active=k===current;
      return `<article class="chest-track-card${active?' current':''}" data-chest-kind="${k}" data-chest-state="${state}" ${active?'aria-current="true"':''} style="--chest-accent:${chestColor[k]}"><div class="chest-track-art">${chestArt(k)}</div><div class="chest-track-copy"><b>${labels[k]}</b><span class="chest-track-status">${label}</span><small>${next}</small></div>${active?`<span class="chest-current-tag">${_t("Текущий")}</span>`:''}</article>`;
    }).join('');
    return `<section class="chest-tracker"><div class="chest-tracker-head"><h3>${_t("Сундуки побережья")}</h3><b>${Object.keys(labels).filter(chestOpenedOf).length} / 4</b></div><div class="chest-track-grid">${rows}</div></section>`;
  }
  const chestOpenedOf = (k) => { const d = Profile.data; return k === 'sapphire' ? !!d.chestOpened : !!(d.xchests && d.xchests[k]); };
  const chestHasKey = (k) => { const d = Profile.data; return k === 'sapphire' ? !!d.chestKey : !!(d.xkeys && d.xkeys[k]); };
  function giveChest(k) {
    const R = CHEST_KINDS[k].reward, d = Profile.data, tier = Math.max(1, Hero.tierFor(Profile.level()));
    if (k === 'sapphire') d.chestOpened = true; else { d.xchests = d.xchests || {}; d.xchests[k] = true; }
    Profile.addCoins(R.coins); Profile.chron('chest', CHEST_KINDS[k].title);
    const names = [];
    for (const id of R.items) { const e = Gear.makeEntry(id, tier); Profile.addItem(e); names.push(Gear.item(e).name); }
    for (const [c, n] of Object.entries(R.cons)) { Profile.addConsumable(c, n); names.push(`${Gear.CONSUMABLES[c].name} ×${n}`); }
    if (R.egg) { Profile.addEgg(R.egg); names.push(Pets.EGGS[R.egg].name); }
    Profile.save();
    const wm = Profile.noteWorld('chest', k, tier).map((m) => ' ' + _t("<b>Медаль!</b> {0}", [Medals.nameFor(m.id)])).join('');   // 1.6.2
    return _t("Внутри: {0}, {1}.", [money(R.coins), names.join(', ')]) + wm;
  }
  const chest = {
    html() {
      const s = st.chest, d = Profile.data, k = s.kind || 'sapphire', K = CHEST_KINDS[k];
      let body;
      if (chestOpenedOf(k)) body = _t("<p class=\"hint\">Сундук открыт и пуст. Только чайки кричат над мачтой.</p>");
      else if (k === 'obsidian') {
        if (chestsOpenedCount() < 3) body = _t("<p class=\"hint\">Сундук виден сквозь воду, но до него не добраться. Сначала откройте три цветных сундука на берегу — тюлень-смотритель расскажет, что делать дальше.</p>");
        else if (!d.breath) body = _t("<p class=\"hint\">Нужно «Зелье подводного дыхания»: рецепт — в «Морском дневнике» Капитана, варит алхимик.</p>");
        else body = _t("<p class=\"hint\">Вы выпили зелье и готовы нырнуть. Под водой часть камней скована течением, а у сундука кружит Щука-глубинница.</p><div class=\"mc-act\"><button type=\"button\" class=\"primary\" data-dive=\"1\">Нырнуть</button></div>");
      } else if (!chestHasKey(k)) body = `<p class="hint">${K.keyHint}</p>`;
      else body = _t("<p class=\"hint\">Ключ подходит к замку.</p><div class=\"mc-act\"><button type=\"button\" class=\"primary\" data-chest=\"1\">Открыть сундук</button></div>");
      const scene = (typeof Art !== 'undefined' && Art.hasScene('wreck'))
        ? ` style="background-image:linear-gradient(180deg, rgba(14,14,20,.5), rgba(14,14,20,.85)), url('${Art.sceneUrl('wreck')}');background-size:cover;background-position:center"` : '';
      return `<div class="modal chest-modal" role="dialog" aria-label="${K.title}">${head(K.title)}<div class="screen-body tavern-body chest-codex"${scene}>${tipBox('chests',_t("На берегу четыре сундука: сапфировый, рубиновый, изумрудный и серебряный на дне.")+'<br>'+_t("Ключи достаются за поручения тюленя, старьёвщика и алхимика."))}<section class="chest-hero" style="--chest-accent:${chestColor[k]}"><div class="chest-hero-art">${chestArt(k)}</div><div class="chest-hero-copy"><span class="chest-track-status">${chestState(k)[1]}</span><p>${s.msg||K.hold}</p>${body}</div></section>${chestTracker(k)}</div></div>`;
    },
    click(b) {
      const s = st.chest, d = Profile.data, k = s.kind || 'sapphire';
      if (b.dataset.dive) {
        if (k !== 'obsidian' || !d.breath || chestOpenedOf(k)) return;
        d.breath = false; Profile.save();
        close();
        return MapView.startTraining('pike', Math.max(1, Hero.tierFor(Profile.level())), { deep: true });
      }
      if (!b.dataset.chest || chestOpenedOf(k) || !chestHasKey(k)) return;
      const start = Profile.data.items.length;
      s.msg = _t("Замок щёлкнул! ") + giveChest(k);
      received(Profile.data.items.slice(start));
    },
  };
  // Награда за победу над Щукой (вызывается из боя, см. grantRewards в game.js).
  const deepReward = () => _t("<b class=\"lvlup\">Серебряный сундук открыт!</b> {0}", [chestOpenedOf('obsidian') ? _t("Он уже пуст.") : giveChest('obsidian')]);

  /* =============== ХИЖИНА СТАРЬЁВЩИКА (скупка ненужных вещей одним махом) =============== */
  // Платит не больше Лавки (см. Gear.junkValue) — зато скупает всё ненужное разом, одной кнопкой, без
  // возни с каждой вещью по отдельности. Разница в цене — цена скорости и удобства (см. дизайн-документ).
  const JUNKER_LINES = [
    _t("Тащи, что не жалко — я не привередливый. Скуплю всё сразу и без разговоров."),
    _t("В Лавке за вещь дадут не меньше, да морока дольше — там всё по одной. А я — раз, монеты в руку, и свободен."),
    _t("Ходят слухи, в городе когда-нибудь заведут доску объявлений — там платили бы щедрее. Но то ж ждать надо, а я тут, сейчас."),
  ];
  const junker = {
    html() {
      const s = st.junker;
      const portrait = (typeof Art !== 'undefined' && Art.hasNpc('junker'))
        ? Art.npcPortrait('junker')
        : `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#241d15"/>
            <path d="M18 90 Q20 46 50 40 Q80 46 82 90Z" fill="#6b6255"/>
            <circle cx="50" cy="46" r="24" fill="#c9a77a"/><circle cx="41" cy="44" r="3.6" fill="#1c1c1c"/><circle cx="59" cy="44" r="3.6" fill="#1c1c1c"/>
            <path d="M38 56 Q50 62 62 56" stroke="#6b4a2b" stroke-width="2.4" fill="none" stroke-linecap="round"/>
            <path d="M26 30 Q50 14 74 30 L70 36 Q50 24 30 36Z" fill="#8a7f6e"/>
            <circle cx="76" cy="66" r="12" fill="#7a6a4a" stroke="#3a332b" stroke-width="1.6"/></svg>`;
      const items = Profile.data.items.filter((e) => Profile.canSellItem(e.uid)).map((e) => Gear.item(e)).sort((a, b) => b.tier - a.tier);
      const rows = items.map((it) =>
        itemCard(it, _t("Скупит за: {0}", [money(junkOf(it))]), _t("<button type=\"button\" data-junk-item=\"{0}\">Продать</button>", [it.uid]))).join('')
        || _t("<p class=\"hint\">Продавать нечего (надетые вещи старьёвщик не берёт).</p>");
      const total = items.reduce((sum, it) => sum + junkOf(it), 0);
      const scene = (typeof Art !== 'undefined' && Art.hasScene('junker'))
        ? ` style="background-image:linear-gradient(180deg, rgba(20,16,10,.7), rgba(20,16,10,.88)), url('${Art.sceneUrl('junker')}');background-size:cover;background-position:center"` : '';
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Хижина старьёвщика\">{0}\n        <div class=\"screen-body tavern-body\"{1}>\n          <div class=\"npc-row\"><span class=\"npc-portrait\">{2}</span>\n            <div class=\"npc-say\"><b>Старьёвщик</b><p class=\"hint\">{3}</p></div></div>\n          {4}\n          <h3>Поручения</h3><div class=\"cards\">{5}</div>\n          <h3>Ненужные вещи</h3><div class=\"card-list\">{6}</div>\n        </div></div>", [head(_t("Хижина старьёвщика")), scene, portrait, s.msg || JUNKER_LINES[0], items.length > 1 ? _t("<div class=\"reset\"><button type=\"button\" class=\"primary\" data-junk-all=\"1\">Продать всё ненужное — сразу {0}</button></div>", [money(total)]) : '', questCards('junker'), rows]);
    },
    click(b) {
      const s = st.junker, d = b.dataset;
      if (d.accept || d.claim) return questClick(b, 'junker');
      if (d.junkItem) {
        const it = Gear.item(Profile.item(d.junkItem));
        if (!it) return;
        if (!Profile.takeSaleItem(d.junkItem)) return;
        Profile.data.junkSold = (Profile.data.junkSold || 0) + 1;
        Profile.addCoins(junkOf(it));
        s.msg = (() => { const n = (Profile.data.junkSold || 0), q = Quests.list(Profile.data, 'junker')[0], tail = q && q.accepted && !q.claimed && !q.done ? _t(" Для ключа уже {0} из {1}.", [q.value, q.goal]) : ''; return JUNKER_SALE[n % JUNKER_SALE.length].replace('%n', it.name) + tail; })();
        return changed();
      }
      if (d.junkAll) {
        const items = Profile.data.items.filter((e) => Profile.canSellItem(e.uid)).map((e) => Gear.item(e));
        if (!items.length) return;
        let total = 0;
        let sold = 0;
        for (const it of items) { if (Profile.takeSaleItem(it.uid)) { total += junkOf(it); sold++; } }
        if (!sold) return;
        Profile.data.junkSold = (Profile.data.junkSold || 0) + sold;
        Profile.addCoins(total);
        s.msg = _t("Забрал всё разом, {0} шт. — вот {1}. {2}", [sold, money(total), JUNKER_LINES[2]]);
        return changed();
      }
    },
  };

  /* =============== БИБЛИОТЕКА (бобёр-хранитель: поручение дня, вход в бестиарий, энциклопедия вещей) =============== */
  const BEAVER_LINES = [
    _t("Тс-с, тише — тут всё разложено по полочкам. Спрашивай, чем помочь."),
    _t("Держи — и заходи ещё, у меня всегда найдётся дело для любопытного."),
    _t("Читаю всё, что приносят охотники — так и бестиарий пополняется, свиток за свитком."),
  ];
  const scrollUnits = (b) => Object.entries(b).flatMap(([k, q]) => Array.from({ length: q }, () => ({ need: 2, fee: Math.round(consPrice(k) * 0.25), pick: (L) => alchStack(2, k, L) })));
  const library = {
    html() {
      if (earlyGame()) return lockedModal(_t("Библиотека"), _t("Бобёр ещё раскладывает книги. Библиотека откроется после {0 победы|побед|побед}: сначала освойтесь в боях.", [earlyLeft()]));
      const s = st.library;
      const portrait = (typeof Art !== 'undefined' && Art.hasNpc('beaver-library'))
        ? Art.npcPortrait('beaver-library')
        : `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#241d15"/>
            <path d="M18 42 Q10 30 22 18 Q30 32 31 44Z" fill="#6b4f30"/>
            <ellipse cx="50" cy="60" rx="30" ry="26" fill="#8a6a42"/>
            <circle cx="38" cy="52" r="9" fill="none" stroke="#e3c98a" stroke-width="2"/><circle cx="62" cy="52" r="9" fill="none" stroke="#e3c98a" stroke-width="2"/>
            <path d="M46 52 H54 M29 50 L20 47 M71 50 L80 47" stroke="#e3c98a" stroke-width="2" fill="none"/>
            <circle cx="38" cy="52" r="4.5" fill="#2c2115"/><circle cx="62" cy="52" r="4.5" fill="#2c2115"/>
            <ellipse cx="50" cy="66" rx="10" ry="8" fill="#c9ad82"/>
            <rect x="44" y="68" width="5" height="9" rx="1.4" fill="#f4ecd8"/><rect x="51" y="68" width="5" height="9" rx="1.4" fill="#f4ecd8"/></svg>`;
      const scene = (typeof Art !== 'undefined' && Art.hasScene('library'))
        ? ` style="background-image:linear-gradient(180deg, rgba(20,16,10,.7), rgba(20,16,10,.88)), url('${Art.sceneUrl('library')}');background-size:cover;background-position:center"` : '';
      let body;
      if (s.tab === 'beasts') {
        const n = Profile.species().length;
        body = _t("<p class=\"hint\">{0}</p>\n          <div class=\"reset\"><button type=\"button\" class=\"primary\" data-open-bestiary=\"1\">Открыть бестиарий</button></div>", [(n ? _t("Бестиарий пополняется: в нём уже {0} из {1 вида|видов|видов}.", [n, Bestiary.ORDER.length]) : _t("Бестиарий ещё пуст — выйдите за частокол: встреченные существа появятся здесь сами.")) + `<span class="beast-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${Bestiary.ORDER.length}" aria-valuenow="${n}"><i style="width:${Math.round(100 * n / Math.max(1, Bestiary.ORDER.length))}%"></i></span>`]);
      } else if (s.tab === 'items') {
        const f = FILTERS.find((x) => x[0] === s.filter) || FILTERS[0];
        const bases = Gear.ITEMS.filter((b) => f[2](b.type)).sort((a, b) => (a.faction || '').localeCompare(b.faction || '') || a.cost - b.cost);
        const list = bases.map((b) => {
          const it = Gear.item({ id: b.id, tier: s.itemTier });
          const fac = b.faction ? _t(" · только фракция «{0}»", [Factions.get(b.faction).name]) : '';
          return itemCard(it, `${Gear.RARITY_NAMES[it.rarity]}${fac}`);
        }).join('') || EmptyArt.html('chest', _t("Таких вещей нет"));
        const cons = Object.entries(Gear.CONSUMABLES).map(([k, c]) => `
          <div class="card" style="--t:#c9b48a">${itemIcon(k)}<div class="card-body"><span class="item-title">${c.name}</span><span class="item-foot">${c.desc}</span></div></div>`).join('');
        const sets = Object.values(Gear.SETS).map((set) => _t("\n          <div class=\"set\" style=\"--c:{0}\"><b>Набор «{1}»{2}</b>\n            {3}</div>", [set.color, set.name, set.faction ? _t(" (фракция «{0}»)", [Factions.get(set.faction).name]) : '', Object.entries(set.bonuses).map(([n, b]) => _t("<div class=\"off\">{0} шт.: {1}</div>", [n, fmtBonus(b)])).join('')])).join('');
        body = _t("<div class=\"tabs sub\">{0}</div>\n          <p class=\"hint\">Цвет для просмотра (справочно — характеристики вещи растут вместе с цветом):</p>{1}\n          <div class=\"card-list\">{2}</div>\n          <h3>Расходники</h3><div class=\"card-list\">{3}</div>\n          <h3>Наборы</h3>{4}", [FILTERS.map(([k, label]) => `<button type="button" class="${k === s.filter ? 'on' : ''}" data-libfilter="${k}">${label}</button>`).join(''), tierPicker(Tiers.MAX, s.itemTier, 'libtier'), list, cons, sets]);
      } else if (s.tab === 'diary') {
        body = diaryBody();
      } else if (s.tab === 'scrolls') {
        // 1.6.6: свитки пишет Бобёр — из «своего» ресурса (Forge.OWN), за четверть цены свитка в монетах
        const bk = basketOf('library');
        const cards = Forge.SCROLLS.map((k) => {
          const c = Gear.CONSUMABLES[k], stack = alchStack(2, k), fee = Math.round(consPrice(k) * 0.25);
          return shelfCard('library', { key: k, icon: itemIcon(k), title: c.name, sub: `${c.desc} ${_t("Нужно: 2 ресурса — {0} (цвет «{1}» или выше)", [ownNames(k, Hero.tierFor(Profile.level())), Tiers.get(Math.max(1, Hero.tierFor(Profile.level()) - 1)).name])}`,
            price: money(fee), have: consHave(k), color: '#c9b48a' });
        }).join('');
        const lines = Object.entries(bk).map(([k, q]) => ({ key: k, qty: q, label: Gear.CONSUMABLES[k].name, cost: money(Math.round(consPrice(k) * 0.25) * q) }));
        const plan = planOrder(scrollUnits(bk));
        body = `${s.msg ? `<div class="gear-toast">${s.msg}</div>` : ''}<p class="hint">${_t("Бобёр пишет свитки из перьев и ракушек: принесите нужный ресурс и монеты за работу.")}</p><div class="sh-grid">${cards}</div>${basketPanel('library', lines, money(plan.coins), plan.problem)}`;
      } else if (s.tab === 'chess') {
        body = chessBlock(s);
      } else if (s.tab === 'medals') {
        // Полная коллекция медалей переехала на Стену доблести у вашего дома (см. SCREENS.valor) —
        // там же теперь показывается и серия «Удар», и тир-бейджи, открывающиеся по уровню героя.
        // Здесь — только короткая витрина последних трёх и указатель, куда идти за остальным.
        const earned = Profile.medals().slice(-3).reverse();
        body = _t("<p class=\"hint\">Медали копятся на весь аккаунт и дают небольшой, но постоянный бонус характеристик.\n            Полная коллекция — на Стене доблести у вашего дома («Ранец и экипировка» → «Стена доблести»).</p>\n          {0}", [earned.length ? _t("<h3>Последние полученные</h3><div class=\"medal-grid\">{0}</div>", [earned.map((m) => medalTile(m.id, m, Profile.level(), 0, 0)).join('')]) : _t("<p class=\"hint\">Пока ни одной — победите кого-нибудь впервые.</p>")]);
      } else {
        const q = Daily.libraryQuest(Profile.data);
        const qAct = q.claimed ? _t("<span class=\"badge done\">Получено</span>")
          : q.done ? _t("<button type=\"button\" class=\"primary\" data-claim-daily=\"1\">Забрать награду</button>")
          : `<span class="quest-progress">${q.value} / ${q.goal}</span>`;
        // Тренировка у бобра: настоящий бой против самого Бобра-хранителя (см. MapView.startTraining,
        // Game.setupTrainerBeaver) — безопасный и без наград (см. Game.isTraining/grantRewards), с одной
        // подсказкой-баннером в начале (см. beaverTip в game.js).
        const spellKeys = (typeof Balance !== 'undefined') ? Object.keys(Balance.magic.costs) : [];
        const spellName = (k) => (typeof MAGICS !== 'undefined' && MAGICS[k]) ? MAGICS[k].name : k;
        const spellTip = (k) => (typeof MAGICS !== 'undefined' && MAGICS[k]) ? MAGICS[k].tip : '';
        const trainBlock = _t("<h3>Тренировка</h3>\n          <div class=\"cards\">\n            <div class=\"card\" style=\"--t:#c9b48a\"><div class=\"card-body\"><span class=\"item-title\">Обучение с самого начала</span>\n              <span class=\"item-foot\">Бобёр заново проведёт по карте, учебному бою и деревне — шаг за шагом.</span></div>\n              <div class=\"card-act\"><button type=\"button\" class=\"primary\" data-tutorial=\"1\">Пройти обучение заново</button></div></div>\n            <div class=\"card\" style=\"--t:#c9b48a\"><div class=\"card-body\"><span class=\"item-title\">Учебный бой</span>\n              <span class=\"item-foot\">Настоящий бой с безопасным противником и подсказкой от бобра в начале.</span></div>\n              <div class=\"card-act\"><button type=\"button\" data-train-start=\"1\">Начать учебный бой</button></div></div>\n            <div class=\"card\" style=\"--t:#c9b48a\"><div class=\"card-body\"><span class=\"item-title\">Оттачивание мастерства</span>\n              <span class=\"item-foot\">Выберите заклинание — в учебном бою сразу получите камни, чтобы сразу его опробовать.</span></div>\n              <div class=\"card-act\"><button type=\"button\" data-train-spell=\"1\">{0}</button></div></div>\n          </div>\n          {1}", [s.spellPick ? _t("Скрыть список") : _t("Отточить мастерство"), s.spellPick ? `<div class="card-list">${spellKeys.map((k) => `<button type="button" class="itembtn-inline" data-train-pick="${k}" title="${spellTip(k)}">${spellName(k)}</button>`).join('')}</div>` : '']);
        const story = Profile.data.story || { shards: {} };
        const chapters = Story.CHAPTERS.map((ch) => {
          const got = story.shards && story.shards[ch.id], sleeping = ch.final && !Story.finalOpen(story);
          return _t("<div class=\"card story-card {0}\" style=\"--t:{1}\"><span class=\"icon-wrap\">{2}</span>\n            <div class=\"card-body\"><span class=\"item-title\">{3}{4} {5}</span><span class=\"item-foot\">{6}</span>\n              <span class=\"item-foot\">Где: {7}.{8}</span></div>\n            <div class=\"card-act\">{9}</div></div>", [got ? 'is-done' : '', tierColor(ch.tier), MonsterArt.bust((typeof Art !== 'undefined' && ch.final && Art.hasMonster('dragon-ancient')) ? 'dragon-ancient' : ch.species, ch.tier), got ? (typeof Art !== 'undefined' && Art.has('items/shard') ? `<img class="story-shard" src="${Art.url('items/shard')}" alt="✔"> ` : '✔ ') : '', ch.title, tierChip(ch.tier), ch.lore, ch.where, sleeping ? _t(" Спит, пока не собраны 4 осколка.") : '', got ? _t("<span class=\"badge done\">Осколок у вас</span>") : _t("<button type=\"button\" data-story-find=\"{0}\" {1}>На карте</button>", [ch.id, sleeping ? 'disabled' : ''])]);
        }).join('');
        let storyBlock = _t("<h3>Осколки Великого Сердца: {0}/4{1}</h3>\n          <p class=\"hint\">Самые крупные осколки достались стражам — сильнейшим существам своих земель. Стражи втрое крепче обычных и носят корону на карте.</p>\n          <div class=\"card-list\">{2}</div>", [Story.shards(story), Story.finished(story) ? _t(" · Сердцевина у вас — Грань цела!") : '', chapters]);
        const shardCount = Story.shards(story);
        storyBlock = `<section class="library-heart-progress"><img src="art/items/heart.webp" alt=""><div><b>${shardCount} / 4</b><span>${_t("Сюжет: Осколки Великого Сердца")}</span><progress max="4" value="${shardCount}" aria-label="${_t("Сюжет: Осколки Великого Сердца")}"></progress></div></section>` + storyBlock;
        const cyc = Story.cycle(story), newsList = Story.newsAll(story);
        storyBlock += (cyc ? `<p class="hint">${_t("Новый поход: {0}. Стражи крепче, награды больше.", [cyc])}</p>` : '')
          + (newsList.length ? `<h4>${_t("Вести из деревни")}</h4><ul class="story-news-list">${newsList.map((n) => `<li>${n}</li>`).join('')}</ul>` : '')
          + (Story.finished(story) ? `${typeof Art !== 'undefined' && Art.has('items/heart') ? `<img class="heart-pic" src="${Art.url('items/heart')}" alt="">` : ''}<p class="hint"><i>${Story.EPILOGUE}</i></p><button type="button" class="primary" data-story-new="1">${_t("Начать новый поход")}</button>` : '');
        body = _t("<div class=\"npc-row\"><span class=\"npc-portrait\">{0}</span>\n            <div class=\"npc-say\"><b>Бобёр-хранитель</b><p class=\"hint\">{1}</p></div></div>\n          {2}\n          <h3>Поручение дня</h3><div class=\"cards\"><div class=\"card quest-card {3}\">\n            <div class=\"card-body\"><span class=\"item-title\">Дежурный обход</span>\n              <span class=\"item-foot\">Победите в бою, впервые исследуйте достопримечательность или завершите занятие питомца сегодня.</span>\n              <span class=\"item-foot quest-reward\">Награда: {6} и порция каменной пыли</span></div>\n            <div class=\"card-act\">{4}</div></div></div>\n          <p class=\"hint\">Поручение обновляется каждый день, в полночь по вашему времени.</p>\n          {5}", [portrait, s.msg || chainLine('library') || BEAVER_LINES[0], storyBlock, q.claimed ? 'is-done' : '', qAct, trainBlock, money(Daily.libraryCoins(Profile.level()))]);
        body += lessonsBlock(s);
      }
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Библиотека\">{0}{1}\n        <div class=\"screen-body tavern-body\"{2}>{3}</div></div>", [head(_t("Библиотека")), tabs([['npc', _t("Бобёр")], ['beasts', _t("Бестиарий")], ['items', _t("Вещи")], ['medals', _t("Медали")], ['chess', _t("Шахматы")], ['scrolls', _t("Свитки")], ['diary', _t("Дневник")]], s.tab), scene, body]);
    },
    click(b) {
      const s = st.library, d = b.dataset;
      if (d.tab) { s.tab = d.tab; s.msg = ''; return render(); }
      if (d.libfilter) { s.filter = d.libfilter; return render(); }
      if (d.chessNew) {
        if (s.cThink) return;
        Chess.newGame(Profile.data.chess = Chess.clean(Profile.data.chess), +d.chessNew); s.cSel = null; s.cMsg = ''; s.cHint = null; s.cReview = null; s.cPromo = null; Profile.save(); return render();
      }
      if (d.chessHint) {
        const cp = Profile.data.chess = Chess.clean(Profile.data.chess); if (s.cThink) return;
        const h = Chess.hint(cp); if (h) { s.cHint = h; s.cSel = null; Profile.save(); } return render();
      }
      if (d.chessReview) { const g = (Profile.data.chess = Chess.clean(Profile.data.chess)).game; if (g && g.over) { s.cReview = Chess.review(g); s.cPly = 0; } render(); root.querySelector('.ch-scrub')?.scrollIntoView({block:'nearest'}); return; }
      if (d.ply && s.cReview) {
        const g = Profile.data.chess.game;
        if (g?.over) s.cPly = Math.max(0,Math.min(g.moves.length,s.cPly + Number(d.ply)));
        return render();
      }
      if (d.chpromo) {
        const cp = Profile.data.chess = Chess.clean(Profile.data.chess), pr = s.cPromo; if (!pr || s.cThink || !cp.game || cp.game.over) return;
        s.cPromo = null; s.cSel = null; s.cHint = null; s.cMsg = '';
        const r = Chess.playerMove(cp, Chess.sqName(pr.from) + Chess.sqName(pr.to) + d.chpromo); Profile.save(); if (r.ok) chAnim = { mv: Chess.sqName(pr.from) + Chess.sqName(pr.to), t: Date.now() };
        if (r.ok && !cp.game.over) { render(); return chessBob(s); }
        chessAfter(s, cp); Profile.save(); return render();
      }
      if (d.chessUndo) { const cp = Profile.data.chess = Chess.clean(Profile.data.chess); if (!s.cThink && Chess.undo(cp)) { s.cSel = null; s.cHint = null; s.cPromo = null; s.cMsg = ''; Profile.save(); } return render(); }
      if (d.chessResignAsk) { s.cConfirm = true; return render(); }
      if (d.chessResignNo) { s.cConfirm = false; return render(); }
      if (d.chessResign) { s.cConfirm = false; const cp = Profile.data.chess = Chess.clean(Profile.data.chess); if (Chess.resign(cp)) { s.cMsg = ''; chessAfter(s, cp); Profile.save(); } return render(); }
      if (d.chcell !== undefined) {
        const cp = Profile.data.chess = Chess.clean(Profile.data.chess), g = cp.game; if (!g || g.over || s.cThink) return;
        const i = +d.chcell, { s: pos } = Chess.replay(g), legal = Chess.legal(pos);
        if (s.cSel !== undefined && s.cSel !== null && legal.some((m) => m.from === s.cSel && m.to === i)) {
          const m = legal.find((x) => x.from === s.cSel && x.to === i);
          if (m.promo) { s.cPromo = { from: s.cSel, to: i }; return render(); }     // выбор фигуры при превращении
          s.cSel = null; s.cMsg = ''; s.cHint = null;
          const r = Chess.playerMove(cp, Chess.mvStr(m)); Profile.save(); if (r.ok) chAnim = { mv: Chess.mvStr(m), t: Date.now() };
          if (r.ok && !cp.game.over) { render(); return chessBob(s); }
          chessAfter(s, cp); Profile.save(); return render();
        }
        s.cSel = pos.b[i] && Chess.isW(pos.b[i]) && s.cSel !== i && legal.some((m) => m.from === i) ? i : null;
        return render();
      }
      if (d.openLogin) { st.login.msg = ''; return open('login'); }
      if (d.accept || d.claim) return questClick(b, 'library');
      if (d.lesson) { s.lesson = d.lesson; s.lsSel = null; s.lsMsg = ''; Profile.data.lessons = Lessons.clean(Profile.data.lessons); if (!Lessons.open(Profile.data, d.lesson)) return; Lessons.start(Profile.data.lessons, d.lesson); Profile.save(); return render(); }
      if (d.lessonReset) { const lp = Profile.data.lessons = Lessons.clean(Profile.data.lessons); Lessons.start(lp, d.lessonReset); s.lsSel = null; s.lsMsg = ''; Profile.save(); return render(); }
      if (d.lscell !== undefined) {
        const lp = Profile.data.lessons = Lessons.clean(Profile.data.lessons), i = +d.lscell;
        if (!s.lesson) return;
        if (s.lsSel === undefined || s.lsSel === null) s.lsSel = i;
        else if (s.lsSel === i) s.lsSel = null;
        else {
          const r = Lessons.move(lp, s.lesson, s.lsSel, i);
          if (r.ok) {
            s.lsSel = null; s.lsMsg = '';
            if (r.coins) { r.coins = scaled(r.coins); Profile.addCoins(r.coins); s.lsMsg = _t("Приём освоен! Монеты: {0}", [money(r.coins)]); }
            Profile.save();
          } else { s.lsSel = i; s.lsMsg = _t("Так ничего не соберётся — выбери другую пару соседних камней."); }
        }
        return render();
      }
      if (d.libtier) { s.itemTier = Number(d.libtier); return render(); }
      if (d.diaryMake) { s.msg = diaryMake() ? _t("Бобёр вручил путевой дневник.") : _t("Не хватает монет или материалов."); return changed(); }
      if (shelfClick(d)) return;
      if (d.sh === 'pay' && d.shId === 'library') {
        const bk = basketOf('library'), plan = planOrder(scrollUnits(bk));
        if (!basketCount('library') || plan.problem || !takeOrder(plan)) return;
        let n = 0; for (const [k, q] of Object.entries(bk)) { Profile.addConsumable(k, q); n += q; }
        st.library.basket = {};
        s.msg = _t("Готово: {0}", [_nn(n, 'свиток', 'свитка', 'свитков')]);
        return changed();
      }
      if (d.scrollBrew) {
        const k = d.scrollBrew, stack = Forge.SCROLLS.includes(k) && alchStack(2, k), fee = Math.round(consPrice(k) * 0.25);
        if (!stack || Profile.data.coins < fee || !Profile.takeRes(stack.kind, stack.tier, 2)) return;
        Profile.spend(fee); Profile.addConsumable(k, 1);
        s.msg = _t("Готово: {0}", [Gear.CONSUMABLES[k].name]);
        return changed();
      }
      if (d.openBestiary) return open('best');
      if (d.claimDaily) {
        const r = Daily.claimLibrary();
        if (!r) return;
        s.msg = _t("Держи — {0} и порция каменной пыли. {1}", [Tiers.moneyText(r.coins), BEAVER_LINES[1]]);
        return changed();
      }
      if (d.tutorial) { close(); Tutorial.start(true); return; }
      if (d.storyNew) { if (Story.newCycle(Profile.data.story)) { Profile.save(); MapView.reviveBosses(); s.msg = _t("Новый поход начался: стражи вернулись, и они стали крепче."); } return changed(); }
      if (d.storyFind) { close(); MapView.focusBoss(d.storyFind); return; }
      if (d.trainSpell) { s.spellPick = !s.spellPick; return render(); }
      if (d.trainStart) {
        close();
        MapView.startTraining('beaver', 1);
        setBeaverTip({ text: _t("Бобёр советует: подбирайте камни в линию 4+, чтобы получить дополнительный ход!") });
        return;
      }
      if (d.trainPick) {
        const key = d.trainPick, name = (typeof MAGICS !== 'undefined' && MAGICS[key]) ? MAGICS[key].name : key,
          tip = (typeof MAGICS !== 'undefined' && MAGICS[key]) ? MAGICS[key].tip : '';
        close();
        MapView.startTraining('beaver', 1);
        setBeaverTip({ text: _t("Бобёр советует отточить «{0}»: камни уже наготове. {1}", [name, tip]), spellKey: key });
        return;
      }
    },
  };

  /* =============== МАСТЕРСКАЯ ХУДОЖНИКА (Журавль-художник: продажа и вставка рун) =============== */
  const CRANE_LINES = [
    _t("А, заходи. Резец в руке, узор ещё не досох — но на тебя время найдётся."),
    _t("Держи, вставляй смело — гнёзд теперь два, камень такой узор выдержит."),
    _t("Каждая руна — со своим рисунком. Смотри не перепутай, какая куда просится."),
  ];
  const artistWorkshop = {
    html() {
      const s = st.artistWorkshop;
      const portrait = (typeof Art !== 'undefined' && Art.hasNpc('crane-artist'))
        ? Art.npcPortrait('crane-artist')
        : `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#241d15"/>
            <ellipse cx="50" cy="78" rx="26" ry="10" fill="#3a332b"/>
            <path d="M32 78 Q30 46 44 30 Q40 20 46 12 Q52 20 50 30 Q64 44 64 78Z" fill="#e7e2d8"/>
            <path d="M44 30 Q50 34 56 30" stroke="#c9c2b2" stroke-width="1.6" fill="none"/>
            <circle cx="46" cy="24" r="8.5" fill="#f4f1e8"/><circle cx="43.5" cy="22.5" r="1.6" fill="#1c1c1c"/>
            <path d="M46 25 L60 27 L46 29Z" fill="#c9573c"/>
            <rect x="34" y="52" width="24" height="22" rx="2" fill="#8a6a42" opacity=".9"/>
            <path d="M38 56 L48 62 M52 58 L44 66" stroke="#e3c98a" stroke-width="1.6"/></svg>`;
      const scene = (typeof Art !== 'undefined' && Art.hasScene('artistWorkshop'))
        ? ` style="background-image:linear-gradient(180deg, rgba(20,16,10,.7), rgba(20,16,10,.88)), url('${Art.sceneUrl('artistWorkshop')}');background-size:cover;background-position:center"` : '';
      const runes = Runes.SHOP.map((id) => {
        const r = Runes.CATALOG[id], price = runePrice();
        return _t("<div class=\"card\" style=\"--t:{0}\"><span class=\"icon-wrap\">{1}</span>\n          <div class=\"card-body\"><span class=\"item-title\">{2}</span><span class=\"item-foot\">{3}</span><span class=\"item-foot\">Цена: {4} · в запасе: {5}</span></div>\n          <div class=\"card-act\"><button type=\"button\" data-buy-rune=\"{6}\" {7}>Купить</button></div></div>", [r.color, Runes.icon(id), r.name, Runes.descAt(id, runeRank()), money(price), Profile.rune(id), id, Profile.data.coins >= price ? '' : 'disabled'])
          .replace('class="card"', 'class="card artist-rune" data-rune-state="' + (Profile.data.coins >= price ? 'ready' : 'coin') + '"')
          .replace('<div class="card-act">', '<div class="artist-rune-effect">' + uiStatIcon(r.stat) + '<b>' + Runes.descAt(id, runeRank()) + '</b><small>' + (id === 'rune-might' ? _t("Только одноручное оружие") : _t("Любая вещь с местом для руны")) + '</small></div><div class="card-act">');
      }).join('');
      const PS = Profile.stones(), punchPrice = Stones.punchPrice(Hero.tierFor(Profile.level()));
      const punchCard = _t("<div class=\"card\" style=\"--t:#c9b48a\"><div class=\"card-body\"><span class=\"item-title\">Пробойник</span><span class=\"item-foot\">Одно гнездо под самоцвет. Цена: {0} · в запасе: {1}</span></div>\n          <div class=\"card-act\"><button type=\"button\" data-buy-punch=\"1\" {2}>Купить</button></div></div>", [money(punchPrice), PS.punch, Profile.data.coins >= punchPrice ? '' : 'disabled data-why=\"coin\"']);
      const punchCardArt = Art.has('ui/punch') ? punchCard.replace('<div class="card-body">', `<span class="icon-wrap"><img class="rune-img" src="${Art.url('ui/punch')}" alt=""></span><div class="card-body">`) : punchCard;
      const fuseFee = runePrice(), haveM = Profile.rune('rune-might'), canFuse = haveM >= 2 && Profile.data.coins >= fuseFee;
      const fuseCard = _t("<div class=\"card\" style=\"--t:{0}\"><span class=\"icon-wrap\">{1}</span><div class=\"card-body\"><span class=\"item-title\">Двойная руна мощи</span><span class=\"item-foot\">Две руны мощи сплавляются в одну: в двуручное оружие, вдвое сильнее. Цена: {2} · рун мощи: {3} · двойных в запасе: {4}</span></div>\n          <div class=\"card-act\"><button type=\"button\" data-fuse=\"1\" {5}>Сплавить</button></div></div>", [Runes.CATALOG['rune-might2'].color, Runes.icon('rune-might2'), money(fuseFee), haveM, Profile.rune('rune-might2'), canFuse ? '' : 'disabled']);
      const cutDone = !!Profile.data.cutterDone, cutN = Stones.seenCount(PS);
      const cutChips = '<span class="artist-collection">' + Array.from({ length: Stones.COLORS }, (_, i) => `<span class="artist-stone" data-seen="${!!PS.seen[i + 1]}" style="--stone:${Stones.HEX[i]}">${jewStoneArt(i + 1)}<small>${PS.seen[i + 1] ? Stones.name(i + 1) : '?'}</small></span>`).join('') + '</span>';
      const cutCard = _t("<div class=\"card\" style=\"--t:#e2c05b\"><div class=\"card-body\"><span class=\"item-title\">Огранщик: коллекция камней</span><span class=\"item-foot\">Побывайте в руках у всех десяти самоцветов стражей и скорпионов. Награда: право на третье гнездо под самоцвет в каждой вещи, 3 пробойника и эликсир «Стойкость». Собрано: {0}/{1}</span><span class=\"item-foot\">{2}</span></div>\n          <div class=\"card-act\">{3}</div></div>", [cutN, Stones.COLORS, cutChips, cutDone ? _t("Получено") : `<button type="button" data-cutter="1" ${cutN >= Stones.COLORS ? '' : 'disabled'}>${_t("Забрать награду")}</button>`]);
      const body = _t("<div class=\"npc-row\"><span class=\"npc-portrait\">{0}</span>\n          <div class=\"npc-say\"><b>Журавль-художник</b><p class=\"hint\">{1}</p></div></div>\n        <h3>Руны</h3><p class=\"hint\">Журавль рисует руну под ваш цвет: чем выше уровень, тем она сильнее. На вещь наносится до двух рун (кнопка «i» на карточке), старую руну можно обновить до нового уровня.</p>\n        <div class=\"card-list\">{2}{5}</div>\n        <h3>Пробойник</h3><p class=\"hint\">Пробойник пробивает в вещи гнездо под самоцвет, а смола крепит в нём камень. Самоцветы роняют стражи подземелья и скорпионы.</p>\n        <div class=\"card-list\">{3}</div>\n        <h3>Огранщик</h3><div class=\"card-list\">{4}</div>", [portrait, s.msg || CRANE_LINES[0], runes, punchCardArt, cutCard, fuseCard]);
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Мастерская художника\">{0}\n        <div class=\"screen-body tavern-body\"{1}>{2}</div></div>", [head(_t("Мастерская художника")), scene, body]);
    },
    click(b) {
      const s = st.artistWorkshop, d = b.dataset;
      if (d.cutter) {
        if (Profile.data.cutterDone || Stones.seenCount(Profile.stones()) < Stones.COLORS) return;
        Profile.data.cutterDone = true; Profile.data.thirdGem = true; Profile.stones().punch += 3; Profile.grantEndure('cutter'); Profile.save();
        s.msg = _t("Коллекция собрана! Теперь в вещах можно пробить третье гнездо. Три пробойника и эликсир «Стойкость» — ваши.");
        return changed();
      }
      if (d.buyPunch) {
        if (!Profile.buyPunch(Hero.tierFor(Profile.level()))) return;
        s.msg = _t("Пробойник куплен. Теперь пробейте гнездо в вещи — в её карточке (кнопка «i»).");
        return changed();
      }
      if (d.fuse) {
        const r = Profile.fuseRunes(runePrice());
        if (!r) return;
        s.msg = _t("Сплавлено: {0}. {1}", [Runes.CATALOG['rune-might2'].name, CRANE_LINES[1]]);
        return changed();
      }
      if (d.buyRune) {
        const price = runePrice();
        if (!Profile.spend(price)) return;
        Profile.addRune(d.buyRune);
        s.msg = _t("Куплено: {0}. {1}", [Runes.CATALOG[d.buyRune].name, CRANE_LINES[1]]);
        return changed();
      }
    },
  };

  /* =============== О РАЗРАБОТЧИКАХ =============== */
  /* Стена доблести (у дома): вся коллекция медалей — за первую победу над каждым видом, за вехи линий
     из 5 камней и за добивания Ударом (js/medals.js) — со значками, открывающимися по тиру не раньше,
     чем герой достигнет нужного уровня (Medals.tierUnlockLevel), и подсказкой прогресса при наведении
     (см. medalTile выше — тот же рендер, что раньше стоял во вкладке «Медали» Библиотеки). */
  const valor = {
    html() {
      if (earlyGame()) return lockedModal(_t("Стена доблести"), _t("Здесь будут медали и титулы. Первые медали придут сами — после боя вы увидите, за что. Сама стена откроется через {0 победу|победы|побед}.", [earlyLeft()]));
      const level = Profile.level(), earned = Profile.medals();
      const earnedById = new Map();
      for (const m of earned) if (!earnedById.has(m.id)) earnedById.set(m.id, m);
      const earnedFor = (id) => earnedById.get(id) || null;
      const killTiles = Bestiary.ORDER.map((id) => {
        const mid = Medals.killMedalId(id);
        const rec = Profile.data.bestiary[id];
        return medalTile(mid, earnedFor(mid), level, Math.min(1, (rec && rec.wins) || 0), 1);
      });
      // 2.4.5: медали за виды разложены по полкам семейств: свой заголовок-полка и счётчик «получено / всего»
      const famGroups = [];
      Bestiary.ORDER.forEach((id, i) => {
        const f = (Bestiary.MONSTERS[id] && Bestiary.MONSTERS[id].family) || _t("Прочие");
        let g = famGroups.find((x) => x.f === f); if (!g) famGroups.push(g = { f, tiles: [], got: 0 });
        g.tiles.push(killTiles[i]); if (earnedFor(Medals.killMedalId(id))) g.got++;
      });
      const killByFamily = famGroups.map((g) => `</div><h3 class="fam">${g.f} (${g.got} / ${g.tiles.length})</h3><div class="medal-grid">${g.tiles.join('')}`).join('');
      const streakTiles = Medals.STREAK_MILESTONES.map((n) => {
        const mid = Medals.streakMedalId(n);
        return medalTile(mid, earnedFor(mid), level, Math.min(n, Profile.data.medals.fiveStreaks), n);
      });
      const strikeTiles = Medals.STRIKE_MILESTONES.map((n) => {
        const mid = Medals.strikeMedalId(n);
        return medalTile(mid, earnedFor(mid), level, Math.min(n, Profile.strikeKills()), n);
      });
      const shotTiles = Medals.SHOT_MILESTONES.map((n) => {
        const mid = Medals.shotMedalId(n);
        return medalTile(mid, earnedFor(mid), level, Math.min(n, Profile.shotKills()), n);
      });
      // 1.6.2: строка про комплект раздела: награда за все медали раздела
      const groupLine = (key) => {
        const g = Medals.GROUPS[key], pr = Medals.groupProgress(key, earned), done = Medals.groupDone(key, earned);
        const bonus = Object.entries(g.bonus).map(([k, v]) => `+${v} ${Gear.STAT_NAMES[k] || k}`).join(', ');
        return `<p class="hint group-line ${done ? 'done' : ''}">${done ? '✓ ' : ''}${_t("Комплект «{0}»: {1}", [g.name, bonus])} — ${done ? (key === 'style' && pr.done < pr.total ? _t("награда сохранена по прежним правилам") : _t("собран")) : _t("осталось {0}", [pr.total - pr.done])}</p><p class="hint group-perk ${done ? 'done' : ''}">${Medals.PERKS[key] ? _t("Умение «{0}»: {1}. Реликвия: {2}", [Medals.PERKS[key].name, Medals.PERKS[key].desc, Gear.item({ id: Medals.relicId(key), tier: 1 }).name]) : _t("Реликвия: {0}", [Gear.item({ id: Medals.relicId(key), tier: 1 }).name])}</p>`;
      };
      const nearList = Medals.nearest(Profile.data, 3);
      const nearBlock = nearList.length ? `<h3>${_t("Ближайшие медали")}</h3><ul class="medal-near">${nearList.map((e) => `<li>${e.text} <progress value="${e.cur}" max="${e.need}"></progress> <small>${e.cur} / ${e.need}</small></li>`).join('')}</ul>` : '';
      const favLine = Profile.favMedals().length ? `<p class="hint">${_t("Избранные медали (видны рядом с именем героя): {0}", [Profile.favMedals().map((id) => Medals.nameFor(id)).join(', ')])}</p>` : `<p class="hint">${_t("Нажмите на полученную медаль и выберите «В избранное» — до трёх значков будут стоять рядом с именем героя.")}</p>`;
      const styleTiles = Medals.STYLE_ORDER.map((k) => {
        const mid = Medals.styleMedalId(k);
        const need = k === 'tactician' ? 5 : Medals.STYLE[k].need, got = earnedFor(mid);
        const progress = got ? need : k === 'tactician' ? Medals.tacticianCount(Profile.data.medals) : (Profile.data.medals.styleProgress?.[k]?.length || 0);
        return medalTile(mid, got, level, progress, need);
      });
      const collRows = Medals.collections().map((c) => {
        const n = Medals.collectionProgress(c, earned), done = n === c.species.length;
        return `<div class="coll-row ${done ? 'done' : ''}"><b>${c.family}</b> <span>${n} / ${c.species.length}</span> <small>${done ? '✓ ' : ''}${_t("+{0}% урона по семейству", [c.pct])}</small></div>`;
      }).join('');
      const dailyTiles = Medals.DAILY_MILESTONES.map((n) => { const mid = Medals.dailyMedalId(n); return medalTile(mid, earnedFor(mid), level, Math.min(n, Profile.dailyStreak()), n); });
      const spellTiles = Medals.SPELL_MILESTONES.map((n) => { const mid = Medals.spellMedalId(n); return medalTile(mid, earnedFor(mid), level, Math.min(n, Profile.spellWins()), n); });
      const drunkTiles = Medals.DRUNK_MILESTONES.map((n) => { const mid = Medals.drunkMedalId(n); return medalTile(mid, earnedFor(mid), level, Math.min(n, Profile.elixirsDrunk()), n); });
      const masterBlock = Medals.MASTER_ORDER.map((k) => {
        const M = Medals.MASTER[k], tiles = M.ms.map((n) => { const mid = Medals.masterMedalId(k, n); return medalTile(mid, earnedFor(mid), level, Math.min(n, Profile.masterCount(k)), n); }).join('');
        const done = M.ms.filter((n) => earnedFor(Medals.masterMedalId(k, n))).length;
        return `<h3>${M.name} (${done} / ${M.ms.length})</h3><div class="medal-grid">${tiles}</div>`;
      }).join('');
      const secretTiles = Medals.SECRET_ORDER.map((k) => { const mid = Medals.secretMedalId(k); return medalTile(mid, earnedFor(mid), level, 0, 1); });
      const worldTiles = Medals.WORLD_ORDER.map((k) => {
        const mid = Medals.worldMedalId(k), w = Profile.worldStats();
        return medalTile(mid, earnedFor(mid), level, k === 'visit' ? Object.keys(w.visited).length : k === 'caches' ? w.caches : k === 'altars' ? w.altars : 0, k === 'visit' ? 12 : k === 'caches' ? 10 : k === 'altars' ? 5 : 4);
      });
      const body = _t("<p class=\"hint\">Все ваши медали — постоянные бонусы характеристик за первую победу над видом,\n          за вехи линий из 5 камней и за добивания заклинанием Удар. Нажмите на значок — увидите, за что дают медаль, и прогресс;\n          цветной тир-бейдж открывается, когда герой достигает нужного уровня.</p>\n        <h3>За первую победу ({0} / {1})</h3>{15}\n        <div class=\"medal-grid\">{2}</div>\n        <h3>За линии из 5 камней ({3} / {4})</h3>{16}\n        <p class=\"hint\">Собрано всего: {5}</p>\n        <div class=\"medal-grid\">{6}</div>\n        <h3>За добивания Ударом ({7} / {8})</h3>{17}\n        <p class=\"hint\">Добито Ударом всего: {9}</p>\n        <div class=\"medal-grid\">{10}</div>\n        <h3>Меткий стрелок ({11} / {12})</h3>{18}\n        <p class=\"hint\">Добито болтом или стрелой всего: {13}</p>\n        <div class=\"medal-grid\">{14}</div>\n        <h3>Стиль боя ({19} / {20})</h3>{21}\n        <p class=\"hint\">Выдаются один раз, за победу над обычным существом.</p>\n        <div class=\"medal-grid\">{22}</div>\n        <h3>Мир ({23} / {24})</h3>{25}\n        <div class=\"medal-grid\">{26}</div>\n        <h3>Испытание дня ({32} / {33})</h3>{34}\n        <p class=\"hint\">Победа в «Испытании дня» каждый день подряд. Серия сейчас: {35}</p>\n        <div class=\"medal-grid\">{36}</div>\n        <h3>Тайны ({28} / {29})</h3>{30}\n        <p class=\"hint\">Скрытые медали: условия не показываются.</p>\n        <div class=\"medal-grid\">{31}</div>\n        <h3>Коллекции семейств</h3>\n        <p class=\"hint\">Победите всех существ семейства — получите бонус к урону по нему.</p>\n        <div class=\"coll-list\">{27}</div>", [killTiles.filter((_, i) => earnedFor(Medals.killMedalId(Bestiary.ORDER[i]))).length, Bestiary.ORDER.length, killByFamily, earned.filter((m) => m.id.startsWith('streak:')).length, Medals.STREAK_MILESTONES.length, Profile.data.medals.fiveStreaks, streakTiles.join(''), earned.filter((m) => m.id.startsWith('strike:')).length, Medals.STRIKE_MILESTONES.length, Profile.strikeKills(), strikeTiles.join(''), earned.filter((m) => m.id.startsWith('shot:')).length, Medals.SHOT_MILESTONES.length, Profile.shotKills(), shotTiles.join(''), groupLine('kill'), groupLine('streak'), groupLine('strike'), groupLine('shot'), earned.filter((m) => m.id.startsWith('style:')).length, Medals.STYLE_ORDER.length, groupLine('style'), styleTiles.join(''), earned.filter((m) => m.id.startsWith('world:')).length, Medals.WORLD_ORDER.length, groupLine('world'), worldTiles.join(''), collRows, earned.filter((m) => m.id.startsWith('secret:')).length, Medals.SECRET_ORDER.length, groupLine('secret'), secretTiles.join(''), earned.filter((m) => m.id.startsWith('daily:')).length, Medals.DAILY_MILESTONES.length, groupLine('daily'), Profile.dailyStreak(), dailyTiles.join('')])
        + `<h3>${_t("Чародей: заклинания в победных боях ({0} / {1})", [earned.filter((m) => m.id.startsWith('spell:')).length, Medals.SPELL_MILESTONES.length])}</h3><p class="hint">${_t("Считаются все заклинания, применённые в боях, которые вы выиграли.")}</p><div class="medal-grid">${spellTiles.join('')}</div><h3>${_t("Выпито эликсиров ({0} / {1})", [earned.filter((m) => m.id.startsWith('drunk:')).length, Medals.DRUNK_MILESTONES.length])}</h3>${groupLine('elixir')}<p class="hint">${_t("Выпито в боях всего: {0}", [Profile.elixirsDrunk()])}</p><div class="medal-grid">${drunkTiles.join('')}</div>${masterBlock}`;
      const gd = giftsState(), giftTiles = Gifts.ITEMS.filter((it) => Gifts.owns(gd, it.id)).map((it) => {
        const note = gd.note[it.id] ? Gifts.BY_NOTE[gd.note[it.id]].text() : '';
        return `<span class="gift-tile" title="${it.name()}${note ? ' — ' + note : ''}">${giftIc(it)}</span>`;
      }).join('');
      const giftsSection = `<h3>${_t("Подарки ({0} / {1})", [giftTiles ? Object.keys(gd.own).length : 0, Gifts.ITEMS.length])}</h3><p class="hint">${_t("Коллекционные — силу не дают. Покупаются в Почте, во вкладке «Подарки».")}</p><div class="gift-row">${giftTiles || `<p class="hint">${_t("Пока ни одного.")}</p>`}</div>`;
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Стена доблести\">{0}\n        <div class=\"screen-body tavern-body\">{1}</div></div>", [head(_t("Стена доблести")), nearBlock + favLine + body + giftsSection]);
    },
    click(b) {
      const d = b.dataset, v = st.valor;
      if (d.vs) { v.size = d.vs; try { localStorage.setItem('wip-valor-size', d.vs); } catch (e) { /* без хранилища */ } return valorView(); }
      if (d.vi !== undefined) { v.info = !v.info; return valorView(); }
      if (d.vf) { v.filter = d.vf; return render(); }
      if (d.vsh !== undefined) { v.open[d.vsh] = !(d.vsh in v.open ? v.open[d.vsh] : d.vopen === '1'); return render(); }
    },
  };

  /* 2.4.5: Стена доблести — «витрина»: каменная стена, медали в нишах, полки с табличками семейств и разделов.
     Верх: «Избранные» (до трёх крупных ниш) и «Ближайшие» с кольцами прогресса; фильтр «Все / Получено / Почти / Закрыто» и поиск.
     Разметку собирает valorDecorate из того, что уже нарисовал valor.html (плитки, заголовки разделов). */
  function valorDecorate() {
    const body = root.querySelector('.screen-body');
    if (!body || body.dataset.dec) return;
    body.dataset.dec = '1'; body.classList.add('valor-wall');
    const v = st.valor, plain = (h) => h.textContent.replace(/\s*\(\d+\s*\/\s*\d+\)\s*$/, '').trim();
    body.querySelectorAll('.medal-round').forEach((el) => {
      const n = document.createElement('span'); n.className = 'niche' + (el.classList.contains('got') ? ' on' : '');
      // медали за виды: вместо круглого значка — сам зверь (рисунок с карты) стоит в нише; цвет ступени — тонкой чертой снизу
      const sp = Medals.killSpecies(el.dataset.medal);
      const bk = typeof Art !== 'undefined' && sp ? ['map/mob-' + sp, 'monsters/' + sp].find((k) => Art.has(k)) : null;
      if (bk) { el.classList.add('beast'); el.innerHTML = `<img src="${Art.url(bk)}" alt="" draggable="false">`; }
      el.replaceWith(n); n.appendChild(el);
    });
    body.querySelectorAll(':scope > p.hint').forEach((e) => { if (/^(Избранные медали|Favou?rite medals)/.test(e.textContent.trim())) e.remove(); });   // заменено блоком «Избранные»
    const kids = [...body.children], nearTitle = _t("Ближайшие медали");
    let cur2 = null; const keep = [];
    for (const k of kids) {
      if (k.tagName === 'H3') {
        if (k.textContent.trim() === nearTitle) { cur2 = { drop: true }; k.remove(); continue; }
        cur2 = { title: plain(k), fam: k.classList.contains('fam'), items: [] }; keep.push(cur2); k.remove();
      } else if (cur2) { if (!cur2.drop) cur2.items.push(k); else if (/medal-near/.test(k.className)) k.remove(); }
    }
    for (const sh of keep) {
      if (!sh.title) continue;
      const sec = document.createElement('section'); sec.className = 'shelf' + (sh.fam ? ' fam' : '');
      const tiles = sh.items.flatMap((it) => [...it.querySelectorAll('.niche')]), total = tiles.length, got = tiles.filter((t) => t.classList.contains('on')).length;
      const open = sh.title in v.open ? v.open[sh.title] : (total === 0 || got > 0 || !sh.fam);
      sec.dataset.title = sh.title;
      const bodyEl = document.createElement('div'); bodyEl.className = 'shelf-body'; bodyEl.hidden = !open;
      sh.items.forEach((it) => bodyEl.appendChild(it));
      const plank = document.createElement('button'); plank.type = 'button'; plank.className = 'plank'; plank.dataset.vsh = sh.title; plank.dataset.vopen = open ? '1' : '0';
      plank.setAttribute('aria-expanded', String(open));
      plank.title = sh.title; plank.innerHTML = `<span class="pl-t">${sh.title}</span>${total ? `<span class="pl-n">${got} / ${total}</span>` : ''}<span class="pl-c">${open ? '▾' : '▸'}</span>`;
      sec.append(bodyEl, plank); body.appendChild(sec);
    }
    const favs = Profile.favMedals(), slots = [];
    for (let i = 0; i < 3; i++) {
      const src = favs[i] && body.querySelector('.medal-round[data-medal="' + favs[i] + '"]');
      slots.push(`<span class="niche big${src ? ' on' : ''}">${src ? src.outerHTML : ''}</span>`);
    }
    const near = Medals.nearest(Profile.data, 3).map((e) => `<li><span class="ring" style="--p:${Math.min(100, Math.round(e.cur / e.need * 100))}"><b>${e.cur}/${e.need}</b></span><span class="nt">${e.text}</span></li>`).join('');
    const top = document.createElement('section'); top.className = 'vtop';
    top.innerHTML = `<div class="vfav"><h4>${_t("Избранные")}</h4><div class="vfav-row">${slots.join('')}</div></div>${near ? `<div class="vnear"><h4>${_t("Ближайшие")}</h4><ul>${near}</ul></div>` : ''}`;
    const bar = document.createElement('div'); bar.className = 'vbar';
    bar.innerHTML = [['all', _t("Все")], ['got', _t("Получено")], ['near', _t("Почти")], ['closed', _t("Закрыто")]].map(([k, n]) => `<button type="button" class="${v.filter === k ? 'on' : ''}" data-vf="${k}">${n}</button>`).join('') + `<span class="vsz" role="group" aria-label="${_t("Размер")}">${[['s', 'S'], ['m', 'M'], ['l', 'L']].map(([k, n]) => `<button type="button" data-vs="${k}" aria-label="${_t("Размер")} ${n}">${n}</button>`).join('')}<button type="button" data-vi title="${_t("Справка")}" aria-label="${_t("Справка")}">ⓘ</button></span><input type="search" data-vq value="${v.q.replace(/"/g, '&quot;')}" placeholder="${_t("Поиск медали")}" aria-label="${_t("Поиск медали")}">`;
    const tip = body.querySelector('.tipbox');
    body.insertBefore(bar, body.firstChild); body.insertBefore(top, bar);
    if (tip) body.insertBefore(tip, body.firstChild);
    valorView();
    valorFilter();
    valorFitPlanks();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(valorFitPlanks);
  }
  // подпись на плите вписывается в табличку: шрифт уменьшается, пока текст не перестанет обрезаться
  function valorFitPlanks() {
    const body = root && root.querySelector('.screen-body.valor-wall'); if (!body) return;
    // Batch reads and writes to avoid a full layout per shelf.
    const labels = [...body.querySelectorAll('.plank .pl-t')];
    for (const t of labels) { t.style.fontSize = ''; t.style.overflowWrap = 'anywhere'; }
    let pending = labels.map(t => ({t, px:parseFloat(getComputedStyle(t).fontSize) || 12}));
    for (let i=0; i<40 && pending.length; i++) {
      pending = pending.filter(({t, px}) => px > 5 &&
        (t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1));
      for (const label of pending) {
        label.px -= 0.5;
        label.t.style.fontSize = label.px + 'px';
      }
    }
  }
  window.addEventListener('resize', () => { if (cur === 'valor') valorFitPlanks(); });
  // размер ниш и справка: переключаются на месте, без перерисовки экрана (прокрутка не сбивается)
  function valorView() {
    const body = root && root.querySelector('.screen-body.valor-wall'); if (!body) return;
    const v = st.valor;
    body.classList.remove('sz-s', 'sz-m', 'sz-l'); body.classList.add('sz-' + v.size); body.classList.toggle('no-info', !v.info);
    body.querySelectorAll('[data-vs]').forEach((x) => x.classList.toggle('on', x.dataset.vs === v.size));
    const i = body.querySelector('[data-vi]'); if (i) i.classList.toggle('on', v.info);
  }
  // фильтр и поиск: прячут ниши и пустые полки (при активном фильтре полки раскрываются)
  function valorFilter() {
    const body = root && root.querySelector('.screen-body.valor-wall'); if (!body) return;
    const v = st.valor, q = v.q.trim().toLowerCase(), active = v.filter !== 'all' || !!q;
    body.querySelectorAll('.shelf').forEach((sec) => {
      let vis = 0;
      sec.querySelectorAll('.niche').forEach((n) => {
        const r = n.querySelector('.medal-round'); if (!r) return;
        const got = r.classList.contains('got'), pr = Number(r.dataset.prog) || 0, need = Number(r.dataset.need) || 1, near = !got && pr / need >= 0.5;
        const kind = got ? 'got' : near ? 'near' : 'closed';
        const ok = (v.filter === 'all' || v.filter === kind) && (!q || (r.dataset.tip || '').toLowerCase().includes(q));
        n.hidden = !ok; if (ok) vis++;
      });
      sec.hidden = active && !vis;
      if (active && vis) sec.querySelector('.shelf-body').hidden = false;
    });
  }

  const CHECKLIST_URL = 'https://claude.ai/artifact/QhG7ptvQJyXqygJj1Jh1RP';
    const withChecklist = (h) => h.replace('</ul>', () => '</ul>' + thanksHtml()).replace('<div class="test-x10">', '<div class="test-x10"><p class="hint"><a href="' + CHECKLIST_URL + '" target="_blank" rel="noopener">' + _t("Чек-лист проверки графики на телефоне и компьютере ↗") + '</a></p>');
// 1.8.9: благодарности помощникам; список пополняется вручную (сюда добавляют имена)
  const THANKS = ["Антонов Максим", "Сошнин Максим", "Сошнина Елена"];
  const thanksHtml = () => `<p class="hint">${_t("Благодарим за помощь в тестировании игры:")}</p><ul class="credits-list">${THANKS.map((n) => `<li>${String(n).replace(/</g, '&lt;')}</li>`).join('')}</ul>`;
  // Код нужен только для включения: выключение тестового режима всегда доступно без него.
  // Это ограничение интерфейса, а не защита от изменения открытого JavaScript и локальных сохранений.
  const testCodeMatches = (value) => value.trim().toLocaleLowerCase('ru-RU') === 'аякс';
  const requestTestCode = (kind) => {
    const code = window.prompt(_t("Чтобы включить тестовый режим, введите код:"));
    if (code === null) return; // пользователь отменил ввод
    if (!testCodeMatches(code)) {
      window.alert(_t("Неверный код. Попробуйте ещё раз."));
      return;
    }
    applyTestToggle(kind, true);
  };
  const applyTestToggle = (kind, enabled) => {
    if (kind === 'spells') {
      Profile.data.testAllSpells = enabled;
      Profile.save();
      if (typeof renderMagic === 'function') try { renderMagic(); } catch (e) { /* вне боя поля ещё нет */ }
    } else if (kind === 'x10') {
      if (typeof inBattle !== 'undefined' && inBattle && typeof over !== 'undefined' && !over) return;
      Profile.data.testX10 = enabled;
      Profile.save();
      if (typeof applyLevel === 'function') applyLevel();
      if (typeof onGearChanged === 'function') onGearChanged();
    }
    changed();
  };
const credits = {
    html() {
      return withChecklist(_t("<div class=\"modal\" role=\"dialog\" aria-label=\"О разработчиках\">{0}\n        <div class=\"screen-body credits-body\">\n          <p class=\"hint\">Игру создали:</p>\n          <ul class=\"credits-list\">\n            <li>Воробьев Александр Сергеевич</li>\n            <li>Никифоренко Екатерина Эдуардовна</li>\n          </ul>\n          <p class=\"hint\">© 2026 Воробьев Александр Сергеевич, Никифоренко Екатерина Эдуардовна. Все права защищены.</p>\n          <div class=\"test-x10\">\n            <label class=\"switch\"><button type=\"button\" role=\"switch\" aria-checked=\"{1}\" data-testx10=\"1\" class=\"{2}\"><i></i></button>\n              <span><b>Тест: характеристики героя ×10</b> — {3}</span></label>\n            <label class=\"switch\"><button type=\"button\" role=\"switch\" aria-checked=\"{4}\" data-testspells=\"1\" class=\"{5}\"><i></i></button>\n              <span><b>Тест: все виды магии открыты</b> — {6}</span></label>\n            {7}\n            <p class=\"hint\">Награды за победы в этом режиме выдаются как обычно — удобно проверять добычу. Для проверки сильных персонажей: Сила, Здоровье, Броня и остальные характеристики, ХП и урон вашего героя умножаются на 10 (проценты упираются в обычные потолки). Не забудьте выключить.</p>\n          </div>\n          <div class=\"arena-act\"><a class=\"primary\" href=\"/online/arena.html\" target=\"_blank\" rel=\"noopener noreferrer\">Бой на арене</a></div>\n          <p class=\"hint\">Сетевой бой идёт на ваших персонажах без рейтинга и наград.</p>\n        </div></div>", [head(_t("О разработчиках")), Profile.data.testX10 ? 'true' : 'false', Profile.data.testX10 ? 'on' : '', Profile.data.testX10 ? _t("включено") : _t("выключено"), Profile.data.testAllSpells ? 'true' : 'false', Profile.data.testAllSpells ? 'on' : '', Profile.data.testAllSpells ? _t("включено") : _t("выключено"), typeof inBattle !== 'undefined' && inBattle && typeof over !== 'undefined' && !over ? _t("<p class=\"hint warn\">Во время боя переключать нельзя.</p>") : '']));
    },
    click(b) {
      if (b.dataset.testspells) {   // 1.3.8: тест — все виды магии открыты
        if (!Profile.data.testAllSpells) return requestTestCode('spells');
        return applyTestToggle('spells', false);
      }
      if (!b.dataset.testx10) return;
      if (typeof inBattle !== 'undefined' && inBattle && typeof over !== 'undefined' && !over) return;   // посреди боя — нельзя
      if (!Profile.data.testX10) return requestTestCode('x10');
      applyTestToggle('x10', false);
    },
  };


  /* =============== ПИТОМНИК (1.3.0): платный уход за питомцем =============== */
  const NPC_SVG = (fur, eye) => `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#241d15"/><ellipse cx="50" cy="62" rx="30" ry="28" fill="${fur}"/><circle cx="40" cy="55" r="4" fill="${eye}"/><circle cx="60" cy="55" r="4" fill="${eye}"/></svg>`;
  const npcPortrait = (id, fur, eye) => (typeof Art !== 'undefined' && Art.hasNpc(id)) ? Art.npcPortrait(id) : NPC_SVG(fur, eye);
  const sceneStyle = (id) => (typeof Art !== 'undefined' && Art.hasScene(id))
    ? ` style="background-image:linear-gradient(180deg, rgba(20,16,10,.7), rgba(20,16,10,.88)), url('${Art.sceneUrl(id)}');background-size:cover;background-position:center"` : '';
  // 1.8.8: дневник питомца под карточкой питомца
  function diaryHtml(pet) {
    if (!pet) return '';
    const list = Profile.petDiaryTick().slice(-6).reverse();
    const rows = list.length ? list.map((e) => `<li><span class="pet-diary-date">${Chron.dateStr(e.t)}</span><span class="pet-diary-entry">${escText(e.s)}</span></li>`).join('') : `<li class="pet-diary-empty">${_t("Пока записей нет: питомец расскажет, чем занимался, когда вы вернётесь.")}</li>`;
    return `<section class="pet-diary"><h3>${_t("Дневник питомца")}</h3><ul class="jr-list">${rows}</ul></section>`;
  }
  const kennel = {
    html() {
      const s = st.kennel, pet = Profile.pet();
      const ch = Profile.petChoice(), home = Profile.homePet(), tamed = Profile.tamedPet(), inc = Profile.incubator(), eggs = Profile.eggs(), ht = Hero.tierFor(Profile.level());
      const petArt = (p) => (typeof Art !== 'undefined' && Art.has('pets/' + p.speciesId)) ? `<img src="${Art.url('pets/' + p.speciesId)}" alt="">` : MonsterArt.bust(Pets.donorOf(p.speciesId), p.tier);
      const choose = _t("<h3>Кто идёт в бой</h3><div class=\"tabs\">\n          {0}\n          {1}\n          <button type=\"button\" class=\"{2}\" data-k-choose=\"none\">Оставить дома</button></div>", [home ? `<button type="button" class="${ch === 'home' ? 'on' : ''}" data-k-choose="home">${Pets.petDisplayName(home.speciesId)}</button>` : '', tamed ? `<button type="button" class="${ch === 'tamed' ? 'on' : ''}" data-k-choose="tamed">${Pets.petDisplayName(tamed.speciesId)}</button>` : '', ch === 'none' ? 'on' : '']);
      const eggKinds = Object.keys(Pets.EGGS).filter((k) => eggs[k] > 0);
      const hatch = (inc || eggKinds.length) ? _t("<h3>Инкубатор</h3><div class=\"card-list\">\n          {0}\n          {1}</div>", [inc ? _t("<div class=\"card\" style=\"--t:#e0b050\"><div class=\"card-body\"><span class=\"item-title\">{0}</span><span class=\"item-foot\">{1}</span></div>\n            <div class=\"card-act\"><button type=\"button\" data-k-collect=\"1\" {2}>Забрать</button></div></div>", [Pets.EGGS[inc.egg].name, inc.left > 0 ? _t("Согревается: ещё {0} {1}", [inc.left, inc.left === 1 ? _t("бой") : _t("боя")]) : _t("Вылупился: {0}!", [Pets.EGGS[inc.egg].chick]), inc.left > 0 ? 'disabled' : '']) : '', inc ? '' : eggKinds.map((k) => _t("<div class=\"card\" style=\"--t:#e0b050\"><div class=\"card-body\"><span class=\"item-title\">{0} × {1}</span><span class=\"item-foot\">Высидеть за {2 бой|боя|боёв}. Цена {3}. Вылупившийся питомец заменит прирученного.</span></div>\n            <div class=\"card-act\"><button type=\"button\" data-k-hatch=\"{4}\" {5}>Высидеть</button></div></div>", [Pets.EGGS[k].name, eggs[k], Pets.HATCH_BATTLES, money(Pets.hatchCost(ht)), k, Profile.data.coins >= Pets.hatchCost(ht) ? '' : 'disabled'])).join('')]) : '';
      let petCard = '', care = '';
      if (!pet) {
        petCard = _t("<p class=\"hint\">Питомец не выбран. {0}</p>", [home || tamed ? _t("Выберите, кто идёт в бой, кнопками выше.") : _t("Приручить можно зверя (крыса, волк, кабан, рысь, ёж…): победите вид {0 раз|раза|раз} — в бестиарии у Охотников появится кнопка «Приручить».", [Pets.TAME_WINS])]);
        care = _t("<p class=\"hint\">Уход нужен питомцу, который идёт в бой. Выберите питомца на вкладке «Питомец».</p>");
      } else {
        const heroTier = Hero.tierFor(Profile.level());
        const rc = Pets.repairCost(pet), fc = Pets.feedCost(pet), tc = Pets.trainCost(pet, heroTier);
        const pf = Pets.petFighter(pet);
        const metric = (key,label,value,bar='') => `<div class="pet-metric" data-pet-stat="${key}"><span class="ui-stat-label">${uiStatIcon(key)}<span>${label}</span></span><b>${value}</b>${bar}</div>`;
        const meter = (value,max,label) => `<progress value="${Math.max(0,Math.min(max,value))}" max="${Math.max(1,max)}" aria-label="${label}"></progress>`;
        const trust=Pets.trustOf(pet), intel=Pets.intellect(pet), ready=Pets.battleReady(pet);
        const details = [
          metric('health',_t("Здоровье"),Math.round(pf.max * Pets.boardHp(pet))),
          metric('power',_t("Удар"),'≈ '+Pets.petAttackAmount(pf)),
          metric('durability',_t("Прочность"),pet.durability+'/'+pet.maxDurability,meter(pet.durability,pet.maxDurability,_t("Прочность"))),
          metric('intellect',_t("Ум"),intel+'/100',meter(intel,100,_t("Ум"))),
          metric('trust',_t("Доверие"),trust+'/'+Pets.TRUST_MAX,meter(trust,Pets.TRUST_MAX,_t("Доверие"))),
          metric('xp',_t("Опыт"),pet.xp || 0)
        ].join('');
        const petNotes = [pet.fed > 0 ? _t("Сыт ещё {0} {1}",[pet.fed,pet.fed === 1 ? _t("бой") : _t("боя")]) : '', ready ? _t("Готов к бою") : _t("Ещё не готов к бою: позанимайтесь в «Уходе»"),pf.ability && typeof PET_ABILITIES !== 'undefined' && PET_ABILITIES.includes(pf.ability) && Bestiary.ability(Pets.donorOf(pet.speciesId)) ? _t("Приём «{0}» (с ума {1})",[Bestiary.ability(Pets.donorOf(pet.speciesId)).name,20]) : ''].filter(Boolean);
        petCard = `<section class="card pet-overview" style="--t:${tierColor(pet.tier)}"><div class="pet-overview-head"><span class="pet-ico">${petArt(pet)}</span><div><span class="item-title">${escText(Pets.petTitle(pet))} ${colorChip(pet.tier)}</span><small class="pet-ready ${ready?'ready':'waiting'}">${petNotes[pet.fed>0?1:0]}</small></div></div><div class="pet-metrics">${details}</div><p class="hint pet-overview-notes">${escText(Pets.trustName(pet))}${petNotes.filter((_,i)=>i!==(pet.fed>0?1:0)).map(x=>' · '+escText(x)).join('')}</p></section>`;
        const sl = Pets.studyLeft(pet), canStudy = Pets.studyOpen(pet);
        const actCard = (k, title, foot, btn, dis, extra = '') => `<div class="card" style="--t:#8fc7a0"><div class="card-body"><span class="item-title">${k && Art.has('ui/act-' + k) ? `<img class="act-ic" src="${Art.url('ui/act-' + k)}" alt="">` : ''}${title}</span><span class="item-foot">${foot}</span></div><div class="card-act"><button type="button" ${extra} ${dis ? 'disabled' : ''}>${btn}</button></div></div>`;
        const ACT_NAME = { study: _t("Учёба"), ball: _t("Игра с мячом"), hunt: _t("Поиск клада"), drill: _t("Дрессировка"), rest: _t("Отдых"), scout: _t("Разведка") };
        let studyCard;
        if (sl >= 0) studyCard = actCard(pet.studyKind || 'study', ACT_NAME[pet.studyKind || 'study'], sl > 0 ? _t("Занят: ещё {0} мин.", [Math.ceil(sl / 60000)]) : _t("Занятие окончено — забирайте!"), _t("Забрать"), sl > 0, 'data-k-study="1"');
        else studyCard = actCard('study', ACT_NAME.study, canStudy ? _t("3 минуты: ум растёт и без боёв (до {0} из 100).", [Pets.STUDY_CAP]) : _t("Дальше ум растёт только в боях."), _t("Начать"), !canStudy, 'data-k-act="study"')
          + actCard('ball', ACT_NAME.ball, _t("3 минуты: питомец бодр — удары сильнее на 25% в ближайшие 2 боя."), _t("Начать"), false, 'data-k-act="ball"')
          + actCard('hunt', ACT_NAME.hunt, _t("5 минут: питомец найдёт клад — {0}.", [money(Pets.huntCoins(pet))]), _t("Начать"), false, 'data-k-act="hunt"')
          + actCard('drill', ACT_NAME.drill, _t("5 минут: ум выше на {0} в ближайшие 2 боя.", [Pets.DRILL_INT]), _t("Начать"), false, 'data-k-act="drill"')
          + actCard('rest', ACT_NAME.rest, _t("4 минуты: питомец отдыхает и возвращает 1 прочность."), _t("Начать"), pet.durability >= pet.maxDurability, 'data-k-act="rest"')
          + actCard('scout', ACT_NAME.scout, _t("8 минут: питомец принесёт 1–2 ресурса."), _t("Начать"), false, 'data-k-act="scout"')
          + (pet.streak ? `<p class="hint">${_t("Занятия подряд: {0} дн. На 3-й и 7-й день — бонус опыта.", [pet.streak])}</p>` : '');
        care = _t("<div class=\"card-list\">\n            <div class=\"card\" style=\"--t:#c9b48a\"><div class=\"card-body\"><span class=\"item-title\">Подлечить</span><span class=\"item-foot\">Возвращает всю прочность (питомец теряет её, когда бой проигран). {0}</span></div>\n              <div class=\"card-act\"><button type=\"button\" data-k-repair=\"1\" {1}>Подлечить</button></div></div>\n            {2}\n            <div class=\"card\" style=\"--t:{3}\"><div class=\"card-body\"><span class=\"item-title\">Обучение</span><span class=\"item-foot\">{4}</span></div>\n              <div class=\"card-act\"><button type=\"button\" data-k-train=\"1\" {5}>Обучить</button></div></div>\n          </div>", [rc ? _t("Цена: {0}", [money(rc)]) : _t("Прочность полная."), rc && Profile.data.coins >= rc ? '' : 'disabled', Pets.TREAT_ORDER.map((k) => { const T = Pets.TREATS[k], c = Pets.treatCost(pet, k), left = Pets.treatLeft(pet, k);
              return _t("<div class=\"card\" style=\"--t:#d9b26a\"><div class=\"card-body\"><span class=\"item-title\">{0}{1}</span><span class=\"item-foot\">{2} на {3} {4}. Цена {5}.</span></div>\n              <div class=\"card-act\"><button type=\"button\" data-k-treat=\"{6}\" {7}>Купить</button></div></div>", [T.name, left > 0 ? _t(" · ещё {0} {1}", [left, left === 1 ? _t("бой") : _t("боя")]) : '', T.desc, T.battles, T.battles === 2 ? _t("боя") : _t("боя"), money(c), k, Profile.data.coins >= c && !(left >= T.battles) ? '' : 'disabled']); }).join(''), tierColor(Math.min(10, pet.tier + 1)), tc ? _t("Питомец станет цвета «{0}»: больше ХП и удар. Цена: {1}", [Tiers.get(pet.tier + 1).name, money(tc)]) : _t("Выше цвета вашего героя питомца не обучить."), tc && Profile.data.coins >= tc ? '' : 'disabled']);
        care = care.replace('<div class="card-list">', '<div class="card-list">' + studyCard);
      }
      const eggTab = hatch || _t("<p class=\"hint\">Яйца редких питомцев падают с грифона, виверны и саламандры. Принесите яйцо — высидим здесь.</p>");
      const kt = s.tab || 'pet';
      const petItemArt = key => typeof Art !== 'undefined' && Art.has(key) ? `<span class="pet-item-art"><img src="${Art.url(key)}" alt="" draggable="false"></span>` : '';
      const petExtra = (p) => {
        if (!p) return '';
        const tr = Pets.traitsOf(p);
        const traitCards = tr.length ? tr.map((t) => `<div class="card" style="--t:#8fc7a0"><div class="card-body"><span class="item-title">${Pets.TRAITS[t].name}</span><span class="item-foot">${Pets.TRAITS[t].desc}</span></div></div>`).join('') : `<p class="hint">${_t("Черты получают новые питомцы при приручении и вылуплении; у этого их нет.")}</p>`;
        const pts = Pets.talentPoints(p), tb = (br) => Pets.TALENT_IDS.filter((id) => Pets.TALENTS[id].branch === br).map((id) => {
          const T = Pets.TALENTS[id], r = Pets.talentRank(p, id), can = pts > 0 && r < T.max;
          return `<div class="card" style="--t:${br === 'fighter' ? '#d07a5a' : '#7ab0d0'}">${typeof Art !== 'undefined' && Art.has('ui/talent-' + id) ? `<img class="tal-ic" src="${Art.url('ui/talent-' + id)}" alt="" draggable="false">` : ''}<div class="card-body"><span class="item-title">${T.name} ${r}/${T.max}</span><span class="item-foot">${T.desc}</span></div><div class="card-act"><button type="button" data-k-talent="${id}" ${can ? '' : 'disabled'}>+1</button></div></div>`;
        }).join('');
        const rc = Pets.talentResetCost(p);
        const trustCard = `<div class="card" style="--t:#e0b050"><div class="card-body"><span class="item-title">${_t("Доверие")}: ${Pets.trustOf(p)}/${Pets.TRUST_MAX} · ${Pets.trustName(p)}</span><span class="item-foot">${_t("Растёт от побед вместе, ухода и занятий, падает от поражений. Усиливает удар и здоровье до +10% и даёт очки талантов.")}</span></div></div>`;
        const talents = (pts < 1 && !Pets.talentsSpent(p)) ? `<h3>${_t("Таланты")}</h3><div class="card-list">${trustCard}</div><p class="hint">${_t("Таланты откроются, когда у питомца будет второй цвет или 50 доверия.")}</p>` : `<h3>${_t("Таланты")} · ${_t("очков: {0}", [pts])}</h3><div class="card-list">${trustCard}</div><h4>${Pets.BRANCH_NAMES.fighter}</h4><div class="card-list">${tb('fighter')}</div><h4>${Pets.BRANCH_NAMES.helper}</h4><div class="card-list">${tb('helper')}</div>${rc ? `<div class="card-list"><div class="card" style="--t:#c9b48a"><div class="card-body"><span class="item-title">${_t("Сбросить таланты")}</span><span class="item-foot">${_t("Очки вернутся, талантами можно распорядиться заново.")}</span></div><div class="card-act"><button type="button" data-k-reset="1" ${Profile.data.coins >= rc ? '' : 'disabled'}>${money(rc)}</button></div></div></div>` : ''}`;
        const evoHtml = (() => {
          const st = Pets.evoStage(p), can = Pets.canEvolve(p), c = Pets.evoCost(p);
          if (st === 0 && !can) return `<h3>${_t("Эволюция")}</h3><p class="hint">${_t("На 5-м цвете питомец сможет выбрать путь: Охотник или Защитник. На 10-м цвете путь усилится.")}</p>`;
          const cur = st ? `<div class="card" style="--t:#e0b050"><div class="card-body"><span class="item-title">${Pets.evoTitle(p)}</span><span class="item-foot">${Pets.EVOS[p.evo].desc}</span></div></div>` : '';
          let act = '';
          if (can && st === 0) act = Object.keys(Pets.EVOS).map((id) => `<div class="card" style="--t:#e0b050"><div class="card-body"><span class="item-title">${Pets.EVOS[id].name}</span><span class="item-foot">${Pets.EVOS[id].desc} ${_t("Даёт очко талантов.")}</span></div><div class="card-act"><button type="button" data-k-evo="${id}" ${Profile.data.coins >= c ? '' : 'disabled'}>${money(c)}</button></div></div>`).join('');
          else if (can) act = `<div class="card" style="--t:#e0b050"><div class="card-body"><span class="item-title">${Pets.EVO_TITLES[1]}</span><span class="item-foot">${_t("Путь усиливается. Даёт очко талантов.")}</span></div><div class="card-act"><button type="button" data-k-evo="up" ${Profile.data.coins >= c ? '' : 'disabled'}>${money(c)}</button></div></div>`;
          return `<h3>${_t("Эволюция")}</h3><div class="card-list">${cur}${act}</div>`;
        })();
        const amuletHtml = (() => {
          const cur = Pets.amuletId(p), t = Pets.gearTier(p, 'charm'), up = Pets.gearUpCost(p, 'charm');
          return `<h3>${_t("Амулет питомца")}</h3><div class="card-list">${Pets.AMULET_IDS.map((id) => {
            const A = Pets.AMULETS[id], on = cur === id, shownT = on ? t : Math.max(1, t);
            let btn = '';
            if (on) btn = up == null ? '' : `<button type="button" data-k-gear="charm" ${Profile.data.coins >= up ? '' : 'disabled'}>${_t("Улучшить")} ${money(up)}</button>`;
            else if (!cur) { const c = Pets.gearUpCost(p, 'charm'); btn = c == null ? '' : `<button type="button" data-k-amulet="${id}" ${Profile.data.coins >= c ? '' : 'disabled'}>${_t("Сделать")} ${money(c)}</button>`; }
            else { const c = Pets.amuletSwapCost(p); btn = `<button type="button" data-k-amulet="${id}" ${Profile.data.coins >= c ? '' : 'disabled'}>${_t("Сменить")} ${money(c)}</button>`; }
            return `<div class="card pet-item-card" style="--t:${on ? '#e0b050' : '#c9b48a'}">${petItemArt('items/pet-amulet-'+id)}<div class="card-body"><span class="item-title">${A.name} ${on ? colorChip(t) : ''}</span><span class="item-foot">${A.desc(shownT)}</span></div><div class="card-act">${btn}</div></div>`;
          }).join('')}</div>`;
        })();
        const gearHtml = `<h3>${_t("Снаряжение питомца")}</h3><div class="card-list">${Pets.GEAR_IDS.filter((id) => id !== 'charm').map((id) => { const g = Pets.GEAR[id], t = Pets.gearTier(p, id), c = Pets.gearUpCost(p, id);
          return `<div class="card pet-item-card" style="--t:#c9b48a">${petItemArt('items/pet-gear-'+id)}<div class="card-body"><span class="item-title">${g.name} ${t ? colorChip(t) : _t("нет")}</span><span class="item-foot">${g.desc}</span></div><div class="card-act">${c == null ? '' : `<button type="button" data-k-gear="${id}" ${Profile.data.coins >= c ? '' : 'disabled'}>${t ? _t("Улучшить") : _t("Сделать")} ${money(c)}</button>`}</div></div>`; }).join('')}</div>`;
        return `<h3>${_t("Кличка и черты")}</h3><div class="card-list"><div class="card" style="--t:#c9b48a"><div class="card-body"><span class="item-title">${_t("Кличка")}: ${Pets.petTitle(p)}</span><span class="item-foot"><input id="k-name" class="pet-name-input" type="text" maxlength="${Pets.NAME_MAX}" placeholder="${_t("Новая кличка")}" value="${p.name || ''}"></span></div><div class="card-act"><button type="button" data-k-name="1">${_t("Сохранить")}</button></div></div>${traitCards}</div>${evoHtml}${gearHtml}${amuletHtml}${talents}`;
      };
      const zooHtml = () => {
        const cap = Profile.stableCap(), cur = Profile.tamedPet(), list = Profile.stable();
        const card = (p, act, tag) => `<div class="card" style="--t:${tierColor(p.tier)}"><span class="icon-wrap pet-ico">${petArt(p)}</span><div class="card-body"><span class="item-title">${Pets.petTitle(p)} ${colorChip(p.tier)}</span><span class="item-foot">${tag}${Pets.traitsOf(p).length ? ' · ' + Pets.traitsOf(p).map((t) => Pets.TRAITS[t].name).join(', ') : ''} · ${_t("ум {0}/100", [Pets.intellect(p)])} · ${_t("прочность {0}/{1}", [p.durability, p.maxDurability])}</span></div><div class="card-act">${act}</div></div>`;
        const errandBtns = (p, i) => { const e = Pets.errandOf(p);
          if (!e) return Object.keys(Pets.ERRANDS).map((k) => `<button type="button" class="ghost" data-k-errand="${i}:${k}">${Pets.ERRANDS[k].name} · ${Pets.ERRANDS[k].battles} ${_t("{0 бой|боя|боёв}", [Pets.ERRANDS[k].battles]).replace(/^\d+ /, '')}</button>`).join('');
          return e.left > 0 ? `<span class="hint">${Pets.ERRANDS[e.kind].name}: ${_t("ещё боёв — {0}", [e.left])}</span>` : `<button type="button" data-k-back="${i}">${_t("Встретить")}</button>`; };
        const rows = (cur ? card(cur, '', _t("с вами")) : '') + list.map((p, i) => card(p, errandBtns(p, i) + `<button type="button" data-k-swap="${i}">${_t("Взять с собой")}</button><button type="button" class="ghost" data-k-free="${i}">${_t("Отпустить")}</button>`, _t("в зверинце"))).join('');
        const free = Math.max(0, cap - (cur ? 1 : 0) - list.length);
        return `<h3>${_t("Зверинец")}: ${(cur ? 1 : 0) + list.length} / ${cap}</h3><div class="card-list">${rows || `<p class="hint">${_t("Пока никого. Приручённые звери и вылупившиеся питомцы живут здесь.")}</p>`}</div><p class="hint">${free ? _t("Свободных мест: {0}. Новый питомец займёт свободное место, а прежний останется в зверинце.", [free]) : _t("Мест нет: новый питомец заменит прежнего. Места покупаются в лавке искр.")}</p><div class="card-list"><div class="card" style="--t:#e8a23c"><div class="card-body"><span class="item-title">${_t("Больше мест")}</span><span class="item-foot">${_t("Первое место бесплатно, остальные за искры Сердца.")}</span></div><div class="card-act"><button type="button" data-k-sparks="1">${_t("Лавка искр")}</button></div></div></div>`;
      };
      const body = tipBox('kennel', _t("«Питомец» — выбор спутника, кличка, черты и таланты; «Уход» — корм, лакомства и ремонт. Вкладка «Инкубатор» появится с первым яйцом, а «Зверинец» — с запасным питомцем или купленным местом.")) + tabs([['pet', _t("Питомец")], ['care', _t("Уход")], ...(inc || Object.keys(Pets.EGGS).some((k) => eggs[k] > 0) ? [['egg', _t("Инкубатор") + (inc ? ' •' : '')]] : []), ...(Profile.stableCap() > 1 || Profile.stable().length ? [['zoo', _t("Зверинец")]] : [])], kt) + (kt === 'zoo' ? zooHtml() : kt === 'care' ? care : kt === 'egg' ? eggTab.replace(_t("<h3>Инкубатор</h3>"), '') : choose.replace(/<h3>[^<]*<\/h3>/, '') + petCard + petExtra(pet) + diaryHtml(pet));
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Питомник\">{0}\n        <div class=\"screen-body tavern-body\"{1}><div class=\"npc-row\"><span class=\"npc-portrait\">{2}</span>\n          <div class=\"npc-say\"><b>Смотрительница Ласка</b><p class=\"hint\">{3}</p></div></div>{4}</div></div>", [head(_t("Питомник")), sceneStyle('kennel'), npcPortrait('kennel-keeper', '#9a7a52', '#2a1a10'), s.msg || _t("Заходи, заходи. Домашний питомец — твой друг на всю жизнь; зверей из леса можно приручить после 25 побед над видом. Покормлю, подлечу, научу новому — всё за честную монету."), body]);
    },
    click(b) {
      const s = st.kennel, d = b.dataset, pet = Profile.pet();
      if (d.tab) { s.tab = d.tab; s.msg = ''; return render(); }
      const ht = Hero.tierFor(Profile.level());
      if (d.kEvo) { const p = Profile.pet(), c = p ? Pets.evoCost(p) : 0; if (p && Pets.canEvolve(p) && Profile.spend(c)) { Pets.evolve(p, d.kEvo); Profile.save(); s.msg = _t("Питомец эволюционировал: {0}!", [Pets.evoTitle(p)]); } return changed(); }
      if (d.kAmulet) { const p = Profile.pet(); if (p && Pets.AMULETS[d.kAmulet]) {
        const had = Pets.gearTier(p, 'charm') > 0, c = had ? Pets.amuletSwapCost(p) : Pets.gearUpCost(p, 'charm');
        if (c != null && Profile.spend(c)) { if (!had) Pets.gearUp(p, 'charm'); Pets.setAmulet(p, d.kAmulet); Profile.save(); s.msg = _t("{0}: готово!", [Pets.AMULETS[d.kAmulet].name]); } }
        return changed(); }
      if (d.kGear) { const p = Profile.pet(), c = p ? Pets.gearUpCost(p, d.kGear) : null; if (p && c != null && Profile.spend(c)) { Pets.gearUp(p, d.kGear); Profile.save(); s.msg = _t("{0}: готово!", [Pets.GEAR[d.kGear].name]); } return changed(); }
      if (d.kTalent) { if (Pets.talentUp(Profile.pet(), d.kTalent)) { Profile.save(); s.msg = _t("Талант изучен."); } return changed(); }
      if (d.kReset) { const p = Profile.pet(), c = p ? Pets.talentResetCost(p) : 0; if (c && Profile.spend(c)) { Pets.talentReset(p); Profile.save(); s.msg = _t("Таланты сброшены: очки вернулись."); } return changed(); }
      if (d.kName) { const inp = document.getElementById('k-name'); s.msg = Profile.renamePet(inp && inp.value) ? _t("Кличка сохранена.") : _t("Кличка: до 16 знаков, только буквы, цифры, пробел и дефис."); return changed(); }
      if (d.kSwap) { if (Profile.swapPet(+d.kSwap)) s.msg = _t("Питомец идёт с вами."); return changed(); }
      if (d.kErrand) { const [i, k] = d.kErrand.split(':'); if (Profile.sendErrand(+i, k)) s.msg = _t("Питомец отправился на поручение."); return changed(); }
      if (d.kBack) { const r = Profile.takeErrand(+d.kBack); if (r) s.msg = r.coins ? _t("Питомец вернулся и принёс монеты: {0}.", [r.coins]) : _t("Питомец вернулся с добычей: {0} × {1}.", [Bestiary.RESOURCES[r.res].name, r.n]); return changed(); }
      if (d.kFree) { if (Profile.releasePet(+d.kFree)) s.msg = _t("Отпущен на волю. Удачи ему!"); return changed(); }
      if (d.kSparks) { return Screens.openSparks(); }
      if (d.kChoose) { Profile.setPetChoice(d.kChoose); s.msg = d.kChoose === 'none' ? _t("Ладно, посидит дома.") : _t("Вот и славно, пойдёт с вами."); return changed(); }
      if (d.kHatch) { if (Profile.startHatch(d.kHatch, ht)) s.msg = _t("Яйцо в тепле. Приходи через несколько боёв."); return changed(); }
      if (d.kCollect) { const p = Profile.collectHatch(ht); if (p) s.msg = _t("{0} — твой!", [Pets.petDisplayName(p.speciesId)]) + " " + Story.PET_LINES.hatch; return changed(); }
      if (!pet) return;
      if (d.kAct) { if (Pets.studyStart(pet, Date.now(), d.kAct, Village.studyFactor(Profile.data.village))) s.msg = _t("Питомец занялся делом. Вернитесь через несколько минут."); Profile.save(); return changed(); }
      if (d.kStudy) {
        const r = Pets.studyCollect(pet, Hero.tierFor(Profile.level()));
        if (r) {
          Daily.registerPeaceful();
          if (r.kind === 'study') s.msg = _t("Урок усвоен: ум {0} → {1}.", [r.before, r.after]);
          else if (r.kind === 'ball') s.msg = _t("Набегался и бодр: удары сильнее на 25% в ближайшие 2 боя.");
          else if (r.kind === 'hunt') { Profile.addCoins(r.coins); s.msg = _t("Нашёл клад: {0}!", [money(r.coins)]); }
          else if (r.kind === 'drill') s.msg = _t("Выучил новое: ум выше на {0} в ближайшие 2 боя.", [Pets.DRILL_INT]);
          else if (r.kind === 'rest') s.msg = r.gain ? _t("Отдохнул: прочность +1.") : _t("Отдохнул, но прочность и так полная.");
          else { Profile.addRes(r.res.kind, r.res.tier, r.res.n); s.msg = _t("Принёс ресурс: {0} ×{1}.", [Bestiary.RESOURCES[r.res.kind].name, r.res.n]); }
          if (r.streakInfo && r.streakInfo.bonus) s.msg += ' ' + _t("Серия {0} дн.: бонус опыта +{1}!", [r.streakInfo.streak, r.streakInfo.bonus]);
        }
        Profile.save(); return changed();
      }
      if (d.kRepair) { const c = Pets.repairCost(pet); if (!c || !Profile.spend(c)) return; Pets.repair(pet); s.msg = _t("Как новенький! Прочность восстановлена."); Profile.save(); return changed(); }
      if (d.kTreat) { const k = d.kTreat, c = Pets.treatCost(pet, k); if (!Pets.TREATS[k] || !Profile.spend(c)) return; Pets.giveTreat(pet, k); s.msg = _t("{0}: питомец доволен!", [Pets.TREATS[k].name]); Profile.save(); return changed(); }
      if (d.kFeed) { const c = Pets.feedCost(pet); if (!Profile.spend(c)) return; Pets.feed(pet); s.msg = _t("Наелся — {0} будет бодрее.", [_nn(Pets.FEED_BATTLES, 'бой', 'боя', 'боёв')]); Profile.save(); return changed(); }
      if (d.kTrain) { const c = Pets.trainCost(pet, Hero.tierFor(Profile.level())); if (!c || !Profile.spend(c)) return; Pets.train(pet); s.msg = _t("Готово: теперь он цвета «{0}».", [Tiers.get(pet.tier).name]); Profile.save(); return changed(); }
    },
  };

  /* =============== АЛХИМИК (1.3.0): зелья из ресурсов =============== */
  // Ресурсы — любого вида, цвета героя или на цвет ниже; берётся подходящая стопка с наименьшим цветом.
  const RECIPES = [
    { out: 'potion', n: 2, res: 2 }, { out: 'elixir', n: 1, res: 2 }, { out: 'dust', n: 2, res: 2 }, { out: 'honeyjar', n: 1, res: 2 },
    { out: 'storm', n: 1, res: 3 }, { out: 'stoneskin', n: 1, res: 3 },
  ];
  // 1.6.6: у каждого расходника и эликсира свой ресурс (Forge.OWN): первым берётся «свой» вид, у которого на цвете есть источник; запасные — следом
  const alchStack = (need, out, list) => {
    const lo = Math.max(1, Hero.tierFor(Profile.level()) - 1), own = out ? Forge.ownList(out, Hero.tierFor(Profile.level())) : null;
    return (list || Profile.resList()).filter((r) => r.tier >= lo && r.n >= need && (!own || own.includes(r.kind)))
      .sort((a, b) => (own ? own.indexOf(a.kind) - own.indexOf(b.kind) : 0) || a.tier - b.tier || b.n - a.n)[0] || null;
  };
  const elixStack = (tier, kind, list) => {
    const own = kind ? Forge.ownList(kind, tier) : null;
    return (list || Profile.resList()).filter((r) => r.tier === tier && r.n >= Elixirs.need(tier) && (!own || own.includes(r.kind)))
      .sort((a, b) => (own ? own.indexOf(a.kind) - own.indexOf(b.kind) : 0) || b.n - a.n)[0] || null;
  };
  const ownNames = (key, tier) => Forge.ownList(key, tier).map((k) => `<span class="own-res">${MonsterArt.resIcon(k, tier)}${Bestiary.RESOURCES[k].name}</span>`).join(' / ');
  const alchFee = (rc) => Math.round(consPrice(rc.out) * 0.25 * rc.n);

  /* =============== ВИТРИНЫ С КОРЗИНОЙ ЗАКАЗА (2.0.7) ===============
     Одинаковый вид у Алхимика (эликсиры), Бобра (свитки) и Лавки (одежда): полки-карточки с кнопками «−/+», корзина заказа
     со строками, которые можно убрать, итогом и одной кнопкой «Заказать». Уникальные вещи лежат на полке под замком. */
  const MAX_LINE = 20;
  const basketOf = (id) => (st[id].basket = st[id].basket || {});
  const basketCount = (id) => Object.values(basketOf(id)).reduce((a, n) => a + n, 0);
  const lockSvg = '<svg class="sh-lock" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  const shBtn = (act, id, key, label, dis, cls) => `<button type="button" class="sh-btn ${cls || ''}" data-sh="${act}" data-sh-id="${id}" data-sh-key="${key}" ${dis ? 'disabled' : ''}>${label}</button>`;
  // одна карточка полки: it = { key, icon, title, sub, price (html), color, have, lock (текст замка или '') }
  function shelfCard(id, it) {
    const q = basketOf(id)[it.key] || 0;
    const ctl = it.lock ? `<span class="sh-lockline">${lockSvg}${it.lock}</span>`
      : `<div class="sh-qty">${shBtn('dec', id, it.key, '−', q <= 0, 'minus')}<b class="sh-n">${q}</b>${shBtn('inc', id, it.key, '+', q >= MAX_LINE || it.disabled, 'plus')}</div>`;
    return `<div class="sh-card${it.lock ? ' locked' : ''}${q ? ' in-basket' : ''}" style="--t:${it.color || '#c9b48a'}"><div class="sh-ico">${it.icon}</div>
      <div class="sh-body"><span class="item-title">${it.title}</span><span class="item-foot">${it.sub || ''}</span>${it.have ? `<span class="item-foot sh-have">${_t("в сумке: {0}", [it.have])}</span>` : ''}</div>
      <div class="sh-foot">${it.lock ? '' : `<span class="sh-price">${it.price}</span>`}${ctl}</div></div>`;
  }
  // корзина: lines = [{ key, label, qty, cost (html) }], total — html итога, problem — текст причины, что заказать нельзя ('' — можно)
  function basketPanel(id, lines, total, problem) {
    const n = basketCount(id);
    if (!n) return `<div class="sh-basket empty"><b>${_t("Корзина заказа")}</b><span class="hint">${_t("Пока пусто: нажимайте «+» на полках.")}</span></div>`;
    const rows = '<div class="sh-lines">' + lines.map((l) => `<div class="sh-line"><span class="sh-lname">${l.label} <small>× ${l.qty}</small></span><span>${l.cost}</span>${shBtn('del', id, l.key, _t("Убрать"), false, 'del')}</div>`).join('') + '</div>';
    return `<div class="sh-basket"><b>${_t("Корзина заказа")}</b>${rows}<div class="sh-total"><span>${_t("Итого")}: ${total}</span>${shBtn('clear', id, '', _t("Очистить"), false, 'clr')}${shBtn('pay', id, '', _t("Заказать"), !!problem, 'pay primary')}</div>${problem ? `<p class="hint sh-problem">${problem}</p>` : ''}</div>`;
  }
  // общая обработка кнопок витрины; true — кнопка была наша
  function shelfClick(d) {
    if (!d.sh) return false;
    const id = d.shId, key = d.shKey, b = basketOf(id);
    if (d.sh === 'inc') b[key] = Math.min(MAX_LINE, (b[key] || 0) + 1);
    else if (d.sh === 'dec') { b[key] = (b[key] || 0) - 1; if (b[key] <= 0) delete b[key]; }
    else if (d.sh === 'del') delete b[key];
    else if (d.sh === 'clear') st[id].basket = {};
    else return false;
    render();
    return true;
  }
  // проба заказа из ресурсов: units = [{ pick(ledger), need, fee }]; список ресурсов копируется, ничего не списывается
  function planOrder(units, extraCoins) {
    const L = Profile.resList().map((r) => ({ ...r }));
    let coins = extraCoins || 0, noRes = 0; const taken = [];
    for (const u of units) {
      const stk = u.pick(L);
      if (!stk) { noRes++; continue; }
      stk.n -= u.need; coins += u.fee; taken.push({ kind: stk.kind, tier: stk.tier, n: u.need });
    }
    return { noRes, coins, taken, problem: noRes ? _t("Не хватает ресурсов") : coins > Profile.data.coins ? _t("Не хватает монет") : '' };
  }
  function takeOrder(plan) {
    for (const t of plan.taken) Profile.takeRes(t.kind, t.tier, t.n);
    return Profile.spend(plan.coins);
  }

  // 2.0.7: витрина эликсиров у Алхимика: полки, корзина, заказ на варку
  const elixUnits = (b) => Object.entries(b).flatMap(([key, q]) => {
    const [kind, tr] = key.split(':'), tier = Number(tr);
    return Array.from({ length: q }, () => ({ kind, tier, need: Elixirs.need(tier), fee: Elixirs.price(tier, kind), pick: (L) => elixStack(tier, kind, L) }));
  });
  const LOCK_NOTE = { endure: () => _t("Выдаётся за заслуги: вехи «Выпито эликсиров», стражи, ранг арены. Не варится.") };
  function elixShelf(s) {
    const et = s.etier || 1, b = basketOf('alchemist');
    const cards = Elixirs.ORDER.map((k) => {
      const K = Elixirs.KINDS[k], key = k + ':' + et, res = elixStack(et, k), fee = Elixirs.price(et, k);
      const have = (Profile.elixirBag().find((e) => e.kind === k && e.tier === et) || {}).n || 0;
      const lock = K.noBrew ? (LOCK_NOTE[k] ? LOCK_NOTE[k]() : _t("Не варится")) : '';
      const state = lock ? 'locked' : !res ? 'res' : Profile.data.coins < fee ? 'coin' : 'ready';
      const status = state === 'locked' ? _t("Не варится") : state === 'res' ? _t("Не хватает ресурсов") : state === 'coin' ? _t("Не хватает монет") : _t("Доступно");
      const ingredient = res && !lock ? `<span class="alch-ingredient">${MonsterArt.resIcon(res.kind,res.tier)}<span>${resLabel(res.kind,res.tier)} · ${Elixirs.need(et)} / ${res.n}</span></span>` : '';
      return shelfCard('alchemist', { key, icon: Elixirs.icon(k, et), title: K.name + (Elixirs.brewOutput(k)>1 ? ' × '+Elixirs.brewOutput(k) : ''), color: tierColor(et), have,
        sub: `${Elixirs.describe(k, et).replace(/[.]$/, '')}. ${_t("Нужно: {0 ресурс|ресурса|ресурсов} (цвет «{1}»)", [Elixirs.need(et), Tiers.get(et).name])}${res ? '' : ` — ${ownNames(k, et)}`}`,
        price: money(fee) + (Elixirs.brewOutput(k)>1 ? ' · '+_t("за варку") : ''), lock, disabled: false }).replace('class="sh-card', `data-alch-state="${state}" class="sh-card`).replace('<div class="sh-foot">', `${status ? `<small class="alch-status">${villageStateIcon(state)}<span>${status}</span></small>` : ''}${ingredient}<div class="sh-foot">`);
    }).join('');
    const lines = Object.entries(b).map(([key, q]) => { const [kind, tr] = key.split(':'); const fee = Elixirs.price(Number(tr), kind);
      return { key, qty: q * Elixirs.brewOutput(kind), label: `${Elixirs.KINDS[kind].name} <small>${Tiers.get(Number(tr)).name}</small>`, cost: money(fee * q) }; });
    const units = elixUnits(b), plan = planOrder(units);
    const fullPrice = units.reduce((sum,u) => sum + u.fee, 0);
    return `<div class="sh-grid alch-shelf">${cards}</div>${basketPanel('alchemist', lines, money(fullPrice), plan.problem)}`;
  }
  // Чек готовой варки вне прокручиваемого списка: виден и с нижней полки.
  function decorateBrewReceipt() {
    if (cur !== 'alchemist' || !st.alchemist.receipt) return;
    const body = root.querySelector('.screen-body');
    if (!body) return;
    const r = st.alchemist.receipt;
    const panel = document.createElement('section');
    panel.className = 'brew-receipt';
    const art = document.createElement('span');
    art.className = 'brew-receipt-art';
    art.setAttribute('aria-hidden', 'true');
    if (r.icon) art.innerHTML = r.icon; else art.textContent = '✓';
    const copy = document.createElement('div');
    copy.className = 'brew-receipt-copy';
    copy.setAttribute('role', 'status');
    const title = document.createElement('b');
    title.textContent = _t("Варка завершена!");
    const details = document.createElement('span');
    details.textContent = r.label;
    const fee = document.createElement('small');
    fee.innerHTML = _t("Оплачено: {0}", [money(r.fee)]);
    copy.append(title, details, fee);
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.dataset.brewDismiss = '1';
    dismiss.textContent = _t("Понятно");
    panel.append(art, copy, dismiss);
    body.before(panel);
  }
  function brewComplete(s, label, fee, icon = '') {
    s.receipt = { label, fee, icon };
    keepScroll = true;
    return changed();
  }

  const alchemist = {
    html() {
      const s = st.alchemist;
      const lo = Math.max(1, Hero.tierFor(Profile.level()) - 1);
      const cards = RECIPES.map((rc, i) => {
        const c = Gear.CONSUMABLES[rc.out], stack = alchStack(rc.res, rc.out), fee = alchFee(rc);
        return _t("<div class=\"card\" style=\"--t:#8fd08a\">{0}<div class=\"card-body\"><span class=\"item-title\">{1} × {2}{3}</span><span class=\"item-foot\">{4}</span>\n            <span class=\"item-foot\">Нужно: {5 ресурс|ресурса|ресурсов} — {11} (цвет «{6}» или выше) + {7} за работу{8}</span></div>\n          <div class=\"card-act\"><button type=\"button\" data-brew=\"{9}\" {10}>Сварить</button></div></div>", [itemIcon(rc.out), c.name, rc.n, c.alchemy ? _t(" <span class=\"tag\" style=\"--c:#8fd08a\">только здесь</span>") : '', c.desc, rc.res, Tiers.get(lo).name, money(fee), stack ? _t(" · возьму из запаса: {0} ({1})", [resLabel(stack.kind, stack.tier), stack.n]) : _t(" · <b class=\"warn\">подходящих ресурсов нет</b>"), i, stack ? (Profile.data.coins >= fee ? '' : 'disabled data-why="coin"') : 'disabled data-why="res"', ownNames(rc.out, Hero.tierFor(Profile.level()))]);
      }).join('');
      const dd = Profile.data, ks = alchStack(3), kfee = 150, bs = Profile.resList().filter((r) => r.kind === 'shell' && r.n >= 2).sort((a, b) => a.tier - b.tier)[0], bfee = 400;
      let extra = '';
      if (!(dd.xkeys && dd.xkeys.emerald) && !(dd.xchests && dd.xchests.emerald)) {
        const nd = dd.backpack.dust || 0;
        extra += _t("<div class=\"card\" style=\"--t:#37c46a\"><div class=\"card-body\"><span class=\"item-title\">Живой ключ <span class=\"tag\" style=\"--c:#8fd08a\">только здесь</span></span><span class=\"item-foot\">Открывает изумрудный сундук у маяка. Нужно: 3 одинаковых ресурса + каменная пыль ×2 (есть {0}) + {1}{2}</span></div>\n          <div class=\"card-act\"><button type=\"button\" data-brew-key=\"1\" {3}>Сварить</button></div></div>", [nd, money(kfee), ks ? _t(" · возьму из запаса: {0}", [resLabel(ks.kind, ks.tier)]) : _t(" — подходящих ресурсов нет"), ks && nd >= 2 ? (dd.coins >= kfee ? '' : 'disabled data-why="coin"') : 'disabled data-why="res"']);
      }
      if (dd.diary && !dd.breath && !(dd.xchests && dd.xchests.obsidian)) {
        extra += _t("<div class=\"card\" style=\"--t:#4fa3d8\"><div class=\"card-body\"><span class=\"item-title\">Зелье подводного дыхания <span class=\"tag\" style=\"--c:#8fd08a\">по дневнику</span></span><span class=\"item-foot\">На один нырок к серебряному сундуку. Нужно: 2 ракушки одного цвета{0} + {1}</span></div>\n          <div class=\"card-act\"><button type=\"button\" data-brew-breath=\"1\" {2}>Сварить</button></div></div>", [bs ? _t(" (возьму из запаса: {0})", [resLabel(bs.kind, bs.tier)]) : _t(" — ракушек нет (выпадают из крабов и речных тварей)"), money(bfee), bs ? (dd.coins >= bfee ? '' : 'disabled data-why="coin"') : 'disabled data-why="res"']);
      }
      const specialArt = (key) => typeof Art !== 'undefined' && Art.has(key) ? `<span class="alch-special-art"><img src="${Art.url(key)}" alt="" draggable="false"></span>` : '';
      extra = extra.replace('style="--t:#37c46a"><div class="card-body">', 'style="--t:#37c46a">' + specialArt('items/key-emerald') + '<div class="card-body">')
        .replace('style="--t:#4fa3d8"><div class="card-body">', 'style="--t:#4fa3d8">' + specialArt('items/potion-breath') + '<div class="card-body">');
      if (dd.breath) extra += _t("<p class=\"hint\">Зелье подводного дыхания готово — ныряйте у серебряного сундука.</p>");
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Алхимик\">{0}\n        <div class=\"screen-body tavern-body\"{1}><div class=\"npc-row\"><span class=\"npc-portrait\">{2}</span>\n          <div class=\"npc-say\"><b>Тётушка Жабка, алхимик</b><p class=\"hint\">{3}</p></div></div>\n          {4}\n          <div class=\"card-list\">{5}{6}</div>\n          <h3>Эликсиры</h3><p class=\"hint\">Эликсиры пьются в бою, в любой свой ход, бесплатно (ход не тратится): Сила — на один ход, перед ударом; Броня, Блок, Рикошет, Ярость и Хитрость — на 10 ходов; Жизнь — сразу, раз в ход; Камни и Превращение — сразу, раз в 3 хода. Нужно {7 одинаковый ресурс|одинаковых ресурса|одинаковых ресурсов} цвета эликсира и монеты за работу. Одна варка Силы даёт два эликсира; остальные — по одному.</p>\n          {8}\n          <div class=\"card-list\">{9}</div></div></div>", [head(_t("Алхимик")), sceneStyle('alchemist'), npcPortrait('alchemist', '#6f8a4a', '#f2d24a'), s.msg || _t("Ква! Неси добычу — сварю такое, чего в Лавке не купишь."), tipBox('alchemist', _t("Здесь же варятся «Живой ключ» и зелье подводного дыхания — карточки появляются, когда они нужны по поручениям.")), extra, cards, Elixirs.need(1), tierPicker(Math.max(1, Hero.tierFor(Profile.level())), s.etier || 1, 'elix-tier'), elixShelf(s)]);
    },
    click(b) {
      const s = st.alchemist, d = b.dataset;
      if (d.brewDismiss) { s.receipt = null; b.closest('.brew-receipt').remove(); return; }
      if (shelfClick(d)) return;
      if (d.sh === 'pay' && d.shId === 'alchemist') {
        const bk = basketOf('alchemist'), plan = planOrder(elixUnits(bk));
        if (!basketCount('alchemist') || plan.problem || !takeOrder(plan)) return;
        let n = 0; for (const [key, q] of Object.entries(bk)) { const [kind, tr] = key.split(':'); const out=q*Elixirs.brewOutput(kind); Profile.addElixir(kind, Number(tr), out); n += out; }
        st.alchemist.basket = {};
        s.msg = _t("Готово: {0}. Ква!", [_nn(n, 'эликсир', 'эликсира', 'эликсиров')]);
        const entries = Object.entries(bk);
        const [kind, tier] = entries[0][0].split(':');
        const label = entries.length === 1 ? Elixirs.KINDS[kind].name + ' × ' + n + ' · ' + Tiers.get(Number(tier)).name : _nn(n, 'эликсир', 'эликсира', 'эликсиров');
        return brewComplete(s, label + ' — ' + _t("в сумке"), plan.coins, Elixirs.icon(kind, Number(tier)));
      }
      if (d.elixTier !== undefined) { s.etier = Number(d.elixTier); return changed(); }
      if (d.brewKey) {
        const ks = alchStack(3);
        if (!ks || Profile.data.coins < 150 || (Profile.data.backpack.dust || 0) < 2 || !Profile.takeRes(ks.kind, ks.tier, 3)) return;
        Profile.spend(150); Profile.data.backpack.dust -= 2;
        Profile.data.xkeys = Profile.data.xkeys || {}; Profile.data.xkeys.emerald = true; Profile.save();
        s.msg = _t("Готово: «Живой ключ» шевелится в ладони. Неси к изумрудному сундуку у маяка. Ква!");
        return brewComplete(s, _t("Живой ключ") + ' × 1', 150);
      }
      if (d.brewBreath) {
        const bs = Profile.resList().filter((r) => r.kind === 'shell' && r.n >= 2).sort((a, b) => a.tier - b.tier)[0];
        if (!bs || Profile.data.coins < 400 || !Profile.takeRes(bs.kind, bs.tier, 2)) return;
        Profile.spend(400); Profile.data.breath = true; Profile.save();
        s.msg = _t("Готово: зелье подводного дыхания. Выпьешь у серебряного сундука — хватит на один нырок. Ква!");
        return brewComplete(s, _t("Зелье подводного дыхания") + ' × 1', 400);
      }
      if (d.elixBrew !== undefined) {
        if(!Elixirs.KINDS[d.elixBrew]||Elixirs.KINDS[d.elixBrew].noBrew)return;
        const et = s.etier || 1, res = elixStack(et, d.elixBrew), fee = Elixirs.price(et, d.elixBrew), out=Elixirs.brewOutput(d.elixBrew);
        if (!res || Profile.data.coins < fee || !Profile.takeRes(res.kind, res.tier, Elixirs.need(et))) return;
        Profile.spend(fee); Profile.addElixir(d.elixBrew, et, out);
        s.msg = _t("Готово: {0}, цвет «{1}». Ква!", [Elixirs.KINDS[d.elixBrew].name, Tiers.get(et).name]);
        return brewComplete(s, Elixirs.KINDS[d.elixBrew].name + ' × '+out+' · ' + Tiers.get(et).name + ' — ' + _t("в сумке"), fee, Elixirs.icon(d.elixBrew, et));
      }
      if (d.brew === undefined) return;
      const rc = RECIPES[Number(d.brew)], stack = alchStack(rc.res, rc.out), fee = alchFee(rc);
      if (!stack || Profile.data.coins < fee || !Profile.takeRes(stack.kind, stack.tier, rc.res)) return;
      Profile.spend(fee);
      Profile.addConsumable(rc.out, rc.n);
      s.msg = _t("Готово: {0} × {1}. Ква!", [Gear.CONSUMABLES[rc.out].name, rc.n]);
      return brewComplete(s, Gear.CONSUMABLES[rc.out].name + ' × ' + rc.n + ' — ' + _t("в сумке"), fee, itemIcon(rc.out));
    },
  };

  /* =============== ТОРГОВЫЕ РЯДЫ (1.3.0): объявления о продаже =============== */
  const MK_KINDS = [['item', _t("Вещи")], ['res', _t("Ресурсы")], ['cons', _t("Расходники")], ['ammo', _t("Боеприпасы")]];
  function applyMarketQuery() {
    const q=String(st.market.q||'').trim().toLocaleLowerCase(); let count=0;
    root.querySelectorAll('[data-mk-pick]').forEach(b=>{const show=!q||b.textContent.toLocaleLowerCase().includes(q);b.hidden=!show;if(show)count++;});
    const el=root.querySelector('.market-count');if(el)el.textContent=_t("Найдено: {0}",[count]);
  }
  function mkAssets(kind) {
    if (kind === 'item') return Profile.data.items.filter((e) => Profile.canSellItem(e.uid)).map((e) => ({ key: e.uid, have: 1, name: Gear.item(e).name, icon: itemIcon('', '', e.id), tier: e.tier, entry: e }));
    if (kind === 'res') return Profile.resList().map((r) => ({ key: r.kind + ':' + r.tier, have: r.n, name: resLabel(r.kind, r.tier), icon: MonsterArt.resIcon(r.kind, r.tier), tier: r.tier }));
    if (kind === 'cons') return Gear.heldCons(Profile.data.backpack).map(([k, c]) => ({ key: k, have: Profile.data.backpack[k], name: c.name, icon: itemIcon(k), unit: consPrice(Gear.parseCons(k).base) }));
    return Ammo.stocks((k) => Profile.ammo(k)).map((k) => ({ key: k, have: Profile.ammo(k), name: Ammo.stockName(k), icon: Ammo.icon(k), unit: ammoPrice(Ammo.parse(k).kind) }));
  }
  const lotIcon = (lot) => lot.kind === 'item' ? itemIcon('', '', lot.entry.id) : lot.kind === 'res' ? MonsterArt.resIcon(lot.key.split(':')[0], Number(lot.key.split(':')[1])) : lot.kind === 'cons' ? itemIcon(lot.key) : Ammo.icon(lot.key);
  function mkTake(kind, a, n) {
    if (kind === 'item') return Profile.takeSaleItem(a.key);
    if (kind === 'res') { const [k, t] = a.key.split(':'); return Profile.takeRes(k, Number(t), n); }
    return Profile.takeTradeStock(kind,a.key,n);
  }
  function mkReturn(lot) {
    if (lot.kind === 'item') return Profile.addItem(lot.entry);
    if (lot.kind === 'res') { const [k, t] = lot.key.split(':'); return Profile.addRes(k, Number(t), lot.n); }
    return Profile.returnTradeStock(lot.kind,lot.key,lot.n,lot.basis);
  }
  const market = {
    html() {
      const s = st.market, M = Profile.data.market || { lots: [], log: [] };
      const sold = Profile.marketTick();
      if (sold.length) s.msg = _t("Продано: ") + sold.map((l) => _t("{0}{1} за {2}", [l.name, l.n > 1 ? ' × ' + l.n : '', MonsterArt.moneyHtml(l.price)])).join(', ');
      let body;
      if (s.tab === 'lots') {
        const lots = M.lots.map((l) => _t("<div class=\"card\" style=\"--t:#c9b48a\">{0}<div class=\"card-body\"><span class=\"item-title\">{1}{2}</span>\n            <span class=\"item-foot\">Цена: {3} · {4}</span></div>\n          <div class=\"card-act\"><button type=\"button\" data-mk-withdraw=\"{5}\">Снять</button></div></div>", [lotIcon(l), l.name, l.n > 1 ? ' × ' + l.n : '', money(l.price), Market.etaText(l.price, l.fair), l.id])).join('') || _t("<p class=\"hint\">Лотов нет. Выставьте что-нибудь на вкладке «Выставить».</p>");
        const log = M.log.map((r) => _t("<div class=\"bag-row\"><span>{0} — {1}{2} за {3}</span></div>", [new Date(r.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }), r.name, r.n > 1 ? ' × ' + r.n : '', money(r.price)])).join('') || _t("<p class=\"hint\">Продаж ещё не было.</p>");
        const max=Village.maxLots(Profile.data.village);
        body = `<section class="market-overview market-lots-overview"><div><b>${_t("Мои лоты")}</b><strong>${M.lots.length} / ${max}</strong><progress value="${M.lots.length}" max="${max}" aria-label="${_t("Мои лоты")}"></progress></div></section>` + _t("<h3>Ваши лоты ({0}/{1})</h3><div class=\"card-list\">{2}</div><h3>Проданное</h3>{3}", [M.lots.length, max, lots, log]);
      } else if (s.tab === 'trader') {
        body = traderBody();
      } else {
        const assets = mkAssets(s.kind);
        const a = assets.find((x) => x.key === s.sel) || null;
        const list = assets.map((x) => `<button type="button" class="btile ${a && a.key === x.key ? 'on' : ''}" data-mk-pick="${x.key}" ${x.tier ? `style="--c:${tierColor(x.tier)}"` : ''}>${x.icon}<span>${x.name}${x.have > 1 ? ' × ' + x.have : ''}</span></button>`).join('') || _t("<p class=\"hint\">Здесь пока нечего выставить.</p>");
        let panel = _t("<p class=\"hint\">Выберите, что продать.</p>");
        if (a) {
          const n = s.kind === 'item' ? 1 : Math.min(a.have, s.qty === 'all' ? a.have : s.qty);
          const fair = Market.fairUnit(s.kind, a.key, a.entry, ['cons','ammo'].includes(s.kind) ? Profile.stockUnit(s.kind,a.key,n) : a.unit) * n, price = Math.max(1, Math.round(fair * s.mult)), fee = Market.fee(price, Village.feeRate(Profile.data.village));
          const qty = s.kind === 'item' ? '' : `<div class="qty-picker">${[1, 5, 10, 'all'].map((q) => `<button type="button" class="qs ${s.qty === q ? 'on' : ''}" data-mk-qty="${q}">${q === 'all' ? _t("все") : '×' + q}</button>`).join('')}</div>`;
          const prices = `<div class="qty-picker">${Market.PRICE_STEPS.map((m) => `<button type="button" class="qs ${s.mult === m ? 'on' : ''}" data-mk-mult="${m}">${money(Math.max(1, Math.round(fair * m)))}</button>`).join('')}</div>`;
          const full = (M.lots || []).length >= Village.maxLots(Profile.data.village);
          panel = _t("<div class=\"pick-detail\"><b>{0} × {1}</b>{2}\n            <p class=\"hint\">Цена за лот (справедливая — {3}):</p>{4}\n            <p class=\"hint\">{5}. Сбор за место: {6} — не возвращается.</p>\n            {7}\n            <div class=\"pick-act\"><button type=\"button\" class=\"primary\" data-mk-list=\"1\" {8}>Выставить за {9}</button></div></div>", [a.name, n, qty, money(fair), prices, Market.etaText(price, fair), money(fee), full ? _t("<p class=\"hint warn\">Не больше {0 лота|лотов|лотов} одновременно.</p>", [Village.maxLots(Profile.data.village)]) : '', !full && Profile.data.coins >= fee ? '' : 'disabled', money(price)]).replace('<div class="pick-detail">',`<div class="pick-detail market-detail"><span class="market-product-art">${a.icon}</span>`);
        }
        body = _t("<div class=\"tabs sub\">{0}</div>\n          <div class=\"two-col\"><div class=\"bag-grid\">{1}</div><div>{2}</div></div>\n          <p class=\"hint\">Надетые вещи не выставляются — сначала снимите их в оружейной.</p>", [MK_KINDS.map(([k, label]) => `<button type="button" class="${k === s.kind ? 'on' : ''}" data-mk-kind="${k}">${label}</button>`).join(''), list, panel]).replace('<div class="two-col">',`<div class="market-search"><input type="search" data-mkq value="${escText(s.q||'')}" placeholder="${_t("Поиск по имени")}" aria-label="${_t("Поиск по имени")}"><span class="market-count"></span></div><div class="two-col market-sell">`);
      }
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Торговые ряды\">{0}{1}\n        <div class=\"screen-body tavern-body\"{2}>{3}<p class=\"hint\">Здесь выставляют объявления о продаже. Пока покупатели — странствующие купцы: чем ближе цена к справедливой, тем быстрее купят. Когда у игры появится сервер, ваши лоты увидят другие игроки.</p>\n        {4}{5}</div></div>", [head(_t("Торговые ряды")), tabs([['lots', _t("Мои лоты")], ['sell', _t("Выставить")], ['trader', _t("Торговец")]], s.tab), sceneStyle('market'), typeof Art !== 'undefined' && Art.hasNpc('merchant') ? _t("<div class=\"npc-row\"><span class=\"npc-portrait\">{0}</span><div class=\"npc-say\"><b>Странствующий купец</b><p class=\"hint\">Присматриваюсь к объявлениям: чем справедливее цена, тем быстрее куплю.</p></div></div>", [Art.npcPortrait('merchant')]) : '', s.msg ? `<div class="gear-toast">${s.msg}</div>` : '', body]);
    },
    click(b) {
      const s = st.market, d = b.dataset;
      if (d.tab) { s.tab = d.tab; s.msg = ''; return render(); }
      if (d.trBuy) { const deal = traderBuy(d.trBuy); s.msg = deal ? _t("Обмен состоялся.") : _t("Не получилось: не хватает ресурсов."); return changed(); }
      if (d.mkKind) { s.kind = d.mkKind; s.sel = null; s.qty = 1; s.mult = 1; s.q=''; return render(); }
      if (d.mkPick) { s.sel = d.mkPick; s.msg = ''; return render(); }
      if (d.mkQty) { s.qty = d.mkQty === 'all' ? 'all' : Number(d.mkQty); return render(); }
      if (d.mkMult) { s.mult = Number(d.mkMult); return render(); }
      if (d.mkList) {
        const a = mkAssets(s.kind).find((x) => x.key === s.sel);
        const M = Profile.data.market;
        if (!a || M.lots.length >= Village.maxLots(Profile.data.village)) return;
        const n = s.kind === 'item' ? 1 : Math.min(a.have, s.qty === 'all' ? a.have : s.qty);
        const fair = Market.fairUnit(s.kind, a.key, a.entry, ['cons','ammo'].includes(s.kind) ? Profile.stockUnit(s.kind,a.key,n) : a.unit) * n, price = Math.max(1, Math.round(fair * s.mult)), fee = Market.fee(price, Village.feeRate(Profile.data.village));
        if (Profile.data.coins < fee) return;
        const taken=mkTake(s.kind,a,n); if(!taken)return;
        Profile.spend(fee);
        const lot = Market.makeLot(s.kind, s.kind === 'item' ? a.entry.uid : a.key, n, price, fair, a.entry);
        lot.name = a.name;
        if (taken.basis) lot.basis=taken.basis;
        M.lots.push(lot);
        Profile.save();
        s.sel = null; s.msg = _t("Выставлено: {0}{1} за {2}", [a.name, n > 1 ? ' × ' + n : '', money(price)]);
        return changed();
      }
      if (d.mkWithdraw) {
        const M = Profile.data.market, lot = M.lots.find((l) => l.id === d.mkWithdraw);
        if (!lot) return;
        M.lots = M.lots.filter((l) => l !== lot);
        mkReturn(lot);
        Profile.save();
        s.msg = _t("Снято с продажи: {0}", [lot.name]);
        return received(lot.kind === 'item' ? [lot.entry] : []);
      }
    },
  };

  /* =============== СПРАВКА «КАК ИГРАТЬ» (1.4.7) =============== */
  const help = {
    html() {
      const spells = (typeof MAGICS !== 'undefined' && typeof Balance !== 'undefined')
        ? Object.entries(Balance.spellUnlock).filter(([k]) => MAGICS[k]).sort((a, b) => a[1] - b[1]).map(([k, lv]) => _t("{0} — с {1}-го цвета", [MAGICS[k].name, Math.ceil(lv / 10)])).join('; ') : '';
      const blds = Object.entries(Unlocks.NEED).sort((a, b) => a[1] - b[1]).map(([id, n]) => _t("{0} — после {1}", [Unlocks.NAMES[id], _nn(n, 'победы', 'побед', 'побед')])).join('; ');
      const card = (t, body, art = '') => `<div class="card quest-card help-card"><div class="card-body"><span class="item-title">${t}</span>${art ? `<div class="help-art">${art}</div>` : ''}<span class="item-foot help-text">${body}</span></div></div>`;
      // 1.6.0: справка с картинками — камни, заклинания (плитки с иконками), вещи, питомец, эликсиры
      const gemsOf = (types, cls = '') => types.map((t) => `<span class="ha-gem ${cls}">${GEM_SVG[t]}</span>`).join('');
      const artBattle = `<span class="ha-ex">${gemsOf(['ruby', 'ruby', 'ruby'])}<small>${_t("3 камня — удар")}</small></span><span class="ha-ex">${gemsOf(['emerald', 'emerald', 'emerald', 'emerald'])}<small>${_t("4 и больше — ещё ход")}</small></span>`;
      const spellTiles = (typeof MAGICS !== 'undefined' && typeof Balance !== 'undefined' && typeof spellIconHtml === 'function')
        ? `<div class="help-spells">${Object.entries(Balance.spellUnlock).filter(([k]) => MAGICS[k]).sort((a, b) => a[1] - b[1]).map(([k, lv]) => `<div class="hs-tile" title="${String(MAGICS[k].tip || '').replace(/"/g, '&quot;')}"><span class="hs-ico">${spellIconHtml(k, 'help-' + k)}</span><b>${MAGICS[k].name}</b><small>${_t("с {0}-го цвета", [Math.ceil(lv / 10)])}</small></div>`).join('')}</div>` : '';
      let artGear = '', artPet = '', artElix = '';
      try { artGear = Gear.itemsFor(Profile.data.faction).slice(0, 5).map((b) => `<span class="ha-ico">${itemIcon(b.type, '', b.id)}</span>`).join(''); } catch (err) { /* без картинок */ }
      try { const hp = Profile.homePet(); if (hp) artPet = `<span class="ha-ico big">${(typeof Art !== 'undefined' && Art.has('pets/' + hp.speciesId)) ? `<img src="${Art.url('pets/' + hp.speciesId)}" alt="">` : MonsterArt.bust(Pets.donorOf(hp.speciesId), hp.tier)}</span>`; } catch (err) { /* без картинок */ }
      try { artElix = [Elixirs.ORDER[0]].map((k) => `<span class="ha-ico">${Elixirs.icon(k, 4)}</span>`).join('') + ['potion', 'elixir', 'dust'].filter((k) => Gear.CONSUMABLES[k]).map((k) => `<span class="ha-ico">${itemIcon(k)}</span>`).join(''); } catch (err) { /* без картинок */ }
      return _t("<div class=\"modal\" role=\"dialog\" aria-label=\"Как играть\">{0}\n        <div class=\"screen-body tavern-body\"><p class=\"hint\">Короткая справка. Всё, что не открыто, игра подсказывает сама — по мере прохождения.</p><div class=\"cards\">\n        {1}\n        {2}\n        {3}\n        {4}\n        {5}\n        {6}\n        {7}\n        {8}\n        </div></div></div>", [head(_t("Как играть")) + `<div class="wiki-link"><button type="button" class="primary" data-wopen>${_t("База знаний: все правила и числа")}</button></div>`, card(_t("Бой"), _t("Меняйте местами два соседних камня, чтобы собрать линию из трёх и больше камней одного цвета. Собранные камни бьют врага и копятся для заклинаний. Линия из четырёх и больше камней даёт дополнительный ход. Над ходом можно думать сколько угодно; при желании в меню включается «Таймер хода»: 30 секунд на ход, три пропуска подряд — и бой проигран. «Ур.» везде — уровень героя: у существа — на каком уровне бой идёт на равных, у вещи — с какого её можно надеть. Цвет задаёт десяток: цвет 4 — это уровни 31–40, новое существо этого цвета начинает с Ур.31 и растёт до Ур.40."), artBattle), card(_t("Заклинания"), _t("Кнопки магии — рядом с полем; цена указана в камнях разных цветов (подсказка — по нажатию или наведению). Новое заклинание в бою подсвечено, пока вы его не нажмёте."), spellTiles), card(_t("Снаряжение"), _t("Вещи надеваются в оружейной вашего дома. В дорогу берутся эликсиры, расходники и боеприпасы (кнопка «Сумка»)."), artGear), card(_t("Питомцы и яйца"), _t("Победив зверя достаточное число раз, его можно приручить. Питомник: выбор спутника, уход и инкубатор. Яйца редких питомцев падают с грифона, виверны и саламандры."), artPet), card(_t("Эликсиры и зелья"), _t("Алхимик варит зелья и эликсиры из добытых ресурсов. Эликсиры пьются в бою в любой свой ход и ход не тратят: одни действуют 10 ходов, Сила — один ход, остальные мгновенные (Жизнь — раз в ход, Камни и Превращение — раз в 3 хода). Боевые расходники лечат и усиливают прямо в бою."), artElix), card(_t("Задания"), _t("У трактирщика, мельника, тюленя на маяке и старьёвщика есть поручения с наградами. Строка «Следующая цель» внизу карты подскажет, что делать сейчас.")), card(_t("Сундуки побережья"), _t("На восточном и западном берегу стоят цветные сундуки. Ключи — за поручения тюленя, старьёвщика и алхимика. Серебряный сундук на дне открывается после трёх цветных.")), card(_t("Когда что открывается"), _t("Здания открываются по числу побед: {0}. Остальные доступны сразу.", [blds]))]);
    },
    click(b) { if (b.dataset.wopen !== undefined) open('wiki'); },
  };
  /* =============== УЛУЧШЕНИЯ ДЕРЕВНИ И ГАРДЕРОБ (1.5.1) =============== */
  // 1.7.0: оборона деревни в осаде растёт с уровнем Ратуши
  const siegeLine = () => {
    const L = Village.lvl(Profile.data.village, 'hall'), D = Siege.defense(L), N = Siege.defense(Math.min(Siege.HALL_MAX, L + 1));
    return `<p class="hint">${_t("Оборона от осады (Ратуша {0}): башни снимают {1}% ХП с врага перед боем, осада длится {2} мин., унесут не больше {3}% добычи. Следующий уровень Ратуши: {4}% / {5} мин. / {6}%. Осада приходит раз в сутки.", [L, Math.round(D.volley * 100), D.minutes, Math.round(D.theft * 100), Math.round(N.volley * 100), N.minutes, Math.round(N.theft * 100)])}</p>`;
  };
  /* =============== 1.8.9: промыслы, дом, почта, странствующий торговец (js/crafts.js, decor.js, mail.js, trader.js) =============== */
  const evNow = () => Events.current(Date.now(), new Date().getTimezoneOffset());
  const evBanner = () => { const e = evNow(), now=Date.now(), tz=new Date().getTimezoneOffset(), end=Events.endsAt(now,tz), week=7*86400000;
    const art={hunt:'medal-arena',games:'medal-lines',travel:'medal-visit',craft:'medal-craft'}[e.id];
    const when=new Date(end).toLocaleDateString(typeof I18N!=='undefined'&&I18N.lang==='en'?'en-US':'ru-RU',{day:'numeric',month:'short'});
    return `<section class="event-week event-week-panel" data-week-event="${e.id}"><img src="art/ui/${art}.webp" alt=""><div><b>${_t("Событие недели: {0}", [e.name()])}</b><p>${e.desc()}.</p><small>${_t("До окончания события: {0}",[when])}</small><progress value="${Math.max(0,Math.min(week,week-(end-now)))}" max="${week}" aria-label="${_t("До окончания события: {0}",[when])}"></progress></div></section>`; };
  const craftsState = () => (Profile.data.crafts = Crafts.clean(Profile.data.crafts));
  const decorState = () => (Profile.data.decor = Decor.clean(Profile.data.decor));
  const giftsState = () => (Profile.data.gifts = Gifts.clean(Profile.data.gifts));
  const giftIc = (it) => (typeof Art !== 'undefined' && Art.has('gifts/' + it.id)) ? `<img class="decor-ic" src="${Art.url('gifts/' + it.id)}" alt="" draggable="false">` : it.icon;
  const mailState = () => (Profile.data.mail = Mail.clean(Profile.data.mail));
  const traderState = () => (Profile.data.trader = Trader.clean(Profile.data.trader));
  const unitP = () => Math.max(1, Profile.consumablePrice('potion'));
  const hm = (ms) => { const m = Math.ceil(ms / 60000), h = Math.floor(m / 60); return h ? _t("{0} ч {1} мин", [h, m % 60]) : _t("{0} мин", [m]); };
  function mailCtx() {
    const d = Profile.data;
    return { wins: d.wins || 0, level: Profile.level(), battles: (d.stats && d.stats.battles) || 0, medals: Profile.medals().length, pet: !!d.pet, trophies: typeof RareHunt !== 'undefined' ? RareHunt.trophyCount(d) : 0, decor: Decor.ownCount(decorState()), puzzle: (d.puzzle && d.puzzle.total) || 0, dungeon: (d.tower && d.tower.best) || 0 };
  }
  function mailSync() { const m = mailState(); const fresh = Mail.sync(m, mailCtx(), Date.now()); if (fresh.length) Profile.save(); return m; }
  function giftText(g) {
    const parts = [];
    if (g.p) parts.push(money(g.p * unitP()));
    for (const [k, n] of Object.entries(g.cons || {})) parts.push(`${Gear.CONSUMABLES[k].name} × ${n}`);
    return parts.join(', ');
  }
  function giveGift(g) { if (g.p) Profile.addCoins(g.p * unitP()); for (const [k, n] of Object.entries(g.cons || {})) Profile.addConsumable(k, n); }
  function craftReward(id) {
    const r = Crafts.reward(id, unitP(), Hero.tierFor(Profile.level()));
    if (evNow().id === 'craft') { if (r.coins) r.coins = Math.round(r.coins * Events.mul('craft', 'craft')); if (r.res) r.res = [r.res[0], r.res[1], r.res[2] + 1]; }
    return r;
  }
  function craftRewardText(id) {
    const r = craftReward(id);
    if (r.coins) return money(r.coins);
    if (r.res) return `${Bestiary.RESOURCES[r.res[0]].name} × ${r.res[2]}`;
    return `${Gear.CONSUMABLES[r.cons[0]].name} × ${r.cons[1]}`;
  }
  function craftsBody() {
    const c = craftsState(), now = Date.now(), day = Daily.today();
    const cards = Crafts.IDS.map((id) => {
      const J = Crafts.JOBS[id], cost = Crafts.cost(id, unitP()), left = Crafts.left(c, id, day);
      let foot = `${J.desc()}<br>${_t("Вложить: {0} · вернётся: {1} · время: {2} ч · сборов сегодня осталось: {3}", [money(cost), craftRewardText(id), J.hours, left])}`, act;
      if (Crafts.ready(c, id, now)) act = `<button type="button" class="primary" data-cr-take="${id}">${_t("Забрать")}</button>`;
      else if (Crafts.running(c, id)) { act = `<button type="button" disabled>${_t("Ещё {0}", [hm(Crafts.msLeft(c, id, now))])}</button>`; }
      else if (left <= 0) act = `<button type="button" disabled>${_t("До завтра")}</button>`;
      else act = `<button type="button" ${Profile.data.coins >= cost ? '' : 'disabled'} data-cr-start="${id}">${_t("Начать")}</button>`;
      const running = Crafts.running(c,id), ready = Crafts.ready(c,id,now);
      const state = ready ? 'ready' : running ? 'active' : left<=0 ? 'spent' : 'available';
      const duration = J.hours*Crafts.HOUR;
      return `<div class="card town-craft" data-town-craft="${id}" data-town-state="${state}"><span class="town-art"><img src="${Art.url('map/'+id)}" alt=""></span><div class="card-body"><span class="item-title">${J.name()}</span><span class="item-foot">${foot}</span>${running ? `<progress value="${Math.max(0,Math.min(duration,duration-Crafts.msLeft(c,id,now)))}" max="${duration}" aria-label="${escText(J.name())}"></progress>` : ''}</div><div class="card-act">${act}</div></div>`;
    }).join('');
    return `${evBanner()}<p class="hint">${_t("Поставили дело — можно заниматься другим, а потом вернуться и забрать. Идёт и тогда, когда игра закрыта.")}</p><div class="card-list">${cards}</div>`;
  }
  const decorIc = (it) => (typeof Art !== 'undefined' && Art.has('decor/' + it.id)) ? `<img class="decor-ic" src="${Art.url('decor/' + it.id)}" alt="" draggable="false">` : it.icon;
  function homeBody() {
    const d = decorState();
    const slotTile = (sl) => { const id = d.put[sl], it = id && Decor.BY_ID[id]; return `<div class="home-slot${it ? ' on' : ''}"><span class="hs-ic">${it ? decorIc(it) : '＋'}</span><b>${Decor.SLOT_NAME[sl]()}</b><small>${it ? it.name() : _t("пусто")}</small>${it ? `<button type="button" data-dc-clear="${sl}">${_t("Убрать")}</button>` : ''}</div>`; };
    const row = (it) => {
      const own = Decor.owns(d, it.id), on = d.put[it.slot] === it.id;
      const act = own ? (on ? `<button type="button" disabled>${_t("Стоит")}</button>` : `<button type="button" data-dc-put="${it.id}">${_t("Поставить")}</button>`)
        : `<button type="button" ${Profile.data.coins >= it.price ? '' : 'disabled'} data-dc-buy="${it.id}">${_t("Купить")}: ${money(it.price)}</button>`;
      return `<div class="card" style="--t:#c9b48a"><div class="card-body"><span class="item-title">${decorIc(it)} ${it.name()}${on ? ' ✓' : ''}</span><span class="item-foot">${Decor.SLOT_NAME[it.slot]()}</span></div><div class="card-act">${act}</div></div>`;
    };
    const tr = Decor.trophies(Profile.data).map((t) => { const m = Bestiary.MONSTERS[t.id]; const ti = typeof Art !== 'undefined' && Art.has('items/trophy-' + t.id) ? `<img class="trophy-ic" src="${Art.url('items/trophy-' + t.id)}" alt="" width="28" height="28"> ` : ''; return `<li>${ti}${m ? m.name : t.id} × ${t.n}</li>`; }).join('');
    return `<p class="hint">${_t("Украшения силу не дают — это просто красиво. Заполнены места: {0} из 6; украшений в коллекции: {1}. Все шесть мест — титул «Хозяин дома», десять украшений — «Коллекционер».", [Decor.filled(d), Decor.ownCount(d)])}</p>
      <div class="home-slots">${Decor.SLOTS.map(slotTile).join('')}</div>
      <h3>${_t("Зал трофеев")}</h3>${tr ? `<ul class="arena-list">${tr}</ul>` : EmptyArt.html('trophy', _t("Зал трофеев пока пуст"), _t("Редкие звери, которые раз в неделю бродят по карте, оставляют трофеи."))}
      <h3>${_t("Украшения")}</h3><div class="card-list">${Decor.ITEMS.map(row).join('')}</div>`;
  }
  function mailBody() {
    const m = mailSync(), esc2 = (x) => String(x).replace(/</g, '&lt;');
    const list = m.box.slice().reverse().map((e) => {
      const l = Mail.BY_ID[e.id], g = l.gift, wasNew = !e.read;
      return `<div class="card letter${wasNew ? ' new' : ''}" style="--t:#c9b48a"><span class="town-art"><img src="art/ui/note-seal.webp" alt=""></span><div class="card-body"><span class="item-title">${esc2(l.subject())}</span><span class="item-foot"><i>${esc2(l.from())}</i><br>${esc2(l.body())}${g ? `<br>${_t("Подарок: {0}", [giftText(g)])}` : ''}</span></div>${g ? `<div class="card-act">${e.claimed ? `<button type="button" disabled>${_t("Получено")}</button>` : `<button type="button" class="primary" data-ml-claim="${e.id}">${_t("Забрать")}</button>`}</div>` : ''}</div>`;
    }).join('');
    for (const e of m.box) e.read = true;                       // открытая вкладка — все письма прочитаны (подарки остаются)
    return `<p class="hint">${_t("Письма от жителей деревни и от самой игры. Письма между игроками появятся, когда у игры будет сервер.")}</p><div class="card-list">${list || `<p class="hint">${_t("Писем пока нет.")}</p>`}</div>
      <h3>${_t("Подарки")}</h3>${giftsBody()}`;
  }
  // 2.3.6: Подарки — коллекционные декорации (своей стороны стены, пока без отправки другому игроку — задел на будущее).
  // Себе за монеты, показываются на Стене доблести/Визитке героя рядом с медалями.
  function giftsBody() {
    const g = giftsState();
    const row = (it) => {
      const own = Gifts.owns(g, it.id), noteId = g.note[it.id] || 'none';
      const noteOpts = Gifts.NOTES.map((n) => `<option value="${n.id}"${noteId === n.id ? ' selected' : ''}>${n.text()}</option>`).join('');
      const act = own
        ? `<label class="hint">${_t("Подпись")}: <select data-gf-note="${it.id}">${noteOpts}</select></label>`
        : `<button type="button" ${Profile.data.coins >= it.price ? '' : 'disabled'} data-gf-buy="${it.id}">${_t("Купить")}: ${money(it.price)}</button>`;
      return `<div class="card" style="--t:#c9b48a"><div class="card-body"><span class="item-title">${giftIc(it)} ${it.name()}${own ? ' ✓' : ''}</span></div><div class="card-act">${act}</div></div>`;
    };
    return `<p class="hint">${_t("Коллекционные подарки — силу не дают, просто красиво. Куплены — видны на Стене доблести и в Визитке героя. Отправить другому игроку по нику можно будет, когда появятся сетевые имена; пока подарки идут только себе.")}</p>
      <div class="card-list">${Gifts.ITEMS.map(row).join('')}</div>`;
  }
  function traderBody() {
    const now = Date.now(), at = Trader.at(now, new Date().getTimezoneOffset()), T = Trader.sync(traderState(), at.cycle);
    if (!at.active) {
      const when = new Date(at.nextAt).toLocaleDateString(typeof I18N !== 'undefined' && I18N.lang === 'en' ? 'en-US' : 'ru-RU', { day: 'numeric', month: 'long' });
      return `<section class="market-overview trader-overview"><img src="art/npc/trader-portrait.webp" alt=""><div><b>${_t("Торговец")}</b><strong>${when}</strong><p>${_t("Странствующий торговец появляется раз в десять дней и стоит два дня. Следующий приход — {0}. Он меняет редкие товары на ресурсы: копите шкуры, кости и руду.", [when])}</p></div></section>`;
    }
    const pools = { runes: Runes.SHOP, eggs: Object.keys(Pets.EGGS), res: Object.keys(Bestiary.RESOURCES) };
    const nameOf = (g) => g.type === 'rune' ? Runes.CATALOG[g.id].name : g.type === 'egg' ? Pets.EGGS[g.id].name : Gear.CONSUMABLES[g.id].name;
    const rows = Trader.stock(at.cycle, pools).map((deal) => {
      const have = resAny(deal.give.kind), can = have >= deal.give.n && Trader.canBuy(T, deal.id);
      const act = !Trader.canBuy(T, deal.id) ? `<button type="button" disabled>${_t("Продано")}</button>` : `<button type="button" ${can ? '' : 'disabled'} data-tr-buy="${deal.id}">${_t("Обменять")}</button>`;
      const g=deal.get,key=g.type==='rune'?'runes/'+g.id:g.type==='egg'?'items/pet-egg-'+g.id:null;
      const icon=key&&Art.has(key)?`<img src="${Art.url(key)}" alt="">`:g.type==='cons'?itemIcon(g.id):'';
      const state=!Trader.canBuy(T,deal.id)?'sold':can?'ready':'missing';
      return `<div class="card trader-offer" data-tr-state="${state}"><span class="trader-offer-art">${icon}</span><div class="card-body"><span class="item-title">${nameOf(g)}${g.n > 1 ? ' × ' + g.n : ''}</span><div class="trader-exchange">${MonsterArt.resIcon(deal.give.kind,1)}<span>${_t("Отдать: {0} × {1} (любого цвета) · у вас: {2}", [Bestiary.RESOURCES[deal.give.kind].name, deal.give.n, have])}</span></div><progress value="${Math.min(have,deal.give.n)}" max="${deal.give.n}" aria-label="${escText(Bestiary.RESOURCES[deal.give.kind].name)}"></progress></div><div class="card-act">${act}</div></div>`;
    }).join('');
    return `<section class="market-overview trader-overview"><img src="art/npc/trader-portrait.webp" alt=""><div><b>${_t("Торговец")}</b><strong>${hm(Math.max(0,at.endsAt-now))}</strong><p>${_t("Торговец у ворот до {0}. Каждый товар — один раз за визит.", [new Date(at.endsAt).toLocaleDateString(typeof I18N !== 'undefined' && I18N.lang === 'en' ? 'en-US' : 'ru-RU', { day: 'numeric', month: 'long' })])}</p></div></section><div class="card-list">${rows}</div>`;
  }
  function traderBuy(id) {
    const at = Trader.at(Date.now(), new Date().getTimezoneOffset()); if (!at.active) return null;
    const T = Trader.sync(traderState(), at.cycle);
    const deal = Trader.stock(at.cycle, { runes: Runes.SHOP, eggs: Object.keys(Pets.EGGS), res: Object.keys(Bestiary.RESOURCES) }).find((x) => x.id === id);
    if (!deal || !Trader.canBuy(T, id) || resAny(deal.give.kind) < deal.give.n) return null;
    takeResAny(deal.give.kind, deal.give.n); Trader.mark(T, id);
    const g = deal.get;
    if (g.type === 'rune') Profile.addRune(g.id, g.n); else if (g.type === 'egg') Profile.addEgg(g.id); else Profile.addConsumable(g.id, g.n);
    Profile.save(); return deal;
  }

  function portraitChoice() {
    const kind = Factions.heroKind(Profile.data.faction, Profile.data.gender);
    if (!Figures.hasGift(kind)) return '';
    const active = Figures.wearsGift(kind) ? 'winter' : 'classic';
    const preview = st.village.portraitPreview || active;
    const face = preview === 'classic' ? Figures.avatar(kind,Profile.gear()) : Figures.ownAvatar(kind,null,true);
    const option = (key,label) => `<button type="button" data-preview-face="${key}" aria-pressed="${preview===key}" class="${preview===key?'primary':''}" style="min-height:44px;white-space:normal">${label}${active===key?' ✓':''}</button>`;
    return `<section style="text-align:center;padding:12px;background:#211609;border:1px solid #9c743c;border-radius:12px">
      <h3>Портрет героя</h3>
      <div style="display:flex;justify-content:center;align-items:center;gap:12px">
      <div style="width:clamp(84px,20vh,136px);aspect-ratio:1;margin:8px 0;overflow:hidden;border-radius:50%;border:2px solid #dba956">${face}</div>
      ${preview==='winter'?`<div style="width:clamp(84px,20vh,136px);aspect-ratio:1">${Figures.winterFigure(kind)}</div>`:''}</div>
      <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px">${option('classic','Обычный')}${option('winter','Зимний рыцарь')}</div>
      <p class="hint">Портрет и фигурка меняют только внешний вид.</p>
      <button type="button" style="min-height:44px" class="primary" data-apply-face="${preview}" ${active===preview?'disabled':''}>${active===preview?'Выбран':'Применить'}</button>
    </section>`;
  }
  const village = {
    html() {
      const s = st.village, V = Profile.data.village || {}, C = Profile.data.cosmetics, ht = Hero.tierFor(Profile.level());
      const card = (title, foot, act = '', color = '#c9b48a') => `<div class="card" style="--t:${color}"><div class="card-body"><span class="item-title">${title}</span><span class="item-foot">${foot}</span></div>${act ? `<div class="card-act">${act}</div>` : ''}</div>`;
      let body;
      if (s.tab === 'build') {
        const cards = Village.IDS.map((id) => {
          const I = Village.INFO[id], n = Village.lvl(V, id), nx = Village.next(V, id, ht);
          const dots = `<span class="vg-pips" role="img" aria-label="${n} / ${Village.maxOf(id)}">${'<i class="on"></i>'.repeat(n)}${'<i></i>'.repeat(Village.maxOf(id) - n)}</span>`;
          const pic = (typeof Art !== 'undefined' && Art.url && Art.url('map/' + id)) ? `<span class="vg-pic"><img src="${Art.url('map/' + id)}" alt="" loading="lazy" decoding="async"></span>` : '';
          const now = n ? I.perk(n) : _t("пока без улучшений");
          let act, foot = `${I.unit}<br>${now}`;
          if (!nx) act = `<span class="hint">${_t("Максимум")}</span>`;
          else {
            foot = `${I.unit}<br><span class="vg-step"><span class="vg-now">${now}</span> <b aria-hidden="true">→</b> <span class="vg-next">${I.perk(nx.level)}</span></span>`;
            const can = nx.ok && Profile.data.coins >= nx.cost;
            act = `<button type="button" ${can ? '' : 'disabled'} data-vg-buy="${id}">${_t("Улучшить")}: ${money(nx.cost)}</button>`;
            if (!nx.ok) foot += `<br><span class="hint warn">${_t("Открывается с цвета «{0}»", [Tiers.get(nx.reqTier).name])}</span>`;
            else if (!can) foot += `<br><span class="hint warn">${_t("Не хватает монет")}: ${money(nx.cost - Profile.data.coins)}</span>`;
          }
          return card(`${I.name} ${dots}`, foot, act).replace('<div class="card"', '<div class="card vg-card"').replace('<div class="card-body">', pic + '<div class="card-body">');
        }).join('');
        const levels=Village.IDS.reduce((sum,id)=>sum+Village.lvl(V,id),0), max=Village.IDS.reduce((sum,id)=>sum+Village.maxOf(id),0);
        body = `<section class="town-overview"><img src="art/map/hall.webp" alt=""><div><b>${_t("Улучшения деревни")}</b><span>${levels} / ${max}</span><progress max="${max}" value="${levels}" aria-label="${_t("Улучшения деревни")}"></progress></div></section><p class="hint">${_t("Золото можно вложить в деревню: улучшения остаются навсегда и принадлежат только вам: в общей деревне каждый игрок пользуется своими уровнями. Уровни 1–5 открываются с 2-го, 4-го, 6-го, 8-го и 10-го цвета героя, уровни 6–10 — с обсидианового, и стоят всё дороже.")}</p>${siegeLine()}<div class="card-list">${cards}</div>`;
      } else if (s.tab === 'crafts') { body = craftsBody();
      } else if (s.tab === 'home') { body = homeBody();
      } else if (s.tab === 'mail') { body = mailBody();
      } else {
        const storyDone = !!(Profile.data.story && Profile.data.story.shards && Profile.data.story.shards.b5);
        const row = (kind, it) => {
          const own = Village.owns(C, kind, it.id), on = C[kind === 'titles' ? 'title' : 'frame'] === it.id;
          const locked = it.story && !storyDone;
          const act = own ? `<button type="button" data-vg-eq="${kind}:${on ? '' : it.id}">${on ? _t("Снять") : _t("Надеть")}</button>`
            : it.earn ? `<button type="button" disabled>${_t("Не получено")}</button>`
            : it.arena ? `<button type="button" disabled>${_t("Арена: {0}", [World.RANKS[it.arena]])}</button>`
            : it.season ? `<button type="button" disabled>${_t("Сезон арены: {0}", [World.RANKS[World.SEASON_TITLE_RANK]])}</button>`
            : `<button type="button" ${Profile.data.coins >= it.price && !locked ? '' : 'disabled'} data-vg-cos="${kind}:${it.id}">${_t("Купить")}: ${money(it.price)}</button>`;
          const art = kind==='frames' ? 'ui/frame-'+it.id : it.arena ? 'ui/rank-'+(it.arena+1) : 'ui/medal-visit';
          const pic = Art.has(art) ? `<span class="town-art"><img src="${Art.url(art)}" alt="" loading="lazy" decoding="async"></span>` : '';
          return card(`${it.name}${on ? ' ✓' : ''}`, locked ? _t("Откроется после победы над Древним драконом") : own ? (it.arena || it.season ? _t("Получено на арене") : it.earn ? _t("Получено") : _t("Куплено")) : it.earn ? `${_t("Как получить")}: ${it.how}` : it.arena ? _t("Награда за ранг арены") : it.season ? _t("Награда за сезон арены") : '', act, it.color || '#c9b48a').replace('<div class="card"',`<div class="card town-wardrobe" data-town-state="${on?'equipped':own?'owned':locked||it.earn||it.arena||it.season?'locked':'available'}"`).replace('<div class="card-body">',pic+'<div class="card-body">');
        };
        body = `${portraitChoice()}<p class="hint">${_t("Титулы и рамки портрета силу не меняют — это просто красиво.")}</p>
          <h3>${_t("Титулы")}</h3><div class="card-list">${(() => {
            const grp = (t) => t.earn && (t.earn.decor || t.earn.decorOwn || t.earn.stones) ? _t("За дом") : t.arena || t.season ? _t("Арена") : !t.earn ? _t("Продаются в Гардеробе") : t.earn.group ? _t("За медали") : (t.earn.medal || t.earn.explore) ? _t("За мир") : t.earn.tier ? _t("По цвету героя") : _t("Редкие: боссы дальних земель");
            const groups = [];
            for (const t of Village.TITLES) { const g = grp(t); let G = groups.find((x) => x.g === g); if (!G) groups.push(G = { g, list: [] }); G.list.push(t); }
            return groups.map((G) => {
              const have = G.list.filter((t) => Village.owns(C, 'titles', t.id)).length;
              const open = titleOpen[G.g] !== undefined ? titleOpen[G.g] : have > 0;
              return `<details class="tgroup" data-g="${G.g}"${open ? ' open' : ''}><summary class="tgrp">${G.g} <small>${have} / ${G.list.length}</small></summary>${G.list.map((t) => row('titles', t)).join('')}</details>`;
            }).join('');
          })()}</div>
          <h3>${_t("Рамки портрета")}</h3><div class="card-list">${Village.FRAMES.map((f) => row('frames', f)).join('')}</div>`;
      }
      const title = ({mail:_t("Почта"), wardrobe:_t("Гардероб"), crafts:_t("Промыслы"), home:_t("Дом")})[s.tab] || _t("Улучшения деревни");
      return `<div class="modal" role="dialog" aria-label="${title}">${head(title)}${tabs([['build', _t("Здания")], ['wardrobe', _t("Гардероб")], ['crafts', _t("Промыслы")], ['home', _t("Дом")], ['mail', Mail.unread(mailSync()) && s.tab !== 'mail' ? _t("Почта ({0})", [Mail.unread(mailState())]) : _t("Почта")]], s.tab)}
        <div class="screen-body tavern-body">${s.msg ? `<div class="gear-toast">${s.msg}</div>` : ''}${body}</div></div>`;
    },
    click(b) {
      const s = st.village, d = b.dataset;
      if (d.tab) delete s.portraitPreview;
      if (d.previewFace || d.applyFace) {
        const key = d.previewFace || d.applyFace;
        if (s.tab !== 'wardrobe' || !['classic','winter'].includes(key) ||
            !Figures.hasGift(Factions.heroKind(Profile.data.faction,Profile.data.gender))) return;
        if (d.previewFace) { s.portraitPreview = key; return render(); }
        Profile.data.cosmetics.portrait = key;
        delete s.portraitPreview;
        Profile.save();
        MapView.refreshPlayerArt();
        MapView.renderHud();
        return changed();
      }
      if (d.tab) { s.tab = d.tab; s.msg = ''; return render(); }
      if (d.crStart || d.crTake) {
        const c = craftsState(), now = Date.now(), day = Daily.today();
        if (d.crStart) {
          const cost = Crafts.cost(d.crStart, unitP());
          if (Profile.data.coins < cost) return;
          const r = Crafts.start(c, d.crStart, now, day);
          if (r.ok) { Profile.spend(cost); s.msg = _t("Дело поставлено: {0}", [Crafts.JOBS[d.crStart].name()]); Profile.save(); return changed(); }
          return;
        }
        const id = d.crTake, rw = craftReward(id);
        if (Crafts.collect(c, id, now, day).ok) {
          if (rw.coins) Profile.addCoins(rw.coins); else if (rw.res) Profile.addRes(rw.res[0], rw.res[1], rw.res[2]); else Profile.addConsumable(rw.cons[0], rw.cons[1]);
          s.msg = _t("Забрано: {0}", [craftRewardText(id)]); Profile.save(); return changed();
        }
        return;
      }
      if (d.dcBuy) { const dd = decorState(), it = Decor.BY_ID[d.dcBuy]; if (it && Decor.buy(dd, it.id, Profile.data.coins).ok) { Profile.data.coins -= it.price; s.msg = _t("Куплено и поставлено: {0}", [it.name()]); Profile.save(); return changed(); } return; }
      if (d.dcPut) { const dd = decorState(); if (Decor.put(dd, d.dcPut)) { Profile.save(); return render(); } return; }
      if (d.dcClear) { const dd = decorState(); if (Decor.clear(dd, d.dcClear)) { Profile.save(); return render(); } return; }
      if (d.mlClaim) { const g = Mail.claim(mailState(), d.mlClaim); if (g) { giveGift(g); s.msg = _t("Подарок получен: {0}", [giftText(g)]) + rewardBadges({ coins: g.p ? g.p * unitP() : 0, cons: g.cons }); Profile.save(); return changed(); } return; }
      if (d.gfBuy) { const gg = giftsState(), it = Gifts.BY_ID[d.gfBuy]; if (it && Gifts.buy(gg, it.id, Profile.data.coins).ok) { Profile.data.coins -= it.price; s.msg = _t("Куплено: {0}", [it.name()]); Profile.save(); return changed(); } return; }
      if (d.vgBuy) {
        if (Profile.buyVillage(d.vgBuy)) { const I = Village.INFO[d.vgBuy]; s.msg = _t("Улучшено: {0} — {1}", [I.name, I.perk(Village.lvl(Profile.data.village, d.vgBuy))]); return changed(); }
        return;
      }
      if (d.vgCos) { const [kind, id] = d.vgCos.split(':'); if (Profile.buyCosmetic(kind, id)) { Profile.equipCosmetic(kind, id); s.msg = _t("Куплено и надето"); return changed(); } return; }
      if (d.vgEq) { const [kind, id] = d.vgEq.split(':'); Profile.equipCosmetic(kind, id || null); if (typeof onEconomyChanged === 'function') onEconomyChanged(); return render(); }
    },
  };

  /* =============== 1.5.4: АРЕНА — Арена теней и Испытание дня (World) =============== */
  // 1.7.4: награда за прошедший сезон выдаётся при входе в окно арены (один раз).
  function payPending(a) {
    const p = a.pending;
    if (!p) return;
    a.pending = null;
    Profile.addCoins(p.coins);
    let msg = _t("Итог сезона {0}: лучший ранг — {1}. Награда: {2}", [World.seasonLabel(p.season), World.RANKS[p.best], money(p.coins)]);
    if (p.title) {
      const C = Profile.data.cosmetics = Profile.data.cosmetics || {titles:[],frames:[],title:null,frame:null};
      if (!C.titles.includes('seasonChamp')) { C.titles.push('seasonChamp'); msg += ' ' + _t("Титул «{0}» — в Гардеробе Ратуши", [Village.TITLES.find((t) => t.id === 'seasonChamp').name]); }
    }
    st.arena.msg = msg; Profile.save();
  }
  const duelOn = () => typeof Net !== 'undefined' && !!(Net.current && Net.current.remote && Net.current.remote.enabled);   // 1.9.x: вкладка «Игроки» только при подключении к серверу
  function arenaState() {
    const d = Profile.data, a = d.arena = Object.assign(World.freshArena(), d.arena || {});
    World.arenaSync(a, Daily.today(), Hero.tierFor(Profile.level()));
    payPending(a);
    // An old or incomplete opponent must not be passed to the portrait renderer.
    if (!a.next || !Factions.ORDER.includes(a.next.faction)) { a.next = World.shadow(a.rank, Profile.level()); a.next.nick = Names.randomStarName(); }
    return a;
  }
  function challengeState() {
    const d = Profile.data, day = Daily.today(), c = d.challenge = Object.assign(World.freshChallenge(), d.challenge || {});
    if (c.day !== day) { c.day = day; c.tries = 0; c.best = 0; }
    return c;
  }
  const runState = () => { const r = Profile.data.run = Run.clean(Profile.data.run); return r; };
  const arenaMetric = (key,label,value) => `<div class="arena-metric" data-arena-metric="${key}"><small>${label}</small><b>${value}</b></div>`;
  const arenaModePanel = (kind,art,title,detail,metrics,progress='') => `<section class="arena-rank arena-mode-panel" data-arena-mode="${kind}"><div class="arena-mode-art"><img src="art/ui/${art}.webp" alt=""></div><div class="arena-mode-copy"><b>${title}</b>${detail ? `<small>${detail}</small>` : ''}${progress}</div>${metrics ? `<div class="arena-metrics">${metrics}</div>` : ''}</section>`;
  const arenaProgress = (value,max,label) => `<progress value="${Math.max(0,Math.min(max,value))}" max="${Math.max(1,max)}" aria-label="${escText(label)}"></progress>`;
  const arenaRankPanel = (a) => {
    const max = a.rank >= World.RANKS.length - 1;
    const left = Math.max(0, World.ARENA_DAILY - a.fights);
    return `<section class="arena-rank arena-rank-panel"><div class="arena-rank-art">${rankEmblem(a.rank)}</div><div class="arena-rank-copy"><b>${World.RANKS[a.rank]}</b>${max ? `<small>${_t("Максимальный ранг")}</small>` : `<span class="stars" aria-label="${a.stars}/${World.STARS}">${'★'.repeat(a.stars)}${'☆'.repeat(World.STARS - a.stars)}</span><small>${_t("Следующий ранг")}: ${World.RANKS[a.rank+1]}</small><progress max="${World.STARS}" value="${a.stars}" aria-label="${_t("Следующий ранг")}"></progress>`}</div><div class="arena-metrics">${arenaMetric('wins',_t("Победы"),a.wins)}${arenaMetric('losses',_t("Поражения"),a.losses)}${arenaMetric('reward',_t("Осталось боёв с наградой"),left+'/'+World.ARENA_DAILY)}</div></section>`;
  };
  const arenaFace = (faction,gender) => Figures.avatar(Factions.heroKind(faction, gender), null);
  const arenaVersus = (nx) => {
    const d = Profile.data, F = Factions.get(nx.faction), own = Factions.get(d.faction);
    return `<section class="arena-versus"><div class="arena-fighter" data-side="hero"><span class="arena-fighter-label">${_t("Ваш герой")}</span><span class="arena-fig">${arenaFace(d.faction,d.gender)}</span><b>${escText(d.name || _t("Герой"))}</b><small>${own ? own.name : ''}</small><span class="arena-fighter-level">${_t("Уровень")} <b>${Profile.level()}</b></span></div><span class="arena-vs" aria-hidden="true">VS</span><div class="arena-fighter" data-side="opponent"><span class="arena-fighter-label">${_t("Противник")}</span><span class="arena-fig">${arenaFace(nx.faction,nx.gender)}</span><b>${escText(nx.nick)}</b><small>${F.name}</small><span class="arena-fighter-level">${_t("Уровень")} <b>${nx.level}</b></span><small>${_t("Ум")}: ${nx.ai}</small></div></section>`;
  };
  const arena = {
    html() {
      if (!Factions.ORDER.includes(Profile.data.faction)) return lockedModal(_t("Арена"), _t("Сначала выберите народ героя."));
      const s = st.arena;
      const pvp = typeof window !== 'undefined' && window.hmEnterArena ? `<section class="hm-pvp">
        <h3>Мультиплеер</h3><div class="hm-pvp-actions">
        <button type="button" class="primary" data-arena="online">Играть с соперником</button>
        <button type="button" data-arena="invite">Пригласить друга</button>
        <button type="button" data-arena="history">История боёв</button></div></section>` : '';
      if (pvp && !Unlocks.isOpen(Profile.data,'arena')) return `<div class="modal" role="dialog" aria-label="Арена">${head(_t("Арена"))}
        <div class="screen-body">${pvp}<p class="hint">Арена теней · ${Unlocks.reason(Profile.data,'arena')}</p></div></div>`;
      let body;
      if (s.tab === 'shadows') {
        const a = arenaState(), nx = a.next, rule = World.arenaRule(Daily.today());
        const rv = a.revenge, revLeft = World.REVENGE_DAILY - (a.revs || 0);
        const titles = Object.entries(World.RANK_TITLES).map(([r, id]) => `<li class="${a.best >= Number(r) ? 'ok' : ''}">${rankEmblem(Number(r))}${World.RANKS[r]} — «${Village.TITLES.find((t) => t.id === id).name}»</li>`).join('');
        body = `<details class="shadow-help"><summary>${_t("Тени · бой против ИИ")}</summary><p class="hint">${_t("Тени — копии героев других народов под управлением ИИ. Победа — звезда, три звезды — новый ранг. Поражение снимает звезду, но ранг не отнимает. Питомцы на арену не ходят.")}</p></details>
          ${earlyGame() ? '' : arenaRankPanel(a)}
          ${arenaVersus(nx)}
          <div class="arena-rule"><span class="arena-rule-art">${MonsterArt.coinIcon('gold')}</span><div><b>${rule.name}</b><small>${rule.desc}</small><strong class="arena-rule-reward">${_t("Победа при условии дня: монет на {0}% больше.", [Math.round(World.RULE_BONUS * 100)])}</strong></div></div>
          <div class="arena-act"><button type="button" class="primary" data-arena="fight">${_t("В бой")}</button><button type="button" data-arena="reroll">${_t("Другой противник")}</button>
            ${rv ? `<button type="button" data-arena="revenge" ${revLeft > 0 ? '' : 'disabled'}>${_t("Реванш: {0} ({1})", [escText(rv.nick), revLeft])}</button>` : ''}</div>
          ${earlyGame() ? '' : `<h3>${_t("Титулы за ранги")}</h3><ul class="arena-list">${titles}</ul>`}`;
      } else if (s.tab === 'players') {
        if (!st.duel.vAsked) { st.duel.vAsked = true; try { if (typeof claimLiveRewards === 'function') claimLiveRewards(); } catch (e) { /* без связи */ } }
        const D = st.duel, lv = Profile.level();
        const rows = (D.list || []).map((o, i) => { const c = o.card, F = Factions.get(c.faction);
          return `<div class="arena-foe"><span class="arena-fig">${Figures.avatar(Factions.heroKind(c.faction, c.gender), null)}</span>
            <div><b>${escText(c.nick)}</b><small>${_t("Тень игрока: {0} · уровень {1} · ранг {2}", [F ? F.name : '', c.level, World.RANKS[Math.min(c.rank || 0, World.RANKS.length - 1)]])}</small></div>
            <button type="button" class="primary" data-arena="duel-fight" data-i="${i}">${_t("Вызвать")}</button></div>`; }).join('');
        const pvp = Object.assign({ wins: 0, losses: 0 }, Profile.data.pvp || {}), pr = typeof Tourney !== 'undefined' ? Tourney.pvpRank(pvp.wins) : null;
        const pvpLine = pr ? `<div class="arena-rank"><b>${_t("Живые бои: победы {0}, поражения {1}", [pvp.wins, pvp.losses])}</b><small>${pr.rank ? _t("Ранг: {0}", [_t(pr.rank.name)]) : _t("Ранга пока нет")}${pr.next ? ' · ' + _t("До «{0}»: ещё {1}", [_t(pr.next.name), pr.left]) : ''}</small></div>` : '';
        body = pvpLine + `<p class="hint">${_t("Тени живых игроков: их настоящие вещи и умения, бой идёт с ИИ вместо соперника, поэтому ждать, пока он зайдёт в игру, не нужно. Показываем тех, кто близок вам по уровню. Награда и звёзды — как на арене теней.")}</p>
          <div class="arena-act">${D.live ? `<button type="button" class="primary" disabled>${D.live === 'wait' ? _t("Ищем соперника…") : _t("Подключаемся…")}</button><button type="button" data-arena="live-cancel">${_t("Отмена")}</button>` : `<button type="button" class="primary" data-arena="live-find">${_t("Живой бой")}</button>`}</div>
          <div class="arena-act"><button type="button" class="primary" data-arena="duel-find"${D.busy || D.live ? ' disabled' : ''}>${D.busy ? _t("Ищем…") : _t("Найти соперников (уровень {0})", [lv])}</button></div>
          ${D.msg ? `<p class="hint">${escText(D.msg)}</p>` : ''}${rows}`;
      } else if (s.tab === 'tourney') {
        const T = typeof TourneyClient !== 'undefined' ? TourneyClient : null;
        if (T && !T.started) { T.start(); }
        const S = T ? T.state : null, tv = S && S.tour, when = (ts) => new Date(ts).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        const hint = `<p class="hint">${_t("Турнир живых игроков: все выходят с одинаковым уровнем ({0}) и одинаковыми вещами, поэтому решают ходы и заклинания. Питомец, расходники, эликсиры, умения и вещи из рюкзака не участвуют. Проиграл — выбыл; победитель получает титул и монеты.", [tv ? tv.level : 50])}</p>`;
        if (!tv) body = hint + `<p class="hint">${S && S.msg ? escText(S.msg) : _t("Загрузка…")}</p>`;
        else {
          const me = tv.me, bracket = (tv.rounds || []).map((r, i) => `<div class="tr-round"><b>${_t("Раунд {0}", [i + 1])}</b>` + r.map((m) => `<div class="tr-match"><span class="${m.w && m.w === m.a ? 'ok' : ''}">${escText(m.a || '—')}</span> <small>${_t("против")}</small> <span class="${m.w && m.w === m.b ? 'ok' : ''}">${escText(m.b || _t("(пропуск)"))}</span></div>`).join('') + '</div>').join('');
          let st1 = '', act = '';
          if (tv.state === 'open') {
            const sec = T.secondsToStart(), mm = Math.floor(sec / 60), h = Math.floor(mm / 60);
            st1 = `<b>${_t("Начало: {0}", [when(tv.startAt)])}</b><small>${h > 0 ? _t("До начала: {0} ч {1} мин", [h, mm % 60]) : _t("До начала: {0} мин", [mm])} · ${_t("Записано: {0} из {1}", [tv.size, 16])}</small>`;
            act = tv.joined ? `<p class="hint">${_t("Вы записаны. Не закрывайте игру: бой начнётся сам, когда подойдёт очередь.")}</p><div class="arena-act"><button type="button" data-arena="tour-leave">${_t("Выйти из турнира")}</button></div>`
              : `<div class="arena-act"><button type="button" class="primary" data-arena="tour-join"${S.busy ? ' disabled' : ''}>${_t("Записаться")}</button></div>`;
          } else if (tv.state === 'running') {
            const out = me && me.out;
            st1 = `<b>${_t("Турнир идёт: раунд {0}", [tv.round])}</b><small>${_t("Участников: {0}", [tv.size])}</small>`;
            act = !tv.joined ? `<p class="hint">${_t("Запись закрыта. Следующий турнир — позже.")}</p>` : out ? `<p class="hint">${_t("Вы вылетели в раунде {0}. Спасибо за игру!", [out])}</p>` : (() => {
              const mt = me && me.match;
              if (mt && mt.state === 'wait') {
                const sec = T.secondsLeft(mt.deadline);
                const line = S.msg === 'lost' || !mt.meOnline ? _t("Связь потеряна — возвращайтесь: бой с {0} начнётся, как только вы подключитесь. Осталось {1} с, потом — поражение.", [escText(mt.opp), sec])
                  : mt.oppOnline ? _t("Бой с {0} вот-вот начнётся…", [escText(mt.opp)])
                    : _t("Ждём соперника {0}: у него нет связи. Осталось {1} с, потом вам засчитают победу.", [escText(mt.opp), sec]);
                return `<p class="hint">${line}</p>`;
              }
              return `<p class="hint">${_t("Оставайтесь в игре: ваш бой начнётся сам.")}</p>`;
            })();
          } else if (tv.state === 'done') st1 = `<b>${_t("Турнир окончен")}</b>`;
          const lastc = S.last && S.last.champion ? `<p class="hint">${_t("Последний чемпион: {0}", [escText(S.last.champion)])}</p>` : '';
          body = hint + `<div class="arena-rank">${st1}</div>${act}${S.msg ? `<p class="hint">${escText(S.msg)}</p>` : ''}${bracket ? `<h3>${_t("Сетка")}</h3>${bracket}` : ''}${lastc}`;
        }
      } else if (s.tab === 'rating') {
        const R = st.rating = st.rating || { period: 'all', data: {}, busy: false, msg: '' };
        if (!R.seasonAsked) { R.seasonAsked = true; try { if (typeof claimSeasonRewards === 'function') claimSeasonRewards(); } catch (e) { /* без связи */ } }
        const per = [['all', _t("Общий")], ['week', _t("Неделя")], ['month', _t("Месяц")], ['year', _t("Год")], ['depth', _t("Глубина")], ['cweek', _t("Сезон: неделя")], ['cmonth', _t("Сезон: месяц")], ['folk', _t("Народы")]];
        const dt = R.data[R.period];
        if (!dt && !R.busy && !R.msg) {
          const rem = Net.current && Net.current.remote, p0 = R.period;
          if (rem && rem.rating && (p0 !== 'depth' || rem.depth) && (p0.charAt(0) !== 'c' || rem.seasonBoard) && (p0 !== 'folk' || rem.factions)) { R.busy = true; Promise.resolve(p0 === 'folk' ? rem.factions() : p0 === 'depth' ? rem.depth() : p0.charAt(0) === 'c' ? rem.seasonBoard(p0 === 'cweek' ? 'week' : 'month') : rem.rating(p0)).then((r) => { R.busy = false; if (r) R.data[p0] = r; else R.msg = _t("Нет связи с сервером. Попробуйте позже."); if (Screens.isOpen && Screens.arenaTab() === 'rating') render(); }).catch(() => { R.busy = false; R.msg = _t("Нет связи с сервером. Попробуйте позже."); if (Screens.isOpen) render(); }); }
        }
        const seas = R.period === 'cweek' || R.period === 'cmonth';
        const folk = R.period === 'folk';
        const rows = dt && folk ? dt.list.map((r) => `<tr class="${r.faction === dt.me ? 'me' : ''}"><td>${dt.list.indexOf(r) + 1}</td><td>${escText(Factions.get(r.faction).name)}</td><td>${(r.score > 0 ? '+' : '') + r.score}</td><td>${r.players}</td></tr>`).join('') : dt && seas ? dt.list.map((r) => `<tr class="${r.me ? 'me' : ''}"><td>${r.place}</td><td>${escText(r.nick)}</td><td>${(r.score > 0 ? '+' : '') + r.score}</td><td>${r.games}</td></tr>`).join('') : dt && R.period === 'depth' ? dt.list.map((r) => `<tr class="${r.me ? 'me' : ''}"><td>${r.place}</td><td>${escText(r.nick)}</td><td>${r.floor}</td></tr>`).join('') : dt ? dt.list.map((r) => `<tr class="${r.me ? 'me' : ''}"><td>${r.place}</td><td>${escText(r.nick)}</td><td>${R.period === 'all' ? r.elo : (r.score > 0 ? '+' : '') + r.score}</td><td>${r.wins}/${r.losses}</td></tr>`).join('') : '';
        const seasHint = seas && dt ? (() => {
          const left = Math.max(0, Math.ceil((dt.end - dt.now) / 86400000)), pt = dt.prev && dt.prev.top && dt.prev.top.length ? dt.prev.top.map((x) => `${x.place}. ${escText(x.nick)} (${x.score > 0 ? '+' : ''}${x.score})`).join(' · ') : _t("никого");
          return `<p class="hint">${_t("Сезон закончится через {0} дн. В начале нового очки обнуляются. В зачёт идут игроки, сыгравшие от {1 боя|боёв|боёв}; тройка лучших получает награду, победитель — титул. Прошлый сезон: {2}", [left, dt.minGames, pt])}</p>`
            + (dt.me ? `<p class="hint">${_t("Ваше место: {0} · очки сезона: {1} · боёв: {2}", [dt.me.place, (dt.me.score > 0 ? '+' : '') + dt.me.score, dt.me.games])}</p>` : `<p class="hint">${_t("Вас пока нет в списке: сыграйте живые бои сезона.")}</p>`);
        })() : '';
        const folkHint = folk && dt ? (() => {
          const left = Math.max(0, Math.ceil((dt.end - dt.now) / 86400000)), pw = dt.prev && dt.prev.winner ? escText(Factions.get(dt.prev.winner).name) : _t("никто");
          return `<p class="hint">${_t("Битва народов: очки народа — сумма изменений рейтинга всех его игроков за неделю (бои с другими народами переносят очки победителю, бои своих ничего не меняют). Неделя закончится через {0} дн. Побеждает народ с лучшим положительным счётом, где играли хотя бы {1} игрока; его бойцы, сыгравшие от {2 боя|боёв|боёв}, получают награду. Победитель прошлой недели: {3}.", [left, dt.minPlayers, dt.minGames, pw])}</p>`
            + (dt.me ? `<p class="hint">${_t("Ваш народ: {0}", [escText(Factions.get(dt.me).name)])}</p>` : `<p class="hint">${_t("Ваш народ появится в списке после первого живого боя.")}</p>`);
        })() : '';
        const me = folk ? folkHint : seas ? seasHint : R.period === 'depth' ? (dt ? `<p class="hint">${_t("Рейтинг глубины: лучший пройденный уровень подземелья. Хранитель глубин ждёт на каждом 10-м уровне. Мой лучший уровень: {0}", [(Profile.data.tower && Profile.data.tower.best) || 0])}</p>` : '') : dt && dt.me ? `<p class="hint">${_t("Ваше место: {0} · {1}: {2} · победы/поражения: {3}/{4}", [dt.me.place, R.period === 'all' ? _t("рейтинг") : _t("очки за период"), R.period === 'all' ? dt.me.elo : dt.me.score, dt.me.wins, dt.me.losses])}</p>` : (dt ? `<p class="hint">${_t("Вас пока нет в списке: сыграйте живой бой.")}</p>` : '');
        body = `<p class="hint">${_t("Рейтинг живых боёв: за победу очки растут, за поражение — падают; победа над сильным даёт больше. Турнирные бои в рейтинг не входят. Недельный, месячный и годовой списки считаются по очкам, набранным за период. Тройка лучших прошлой недели и прошлого месяца получает монеты, победитель — ещё и титул.")}</p>
          <div class="arena-act">${per.map(([k, n]) => `<button type="button" data-arena="rate-per" data-per="${k}"${R.period === k ? ' class="primary"' : ''}>${n}</button>`).join('')}<button type="button" data-arena="rate-reload">${_t("Обновить")}</button></div>
          ${R.busy ? `<p class="hint">${_t("Загрузка…")}</p>` : ''}${R.msg ? `<p class="hint">${escText(R.msg)}</p>` : ''}${me}
          ${rows ? `<div class="rate-wrap"><table class="rate-tab"><thead><tr><th>#</th><th>${folk ? _t("Народ") : _t("Игрок")}</th><th>${folk ? _t("Очки недели") : R.period === 'depth' ? _t("Уровень") : seas ? _t("Очки сезона") : R.period === 'all' ? _t("Рейтинг") : _t("Очки")}</th>${R.period === 'depth' ? '' : folk ? `<th>${_t("Игроков")}</th>` : seas ? `<th>${_t("Боёв")}</th>` : `<th>${_t("П/Пор")}</th>`}</tr></thead><tbody>${rows}</tbody></table></div>` : ''}`;
      } else if (s.tab === 'square') {
        const Q = st.sq = st.sq || { data: null, busy: false, msg: '', draft: '' }, rem = Net.current && Net.current.remote;
        if (!Q.data && !Q.busy && !Q.msg && rem && rem.square) {
          Q.busy = true;
          Promise.resolve(rem.square()).then((r) => { Q.busy = false; if (r && r.faction) Q.data = r; else Q.msg = r && r.error === 'no-card' ? _t("Площадка откроется после первого боя на арене или в турнире: сервер должен узнать ваш народ.") : _t("Нет связи с сервером. Попробуйте позже."); if (Screens.isOpen && Screens.arenaTab() === 'square') render(); })
            .catch(() => { Q.busy = false; Q.msg = _t("Нет связи с сервером. Попробуйте позже."); if (Screens.isOpen) render(); });
        }
        const D = Q.data, ago = (t) => { const m = Math.max(0, Math.floor((D.now - t) / 60000)); return m < 1 ? _t("только что") : m < 60 ? _t("{0} мин назад", [m]) : m < 1440 ? _t("{0} ч назад", [Math.floor(m / 60)]) : _t("{0} дн. назад", [Math.floor(m / 1440)]); };
        body = `<p class="hint">${_t("Площадка народа: короткие записи игроков вашего народа — зовите на турнир, ищите напарников, хвалитесь. Записи видят только свои и хранятся неделю. Ссылки и контакты запрещены, писать можно раз в 20 секунд.")}</p>
          ${Q.busy ? `<p class="hint">${_t("Загрузка…")}</p>` : ''}${Q.msg ? `<p class="hint">${escText(Q.msg)}</p>` : ''}${Q.note ? `<p class="hint">${escText(Q.note)}</p>` : ''}
          ${D ? `<div class="arena-rank"><b>${escText(Factions.get(D.faction).name)}</b><small>${D.online.length ? _t("Сейчас в сети: {0}", [D.online.map(escText).join(', ')]) : _t("Сейчас в сети никого нет")}</small></div>
            <div class="sq-form"><input type="text" id="sq-text" class="sq-text" maxlength="${D.max}" placeholder="${_t("Ваша запись")}" value="${escText(Q.draft)}"><button type="button" class="primary" data-arena="sq-send">${_t("Написать")}</button><button type="button" data-arena="sq-reload">${_t("Обновить")}</button></div>
            ${D.posts.length ? `<ul class="arena-list sq-list">${D.posts.map((p) => `<li><b>${escText(p.nick)}</b> <small>${ago(p.at)}</small>${p.mine ? ` <button type="button" class="sq-del" data-arena="sq-del" data-id="${p.id}" aria-label="${_t("Удалить")}">✕</button>` : ` <button type="button" class="sq-del" data-arena="sq-report" data-id="${p.id}">${_t("Пожаловаться")}</button><button type="button" class="sq-del" data-arena="sq-hide" data-id="${p.id}">${_t("Скрыть автора")}</button>`}<br>${escText(p.text)}</li>`).join('')}</ul>` : `<p class="hint">${_t("Пока тихо. Напишите первым!")}</p>`}
            ${D.hidden ? `<p class="hint">${_t("Скрытых авторов: {0}.", [D.hidden])} <button type="button" class="sq-del" data-arena="sq-unhide">${_t("Показать всех")}</button></p>` : ''}` : ''}`;
      } else if (s.tab === 'run') {
        const r = runState(), T = Hero.tierFor(Profile.level()), nxt = r.on ? Run.shadow(r, Profile.level(), (Profile.data.map && Profile.data.map.seed) | 0, Factions.ORDER) : null;
        const money1 = (n) => MonsterArt.moneyHtml(n);
        body = `<p class="hint">${_t("Забег — серия боёв с тенями подряд, каждая сильнее предыдущей. За каждую победу в копилку идут монеты: после волны можно продолжить или забрать. Поражение или бегство отнимают {0}% копилки.", [Math.round((1 - Run.LOSS_KEEP) * 100)])}</p>
          ${arenaModePanel('run','medal-depth',r.on ? _t("Волна {0} из {1}", [r.wave, Run.MAX_WAVE]) : _t("Забег не начат"),_t("Рекорд: волна {0} · наибольшая копилка: {1} · забегов: {2}", [r.best || '—', r.bestPot ? money1(r.bestPot) : '—', r.runs]),'',r.on ? arenaProgress(r.wave-1,Run.MAX_WAVE,_t("Волна {0} из {1}",[r.wave,Run.MAX_WAVE])) : '')}
          ${Profile.level()>=Run.MASTER_LEVEL||r.masterBest?`<p class="hint">${_t("Рекорд мастера: волна {0}",[r.masterBest||'—'])}</p>`:''}
          ${r.on&&r.mod==='master'?`<p class="hint">${_t("Забег мастера")} · ${World.ARENA_RULES.find(x=>x.id===nxt.rule).name} · ${_t("ХП ×{0}, урон ×{1}",[nxt.master.hp.toFixed(2),nxt.master.dmg.toFixed(2)])}</p>`:''}
          ${r.on ? `<p>${_t("В копилке: {0}", [money1(r.pot)])}</p><div class="arena-foe"><span class="arena-fig">${Figures.avatar(Factions.heroKind(nxt.faction, nxt.gender), null)}</span>
            <div><b>${escText(nxt.nick)}</b><small>${_t("Тень: {0} · уровень {1} · ум {2}", [Factions.get(nxt.faction).name, nxt.level, Math.round(nxt.ai)])}</small></div></div>
            <p class="hint">${Run.left(r, Daily.today()) > 0 ? _t("Награда за эту волну: {0}", [money1(Run.waveReward(r.wave, Math.round(World.arenaCoins(Math.max(1, T), 2) * 0.5 * Run.modMult(r.mod) * Events.mul(evNow().id, 'run'))))]) : _t("Монеты за сегодня уже набраны: волны идут в рекорд без наград.")} ${_t("Монетных волн сегодня: {0}/{1}", [Run.DAILY_WAVES - Run.left(r, Daily.today()), Run.DAILY_WAVES])}</p>
            <div class="arena-act"><button type="button" class="primary" data-arena="run-next">${_t("В бой: волна {0}", [r.wave])}</button><button type="button" data-arena="run-cash">${r.pot>0?_t("Забрать {0}", [money1(r.pot)]):_t("Завершить забег")}</button></div>`
          : `<h3>${_t("Условие забега")}</h3><div class="arena-mods">${[['', _t("Без условий"), _t("обычные тени"), 1], ...Object.keys(Run.MODS).filter(id=>Run.availableMod(id,Profile.level())).map((id) => { const R = id==='master'?{name:_t("Забег мастера"),desc:_t("С уровня 71: здоровье и урон теней растут с волной, три условия чередуются.")}:World.ARENA_RULES.find((x) => x.id === id); return [id, R.name, R.desc, Run.MODS[id]]; })].map(([id, nm, ds, m]) => `<button type="button" class="arena-mod${(s.mod || '') === id ? ' on' : ''}" data-runmod="${id}" aria-pressed="${(s.mod || '') === id}"><b>${nm}</b> <em>${m > 1 ? '×' + String(m).replace('.', ',') : ''}</em><small>${ds}</small></button>`).join('')}</div>
            <p class="hint">${_t("Условие действует на весь забег; монеты за каждую волну умножаются на множитель.")}</p>
            <div class="arena-act"><button type="button" class="primary" data-arena="run-start">${_t("Начать забег")}</button></div>`}`;
      } else if (s.tab === 'puzzle') {
        const pz = Profile.data.puzzle = Puzzle.clean(Profile.data.puzzle); Puzzle.sync(pz, Daily.today());
        const g = Puzzle.game(pz, pz.day), cells = [];
        for (let i = 0; i < 36; i++) cells.push(`<button type="button" class="lh-cell${s.pzSel === i ? ' sel' : ''}${lhAnim({ preview: s.pzPreview, fall: s.pzFall }, i)}" data-pzcell="${i}" ${pz.done || s.pzPreview || s.pzFall ? 'disabled' : ''} aria-label="${_t("камень {0}", [i + 1])}">${lhStone(s.pzPreview ? s.pzPreview.typ[i] : g.typ[i], s.pzPreview ? s.pzPreview.sp[i] : g.sp[i])}</button>`);
        const star = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
        body = `<section class="puzzle-room"><p class="hint">${_t("Головоломка дня: одно поле на всех, всего {0 ход|хода|ходов}. Набирайте очки — линии из 4 дают взрывной камень ✸, из 5 — линейный ✦. Звёзды: {1} / {2} / {3 очко|очка|очков}; за каждую новую звезду — монеты (раз в день).", [Puzzle.movesOf(pz), Puzzle.STARS[0], Puzzle.STARS[1], Puzzle.STARS[2]])}</p>
          ${arenaModePanel('puzzle','medal-lines',star(pz.stars),_t("Очки: {0} · ходов осталось: {1} · рекорд: {2} · решено дней: {3}", [g.score, Puzzle.movesLeft(pz), pz.best || '—', pz.total]),'',arenaProgress(Puzzle.movesLeft(pz),Puzzle.movesOf(pz),_t("Ходов осталось: {0}",[Puzzle.movesLeft(pz)])))}
          ${pz.moves.length || pz.done ? '' : `<div class="arena-rank">${[1, 2, 3].map((n) => `<button type="button" class="${pz.lvl === n ? 'primary' : ''}" data-pzlvl="${n}">${[_t("Лёгкая: 10 ходов"), _t("Обычная: 8 ходов"), _t("Трудная: 6 ходов, награда ×1,6")][n - 1]}</button>`).join(' ')}</div>`}
          <div class="lh-coach">${Puzzle.STARS[pz.stars] ? _t("До звезды: {0} · Ходов: {1}",[Puzzle.STARS[pz.stars]-g.score,Puzzle.movesLeft(pz)]) : _t("Все звёзды собраны")}</div>
          <div class="lh-board">${cells.join('')}</div>
          ${pz.done ? `<p class="hint">${_t("На сегодня всё. Новая головоломка — завтра.")}</p>` : ''}</section>`;
      } else if (s.tab === 'results') {
        const a = arenaState(), tot = a.wins + a.losses, pct = tot ? Math.round(a.wins * 100 / tot) : 0;
        const ruleName = (id) => (World.ARENA_RULES.find((r) => r.id === id) || {}).name || '';
        const hist = (a.history || []).map((h) => `<li>${World.seasonLabel(h.s)}: <b>${World.RANKS[h.best]}</b> · ${_t("побед {0} · поражений {1}", [h.w, h.l])}</li>`).join('');
        const log = (a.log || []).map((e) => `<li class="${e.win ? 'ok' : ''}">${e.day} · ${e.win ? '✔' : '✘'} ${escText(e.nick || '')}${e.rule ? ' · ' + ruleName(e.rule) : ''}${e.rev ? ' · ' + _t("реванш") : ''}</li>`).join('');
        body = `<p class="hint">${_t("Сезон длится неделю (с понедельника). В конце недели ранг опускается на 2 ступени, а за лучший ранг сезона — монеты; с ранга «{0}» ещё и титул.", [World.RANKS[World.SEASON_TITLE_RANK]])}</p>
          ${arenaModePanel('results','medal-arena',_t("Сезон {0}", [World.seasonLabel(a.season)]),_t("Лучший ранг: {0} · побед {1} · поражений {2}", [World.RANKS[a.sBest || 0], a.sWins || 0, a.sLosses || 0]),arenaMetric('wins',_t("Победы"),a.wins)+arenaMetric('losses',_t("Поражения"),a.losses)+arenaMetric('rate','%',pct+'%'))}
          <ul class="arena-list"><li>${_t("Всего: побед {0}, поражений {1} ({2}%)", [a.wins, a.losses, pct])}</li>
            <li>${_t("Серия побед: {0} · лучшая серия: {1}", [a.streak || 0, a.bestStreak || 0])}</li>
            <li>${_t("Лучший ранг за всё время: {0}", [World.RANKS[a.best]])}</li></ul>
          ${hist ? `<h3>${_t("Прошлые сезоны")}</h3><ul class="arena-list">${hist}</ul>` : ''}
          ${log ? `<h3>${_t("Последние бои")}</h3><ul class="arena-list">${log}</ul>` : ''}`;
      } else {
        const c = challengeState(), ch = World.challengeFor(c.day), m = Bestiary.MONSTERS[ch.species], left = World.CH_TRIES - c.tries;
        const hist = Object.entries(c.history).sort().reverse().slice(0, 7).map(([k, v]) => `<li>${k}: <b>${v}</b></li>`).join('');
        body = `<p class="hint">${_t("Одно испытание на всех в этот день: то же поле, тот же противник и одинаковый герой 30-го уровня — без вещей, зелий, эликсиров и питомца. Заклинания — те, что вы уже открыли. Очки: победа — 1000, плюс за оставшееся ХП и за скорость.")}</p>
          <div class="arena-foe"><span class="arena-fig">${MonsterArt.bust(ch.species, ch.tier)}</span>
            <div><b>${m.name}</b> ${tierChip(ch.tier)}<small>${_t("Испытание {0}", [/^\d{4}-\d\d-\d\d$/.test(c.day) ? c.day.split("-").reverse().join(".") : c.day])}</small></div></div>
          ${arenaModePanel('daily','medal-daily',_t("Испытание дня"),_t("Попыток сегодня: {0} из {1} · лучший результат: {2}", [left, World.CH_TRIES, c.best || '—']),'',arenaProgress(left,World.CH_TRIES,_t("Попыток сегодня: {0} из {1} · лучший результат: {2}",[left,World.CH_TRIES,c.best||'—'])))}
          <div class="arena-act"><button type="button" class="primary" data-arena="challenge" ${left > 0 ? '' : 'disabled'}>${left > 0 ? _t("Начать попытку") : _t("Попытки закончились — до завтра")}</button><button type="button" data-arena="share" ${c.best ? '' : 'disabled'}>${_t("Скопировать результат")}</button></div>
          ${hist ? `<h3>${_t("Ваши результаты")}</h3><ul class="arena-list">${hist}</ul>` : ''}`;
      }
      return `<div class="modal" role="dialog" aria-label="${_t("Арена")}">${head(_t("Арена"))}${tabs([['shadows', _t("Арена теней")], ...(duelOn() ? [['players', _t("Игроки")], ['tourney', _t("Турнир")], ['rating', _t("Рейтинг")], ['square', _t("Площадка")]] : []), ['run', _t("Забег")], ['daily', _t("Испытание дня")], ['puzzle', _t("Головоломка")], ['results', _t("Мои результаты")]], s.tab)}
        <div class="screen-body tavern-body"${sceneStyle('arena')}>${pvp}${s.msg ? `<div class="gear-toast">${s.msg}</div>` : ''}${body}</div></div>`;   // 1.7.5: фон-колизей ui/bg-arena (картинка лежала без дела)
    },
    click(b) {
      const s = st.arena, d = b.dataset;
      if (['online','invite','history'].includes(d.arena)) return window.hmEnterArena?.(d.arena);
      { const inp = root && root.querySelector && root.querySelector('#sq-text'); if (inp && st.sq) st.sq.draft = inp.value; }
      if (d.arena === 'sq-reload') { st.sq = st.sq || { draft: '' }; st.sq.data = null; st.sq.msg = ''; st.sq.note = ''; return render(); }
      if (d.arena === 'sq-send') {
        const Q = st.sq, rem = Net.current && Net.current.remote; if (!Q || !rem || !rem.squarePost || Q.sending) return;
        const text = (Q.draft || '').trim(); if (!text) return;
        Q.sending = true;
        Promise.resolve(rem.squarePost(text)).then((r) => {
          Q.sending = false;
          if (r && r.ok) { Q.draft = ''; Q.data = null; Q.msg = ''; }
          else { const e = r && r.error; Q.msg = e === 'slow' ? _t("Слишком часто: подождите 20 секунд.") : e === 'daily' ? _t("На сегодня записей достаточно: возвращайтесь завтра.") : e === 'link' ? _t("Ссылки и контакты в записях запрещены.") : e === 'dup' ? _t("Такая запись уже есть.") : e === 'long' ? _t("Слишком длинная запись.") : e === 'flagged' || e === 'muted' ? _t("Сейчас писать нельзя.") : _t("Нет связи с сервером. Попробуйте позже."); }
          if (Screens.isOpen && Screens.arenaTab() === 'square') render();
        }).catch(() => { Q.sending = false; });
        return;
      }
      if (d.arena === 'sq-report' || d.arena === 'sq-hide' || d.arena === 'sq-unhide') {
        const rem = Net.current && Net.current.remote; if (!rem) return;
        const done = (msg) => { if (st.sq) { st.sq.data = null; st.sq.note = msg || ''; } if (Screens.isOpen && Screens.arenaTab() === 'square') render(); };
        if (d.arena === 'sq-unhide') { Promise.resolve(rem.squareUnhide && rem.squareUnhide()).then(() => done()); return; }
        if (d.arena === 'sq-hide') { Promise.resolve(rem.squareHide && rem.squareHide(Number(d.id))).then(() => done(_t("Автор скрыт: его записей вы больше не увидите."))); return; }
        Promise.resolve(rem.squareReport && rem.squareReport(Number(d.id))).then((r) => done(r && r.ok ? _t("Жалоба отправлена. Если на автора пожалуются несколько игроков, запись пропадёт, а писать он не сможет.") : r && r.error === 'daily' ? _t("На сегодня жалоб достаточно.") : _t("Нет связи с сервером. Попробуйте позже.")));
        return;
      }
      if (d.arena === 'sq-del') {
        const rem = Net.current && Net.current.remote; if (!rem || !rem.squareDelete) return;
        Promise.resolve(rem.squareDelete(Number(d.id))).then(() => { if (st.sq) { st.sq.data = null; st.sq.msg = ''; } if (Screens.isOpen && Screens.arenaTab() === 'square') render(); });
        return;
      }
      if (d.tab) { s.tab = d.tab; s.msg = ''; return render(); }
      if (d.pzlvl !== undefined) {
        const pz = Profile.data.puzzle = Puzzle.clean(Profile.data.puzzle);
        if (Puzzle.setLevel(pz, Daily.today(), +d.pzlvl)) { Profile.save(); render(); }
        return;
      }
      if (d.pzcell !== undefined) {
        const pz = Profile.data.puzzle = Puzzle.clean(Profile.data.puzzle), i = +d.pzcell; Puzzle.sync(pz, Daily.today());
        if (pz.done || s.pzPreview || s.pzFall) return;
        if (s.pzSel === undefined || s.pzSel === null) s.pzSel = i;
        else if (s.pzSel === i) s.pzSel = null;
        else {
          const from = s.pzSel, previous = Puzzle.game(pz, pz.day);
          const r = Puzzle.move(pz, pz.day, from, i);
          if (r.ok) {
            const pt = Array.from(previous.typ), ps = Array.from(previous.sp);
            const ra = Math.floor(from / 6), rb = Math.floor(i / 6), ca = from % 6, cb = i % 6;
            [pt[from], pt[i]] = [pt[i], pt[from]];
            [ps[from], ps[i]] = [ps[i], ps[from]];
            const next = Puzzle.game(pz, pz.day);
            const fall = new Set();
            for (let k = 0; k < 36; k++) if (next.typ[k] >= 0 && (next.typ[k] !== pt[k] || next.sp[k] !== ps[k])) fall.add(k);
            const preview = { typ: pt, sp: ps, kept: { [from]: { dx: cb - ca, dy: rb - ra }, [i]: { dx: ca - cb, dy: ra - rb } } };
            s.pzPreview = preview;
            setTimeout(() => {
              if (st.arena !== s || s.pzPreview !== preview) return;
              s.pzPreview = null; s.pzFall = fall; render();
              setTimeout(() => { if (st.arena === s && s.pzFall === fall) { s.pzFall = null; render(); } }, 650);
            }, 650);
            s.pzSel = null; if (r.coins) { r.coins = Math.round(scaled(r.coins) * Events.mul(evNow().id, 'puzzle')); Profile.addCoins(r.coins); Profile.addConsumable('dust', 1); s.msg = _t("Звезда! Монеты: {0}", [money(r.coins)]) + ' ' + _t("И щепотка каменной пыли для боя."); } else s.msg = ''; Profile.save(); }
          else s.pzSel = i;
        }
        return render();
      }
      if (d.runmod !== undefined) { s.mod = d.runmod; return render(); }
      if (d.arena === 'duel-find') {
        const rem = Net.current && Net.current.remote; if (!rem || st.duel.busy) return;
        st.duel.busy = true; st.duel.msg = ''; render();
        Promise.resolve()
          .then(() => (Net.current.env && Net.current.env.getCard ? rem.putCard(Net.current.env.getCard()) : false))
          .then(() => rem.opponents(Profile.level()))
          .then((list) => { st.duel.busy = false; st.duel.list = list || []; st.duel.msg = list === null ? _t("Нет связи с сервером. Попробуйте позже.") : (list.length ? '' : _t("Пока нет подходящих соперников. Позовите друзей в игру!")); render(); })
          .catch(() => { st.duel.busy = false; st.duel.msg = _t("Нет связи с сервером. Попробуйте позже."); render(); });
        return;
      }
      if (d.arena === 'rate-per') { const R = st.rating = st.rating || { period: 'all', data: {}, busy: false, msg: '' }; R.period = d.per; R.msg = ''; return render(); }
      if (d.arena === 'rate-reload') { const R = st.rating = st.rating || { period: 'all', data: {}, busy: false, msg: '' }; delete R.data[R.period]; R.msg = ''; return render(); }
      if (d.arena === 'tour-join' || d.arena === 'tour-leave') {
        const T = typeof TourneyClient !== 'undefined' ? TourneyClient : null; if (!T) return;
        if (d.arena === 'tour-leave') { T.leave().then(() => render()); return; }
        const c = Net.current.env.getCard();
        T.join({ nick: c.nick, faction: c.faction, gender: c.gender }).then((r) => { if (r && r.error) T.state.msg = r.error === 'closed' ? _t("Запись закрыта") : r.error === 'full' ? _t("Все места заняты") : _t("Не получилось записаться. Попробуйте позже."); render(); });
        return;
      }
      if (d.arena === 'live-cancel') { const D = st.duel; if (D.net) { try { D.net.leave(); D.net.close(); } catch (e) { /* уже закрыт */ } } D.net = null; D.live = null; return render(); }
      if (d.arena === 'live-find') {
        const rem = Net.current && Net.current.remote, D = st.duel; if (!rem || D.live || typeof Live === 'undefined' || typeof WebSocket === 'undefined') return;
        D.live = 'connect'; D.msg = ''; render();
        const fail = (msg) => { if (D.net) { try { D.net.close(); } catch (e) { /* уже закрыт */ } } D.net = null; D.live = null; D.msg = msg; if (Screens.isOpen) render(); };
        const card = Net.current.env.getCard();
        Promise.resolve().then(() => rem.putCard(card)).then(() => rem.liveAccess()).then((acc) => {
          if (!acc) return fail(_t("Нет связи с сервером. Попробуйте позже."));
          const net = Live.create({ url: acc.url, token: acc.token, WS: WebSocket }); D.net = net;
          net.on('ready', () => { if (D.net === net) { D.live = 'wait'; net.queue(card); if (Screens.isOpen) render(); } });
          net.on('noopp', () => fail(_t("Живых соперников рядом по уровню сейчас нет. Попробуйте позже или вызовите тень игрока.")));
          net.on('auth-fail', () => fail(_t("Нет связи с сервером. Попробуйте позже.")));
          net.on('lost', () => fail(_t("Связь с сервером потеряна.")));
          net.on('err', (m) => { if (m && m.e === 'busy') fail(_t("Вы уже в бою. Дождитесь его окончания.")); });
          net.on('matched', (m) => {
            const sh = liveBegin({ net, role: m.role, first: m.first, seed: m.seed, opp: m.opp, myCard: card });
            if (!sh) return fail(_t("Не получилось подготовить бой с этим игроком."));
            D.net = null; D.live = null;
            const a = arenaState(); World.arenaSync(a, Daily.today(), Hero.tierFor(Profile.level())); Profile.save();
            MapView.startSpecial({ id: 'bandit', tier: Hero.tierFor(sh.level), arena: sh });
          });
          net.connect();
        }).catch(() => fail(_t("Нет связи с сервером. Попробуйте позже.")));
        return;
      }
      if (d.arena === 'duel-fight') {
        const o = (st.duel.list || [])[Number(d.i)]; if (!o) return;
        const sh = Duel.toShadow(o.card, Gear.SLOTS, (e) => { try { return !!Gear.item(e); } catch (er) { return false; } });
        if (!sh) { st.duel.msg = _t("Не получилось подготовить бой с этим игроком."); return render(); }
        const a = arenaState(); World.arenaSync(a, Daily.today(), Hero.tierFor(Profile.level()));
        sh.rule = World.arenaRule(Daily.today()).id; Profile.save();
        return MapView.startSpecial({ id: 'bandit', tier: Hero.tierFor(sh.level), arena: sh });
      }
      if (d.arena === 'reroll') { const a = arenaState(); a.next = null; arenaState(); Profile.save(); s.msg = ''; return render(); }
      if (d.arena === 'fight') {
        const a = arenaState(), nx = a.next; a.next = null; s.msg = ''; nx.rule = World.arenaRule(Daily.today()).id; Profile.save();
        return MapView.startSpecial({ id: 'bandit', tier: Hero.tierFor(nx.level), arena: nx });
      }
      if (d.arena === 'revenge') {
        const a = arenaState(), rv = a.revenge;
        if (!rv || (a.revs || 0) >= World.REVENGE_DAILY) return;
        a.revs = (a.revs || 0) + 1; a.revenge = null; s.msg = ''; Profile.save();
        return MapView.startSpecial({ id: 'bandit', tier: Hero.tierFor(rv.level), arena: { ...rv, rev: true, rule: World.arenaRule(Daily.today()).id } });
      }
      if (d.arena === 'run-start' || d.arena === 'run-next') {
        const r = runState();
        if (d.arena === 'run-start') { if (r.on || !Run.availableMod(s.mod,Profile.level())) return; Run.start(r, s.mod || ''); }
        else if (!r.on) return;
        const sh = Run.shadow(r, Profile.level(), (Profile.data.map && Profile.data.map.seed) | 0, Factions.ORDER);
        Profile.save(); s.msg = '';
        return MapView.startSpecial({ id: 'bandit', tier: Hero.tierFor(sh.level), run: sh });
      }
      if (d.arena === 'run-cash') {
        const r = runState();
        if (!r.on) return;
        const c = Run.cash(r); Profile.addCoins(c); Profile.save(); s.msg = _t("Забег завершён: получено {0}.", [money(c)]); return render();
      }
      if (d.arena === 'challenge') {
        const c = challengeState();
        if (c.tries >= World.CH_TRIES) return;
        c.tries++; s.msg = ''; Profile.save();
        return MapView.startSpecial({ ...((ch) => ({ id: ch.species, tier: ch.tier, challenge: ch }))(World.challengeFor(c.day)) });
      }
      if (d.arena === 'share') {
        const c = challengeState(), text = _t("Хрупкий мир · Испытание {0}: {1}", [c.day, _nn(c.best, 'очко', 'очка', 'очков')]);
        const done = () => { s.msg = _t("Скопировано: {0}", [text]); render(); };
        const fail = () => { s.msg = _t("Скопируйте вручную: {0}", [text]); render(); };
        try { navigator.clipboard.writeText(text).then(done, fail); } catch (e) { fail(); }
      }
    },
  };

  /* =============== БАНК (1.8.6: вклад, ставка растёт с серией заходов; логика — js/bank.js) =============== */
  // Эмблема ранга Арены (art/ui/rank-1…10); нет картинки — ничего не рисуем, ранг остаётся текстом
  const rankEmblem = (i) => (typeof Art !== 'undefined' && Art.has('ui/rank-' + (i + 1))) ? `<img class="rank-emblem" src="${Art.url('ui/rank-' + (i + 1))}" alt="">` : '';
  const bankCap = () => Bank.capFor(Hero.priceScale(Profile.level()));   // потолок вклада растёт с ценами цвета героя
  const bankState = () => { const b = Profile.data.bank = Bank.clean(Profile.data.bank, bankCap()); return b; };
  // Легенда: один источник данных для прямого открытия и настроек оформления.
  function legendSnapshot() {
      const c = HeroCard.build(Profile.data, { level: Profile.level(), medalName: (id) => Medals.nameFor(id) });
      const fac = (typeof Factions !== 'undefined' && Factions.get(c.faction)) ? Factions.get(c.faction).name : '';
       const kind = (typeof Factions !== 'undefined') ? Factions.heroKind(Profile.data.faction || 'dwarf', Profile.data.gender) : null;
       const level = Profile.level(), earnedAll = Profile.medals();
      // Публичная визитка: только игровой прогресс. Избранные медали идут первыми.
      const fav = Profile.favMedals(), ordered = c.medals.slice().sort((a,b) => (fav.includes(b.id) ? 1 : 0) - (fav.includes(a.id) ? 1 : 0));
      const cosmetics = Profile.data.cosmetics || Village.fresh();
      const ownedTitles = Village.TITLES.filter(t => Village.owns(cosmetics,'titles',t.id));
      const ownedFrames = Village.FRAMES.filter(f => Village.owns(cosmetics,'frames',f.id));
      const title = ownedTitles.find(t => t.id === cosmetics.title);
      const frame = ownedFrames.find(f => f.id === cosmetics.frame);
      const titleCollection = ownedTitles.map(t => [String(t.name),String(t.how || (t.arena || t.tourney || t.season ? (I18N.lang==='en'?'Arena reward':'Награда арены') : (I18N.lang==='en'?'Wardrobe':'Гардероб'))),t.id===cosmetics.title]);
      const pet = Profile.pet();
      const bg = ['splash-landscape','castle','village','herocard','lighthouse'].includes(cosmetics.legendBg) ? cosmetics.legendBg : 'splash-landscape';
      const speciesCount = Object.values(Profile.data.bestiary || {}).filter(r => r && r.wins > 0).length;
      const battle = Combat.heroPreview(Hero.baseHp(level), Hero.dmgMult(level), Profile.totalStats(Profile.gear()), 1);
      const cardStats = obj => Object.fromEntries(Object.entries(obj || {}).filter(([k,v]) => Object.prototype.hasOwnProperty.call(Gear.STAT_NAMES,k) && Number.isFinite(v)).map(([k,v]) => [k,Math.round(v*100)/100]));
      // Атлас: только уже сохранённый прогресс, без координат персонажа и seed карты.
      const pd = Profile.data, countTrue = obj => Object.values(obj || {}).filter(Boolean).length;
      const countCells = area => area && Array.isArray(area.revealed) ? new Set(area.revealed.filter(n=>Number.isInteger(n)&&n>=0)).size : 0;
      const mapNow = typeof MapView !== 'undefined' && MapView.state === pd.map && MapView.map;
      const worldStats = Profile.worldStats();
      const exploration = { tiles:countCells(pd.map), total:mapNow&&Array.isArray(mapNow.cells)?mapNow.cells.length:0, landmarks:countTrue(pd.map&&pd.map.found), landmarkTotal:mapNow&&MapView.world&&Array.isArray(MapView.world.landmarks)?MapView.world.landmarks.length:0,
        seen:countTrue(pd.seen), visits:countTrue(worldStats.visited), caches:Number(worldStats.caches)||0, altars:Number(worldStats.altars)||0, cycle:Number(Story.cycle(pd.story))||0,
        castle:countCells(pd.castle), lord:Array.isArray(pd.chron)&&pd.chron.some(e=>e&&e.k==='lord'),
        island:countCells(pd.island), chest:!!(pd.island&&pd.island.chestTaken), floor:Number(pd.tower&&pd.tower.best)||0,
        bosses:[...Story.CHAPTERS.map(b=>[b.tier,String(b.title), 'map/boss-'+b.id, !!(pd.story&&pd.story.shards&&pd.story.shards[b.id]), (I18N.lang==='en'?'Shard Guardian':'Страж осколка')]), ...World.ZONE_IDS.map(id=>{const b=World.ZONE_BOSSES[id];return [b.tier,String(b.title),'map/boss-'+id,!!(pd.zoneWon&&pd.zoneWon[id]),(I18N.lang==='en'?'Zone Boss':'Хозяин зоны')]})].sort((a,b)=>a[0]-b[0]) };
      let petDetails = null;
      if(pet){
        const pf=Pets.petFighter(pet), am=Pets.amuletId(pet), charm=Pets.gearTier(pet,'charm');
        petDetails={species:String(Pets.petDisplayName(pet.speciesId)).slice(0,100), xp:Math.max(0,Math.round(Number(pet.xp)||0)), trust:Pets.trustOf(pet), trustName:String(Pets.trustName(pet)), durability:pet.durability,maxDurability:pet.maxDurability,
          health:Math.round(pf.max*Pets.boardHp(pet)), attack:Pets.petAttackAmount(pf), rare:Pets.isRare(pet),ready:Pets.battleReady(pet)&&Pets.isUsable(pet),evolution:String(Pets.evoTitle(pet)||'').slice(0,100),
          traits:Pets.traitsOf(pet).map(id=>[String(Pets.TRAITS[id].name),String(Pets.TRAITS[id].desc)]),
          talents:Pets.TALENT_IDS.filter(id=>Pets.talentRank(pet,id)>0).map(id=>[String(Pets.TALENTS[id].name),Pets.talentRank(pet,id),String(Pets.TALENTS[id].desc)]),
          gear:Pets.GEAR_IDS.filter(id=>Pets.gearTier(pet,id)>0).map(id=>{const t=Pets.gearTier(pet,id);return [String(Pets.GEAR[id].name),String(Tiers.get(t).name),'items/pet-gear-'+id,String(Pets.GEAR[id].desc)]}),
          amulet:am&&Pets.AMULETS[am]?[String(Pets.AMULETS[am].name),'items/pet-amulet-'+am,String(Pets.AMULETS[am].desc(charm))]:null };
      }
      // Коллекции: сведения о действительно добытых трофеях и имеющихся предметах, без uid инвентаря.
      const stoneState=Stones.clean(pd.stones), trophyCounts=new Map(Decor.trophies(pd).map(t=>[t.id,t.n]));
      const rareTrophies=RareHunt.SPECIES.map(id=>[String((Bestiary.MONSTERS[id]||{}).name||id),'items/trophy-'+id,trophyCounts.get(id)||0]);
      const collectedStones=Array.from({length:Stones.COLORS},(_,j)=>{const n=j+1;return [String(Stones.name(n)),'items/stone-'+n,!!stoneState.seen[n],Stones.HEX[j]]});
      const epics=new Map();
      for(const entry of Array.isArray(pd.items)?pd.items:[]){const it=Gear.item(entry);if(!it||it.rarity!=='epic')continue;const prev=epics.get(it.id);if(!prev||it.tier>prev.tier||(it.tier===prev.tier&&it.plus>prev.plus))epics.set(it.id,it)}
      const epicItems=[...epics.values()].sort((a,b)=>b.tier-a.tier||b.plus-a.plus);
      const collection={rare:rareTrophies,stones:collectedStones,epicTotal:epicItems.length,epics:epicItems.slice(0,8).map(it=>[it.id,String(it.base.name).slice(0,100),it.plus||0,String(Tiers.get(it.tier).name),Tiers.get(it.tier).color])};
      const recordEnemyName = (id, stored) => {
        if (Bestiary.MONSTERS[id]) return Bestiary.MONSTERS[id].name;
        if (id?.startsWith('boss:') && Story.BY_ID[id.slice(5)]) return Story.bossName(id.slice(5), stored);
        if (id?.startsWith('zone:') && World.ZONE_BOSSES[id.slice(5)]) return World.ZONE_BOSSES[id.slice(5)].title;
        // Старые рекорды содержат только имя. Сохраняем незнакомые имена как есть.
        const dictionary = globalThis.EN_DICT || {};
        if (I18N.lang === 'en') return Object.prototype.hasOwnProperty.call(dictionary, stored) ? dictionary[stored] : stored;
        const matches = Object.keys(dictionary).filter(key => dictionary[key] === stored);
        return matches.length === 1 ? matches[0] : stored;
      };
      const snapshot = { v: 2, lang: typeof I18N!=='undefined'&&I18N.lang==='en'?'en':'ru', collection, explore: exploration, records: typeof PersonalRecords !== 'undefined' ? PersonalRecords.summary(Profile.data, id => (Bestiary.MONSTERS[id] || {}).name || id, recordEnemyName) : null, stats: { ...cardStats(battle.stats), health: Math.round(battle.max), power: Math.round(Combat.basePower(battle)) }, name: String(c.name || Profile.heroName()).slice(0, 80), faction: String(fac).slice(0, 80), kind, level, title: title ? String(title.name).slice(0,100) : '', frame: frame ? frame.id : 'rank', titles: titleCollection, bg,
        wins: Profile.data.wins || 0, battles: c.battles, totalMedals: c.medals.length, totalMerits: c.merits.length, species: speciesCount,
        gear: Gear.equipped(Profile.gear()).slice(0,16).map(it => [it.id, String(it.base && it.base.name || it.name).slice(0,100), it.plus || 0, String(Gear.RARITY_NAMES[it.rarity] || '') + ' · ' + String(Tiers.get(it.tier).name), Tiers.get(it.tier).color, { type: String(Gear.TYPE_NAMES[it.type] || '').slice(0,80), set: it.set && Gear.SETS[it.set] ? String(Gear.SETS[it.set].name).slice(0,80) : '', stats: cardStats(it.stats), dur: it.dur, max: it.maxDur, broken: !!it.broken }]),
        medals: ordered.slice(0,36).map(m => {
          const id = m.id, species = Medals.killSpecies(id), mm = id.startsWith('m:') ? Medals.masterOf(id) : null;
          const k = Medals.styleKey(id) || Medals.worldKey(id) || Medals.secretKey(id) || (mm && mm.s) || (Medals.elixirKey(id) ? 'elixir' : id.startsWith('streak:') ? 'lines' : id.split(':')[0]);
          const key = 'ui/medal-' + k, earned = earnedAll.find(e => e.id === id);
          const style = Medals.styleKey(id), world = Medals.worldKey(id), secret = Medals.secretKey(id);
          const def = (style && Medals.STYLE[style]) || (world && Medals.WORLD[world]) || (secret && Medals.SECRET[secret]);
          const rank = species ? Math.max(1,Medals.rankOf(species,Profile.data.bestiary)) : (earned ? earned.tier : 1);
          const wins = species ? (((Profile.data.bestiary || {})[species] || {}).wins || 0) : 0;
          const nextRank = species ? Medals.nextRankWins(wins,species) : null;
          const condition = def && def.desc ? String(def.desc) : String(Medals.nameFor(id));
          return [String(m.name).slice(0,100), Art.has(key) ? key : (species && Art.has('monsters/' + species) ? 'monsters/' + species : ''), fav.includes(id) ? (I18N.lang==='en'?'Favorite award':'Избранная награда') : '', Tiers.get(rank).color, { condition: condition.slice(0,180), rank: String(Tiers.get(rank).name), bonus: cardStats(Medals.bonusFor(id,Profile.data.bestiary)), unlock: Medals.tierUnlockLevel(id), wins: species ? wins : undefined, next: nextRank || undefined }];
        }),
        merits: c.merits.slice(0,16).map(m => String(HeroCard.meritText(m)).slice(0,240)),
        pet: pet ? [String(Pets.petTitle(pet)).slice(0,100), Art.has('pets/' + pet.speciesId) ? 'pets/' + pet.speciesId : 'monsters/' + Pets.donorOf(pet.speciesId), (I18N.lang==='en'?'Color: ':'Цвет: ') + String(Tiers.get(pet.tier).name), Pets.intellect(pet), petDetails] : null,
        chronTotal: Chron.list(Profile.data).length, chron: Chron.list(Profile.data).slice(0,24).map(e => [Chron.dateStr(e.t), String(Chron.text(e)).slice(0,220), e.k]) };
      const encode = () => btoa(Array.from(new TextEncoder().encode(JSON.stringify(snapshot)), x => String.fromCharCode(x)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      let encoded = encode();
      for (let i=snapshot.medals.length-1; encoded.length>23000 && i>=3; i--) { snapshot.medals[i].length=4; encoded=encode(); }
      while (encoded.length > 23000 && snapshot.medals.length > 3) { snapshot.medals.pop(); encoded=encode(); }
      while (encoded.length > 23000 && snapshot.chron.length > 4) { snapshot.chron.pop(); encoded=encode(); }
      while (encoded.length > 23000 && snapshot.merits.length) { snapshot.merits.pop(); encoded=encode(); }
      if(encoded.length>23000&&snapshot.pet&&snapshot.pet[4]){const q=snapshot.pet[4];q.traits.forEach(t=>t[1]='');q.talents.forEach(t=>t[2]='');q.gear.forEach(t=>t[3]='');encoded=encode();}
      while (encoded.length > 23000 && snapshot.titles.length > 1) { let n=snapshot.titles.length-1;while(n>=0&&snapshot.titles[n][2])n--; if(n<0)break; snapshot.titles.splice(n,1); encoded=encode(); }
      while (encoded.length > 23000 && snapshot.chron.length) { snapshot.chron.pop(); encoded=encode(); }
      while(encoded.length>23000&&snapshot.collection.epics.length){snapshot.collection.epics.pop();encoded=encode();}
      return {encoded,publicUrl:'hero.html#'+encoded,ownedTitles,ownedFrames,title,frame,bg};
  }
  function openLegend() {
    const {publicUrl}=legendSnapshot();
    const a=document.createElement('a');a.href=publicUrl.replace('hero.html#','hero.html?from=game#');a.target='_blank';a.rel='noopener noreferrer';document.body.appendChild(a);a.click();a.remove();
  }
  const herocard = {
    html() {
      const {encoded,publicUrl,ownedTitles,ownedFrames,title,frame,bg}=legendSnapshot();
      const cosmeticButton=(kind,id,label,on)=>'<button type="button" data-cardcos="'+kind+':'+id+'" class="'+(on?'on':'')+'" aria-pressed="'+(!!on)+'">'+label+'</button>';
      return `<div class="modal" role="dialog" aria-label="${_t("Оформление легенды")}">${head(_t("Оформление легенды"))}<div class="screen-body tavern-body">
        <div class="legend-settings-hero"><img src="art/gems/sapphire.webp" alt=""><div><h3>${_t("Легенда героя")}</h3><p class="hint">${_t("Настройте внешний вид легенды. Медали и избранные награды остаются на Стене доблести.")}</p></div></div>
        <div class="mc-act legend-settings-actions"><a href="${publicUrl.replace('hero.html#','hero.html?from=game#')}" target="_blank" rel="noopener" class="legend-open-link">${_t("Открыть легенду героя")} ↗</a><button type="button" data-copylink="${encoded}">${_t("Скопировать ссылку")}</button><button type="button" data-legendvalor="1">${_t("Стена доблести")}</button></div>
        <h3>${_t("Фон")}</h3><div class="tabs">${[['splash-landscape','Мир'],['castle','Замок'],['village','Деревня'],['herocard','Летопись'],['lighthouse','Маяк']].map(([id,label]) => '<button type="button" class="'+(bg===id?'on':'')+'" data-cardbg="'+id+'">'+label+'</button>').join('')}</div>
        <details class="card-style"${st.herocard.openKind==='titles'?' open':''}><summary>Титул · ${title ? title.name : 'Без титула'}</summary><div class="tabs">${cosmeticButton('titles','','Без титула',!title)}${ownedTitles.map(t=>cosmeticButton('titles',t.id,t.name,t===title)).join('')}</div><p class="hint">Доступны только полученные титулы. Выбор также меняет титул в гардеробе.</p></details>
        <details class="card-style"${st.herocard.openKind==='frames'?' open':''}><summary>Рамка · ${frame ? frame.name : 'Цвет героя'}</summary><div class="tabs">${cosmeticButton('frames','','Цвет героя',!frame)}${ownedFrames.map(f=>cosmeticButton('frames',f.id,f.name,f===frame)).join('')}</div><p class="hint">Цвет героя автоматически меняется с каждым десятком уровней. Другие рамки доступны после покупки в гардеробе.</p></details>
        <p class="hint">Три избранные медали берутся из коллекции наград.</p>
         <p class="hint">${st.herocard.msg || 'Ссылка показывает достижения на момент создания. Ею можно поделиться с друзьями.'}</p></div></div>`;
    },
    click(b) {
      if (b.dataset.legendvalor) return open('valor');
      if (b.dataset.cardcos) {
        const [kind,id]=b.dataset.cardcos.split(':');
        const list=kind==='titles'?Village.TITLES:kind==='frames'?Village.FRAMES:null;
        if (!list || (id && !list.some(x=>x.id===id))) return;
        if (Profile.equipCosmetic(kind,id||null)) { st.herocard.openKind=kind; st.herocard.msg='Оформление сохранено.'; if(typeof onEconomyChanged==='function')onEconomyChanged(); render(); }
        return;
      }
      if (b.dataset.cardbg && ['splash-landscape','castle','village','herocard','lighthouse'].includes(b.dataset.cardbg)) {
        Profile.data.cosmetics = Profile.data.cosmetics || Village.fresh(); Profile.data.cosmetics.legendBg=b.dataset.cardbg; Profile.save(); st.herocard.msg = 'Оформление сохранено.'; render(); return;
      }
      if (b.dataset.copylink) {
        const url = new URL('hero.html#' + b.dataset.copylink, location.href).href;
        const ok = () => { st.herocard.msg = 'Ссылка скопирована.'; render(); };
        const fallback = () => window.prompt('Скопируйте ссылку', url);
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, fallback); else fallback();
        return;
      }

    },
  };
  const bank = {
    html() {
      const s = st.bank, b = bankState();
      const cap = bankCap(), gain = Bank.visit(b, Date.now(), cap);
      if (gain > 0) { Profile.save(); s.msg = _t("Проценты за серию заходов: +{0}.", [money(gain)]); } else if (!s.msg) Profile.save();
      const btn = (act, n, label, can) => `<button type="button" data-bank="${act}" data-n="${n}"${can ? '' : ' disabled'}>${label}<small class="bank-amount">${money(n)}</small></button>`;
      const coins = Profile.data.coins, dep = b.dep, room = Math.max(0, cap - dep);
      const pct = (x) => (Math.round(x * 1000) / 10).toString().replace('.', ',');
      const percent = Math.min(100, Math.round(100 * dep / Math.max(1, cap)));
      const deposits = [10, 50].map((p) => { const n = Math.floor(Math.min(coins, room) * p / 100); return btn('dep', n, _t("Внести {0}%", [p]), n > 0); }).join('') + btn('dep', Math.min(coins, room), _t("Внести всё"), Math.min(coins, room) > 0);
      const withdrawals = [10, 50].map((p) => { const n = Math.floor(dep * p / 100); return btn('wd', n, _t("Снять {0}%", [p]), n > 0); }).join('') + btn('wd', dep, _t("Снять всё"), dep > 0);
      return `<div class="modal" role="dialog" aria-label="${_t("Банк")}">${head(_t("Банк"))}
        <div class="screen-body tavern-body">
          <p class="hint">${s.msg || _t("Добро пожаловать. Если играете каждый день, ставка медленно растёт. Пропустили день — ставка снова 0.")}</p>
          <section class="bank-vault"><h3>${_t("Вклад")}</h3>
            <div class="bank-account"><div class="bank-vault-art">${Art.has('map/chest') ? Art.icon('map/chest','bank-chest-art') : MonsterArt.coinIcon('gold')}</div><div class="bank-balance"><span>${_t("На счёте")}</span><b>${money(dep)}</b></div></div>
            <div class="bank-limit"><span>${_t("Лимит вклада")}: ${money(cap)}</span><span>${percent}%</span></div>
            <progress max="100" value="${percent}" aria-label="${_t("Лимит вклада")}"></progress>
            <div class="bank-metrics">
              <div><span>${_t("Дней подряд")}</span><b>${b.streak}</b></div>
              <div><span>${_t("Ставка сегодня")}</span><b>${pct(Bank.rate(b.streak))}%</b><small>${_t("Максимум")}: ${pct(Bank.RATE_MAX)}%</small></div>
              <div><span>${_t("Проценты завтра")}</span><b>${money(Bank.tomorrow(b, cap))}</b><small>${_t("При заходе завтра")}</small></div>
            </div><div class="bank-funds"><div data-bank-fund="wallet">${MonsterArt.coinIcon('gold')}<span>${_t("В кошельке")}<b>${money(coins)}</b></span></div><div data-bank-fund="room"><span>${_t("Свободно до лимита")}<b>${money(room)}</b></span></div></div>
          </section>
          <div class="bank-operations">
            <section class="bank-deposit"><h3><span class="bank-transfer-icon" aria-hidden="true">↓</span>${_t("Пополнить вклад")}</h3><p class="bank-available">${_t("Доступно для вклада")}: <b>${money(Math.min(coins,room))}</b></p><div class="bank-buttons">${deposits}</div></section>
            <section class="bank-withdraw"><h3><span class="bank-transfer-icon" aria-hidden="true">↑</span>${_t("Снять монеты")}</h3><p class="bank-available">${_t("Доступно для снятия")}: <b>${money(dep)}</b></p><div class="bank-buttons">${withdrawals}</div></section>
          </div>
        </div></div>`;
    },
    click(b) {
      const s = st.bank, bk = bankState(), d = b.dataset, n = Number(d.n) || 0;
      if (d.bank === 'dep') { if (n > 0 && bk.dep + n <= bankCap() && Profile.spend(n)) { Bank.deposit(bk, n, bankCap()); s.msg = _t("Внесено: {0}.", [money(n)]); } }
      else if (d.bank === 'wd') { if (Bank.withdraw(bk, n)) { Profile.addCoins(n); s.msg = _t("Снято: {0}.", [money(n)]); } }
      else return;
      Profile.save();
      changed();
    },
  };

  // Лента заходов (js/streak.js): одна награда в день, пропуск ничего не сбрасывает
  // Награды мини-игр (лента заходов, шахматы, головоломка, уроки) растут с ценами цвета героя, как цена зелья.
  const rewardK = () => Hero.priceScale(Profile.level());
  const scaled = (n) => Math.round(n * rewardK());
  const loginReward = (r) => [r.coins ? money(scaled(r.coins)) : '', ...Object.entries(r.cons || {}).map(([k, n]) => `${(typeof Gear !== 'undefined' && Gear.CONSUMABLES[k]) ? Gear.CONSUMABLES[k].name : k}${n > 1 ? ' ×' + n : ''}`)].filter(Boolean).join(' + ');
  const login = {
    html() {
      const sk = Profile.data.streak = Streak.clean(Profile.data.streak), today = Daily.today(), can = Streak.available(sk, today);
      const cells = Streak.REWARDS.map((r, i) => {
        const done = i < sk.pos || (!can && i === (sk.pos + Streak.REWARDS.length - 1) % Streak.REWARDS.length && sk.total > 0), cur = can && i === sk.pos;
        return `<div class="login-cell${done ? ' done' : ''}${cur ? ' cur' : ''}"><b>${_t("День {0}", [i + 1])}</b><span>${loginReward(r)}</span>${done ? '<i>✓</i>' : ''}</div>`;
      }).join('');
      const nx = Streak.next(sk);
      return `<div class="modal modal-compact" role="dialog" aria-label="${_t("Награда за заход")}">${head(_t("Награда за заход"))}
        <div class="screen-body">
          <p class="hint">${_t("Заходите в игру — за каждый день полагается подарок. Пропуск ничего не сбрасывает: лента просто продолжится с того же места.")}</p>
          <div class="login-ribbon">${cells}</div>
          <p class="hint">${_t("Дней подряд: {0} · рекорд: {1} · всего подарков: {2}", [sk.run, sk.best, sk.total])}${sk.run > 0 && sk.run % 7 === 0 ? ' · ' + _t("неделя подряд — добавка к награде!") : ''}</p>
          <div class="arena-act">${can ? `<button type="button" class="primary" data-login-claim="1">${_t("Забрать: {0}", [loginReward(nx)])}</button>` : `<span class="badge done">${_t("Сегодня подарок получен — до завтра!")}</span>`}</div>
          ${st.login.msg ? `<p class="hint">${st.login.msg}</p>` : ''}
        </div></div>`;
    },
    click(b) {
      if (!b.dataset.loginClaim) return;
      const sk = Profile.data.streak = Streak.clean(Profile.data.streak), r = Streak.claim(sk, Daily.today()); if (!r) return;
      if (r.coins) Profile.addCoins(scaled(r.coins));
      for (const [k, n] of Object.entries(r.cons || {})) Profile.addConsumable(k, n);
      Profile.save(); st.login.msg = _t("Получено: {0}", [loginReward(r)]);
      changed();
    },
  };
  /* =============== БАЗА ЗНАНИЙ (2.0.9) =============== */
  const wikiFilters = () => [
    ['all', _t("Все")], ...Wiki.SECTIONS().map(([id,name])=>['s:'+id,name]), ['battle', _t("Правила")], ['m:', _t("Существа")],
    ['p:', _t("Питомцы")], ['i:', _t("Снаряжение")],
    ['supply', _t("Расходники")], ['b:', _t("Здания")]
  ];
  const wikiFilterMatch = (a, f) => f === 'all' || (f.startsWith('s:') ? !a.hidden && a.sec === f.slice(2) : f === 'battle'
    ? !a.hidden : f === 'supply' ? /^(c:|a:|x:)/.test(a.id) : a.id.startsWith(f));
  const wikiList = (q) => {
    const query = String(q || '').trim();
    const filter = st.wiki.filter || 'all';
    const source = query ? Wiki.search(query) : filter !== 'all' ? Wiki.ARTICLES : Wiki.BASE;
    const list = source.filter((a) => wikiFilterMatch(a, filter));
    if (!list.length) return `<p class="hint">${_t("Ничего не найдено")}</p>`;
    const fallback = { battle:'ui/medal-arena', world:'ui/medal-visit', gear:'ui/medal-craft', home:'ui/medal-hatch', games:'ui/medal-lines', creatures:'ui/medal-elite', pets:'ui/medal-hatch' };
    const entry = a => {
      const key = Wiki.banner(a), art = key && Art.has(key) ? key : fallback[a.sec] || 'ui/medal-visit';
      return `<button type="button" class="wiki-item" data-wart="${a.id}"><span class="wiki-item-art"><img src="${Art.url(art)}" alt="" loading="lazy" decoding="async"></span><span>${escText(a.title())}</span></button>`;
    };
    if (query || filter !== 'all') return `<p class="wiki-count">${_t("Найдено: {0}",[list.length])}</p><div class="wiki-list">${list.map(entry).join('')}</div>`;
    return Wiki.SECTIONS().map(([sid, name]) => { const section = list.filter(a => a.sec === sid); return `<section class="wiki-index-section"><h3 class="wiki-sec">${name}<small>${section.length}</small></h3><div class="wiki-list">${section.map(entry).join('')}</div></section>`; }).join('');
  };
  // Contents links are built from the rendered article, not from a second manual list.
  const wikiArticleBody = a => {
    const tpl=document.createElement('template'); tpl.innerHTML=Wiki.linked(a);
    const figures=[...tpl.content.querySelectorAll('figure.wk-diagram')].filter(el=>!el.closest('details'));
    const titles=figures.map((el,i)=>{
      el.dataset.wanchor=String(i);el.tabIndex=-1;
      return el.querySelector('figcaption')?.textContent?.trim()||_t("Схема {0}",[i+1]);
    });
    const nav=titles.length>1?`<nav class="wiki-contents" aria-label="${_t("Содержание статьи")}"><h4>${_t("Содержание статьи")}</h4><div>${titles.map((t,i)=>`<button type="button" data-wjump="${i}"><small>${i+1}</small><span>${escText(t)}</span></button>`).join('')}</div></nav>`:'';
    const back=titles.length>1?`<div class="wiki-end"><button type="button" data-wtop>${_t("↑ К началу статьи")}</button></div>`:'';
    return nav+`<div class="wiki-art-content">${tpl.innerHTML}</div>`+back;
  };
  const wiki = {
    html() {
      const s = st.wiki, a = s.art ? Wiki.find(s.art) : null;
      let body;
      if (a) {
        const bk = Wiki.banner(a), see = Wiki.see(a);
        const artType = /^m:/.test(a.id) ? _t("Бестиарий") : /^p:/.test(a.id) ? _t("Питомцы") : /^i:/.test(a.id) ? _t("Снаряжение") : /^b:/.test(a.id) ? _t("Здания") : /^c:|^a:|^x:/.test(a.id) ? _t("Предметы") : (Wiki.SECTIONS().find(([sid]) => sid === a.sec) || [null, _t("Энциклопедия")])[1];
        const hasCover = bk && typeof Art !== 'undefined' && Art.has(bk) && !/^b:/.test(a.id);
        body = `<article class="wiki-art wiki-codex"><nav class="wiki-art-nav"><button type="button" data-wback>${(s.hist || []).length ? _t("← Назад") : _t("← К списку")}</button><span class="wiki-art-category">${artType}</span></nav>`
          + `<div class="wiki-art-head">${hasCover ? (a.hidden ? `<div class="wiki-art-cover wiki-art-cover-portrait"><img src="${Art.url(bk)}" alt="" loading="lazy" decoding="async"></div>` : `<div class="wiki-art-cover wiki-art-cover-scene"><img src="${Art.url(bk)}" alt="" loading="lazy" decoding="async"></div>`) : ''}<div class="wiki-art-heading"><span class="wiki-art-kicker">${artType}</span><h3>${a.title()}</h3></div></div>` + wikiArticleBody(a)
          + `${(a.go || []).length ? `<div class="wiki-go">${a.go.map(([id, lab]) => `<button type="button" data-wgo="${id}">${_t("Открыть: {0}", [lab()])}</button>`).join('')}</div>` : ''}`
          + `${see.length ? `<div class="wiki-see"><b>${_t("Смотрите также")}:</b> ${see.map((x) => `<button type="button" class="wk-link" data-wart="${x.id}">${x.title()}</button>`).join(' · ')}</div>` : ''}</article>`;
      } else {
        body = `<section class="wiki-index-cover"><h3>${_t("Энциклопедия")}</h3><div class="wiki-search-row"><input type="search" class="wiki-q" data-wq aria-label="${_t("Поиск по базе знаний")}" placeholder="${_t("Поиск по базе знаний")}" value="${escText(s.q || '')}"><button type="button" data-wclear aria-label="${_t("Очистить поиск")}" title="${_t("Очистить поиск")}">×</button></div></section><div class="wiki-filterbar" role="group" aria-label="${_t("Категории")}">${wikiFilters().map(([id, name]) => `<button type="button" data-wfilter="${id}" class="wiki-filter ${(s.filter || 'all') === id ? 'on' : ''}" aria-pressed="${(s.filter || 'all') === id}">${name}</button>`).join('')}</div><div class="wiki-res">${wikiList(s.q)}</div>`;
      }
      return `<div class="modal" role="dialog" aria-label="${_t("База знаний")}">${head(_t("База знаний"))}<div class="screen-body tavern-body">${body}</div></div>`;
    },
    click(b) {
      if(b.dataset.wjump!==undefined){
        const n=Number(b.dataset.wjump);if(!Number.isInteger(n)||n<0)return;
        const figure=root.querySelector('[data-wanchor="'+n+'"]');
        if(figure){figure.scrollIntoView({block:'start',behavior:'auto'});figure.focus({preventScroll:true});}
        return;
      }
      if(b.dataset.wtop!==undefined){const sb=root.querySelector('.screen-body');if(sb)sb.scrollTop=0;root.querySelector('[data-wback]')?.focus({preventScroll:true});return;}
      if(b.dataset.wclear!==undefined){st.wiki.q='';const inp=root.querySelector('[data-wq]');if(inp){inp.value='';inp.focus();}const res=root.querySelector('.wiki-res');if(res)res.innerHTML=wikiList('');return;}
      if (b.dataset.wfilter) {
        st.wiki.filter = b.dataset.wfilter;
        root.querySelectorAll('[data-wfilter]').forEach((el) => {
          const on = el.dataset.wfilter === st.wiki.filter;
          el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on));
        });
        const res = root.querySelector('.wiki-res'); if (res) res.innerHTML = wikiList(st.wiki.q);
        return;
      }
      if (b.dataset.wart) {
        const w = st.wiki, h = w.hist = w.hist || [], positions = w.positions = w.positions || [];
        h.push(w.art || null);
        const sb = root.querySelector('.screen-body');
        positions.push(sb ? sb.scrollTop : 0);
        w.art = b.dataset.wart;
        render();
        const next = root.querySelector('.screen-body'); if (next) next.scrollTop = 0;
        return;
      }
      if (b.dataset.wback !== undefined) {
        if (!(st.wiki.hist || []).length && wikiReturnScreen) return returnWikiHelp();
        const w = st.wiki, h = w.hist || [], positions = w.positions || [];
        w.art = h.length ? h.pop() : null;
        const restore = positions.length ? positions.pop() : 0;
        render();
        const sb = root.querySelector('.screen-body'); if (sb) sb.scrollTop = restore;
        return;
      }
      if (b.dataset.wgo) return open(b.dataset.wgo);
    },
  };
  /* =============== ЧТО НОВОГО (2.0.9) =============== */
  const whatsnew = {
    html() {
      const vs = Whatsnew.versions();
      const shown = vs.filter((v) => Whatsnew.cmp(v, GAME_VERSION) <= 0);
      const list = (shown.length ? shown : vs).map((v) => `<div class="card quest-card help-card"><div class="card-body"><span class="item-title">${_t("Версия {0}", [v])}</span><ul>${Whatsnew.NOTES[v]().map((x) => `<li>${x}</li>`).join('')}</ul></div></div>`).join('');
      return `<div class="modal" role="dialog" aria-label="${_t("Что нового")}">${head(_t("Что нового"))}<div class="screen-body tavern-body"><div class="cards">${list}</div><div class="wiki-go"><button type="button" data-wnwiki>${_t("База знаний")}</button></div></div></div>`;
    },
    click(b) { if (b.dataset.wnwiki !== undefined) open('wiki'); },
  };

  /* =============== ЛАВКА ИСКР (2.1.2): платная валюта «Искры Сердца» =============== */
  // Искры покупаются только за реальные деньги (платёж подключается при запуске на площадке); бесплатно не выдаются.
  // Здесь: обмен искр на монеты, слоты зверинца. Топовые комплекты и эпические вещи за искры не продаются.
  const sparkshop = {
    html() {
      const s = st.sparkshop, S = Spark.state, rate = Spark.rate();
      const online = Spark.available();
      const ex = [Spark.BLUE, Spark.RED, 10 * Spark.RED].map((n) => `<div class="card" style="--t:#e8a23c"><div class="card-body"><span class="item-title">${Spark.html(n)} → ${money(n * rate)}</span><span class="item-foot">${_t("Обмен в одну сторону: искры в монеты.")}</span></div><div class="card-act"><button type="button" data-sp-ex="${n}" ${online && S.balance >= n && !s.busy ? '' : 'disabled'}>${_t("Обменять")}</button></div></div>`).join('');
      const slots = [2, 3, 4, 5, 6].map((n) => {
        const owned = S.rights.includes('stable_' + n), prev = n === 2 || S.rights.includes('stable_' + (n - 1)), p = Spark.stablePrice(n);
        return `<div class="card" style="--t:#8fc7a0"><div class="card-body"><span class="item-title">${_t("Место в зверинце №{0}", [n])}</span><span class="item-foot">${owned ? _t("Куплено") : prev ? _t("Ещё один питомец живёт у Ласки.") : _t("Сначала купите предыдущее место.")}</span></div><div class="card-act">${owned ? '' : `<button type="button" data-sp-slot="${n}" ${online && prev && S.balance >= p && !s.busy ? '' : 'disabled'}>${Spark.html(p)}</button>`}</div></div>`;
      }).join('');
      const pots = Object.entries(Gear.CONSUMABLES).filter(([, c]) => c.alchemy).map(([k, c]) => { const sp = Spark.sparksFor(Profile.consumablePrice(k)); return `<div class="card" style="--t:#c9b48a">${itemIcon(k)}<div class="card-body"><span class="item-title">${c.name}</span><span class="item-foot">${c.desc} · ${_t("в ранце: {0}", [Profile.data.backpack[k] || 0])}</span></div><div class="card-act"><button type="button" data-sp-pot="${k}" data-sp="${sp}" ${online && S.balance >= sp && !s.busy ? '' : 'disabled'}>${Spark.html(sp)}</button></div></div>`; }).join('');
      const test = S.testGrant ? `<div class="card" style="--t:#c9b48a"><div class="card-body"><span class="item-title">${_t("Тестовые искры")}</span><span class="item-foot">${_t("Для тестировщиков: раз в сутки. На запуске этой кнопки не будет.")}</span></div><div class="card-act"><button type="button" data-sp-test="1" ${s.busy ? 'disabled' : ''}>${_t("Получить")}</button></div></div>` : '';
      return `<div class="modal" role="dialog" aria-label="${_t("Лавка искр")}">${head(_t("Лавка искр"), Spark.html(S.balance)+' '+money(Profile.data.coins))}
        <div class="screen-body">${s.msg ? `<p class="hint">${s.msg}</p>` : ''}
        ${online ? '' : `<p class="hint">${_t("Искры работают только при подключении к серверу игры. Войдите в сеть, чтобы пользоваться лавкой.")}</p>`}
        <p class="hint">${_t("Искры Сердца ускоряют развитие: их можно обменять на монеты. Сильнейшие комплекты («Молот», «Бастион», «Легенда Подземелий») за искры не продаются: их добывают в игре.")}</p>
        <h3>${_t("Обмен")} · ${_t("курс")}: ${Spark.html(Spark.RED)} = ${money(rate * Spark.RED)}</h3><p class="hint">${_t("Номиналы искр")}: ${Spark.legend()}</p><div class="card-list">${ex}</div>
        <h3>${_t("Зелья и эликсиры")}</h3><div class="card-list">${pots}</div>
        <h3>${_t("Зверинец")}</h3><div class="card-list">${slots}</div>${test ? `<h3>${_t("Тест")}</h3><div class="card-list">${test}</div>` : ''}
        </div></div>`;
    },
    async click(b) {
      const s = st.sparkshop, d = b.dataset; if (s.busy) return;
      const run = async (fn) => { s.busy = true; render(); try { await fn(); } finally { s.busy = false; changed(); } };
      if (d.spEx) return run(async () => { const n = +d.spEx, r = await Spark.exchange(n); s.msg = r.ok ? _t("Готово: {0} обменяны на {1}.", [Spark.html(n), money(r.coins)]) : _t("Не получилось: проверьте подключение и баланс."); });
      if (d.spPot) return run(async () => { const k = d.spPot, r = await Spark.spend({ kind: 'goods', item: k, n: Math.max(1, Number(d.sp) || 1) }); if (r.ok) { Profile.addConsumable(k, 1); s.msg = _t("Куплено за искры: {0} × {1}", [Gear.CONSUMABLES[k].name, 1]); } else s.msg = _t("Не получилось: проверьте подключение и баланс."); });
      if (d.spSlot) return run(async () => { const n = +d.spSlot, r = await Spark.spend({ kind: 'fixed', item: 'stable_' + n }); s.msg = r.ok ? _t("Новое место в зверинце куплено!") : _t("Не получилось: проверьте подключение и баланс."); });
      if (d.spTest) return run(async () => { const r = await Spark.testGrant(); s.msg = r.ok ? _t("Начислено тестовых искр: {0}.", [1000]) : r.error === 'wait' ? _t("Тестовые искры дают раз в сутки.") : _t("Не получилось: проверьте подключение."); });
    },
  };

  /* 2.4.5: «Сегодня» — всё ежедневное на одном экране: головоломка, Испытание дня, поручение библиотеки. */
  // 2.4.8: сколько заданий дня ещё не закрыто (для точки на кнопке «Задания дня»)
  const todayPending = () => {
    try {
      const d = Profile.data, day = Daily.today(); let n = 0;
      if (Unlocks.isOpen(d, 'arena')) {
        const pz = d.puzzle = Puzzle.clean(d.puzzle); Puzzle.sync(pz, day);
        if (!pz.done) n++;
        const ch = challengeState();
        if (!(d.medals && d.medals.daily && d.medals.daily.last === day) && World.CH_TRIES - ch.tries > 0) n++;
      }
      if (!earlyGame() && !Daily.libraryQuest(d).claimed) n++;
      return n;
    } catch (e) { return 0; }
  };
  const today = {
    html() {
      const d = Profile.data, day = Daily.today(), arenaOpen = Unlocks.isOpen(d, 'arena'), rows = [];
      let completed = 0;
      const row = (kind, art, title, state, act, status) => {
        if (status === 'done') completed++;
        const label = status === 'done' ? _t("Завершено") : status === 'ready' ? _t("К сдаче") : status === 'spent' ? _t("Попытки закончились — до завтра") : _t("В работе");
        return `<article class="today-task" data-task="${kind}" data-state="${status}"><div class="today-art" aria-hidden="true">${art}</div><div class="today-copy"><span class="today-state">${label}</span><h3>${title}</h3><p>${state}</p></div>${act ? `<div class="today-action">${act}</div>` : ''}</article>`;
      };
      if (arenaOpen) {
        const pz = d.puzzle = Puzzle.clean(d.puzzle); Puzzle.sync(pz, day);
        const star = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
        rows.push(row('puzzle', '<img src="art/gems/ruby.webp" alt=""><img src="art/gems/emerald.webp" alt=""><img src="art/gems/sapphire.webp" alt="">', _t("Головоломка дня"), pz.done ? `${star(pz.stars)} · ${_t("решена")}` : _t("Ходов осталось: {0}", [Puzzle.movesLeft(pz)]),
          pz.done ? '' : `<button type="button" class="primary" data-today="puzzle">${pz.moves.length ? _t("Продолжить") : _t("Играть")}</button>`, pz.done ? 'done' : 'active'));
        const c = challengeState(), left = World.CH_TRIES - c.tries, won = !!(d.medals && d.medals.daily && d.medals.daily.last === day);
        rows.push(row('daily', '<img src="art/ui/medal-daily.webp" alt="">', _t("Испытание дня"), won ? _t("Победа есть. Серия дней: {0}", [Profile.dailyStreak()]) : _t("Попыток: {0} из {1} · серия дней: {2}", [left, World.CH_TRIES, Profile.dailyStreak()]),
          won || left <= 0 ? '' : `<button type="button" class="primary" data-today="daily">${_t("К испытанию")}</button>`, won ? 'done' : left <= 0 ? 'spent' : 'active'));
      }
      if (!earlyGame()) {
        const q = Daily.libraryQuest(d);
        rows.push(row('library', '<img src="art/npc/beaver-library-portrait.webp" alt="">', _t("Поручение библиотеки"), q.claimed ? _t("Награда получена") : _t("Выполнено сегодня: {0} из {1}", [q.value, q.goal]),
          q.claimed ? '' : q.done ? `<button type="button" class="primary" data-today="claim">${_t("Забрать награду")}</button>` : `<button type="button" data-today="map">${_t("На карту")}</button>`, q.claimed ? 'done' : q.done ? 'ready' : 'active'));
      }
      const total = rows.length;
      return `<div class="modal today-journal" role="dialog" aria-label="${_t("Задания дня")}">${head(_t("Задания дня"))}<div class="screen-body"><section class="today-overview"><div class="today-overview-copy"><p>${_t("Всё на сегодня в одном месте: десять минут, и день засчитан.")}</p>${total ? `<div class="today-progress"><span>${_t("Завершено")} <b>${completed} / ${total}</b></span><progress aria-label="${_t("Завершено")}" value="${completed}" max="${total}"></progress></div>` : ''}</div><button type="button" data-today="journal">${_t("Журнал заданий")}</button></section><div class="today-task-list">${total ? rows.join('') : `<p class="hint">${_t("Ежедневные задания откроются позже: победите первых существ.")}</p>`}</div></div></div>`;
    },
    click(b) {
      const k = b.dataset.today;
      if (k === 'journal') return open('questJournal');
      if (k === 'puzzle') { st.arena.tab = 'puzzle'; return open('arena'); }
      if (k === 'daily') { st.arena.tab = 'daily'; return open('arena'); }
      if (k === 'claim') { const r = Daily.claimLibrary(); if (r) changed(); return render(); }
      if (k === 'map') return close();
    },
  };

  // Общий журнал взятых поручений. Он не выдаёт награды удалённо: герой идёт к собеседнику.
  const questJournalRows = () => Quests.list(Profile.data).filter((q) => q.accepted || q.claimed);
  const questPending = () => { try { return questJournalRows().filter((q) => q.done && !q.claimed).length; } catch (e) { return 0; } };
  const journalGiverArt = (q) => {
    const portraits={tavern:'goblin-tavern',mill:'mouse-mill',lighthouse:'seal-lighthouse',junker:'junker',library:'beaver-library'};
    const npc=portraits[q.giver];
    return npc && Art.hasNpc(npc) ? Art.npcPortrait(npc) : Art.has('map/'+q.giver) ? Art.icon('map/'+q.giver,'journal-place-art') : villageStateIcon('available');
  };
  const journalChains = () => {
    const chains=Quests.CHAINS.map(c=>chainPanel(Quests.chainProgress(Profile.data,c.id))).filter(Boolean);
    return chains.length ? `<section class="journal-chains"><h3>${_t("Цепочки заданий")}</h3><div>${chains.join('')}</div></section>` : '';
  };
  const journalStory = () => {
    const p=Story.progress(Profile.data.story), next=p.next&&Story.BY_ID[p.next.id];
    return `<section class="journal-story-path"><div class="journal-story-head">${Art.has('items/heart')?'<img src="'+Art.url('items/heart')+'" alt="">':''}<div><b>${_t("Осколки Великого Сердца")}</b><small>${p.done} / ${p.total}</small><progress max="${p.total}" value="${p.done}" aria-label="${_t("Сюжет")}"></progress></div></div><div class="journal-story-steps">${p.steps.map((ch,i)=>`<span class="${ch.done?'done':ch.locked?'locked':'open'}" title="${ch.done?_t("Завершено"):ch.locked?_t("Закрыто"):_t("Доступно")}">${ch.done?'✓':i+1}</span>`).join('')}</div>${p.complete?`<p>${escText(Story.EPILOGUE)}</p>`:next?`<div class="journal-story-next"><div><small>${_t("Следующая цель")}</small><b>${escText(next.title)}</b><span>${escText(next.where)}</span></div><button type="button" data-journal-story="${next.id}">${_t("Показать на карте")}</button></div>`:''}</section>`;
  };
  const questJournal = {
    html() {
      const all = questJournalRows(), s = st.questJournal;
      const groups = { active: all.filter(q => !q.done && !q.claimed), ready: all.filter(q => q.done && !q.claimed), done: all.filter(q => q.claimed) };
      const labels = { active: _t("В работе"), ready: _t("К сдаче"), done: _t("Завершены") };
      const rows = groups[s.tab].map(q => {
        const giver = Unlocks.GIVERS[q.giver];
        const progress = q.claimed ? q.goal : Math.max(0, Math.min(q.goal, q.value));
        const locate = !q.claimed ? `<button type="button" data-quest-locate="${q.id}">${_t("Показать на карте")}</button>` : '';
        const status=q.claimed?'received':q.done?'claimable':'active';
        return `<article class="card quest-card journal-quest ${q.claimed ? 'is-done' : q.done ? 'quest-ready' : ''}" data-journal-state="${status}">
          <div class="journal-giver-art">${journalGiverArt(q)}</div>
          <div class="card-body"><small class="journal-state">${villageStateIcon(status)}${q.claimed?_t("Получено"):q.done?_t("К сдаче"):_t("В работе")}</small><span class="item-title">${q.title}</span><span class="item-foot journal-giver">${giver ? giver[1] : ''}</span>
          <span class="item-foot">${q.desc}</span>${islandQuestDetails(q)}<span class="item-foot quest-reward">${questRewardIcons(q.reward)}${_t("Награда:")} ${q.rewardText}</span></div>
          <div class="journal-quest-progress"><span>${progress} / ${q.goal}</span><progress max="${q.goal}" value="${progress}" aria-label="${q.title}"></progress>${q.done&&!q.claimed?`<small>${_t("Заберите награду у собеседника")}</small>`:''}${locate}</div></article>`;
      }).join('');
      const nav = Object.keys(groups).map(k => [k, labels[k] + ' · ' + groups[k].length]);
      return `<div class="modal quest-journal" role="dialog" aria-label="${_t("Журнал заданий")}">${head(_t("Журнал заданий"))}${tabs(nav, s.tab)}
        <div class="screen-body"><div class="journal-intro"><span class="hint">${_t("Взятые задания и награды в одном месте.")}</span><button type="button" data-journal-daily="1">${_t("Задания дня")}</button></div>
        ${journalStory()}${journalChains()}
        <div class="card-list">${rows || `<p class="hint">${_t("В этом разделе нет заданий.")}</p>`}</div></div></div>`;
    },
    click(b) {
      if (b.dataset.tab && ['active', 'ready', 'done'].includes(b.dataset.tab)) { st.questJournal.tab = b.dataset.tab; return render(); }
      if (b.dataset.journalDaily) return open('today');
      if(b.dataset.journalStory){const p=Story.progress(Profile.data.story);if(p.next?.id===b.dataset.journalStory){close();MapView.focusBoss(b.dataset.journalStory);}return;}
      if (b.dataset.questLocate) {
        const q = questJournalRows().find(x => x.id === b.dataset.questLocate && !x.claimed);
        if (q) { close(); MapView.focusQuest(q); }
      }
    },
  };
  const SCREENS = { questJournal, today, sparkshop, whatsnew, wiki, login, herocard, bank, help, shop, forge, best, faction, tavern, mill, lighthouse, wreck, chest, junker, library, artistWorkshop, jeweler, valor, credits, kennel, alchemist, market, village, arena };
  return { medalTile, medalCaption, open, close, refresh: render, get isOpen() { return !!root; }, get screen() { return cur; }, arenaTab: () => (st.arena && st.arena.tab), openShop: () => open('shop'), openForge: () => open('forge'), openBestiary: (id, tier) => { if (id && Bestiary.MONSTERS[id] && Profile.species().includes(id)) { Object.assign(st.best,{q:'',f:'all',fam:'',findTier:'',findRes:'',famOpen:false,sel:id,tier:Math.max(1,tier||1),view:'card'}); } else st.best.view='list'; return open('best'); },
    openTavern: () => { st.tavern.msg = ''; open('tavern'); },
    openJunker: () => { st.junker.msg = ''; open('junker'); },
    openMill: () => { st.mill.msg = ''; open('mill'); },
    openSparks: async () => { st.sparkshop.msg = ''; open('sparkshop'); await Spark.refresh(); if (cur === 'sparkshop') render(); },
    openMail: () => { st.village.tab = 'mail'; st.village.msg = ''; open('village'); },
    openLighthouse: () => { if (!lhMayLeave()) return; lhLeave(st.lighthouse); st.lighthouse.msg = ''; st.lighthouse.tab = 'quests'; open('lighthouse'); },
    openLegend, openLegendSettings: () => open('herocard'), openHeroCard: openLegend,
    openWreck: () => { st.wreck.msg = ''; open('wreck'); },
    openChest: (kind) => { st.chest.msg = ''; st.chest.kind = kind || 'sapphire'; open('chest'); },
    deepReward,
    openLogin: () => { st.login.msg = ''; open('login'); },
    openLibrary: () => { st.library.tab = 'npc'; st.library.msg = ''; open('library'); },
    openJeweler: () => { st.jeweler.msg = ''; open('jeweler'); },
    openArtistWorkshop: () => { st.artistWorkshop.msg = ''; open('artistWorkshop'); },
    openValor: () => open('valor'),
    openToday: () => open('today'),
    todayPending, questPending,
    openQuestJournal: () => { st.questJournal.tab = questPending() ? 'ready' : 'active'; open('questJournal'); },
    markedSpecies,
    openCredits: () => open('credits'),
    openFactions: (first = false) => {
      st.fac.first = first; st.fac.msg = '';
      if (first) {
        st.fac.name = Profile.data.name || ''; st.fac.gender = Profile.data.gender || null; st.fac.picked = Profile.data.faction || null;
        if(window.hmWinter && !Profile.data.faction && !Profile.data.name){
          st.fac.name=window.hmWinter.nickname;
          st.fac.gender=window.hmWinter.gender;
          st.fac.picked='human';
        }
        st.fac.step = st.fac.picked ? 'detail' : 'crest';
      }
      open('faction');
    } };
})();


/* 1.7.6: подсказка к медали на свитке (только при наведении мыши): название, суть и прогресс. Родная всплывающая подсказка убрана. */
(function () {
  let tip = null, cur = null;
  const hide = () => { if (tip) tip.hidden = true; cur = null; };
  const make = () => { if (tip) return tip; tip = document.createElement('div'); tip.className = 'medal-tip'; tip.hidden = true; tip.setAttribute('role', 'tooltip'); try { if (Art.has('ui/card-scroll')) tip.style.setProperty('--scrollimg', `url('${new URL(Art.url('ui/card-scroll'), location.href).href}')`); } catch (e) { /* без картинки — цветной фон */ } document.body.appendChild(tip); return tip; };
  const show = (e) => {
    const m = e.target.closest && e.target.closest('.medal-round[data-tip]');
    if (!m) { if (cur) hide(); return; }
    if (m === cur) return;
    cur = m;
    const t = make(), full = m.dataset.tip || '', k = full.indexOf(' — ');
    const name = k > 0 ? full.slice(0, k) : full, rest = k > 0 ? full.slice(k + 3) : '';
    t.innerHTML = '<div class="mt-in"><b></b><span></span></div>';
    t.querySelector('b').textContent = name; t.querySelector('span').textContent = rest;
    t.hidden = false;
    const r = m.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
    const x = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
    let y = r.top - h - 6; if (y < 8) y = Math.max(8, Math.min(r.bottom + 6, window.innerHeight - h - 8));
    t.style.left = x + 'px'; t.style.top = y + 'px';
  };
  document.addEventListener('mouseover', show);
  document.addEventListener('focusin', show);
  document.addEventListener('focusout', hide);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  window.addEventListener('resize', hide);
  document.addEventListener('scroll', hide, true);
  document.addEventListener('click', hide, true);
})();

// On mobile the keyboard can shrink the visual viewport without resizing the layout.
if (typeof window !== 'undefined' && window.visualViewport && typeof document !== 'undefined') {
  const viewport = window.visualViewport;
  let frame;
  function fitKeyboard() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const input = document.activeElement;
      const panel = input?.matches('input, textarea') && input.closest('.modal-back, #hm-account-dialog');
      const previous = document.querySelector('[data-keyboard-panel]');
      if (previous && previous !== panel) previous.removeAttribute('data-keyboard-panel');
      if (!panel) return;
      if (viewport.scale !== 1 || viewport.height >= window.innerHeight - 60) {
        panel.removeAttribute('data-keyboard-panel');
        return;
      }
      panel.dataset.keyboardPanel = '';
      panel.style.setProperty('--visible-height', viewport.height + 'px');
      panel.style.setProperty('--visible-top', viewport.offsetTop + 'px');
      const rect = input.getBoundingClientRect();
      if (rect.bottom > viewport.offsetTop + viewport.height || rect.top < viewport.offsetTop)
        input.scrollIntoView({block:'center',behavior:'instant'});
    });
  }
  viewport.addEventListener('resize', fitKeyboard);
  viewport.addEventListener('scroll', fitKeyboard);
  document.addEventListener('focusin', fitKeyboard);
  document.addEventListener('focusout', fitKeyboard);
}
