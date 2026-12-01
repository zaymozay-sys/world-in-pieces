if (typeof _t === 'undefined' && typeof require === 'function') require('./i18n.js'); // i18n
/* Постепенное открытие зданий и строка «Следующая цель» на карте (версия 1.4.6).
   Новичку не нужно видеть всё сразу: старьёвщик, алхимик, питомник и мастерская открываются по числу побед.
   Закрытое здание остаётся на своём месте (карта не двигается), но затемнено и при нажатии объясняет, когда откроется.
   Чистые функции от Profile.data — удобно проверять тестами. */
const Unlocks = (() => {
  // Сколько побед нужно для здания. Здания, которых здесь нет, открыты всегда.
  const NEED = { lighthouse: 5, junker: 3, alchemist: 5, kennel: 8, artistWorkshop: 10, jeweler: 10, arena: 6 };
  const NAMES = { arena: _t("Арена"), lighthouse: _t("Маяк"), junker: _t("Хижина старьёвщика"), alchemist: _t("Алхимик"), kennel: _t("Питомник"), artistWorkshop: _t("Мастерская художника"), jeweler: _t("Ювелирная лавка") };
  const HINTS = { jeweler: _t("огранка самоцветов, печати стражей, скупка камней"), arena: _t("Арена теней и Испытание дня"), lighthouse: _t("тюлень даёт поручения и ключ к сундуку"), junker: _t("скупает ненужные вещи и даёт поручения"), alchemist: _t("варит зелья и эликсиры из добычи"), kennel: _t("выбор спутника, уход и яйца питомцев"), artistWorkshop: _t("руны для вещей") };
  const GIVERS = { tavern: ['tavern', _t("Трактирщик в таверне")], mill: ['mill', _t("Мельник на мельнице")], lighthouse: ['lighthouse', _t("Тюлень на маяке")], junker: ['junker', _t("Старьёвщик")], library: ['library', _t("Бобёр в Библиотеке")] };

  // 2.1.7: питомцы открываются на 5-м уровне. Прежние сохранения, где питомец уже есть и растёт, не теряют его.
  const LEVEL_NEED = { kennel: 5 };
  const level = (d) => (typeof Hero !== 'undefined' && d && Number.isFinite(d.xp)) ? Hero.levelOf(d.xp).level : 1;
  const hasGrownPet = (d) => !!(d && (d.pet || (d.homePet && d.homePet.xp > 0)));
  const levelOk = (d, id) => !LEVEL_NEED[id] || level(d) >= LEVEL_NEED[id] || (id === 'kennel' && hasGrownPet(d));
  const wins = (d) => (d && d.wins) || 0;
  const need = (id) => NEED[id] || 0;
  const isOpen = (d, id) => wins(d) >= need(id) && levelOk(d, id);
  const reason = (d, id) => (wins(d) >= need(id) && !levelOk(d, id)) ? _t("{0} откроется на уровне {1} (сейчас {2})", [NAMES[id] || id, LEVEL_NEED[id], level(d)]) : _t("{0} откроется после {1} (сейчас {2})", [NAMES[id] || id, _nn(need(id), 'победы', 'побед', 'побед'), wins(d)]);
  const hint = (id) => (NAMES[id] || id) + (HINTS[id] ? ' — ' + HINTS[id] : '');
  const openIds = (d) => Object.keys(NEED).filter((id) => isOpen(d, id));
  // Сравнение фактического состояния, а не уровня с числом необходимых побед.
  const newlyOpened = (before, d) => openIds(d).filter(id => !before.includes(id));

  // Одна строка-подсказка: что делать прямо сейчас. quests — Quests.list(data).
  function goal(d, quests) {
    if (wins(d) < 1) return _t("Первая цель: победите ближайшее слабое существо. Нажмите на эту строку, чтобы найти его на карте.");
    const list = quests || [];
    const giverOk = (q) => !GIVERS[q.giver] || isOpen(d, GIVERS[q.giver][0]);
    const ready = list.find((q) => q.accepted && q.done && !q.claimed);
    if (ready) return _t("Заберите награду за «{0}»: {1}.", [ready.title, GIVERS[ready.giver] ? GIVERS[ready.giver][1] : _t("у выдавшего")]);
    const active = list.find((q) => q.accepted && !q.done && !q.claimed);
    const wh = active && active.where ? (typeof active.where === 'function' ? active.where(d) : active.where) : null;
    if (wh) return _t("Задание «{0}»: {1} из {2}. Загляните: {3}.", [active.title, active.value, active.goal, NAMES[wh] || (typeof HexMap !== 'undefined' && HexMap.BUILDINGS[wh] ? HexMap.BUILDINGS[wh].name : wh)]);
    if (active) return _t("Задание «{0}»: {1} из {2}.", [active.title, active.value, active.goal]);
    const fresh = list.find((q) => !q.accepted && !q.claimed && giverOk(q));
    if (fresh) return _t("Возьмите задание «{0}»: {1}.", [fresh.title, GIVERS[fresh.giver] ? GIVERS[fresh.giver][1] : _t("в посёлке")]);
    const next = Object.keys(NEED).filter((id) => !isOpen(d, id)).sort((a, b) => NEED[a] - NEED[b])[0];
    if (next && wins(d) >= need(next)) return _t("Скоро откроется: {0} — достигните уровня {1}.", [NAMES[next], LEVEL_NEED[next]]);
    if (next) return _t("Скоро откроется: {0} — осталось {1}.", [NAMES[next], _nn(need(next) - wins(d), 'победа', 'победы', 'побед')]);
    return _t("Исследуйте карту, охотьтесь на боссов и собирайте осколки Великого Сердца.");
  }

  // Navigation depends on the actual objective, not just its quest giver.
  function questTarget(d, q) {
    if (!q || q.claimed || !q.accepted) return null;
    if (q.done) return { kind: 'building', id: GIVERS[q.giver]?.[0] || q.giver };
    const wh = q.where ? (typeof q.where === 'function' ? q.where(d) : q.where) : null;
    if (wh) return { kind: 'building', id: wh };
    if (q.id === 'isle-1' || q.id === 'isle-2' || q.id === 'isle-3' || q.id === 'isle-4' || q.id === 'isle-5') return {kind:'island',quest:q.id};
    if (q.id === 'lh-diary') return { kind: 'species', id: 'captain' };
    if (q.id === 'jk-keyshard') return { kind: 'building', id: 'junker' };
    if (q.id === 'fest-2') return { kind: 'building', id: 'hall' };
    if (q.id === 'mel-1' || q.id === 'mel-2') return { kind: 'building', id: 'arena' };
    if (['bestiary-3','hn-belt','lh-key'].includes(q.id)) return { kind: 'hunt', distinct: true };
    if (['first-blood','veteran','ten-wins','lh-wins','fest-1','bob-1','bob-4','level-2','lh-level','bob-3'].includes(q.id)) return { kind: 'hunt' };
    if (['resources-10','resource-kinds','fest-3'].includes(q.id)) return { kind: 'hunt', resource: true };
    // Exploration, island and multi-object tasks retain their explicit instructions
    // until a dedicated destination resolver is available.
    return { kind: 'hint' };
  }

  // Куда смотреть на карте для текущей цели: { kind:'monster' } — любой зверь рядом, { kind:'building', id } — здание.
  function target(d, quests) {
    if (wins(d) < 1) return { kind: 'monster' };
    const list = quests || [];
    const giverOk = (q) => !GIVERS[q.giver] || isOpen(d, GIVERS[q.giver][0]);
    const ready = list.find((q) => q.accepted && q.done && !q.claimed);
    if (ready && GIVERS[ready.giver]) return { kind: 'building', id: GIVERS[ready.giver][0] };
    const act = list.find((q) => q.accepted && !q.done && !q.claimed);
    if (act) { const wh = act.where ? (typeof act.where === 'function' ? act.where(d) : act.where) : null; return wh ? { kind: 'building', id: wh } : { kind: 'monster' }; }
    const fresh = list.find((q) => !q.accepted && !q.claimed && giverOk(q));
    if (fresh && GIVERS[fresh.giver]) return { kind: 'building', id: GIVERS[fresh.giver][0] };
    return { kind: 'monster' };
  }

  return { LEVEL_NEED, NEED, NAMES, GIVERS, isOpen, reason, openIds, newlyOpened, goal, hint, target, questTarget };
})();

if (typeof module !== 'undefined') module.exports = Unlocks;
