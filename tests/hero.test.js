// Тесты уровней героя: опыт, кривая уровней, ХП и урон, лимит снаряжения. Запуск: node tests/hero.test.js
const assert = require('assert');
global.Tiers = require('../js/tiers.js');
global.Balance = require('../js/balance.js');
const Hero = require('../js/hero.js');
Balance.unlockAll = false;   // тест проверяет пороги открытия по уровням
global.Hero = Hero;
global.Gear = require('../js/items.js');
const Bestiary = require('../js/bestiary.js');

// опыта на уровень нужно всё больше
for (let L = 1; L < Hero.MAX_LEVEL - 1; L++) assert.ok(Hero.need(L + 1) > Hero.need(L), 'need растёт на ' + L);
assert.strictEqual(Hero.need(Hero.MAX_LEVEL), Infinity);
assert.ok(Hero.need(99) > Hero.need(1) * 10, 'к концу опыта нужно заметно больше (1.3.8: старт замедлен, кривая положе)');

// Начальная кривая быстрее, а прежние герои не теряют уровни.
assert.strictEqual(Hero.need(1),50);
assert.strictEqual(Hero.levelOf(70).level,2,'результат первого прогона: 70 опыта уже даёт уровень');
assert.ok(Hero.totalFor(5)<500,'первые четыре перехода ускорены');
let oldTotal=0, oldNeed=0;
for(let L=1;L<Hero.MAX_LEVEL;L++){
  let x=Hero.nice(Balance.hero.xp.wins0*Math.pow(Balance.hero.xp.winsEnd/Balance.hero.xp.wins0,(L-1)/(Hero.MAX_LEVEL-2))*Balance.hero.xp.perWin*Hero.growth(L));
  if(x<=oldNeed)x=oldNeed+(x<100?5:x<1000?10:50);
  oldNeed=x;oldTotal+=x;
  assert.ok(Hero.totalFor(L+1)<=oldTotal,'старый герой сохраняет уровень '+(L+1));
  if(L>=10)assert.equal(Hero.need(L),oldNeed,'дальняя кривая не меняется '+L);
}

// уровень по опыту
for (let L = 1; L <= Hero.MAX_LEVEL; L++) {
  assert.strictEqual(Hero.levelOf(Hero.totalFor(L)).level, L);
  if (L > 1) assert.strictEqual(Hero.levelOf(Hero.totalFor(L) - 1).level, L - 1);
}
assert.deepStrictEqual(Hero.levelOf(0), { level: 1, into: 0, need: Hero.need(1), total: 0 });
assert.strictEqual(Hero.levelOf(1e12).level, Hero.MAX_LEVEL);

// 10 уровней на цвет (1.3.9); вещи цвета N — с уровня (N−1)×10+1
assert.strictEqual(Hero.tierFor(1), 1);
assert.strictEqual(Hero.tierFor(10), 1);
assert.strictEqual(Hero.tierFor(11), 2);
assert.strictEqual(Hero.tierFor(91), 10);
assert.strictEqual(Hero.tierFor(100), 10);
assert.deepStrictEqual([1, 2, 3, 10].map(Hero.itemLevel), [1, 11, 21, 91]);
assert.ok(Hero.canWear(2, 11) && !Hero.canWear(2, 10) && Hero.canWear(1, 1));
for (let L = 1; L <= Hero.MAX_LEVEL; L++) {
  const tier = Hero.tierFor(L), shop = Hero.shopGearTier(L);
  assert.strictEqual(shop, tier < 10 && Hero.itemLevel(tier + 1) - L <= 2 ? tier + 1 : tier);
  if (shop > tier) assert.ok(!Hero.canWear(shop, L), 'ранняя покупка не отменяет порог экипировки');
}

// ХП и урон героя растут тем же темпом, что ХП и урон существ его цвета (до множителей Balance.monsters.hpBoost и dmgScale)
assert.strictEqual(Hero.baseHp(1), Balance.hero.baseHp);
for (const t of [1, 3, 6, 10]) {
  const L = Hero.itemLevel(t), sc = Bestiary.scaled('bandit', t);
  { const r = Hero.dmgMult(L) / (sc.dmg / Balance.monsters.dmgScale[t - 1]); assert.ok(r > 0.75 && r < 1.35, 'рост урона героя (линейная Сила уровня) близок к росту существ цвета ' + t + ': ' + r.toFixed(2)); }   // 2.0.4: герой растёт линейно, существа — по таблице
  assert.ok(Math.abs(Hero.baseHp(L) / Balance.hero.baseHp - Tiers.GROWTH[t - 1]) < 0.01, 'ХП на цвете ' + t);
}
for (let L = 1; L < 100; L++) assert.ok(Hero.baseHp(L + 1) > Hero.baseHp(L) && Hero.budget(L + 1) >= Hero.budget(L));
assert.strictEqual(Hero.budget(1), Balance.hero.budget);

// опыт за победу: сильнее вид и выше цвет — больше; слабых фармить бессмысленно
const M = Bestiary.MONSTERS;
assert.ok(Hero.xpReward(M.troll, 5, 21) > Hero.xpReward(M.bandit, 5, 21));
assert.ok(Hero.xpReward(M.bandit, 5, 21) > Hero.xpReward(M.rat, 5, 21));
assert.ok(Hero.xpReward(M.bandit, 6, 21) > Hero.xpReward(M.bandit, 5, 21) * 1.3);
assert.ok(Hero.xpReward(M.bandit, 1, 30) <= Hero.xpReward(M.bandit, 6, 30) / 20);
assert.strictEqual(Hero.xpReward(M.bandit, 1, 1), Balance.hero.xp.perWin);

// Плавность реальной прогрессии (существо уровня героя, множитель опыта 1).
let previous = 0;
for (let L = 1; L < Hero.MAX_LEVEL; L++) {
  const wins = Hero.need(L) / Hero.xpReward(M.bandit, Hero.tierFor(L), L, L);
  assert.ok(wins >= (L<10?4:20) && wins <= 180, 'ориентир побед: ' + L);
  if (L > 1) assert.ok(wins / previous < (L<10?1.75:1.15), 'нет резкого скачка на уровне ' + L);
  previous = wins;
}
for (let L = 1; L <= 100; L++) {
  const first = Hero.itemLevel(Hero.tierFor(L));
  assert.ok(Hero.xpReward(M.bandit, Hero.tierFor(L), L, L) >= Hero.xpReward(M.bandit, Hero.tierFor(L), L, first));
}

// цены расходников растут вместе с доходом
assert.strictEqual(Hero.consumablePrice(50, 1), 50);
assert.ok(Hero.consumablePrice(50, 91) === 50 * Tiers.PRICE_MULT[9]);
for(let t=1;t<=10;t++){
  assert.strictEqual(Hero.battleConsumablePrice(90,Hero.itemLevel(t)),Math.round(Balance.economy.battleLoot[t-1]*.30));
  assert.ok(Hero.battleConsumablePrice(90,Hero.itemLevel(t))<Hero.consumablePrice(90,Hero.itemLevel(t)));
}

/* ---------- разблокировка заклинаний по уровню (Balance.spellUnlock) ---------- */

// стартовая пятёрка и общий для всех фракций Удар не упомянуты в spellUnlock — доступны с 1-го уровня
for (const k of ['lightning', 'heal', 'temper', 'strike']) {
  assert.strictEqual(Hero.isSpellUnlocked(k, 1), true, k + ' доступен с 1-го уровня');
}
// заклинания более высокого уровня закрыты до своего порога и открываются с него
for (const [kind, lvl] of Object.entries(Balance.spellUnlock)) {
  if (lvl <= 1) continue;
  assert.strictEqual(Hero.isSpellUnlocked(kind, lvl - 1), false, `${kind} закрыт до уровня ${lvl}`);
  assert.strictEqual(Hero.isSpellUnlocked(kind, lvl), true, `${kind} открыт на уровне ${lvl}`);
  assert.strictEqual(Hero.isSpellUnlocked(kind, Hero.MAX_LEVEL), true, `${kind} остаётся открытым на макс. уровне`);
}
// пороги валидны: позже 1-го уровня и не позже максимального
for (const lvl of Object.values(Balance.spellUnlock)) assert.ok(lvl >= 1 && lvl <= Hero.MAX_LEVEL);

// Модель карьеры использует только существ с реальными уровнями на общей карте.
const { targetsAt } = require('../tools/career.js');
for (let tier = 1; tier <= 10; tier++) {
  const targets = targetsAt(tier);
  assert.ok(targets.length > 0, 'существа доступны на цвете ' + tier);
  for (const { id, t, mlvl } of targets) {
    assert.strictEqual(t, tier);
    assert.strictEqual(Tiers.tierOfLevel(mlvl), tier);
    assert.ok(Bestiary.MONSTERS[id]);
  }
}
console.log('hero: все тесты пройдены');
