if (typeof _t === 'undefined' && typeof require === 'function') require('./i18n.js'); // i18n
/* Медали: аккаунтная коллекция наград за (а) первую победу над каждым видом бестиария и (б) круглые
   вехи собранных за все бои линий из 5 камней подряд. Каждая медаль даёт небольшой, но НАВСЕГДА
   постоянный бонус характеристики — заметно меньше, чем даёт вещь того же цвета, чтобы десяток-другой
   медалей не перевешивал обычную прокачку снаряжением (см. js/balance.js: budget растёт с уровнем
   в разы быстрее). Чистая логика без интерфейса — можно тестировать в Node (см. js/daily.js — тот же приём).

   Хранится в Profile.data.medals = { earned: [{ id, tier }], fiveStreaks: 0 }:
     earned      — список уже полученных медалей; tier — цвет героя на момент получения (для свечения медали);
     fiveStreaks — сколько всего линий из 5 камней собрано игроком за все бои (для вех). */

const ME_B = (typeof Bestiary !== 'undefined') ? Bestiary : require('./bestiary.js');
const ME_G = (typeof Gear !== 'undefined') ? Gear : require('./items.js');

const ME_X = () => ((typeof Elixirs !== 'undefined') ? Elixirs : require('./elixirs.js'));

const Medals = (() => {
  // Медаль за первую победу над видом. Характеристика подобрана по духу монстра — понемногу разных
  // приёмов, чтобы коллекция медалей давала не один раздутый стат, а всестороннюю прибавку.
  const KILL_STAT = {
    rat: 'health', wolf: 'power', bandit: 'block', goblin: 'power', skeleton: 'defense',
    boar: 'power', troll: 'health', golem: 'defense', wraith: 'ricochet', dragon: 'fury',
    orc: 'power', orcShaman: 'power', ghoul: 'health', crab: 'block', bolotnik: 'ricochet',
    shadow: 'fury', treant: 'defense', mushroom: 'health',
  };
  // Небольшой фиксированный бонус за медаль (в единицах той же характеристики, что и у вещей — см. items.js).
  // Сила медалей — число, прибавляемое к удару. Значения заданы в старой шкале «очков» и переводятся функцией P
  // (≈ 0,045 × средний рост урона героя ≈ 0,22 Силы за очко, не меньше 1): все медали вместе дают порядка 20 Силы.
  const P = (n) => Math.max(1, Math.round(n * 0.22));
  const KILL_AMOUNT = { power: P(3), health: 3, defense: 1, initiative: 1, ricochet: 1, block: 1, fury: 1 };
  const killMedalId = (species) => 'kill:' + species;
  const killSpecies = (id) => (id.startsWith('kill:') ? id.slice(5) : null);

  // Заслужена ли медаль за первую победу над видом. killCounts — Profile.data.bestiary (вид → { wins, tier }).
  // Возвращает id медали, если она положена и ещё не получена, иначе null.
  function checkKillMedal(species, killCounts, earned = []) {
    if (!ME_B.MONSTERS[species]) return null;
    const rec = killCounts && killCounts[species];
    if (!rec || rec.wins < 1) return null;
    const id = killMedalId(species);
    return earned.some((m) => m.id === id) ? null : id;
  }

  // Растущая серия вех по числу собранных за все бои линий из 5 камней — тот же дух, что у чисел
  // ежедневной лотереи и заданий (js/daily.js, js/quests.js): не слишком часто, но и не годами ждать.
  const STREAK_MILESTONES = [50, 150, 300, 600, 1000, 1750, 3000];
  const streakMedalId = (n) => 'streak:' + n;

  // Заслужена ли следующая веха. Возвращает id самой младшей ещё не полученной вехи, которая уже достигнута,
  // либо null. total — Profile.data.medals.fiveStreaks (счётчик всех собранных линий из 5 камней).
  function checkFiveStreakMedal(total, earned = []) {
    for (const n of STREAK_MILESTONES) {
      const id = streakMedalId(n);
      if (total >= n && !earned.some((m) => m.id === id)) return id;
    }
    return null;
  }

  // Растущая серия вех для убийств заклинанием Удар (см. js/combat.js/js/game.js: Удар — универсальное
  // заклинание всех фракций, доступное с 1-го уровня, наносящее фиксированный базовый урон героя; когда
  // им добит монстр, засчитывается в эту отдельную серию, не смешиваясь с медалями «первая победа над
  // видом»). Те же по духу вехи, что у похожих «числовых» серий (see STREAK_MILESTONES) — не слишком
  // часто в начале, но и не годами ждать сотую.
  const STRIKE_LEGACY = [5, 15, 40, 100, 220, 450, 850, 1500, 2500, 4000];
  const STRIKE_MILESTONES = [5, 15, 30, 50, 75, 100, 150, 200, 300, 500];
  const strikeMedalId = (n) => 'strike:' + n;

  // Заслужена ли следующая веха убийств Ударом. total — счётчик добиваний Ударом за все бои
  // (см. Profile.data.medals.strikeKills). Возвращает id самой младшей ещё не полученной достигнутой вехи.
  function checkStrikeMedal(total, earned = []) {
    for (const n of STRIKE_MILESTONES) {
      const id = strikeMedalId(n);
      if (total >= n && !earned.some((m) => m.id === id)) return id;
    }
    return null;
  }

  // 1.3.9 «Меткий стрелок»: добивания метательным оружием (болт, лунная стрела). Те же вехи, бонус — Проворство.
  const SHOT_LEGACY = [5, 15, 40, 100, 220, 450, 850, 1500, 2500, 4000];
  const SHOT_MILESTONES = [5, 15, 40, 60, 90, 120, 160, 200, 250, 300];
  const shotMedalId = (n) => 'shot:' + n;
  // Старые награды переносятся по порядковому номеру, а накопленный счётчик сохраняется.
  function migrateShotMedals(m, tier) {
    const mapId = id => {
      const idx = SHOT_LEGACY.findIndex(n => shotMedalId(n) === id);
      return idx < 0 ? id : shotMedalId(SHOT_MILESTONES[idx]);
    };
    const byId = new Map();
    for (const e of m.earned || []) {
      if (!e || typeof e.id !== 'string') continue;
      const id = mapId(e.id), prev = byId.get(id);
      if (!prev || (e.tier || 0) > (prev.tier || 0)) byId.set(id, {...e,id});
    }
    const total = Math.max(0, Number(m.shotKills) || 0);
    for (const n of SHOT_MILESTONES) if (total >= n && !byId.has(shotMedalId(n))) byId.set(shotMedalId(n), {id:shotMedalId(n),tier});
    m.earned = [...byId.values()];
    if (Array.isArray(m.fav)) m.fav = [...new Set(m.fav.map(mapId))];
    m.shotV2 = true;
  }
  function checkShotMedal(total, earned = []) {
    for (const n of SHOT_MILESTONES) { const id = shotMedalId(n); if (total >= n && !earned.some((m) => m.id === id)) return id; }
    return null;
  }

  // 2.0.4 «Чародей»: заклинания, применённые в ПОБЕДНЫХ боях (все виды вместе: Крест, Квадрат, Молния, Хаос, Удар, выстрелы). Числа большие —
  // по 10–20 заклинаний за бой, до последней вехи — годы игры. Счётчик — Profile.data.medals.spellWins.
  const SPELL_LEGACY = [100, 300, 750, 1500, 3000, 6000, 12000, 25000, 50000, 100000];
  const SPELL_MILESTONES = [100, 300, 750, 1500, 3000, 6000, 10000, 15000, 22000, 30000];
  const spellMedalId = (n) => 'spell:' + n;
  function checkSpellMedal(total, earned = []) {
    for (const n of SPELL_MILESTONES) { const id = spellMedalId(n); if (total >= n && !earned.some((m) => m.id === id)) return id; }
    return null;
  }

  /* 1.7.5: «Алхимик» — по медали за первый выпитый эликсир каждого из девяти видов (в бою). Бонус — по духу эликсира, небольшой;
     комплект из всех девяти даёт умение «Мастер зелий» (эликсиры сильнее на 20%) и реликвию «Флакон алхимика». */
  const ELIXIR_ORDER = ['power', 'defense', 'block', 'ricochet', 'fury', 'cunning', 'health', 'stones', 'swap'];
  const ELIXIR_BONUS = { power: { power: 1 }, defense: { defense: 1 }, block: { block: 1 }, ricochet: { ricochet: 1 }, fury: { fury: 1 }, cunning: { cunning: 1 }, health: { health: 4 }, stones: { cunning: 1 }, swap: { initiative: 1 } };
  const elixirMedalId = (k) => 'elixir:' + k;
  const elixirKey = (id) => (id.startsWith('elixir:') ? id.slice(7) : null);
  // Медаль за выпитый эликсир вида kind: id, если положена и ещё не получена, иначе null.
  function checkElixirMedal(kind, earned = []) {
    return null;   // 2.0.7: медали за первый глоток каждого вида отменены — вместо них 10-уровневая цепочка «Выпито»
  }

  // 1.7.5: «Выпито эликсиров» — вехи по числу выпитых в боях эликсиров любого вида (счётчик Profile.data.medals.drunk).
  const ENDURE_AT = [200, 750, 2000];   // 2.0.7: на этих вехах «Выпито эликсиров» выдаётся эликсир «Стойкость»
  const DRUNK_LEGACY = [50, 150, 400, 900, 1800, 3000, 4500, 6500, 9000, 12000];
  const DRUNK_MILESTONES = [50, 100, 200, 350, 500, 750, 1000, 1500, 2000, 2500];   // 2.0.7: 10 уровней, «выпито должно быть много»; первая веха — 50
  const drunkMedalId = (n) => 'drunk:' + n;
  // Preserve old ranks and favourites, then credit already completed new
  // milestones. Called once on load/import; the counter is never changed.
  function migrateCareerMedals(m,tier) {
    if(m.careerV2)return {endure:0};
    const series=[
      ['strike',STRIKE_LEGACY,STRIKE_MILESTONES,'strikeKills'],
      ['spell',SPELL_LEGACY,SPELL_MILESTONES,'spellWins'],
      ['drunk',DRUNK_LEGACY,DRUNK_MILESTONES,'drunk']
    ];
    const mapId=id=>{
      if(typeof id!=='string')return id;
      for(const [prefix,old,now] of series){
        const i=old.findIndex(n=>id===prefix+':'+n);
        if(i>=0)return prefix+':'+now[i];
      }
      return id;
    };
    const byId=new Map();
    for(const e of Array.isArray(m.earned)?m.earned:[]){
      if(!e||typeof e.id!=='string')continue;
      const id=mapId(e.id),prev=byId.get(id);
      if(!prev||(e.tier||0)>(prev.tier||0))byId.set(id,{...e,id});
    }
    let endure=0;
    for(const [prefix,old,now,field] of series){
      const count=Math.max(0,Number(m[field])||0);
      for(const n of now){
        const id=prefix+':'+n;
        if(count<n||byId.has(id))continue;
        byId.set(id,{id,tier});
        if(prefix==='drunk'&&ENDURE_AT.includes(n))endure++;
      }
    }
    m.earned=[...byId.values()];
    if(Array.isArray(m.fav))m.fav=[...new Set(m.fav.map(mapId))];
    m.careerV2=true;
    return {endure};
  }
  function checkDrunkMedal(total, earned = []) {
    for (const n of DRUNK_MILESTONES) { const id = drunkMedalId(n); if (total >= n && !earned.some((m) => m.id === id)) return id; }
    return null;
  }

  /* 1.6.2: ступени медали за вид — бронза (1 победа), серебро (25), золото (100). Бонус медали растёт ×1, ×2, ×3.
     Ступень считается по Profile.data.bestiary[вид].wins, отдельно в сейве ничего не хранится. */
  // 2.3.8: лесенка по виду — 10 ступеней (цвета игры от красного до обсидианового) по числу побед над видом.
  // Сама медаль выдаётся за первую победу (ступень 0); дальше цвет кружка растёт. У боссов пороги ниже.
  const RANK_WINS_COMMON = [3, 10, 25, 50, 90, 150, 250, 400, 600, 900];
  const RANK_WINS_BOSS = [1, 2, 4, 7, 11, 16, 23, 32, 45, 60];
  const RANK_WINS = RANK_WINS_COMMON;
  const isBossSpecies = (sp) => !!(ME_B.MONSTERS[sp] && ME_B.MONSTERS[sp].boss);
  const winsLadder = (sp) => (isBossSpecies(sp) ? RANK_WINS_BOSS : RANK_WINS_COMMON);
  const rankNames = () => ((typeof Tiers !== 'undefined' ? Tiers : require('./tiers.js')).LIST.map((t) => t.name));
  const rankFor = (wins, sp) => winsLadder(sp).filter((w) => (wins || 0) >= w).length;             // 0..10
  const nextRankWins = (wins, sp) => winsLadder(sp).find((w) => (wins || 0) < w) || null;
  const rankOf = (species, bestiary) => rankFor(bestiary && bestiary[species] && bestiary[species].wins, species);

  // Бонус характеристик одной медали: { стат: значение }. bestiary — Profile.data.bestiary (для ступени медали за вид).
  function bonusFor(id, bestiary) {
    const species = killSpecies(id);
    if (species) {
      // 2.3.8: на простых ступенях — здоровье и броня; главная характеристика вида (Сила, Ярость, Блок, Рикошет) — только на 10-й
      const L = bestiary ? rankOf(species, bestiary) : 0, out = { health: 2 + L };
      if (L >= 5) out.defense = Math.floor(L / 5);
      if (L >= 10) { const st = KILL_STAT[species] || 'defense'; out[st] = (out[st] || 0) + (st === 'health' || st === 'defense' ? 2 : 1); }
      return out;
    }
    if (id.startsWith('streak:')) {
      const n = Number(id.slice(7)), idx = Math.max(0, STREAK_MILESTONES.indexOf(n));
      const amt = 2 + idx;                        // дальние вехи редки — награда за них весомее
      return idx >= 5 ? { power: idx - 4, defense: amt, health: 4 * amt } : { defense: amt, health: 4 * amt };   // 2.3.8: Сила только на дальних вехах
    }
    if (id.startsWith('strike:')) {
      const n = Number(id.slice(7)), idx = Math.max(0, STRIKE_MILESTONES.indexOf(n));
      const amt = 1 + idx;                        // та же логика, что у streak: дальше веха — весомее награда
      // 8 первых медалей уже упираются в потолок Ярости; дальние вехи должны
      // давать ощутимую награду даже герою с полностью развитой экипировкой.
      return idx >= 8 ? { fury: amt, health: 12 + (idx - 8) * 8 } : { fury: amt };
    }
    if (id.startsWith('spell:')) {                  // 2.0.4: ХП растёт с вехой, Сила — каждую вторую веху
      const idx = Math.max(0, SPELL_MILESTONES.indexOf(Number(id.slice(6))));
      return { health: 4 * (1 + idx), power: 1 + Math.floor(idx / 2) };
    }
    if (id.startsWith('drunk:')) {                  // здоровье растёт с вехой; каждая третья веха (3-я, 6-я) добавляет Хитрость
      const idx = Math.max(0, DRUNK_MILESTONES.indexOf(Number(id.slice(6))));
      return idx % 3 === 2 ? { health: 3 * (1 + idx), cunning: (idx + 1) / 3 } : { health: 3 * (1 + idx) };
    }
    if (elixirKey(id)) return { ...(ELIXIR_BONUS[elixirKey(id)] || {}) };
    if (id.startsWith('m:')) { const mm = masterOf(id); return mm ? MASTER[mm.s].bonus(mm.idx) : {}; }
    if (id.startsWith('daily:')) { const idx = Math.max(0, DAILY_MILESTONES.indexOf(Number(id.slice(6)))); return { power: P(1 + idx), health: 3 * (1 + idx) }; }
    if (secretKey(id)) return { ...(SECRET[secretKey(id)] ? SECRET[secretKey(id)].bonus : {}) };
    if (worldKey(id)) return { ...(WORLD[worldKey(id)] ? WORLD[worldKey(id)].bonus : {}) };
    if (styleKey(id)) return { ...(STYLE[styleKey(id)] ? STYLE[styleKey(id)].bonus : {}) };
    if (id.startsWith('shot:')) {
      const idx = Math.max(0, SHOT_MILESTONES.indexOf(Number(id.slice(5))));
      // 1.6.2: в основном здоровье, а каждая третья веха (idx 2, 5, 8) — ещё и полезная характеристика (Рикошет)
      return idx % 3 === 2 ? { health: 4 * (1 + idx), ricochet: (idx + 1) / 3 } : { health: 4 * (1 + idx) };
    }
    return {};
  }

  /* Уровень героя, необходимый, чтобы значок медали id визуально «открылся» полноценным цветом своего тира
     на Стене доблести (см. js/screens.js), даже если игрок уже выполнил условие получения — см.
     docs/balance.md «Стена доблести». Веха/вид даётся раньше, чем открывается её тир-бейдж: тир растёт
     с индексом вехи (дальняя веха — старше тир), а требуемый уровень героя следует тому же шагу, что и
     открытие вещей по цвету (Hero.itemLevel — один цвет на каждые 10 уровней героя). */
  function tierUnlockLevel(id) {
    if (killSpecies(id)) return 1;                              // медали за первую победу видны с самого начала
    if (id.startsWith('m:')) { const mm = masterOf(id); return mm ? 1 + mm.idx * 10 : 1; }
    const list = id.startsWith('spell:') ? SPELL_MILESTONES : id.startsWith('drunk:') ? DRUNK_MILESTONES : id.startsWith('streak:') ? STREAK_MILESTONES : id.startsWith('strike:') ? STRIKE_MILESTONES : id.startsWith('shot:') ? SHOT_MILESTONES : null;
    if (!list) return 1;
    const idx = Math.max(0, list.indexOf(Number(id.slice(id.indexOf(':') + 1))));
    return 1 + idx * 10;                                         // 1.6.6: шаг — 10 уровней на цвет, как у вещей
  }

  /* 1.6.2: разделы Стены доблести и бонус за комплект. Когда в разделе получены ВСЕ медали, к бонусам
     добавляется награда раздела (она весомее одной медали, но сумма по-прежнему меньше, чем даёт хорошая вещь). */
  const GROUPS = {
    kill:   { name: _t("Охотник"),         ids: () => ME_B.ORDER.map(killMedalId),            bonus: { power: P(3), defense: 3, health: 10, leech: 5, leechPower: 4 } },
    streak: { name: _t("Мастер линий"),    ids: () => STREAK_MILESTONES.map(streakMedalId),    bonus: { power: P(4), defense: 4 } },
    strike: { name: _t("Мастер Удара"),    ids: () => STRIKE_MILESTONES.map(strikeMedalId),    bonus: { fury: 6, health: 10 } },
    style:  { name: _t("Мастер боя"),        ids: () => STYLE_ORDER.map(styleMedalId),        bonus: { power: P(8), ricochet: 3 } },
    world:  { name: _t("Путешественник"),    ids: () => WORLD_ORDER.map(worldMedalId),        bonus: { health: 20, block: 2 } },
    secret: { name: _t("Тайны"),             ids: () => SECRET_ORDER.map(secretMedalId),       bonus: { cunning: 4 } },
    daily:  { name: _t("Верный испытанию"),  ids: () => DAILY_MILESTONES.map(dailyMedalId),   bonus: { power: P(4), health: 15 } },
    shot:   { name: _t("Меткий стрелок"),  ids: () => SHOT_MILESTONES.map(shotMedalId),        bonus: { health: 20, ricochet: 2 } },
    elixir: { name: _t("Алхимик"),          ids: () => DRUNK_MILESTONES.map(drunkMedalId),         bonus: { health: 15, power: P(3), defense: 3 } },
  };
  /* 1.6.3: за каждый собранный комплект — особое умение (действует в обычных боях, не в Испытании дня) и реликвия-амулет
     (id вещи — 'relic-<раздел>', выдаётся один раз, см. Profile.grantMedal). */
  const PERKS = {
    kill:   { name: _t("Чутьё охотника"),   desc: _t("+25% монет и ресурсов с побед") },
    streak: { name: _t("Эхо линий"),         desc: _t("бой начинается с половиной заряда приёма народа") },
    shot:   { name: _t("Меткий глаз"),       desc: _t("+35% к урону болта и бомбы") },
    style:  { name: _t("Боевая стойка"),     desc: _t("первый удар по вам в каждом бою блокируется") },
    world:  { name: _t("Бывалый путник"),    desc: _t("+15% опыта с побед") },
    secret: { name: _t("Счастливчик"),       desc: _t("+10% к шансу найти расходник после победы") },
    elixir: { name: _t("Мастер зелий"),    desc: _t("эликсиры действуют на 20% сильнее") },
    daily:  { name: _t("Второе дыхание"),    desc: _t("раз за бой вы встаёте с 30% ХП вместо гибели") },
  };
  const perksOf = (earned = []) => Object.keys(PERKS).filter((k) => groupDone(k, earned));
  const hasPerk = (earned, k) => groupDone(k, earned);
  const relicId = (k) => 'relic-' + k;
  const GROUP_ORDER = ['kill', 'streak', 'strike', 'shot', 'style', 'world', 'secret', 'daily', 'elixir'];
  const groupProgress = (key, earned = []) => { const ids = GROUPS[key].ids(); return { done: ids.filter((id) => earned.some((m) => m.id === id)).length, total: ids.length }; };
  const groupDone = (key, earned = []) => {
    const p = groupProgress(key, earned);
    // Собранная до обновления «Боевая стойка» не отнимается при замене старой медали.
    if(key==='style' && earned.find(m=>m.id==='style:alchemist')?.legacyStyleComplete!==false && ['flawless','swift','nomagic','onespell','alchemist'].every(k=>earned.some(m=>m.id===styleMedalId(k))))return true;
    if (key === 'style' && earned.some(m => m.id === 'style:tactician' && m.legacyStyleComplete === true) && ['flawless','swift','nomagic','onespell','tactician'].every(k=>earned.some(m=>m.id===styleMedalId(k)))) return true;
    return p.total > 0 && p.done >= p.total;
  };

  // Коллекция мастерства: накопительные победы над разными видами не слабее героя.
  const STYLE = {
    flawless: { name: _t("Без единой царапины"), desc: _t("5 побед без получения урона"), bonus: { block: 2 }, need: 5, test: s => s.damageTaken === 0 && !s.revived },
    swift: { name: _t("Молниеносная победа"), desc: _t("5 побед не более чем за 4 хода"), bonus: { power: P(2) }, need: 5, test: s => s.moves > 0 && s.moves <= 4 },
    nomagic: { name: _t("Чистые руки"), desc: _t("10 побед без заклинаний"), bonus: { defense: 2 }, need: 10, test: s => s.spells === 0 },
    onespell: { name: _t("Один выстрел"), desc: _t("5 побед с ровно одним заклинанием"), bonus: { fury: 2 }, need: 5, test: s => s.spells === 1 },
    alchemist: { name: _t("Алхимик боя"), desc: _t("победить, выпив в одном бою не меньше трёх эликсиров"), bonus: { health: 8 }, test: () => false }, // сохранена для прежних наград
    unbroken: { name: _t("Несокрушимый воин"), desc: _t("Победить 3 разных боссов без эликсиров жизни и воскрешения"), bonus: {}, need: 3, test: s => s.boss === true && !s.healElixir && !s.revived },
    tactician: { name: _t("Тактик"), desc: _t("победить пять разных существ минимум на 5 уровней выше героя, без эликсиров и воскрешения; при приближении к 100-му уровню — существ 100-го уровня"), bonus: { health: 8 }, test: (s) => s.tacticianCount >= 5 },
  };
  const STYLE_ORDER = ['flawless', 'swift', 'nomagic', 'onespell', 'tactician', 'unbroken'];
  const tacticianSpecies = (medals) => [...new Set((Array.isArray(medals?.tactician)?medals.tactician:[]).filter(id=>typeof id==='string'&&Object.prototype.hasOwnProperty.call(ME_B.MONSTERS,id)))].slice(0,5);
  const tacticianCount = medals => tacticianSpecies(medals).length;
  function tacticianStep(medals, stats) {
    const ids=tacticianSpecies(medals);
    if(!stats || !stats.eligible || stats.elixirs!==0 || stats.revived || !Number.isInteger(stats.heroLevel) || !Number.isInteger(stats.enemyLevel) || stats.heroLevel<1 || stats.heroLevel>100 || stats.enemyLevel<Math.min(100,stats.heroLevel+5) || stats.enemyLevel>100 || !Object.prototype.hasOwnProperty.call(ME_B.MONSTERS,stats.species) || ids.includes(stats.species) || ids.length>=5)return ids;
    return [...ids,stats.species];
  }
  const styleMedalId = (k) => 'style:' + style0(k);
  const style0 = (k) => k;
  const styleKey = (id) => (id.startsWith('style:') ? id.slice(6) : null);
  function cleanStyleProgress(raw) {
    const out = {};
    for (const k of STYLE_ORDER.filter(k => k !== 'tactician')) {
      out[k] = [...new Set((Array.isArray(raw?.[k]) ? raw[k] : []).filter(v => typeof v === 'string' && Object.prototype.hasOwnProperty.call(ME_B.MONSTERS, v)))].slice(0, STYLE[k].need);
    }
    return out;
  }
  function checkStyleMedals(stats, earned = [], progress = {}) {
    if (!stats || stats.eligible !== true || !Number.isInteger(stats.heroLevel) || !Number.isInteger(stats.enemyLevel) || stats.enemyLevel < stats.heroLevel || !Object.prototype.hasOwnProperty.call(ME_B.MONSTERS, stats.species)) return [];
    const won = [];
    for (const k of STYLE_ORDER) {
      if (earned.some(m => m.id === styleMedalId(k)) || !STYLE[k].test(stats)) continue;
      if (k === 'tactician') { won.push(styleMedalId(k)); continue; }
      const list = progress[k] = Array.isArray(progress[k]) ? progress[k] : [];
      if (!list.includes(stats.species) && list.length < STYLE[k].need) list.push(stats.species);
      if (list.length >= STYLE[k].need) won.push(styleMedalId(k));
    }
    return won;
  }

  /* 1.6.2: медали за мир — обойти здания, открыть все четыре сундука, найти тайники, получить благословения.
     Счётчики хранятся в Profile.data.medals.world = { visited: {id:1}, caches, altars }. */
  const WORLD = {
    visit:  { name: _t("Свой в посёлке"),   desc: _t("побывать в 12 разных зданиях"),            bonus: { health: 10 },  test: (w) => Object.keys(w.visited || {}).length >= 12 },
    chests: { name: _t("Хранитель ключей"), desc: _t("открыть все четыре сундука побережья"),    bonus: { power: P(3) },    test: (w, d) => !!(d && d.chestOpened && d.xchests && d.xchests.ruby && d.xchests.emerald && d.xchests.obsidian) },
    caches: { name: _t("Кладоискатель"),    desc: _t("найти 10 тайников"),                       bonus: { defense: 3 },  test: (w) => (w.caches || 0) >= 10 },
    altars: { name: _t("Благословлённый"),  desc: _t("получить благословение у 5 древних алтарей"), bonus: { cunning: 3 }, test: (w) => (w.altars || 0) >= 5 },
  };
  const WORLD_ORDER = ['visit', 'chests', 'caches', 'altars'];
  const worldMedalId = (k) => 'world:' + k;
  const worldKey = (id) => (id.startsWith('world:') ? id.slice(6) : null);
  function checkWorldMedals(w, d, earned = []) {
    return WORLD_ORDER.filter((k) => WORLD[k].test(w || {}, d) && !earned.some((m) => m.id === worldMedalId(k))).map(worldMedalId);
  }

  /* 1.6.2: коллекции — медали за все виды одного семейства дают +N% урона по этому семейству
     (Звери — самое большое семейство, поэтому награда выше). Считается из списка полученных медалей. */
  const collections = () => {
    const fam = {};
    for (const id of ME_B.ORDER) { const f = ME_B.MONSTERS[id].family; (fam[f] = fam[f] || []).push(id); }
    return Object.entries(fam).filter(([, ids]) => ids.length >= 2).map(([family, ids]) => ({ family, species: ids, pct: ids.length > 10 ? 8 : 5 }));
  };
  const collectionProgress = (c, earned = []) => c.species.filter((s) => earned.some((m) => m.id === killMedalId(s))).length;
  // Процент урона по семейству family от собранных коллекций (0, если коллекция не собрана).
  function familyBonus(earned = [], family) {
    const c = collections().find((x) => x.family === family);
    return c && collectionProgress(c, earned) === c.species.length ? c.pct : 0;
  }

  /* 1.6.2: скрытые медали — на Стене показаны как «?» без подсказки, пока не получены.
     Условия: ctx = { hpLeft, tier, heroTier, lossStreak, spent }. */
  const SECRET = {
    hair:    { name: _t("На волоске"),         desc: _t("победить, оставшись с 1 ХП"),                       bonus: { block: 2 },     test: (c) => c.win && c.hpLeft === 1 },
    giant:   { name: _t("Убийца великанов"),   desc: _t("победить существо на два цвета сильнее вас"),       bonus: { power: P(3) },     test: (c) => c.win && c.tier >= c.heroTier + 2 },
    stubborn:{ name: _t("Упрямый"),            desc: _t("проиграть 10 боёв подряд и не сдаться"),             bonus: { health: 10 },   test: (c) => (c.lossStreak || 0) >= 10 },
    spender: { name: _t("Широкая душа"),       desc: _t("потратить за один раз не меньше 100 золотых"),       bonus: { defense: 2 },   test: (c) => (c.spent || 0) >= 100 * 10000 },
  };
  const SECRET_ORDER = ['hair', 'giant', 'stubborn', 'spender'];
  const secretMedalId = (k) => 'secret:' + k;
  const secretKey = (id) => (id.startsWith('secret:') ? id.slice(7) : null);
  function checkSecretMedals(ctx, earned = []) {
    return SECRET_ORDER.filter((k) => SECRET[k].test(ctx || {}) && !earned.some((m) => m.id === secretMedalId(k))).map(secretMedalId);
  }

  /* 1.6.2: «Испытание дня» — серия дней подряд с победой в нём. Хранится в Profile.data.medals.daily = { last, n }. */
  const DAILY_MILESTONES = [3, 7, 14, 30, 60];
  const dailyMedalId = (n) => 'daily:' + n;
  const prevDay = (day) => { const [y, m, d] = day.split('-').map(Number), t = new Date(y, m - 1, d - 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  // Учитывает победу в испытании в день day: возвращает новое состояние { last, n }.
  const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
  function dailyStep(state, day) {
    const s = state || { last: '', n: 0 };
    if (s.last && day <= s.last) return s;
    if (s.last && prevDay(day) === s.last) return { last: day, n: s.n + 1, frz: s.frz };
    // 2.4.1: «день заморозки» — один пропущенный день серию не обнуляет (не чаще раза в 7 дней); серия не растёт за пропущенный день
    if (s.last && s.n > 0 && prevDay(prevDay(day)) === s.last && !(s.frz && daysBetween(s.frz, day) < 7)) return { last: day, n: s.n + 1, frz: day, froze: true };
    return { last: day, n: 1 };
  }
  function checkDailyMedal(n, earned = []) {
    for (const m of DAILY_MILESTONES) { const id = dailyMedalId(m); if (n >= m && !earned.some((e) => e.id === id)) return id; }
    return null;
  }

  /* 2.0.7: «мастерские» серии — по счётчику, 10 вех. Счётчики в Profile.data.medals.cnt[серия]:
     craft — изделий создано и закалено в Кузнице; depth — рекордный этаж подземелья (не сумма, а максимум);
     cut — огранок и вставленных самоцветов; rune — рун нанесено и обновлено. Бонусы небольшие, в единицах. */
  const MASTER = {
    craft: { name: _t("Кузнец"),      ms: [3, 8, 15, 25, 40, 60, 85, 115, 150, 200], bonus: (i) => ({ power: 1 + Math.floor(i / 2) }),                          group: { health: 20 } },
    depth: { name: _t("Глубина"),     ms: [2, 4, 6, 8, 10, 13, 16, 20, 25, 30],            bonus: (i) => ({ health: 4 * (1 + i) }),                                  group: { defense: 4, block: 2 } },
    cut:   { name: _t("Огранщик"),    ms: [1, 3, 6, 10, 16, 24, 34, 46, 60, 80],           bonus: (i) => ({ cunning: 1 + Math.floor(i / 3), health: 2 * (1 + i) }),  group: { cunning: 4 } },
    rune:  { name: _t("Рунописец"),   ms: [2, 6, 12, 22, 36, 54, 76, 100, 130, 170],       bonus: (i) => ({ initiative: 1 + Math.floor(i / 2), ...(i >= 8 ? { health: 12 + (i - 8) * 8 } : {}) }), group: { power: P(4) } },
    // 2.3.8: новые лесенки — простые ступени дают здоровье и броню, Сила только на последней
    elite: { name: _t("Охотник на элиту"), ms: [3, 10, 25, 50, 90, 150, 250, 400, 650, 1000], bonus: (i) => (i === 9 ? { health: 40, defense: 3, power: 1 } : { health: 4 * (1 + i), ...(i >= 3 ? { defense: Math.floor(i / 3) } : {}) }), group: { health: 30, defense: 3 } },
    hatch: { name: _t("Зверовод"),         ms: [1, 2, 4, 7, 11, 16, 23, 32, 45, 60],     bonus: (i) => ({ health: 3 * (1 + i), ...(i >= 4 ? { defense: Math.floor(i / 4) } : {}) }),                                group: { health: 25, defense: 4 } },
    arena: { name: _t("Гладиатор"),        ms: [3, 8, 15, 30, 50, 80, 120, 180, 260, 400], bonus: (i) => (i === 9 ? { health: 40, defense: 3, power: 1 } : { health: 4 * (1 + i), ...(i >= 3 ? { defense: Math.floor(i / 3) } : {}) }), group: { health: 30, defense: 3 } },
    // 2.4.0: скорпионы подземелья (80+ уровень): 1, 3, 5, 10 побед — Сила и боевые умения
    scorp: { name: _t("Убийца скорпионов"), ms: [1, 3, 5, 10, 15, 22, 30, 40, 55, 75], bonus: (i) => [{ health: 6 }, { defense: 1, health: 6 }, { fury: 1 }, { power: 1 }, { fury: 1, health: 10 }, { power: 1, defense: 1 }, { ricochet: 1 }, { power: 2 }, { fury: 2, cunning: 1 }, { power: 3, fury: 2 }][i], group: { power: 3, fury: 3, health: 20 } },
    // 2.3.8: победы над живыми игроками (счёт ведёт сервер через выдачу наград) — шаг крупнее, награды боевые, без здоровья и брони
    pvp:   { name: _t("Победитель живых"),  ms: [3, 10, 25, 50, 100, 175, 275, 400, 600, 900], bonus: (i) => [{ initiative: 1 }, { cunning: 1 }, { fury: 1 }, { ricochet: 1 }, { power: 1 }, { fury: 2 }, { ricochet: 2 }, { power: 2 }, { fury: 3, cunning: 1 }, { power: 3, fury: 2 }][i], group: { power: 4, fury: 3, ricochet: 2 } },
  };
  const MASTER_ORDER = ['craft', 'depth', 'cut', 'rune', 'elite', 'hatch', 'arena', 'pvp', 'scorp'];
  const masterMedalId = (s, n) => 'm:' + s + ':' + n;
  function masterOf(id) {
    const m = /^m:(\w+):(\d+)$/.exec(id || ''), d = m && MASTER[m[1]];
    if (!d) return null;
    const n = Number(m[2]), idx = d.ms.indexOf(n);
    return idx < 0 ? null : { s: m[1], n, idx };
  }
  // Новые медали серии s при счётчике total (все ещё не полученные пороги).
  const checkMaster = (s, total, earned = []) => (MASTER[s] ? MASTER[s].ms.filter((n) => total >= n && !earned.some((m) => m.id === masterMedalId(s, n))).map((n) => masterMedalId(s, n)) : []);
  const masterDone = (s, earned = []) => MASTER[s].ms.every((n) => earned.some((m) => m.id === masterMedalId(s, n)));
  function masterText(s, n) {
    return s === 'craft' ? _t("{0 изделие|изделия|изделий} в Кузнице (создано и закалено)", [n]) : s === 'depth' ? _t("Этаж подземелья: {0}", [n])
      : s === 'cut' ? _t("{0 огранка|огранки|огранок} и вставленных самоцветов", [n]) : s === 'elite' ? _t("{0 победа|победы|побед} над элитными существами", [n])
      : s === 'pvp' ? _t("{0 победа|победы|побед} над живыми игроками", [n])
      : s === 'arena' ? _t("{0 победа|победы|побед} на арене", [n])
      : s === 'scorp' ? _t("{0 победа|победы|побед} над скорпионами подземелья", [n])
      : s === 'hatch' ? _t("{0 питомец|питомца|питомцев} выведено из яиц", [n]) : _t("{0 руна|руны|рун} нанесено и обновлено", [n]);
  }

  const MEDAL_CAPS = { block: 10 };   // суммарно по всем медалям
  // Суммарный бонус всех полученных медалей — combine-совместимый объект характеристик (см. Gear.combine).
  function bonusStats(earned = [], bestiary) {
    let s = ME_G.blankStats();
    for (const m of earned.filter((e, i, a) => a.findIndex((x) => x.id === e.id) === i)) {
      // Замена награды: +8 здоровья остаётся, но две версии медали не суммируются.
      if(m.id==='style:alchemist' && earned.some(x=>x.id==='style:tactician'))continue;
      s = ME_G.combine(s, bonusFor(m.id, bestiary));
    }
    for (const k of GROUP_ORDER) if (groupDone(k, earned)) s = ME_G.combine(s, GROUPS[k].bonus);
    for (const k of MASTER_ORDER) if (masterDone(k, earned)) s = ME_G.combine(s, { ...ME_G.blankStats(), ...MASTER[k].group });
    for (const k in MEDAL_CAPS) if (s[k] > MEDAL_CAPS[k]) s[k] = MEDAL_CAPS[k];   // 2.0.7 (D2): потолок вещей остаётся вещам
    return s;
  }

  // 2.3.8: ближайшие к получению медали с долей прогресса — для панели на Стене доблести.
  // d — Profile.data. Возвращает до n записей { text, cur, need } по убыванию доли cur/need (доля < 1).
  function nearest(d, n = 3) {
    const m = (d && d.medals) || {}, out = [];
    const ladder = (list, cur, label) => { const need = list.find((x) => cur < x); if (need) out.push({ text: label(need), cur, need }); };
    for (const sp of ME_B.ORDER) {
      const w = (d && d.bestiary && d.bestiary[sp] && d.bestiary[sp].wins) || 0;
      if (w < 1) continue;
      const lv = rankFor(w, sp), need = nextRankWins(w, sp);
      if (need) out.push({ text: _t("{0}: ступень {1}", [ME_B.MONSTERS[sp].name, lv + 1]), cur: w, need });
    }
    ladder(STREAK_MILESTONES, m.fiveStreaks || 0, (x) => nameFor(streakMedalId(x)));
    ladder(STRIKE_MILESTONES, m.strikeKills || 0, (x) => nameFor(strikeMedalId(x)));
    ladder(SHOT_MILESTONES, m.shotKills || 0, (x) => nameFor(shotMedalId(x)));
    ladder(SPELL_MILESTONES, m.spellWins || 0, (x) => nameFor(spellMedalId(x)));
    ladder(DRUNK_MILESTONES, m.drunk || 0, (x) => nameFor(drunkMedalId(x)));
    for (const k of MASTER_ORDER) ladder(MASTER[k].ms, (m.cnt && m.cnt[k]) || 0, (x) => nameFor(masterMedalId(k, x)));
    return out.filter((e) => e.cur > 0).sort((a, b) => b.cur / b.need - a.cur / a.need).slice(0, n);
  }

  // Человекочитаемое название медали (для окна медалей).
  function nameFor(id) {
    const species = killSpecies(id);
    if (species) return ME_B.MONSTERS[species] ? _t("Первая победа: {0}", [ME_B.MONSTERS[species].name]) : id;
    if (id.startsWith('streak:')) return _t("{0 линия|линии|линий} из 5 камней", [id.slice(7)]);
    if (id.startsWith('strike:')) return _t("{0 добивание|добивания|добиваний} Ударом", [id.slice(7)]);
    if (id.startsWith('shot:')) return _t("{0 добивание|добивания|добиваний} метким выстрелом", [id.slice(5)]);
    if (styleKey(id) && STYLE[styleKey(id)]) return STYLE[styleKey(id)].name;
    if (worldKey(id) && WORLD[worldKey(id)]) return WORLD[worldKey(id)].name;
    if (secretKey(id) && SECRET[secretKey(id)]) return SECRET[secretKey(id)].name;
    if (id.startsWith('spell:')) return _t("{0 заклинание|заклинания|заклинаний} в победных боях", [id.slice(6)]);
    if (id.startsWith('drunk:')) return _t("{0 выпитый эликсир|выпитых эликсира|выпитых эликсиров}", [id.slice(6)]);
    if (elixirKey(id)) return _t("Выпит: {0}", [ME_X().KINDS[elixirKey(id)].name]);
    if (id.startsWith('m:')) { const mm = masterOf(id); return mm ? masterText(mm.s, mm.n) : id; }
    if (id.startsWith('daily:')) return _t("{0 день|дня|дней} подряд в Испытании дня", [id.slice(6)]);
    return id;
  }

  return { MASTER, MASTER_ORDER, masterMedalId, masterOf, checkMaster, masterDone, SPELL_MILESTONES, spellMedalId, checkSpellMedal, DRUNK_MILESTONES, ENDURE_AT, drunkMedalId, checkDrunkMedal, ELIXIR_ORDER, ELIXIR_BONUS, elixirMedalId, elixirKey, checkElixirMedal, PERKS, perksOf, hasPerk, relicId, DAILY_MILESTONES, dailyMedalId, dailyStep, checkDailyMedal, SECRET, SECRET_ORDER, secretMedalId, secretKey, checkSecretMedals, collections, collectionProgress, familyBonus, WORLD, WORLD_ORDER, worldMedalId, worldKey, checkWorldMedals, STYLE, STYLE_ORDER, styleMedalId, styleKey, checkStyleMedals, cleanStyleProgress, tacticianCount, tacticianStep, RANK_WINS, RANK_WINS_COMMON, RANK_WINS_BOSS, winsLadder, rankNames, rankFor, nextRankWins, rankOf, GROUPS, GROUP_ORDER, groupProgress, groupDone, SHOT_MILESTONES, shotMedalId, checkShotMedal, migrateShotMedals, migrateCareerMedals, KILL_STAT, KILL_AMOUNT, STREAK_MILESTONES, STRIKE_MILESTONES, killMedalId, killSpecies, streakMedalId,
    strikeMedalId, checkKillMedal, checkFiveStreakMedal, checkStrikeMedal, bonusFor, bonusStats, nameFor, nearest, tierUnlockLevel };
})();

// Для тестов в Node.js (в браузере не используется).
if (typeof module !== 'undefined') module.exports = Medals;
