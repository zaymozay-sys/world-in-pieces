'use strict';
// Server-owned clean-start profile. Keep initial values in parity with inventory.js.
// No browser save is accepted. Reuse the existing native HM card rules.
const { randomUUID } = require('node:crypto');
const { nativeGear: Gear, nativeHero: Hero, nativeFactions: Factions, coreConfig, assembleCard, nativeAmmo: Ammo } = require('../../tools/hm-authoritative-card.cjs');
  const START_KIT = { 'sword-novice': 'main', 'shield-wood': 'off', 'leather-head': 'head', 'leather-chest': 'chest', 'leather-arms': 'arms', 'leather-legs': 'legs' };

  const fresh = () => {
    const items = [], loadout = Gear.emptyLoadout();
    for (const [id, slot] of Object.entries(START_KIT)) {
      const e = { ...Gear.makeEntry(id, 1), uid: randomUUID() };
      items.push(e);
      loadout[slot] = e.uid;
    }
    return {
      wins: 0,
      records: null, // личные рекорды, появляются после первого учтённого боя
      xp: 0,                                       // опыт героя; уровень считается из него (hero.js)
      coins: 500,                                  // в медных монетах
      equipmentPresets: [],
      hammerSeen: [],
      stockBasis: {cons:{},ammo:{}},  // стоимость партий расходников при получении
      favoriteItems: [],                           // uid вещей, защищённых от продажи
      items,                                       // все вещи игрока: { uid, id, tier }
      loadout,                                     // ячейка → uid надетой вещи
      resources: {},                               // 'вид:уровень' → количество
      backpack: { dust: 1, scroll: 1 },
      bestiary: {},                                // вид → { wins, tier } (tier — высший открытый уровень)
      quests: {},                                  // задания трактирщика: id → true (награда уже получена)
      accepted: {},                                // задания, которые игрок взял (см. js/quests.js): id → true
      daily: { date: '', wins: 0, questClaimed: false, lottery: false },   // ежедневные механики (см. js/daily.js)
      elixirs: { active: {}, bag: {} },            // 1.3.6: эликсиры — действующие и в сумке
      village: {},                                 // 1.5.1: уровни улучшений зданий (js/village.js)
      cosmetics: { titles: [], frames: [], title: null, frame: null },   // 1.5.1: титулы и рамки портрета
      talents: {},                                 // 2.0.9: таланты — id → ступени (js/talents.js)
      medals: { earned: [], fiveStreaks: 0, strikeKills: 0, styleV3: true, shotV2: true, careerV2: true, styleProgress: {} },   // медали: полученные { id, tier }, счётчик линий из 5
                                                     // камней и счётчик добиваний Ударом (js/medals.js)
      monster: { id: 'rat', tier: 1 },             // текущий (последний) противник
      name: '',                                    // ник игрока; выбирается при первом запуске
      faction: null,                               // фракция игрока (см. factions.js); выбирается при первом запуске
      gender: null,                                // 'm' или 'f' — какой фигурой рисуется герой; выбирается при первом запуске
      seen: {},                                    // встреченные на карте виды: вид → высший цвет
      map: null,                                   // состояние карты (см. mapview.js)
      shop: null,
      ui: 'columns',                               // оформление экрана боя: 'classic' (старое), 'modern' (новое) или 'columns' (колонки)
      uiVer: 2,                                    // 2 = оформление боя «колонки» по умолчанию (см. миграцию ниже)
      stable: [],                                   // запасные питомцы зверинца (активный — pet); число мест 1 + купленные слоты (Spark)
      pet: null,                                    // прирученный питомец: { speciesId, tier, durability, maxDurability } (см. pets.js) или null
      runeBag: {},                                  // запас рун (см. runes.js): id руны → количество
      ammo: {},                                     // 1.3.0: боеприпасы в сумке (см. ammo.js): вид → количество
      brewMade: 0,                                  // 2.2.9: сколько штук заряда сварено в Кузнице (мастерство варки)
      shotSel: '',                                  // выбранный для боя запас: 'вид' или 'вид:свойство' (пусто — обычный)
      ammoStart: false,                             // выдана ли первая пачка боеприпасов своего народа
      market: { lots: [], log: [] },                // 1.3.0: Торговые ряды (см. market.js)
      story: { shards: {} },                        // 1.3.0: осколки Великого Сердца (см. story.js): id стража → true
      battle: null,                                 // 1.6.6: бой идёт — { moved }: закрытие вкладки после первого хода считается поражением
    };
  };


function identity(input) {
  if (!input || Object.getPrototypeOf(input) !== Object.prototype ||
      Object.keys(input).sort().join(',') !== 'faction,gender,name' ||
      typeof input.name !== 'string' || !Factions.ORDER.includes(input.faction) ||
      !['m', 'f'].includes(input.gender)) throw Error('invalid-hero');
  const name = input.name.trim().normalize('NFC');
  if (!name || [...name].length > 24 || !/^[\p{L}\p{N} _-]+$/u.test(name)) throw Error('invalid-hero');
  return {name, faction: input.faction, gender: input.gender};
}

function battleProfile(profile) {
  if (!profile || !Number.isSafeInteger(profile.xp) || profile.xp < 0 ||
      !Array.isArray(profile.items) || !profile.loadout) throw Error('invalid-stored-hero');
  const level = Hero.levelOf(profile.xp).level;
  const gear = Gear.emptyLoadout();
  const items = new Map(profile.items.map(e => [e.uid, e]));
  if (items.size !== profile.items.length) throw Error('invalid-stored-hero');
  for (const slot of Gear.SLOTS) {
    const uid = profile.loadout[slot];
    if (uid == null) continue;
    if (!items.has(uid)) throw Error('invalid-stored-hero');
    gear[slot] = items.get(uid);
  }
  const unlock = coreConfig().balance.spellUnlock;
  const pool = ['lightning', ...Object.keys(unlock)].filter(k => level >= (unlock[k] || 1));
  const spells = profile.spells == null ? pool.slice(0, Hero.spellSlots(level)) : profile.spells;
  const card = {level, faction:profile.faction, gender:profile.gender, name:profile.name, gear, spells};
  assembleCard(card);
  return structuredClone(card);
}

function createHero(input) {
  const chosen = identity(input);
  const hero = Object.assign(fresh(), chosen, {pid: randomUUID()});
  hero.ammoStart = true;
  hero.ammo = {[Ammo.forFaction(hero.faction)]: Ammo.PACK};
  // Same compatibility rules as the offline starter; keep incompatible items in the bag.
  const gear = Gear.emptyLoadout();
  for (const slot of Gear.SLOTS) {
    const entry = hero.items.find(e => e.uid === hero.loadout[slot]);
    if (!entry) continue;
    if (Gear.canEquip(gear, entry, slot, hero.faction, 1).ok) gear[slot] = entry;
    else hero.loadout[slot] = null;
  }
  battleProfile(hero);
  return JSON.parse(JSON.stringify(hero));
}

module.exports = {createHero, identity, battleProfile};
