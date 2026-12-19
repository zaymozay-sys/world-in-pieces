'use strict';
// Algorithm: Mulberry32, matching WIP BattleRand.mulberry at the pinned source revision.
// A separate closure per match. This is deterministic simulation RNG, not cryptography.
const ALGORITHM = 'mulberry32-v1';
const STEP = 0x6D2B79F5;
function uint32(n, name) {
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) throw new RangeError(name + ' must be an unsigned 32-bit integer');
  return n >>> 0;
}
function createBattleRng(seed) {
  let state = uint32(seed, 'seed');
  function next() {
    state = (state + STEP) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return Object.freeze({
    next,
    snapshot: () => Object.freeze({ algorithm: ALGORITHM, state })
  });
}
function restoreBattleRng(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || snapshot.algorithm !== ALGORITHM) throw new TypeError('Unsupported RNG snapshot');
  return createBattleRng(snapshot.state);
}
module.exports = Object.freeze({ ALGORITHM, createBattleRng, restoreBattleRng });
