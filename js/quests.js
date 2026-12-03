if (typeof _t === 'undefined' && typeof require === 'function') require('./i18n.js'); // i18n
/* Задания от собеседников в зданиях деревни: трактирщик-гоблин в Таверне и мышь на Мельнице.
   Каждое задание нужно сперва ВЗЯТЬ («Взять задание») — до этого прогресс не считается, даже если
   условие уже выполнено на момент разговора. После взятия прогресс проверяется по профилю игрока
   (Profile.data) как обычно; получить награду (деньги, вещь или расходники) можно, когда цель
   достигнута. Взятые задания хранятся в Profile.data.accepted[id], полученные — в Profile.data.quests[id]
   (и то и другое можно сделать только один раз). Поле giver ('tavern' | 'mill') — просто для фильтрации
   в нужном экране, id остаются едиными и уникальными для обоих собеседников. */

const Q_H = (typeof Hero !== 'undefined') ? Hero : require('./hero.js');
const Q_T = (typeof Tiers !== 'undefined') ? Tiers : require('./tiers.js');
const Q_B = (typeof Balance !== 'undefined') ? Balance : require('./balance.js');

const Quests = (() => {
  const bestiaryCount = (d) => Object.keys(d.bestiary || {}).length;
  const resourceSum = (d) => Object.values(d.resources || {}).reduce((s, n) => s + n, 0);
  const resourceKinds = (d) => new Set(Object.entries(d.resources || {}).filter(([, n]) => n > 0).map(([k]) => k.split(':')[0])).size;
  const chestsOpened = (d) => (d.chestOpened ? 1 : 0) + ['ruby', 'emerald'].filter(k => d.xchests && d.xchests[k]).length;
  const seenCount = (d) => Object.keys(d.seen || {}).length;
  const encounteredCount = (d) => new Set([...Object.keys(d.seen || {}), ...Object.keys(d.bestiary || {})]).size;
  const itemCount = (d) => (d.items || []).length;
  const levelOf = (d) => Q_H.levelOf(d.xp || 0).level;
  const ISLAND = ['glowmaw','coralhulk','stormray','tidecaller','thornback'];
  const islandSeen = d => ISLAND.filter(id => d.seen?.[id] || d.bestiary?.[id]?.wins > 0).length;
  const islandWins = d => ISLAND.filter(id => d.bestiary?.[id]?.wins > 0).length;
  const ISLAND_CHAIN = ['isle-1','isle-2','isle-3','isle-4','isle-5'];
  function solveIslandSignal(d,answer) {
    if(answer!=='storm-light-depart'||!d.accepted?.['isle-5']||!d.quests?.['isle-4']||d.quests?.['isle-5']||d.island?.signalSolved)return false;
    d.island ||= {}; d.island.signalSolved=true; return true;
  }
  const ISLAND_CLUES = ['islandCamp','islandLookout','islandWreckage'];
  const islandClueCount = d => ISLAND_CLUES.filter(id=>d.island?.clues?.[id]===true).length;
  function recordIslandClue(data,id) {
    if (!ISLAND_CLUES.includes(id) || !data.accepted?.['isle-4'] || !data.quests?.['isle-3'] || data.quests?.['isle-4']) return false;
    data.island ||= {}; data.island.clues ||= {};
    if(data.island.clues[id]===true) return false;
    data.island.clues[id]=true; return true;
  }
  // Отмечаем фактические достижения, включая уже существующие сохранения.
  function islandObjectives(data,id) {
    if (id==='isle-1' || id==='isle-2') return ISLAND.map(species=>({species, done:id==='isle-1'?!!(data.seen?.[species] || data.bestiary?.[species]?.wins>0):!!(data.bestiary?.[species]?.wins>0)}));
    if (id==='isle-3') return [{building:'islandChest',done:!!data.island?.chestTaken}];
    if (id==='isle-4') return ISLAND_CLUES.map(building=>({building,done:data.island?.clues?.[building]===true}));
    if (id==='isle-5') return [{building:'islandLookout',done:!!data.island?.signalSolved}];
    return [];
  }
  function islandChain(data) {
    return ISLAND_CHAIN.map(id=>{
      const q=find(id), claimed=!!data.quests?.[id], accepted=isAccepted(data,id), unlocked=ready(data,id);
      return {id,title:q.title,claimed,accepted,ready:unlocked,done:claimed || (unlocked && q.need(data)>=q.goal)};
    });
  }
  // Сложность острова определяется его существами, а не уровнем сдающего героя.
  const ISLAND_CHEST_COINS = Q_B.economy.battleLoot[9];
  const islandScoutCoins = Q_B.economy.battleLoot[6];
  const islandHuntCoins = 3 * islandScoutCoins;
  const islandFinalCoins = 2 * ISLAND_CHEST_COINS;

  const LIST = [
    // ---------- Таверна: гоблин-трактирщик ----------
    {
      id: 'first-blood',
      giver: 'tavern',
      title: _t("Первая кровь"),
      desc: _t("Победите любое существо в бою — покажите, что не зря забрели в наши края."),
      need: (d) => d.wins || 0,
      goal: 1,
      reward: { coins: 60 },
      rewardText: _t("60 медных монет"),
    },
    {
      id: 'amulet',
      giver: 'tavern',
      title: _t("Оберег в дорогу"),
      desc: _t("Наденьте амулет — в бою без него как без второй руки. Купите в лавке или найдите в бою."),
      need: (d) => (d.loadout && d.loadout.amulet ? 1 : 0),
      where: (d) => ((d.items || []).some((e) => { try { return Gear.item(e).type === 'amulet'; } catch (x) { return false; } }) ? 'home' : 'shop'),   // 2.2.7: куплен — надеть дома, иначе — в Лавку
      goal: 1,
      reward: { coins: 80 },
      rewardText: _t("80 медных монет"),
    },
    {
      id: 'bestiary-3',
      giver: 'tavern',
      title: _t("Гроза бестиария"),
      desc: _t("Победите три разных вида существ — узнайте, с кем вообще имеете дело в здешних краях."),
      need: bestiaryCount,
      goal: 3,
      reward: { item: 'amulet-copper' },
      rewardText: _t("Медный амулет"),
    },
    {
      id: 'resources-10',
      giver: 'tavern',
      title: _t("Запасливый"),
      desc: _t("Соберите 10 единиц любых ресурсов с побеждённых существ — в хозяйстве пригодится всё."),
      need: resourceSum,
      goal: 10,
      reward: { coins: 40, cons: { scroll: 2 } },
      rewardText: _t("40 монет и 2 свитка спешки"),
    },
    {
      id: 'veteran',
      giver: 'tavern',
      title: _t("Проверено боем"),
      desc: _t("Победите в шести боях — тогда и поговорим всерьёз."),
      need: (d) => d.wins || 0,
      goal: 6,
      reward: { cons: { elixir: 1, potion: 2 } },
      rewardText: _t("Эликсир силы и 2 Эликсира жизни"),
    },

    // ---------- Мельница: добрый мышь ----------
    {
      id: 'level-2',
      giver: 'mill',
      title: _t("Второй уровень"),
      desc: _t("Наберите опыта до второго уровня — мышь верит, что сила растёт понемногу, зерно к зерну."),
      need: (d) => (levelOf(d) >= 2 ? 1 : 0),
      goal: 1,
      reward: { coins: 100 },
      rewardText: _t("100 медных монет"),
    },
    {
      id: 'collector',
      giver: 'mill',
      title: _t("Мышиные запасы"),
      desc: _t("Накопите десять вещей в ранце и на себе — мышь обожает, когда у соседей полно добра про запас."),
      need: itemCount,
      goal: 10,
      reward: { cons: { dust: 2 } },
      rewardText: _t("2 порции каменной пыли"),
    },
    {
      id: 'resource-kinds',
      giver: 'mill',
      title: _t("Разносол"),
      desc: _t("Соберите ресурсы трёх разных видов — не важно сколько, а сколько видов."),
      need: resourceKinds,
      goal: 3,
      reward: { coins: 70, cons: { scroll: 1 } },
      rewardText: _t("70 монет и свиток спешки"),
    },
    {
      id: 'ten-wins',
      giver: 'mill',
      title: _t("Десять побед"),
      desc: _t("Победите в десяти боях — мышь считает зарубки на балке."),
      need: (d) => d.wins || 0,
      goal: 10,
      reward: { item: 'amulet-power' },
      rewardText: _t("Амулет силы"),
    },
    {
      id: 'scout',
      giver: 'mill',
      title: _t("Кто бродит вокруг"),
      desc: _t("Заметьте на карте пять разных видов существ — мышь сама носа за частокол не сунет, но обожает слушать про тех, кого вы видели."),
      need: seenCount,
      goal: 5,
      reward: { cons: { potion: 2, elixir: 1 } },
      rewardText: _t("2 Эликсира жизни и Эликсир силы"),
    },
  ];

  // Заглушка: ниже добавляются поручения тюленя-смотрителя маяка (giver 'lighthouse'); последнее выдаёт ключ от сундука.
  LIST.push(
    { id: 'lh-scout', giver: 'lighthouse', title: _t("Дальний обзор"), desc: _t("Заметьте на карте восемь разных видов существ — смотритель любит знать, кто бродит у берега."),
      need: seenCount, goal: 8, reward: { coins: 150 }, rewardText: _t("150 медных монет") },
    { id: 'lh-wins', giver: 'lighthouse', title: _t("Огонь не гаснет"), desc: _t("Победите в двадцати боях — береговая нечисть не должна подбираться к маяку."),
      need: (d) => d.wins || 0, goal: 20, reward: { cons: { potion: 3, elixir: 2 } }, rewardText: _t("3 Эликсира жизни и 2 Эликсира силы") },
    { id: 'lh-level', giver: 'lighthouse', title: _t("Крепкие ноги"), desc: _t("Дорастите героя до восьмого уровня — к кораблю ведёт долгая дорога."),
      need: (d) => (levelOf(d) >= 8 ? 1 : 0), goal: 1, reward: { coins: 300 }, rewardText: _t("300 медных монет") },
    { id: 'lh-three', giver: 'lighthouse', title: _t("Три цветных сундука"), desc: _t("Откройте все три сундука на берегу — сапфировый у бригантины, рубиновый на восточных камнях и изумрудный у маяка. Ключи: у меня, у старьёвщика и у алхимика."),
      need: (d) => chestsOpened(d), goal: 3, reward: { coins: 300 }, rewardText: _t("300 медных монет") },
    { id: 'lh-diary', giver: 'lighthouse', title: _t("Дневник капитана"), desc: _t("Победите Капитана: он носит с собой «Морской дневник» — в нём записано, как дышать под водой и где лежит серебряный сундук."),
      need: (d) => ((d.bestiary && d.bestiary.captain && d.bestiary.captain.wins) ? 1 : 0), goal: 1, reward: { diary: true }, rewardText: _t("«Морской дневник» (рецепт для алхимика)") },
    { id: 'jk-keyshard', giver: 'junker', title: _t("Ржавый ключ"), desc: _t("Продайте мне десять ненужных вещей — из рухляди я сгребу ключ от рубинового сундука на восточных камнях."),
      need: (d) => d.junkSold || 0, goal: 10, reward: { keyRuby: true }, rewardText: _t("Ключ от рубинового сундука") },
    { id: 'hn-belt', giver: 'hunter', title: _t("Первая добыча"), desc: _t("Победите три разных вида существ — и охотники вручат вам Пояс охотника: он копит серии побед и усиливает следующий бой."),
      need: bestiaryCount, goal: 3, reward: { item: 'belt-hunter' }, rewardText: _t("Пояс охотника") },
    { id: 'lh-key', giver: 'lighthouse', title: _t("Ключ от сундука"), desc: _t("Победите десять разных видов существ — и тюлень отдаст ключ от запертого сундука на восточном берегу, возле бригантины."),
      need: bestiaryCount, goal: 10, reward: { key: true }, rewardText: _t("Ключ от сундука у бригантины") },
  );

  // 1.8.9: цепочки поручений с небольшой историей. Следующее звено считается, только когда получена награда за предыдущее.
  const afterQ = (prev, fn) => (d) => (d.quests && d.quests[prev] ? fn(d) : 0);
  const decorOwn = (d) => (d.decor && d.decor.own ? Object.keys(d.decor.own).length : 0);
  LIST.push(
    { id: 'fest-1', giver: 'tavern', title: _t("Праздник в деревне: гости"), desc: _t("К празднику ждут гостей издалека, а дороги небезопасны. Победите в 25 боях — расчистите путь."),
      need: (d) => d.wins || 0, goal: 25, reward: { coins: 300 }, rewardText: _t("300 медных монет") },
    { id: 'fest-2', giver: 'tavern', title: _t("Праздник в деревне: уют"), desc: _t("Гостям должно быть уютно. Купите три украшения для дома (Ратуша → «Дом») — после первой части праздника."),
      need: afterQ('fest-1', decorOwn), goal: 3, reward: { coins: 400, cons: { potion: 2 } }, rewardText: _t("400 медных монет и 2 Эликсира жизни") },
    { id: 'fest-3', giver: 'tavern', title: _t("Праздник в деревне: угощение"), desc: _t("Для стола нужны припасы: добудьте шесть разных видов ресурсов — после второй части праздника."),
      need: afterQ('fest-2', resourceKinds), goal: 6, reward: { coins: 600, cons: { luck: 1, honeyjar: 1 } }, rewardText: _t("600 медных монет, свиток удачи и банка мёда") },
    { id: 'mel-1', giver: 'mill', title: _t("Мукомол: проба пера"), desc: _t("Бобёр дал мне задачу, а я не справляюсь. Решите головоломку дня на Арене — любую, хоть без звёзд."),
      need: (d) => (d.puzzle && d.puzzle.total) || 0, goal: 1, reward: { coins: 200 }, rewardText: _t("200 медных монет") },
    { id: 'mel-2', giver: 'mill', title: _t("Мукомол: забег"), desc: _t("Настоящий мукомол вынослив. Дойдите в «Забеге» до третьей волны — после первой части."),
      need: afterQ('mel-1', (d) => (d.run && d.run.best) || 0), goal: 3, reward: { coins: 350, cons: { scroll: 1 } }, rewardText: _t("350 медных монет и свиток спешки") },
    { id: 'mel-3', giver: 'mill', title: _t("Мукомол: трофей"), desc: _t("Принесите трофей редкого зверя — он бродит по карте раз в неделю. Это третья часть."),
      need: afterQ('mel-2', (d) => (d.trophies ? Object.values(d.trophies).reduce((n, x) => n + (x > 0 ? x : 0), 0) : 0)), goal: 1, reward: { coins: 800, cons: { elixir: 2 } }, rewardText: _t("800 медных монет и два боевых настоя") },
  );


  // ---------- Библиотека: Бобёр-хранитель. Наградой за каждое поручение становится урок (js/lessons.js) ----------
  LIST.push(
    { id: 'bob-1', giver: 'library', lesson: 'l1', title: _t("Бобёр: первые шаги"), desc: _t("Для начала покажи, что умеешь держать оружие: победи двух существ. Взамен научу собирать четвёрку."),
      need: (d) => d.wins || 0, goal: 2, reward: { coins: 50 }, rewardText: _t("50 медных монет и урок «Прямая четвёрка»") },
    { id: 'bob-2', giver: 'library', lesson: 'l2', title: _t("Бобёр: знакомство со зверьём"), desc: _t("Встреть четыре разных вида существ — записи в Бестиарии растут сами. Тогда научу собирать четвёрку в два хода."),
      need: afterQ('bob-1', encounteredCount), goal: 4, reward: { coins: 80 }, rewardText: _t("80 медных монет и урок «Две тройки подряд»") },
    { id: 'bob-3', giver: 'library', lesson: 'l3', title: _t("Бобёр: опыт"), desc: _t("Дорасти до 5 уровня. Тогда покажу, как каскад сам складывает четвёрку."),
      need: afterQ('bob-2', levelOf), goal: 5, reward: { coins: 120 }, rewardText: _t("120 медных монет и урок «Каскад»") },
    { id: 'bob-4', giver: 'library', lesson: 'l4', title: _t("Бобёр: закалка"), desc: _t("Выиграй 15 боёв. Следом научу готовить каскад заранее."),
      need: afterQ('bob-3', (d) => d.wins || 0), goal: 15, reward: { coins: 180 }, rewardText: _t("180 медных монет и урок «Тройка, затем каскад»") },
    { id: 'bob-5', giver: 'library', lesson: 'l5', title: _t("Бобёр: мастерство"), desc: _t("Встреть двенадцать видов существ. Последний урок — самый хитрый: четвёрка за три хода."),
      need: afterQ('bob-4', encounteredCount), goal: 12, reward: { coins: 300 }, rewardText: _t("300 медных монет и урок «Цепочка из трёх ходов»") }
  );

  // Продолжение истории маяка: исследование, охота и находка, без новых случайных предметов.
  LIST.push(
    { id:'isle-1', giver:'lighthouse', title:_t("Затерянный остров: разведка"), desc:_t("Отправьтесь на остров и найдите все пять местных видов. Смотрителю нужна карта живой природы."), need:islandSeen, goal:5, reward:{coins:islandScoutCoins}, rewardText:Q_T.moneyText(islandScoutCoins) },
    { id:'isle-2', giver:'lighthouse', title:_t("Затерянный остров: охота"), desc:_t("Победите Фонарника, Кораллового исполина, Штормового ската, Приливника и Игольчатого секача — по одному каждого вида."), need:afterQ('isle-1',islandWins), goal:5, reward:{coins:islandHuntCoins,cons:{potion:2}}, rewardText:_t("{0} и 2 Эликсира жизни", [Q_T.moneyText(islandHuntCoins)]) },
    { id:'isle-3', giver:'lighthouse', title:_t("Затерянный остров: тайна капитана"), desc:_t("Одолейте стража и откройте пиратский сундук. Если вы уже нашли его, покажите смотрителю добычу."), need:afterQ('isle-2',d=>d.island?.chestTaken?1:0), goal:1, reward:{coins:islandFinalCoins,cons:{elixir:2}}, rewardText:_t("{0} и 2 Эликсира силы", [Q_T.moneyText(islandFinalCoins)]) }
  );
  LIST.push({id:'isle-4',giver:'lighthouse',title:_t("Затерянный остров: следы экспедиции"),desc:_t("Найдите три страницы дневника в заброшенном лагере, на старой вышке и у обломков шлюпки. Сражаться для этого не обязательно."),need:afterQ('isle-3',islandClueCount),goal:3,reward:{coins:islandScoutCoins},rewardText:Q_T.moneyText(islandScoutCoins)});
  LIST.push({id:'isle-5',giver:'lighthouse',title:_t("Затерянный остров: последний сигнал"),desc:_t("Вернитесь к старой вышке и восстановите последовательность событий по страницам дневника."),need:afterQ('isle-4',d=>d.island?.signalSolved?1:0),goal:1,reward:{coins:islandScoutCoins},rewardText:Q_T.moneyText(islandScoutCoins)});
  const PREVIOUS = {'fest-2':'fest-1','fest-3':'fest-2','mel-2':'mel-1','mel-3':'mel-2','bob-2':'bob-1','bob-3':'bob-2','bob-4':'bob-3','bob-5':'bob-4','isle-2':'isle-1','isle-3':'isle-2','isle-4':'isle-3','isle-5':'isle-4'};
  const ready = (data,id) => (!PREVIOUS[id] || !!data.quests?.[PREVIOUS[id]]) &&
    (id !== 'isle-1' || !!data.ship?.fixed || islandSeen(data)>0 || !!data.island?.chestTaken);

  // Список заданий с текущим прогрессом. data — Profile.data (или похожий объект в тестах).
  // giver — необязательный фильтр ('tavern' | 'mill'); без него возвращаются все задания.
  function list(data, giver) {
    return LIST.filter((q) => !giver || q.giver === giver).map((q) => {
      const value = Math.min(q.need(data) || 0, q.goal);
      const claimed = !!(data.quests && data.quests[q.id]);
      const accepted = claimed || !!(data.accepted && data.accepted[q.id]);
      return { ...q, value, done: value >= q.goal, claimed, accepted, ready:ready(data,q.id) };
    });
  }

  function find(id) { return LIST.find((q) => q.id === id) || null; }

  function isAccepted(data, id) {
    return !!(data.quests && data.quests[id]) || !!(data.accepted && data.accepted[id]);
  }

  // Взять задание — до этого его прогресс не показывается и наградить нельзя. true — взято.
  function canAccept(data, id) {
    return !!find(id) && ready(data,id) && !isAccepted(data, id);
  }
  function accept(id) {
    if (typeof Profile === 'undefined') return false;
    const data = Profile.data;
    if (!canAccept(data, id)) return false;
    data.accepted = data.accepted || {};
    data.accepted[id] = true;
    Profile.save();
    return true;
  }

  function canClaim(data, id) {
    const q = find(id);
    if (!q) return false;
    if (data.quests && data.quests[id]) return false;
    if (!isAccepted(data, id)) return false;
    return (q.need(data) || 0) >= q.goal;
  }

  // Выдаёт награду через Profile/Gear (глобалы браузера) и помечает задание полученным. true — выдано.
  function claim(id) {
    if (typeof Profile === 'undefined') return false;
    const data = Profile.data;
    if (!canClaim(data, id)) return false;
    const q = find(id), r = q.reward;
    if (r.key) data.chestKey = true;
    if (r.keyRuby) { data.xkeys = data.xkeys || {}; data.xkeys.ruby = true; }
    if (r.diary) data.diary = true;
    if (r.coins) Profile.addCoins(r.coins);
    if (r.item) Profile.addItem(Gear.makeEntry(r.item, 1));
    if (r.cons) for (const [k, n] of Object.entries(r.cons)) Profile.addConsumable(k, n);
    data.quests = data.quests || {};
    data.quests[id] = true;
    Profile.save();
    return true;
  }


  // Narrative overview only. Never mutates acceptance, reward or profile flags.
  const CHAINS = [
    {id:'fest-',giver:'tavern',title:()=>_t("Праздник в деревне"),intro:()=>_t("Трактирщик готовит общий праздник: сначала безопасные дороги, затем уют и угощение."),end:()=>_t("Гости собрались за одним столом. В деревне снова слышны смех и песни.")},
    {id:'mel-',giver:'mill',title:()=>_t("Мукомол"),intro:()=>_t("Мельник мечтает доказать, что терпение и смекалка важны не меньше силы."),end:()=>_t("Мельник бережёт трофей на полке над жерновами — память о вашем общем деле.")},
    {id:'bob-',giver:'library',title:()=>_t("Уроки Бобра"),intro:()=>_t("Бобёр записывает опыт героя в летопись и открывает уроки от простого к сложному."),end:()=>_t("Все пять уроков открыты. Теперь летопись продолжаете вы.")},
    {id:'isle-',giver:'lighthouse',title:()=>_t("История Затерянного острова"),intro:()=>_t("Смотритель ищет следы экспедиции, которая так и не вернулась с острова."),end:()=>_t("Последняя запись экспедиции найдена; её история больше не потеряна.")}
  ];
  function chainProgress(data, id) {
    const meta=CHAINS.find(c=>c.id===id);if(!meta)return null;
    const steps=list(data,meta.giver).filter(q=>q.id.startsWith(id)).map(q=>({...q,state:q.claimed?'done':!q.ready?'locked':q.accepted?(q.done?'claimable':'active'):'available'}));
    const next=steps.find(q=>!q.claimed)||null;
    return {id,giver:meta.giver,title:meta.title(),intro:meta.intro(),ending:meta.end(),steps,next,done:steps.filter(q=>q.claimed).length,total:steps.length,started:steps.some(q=>q.accepted||q.claimed),complete:steps.every(q=>q.claimed)};
  }

  return { CHAINS, chainProgress, LIST, ISLAND_CHEST_COINS, recordIslandClue, solveIslandSignal, islandObjectives, islandChain, list, find, canAccept, accept, canClaim, claim };
})();

// Для тестов в Node.js (в браузере не используется).
if (typeof module !== 'undefined') module.exports = Quests;
