// 1.5.4: «живой мир» — события, логова, элитные, Арена теней, Испытание дня. Запуск: node tests/world.test.js
const assert = require('assert');
global.Tiers = require('../js/tiers.js');
global.Gear = require('../js/items.js');
global.Bestiary = require('../js/bestiary.js');
const HexMap = require('../js/hexmap.js');
global.HexMap = HexMap;
const World = require('../js/world.js');
const loot = require('../js/balance.js').economy.battleLoot;
for (const id of World.ZONE_IDS) assert.ok(World.zoneReward(id).coins >= 2 * loot[World.ZONE_BOSSES[id].tier - 1]);

for (const seed of [1, 777, 424242]) {
  const map = HexMap.generate(seed);
  const spawnsBefore = JSON.stringify(map.spawns);
  const w = World.place(map), w2 = World.place(HexMap.generate(seed));
  assert.strictEqual(JSON.stringify(map.spawns), spawnsBefore, 'существа на карте не меняются');
  assert.deepStrictEqual(w.events, w2.events, 'события по зерну одинаковы');
  assert.deepStrictEqual(w.lairs, w2.lairs, 'логова по зерну одинаковы');
  assert.deepStrictEqual([...w.elites], [...w2.elites], 'элитные по зерну одинаковы');
  assert.strictEqual(w.lairs.length, World.LAIR_TIERS.length, 'логово на каждый цвет');
  assert.deepStrictEqual(w.lairs.map((l) => l.tier), World.LAIR_TIERS);
  assert.ok(w.events.length >= 20, 'событий хватает: ' + w.events.length);
  const spawnCells = new Set(map.spawns.map((s) => s.idx));
  const used = new Set();
  for (const e of [...w.events, ...w.lairs]) {
    const c = map.cells[e.idx];
    assert.ok(!spawnCells.has(e.idx) && !c.building && !c.road && HexMap.passable(map, e.idx) && map.reachable.has(e.idx), 'событие на свободной проходимой соте');
    assert.ok(c.d > HexMap.VILLAGE_R + 2, 'не в деревне');
    assert.ok(!used.has(e.idx), 'по одному событию на соту'); used.add(e.idx);
  }
  for (const e of w.events) assert.ok(World.EVENTS[e.kind], 'известный вид события');
  const normal = map.spawns.filter((s) => !s.boss && s.tier >= 2).length;
  assert.ok(w.elites.size > 0 && w.elites.size < normal * 0.25, 'элитных около 10%: ' + w.elites.size + '/' + normal);
  for (const [id, ax] of w.elites) { assert.ok(World.AFFIXES[ax]); assert.ok(!map.spawns[id].boss); }
}
// свойство не совпадает с приёмом вида
for (const a of World.AFFIX_IDS) assert.notStrictEqual(World.affixFor(a, a), a);
assert.strictEqual(World.affixFor('veil', 'howl'), 'veil');
for (const g of Object.values(World.GUARDIANS)) for (const a of g.affixes) assert.ok(World.AFFIXES[a]);

// Быстрый бой отключён даже для уже побеждённых слабых существ.
assert.strictEqual(World.QUICK.enabled, false);
assert.ok(!World.quickAllowed({ tier: 1 }, 3, true, null));
for (let hero = 1; hero <= 10; hero++) for (let tier = 1; tier <= 10; tier++) {
  assert.strictEqual(World.quickAllowed({ tier }, hero, true, null), false);
}
assert.ok(!World.quickAllowed({ tier: 2 }, 3, true, null), 'на 1 цвет ниже — нельзя');
assert.ok(!World.quickAllowed({ tier: 1 }, 3, false, null), 'не побеждённый вид — нельзя');
assert.ok(!World.quickAllowed({ tier: 1, boss: 'b1' }, 5, true, null), 'страж — нельзя');
assert.ok(!World.quickAllowed({ tier: 1 }, 5, true, 'veil'), 'элитный — нельзя');

// логова
assert.deepStrictEqual([2, 6, 9].map(World.lairLength), [3, 4, 5]);
assert.ok(World.lairChestCoins(9, 5) > World.lairChestCoins(2, 3));

// арена: звёзды и ранги
const a = World.freshArena();
World.arenaResult(a, false); assert.strictEqual(a.stars, 0, 'звёзды не уходят в минус');
World.arenaResult(a, true); World.arenaResult(a, true);
const up = World.arenaResult(a, true);
assert.ok(up.rankUp && a.rank === 1 && a.stars === 0, 'три звезды — новый ранг');
World.arenaResult(a, false); assert.strictEqual(a.rank, 1, 'поражение ранг не отнимает');
const top = Object.assign(World.freshArena(), { rank: World.RANKS.length - 1 });
World.arenaResult(top, true); assert.strictEqual(top.rank, World.RANKS.length - 1, 'выше легенды некуда');
const sh = World.shadow(5, 40, () => 0.3);
assert.ok(sh.level === 42 && sh.ai === 65 && ['human', 'dwarf', 'elf', 'lizard'].includes(sh.faction));
assert.strictEqual(World.shadow(0, 1, () => 0.5).level, 1, 'уровень тени не ниже 1');
for (const id of Object.values(World.RANK_TITLES)) assert.ok(require('../js/village.js').TITLES.find((t) => t.id === id && t.arena), 'титул ранга есть в Гардеробе и не продаётся');

// испытание дня: одно на всех в этот день
const c1 = World.challengeFor('2026-10-09'), c2 = World.challengeFor('2026-10-09');
assert.deepStrictEqual(c1, c2);
assert.ok(Bestiary.MONSTERS[c1.species] && c1.tier === 3 && c1.seed > 0);
const days = new Set(Array.from({ length: 30 }, (_, i) => World.challengeFor('2026-11-' + String(i + 1).padStart(2, '0')).species));
assert.ok(days.size >= 5, 'противники меняются по дням');
for (const id of World.CH_POOL) assert.ok(Bestiary.MONSTERS[id], 'вид испытания есть: ' + id);
assert.ok(World.challengeScore(true, 1, 10, 1) > World.challengeScore(true, 0.2, 30, 1));
assert.ok(World.challengeScore(false, 0, 40, 0.99) < World.challengeScore(true, 0, 40, 1), 'любая победа выше поражения');

console.log('world 1.5.4: все тесты пройдены');

// 1.5.4: Врата подземелья стоят на любой карте, закрыты и не сдвигают монстров
{
  const m = HexMap.generate(7), d = m.buildings.find((b) => b.id === 'dungeon');
  assert.ok(d && !HexMap.BUILDINGS.dungeon.soon, 'врата Башни есть и открыты');
  assert.ok(!m.spawns.some((x) => x.idx === d.idx), 'на воротах нет существа');
}

// 1.5.4: платное воскрешение — недорого в начале, дороже с каждым цветом, растёт плавно
{
  const c = (tf) => World.reviveCost(tf);
  assert.ok(c(1) <= 60, 'в начале недорого: ' + c(1));
  for (let t = 1; t < 10.9; t += 0.25) assert.ok(c(t + 0.25) >= c(t), 'цена не падает: ' + t);
  assert.ok(c(5) > c(2) * 5, 'к 5-му цвету заметно дороже');
}

// 1.6.9: достопримечательности — на каждой карте 12–14, разнесены, на проходимой суше, детерминированы; прежние события не сдвинулись
{
  for (const seed of [1, 7, 777, 123456, 987654321]) {
    const m = HexMap.generate(seed), w = World.place(m), w2 = World.place(HexMap.generate(seed));   // 1.7.1: второй раз — на свежей карте (место оформляет карту рекой и биомами)
    assert.deepStrictEqual(w.landmarks, w2.landmarks, 'достопримечательности детерминированы');
    assert.ok(w.landmarks.length >= 10 && w.landmarks.length <= World.LANDMARK_COUNT, 'достопримечательностей: ' + w.landmarks.length);
    assert.strictEqual(new Set(w.landmarks.map((l) => l.idx)).size, w.landmarks.length, 'клетки разные');
    const busy = new Set([...w.events.map((e) => e.idx), ...w.lairs.map((l) => l.idx), ...m.spawns.map((s) => s.idx)]);
    for (const l of w.landmarks) {
      assert.ok(World.LANDMARKS[l.kind], 'известный вид: ' + l.kind);
      assert.ok(HexMap.passable(m, l.idx) && !busy.has(l.idx) && !m.cells[l.idx].building, 'клетка свободна и проходима');
      if (l.kind === 'wreck') assert.strictEqual(m.cells[l.idx].terrain, 'beach', 'остов корабля на берегу');
    }
    assert.strictEqual(w.events.length, 46, 'события на месте: 46');
  }
}
// Небоевая разведка даёт опыт по цвету места, не по цвету награды героя.
{
  const H = require('../js/hero.js');
  assert.strictEqual(World.landmarkXp('unknown', 1, 1), 0);
  for (let tier = 1; tier <= 10; tier++) for (let level = 1; level <= 100; level++) {
    const base = H.xpReward({ xp:1 }, tier, level, H.itemLevel(tier));
    for (const kind of Object.keys(World.LANDMARKS)) assert.strictEqual(World.landmarkXp(kind,tier,level),base*(kind==='obelisk'||kind==='watch'?3:2));
  }
}
console.log('world 1.6.9: достопримечательности — тесты пройдены');

// 1.7.4: условие дня, реванш, сезоны
{
  const ids = new Set(Array.from({ length: 12 }, (_, i) => World.arenaRule('2026-11-' + String(i + 1).padStart(2, '0')).id));
  assert.strictEqual(ids.size, World.ARENA_RULES.length, 'за 6 дней проходят все правила');
  assert.strictEqual(World.arenaRule('2026-10-13').id, World.arenaRule('2026-10-13').id);
  for (const r of World.ARENA_RULES) assert.ok(!r.ability || require('../js/balance.js').abilities[r.ability], 'приём правила есть: ' + r.id);
  // сезон — с понедельника по воскресенье
  assert.strictEqual(World.seasonOf('2026-10-12'), World.seasonOf('2026-10-18'));
  assert.notStrictEqual(World.seasonOf('2026-10-11'), World.seasonOf('2026-10-12'));
  assert.strictEqual(World.seasonLabel(World.seasonOf('2026-10-14')), '12.10 – 18.10');
  // реванш: мягкое поражение не снимает звезду
  const r = Object.assign(World.freshArena(), { rank: 2, stars: 2 });
  World.arenaResult(r, false, true); assert.strictEqual(r.stars, 2); assert.strictEqual(r.streak, 0);
  World.arenaResult(r, false); assert.strictEqual(r.stars, 1);
  World.arenaResult(r, true); World.arenaResult(r, true); assert.strictEqual(r.bestStreak, 2);
  // смена дня и недели
  const s = World.freshArena();
  World.arenaSync(s, '2026-10-12'); Object.assign(s, { rank: 5, sBest: 6, sWins: 4, sLosses: 1, fights: 3, revs: 2 });
  const same = World.arenaSync(s, '2026-10-13');
  assert.ok(same.newDay && !same.newSeason && s.fights === 0 && s.revs === 0 && s.rank === 5);
  const nw = World.arenaSync(s, '2026-10-19', 2);
  assert.ok(nw.newSeason && s.rank === 3 && s.stars === 0 && s.sWins === 0 && s.history.length === 1);
  assert.ok(s.pending && s.pending.best === 6 && s.pending.coins > 0 && s.pending.title === (6 >= World.SEASON_TITLE_RANK));
  for (let i = 0; i < 12; i++) { s.sWins = 1; World.arenaSync(s, new Date(Date.UTC(2026, 9, 26 + i * 7)).toISOString().slice(0, 10)); }
  assert.ok(s.history.length <= 8, 'прошлых сезонов не больше 8');
  for (let i = 0; i < 15; i++) World.arenaLog(s, { n: i });
  assert.strictEqual(s.log.length, 10);
  assert.ok(require('../js/village.js').TITLES.find((t) => t.id === 'seasonChamp' && t.season && t.price === 0));
}

// Shared visibility relies on the exact same cell numbering for old and new maps.
for (const loc of [undefined,'castle','island','tower']) {
  const coords = seed => HexMap.generate(seed,loc,2).cells.map(c=>[c.idx,c.q,c.r]);
  assert.deepStrictEqual(coords(42),coords(HexMap.sharedSeed(loc)));
}
