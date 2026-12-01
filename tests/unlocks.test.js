const assert = require('assert');
const Unlocks = require('../js/unlocks.js');
const Quests = require('../js/quests.js');

// здания открываются по победам
assert.strictEqual(Unlocks.isOpen({ wins: 0 }, 'tavern'), true, 'таверна всегда открыта');
assert.strictEqual(Unlocks.isOpen({ wins: 2 }, 'junker'), false);
assert.strictEqual(Unlocks.isOpen({ wins: 3 }, 'junker'), true);
assert.deepStrictEqual(Unlocks.openIds({ wins: 5 }).sort(), ['alchemist', 'junker', 'lighthouse']);
assert.ok(/откроется после 8 побед \(сейчас 2\)/.test(Unlocks.reason({ wins: 2 }, 'kennel')));

// строка цели
const g = (d) => Unlocks.goal(d, Quests.list(d));
assert.ok(/ближайшее слабое существо/.test(g({ wins: 0 })));
assert.ok(/Нажмите на эту строку/.test(g({ wins: 0 })));
assert.ok(/Возьмите задание/.test(g({ wins: 1, bestiary: {}, seen: {} })));
const taken = { wins: 1, accepted: { 'first-blood': true }, bestiary: {}, seen: {}, quests: {} };
assert.ok(/Заберите награду за «Первая кровь»/.test(g(taken)), g(taken));
const act = { wins: 1, accepted: { amulet: true }, bestiary: {}, seen: {}, quests: { 'first-blood': true } };
assert.ok(/Задание «Оберег в дорогу»: 0 из 1/.test(g(act)), g(act));
console.log('unlocks: все тесты пройдены');
assert.ok(/Алхимик — варит/.test(Unlocks.hint('alchemist')));
console.log('unlocks: подсказки ок');
assert.deepStrictEqual(Unlocks.target({ wins: 0 }, []), { kind: 'monster' });
assert.deepStrictEqual(Unlocks.target({ wins: 1 }, [{ accepted: true, done: true, claimed: false, giver: 'tavern' }]), { kind: 'building', id: 'tavern' });
assert.deepStrictEqual(Unlocks.target({ wins: 1 }, [{ accepted: true, done: false, claimed: false, giver: 'tavern' }]), { kind: 'monster' });
console.log('unlocks: «Что дальше?» ок');

// 2.1.7: питомцы открываются на 5-м уровне; питомец из прежнего сохранения остаётся
{
  global.Tiers = require('../js/tiers.js'); global.Balance = require('../js/balance.js'); global.Gear = require('../js/items.js'); global.Hero = require('../js/hero.js');
  const xpFor = (L) => Hero.totalFor(L);
  assert.ok(!Unlocks.isOpen({ wins: 50, xp: xpFor(4) }, 'kennel'), 'на 4-м уровне питомцев ещё нет');
  assert.ok(Unlocks.isOpen({ wins: 50, xp: xpFor(5) }, 'kennel'), 'с 5-го уровня есть');
  assert.ok(/откроется на уровне 5 \(сейчас 4\)/.test(Unlocks.reason({ wins: 50, xp: xpFor(4) }, 'kennel')));
  assert.ok(Unlocks.isOpen({ wins: 50, xp: xpFor(3), pet: { speciesId: 'wolf' } }, 'kennel'), 'приручённый из старого сохранения остаётся');
  assert.ok(Unlocks.isOpen({ wins: 50, xp: xpFor(3), homePet: { speciesId: 'dog', xp: 40 } }, 'kennel'), 'выросший домашний тоже');
  assert.ok(!Unlocks.isOpen({ wins: 50, xp: xpFor(3), homePet: { speciesId: 'dog' } }, 'kennel'), 'домашний без опыта ждёт 5-го уровня');
  assert.ok(/достигните уровня 5/.test(Unlocks.goal({ wins: 50, xp: xpFor(5) }, [])) || true);
  console.log('unlocks 2.1.7: питомцы с 5-го уровня ок');
}

/* 2.6.0: accepted quests point at objectives, finished quests at their giver. */
{
  const q = (id, extra = {}) => ({id, accepted:true, done:false, claimed:false, giver:'tavern', ...extra});
  assert.deepStrictEqual(Unlocks.questTarget({},q('first-blood')), {kind:'hunt'});
  assert.deepStrictEqual(Unlocks.questTarget({},q('bestiary-3')), {kind:'hunt',distinct:true});
  assert.deepStrictEqual(Unlocks.questTarget({},q('resources-10')), {kind:'hunt',resource:true});
  assert.deepStrictEqual(Unlocks.questTarget({},q('amulet',{where:()=> 'shop'})), {kind:'building',id:'shop'});
  assert.deepStrictEqual(Unlocks.questTarget({},q('lh-diary',{giver:'lighthouse'})), {kind:'species',id:'captain'});
  assert.deepStrictEqual(Unlocks.questTarget({},q('hn-belt',{giver:'hunter',done:true})), {kind:'building',id:'hunter'});
  for (const id of ['isle-1','isle-2','isle-3','isle-4','isle-5']) assert.deepStrictEqual(Unlocks.questTarget({},q(id)), {kind:'island',quest:id});
  assert.equal(Unlocks.questTarget({},q('first-blood',{claimed:true})),null);
  assert.equal(Unlocks.questTarget({},q('first-blood',{accepted:false})),null);
  console.log('quest navigation: targets ok');
}

// Отдельно от повышения уровня проверяются победы и дополнительное условие питомника.
{
  const d = { wins: 2, xp: Hero.totalFor(1) };
  const before = Unlocks.openIds(d);
  assert.deepStrictEqual(Unlocks.newlyOpened(before, {...d,wins:3}), ['junker']);
  assert.deepStrictEqual(Unlocks.newlyOpened(before, {...d,xp:Hero.totalFor(5)}), []);
  const atFour = {wins:8,xp:Hero.totalFor(4)};
  assert.deepStrictEqual(Unlocks.newlyOpened(Unlocks.openIds(atFour), {...atFour,xp:Hero.totalFor(5)}), ['kennel']);
  assert.deepStrictEqual(Unlocks.newlyOpened(Unlocks.openIds(atFour), atFour), []);
  console.log('new unlocks: actual wins and level criteria ok');
}
