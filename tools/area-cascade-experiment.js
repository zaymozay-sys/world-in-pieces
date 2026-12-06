// Experimental simulator-only rules. No changes to the published game balance.
const BASE = { fire: { direct: 2, cascade: [1,1,1,1] }, square: { direct: 1.5, cascade: [1.25,1.25,1.25,1.25] } };
const VARIANTS = {
  baseline: BASE,
  moderate: { fire: { direct: 1.5, cascade: [1.25,1.5,1.75,2] }, square: { direct: 1.1, cascade: [1.25,1.4,1.6,1.8] } },
  strong: { fire: { direct: 1.5, cascade: [1.25,1.75,2.5,3] }, square: { direct: 1.1, cascade: [1.25,1.5,2,2.5] } },
  tactical: { fire: { direct: 1.5, cascade: [1.4,1.8,2.2,2.5] }, square: { direct: 1.2, cascade: [1.4,1.65,2,2.2] } },
  conservative: { fire: { direct: 1.5, cascade: [1.1,1.5,1.75,2] }, square: { direct: 1.1, cascade: [1.1,1.4,1.6,1.8] } },
  strict: { fire: { direct: 1.35, cascade: [1,1.5,1.75,2] }, square: { direct: 1, cascade: [1,1.4,1.6,1.8] } },
};
function longestObsidian(typ, onyx = 3, size = 6) {
  let best = 0;
  for (let line = 0; line < size; line++) {
    let row = 0, col = 0;
    for (let i = 0; i < size; i++) {
      row = typ[line * size + i] === onyx ? row + 1 : 0;
      col = typ[i * size + line] === onyx ? col + 1 : 0;
      best = Math.max(best, row, col);
    }
  }
  return best >= 3 ? best : 0;
}
function multiplier(rule, typ) {
  const length = longestObsidian(typ);
  return length ? rule.cascade[length - 3] : 1;
}
module.exports = { VARIANTS, longestObsidian, multiplier };
