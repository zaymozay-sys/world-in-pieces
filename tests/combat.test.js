// Тесты правил боя (combat.js): урон, блок, броня, рикошет, приёмы существ и фракций, расходники, оценка опасности.
// Запуск: node tests/combat.test.js
const assert = require('assert');
global.Tiers = require('../js/tiers.js');
global.Balance = require('../js/balance.js');
global.Gear = require('../js/items.js');
const Combat = require('../js/combat.js');
const B = global.Balance;

const stats = (s = {}) => ({ ...Gear.blankStats(), ...s });
const fighter = (o = {}) => ({ hp: 100, max: 100, dmg: 1, stats: stats(o.stats), buffs: [], haste: false, magic: false,
  counts: { sapphire: 0, ruby: 0, emerald: 0, onyx: 0 }, ability: null, charged: false, revived: false, turnNo: 0, ...o, stats: stats(o.stats) });
const never = () => 0.999;           // шансы не срабатывают
const always = () => 0;              // шансы срабатывают
assert.deepStrictEqual(Combat.tidePairs([0,0,3,-1]),[{from:0,to:1},{from:0,to:2}]);
assert.deepStrictEqual(Combat.tidePairs([3,-1]),[]);
assert.strictEqual(Combat.tidePairs([0,1,2,3]).length,6);
{
  const solo=fighter({soloSupportCosts:true});
  assert.strictEqual(Combat.spellCost(solo,'heal'),3);
  assert.strictEqual(Combat.spellCost(solo,'temper'),3);
  assert.strictEqual(Combat.spellCost(solo,'tide'),4);
  assert.strictEqual(Combat.spellCost(fighter(),'heal'),4);
  assert.strictEqual(Combat.spellCost(fighter(),'temper'),4);
  solo.buffs.push({kind:'sap',extra:1});
  assert.strictEqual(Combat.spellCost(solo,'heal'),4);
}

// Experimental preparation ceiling: only restrict the bonus, not an already
// stronger normal attack. Raw damage and existing unconfigured rules remain unchanged.
{
  const capped=(raw,source={},target={})=>Combat.hit(fighter({tripleNext:true,...source}),fighter(target),raw,false,never,1,.9);
  assert.strictEqual(capped(40).amount,90);
  assert.strictEqual(capped(95).amount,95);
  assert.strictEqual(capped(120).amount,120);
  assert.strictEqual(capped(10).amount,30);
  assert.strictEqual(capped(40,{}, {mirrorReady:true}).amount,90);
  assert.strictEqual(capped(40,{}, {stats:{block:100}}).blockedDamage,90);
  assert.strictEqual(Combat.hit(fighter({tripleNext:true}),fighter(),40,false,never).amount,120);
  assert.strictEqual(Combat.hit(fighter({tripleNext:true}),fighter(),40,true,never,1,.9).amount,40);
  const a=fighter({tripleNext:true,stats:{fury:100}}),t=fighter();
  assert.strictEqual(Combat.hit(a,t,40,false,always,1,.9).amount,90);
  assert.strictEqual(a.tripleNext,false);
  const solo=fighter({soloPreparation:true,tripleNext:true});
  assert.strictEqual(Combat.hit(solo,fighter(),50,false,never).amount,90);
  assert.strictEqual(Combat.hit(solo,fighter(),50,false,never).amount,50);
  assert.strictEqual(Combat.preparedSpellAvailable(fighter({soloPreparation:true,doubleNext:true}),'sacrifice'),false);
}

// урон: (номинал + Сила, где Сила = вещи + Сила уровня 3·(dmg − 1)) × магия, затем Броня
let a = fighter({ dmg: 2, stats: { power: 50 } }), t = fighter({ stats: { defense: 20 } });
let r = Combat.hit(a, t, 10, false, never);
assert.strictEqual(r.kind, 'hit');
assert.strictEqual(r.amount, Combat.mitigate(Math.ceil(10 + 50 + Combat.levelPower(2)), Combat.armorOf(t)));
assert.strictEqual(t.hp, 100 - r.amount);
// урон без модификаторов (яд, штраф)
t = fighter(); r = Combat.hit(a, t, 7, true, never);
assert.strictEqual(r.amount, 7); assert.strictEqual(t.hp, 93);
// блок гасит удар целиком
t = fighter({ stats: { block: 30 } }); r = Combat.hit(a, t, 10, false, always);
assert.strictEqual(r.kind, 'block'); assert.strictEqual(t.hp, 100);
assert.strictEqual(r.blockedDamage, Combat.mitigate(Math.ceil(10 + Combat.power(a)), Combat.armorOf(t)));
// рикошет: удар отлетает в нападающего, цель ничего не теряет
a = fighter(); t = fighter({ stats: { ricochet: 100 } }); r = Combat.hit(a, t, 10, false, always);
assert.strictEqual(r.kind, 'reflect'); assert.strictEqual(t.hp, 100); assert.strictEqual(a.hp, 90);
// 2.0.7: потолка Брони нет — вычитается ровно набранное
t = fighter({ stats: { defense: 95 } }); r = Combat.hit(fighter(), t, 100, false, never);
assert.strictEqual(r.amount, Math.max(20, 100 - Combat.armorAt(95)));   // пол — 20% удара
// 1.6.0: Броня вычитается цифрой (удар 3, Броня 1 → 2), пол урона — 20% удара, но не меньше 1
assert.strictEqual(Combat.mitigate(3, 1), 2); assert.strictEqual(Combat.mitigate(10, 100), 2); assert.strictEqual(Combat.mitigate(2, 50), 1); assert.strictEqual(Combat.mitigate(30, 0), 30);

// Ярость: шанс удвоить урон одним ударом, считается ДО Брони (Броня всё равно снижает уже удвоенный урон)
a = fighter({ stats: { fury: 100 } }); t = fighter();
r = Combat.hit(a, t, 10, false, always);
assert.ok(r.crit); assert.strictEqual(r.amount, 20, 'Ярость всегда срабатывает — урон удвоен');
a = fighter({ stats: { fury: 0 } }); t = fighter();
r = Combat.hit(a, t, 10, false, always);
assert.ok(!r.crit); assert.strictEqual(r.amount, 10, 'без Ярости удвоения нет');
a = fighter({ stats: { fury: 100 } }); t = fighter({ stats: { defense: 50 } });
r = Combat.hit(a, t, 10, false, always);
assert.ok(r.crit); assert.strictEqual(r.amount, Combat.mitigate(20, Combat.armorOf(t)), 'Броня снижает уже удвоенный Яростью урон');

// Особое оружие: арбалет иногда пробивает Блок насквозь
a = fighter({ weaponPerk: { type: 'pierceBlock' } }); t = fighter({ stats: { block: 100 } });
r = Combat.hit(a, t, 10, false, always);   // шанс пробить тоже срабатывает (always -> chance() true)
assert.strictEqual(r.kind, 'hit'); assert.ok(r.pierceBlock);
a = fighter({ weaponPerk: { type: 'pierceBlock' } }); t = fighter({ stats: { block: 100 } });
r = Combat.hit(a, t, 10, false, never);    // шанс пробить не срабатывает — блок остаётся в силе
assert.strictEqual(r.kind, 'block'); assert.ok(!r.pierceBlock);
// без Блока у цели пробивать нечего — пометка не выставляется
a = fighter({ weaponPerk: { type: 'pierceBlock' } }); t = fighter();
r = Combat.hit(a, t, 10, false, always);
assert.strictEqual(r.kind, 'hit'); assert.ok(!r.pierceBlock);

// Особое оружие: утренняя звезда крошит Броню цели с каждым ударом, не больше cap суммарно
a = fighter({ weaponPerk: { type: 'armorShred' }, shredDone: 0 }); t = fighter({ stats: { defense: 20 } });
r = Combat.hit(a, t, 10, false, never);
assert.strictEqual(r.shred, B.weaponPerks.armorShred.amount);
assert.strictEqual(t.stats.defense, 20 - B.weaponPerks.armorShred.amount);
assert.strictEqual(a.shredDone, B.weaponPerks.armorShred.amount);
a.shredDone = B.weaponPerks.armorShred.cap;   // предел уже выбран — дальше не крошит
r = Combat.hit(a, t, 10, false, never);
assert.strictEqual(r.shred, 0);
assert.strictEqual(t.stats.defense, 20 - B.weaponPerks.armorShred.amount);   // не изменилась

// приёмы существ
// Натиск: только первый удар двойной
a = fighter({ ability: 'charge' }); t = fighter({ hp: 1000, max: 1000 });
assert.strictEqual(Combat.hit(a, t, 10, false, never).amount, 20);
assert.strictEqual(Combat.hit(a, t, 10, false, never).amount, 10);
// Ярость: раненый бьёт сильнее
a = fighter({ ability: 'rage', hp: 40 });
assert.strictEqual(Combat.power(a), Math.round(B.abilities.rage.power * 0.045), 'Ярость орка: очки старой шкалы × 0,045 × рост урона (dmg = 1)');
a.hp = 80; assert.strictEqual(Combat.power(a), 0);
// Бронебойный удар не замечает Брони
a = fighter({ ability: 'backstab' }); t = fighter({ stats: { defense: 50 } });
assert.strictEqual(Combat.hit(a, t, 10, false, always).amount, 10);
// Кровопийца лечится на долю урона
a = fighter({ ability: 'vampire', hp: 50 }); Combat.hit(a, fighter(), 20, false, never);
assert.strictEqual(a.hp, 50, '2.3.8: «Кровопийца» сам по себе не лечит — лечит Регенерация (статы существа)');
// Неупокоенный встаёт один раз
t = fighter({ ability: 'undying', hp: 10 });
r = Combat.hit(fighter(), t, 50, false, never);
assert.ok(r.revived); assert.strictEqual(t.hp, Math.ceil(100 * B.abilities.undying.hp));
Combat.hit(fighter(), t, 500, false, never); assert.strictEqual(t.hp, 0);

// приёмы в начале хода существа
const hero = fighter({ counts: { sapphire: 5, ruby: 0, emerald: 0, onyx: 0 } });
let m = fighter({ ability: 'howl' });
for (let n = 1; n <= 6; n++) { m.turnNo = n; const act = Combat.monsterTurnStart(m, hero, ['sapphire', 'ruby', 'emerald'], never); assert.strictEqual(!!act, n % B.abilities.howl.every === 0); }
m = fighter({ ability: 'regen', hp: 50 }); m.turnNo = 1;
assert.strictEqual(Combat.monsterTurnStart(m, hero, [], never).heal, Math.round(100 * B.abilities.regen.heal));
m = fighter({ ability: 'steal' }); m.turnNo = 1;
const st = Combat.monsterTurnStart(m, hero, ['sapphire', 'ruby', 'emerald'], always);
assert.strictEqual(st.type, 'sapphire'); assert.strictEqual(hero.counts.sapphire, 5 - B.abilities.steal.stones);
m = fighter({ ability: 'drum' }); m.turnNo = B.abilities.drum.every;
assert.strictEqual(Combat.monsterTurnStart(m, hero, [], never).kind, 'drum'); assert.ok(m.magic);

// новые приёмы: Тень, Рак, Болотник, Древень
// Морок: раз в weaken.every ходов слегка ослабляет героя на 1 его ход (это баф в hero.buffs с отрицательной amount)
let h = fighter(); m = fighter({ ability: 'weaken' }); m.turnNo = B.abilities.weaken.every;
let out = Combat.monsterTurnStart(m, h, [], never);
assert.strictEqual(out.kind, 'weaken'); assert.strictEqual(Combat.buffPower(h), B.abilities.weaken.power);
m.turnNo = B.abilities.weaken.every + 1;
assert.strictEqual(Combat.monsterTurnStart(m, h, [], never), null);
// Панцирь: Блок растёт с каждым разом и не превышает потолок
m = fighter({ ability: 'pinch' }); m.turnNo = B.abilities.pinch.every;
out = Combat.monsterTurnStart(m, hero, [], never);
assert.strictEqual(out.add, B.abilities.pinch.block); assert.strictEqual(m.stats.block, B.abilities.pinch.block);
m.stats.block = Gear.CAPS.block; m.turnNo = B.abilities.pinch.every * 2;
out = Combat.monsterTurnStart(m, hero, [], never);
assert.strictEqual(out.add, 0); assert.strictEqual(m.stats.block, Gear.CAPS.block);
// Трясина: раз в mire.every ходов удваивает штраф героя за неверный ход на один его ход
h = fighter({ max: 200 }); m = fighter({ ability: 'mire' }); m.turnNo = B.abilities.mire.every;
assert.strictEqual(Combat.monsterTurnStart(m, h, [], never).kind, 'mire');
assert.strictEqual(Combat.invalidPenalty(h), Math.max(1, Math.round(200 * B.invalid.penalty)) * 2);
// Смола: раз в sap.every ходов заклинание героя на его следующий ход дороже
h = fighter(); m = fighter({ ability: 'sap' }); m.turnNo = B.abilities.sap.every;
const before = Combat.spellCost(h);
assert.strictEqual(Combat.monsterTurnStart(m, h, [], never).extra, B.abilities.sap.extra);
assert.strictEqual(Combat.spellCost(h), before + B.abilities.sap.extra);

// Спороносец (настоящий двойник Дикого гриба) — см. tests/clone.test.js.
let act;

// Изворотливость: с шансом evasion.chance% повышает Блок на несколько ходов; срабатывания складываются
h = fighter(); m = fighter({ ability: 'evasion', stats: { block: 5 } });
act = Combat.monsterTurnStart(m, h, [], never);   // never() -> rand()=0.999, шанс не срабатывает
assert.strictEqual(act, null);
act = Combat.monsterTurnStart(m, h, [], always);
assert.strictEqual(act.kind, 'evasion'); assert.strictEqual(act.amount, B.abilities.evasion.block);
assert.strictEqual(m.buffs.length, 1); assert.strictEqual(Combat.buffStat(m, 'evasion'), B.abilities.evasion.block);
act = Combat.monsterTurnStart(m, h, [], always);   // срабатывает второй раз подряд — складывается
assert.strictEqual(m.buffs.length, 2);
assert.strictEqual(Combat.buffStat(m, 'evasion'), B.abilities.evasion.block * 2, 'два срабатывания подряд складываются');
// эффективный Блок в hit() учитывает буст сверх базового (amount=100 гарантирует блок)
{
  const attacker = fighter(); const target = fighter({ stats: { block: 0 }, buffs: [{ kind: 'evasion', amount: 100, turns: 3 }] });
  const r = Combat.hit(attacker, target, 20, false, never);
  assert.strictEqual(r.kind, 'block', 'buffStat добавляет Блок сверх базового и гарантирует блок при amount=100');
}
// буфф тает по ходам существа (finishAction decrement, не untilTurnEnd)
m = fighter({ ability: 'evasion' }); m.buffs.push({ kind: 'evasion', amount: 10, turns: 1 });
Combat.finishAction(m, false);
assert.strictEqual(Combat.buffStat(m, 'evasion'), 0, 'таймер buff истёк через 1 finishAction');

// Возмездие: аналогично, но повышает Рикошет
h = fighter(); m = fighter({ ability: 'retribution' });
assert.strictEqual(Combat.monsterTurnStart(m, h, [], never), null);
act = Combat.monsterTurnStart(m, h, [], always);
assert.strictEqual(act.kind, 'retribution'); assert.strictEqual(act.amount, B.abilities.retribution.ricochet);
act = Combat.monsterTurnStart(m, h, [], always);
assert.strictEqual(Combat.buffStat(m, 'retribution'), B.abilities.retribution.ricochet * 2, 'складывается при повторном срабатывании');
{
  const attacker = fighter(); const target = fighter({ stats: { ...fighter().stats, ricochet: 0, defense: 0 }, buffs: [{ kind: 'retribution', amount: 100, turns: 3 }] });
  const r = Combat.hit(attacker, target, 20, false, never);
  assert.strictEqual(r.kind, 'reflect', 'buffStat добавляет Рикошет сверх базового и гарантирует отражение при amount=100');
}

// расходники и свиток спешки
let f = fighter({ hp: 40 });
assert.strictEqual(Combat.useConsumable(f, 'potion', []).heal, 30);              // 2.4.8: 1-й цвет — 30 ХП (лесенка эликсира «Жизнь»)
assert.strictEqual(Combat.useConsumable(fighter(), 'potion', []), null);         // здоровье полное
f = fighter(); Combat.useConsumable(f, 'elixir', []);
assert.strictEqual(Combat.buffPower(f), 0);                                       // 2.4.8: настой — проценты, плоской прибавки нет
assert.strictEqual(f.buffs[0].pct, 10);                                           // 1-й цвет — +10% к Силе
assert.strictEqual(Combat.useConsumable(f, 'elixir', []), null);                  // второй эликсир не складывается
for (let k = 0; k < 10; k++) Combat.finishAction(f, false);                       // "до конца хода" — действия его не снимают
assert.strictEqual(f.buffs.length, 1);
Combat.clearTurnEndBuffs(f);                                                      // снимается только при смене хода
assert.strictEqual(f.buffs.length, 0);
f = fighter(); Combat.useConsumable(f, 'scroll', []);
assert.deepStrictEqual(Combat.finishAction(f, false), { extra: true, haste: true });
assert.deepStrictEqual(Combat.finishAction(f, false), { extra: false, haste: false });

// свиток удачи: один раз за бой, метка не сгорает по ходам (в отличие от эликсира/спешки)
f = fighter();
assert.strictEqual(Combat.useConsumable(f, 'luck', []).pct, B.consumables.luck.pct);
assert.strictEqual(f.luck, B.consumables.luck.pct);
assert.strictEqual(Combat.useConsumable(f, 'luck', []), null, 'второй свиток удачи за бой не действует');
Combat.finishAction(f, false);
assert.strictEqual(f.luck, B.consumables.luck.pct, 'метка держится весь бой, а не несколько ходов');

// Настой стойкости: наугад — либо +% к максимуму ХП до конца боя, либо заряд гарантированного блока
f = fighter({ hp: 100, max: 100 });
let ef = Combat.useConsumable(f, 'honeyjar', [], never);   // never() -> rand() = 0.999, hpChance не срабатывает -> блок
assert.strictEqual(ef.mode, 'shield');
assert.strictEqual(f.shield, B.consumables.honeyjar.shieldHits);
r = Combat.hit(fighter(), f, 10, false, never);             // блок цели (0%) сам не сработает, но заряд мёда есть
assert.strictEqual(r.kind, 'block'); assert.ok(r.shieldUsed);
assert.strictEqual(f.shield, 0, 'заряд одноразовый');
r = Combat.hit(fighter(), f, 10, false, never);
assert.strictEqual(r.kind, 'hit', 'без заряда следующий удар проходит как обычно');

f = fighter({ hp: 100, max: 100 });
ef = Combat.useConsumable(f, 'honeyjar', [], always);        // always() -> rand() = 0, hpChance срабатывает -> ХП
assert.strictEqual(ef.mode, 'hp');
assert.strictEqual(ef.amount, Math.round(100 * B.consumables.honeyjar.hpPct));
assert.strictEqual(f.max, 100 + ef.amount);
assert.strictEqual(f.hp, 100 + ef.amount);

// цена заклинаний не зависит от характеристик; у каждого заклинания своя базовая цена (Balance.magic.costs)
assert.strictEqual(Combat.spellCost(fighter()), B.magic.costs.lightning);           // по умолчанию — молния
for (const kind of Object.keys(B.magic.costs)) {
  assert.strictEqual(Combat.spellCost(fighter(), kind), B.magic.costs[kind]);
  assert.strictEqual(Combat.spellCost(fighter({ stats: { power: 40 } }), kind), B.magic.costs[kind]);
}
// Заклинания стоят по-разному, и это относится к их относительной силе (см. docs/balance.md)
assert.ok(B.magic.costs.lightning >= B.magic.costs.fire, 'Шаровая молния не дешевле Огненного креста');
assert.ok(B.magic.costs.chaos <= B.magic.costs.heal, 'Хаос не дороже Целебного дождя');

// инициатива
assert.strictEqual(Combat.firstMoveChance(fighter({ stats: { initiative: 20 } }), fighter()), 70);
assert.strictEqual(Combat.firstMoveChance(fighter({ stats: { initiative: 50 } }), fighter()), B.initiative.max);

// яд, лечение, штраф растут вместе с уроном
assert.ok(Combat.venomTick(0, 3) === Math.ceil(B.faction.venom.base * 3));
assert.strictEqual(Combat.rainHeal(fighter({ hp: 10, dmg: 2 }), 20), 40);
assert.strictEqual(Combat.invalidPenalty(fighter({ max: 400 })), 400 * B.invalid.penalty);

// ИИ считает в «камнях»: чем сильнее удар, тем меньше камней нужно
const me = fighter({ dmg: 1 }), foe = fighter({ dmg: 1 });
const v1 = Combat.aiView(me, foe); me.dmg = 3; const v3 = Combat.aiView(me, foe);
assert.ok(v3.hpOpp < v1.hpOpp, 'чем больше рост урона (Сила уровня), тем меньше камней нужно');
assert.ok(Math.abs(v1.hpOpp / v3.hpOpp - (4.5 + Combat.levelPower(3)) / 4.5) < 1e-9);

// оценка опасности: разумный диапазон, растёт с силой героя, пороги по порядку
const H = { max: 125, dmg: 1.5, stats: stats({ power: 10, defense: 1 }) };
const mon = { max: 80, dmg: 1.5, stats: stats({ power: 25 }), ai: 30 };
const p0 = Combat.winChance(H, mon, 'orc');
assert.ok(p0 > 0.05 && p0 < 0.95);
assert.ok(Combat.winChance({ ...H, max: 250 }, mon, 'orc') > p0);
assert.ok(Combat.winChance({ ...H, dmg: 3 }, mon, 'orc') > p0);
assert.ok(Combat.winChance(H, { ...mon, ai: 70 }, 'orc') < p0);
// 2.2.8: смещения видов подогнаны под сильных существ — у крысы и дракона они почти равны, сравниваем с допуском
assert.ok(Combat.winChance(H, mon, 'rat') > Combat.winChance(H, mon, 'dragon') - 0.01);
assert.deepStrictEqual([0.9, 0.7, 0.4, 0.1].map(Combat.dangerBand), ['easy', 'even', 'hard', 'deadly']);

// Шаровая молния держится, пока ход продолжается (линии 4+), и гаснет, когда ход реально кончается
assert.strictEqual(Combat.continueMagic(true, true), true, 'молния + доп. ход — остаётся включена');
assert.strictEqual(Combat.continueMagic(true, false), false, 'молния, но хода без доп. хода — гаснет');
assert.strictEqual(Combat.continueMagic(false, true), false, 'молния не была включена — доп. ход её не включает');
assert.strictEqual(Combat.continueMagic(false, false), false);
// Спешка продлевает текущий ход так же, как линия 4+: общая логика игры и симулятора.
for (const [line, haste, expected] of [[false, true, true], [true, false, true], [true, true, true], [false, false, false]]) {
  const lightning = fighter({ magic: true, haste });
  assert.strictEqual(Combat.finishAction(lightning, line).extra, expected);
  assert.strictEqual(lightning.magic, expected);
  assert.strictEqual(lightning.haste, false);
  assert.strictEqual(Combat.finishAction(lightning, false).extra, false);
  assert.strictEqual(lightning.magic, false);
}

// Таймер хода: 3 пропуска подряд — поражение, до этого — просто счёт
assert.deepStrictEqual(Combat.registerSkip(0), { skips: 1, defeated: false });
assert.deepStrictEqual(Combat.registerSkip(1), { skips: 2, defeated: false });
assert.deepStrictEqual(Combat.registerSkip(2), { skips: 3, defeated: true });
assert.strictEqual(Combat.TURN_TIMER.seconds, 30);
assert.strictEqual(Combat.TURN_TIMER.skipLimit, 3);

/* ---------- новые заклинания: Зеркало, Жертва, Удар ---------- */

// Зеркало: следующий удар по f отражается целиком атакующему, цель урона не получает; флаг одноразовый.
{
  a = fighter(); t = fighter();
  Combat.applyMirror(t);
  assert.strictEqual(t.mirrorReady, true);
  r = Combat.hit(a, t, 10, false, never);
  assert.strictEqual(r.kind, 'mirror');
  assert.strictEqual(t.hp, 100, 'цель под Зеркалом урона не получает');
  assert.ok(a.hp < 100, 'урон улетает в атакующего');
  assert.strictEqual(t.mirrorReady, false, 'флаг одноразовый');
  const hpBefore = a.hp;
  r = Combat.hit(a, t, 10, false, never);
  assert.strictEqual(r.kind, 'hit', 'без взведённого Зеркала — обычный удар');
  assert.strictEqual(a.hp, hpBefore, 'второй раз Зеркало уже не срабатывает');
}
// Зеркало ловит удар раньше Блока — даже 100%-й Блок цели не мешает отражению
{
  a = fighter(); t = fighter({ stats: { block: 100 } });
  Combat.applyMirror(t);
  r = Combat.hit(a, t, 10, false, always);
  assert.strictEqual(r.kind, 'mirror');
}

// Жертва: сжигает долю ТЕКУЩЕГО (не максимального) ХП заклинателя и утраивает урон следующего удара.
{
  const f = fighter({ hp: 50, max: 100 });
  const res = Combat.applySacrifice(f);
  assert.strictEqual(res.loss, Math.max(1, Math.round(50 * B.magic.sacrifice.hpPct / 100)), 'доля текущего, не максимального ХП');
  assert.strictEqual(f.hp, 50 - res.loss);
  assert.strictEqual(f.tripleNext, true);
  t = fighter();
  const plain = fighter();
  const rNormal = Combat.hit(plain, fighter(), 10, false, never);
  const rTriple = Combat.hit(f, t, 10, false, never);
  assert.strictEqual(rTriple.amount, rNormal.amount * B.magic.sacrifice.mult);
  assert.strictEqual(f.tripleNext, false, 'усиление одноразовое');
  const after = Combat.hit(f, fighter(), 10, false, never);
  assert.strictEqual(after.amount, rNormal.amount, 'второй удар уже обычный');
}
// Жертва не уходит в минус и не роняет ниже 0 (loseHp сам не даёт уйти ниже нуля)
{
  const f = fighter({ hp: 1, max: 100 });
  const res = Combat.applySacrifice(f);
  assert.ok(res.loss >= 1);
  assert.strictEqual(f.hp, 0);
}

// Удар: текущая Сила, без повторной прибавки и защитных модификаторов.
{
  assert.strictEqual(Combat.projectileBaseDamage(fighter({ dmg: 3.6 })), 4,'метательное оружие сохраняет старый урон');
  assert.strictEqual(Combat.strikeDamage(fighter({ dmg: 1, stats:{power:0} })), 1, 'минимум 1');
  const boosted=fighter({dmg:3.6,stats:{power:20},elxPct:25});
  assert.strictEqual(Combat.strikeDamage(boosted),Combat.power(boosted));
  const attacker = fighter({ dmg: 5, stats: { power: 999 } });
  const blocked = fighter({ stats: { block: 100, defense: 100 } });
  r = Combat.hit(attacker, blocked, Combat.strikeDamage(attacker), true, always);
  assert.strictEqual(r.kind, 'hit', 'raw-урон Удара не блокируется и не режется Бронёй');
  assert.strictEqual(r.amount, Combat.strikeDamage(attacker));
}

// Цена новых заклинаний задана и участвует в общей проверке снижения Магией (см. цикл выше по всем costs)
for (const k of ['mirror', 'sacrifice', 'tide', 'temper', 'strike']) assert.ok(B.magic.costs[k] >= B.magic.minCost);

// Хитрость: после сбора камней противником с шансом cunning% забирает половину (вниз, минимум 1) магических камней
{
  const cs = (thiefCunning, victimCounts, gained, rand) => {
    const th = fighter({ stats: { cunning: thiefCunning } }), vi = fighter();
    Object.assign(vi.counts, victimCounts);
    return { th, vi, res: Combat.cunningSteal(th, vi, gained, rand) };
  };
  let { th, vi, res } = cs(100, { sapphire: 7, ruby: 3, emerald: 1, onyx: 9 }, { sapphire: 7, ruby: 3, emerald: 1, onyx: 9 }, always);
  assert.deepStrictEqual(res.stolen, { sapphire: 3, ruby: 1, emerald: 1 }, 'половина вниз, минимум 1, без обсидиана');
  assert.strictEqual(res.total, 5);
  assert.deepStrictEqual(vi.counts, { sapphire: 4, ruby: 2, emerald: 0, onyx: 9 });
  assert.deepStrictEqual(th.counts, { sapphire: 3, ruby: 1, emerald: 1, onyx: 0 });
  // только обсидиан собран — красть нечего
  ({ res } = cs(100, { onyx: 6 }, { onyx: 6 }, always)); assert.strictEqual(res, null);
  // никогда не больше, чем есть у жертвы (камни уже потрачены) — счётчик не уходит в минус
  ({ vi, res } = cs(100, { ruby: 1 }, { ruby: 6 }, always));
  assert.strictEqual(res.stolen.ruby, 1); assert.strictEqual(vi.counts.ruby, 0);
  ({ vi, res } = cs(100, { ruby: 0 }, { ruby: 6 }, always)); assert.strictEqual(res, null); assert.strictEqual(vi.counts.ruby, 0);
  // шанс 0 — никогда, 100 — всегда (при always), и потолок 30% соблюдается
  ({ vi, res } = cs(0, { sapphire: 8 }, { sapphire: 8 }, always)); assert.strictEqual(res, null); assert.strictEqual(vi.counts.sapphire, 8);
  ({ res } = cs(100, { sapphire: 8 }, { sapphire: 8 }, never)); assert.strictEqual(res, null, 'шанс не выпал');
  ({ res } = cs(100, { sapphire: 8 }, { sapphire: 8 }, () => 0.31)); assert.strictEqual(res, null, 'даже 100% режется до 30%');
  ({ res } = cs(100, { sapphire: 8 }, { sapphire: 8 }, () => 0.29)); assert.strictEqual(res.stolen.sapphire, 4);
  assert.strictEqual(Gear.CAPS.cunning, 30);
  assert.strictEqual(Gear.stats({ ...Gear.emptyLoadout(), amulet: 'amulet-fox' }).cunning, Gear.item('amulet-fox').stats.cunning);
}

// Кулак ярости: doubleNext удваивает следующий удар; совместно с Жертвой действует общий предел ×4.
{
  const f = fighter();
  Combat.applyFury(f);
  assert.strictEqual(f.doubleNext, true);
  const base = Combat.hit(fighter(), fighter(), 10, false, never).amount;
  const r1 = Combat.hit(f, fighter(), 10, false, never);
  assert.strictEqual(r1.amount, base * B.magic.fury.mult);
  assert.strictEqual(r1.fury, true);
  assert.strictEqual(f.doubleNext, false, 'одноразово');
  assert.strictEqual(Combat.hit(f, fighter(), 10, false, never).amount, base, 'второй удар обычный');
  const g = fighter();
  g.tripleNext = true; Combat.applyFury(g);
  assert.strictEqual(Combat.hit(g, fighter(), 10, false, never).amount, base * Math.min(B.magic.fury.mult * B.magic.sacrifice.mult, B.magic.comboCap));
  assert.ok(!g.tripleNext && !g.doubleNext);
  assert.strictEqual(B.magic.costs.fury, 4);
  assert.strictEqual(B.spellUnlock.fury, 31);   // 2.0.9: магии открываются с начала цвета; Кулак ярости — с 4-го цвета
}

console.log('combat: все тесты пройдены');

// 1.3.8: удар может быть и заблокирован, и отражён (Блок и Рикошет бросаются независимо)
{
  const mk = (st) => ({ hp: 100, max: 100, dmg: 1, stats: { ...Gear.blankStats(), ...st }, buffs: [], ability: null });
  const atk = mk({}), tgt = mk({ block: 50, ricochet: 40, defense: 0 });
  const rand = () => 0;   // Блок и Рикошет сработали
  const r = Combat.hit(atk, tgt, 10, false, rand);
  assert.strictEqual(r.kind, 'blockreflect');
  assert.strictEqual(tgt.hp, 100, 'цель урона не получила');
  assert.ok(atk.hp < 100, 'атакующий получил отражённый урон');
  const a2 = mk({}), t2 = mk({ block: 50, ricochet: 0 });
  assert.strictEqual(Combat.hit(a2, t2, 10, false, () => 0).kind, 'block');
}

// 2.2.8: длительность дебаффов существ растёт с цветом; без камней (питомцы, старые правила) — один ход
{
  const mk = (tier, stoneMode) => ({ tier, stoneMode, buffs: [] });
  assert.strictEqual(Combat.effectTurns(mk(1, true), 'weaken'), 1);
  assert.strictEqual(Combat.effectTurns(mk(10, true), 'weaken'), 3);
  assert.strictEqual(Combat.effectTurns(mk(10, true), 'sap'), 2);
  assert.strictEqual(Combat.effectTurns(mk(10, false), 'weaken'), 1);
  assert.ok(Combat.effectTurns(mk(5, true), 'mire') >= 2);
}

// 2.2.8: на цветах 1–3 цена «лёгких» приёмов ниже, дальше обычная
{
  const mk = (tier) => ({ tier, stoneMode: true, ability: 'steal', counts: { sapphire: 0, ruby: 0, emerald: 0, onyx: 0 }, mobTypes: ['sapphire', 'ruby', 'emerald'], buffs: [] });
  assert.strictEqual(Combat.costSpec('steal', mk(1)).n, 3);
  assert.strictEqual(Combat.costSpec('steal', mk(3)).n, 4);
  assert.strictEqual(Combat.costSpec('steal', mk(4)).n, 5);
  assert.strictEqual(Combat.costSpec('steal').n, 5);
}

// 2.4.8: Ядовитый укус складывается: до 3 слоёв, у каждого свои 3 хода
{
  const foe = fighter();
  Combat.addVenomLayer(foe, 10, 3);
  assert.deepStrictEqual([foe.poison.dmg, foe.poison.turns], [10, 3]);
  Combat.addVenomLayer(foe, 10, 3);
  assert.strictEqual(foe.poison.dmg, 20);
  assert.strictEqual(Combat.tickPoison(foe.poison), 20);          // оба слоя ещё живут, у каждого осталось 2 хода
  Combat.addVenomLayer(foe, 6, 3);
  assert.strictEqual(foe.poison.dmg, 26);
  Combat.addVenomLayer(foe, 4, 3);                                   // четвёртый: уходит самый старый слой
  assert.strictEqual(foe.poison.layers.length, 3);
  assert.strictEqual(foe.poison.dmg, 20);
  let n = 0; while (foe.poison.turns > 0 && n < 10) { Combat.tickPoison(foe.poison); n++; }
  assert.strictEqual(n, 3);                                          // самый свежий слой живёт свои 3 хода
  assert.strictEqual(foe.poison.dmg, 0);
}

 // Визуальные печати заклинаний не меняют механику и не накапливают элементы.
{
  const fs = require('fs'), vm = require('vm'), path = require('path');
  const game = fs.readFileSync(path.join(__dirname, '../js/game.js'), 'utf8');
  const code = game.slice(game.indexOf('function spellFeedback('), game.indexOf('function spendMagic('));
  class Element {
    constructor() { this.children = []; this.style = { setProperty() {} }; }
    appendChild(el) { el.parent = this; this.children.push(el); }
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter(x => x !== this); this.parent = null; } }
    querySelector() { return this.children.find(x => x.className && x.className.startsWith('spell-feedback ')); }
    setAttribute() {}
  }
  const hero = new Element(), enemy = new Element(), callbacks = [];
  const show = vm.runInNewContext(code + '\nspellFeedback;', {
    fEl: side => side === 'left' ? hero : enemy,
    document: { createElement: () => new Element() },
    setTimeout: cb => callbacks.push(cb),
  });
  show('left', 'lightning');
  assert.strictEqual(hero.children[0].className, 'spell-feedback spell-feedback-storm');
  assert.strictEqual(hero.children[0].children.length, 6);
  show('left', 'heal');
  show('right', 'mirror');
  assert.strictEqual(hero.children.length, 1);
  assert.strictEqual(hero.children[0].className, 'spell-feedback spell-feedback-life');
  assert.strictEqual(enemy.children[0].className, 'spell-feedback spell-feedback-mirror');
  callbacks[0]();
  assert.strictEqual(hero.children.length, 1);
  callbacks.slice(1).forEach(cb => cb());
  assert.strictEqual(hero.children.length + enemy.children.length, 0);
  show('left', 'unknown');
  assert.strictEqual(hero.children.length, 0);
}

{
  const f=fighter({prepUsed:{tide:true}});
  Combat.finishAction(f,true);
  assert(!Combat.preparedSpellAvailable(f,'tide'));
  f.prepUsed={};
  assert(Combat.preparedSpellAvailable(f,'tide'));
  const collect=Combat.tideCollector();
  const wave=(n,type=0)=>collect(Array(n).fill(type),Array(n).fill(1),new Int8Array(n).fill(10),3,false).reduce((a,b)=>a+b,0);
  assert.equal(wave(6),12);
  assert.equal(wave(6),12);
  assert.equal(wave(6,1),6);
  assert.equal(wave(36),10);
  assert.equal(wave(6),0);
  assert.deepStrictEqual([...Combat.tideCollector()([0,1,2,3],[1,3,5,5],[10,3,10,10],3,true)],[0,6,10,0]);
  assert.deepStrictEqual([...Combat.tideCollector()([0,0,1,1],[5,5,5,5],[10,10,10,10],3,false)],[10,6,10,6]);
}

 // Prepared mastery helpers: all levels, deterministic mirror, fallback, and gate invariants.
{
 const Engine=require('../js/engine.js');
 for(let level=1;level<=100;level++){
   const r=Combat.factionMastery(level);
   assert.equal(r.tier,Math.floor((level-1)/10));
   assert.equal(r.growthValue,level>=10?5:3);
   assert.equal(r.bannerPct,50+r.tier);
   assert.equal(r.hammerRegion,level>=51);
   assert.equal(r.hammerHigh,level>=91?3:level>=71?2:level>=31?1:0);
   assert.equal(r.growthChosenNeighbors,level>=51?2:level>=31?1:0);
   for(const cap of [8,10,12]){
     const rules=Combat.factionMastery(level,{growthCap:cap,growthGate:false});
     assert.equal(Combat.masteryGrowthCharge(15,rules),cap);
     assert.equal(Combat.masteryGrowthCharge(3,rules),3);
   }
 }
 const rules=Combat.factionMastery(91,{growthGate:true});
 const f={charge:15};assert(Combat.masteryGrowthReady(f,rules));f.masteryGrowthUsed=true;
 assert(!Combat.masteryGrowthReady(f,rules));assert.equal(Combat.masteryGrowthCharge(15,rules),15);
 Combat.masteryGrowthEndTurn(f);assert(Combat.masteryGrowthReady(f,rules));
 const typ=Array.from({length:36},(_,i)=>(Math.floor(i/6)+i%6)%4);
 const copy=typ.slice();
 // Restrict legal conversions to positions outside the preferred region to force fallback.
 const legal=(b,i,color)=>Engine.makesLine(b,i,color);
 const a=Combat.masteryHammer(typ,3,rules,legal,()=>0);
 const b=Combat.masteryHammer(typ,3,rules,legal,()=>0);
 assert.deepEqual(a,b);assert.deepEqual(typ,copy);assert.equal(a.length,3);
 for(const p of a){assert.notEqual(typ[p.i],3);assert(!Engine.makesLine(typ,p.i,3));typ[p.i]=3;assert.equal(p.value,5);}
 assert(!Engine.bonusMap(typ));
 const fallback=Combat.masteryHammer(copy,3,rules,(_b,i)=>![30,31,33].includes(i),()=>0);
 assert.equal(fallback.length,3);
 assert.deepEqual(fallback.map(p=>p.i).sort((a,b)=>a-b),[30,31,33]);
}

{
 const E=require('../js/engine.js'), rules=Combat.factionMastery(91);
 const typ=Array.from({length:36},(_,i)=>(Math.floor(i/6)+i%6)%4), val=Array(36).fill(1);
 const picks=Combat.masteryGrowthPicks(typ,val,14,2,3,rules,E.resolve,()=>0.3);
 assert.equal(picks.length,4);assert.equal(new Set(picks).size,4);
 assert.deepEqual(picks,Combat.masteryGrowthPicks(typ,val,14,2,3,rules,E.resolve,()=>0.3));
 const f=fighter({buffs:[{kind:'banner',pct:55,turns:3,masteryRetain:true}]});
 Combat.finishAction(f,true);assert.equal(f.buffs[0].turns,3);
 Combat.finishAction(f,false);assert.equal(f.buffs[0].turns,2);
 f.haste=true;Combat.finishAction(f,false);assert.equal(f.buffs[0].turns,2);
 const target=fighter();const p=Combat.masteryVenom(target,0,1,rules);
 const base=Math.ceil(rules.venomBase),first=Math.ceil(base*.5);
 assert.equal(Combat.tickPoison(p),base+first);assert.equal(Combat.tickPoison(p),base);assert.equal(Combat.tickPoison(p),base);
}
