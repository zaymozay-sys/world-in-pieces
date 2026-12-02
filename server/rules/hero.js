if (typeof _t === 'undefined' && typeof require === 'function') require('./i18n.js'); // i18n
/* Уровни героя (без интерфейса — можно тестировать в Node).

   Уровень растёт от опыта за победы. На каждый цвет — 10 уровней: 1–10 — Красный, 11–20 — Оранжевый, …,
   91–100 — Обсидиановый. С уровнем растут:
     - базовое ХП и урон камней — тем же темпом, что ХП и урон существ (Tiers.GROWTH), поэтому
       герой своего уровня и существо своего цвета сражаются на равных на любом цвете;
     - лимит очков снаряжения;
     - доступ к вещам: вещь цвета N можно надеть с уровня (N − 1) × 10 + 1.
   Опыта на следующий уровень нужно всё больше (см. Balance.hero.xp). */

const H_T = (typeof Tiers !== 'undefined') ? Tiers : require('./tiers.js');
const H_B = (typeof Balance !== 'undefined') ? Balance : require('./balance.js');

const Hero = (() => {
  const C = H_B.hero;
  const MAX_LEVEL = C.maxLevel;
  const clampL = (L) => Math.max(1, Math.min(MAX_LEVEL, Math.floor(L) || 1));

  // «Дробный цвет» уровня: 1-й уровень — 1.0 (Красный), 6-й — 2.0 (Оранжевый), 50-й — 10.8.
  const tierFloat = (L) => 1 + (clampL(L) - 1) / C.levelsPerTier;
  // Цвет, с существами которого герой этого уровня сражается на равных.
  const tierFor = (L) => Math.min(H_T.MAX, Math.floor(tierFloat(L)));
  const growth = (L) => H_T.at(H_T.GROWTH, tierFloat(L));

  const baseHp = (L) => Math.round(C.baseHp * growth(L));
  // 2.0.7 (D2): Сила уровня — кусочно-линейно: 2,5 на 1-м уровне, +0,4 за уровень до 30-го, +0,8 на 31–60, дальше +1,5 (100-й даёт ≈98; нет излома на стыке цветов 5–6).
  // dmgMult — тот же рост в виде множителя (его читает Combat.levelPower, он же масштабирует усиления боя).
  const levelPower = (L) => Math.round(2.5 + 0.4 * (Math.min(L, 30) - 1) + 0.8 * (Math.min(Math.max(L, 30), 60) - 30) + 1.5 * Math.max(0, L - 60));   // 2.0.5: целое
  const dmgMult = (L) => Math.round((1 + levelPower(L) / (3 * H_B.damage.stone * (H_B.damage.levelMul || 1))) * 100) / 100;
  const pointsOn = () => C.gearPoints !== false;
  const noPts = (s) => (pointsOn() ? s : String(s).replace(/ · \d+ (?:оч\.|pts)/g, ''));   // убирает «· 12 оч.» из подписей, пока очки выключены
  const budget = (L) => Math.round(C.budget * H_T.at(H_T.POINT_MULT, tierFloat(L)));
  // С какого уровня можно надеть вещь цвета tier.
  // 1.3.9: подуровень героя внутри цвета усиливает надетые вещи — до +1% к их характеристикам.
  const clothBonus = (L) => 0.01 * (tierFloat(L) % 1);
  const itemLevel = (tier) => (H_T.clamp(tier) - 1) * C.levelsPerTier + 1;
  const canWear = (tier, L) => clampL(L) >= itemLevel(tier);
  // За два уровня до смены цвета можно заранее купить экипировку.
  // Носить её без перековки по-прежнему разрешено только с нужного уровня.
  const shopGearTier = (L) => tierFor(clampL(L) + 2);

  // Красивое округление: 23 → 25, 287 → 290, 1234 → 1250.
  function nice(x) {
    const step = x < 100 ? 5 : x < 1000 ? 10 : x < 10000 ? 50 : 100;
    return Math.max(step, Math.round(x / step) * step);
  }
  // Сколько опыта нужно, чтобы с уровня L перейти на L + 1: строго больше, чем на предыдущий уровень.
  const oldWinsFor = (L) => C.xp.wins0 * Math.pow(C.xp.winsEnd / C.xp.wins0, (clampL(L) - 1) / (MAX_LEVEL - 2));
  const winsFor = (L) => { const early=C.xp.earlyWins?.[clampL(L)-1]; return early==null?oldWinsFor(L):Math.min(oldWinsFor(L),early*H_B.gameLength); }; // ускорение только начальных уровней
  const NEED = [0];
  for (let L = 1; L < MAX_LEVEL; L++) {
    let x = nice(winsFor(L) * C.xp.perWin * growth(L));
    if (x <= NEED[L - 1]) x = NEED[L - 1] + (x < 100 ? 5 : x < 1000 ? 10 : 50);
    NEED.push(x);
  }
  const need = (L) => (clampL(L) >= MAX_LEVEL ? Infinity : NEED[clampL(L)]);
  // Сколько опыта всего нужно, чтобы достичь уровня L.
  function totalFor(L) {
    let s = 0;
    for (let k = 1; k < clampL(L); k++) s += need(k);
    return s;
  }
  // Уровень по накопленному опыту: { level, into (опыта на текущем уровне), need (до следующего), total }.
  function levelOf(xp) {
    let L = 1, left = Math.max(0, Math.floor(xp) || 0);
    while (L < MAX_LEVEL && left >= need(L)) { left -= need(L); L++; }
    return { level: L, into: left, need: need(L), total: xp };
  }

  /* Опыт за победу над существом species (объект из бестиария) цвета tier героем уровня L.
     Существо сильнее вашего цвета даёт больше опыта, слабее — меньше. */
  // 2.4.0: lvl — уровень существа 1–100 (по умолчанию 1-й уровень его цвета, тогда всё как раньше). Разница считается по уровням:
  // (уровень существа − уровень героя) / 10 — то же, что «цвет существа − дробный цвет героя»; рост опыта плавный внутри цвета.
  function xpReward(species, tier, L, lvl) {
    const t = H_T.clamp(tier), ml = lvl > 0 ? H_T.levelClamp(lvl) : H_T.firstLevel(t), mt = H_T.tierOfLevel(ml);
    const d = (ml - L) / 10, D = C.diff;
    const k = d >= 0 ? Math.min(D.max, 1 + D.up * d) : Math.max(D.min, 1 + D.down * d);
    const g0 = H_T.GROWTH[mt - 1], g1 = mt < H_T.MAX ? H_T.GROWTH[mt] : g0 * (g0 / H_T.GROWTH[mt - 2]);
    return Math.max(1, Math.round(C.xp.perWin * H_T.lerpLevel(g0, g1, ml) * (species.xp || 1) * k));
  }

  // Во сколько раз цены расходников выше, чем на 1-м уровне (растут вместе с монетами за победы).
  const priceScale = (L) => H_T.at(H_T.PRICE_MULT, tierFloat(L));
  const consumablePrice = (base, L) => Math.max(1, Math.round(base * priceScale(L)));
  // Battle supplies only; daily rewards and other unrelated prices keep their old scale.
  const battleConsumablePrice = (base, L) => Math.max(1, Math.round(base / 90 * H_B.economy.ammoLootShare * H_B.economy.battleLoot[tierFor(L) - 1]));

  // Заклинание kind доступно с уровня L? Стартовая пятёрка (и общий для всех фракций Удар) не упомянуты
  // в Balance.spellUnlock — они, как и раньше, доступны с 1-го уровня; более сильные заклинания открываются
  // позже (см. Balance.spellUnlock).
  const isSpellUnlocked = (kind, L) => H_B.unlockAll || (typeof Profile !== 'undefined' && Profile.data && Profile.data.testAllSpells) || clampL(L) >= (H_B.spellUnlock[kind] || 1);

  // Сколько магий (без Удара) можно взять в бой: 5 на старте, +1 на 4-м, 7-м и 10-м цвете.
  const spellSlots = (L) => { const t = tierFor(clampL(L)); return 5 + (t >= 4 ? 1 : 0) + (t >= 7 ? 1 : 0) + (t >= 10 ? 1 : 0); };

  return { spellSlots, clothBonus, priceScale, consumablePrice, battleConsumablePrice, MAX_LEVEL, tierFloat, tierFor, growth, baseHp, levelPower, dmgMult, budget, pointsOn, noPts, itemLevel, canWear, shopGearTier, need, totalFor, levelOf, xpReward, nice, isSpellUnlocked };
})();

// Для тестов и симулятора в Node.js (в браузере не используется).
if (typeof module !== 'undefined') module.exports = Hero;
