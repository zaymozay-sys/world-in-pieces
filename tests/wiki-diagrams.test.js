const assert = require('assert');
const Engine = require('../js/engine.js');
const Wiki = require('../js/wiki.js');
const samples = Wiki.battleSamples();
assert.strictEqual(samples.length, 4);
const lengths = [3,4,5,3];
for (const [i,s] of samples.entries()) {
  assert.strictEqual(s.before.length, 36);
  assert.strictEqual(Engine.bonusMap(s.before), null);
  assert(Engine.legalMoves(s.before).some(m => m.a === s.a && m.b === s.b));
  assert.strictEqual(s.bonus.filter(Boolean).length, lengths[i]);
  assert.strictEqual(Math.max(...s.bonus), Engine.bonusFor(lengths[i]));
  assert.strictEqual(s.cleared.filter(x => x < 0).length, lengths[i]);
  assert.strictEqual(s.shifted.filter(x => x < 0).length, lengths[i]);
  assert.strictEqual(!!s.next, i === 3);
}
assert(!Engine.legalMoves(samples[0].before).some(m => m.a === 0 && m.b === 1));
assert(!Engine.legalMoves(samples[0].before).some(m => m.a === 0 && m.b === 7));
samples[0].before[0] = -1;
assert.notStrictEqual(Wiki.battleSamples()[0].before[0], -1);
console.log('wiki-diagrams: 4 verified examples and independent board copies');
