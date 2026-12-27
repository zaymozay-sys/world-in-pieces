// Проверка немелодичных комбинаций, общего выключателя и переиспользования реверберации.
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const source = fs.readFileSync(path.join(__dirname, '../js/sound.js'), 'utf8');
const stats = { sources: 0, oscillators: 0, rooms: 0, outputs: [], targets: [] };
const param = () => ({
  value: 0,
  setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {},
  setTargetAtTime(value) { stats.targets.push(value); },
});
const node = () => ({
  gain: param(), frequency: param(), Q: param(),
  connect(to) { if (to === destination) stats.outputs.push(this); return to; },
  start() {}, stop() {},
});
const destination = {};
class AudioContext {
  constructor() { this.sampleRate = 8000; this.currentTime = 1; this.state = 'running'; this.destination = destination; }
  createGain() { return node(); }
  createDynamicsCompressor() { return node(); }
  createBiquadFilter() { return node(); }
  createConvolver() { stats.rooms++; return node(); }
  createBuffer(ch, n) { return { getChannelData() { return new Float32Array(n); } }; }
  createBufferSource() { stats.sources++; return node(); }
  createOscillator() { stats.oscillators++; return node(); }
}
const saved = {};
const sound = vm.runInNewContext(source + '\nSound;', {
  window: { AudioContext }, localStorage: { getItem: k => saved[k], setItem: (k, v) => { saved[k] = v; } },
});
assert.strictEqual(sound.muted, true);
sound.swap();
assert.strictEqual(stats.sources, 0);
sound.setMuted(false);
sound.swap();
assert.strictEqual(stats.sources, 2);
assert.strictEqual(stats.oscillators, 0);
sound.match(3, 1, 1);
assert.strictEqual(stats.sources, 4);
sound.match(5, 3, 2);
assert.strictEqual(stats.sources, 7);
assert.strictEqual(stats.oscillators, 0, 'Камни не должны звучать нотами');
sound.hang(110); sound.celesta(523); sound.gong(82);
sound.hang(110); sound.celesta(523); sound.gong(82);
assert.strictEqual(stats.rooms, 3, 'Каждый тип реверберации создаётся один раз');
sound.piano(261); sound.lightning();
assert.strictEqual(stats.outputs.length, 1, 'Все эффекты идут через один общий выход');
sound.setMuted(true);
assert.strictEqual(stats.targets.at(-1), 0);
assert.strictEqual(saved['gem-muted'], '1');
const sources = stats.sources, oscillators = stats.oscillators;
sound.match(6, 10, 4); sound.win();
assert.strictEqual(stats.sources, sources);
assert.strictEqual(stats.oscillators, oscillators);
sound.setMuted(false);
assert.strictEqual(stats.targets.at(-1), 1);
assert.strictEqual(saved['gem-muted'], '0');
sound.swap();
assert.strictEqual(stats.sources, sources + 2);
console.log('sound-feedback: тест пройден');
