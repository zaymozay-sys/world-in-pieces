if (typeof _t === 'undefined' && typeof require === 'function') require('./i18n.js'); // i18n
/* База знаний (2.0.9): статьи об игре с поиском. Тексты написаны вручную, числа и списки (заклинания, приёмы существ,
   комплекты, цвета, открытие зданий) берутся из самой игры, поэтому не устаревают. Окно: Screens.open('wiki'). */
const Wiki = (() => {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const p = (t) => `<p>${t}</p>`;
  const ul = (items) => `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  const pct = (x) => Math.round(x * 100);
  const SECTIONS = () => [
    ['battle', _t("Бой")], ['world', _t("Существа и карта")], ['gear', _t("Вещи и мастерские")],
    ['home', _t("Деревня и питомцы")], ['games', _t("Игры и арена")],
  ];
  const hasArt = (k) => typeof Art !== 'undefined' && Art.has(k);
  const img = (k, cls = 'wk-ico') => (hasArt(k) ? `<img class="${cls}" src="${Art.url(k)}" alt="" loading="lazy">` : '');
  const wl = (id, label) => `<button type="button" class="wk-link" data-wart="${id}">${esc(label)}</button>`;
  const mLink = (id) => (Bestiary.MONSTERS[id] ? wl('m:' + id, Bestiary.MONSTERS[id].name) : '');
  const card = (id, key, label) => `<button type="button" class="wk-card" data-wart="${id}">${img(key, 'wk-portrait')}<span>${esc(label)}</span></button>`;
  // Слоты магий берутся из игры (Hero.spellSlots): сколько на старте и на каких цветах добавляются.
  const slotInfo = () => { const steps = []; for (let t = 2; t <= 10; t++) if (Hero.spellSlots(t * 10 - 9) > Hero.spellSlots(t * 10 - 19)) steps.push(t); return { base: Hero.spellSlots(1), steps: steps.join(', ') }; };
  const tierNames = () => (typeof Tiers !== 'undefined' ? Tiers.LIST.map((t) => t.name) : []);

  // Учебные поля — копии, которые никогда не меняют игру или сохранение.
  const battleSamples = () => {
    const e = typeof Engine !== 'undefined' ? Engine : require('./engine.js');
    const initial = Array.from('100100123021013103021301331022320110', Number);
    return [[2,3], [9,10], [3,9], [4,10]].map(([a,b]) => {
      const before = initial.slice();
      const after = before.slice();
      [after[a],after[b]] = [after[b],after[a]];
      const bonus = Array.from(e.bonusMap(after));
      const cleared = after.map((v,i) => bonus[i] ? -1 : v);
      const fallen = cleared.slice(), values = fallen.map(v => v < 0 ? 0 : 1);
      e.gravity(fallen,values);
      const shifted = fallen.slice();
      e.shiftRight(shifted,values);
      return {before,after,bonus,cleared,fallen,shifted,next:e.bonusMap(shifted),a,b};
    });
  };
  const diagram = (title, body, note = '') => '<figure class="wk-diagram"><figcaption><b>' + esc(title) + '</b></figcaption>' + body + (note ? '<p class="wk-diagram-note">' + esc(note) + '</p>' : '') + '</figure>';
  const board = (cells, label, { mark = [], swap = [], reject = false } = {}) => {
    const types = ['sapphire','ruby','emerald','onyx'];
    return '<div class="wk-diagram-stage"><span class="wk-diagram-label">' + esc(label) + '</span><div class="wk-diagram-board" aria-hidden="true">' + cells.map((v,i) =>
      '<span class="wk-diagram-cell' + (mark.includes(i) ? ' wk-diagram-match' : '') + (swap.includes(i) ? ' wk-diagram-selected' : '') + (reject && swap.includes(i) ? ' wk-diagram-reject' : '') + '">' + (v < 0 ? '' : GEM_SVG[types[v]]) + (swap.includes(i) ? '<small>' + (swap.indexOf(i)+1) + '</small>' : '') + '</span>'
    ).join('') + '</div></div>';
  };
  const sequence = (...stages) => '<div class="wk-diagram-sequence" data-stages="' + stages.length + '">' + stages.map((s,i) => (i ? '<span class="wk-diagram-arrow" aria-hidden="true">→</span>' : '') + s).join('') + '</div>';
  const matched = bonus => Array.from(bonus || [], (v,i) => v ? i : -1).filter(i => i >= 0);
  const battleExample = () => {
    const [three,four,five,cascade] = battleSamples();
    const e = typeof Engine !== 'undefined' ? Engine : require('./engine.js');
    const line = (n) => '<div class="wk-diagram-line"><span>' + n + '</span><span class="wk-diagram-line-gems" aria-hidden="true">' + GEM_SVG.ruby.repeat(n) + '</span><strong>×' + e.bonusFor(n) + '</strong><span>' + esc(n >= 4 ? _t("Дополнительный ход!") : _t("Обычный ход")) + '</span></div>';
    return diagram(_t("Соседние клетки"), '<div class="wk-diagram-sequence wk-diagram-compare">' +
      board(three.before,_t("Можно поменять местами"),{swap:[three.a,three.b]}) +
      board(three.before,_t("Нет линии — ход недопустим"),{swap:[0,1],reject:true}) +
      board(three.before,_t("По диагонали нельзя"),{swap:[0,7],reject:true}) + '</div>',
      _t("Обмен возможен по горизонтали или вертикали, только если после него образуется линия."))
    + diagram(_t("Три камня в ряд"), sequence(board(three.before,_t("До обмена"),{swap:[three.a,three.b]}),board(three.after,_t("После обмена"),{mark:matched(three.bonus)})),_t("Собранная линия исчезает."))
    + diagram(_t("4 камня в ряд"), sequence(board(four.before,_t("До обмена"),{swap:[four.a,four.b]}),board(four.after,_t("После обмена"),{mark:matched(four.bonus)})),_t("Дополнительный ход!"))
    + diagram(_t("Пять камней в ряд"), sequence(board(five.before,_t("До обмена"),{swap:[five.a,five.b]}),board(five.after,_t("После обмена"),{mark:matched(five.bonus)})),_t("Длинная линия увеличивает сбор камней."))
    + diagram(_t("Множители длины линии"), '<div class="wk-diagram-lines">' + [3,4,5,6].map(line).join('') + '</div>',_t("Множитель применяется к номиналам собранных камней."))
    + diagram(_t("Каскад: камни падают и смещаются"), sequence(
      board(cascade.after,_t("Первая линия"),{mark:matched(cascade.bonus)}),
      board(cascade.cleared,_t("Линия исчезла")),
      board(cascade.fallen,_t("Падение вниз")),
      board(cascade.shifted,_t("Сдвиг вправо и новая линия"),{mark:matched(cascade.next)})
    ),_t("Новая линия собирается автоматически: это каскад. Новые совпадения снова разбираются по тем же правилам."));
  };

  // Схемы пользуются теми же иллюстрациями и функциями расчёта, что и бой.
  const tile = (art, title, detail, value = '') => '<div class="wk-diagram-tile">' + art + '<b>' + esc(title) + '</b>' + (value ? '<strong>' + esc(value) + '</strong>' : '') + '<span>' + esc(detail) + '</span></div>';
  const tiles = (...items) => '<div class="wk-diagram-tiles">' + items.join('') + '</div>';
  const statArt = key => img('ui/stat-' + key, 'wk-diagram-icon');
  const spellArt = key => img('spells/' + key, 'wk-diagram-icon');
  const statTile = (key, text, value = '') => tile(statArt(key),Gear.STAT_NAMES[key],text,value);
  const combatExample = () => {
    const c = typeof Combat !== 'undefined' ? Combat : require('./combat.js');
    const gems = [1,3,5], power = 4, armor = 3;
    const sum = gems.reduce((a,b) => a+b,0), pre = sum + power;
    return {gems,power,armor,sum,pre,normal:c.mitigate(pre,armor),critical:c.mitigate(pre*2,armor),floor:c.mitigate(pre,100)};
  };
  const fieldDiagrams = () => {
    const ex = combatExample();
    const gem = (key,label,detail) => tile(GEM_SVG[key],label,detail);
    return diagram(_t("Четыре вида камней"),tiles(
      gem('sapphire',_t("Сапфир"),_t("Запас магии")),
      gem('ruby',_t("Рубин"),_t("Запас магии")),
      gem('emerald',_t("Изумруд"),_t("Запас магии")),
      gem('onyx',_t("Обсидиан"),_t("Обычный урон"))
    ),_t("В режиме Магии все четыре вида камней наносят урон."))
    + diagram(_t("Пример расчёта обычного удара"),
      '<div class="wk-diagram-equation">' + ex.gems.map(n => '<span class="wk-diagram-value-gem">' + GEM_SVG.onyx + '<b>×' + n + '</b></span>').join('<i>+</i>') +
      '<i>=</i><strong>' + ex.sum + '</strong></div>' +
      '<div class="wk-diagram-equation"><strong>' + ex.sum + '</strong><i>+</i>' + tile(statArt('power'),_t("Сила"),'', String(ex.power)) + '<i>−</i>' + tile(statArt('defense'),_t("Броня"),'', String(ex.armor)) + '<i>=</i>' + tile(statArt('health'),_t("Потеря здоровья"),'', String(ex.normal)) + '</div>',
      _t("Сумма номиналов {0} + Сила {1} − Броня {2} = {3}. Пример без других усилений и случайных эффектов.",[ex.sum,ex.power,ex.armor,ex.normal]))
    + diagram(_t("Броня, блок, рикошет и ярость"),tiles(
      statTile('defense',_t("После брони"),String(ex.normal)),
      statTile('block',_t("Цель не теряет здоровье"),'0'),
      statTile('ricochet',_t("Урон получает нападающий"),String(ex.normal)),
      statTile('fury',_t("Удвоение до вычета брони"),String(ex.critical))
    ),_t("Блок и Рикошет проверяются независимо. Броня сама по себе не может полностью погасить ненулевой удар."));
  };
  const magicDiagrams = () => {
    const cost = Combat.spellCost({buffs:[],soloSupportCosts:true},'heal');
    return diagram(_t("Как оплачивается заклинание"), '<div class="wk-diagram-equation">' +
      ['sapphire','ruby','emerald'].map(key => '<span class="wk-diagram-value-gem">' + GEM_SVG[key] + '<b>' + cost + '</b></span>').join('<i>+</i>') +
      '<i>→</i>' + tile(spellArt('heal'),MAGICS.heal.name,_t("Пример одиночного боя без изменения цены")) + '</div>',
      _t("Нужно не меньше {0} камней каждого из трёх цветов. При применении из каждого запаса вычитается {0}.",[cost]))
    + diagram(_t("Каскады обсидиана после заклинания"),tiles(...[3,4,5,6].map(n=>tile('',String(n),`${MAGICS.fire.name} ×${Balance.magic.cross.cascadeByLine[n-3]}`,`${MAGICS.square.name} ×${Balance.magic.square.cascadeByLine[n-3]}`))),_t("Дополнительный множитель действует только на волны этого заклинания. Тройка не получает усиления; обычный бонус длины линии сохраняется."))
    + diagram(_t("Открытие слотов заклинаний"),tiles(...Array.from({length:10},(_,i)=>{
      const level=i*10+1;
      return tile('',_t("Уровень {0}",[level]),tierNames()[i],String(Hero.spellSlots(level)));
    })),_t("Число показывает доступные слоты. Удар и приём народа занимать слот не должны."));
  };
  const statDiagram = () => diagram(_t("Атлас характеристик"),tiles(
    statTile('power',_t("Усиливает обычный удар")),
    statTile('health',_t("Максимум здоровья")),
    statTile('defense',_t("Снижает получаемый удар")),
    ...[
      ['initiative',_t("Первый ход")],['ricochet',_t("Отражение удара")],['block',_t("Отмена урона цели")],
      ['fury',_t("Двойной удар")],['cunning',_t("Перехват магических камней")],['venom',_t("Урон от яда")],
      ['leech',_t("Шанс восстановить здоровье")],['leechPower',_t("Доля урона для восстановления")]
    ].map(([key,label])=>statTile(key,label,_t("До {0}%",[Gear.CAPS[key]])))
  ),_t("Показаны базовые пределы характеристик экипировки; временные эффекты рассчитываются отдельно."));
  const effectDiagrams = () => diagram(_t("Эффекты существ"),tiles(
    tile(spellArt('mob-stun'),_t("Оглушение"),_t("Пропуск хода; Блок может защитить.")),
    tile(spellArt('mob-toxin'),_t("Отрава"),_t("Здоровье уменьшается несколько ходов; Броня не защищает."),_t("Ходов: {0}",[Balance.abilities.toxin.turns])),
    tile(spellArt('mob-ward'),_t("Щит"),_t("Принимает урон вместо здоровья."),pct(Balance.abilities.ward.pct)+'%')
  )) + diagram(_t("Подготовительные заклинания"),tiles(...['mirror','sacrifice','fury','temper'].map(key=>tile(spellArt(key),MAGICS[key].name,MAGICS[key].tip))));

  // Атлас развития: цвета, пороги и бонусы берём из актуальных игровых данных.
  const journeySteps = () => Tiers.LIST.map(t => ({
    id:t.id, name:t.name, color:t.color, edge:t.edge,
    from:Tiers.firstLevel(t.id)
  })).map((t,i,all) => ({...t,to:i===all.length-1 ? Hero.MAX_LEVEL : all[i+1].from-1}));
  const journeyDiagram = () => diagram(_t("Путь героя"),'<div class="wk-journey-cover">' +
      '<div class="wk-journey-cover-copy"><strong>'+esc(_t("От первого шага до легенды"))+'</strong><span>'+esc(_t("{0} уровней · {1} цветов",[Hero.MAX_LEVEL,Tiers.LIST.length]))+'</span></div></div>' +
    '<ol class="wk-journey">' + journeySteps().map(t=>'<li class="wk-journey-step" style="--wk-tier:'+t.color+';--wk-edge:'+t.edge+'"><span class="wk-journey-gem" aria-hidden="true"></span><div><b>'+esc(t.name)+'</b><span>'+esc(_t("Уровни {0}–{1}",[t.from,t.to]))+'</span></div><strong>'+t.to+'</strong></li>').join('')+'</ol>',
    _t("Каждые десять уровней — новый цвет. Сила героя растёт и внутри цвета."));
  const talentsDiagram = () => {
    const points=Talents.pointsFor(Hero.MAX_LEVEL);
    return diagram(_t("Три ветви талантов"),'<div class="wk-talent-crown">'+img('ui/medal-tactician','wk-diagram-icon')+
      '<strong>'+esc(_t("Очко таланта за каждые {0} уровней",[Talents.EVERY]))+'</strong><span>'+esc(_t("На максимальном уровне: {0} очков",[points]))+'</span></div>'+
      '<div class="wk-talent-tree">'+Talents.TREE.map(b=>'<section class="wk-talent-branch" data-branch="'+b.id+'"><h4>'+esc(b.name)+'</h4>'+b.list.map(id=>'<div class="wk-talent-node">'+statArt(id)+'<b>'+esc(Talents.NAMES[id])+'</b><span>'+esc(_t("+{0} за ступень",[Talents.PER[id]]))+'</span><div class="wk-talent-pips" aria-hidden="true">'+Array.from({length:Talents.RANK_MAX},()=>'<i></i>').join('')+'</div></div>').join('')+'</section>').join('')+'</div>',
      _t("Это три направления выбора, а не обязательная цепочка. Очки можно распределять между любыми талантами."));
  };
  const medalDiagrams = () => {
    const medalArt = {kill:'medal-elite',streak:'medal-lines',strike:'medal-strike',shot:'medal-shot',style:'medal-tactician',world:'medal-visit',secret:'medal-caches',daily:'medal-daily',elixir:'medal-alchemist'};
    const groups=Medals.GROUP_ORDER.map(key=>({key,group:Medals.GROUPS[key],perk:Medals.PERKS[key]}));
    return diagram(_t("Лестница доблести"),'<div class="wk-medal-ladder">'+Tiers.LIST.map((t,i)=>'<div class="wk-medal-step" style="--wk-tier:'+t.edge+'"><span class="wk-medal-seal" aria-hidden="true">'+(i+1)+'</span><b>'+esc(t.name)+'</b><span>'+esc(_t("Обычное существо: {0}",[Medals.RANK_WINS_COMMON[i]]))+'</span><span>'+esc(_t("Босс: {0}",[Medals.RANK_WINS_BOSS[i]]))+'</span></div>').join('')+'</div>',
      _t("Числа показывают необходимое количество побед для ступени. Пороги боссов и обычных существ различаются."))
    + diagram(_t("Зал наград"),'<div class="wk-medal-gallery">'+groups.map(({key,group,perk})=>'<div class="wk-medal-card"><div class="wk-medal-niche">'+img('ui/'+medalArt[key],'wk-medal-art')+'</div><b>'+esc(group.name)+'</b><span>'+esc(_t("Наград: {0}",[group.ids().length]))+'</span><div class="wk-medal-bonuses">'+Object.entries(group.bonus).map(([id,n])=>'<span title="'+esc(Gear.STAT_NAMES[id]).replace(/"/g,'&quot;')+'">'+statArt(id)+'+'+n+(Gear.CAPS[id]?'%':'')+'</span>').join('')+'</div>'+(perk?'<strong>'+esc(perk.name)+'</strong><small>'+esc(perk.desc)+'</small>':'')+'</div>').join('')+'</div>',
      _t("Полный набор медалей даёт бонус и реликвию; некоторые наборы открывают особое умение."))
    + diagram(_t("Рождение легенды"),'<div class="wk-legend-story">'+
      tile(img('ui/medal-visit','wk-diagram-icon'),_t("Достижение"),_t("Победы и исследование"))+
      '<i aria-hidden="true">→</i>'+tile(img('ui/medal-tactician','wk-diagram-icon'),_t("Награда"),_t("Медали и постоянные бонусы"))+
      '<i aria-hidden="true">→</i>'+tile(img('heroes/legend-human-m','wk-legend-portrait'),_t("Легенда героя"),_t("История ваших приключений"))+'</div>');
  };
  const peoplesDiagram = () => diagram(_t("Народы и их боевой почерк"),'<div class="wk-people-gallery">'+Factions.ORDER.map(id=>{
    const f=Factions.LIST[id], gender=id==='elf'?'f':'m';
    return '<article class="wk-people-card" style="--wk-faction:'+f.color+'"><div class="wk-people-portrait">'+img('heroes/legend-'+id+'-'+gender,'wk-people-art')+img('ui/emblem-'+id,'wk-people-emblem')+'</div>'+
      '<div class="wk-people-copy"><h4>'+esc(f.name)+'</h4><span>'+esc(f.people)+'</span><div class="wk-people-power">'+GEM_SVG[f.gem]+spellArt('ability-'+Factions.abilityFor(f).id)+'<b>'+esc(Factions.abilityFor(f).name)+'</b></div><p>'+esc(Factions.abilityFor(f).desc)+'</p><p>'+esc(f.perkText)+'</p></div></article>';
  }).join('')+'</div>',_t("Родной цвет заряжает способность народа. Все народы могут пользоваться остальными заклинаниями."));

  // Атлас мастерских: только игровые предметы, рецепты и актуальные характеристики.
  const itemArt = id => img('items/'+id,'wk-workshop-icon');
  const workArt = id => img('ui/'+id,'wk-workshop-icon');
  const resArt = id => img('resources/'+id,'wk-workshop-icon');
  const bonusText = stats => Object.entries(stats || {}).filter(([,v])=>v>0).map(([k,v])=>'<span class="wk-workshop-bonus">'+statArt(k)+'<span>'+esc(Gear.STAT_NAMES[k]||k)+' +'+v+(Gear.CAPS[k]?'%':'')+'</span></span>').join('');
  const slotExample = {main:'crown-sword',off:'crown-shield',head:'crown-head',shoulders:'crown-shoulders',chest:'crown-chest',arms:'guard-arms',gloves:'crown-gloves',legs:'guard-legs',amulet:'crown-amulet',bag:'bag-satchel',leash:'leash-rope',compass:'compass-brass',ranged:'archer-bow',belt:'crown-belt'};
  const equipmentDiagram = () => {
    const slot = key => '<div class="wk-equip-slot">'+itemArt(slotExample[key])+'<b>'+esc(Gear.SLOT_NAMES[key])+'</b></div>';
    return diagram(_t("Анатомия экипировки"),'<div class="wk-equip-layout"><div class="wk-equip-side">'+Gear.SLOTS.slice(0,7).map(slot).join('')+'</div>'+
      '<div class="wk-equip-hero">'+img('heroes/human-m-body-3','wk-equip-portrait')+'<span>'+esc(_t("Пример экипированного героя"))+'</span></div><div class="wk-equip-side">'+Gear.SLOTS.slice(7).map(slot).join('')+'</div></div>',
      _t("Иллюстрации показывают назначение ячеек, а не обязательный набор вещей. Двуручное оружие занимает обе руки."));
  };
  const setDiagram = () => {
    const id='crown', set=Gear.SETS[id], w=Gear.SET_WINDOWS[id], items=Gear.ITEMS.filter(it=>it.set===id);
    return diagram(_t("Как растёт сила комплекта"),'<div class="wk-workshop-banner wk-workshop-armory"><div><b>'+esc(set.name)+'</b><span>'+esc(_t("Окно силы: {0}–{1} цвет",[w[0],w[1]]))+'</span></div></div>'+
      '<div class="wk-set-treasury">'+items.map(it=>'<div>'+itemArt(it.id)+'<b>'+esc(it.name)+'</b></div>').join('')+'</div>'+
      '<div class="wk-set-ladder">'+Object.entries(set.bonuses).map(([n,stats])=>'<div class="wk-set-step"><strong>'+n+'</strong><span>'+bonusText(stats)+'</span></div>').join('')+'</div>',
      _t("На примере Короны: при достижении очередного числа надетых частей активируется дополнительная ступень. Предыдущие бонусы сохраняются."));
  };
  const forgeDiagrams = () => {
    const id='crown-sword',tier=1,base=Gear.item({id,tier}),max=Gear.durMax(tier);
    return diagram(_t("Лестница закалки"),'<div class="wk-workshop-banner wk-workshop-forge"><div>'+itemArt(id)+'<b>'+esc(base.name)+'</b></div></div>'+
      '<div class="wk-temper-ladder">'+Array.from({length:Gear.TEMPER_MAX+1},(_,plus)=>{const it=Gear.item({id,tier,plus});return '<div class="wk-temper-step"><strong>+'+plus+'</strong>'+bonusText(it.stats)+'</div>';}).join('')+'</div>',
      _t("Закалка усиливает характеристики вещи. Цвет предмета при этом не меняется."))
    + diagram(_t("Износ и ремонт"),'<div class="wk-durability">'+[max,Math.ceil(max/2),0,max].map((value,i)=>'<div class="wk-dur-stage">'+itemArt(id)+'<b>'+esc([_t("Новая вещь"),_t("Изношенная"),_t("Сломанная"),_t("После ремонта")][i])+'</b><div class="wk-dur-bar"><i style="width:'+Math.round(100*value/max)+'%"></i></div><span>'+value+' / '+max+'</span></div>').join('')+'</div>',
      _t("В боях прочность уменьшается. В Кузнице можно восстановить её за монеты."));
  };
  const craftDiagram = () => {
    const id='crown-sword', tier=1, recipe=Forge.recipe(id,tier), item=Gear.item({id,tier});
    if(!recipe.ok) return '';
    return diagram(_t("Рецепт по шагам"),'<div class="wk-workshop-banner wk-workshop-forge"><div><b>'+esc(item.name)+'</b><span>'+esc(Tiers.get(tier).name)+'</span></div></div>'+
      '<div class="wk-recipe-materials">'+recipe.res.map(r=>'<div class="wk-recipe-part">'+resArt(r.kind)+'<b>'+esc(Bestiary.RESOURCES[r.kind].name)+'</b><strong>×'+r.n+'</strong></div>').join('')+
      '<div class="wk-recipe-part">'+workArt('coin-copper')+'<b>'+esc(_t("Монеты"))+'</b><strong>'+esc(Tiers.moneyText(recipe.coins))+'</strong></div></div>'+
      '<div class="wk-recipe-arrow" aria-hidden="true">↓</div><div class="wk-recipe-result">'+itemArt(id)+'<b>'+esc(item.name)+'</b></div>',
      _t("Показан реальный пример рецепта для первого цвета. В Кузнице материалы и цена меняются при выборе цвета и варианта рецепта."));
  };
  const runeDiagrams = () => diagram(_t("Атлас рун"),'<div class="wk-workshop-banner wk-workshop-artist"><div><b>'+esc(_t("Мастерская художника"))+'</b></div></div><div class="wk-rune-atlas">'+Runes.ORDER.map(id=>{
    const r=Runes.CATALOG[id];
    return '<div class="wk-rune-card" style="--wk-rune:'+r.color+'">'+img('runes/'+id,'wk-workshop-icon')+'<b>'+esc(r.name)+'</b><span>'+esc(Runes.descAt(id,3))+'</span></div>';
  }).join('')+'</div>',_t("Бонусы показаны для третьего цвета героя; старые руны можно обновлять."))
  + diagram(_t("Гнёзда рун и слияние"),'<div class="wk-rune-slots">'+Tiers.LIST.map(t=>'<div style="--wk-tier:'+t.edge+'"><b>'+esc(t.name)+'</b><span>'+Runes.socketsFor({tier:t.id})+'</span></div>').join('')+'</div>'+
    '<div class="wk-diagram-equation">'+img('runes/rune-might','wk-workshop-icon')+'<i>+</i>'+img('runes/rune-might','wk-workshop-icon')+'<i>→</i>'+img('runes/rune-might2','wk-workshop-icon')+'</div>',
    _t("Числа показывают доступные гнёзда. Две руны мощи сливаются в двойную для двуручного оружия."));
  const gemDiagrams = () => diagram(_t("Самоцветы стражей"),'<div class="wk-workshop-banner wk-workshop-jeweler"><div><b>'+esc(_t("Ювелирная лавка"))+'</b></div></div><div class="wk-gem-atlas">'+Array.from({length:Stones.COLORS},(_,i)=>{
    const c=i+1;
    return '<div class="wk-gem-card" style="--wk-gem:'+Stones.HEX[i]+'">'+itemArt('stone-'+c)+'<b>'+esc(Stones.name(c))+'</b><span>'+esc(_t("Инкрустация"))+'</span>'+bonusText(Stones.gemBonus(c))+'</div>';
  }).join('')+'</div>',_t("Каждый камень даёт свой бонус при инкрустации. Огранка — другой способ улучшения."))
  + diagram(_t("Огранка, гнёзда и печати"),'<div class="wk-gem-paths">'+
    '<div>'+tile(itemArt('stone-1'),_t("Огранка"),_t("Один камень расходуется на грань вещи."),_t("+{0} Сила",[Stones.cutBonus(1).power]))+'</div>'+
    '<div>'+tile(workArt('punch'),_t("Пробойник"),_t("Открывает гнездо; камень фиксируется смолой."),_t("До {0} гнёзд",[Stones.MAX_HOLES]))+'</div>'+
    '<div>'+tile(itemArt('seal-stone'),_t("Печать стража"),_t("Возвращает на ранее достигнутый этаж стража."),_t("{0} камня одного цвета",[Stones.SEAL_COST]))+'</div></div>'+
    '<div class="wk-diagram-equation">'+itemArt('stone-1')+'<i>+</i>'+resArt('resin')+'<i>→</i>'+itemArt('crown-head')+'</div>',
    _t("Огранка и инкрустация действуют одновременно. Камень из гнезда можно извлечь, а новая огранка заменяет старую. Третье гнездо открывается особой заслугой. Огранка пояса увеличивает запас стрелок."));

  const mapArt = id => img('map/'+id,'wk-workshop-icon');
  const beastArt = id => img('monsters/'+id,'wk-world-beast');
  const worldTile = (art,title,detail,extra='') => '<div class="wk-world-card">'+art+'<b>'+esc(title)+'</b><span>'+esc(detail)+'</span>'+(extra?'<strong>'+esc(extra)+'</strong>':'')+'</div>';
  const worldGrid = items => '<div class="wk-world-grid">'+items.join('')+'</div>';
  const mapPlate = () => {
    // Учебный фрагмент — не карта конкретного сохранения. Геометрию берём из HexMap.
    const cells=[], size=30, route=[[-2,0],[-1,0],[0,0],[1,0],[1,-1]], types=['meadow','forest','hills','swamp','water','village','fog'];
    for(let q=-2;q<=2;q++)for(let r=-2;r<=2;r++)if(Math.abs(q+r)<=2){
      const d=HexMap.dist({q,r},{q:0,r:0}), path=route.some(([a,b])=>a===q&&b===r);
      const type=q===-2&&r===0?'village':path?'meadow':d===2&&q>=0?'fog':types[Math.abs(q*7+r*3)%5];
      const p=HexMap.toPixel(q,r,size);cells.push({x:p.x+170,y:p.y+126,type,q,r});
    }
    const polygon=(x,y)=>Array.from({length:6},(_,i)=>{const a=(i*60-90)*Math.PI/180;return (x+size*Math.cos(a)).toFixed(2)+','+(y+size*Math.sin(a)).toFixed(2);}).join(' ');
    const texture=t=>hasArt('map/tex-'+t)?'<image href="'+Art.url('map/tex-'+t)+'" width="1" height="1" preserveAspectRatio="xMidYMid slice"/>':'';
    const fill={meadow:'#596648',forest:'#3e5138',hills:'#8d7861',swamp:'#53573a',water:'#315c70',village:'#9c805a',fog:'#23232b'};
    const defs=types.map(t=>'<pattern id="wk-map-'+t+'" patternContentUnits="objectBoundingBox" width="1" height="1"><rect width="1" height="1" fill="'+fill[t]+'"/>'+texture(t)+'</pattern>').join('');
    const point=(q,r)=>cells.find(c=>c.q===q&&c.r===r);
    const trail=route.map(([q,r])=>{const c=point(q,r);return c.x+','+c.y;}).join(' ');
    const marker=(id,q,r)=>{const c=point(q,r);return hasArt('map/'+id)?'<image href="'+Art.url('map/'+id)+'" x="'+(c.x-20)+'" y="'+(c.y-20)+'" width="40" height="40"/>':'';};
    return '<svg class="wk-map-plate" viewBox="0 0 340 252" role="img" aria-label="'+esc(_t("Учебный фрагмент карты")).replace(/"/g,'&quot;')+'"><defs>'+defs+'</defs>'+cells.map(c=>'<polygon points="'+polygon(c.x,c.y)+'" fill="url(#wk-map-'+c.type+')" stroke="#bc9a5b" stroke-width=".8"/>').join('')+'<polyline points="'+trail+'" fill="none" stroke="#f1d58b" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 5"/>'+marker('hall',-2,0)+marker('hero-human-m',0,0)+marker('ev-cache',1,-1)+'</svg>';
  };
  const zoneDiagrams = () => diagram(_t("Атлас цветных земель"),'<div class="wk-journey-cover"><div class="wk-journey-cover-copy"><strong>'+esc(_t("За пределами деревни"))+'</strong></div></div>'+
    '<div class="wk-zone-bands">'+Tiers.LIST.map(t=>'<div style="--wk-zone:'+t.edge+'"><i></i><b>'+esc(t.name)+'</b><span>'+esc(_t("Цвет {0}",[t.id]))+'</span></div>').join('')+'</div>',
    _t("Чем дальше от деревни, тем опаснее существа. Цвет задаёт диапазон их уровней."))
    + diagram(_t("Как читать карту"),mapPlate()+worldGrid([
      worldTile(mapArt('hall'),_t("Деревня"),_t("Безопасная отправная точка")),
      worldTile(mapArt('hero-human-m'),_t("Герой"),_t("Открывает соседние клетки")),
      worldTile(mapArt('ev-cache'),_t("Тайник"),_t("Цель на открытой карте"))
    ]),_t("Пунктир — пример маршрута. Тёмные клетки показывают туман войны. Схема не раскрывает координаты настоящего мира."))
    + diagram(_t("Хозяева цветных земель"),worldGrid(Object.entries(HexMap.ZONES).map(([id,z])=>{
      const boss=World.ZONE_BOSSES[id];
      return worldTile(img('ui/zone-'+id,'wk-world-beast'),boss.title,boss.where,Tiers.get(z.tier).name);
    })),_t("Хозяева зон отличаются от сюжетных стражей осколков."));
  const dungeonDiagrams = () => {
    const floors=[1,3,4,5,7,8,10,15];
    return diagram(_t("Спуск в подземелье"),'<div class="wk-workshop-banner wk-dungeon-banner"><div><b>'+esc(_t("За каменными вратами"))+'</b></div></div><div class="wk-depth-ladder">'+floors.map(f=>{
      const t=Tiers.get(HexMap.towerTier(f)),guard=Stones.guardColor(f);
      return '<div class="wk-depth-step" style="--wk-zone:'+t.edge+'"><strong>'+esc(_t("Этаж {0}",[f]))+'</strong>'+mapArt(guard?'guardian-stone':'tower-stairs')+'<b>'+esc(t.name)+'</b><span>'+esc(guard?_t("Страж: {0}",[Stones.name(guard)]):_t("Ищите лестницу"))+'</span><small>×'+HexMap.towerDepth(f).toFixed(1)+'</small></div>';
    }).join('')+'</div>',_t("Множитель показывает рост здоровья и урона существ от глубины. Каждый пятый этаж охраняется стражем."))
    + diagram(_t("Минералы глубин"),worldGrid([3,7,8].map(f=>worldTile(mapArt('tower-stairs'),_t("Этаж {0}",[f]),Tiers.get(HexMap.towerTier(f)).name)))+
      '<div class="wk-depth-minerals">'+Bestiary.DEEP_RESOURCES.map(k=>'<div>'+resArt(k)+'<span>'+esc(Bestiary.RESOURCES[k].name)+'</span></div>').join('')+'</div>',_t("На этих этажах гарантированно можно добыть все восемь видов минералов соответствующего цвета."))
    + diagram(_t("Скорпионы и самоцветы"),worldGrid([1,5,10].map(c=>worldTile(beastArt('scorp'+c)+itemArt('stone-'+c),Stones.name(c),_t("Самоцвет своего цвета"))))+
      '<div class="wk-depth-chances">'+[1,10,30,71].map(f=>'<div><b>'+esc(_t("Этаж {0}",[f]))+'</b><strong>'+Number((Stones.scorpChance(f)*100).toFixed(2))+'%</strong></div>').join('')+'</div>',_t("Скорпион может появиться на этаже; показан шанс выпадения самоцвета после победы."))
    + diagram(_t("Печати и награды глубины"),'<div class="wk-depth-seals">'+[1,3,6,10].map(c=>worldTile(itemArt('stone-'+c)+itemArt('seal-stone'),Stones.name(c),_t("Этаж {0}",[Stones.sealFloor(c)]))).join('')+'</div>'+
      '<div class="wk-depth-treasury">'+[10,15,20,25,30].map((f,i)=>worldTile(itemArt(['legend-blade','legend-crown','legend-robe','legend-gloves','legend-amulet'][i]),_t("Этаж {0}",[f]),_t("Награда за рекорд"))).join('')+'</div>',_t("Печать возвращает на уже достигнутый этаж. Награды Легенды Подземелий доступны с восьмого цвета героя."));
  };
  const compassDiagram = () => diagram(_t("Путеводитель странника"),worldGrid([
    worldTile(itemArt('arrow-home'),Compass.NAME.home(),_t("Возврат к Ратуше")),
    worldTile(itemArt('arrow-mark'),Compass.NAME.mark(),_t("Перенос к выбранной метке")),
    worldTile(itemArt('travel-diary'),_t("Путевой дневник"),_t("Позволяет назвать метки"))
  ])+'<div class="wk-rune-slots">'+[1,3,5,7,10].map(t=>'<div style="--wk-tier:'+Tiers.get(t).edge+'"><b>'+esc(Tiers.get(t).name)+'</b><span>'+Compass.cap(t)+'</span></div>').join('')+'</div>',_t("Числа показывают базовую вместимость каждого вида стрелок для пояса соответствующего цвета."));
  const storyDiagram = () => '<details class="wk-story-spoilers"><summary>'+esc(_t("Показать стражей и финал сюжета"))+'</summary>'+diagram(_t("Осколки Великого Сердца"),'<div class="wk-story-gallery">'+Story.CHAPTERS.map((ch,i)=>'<div class="wk-story-card" style="--wk-zone:'+Tiers.get(ch.tier).edge+'">'+beastArt(ch.species)+'<div>'+img('ui/shard-'+(i+1),'wk-workshop-icon')+'<b>'+esc(ch.title)+'</b><span>'+esc(ch.where)+'</span></div></div>').join('')+'</div>',_t("Каждый страж отдаёт осколок один раз. Четыре осколка пробуждают последнего стража."))+'</details>';
  const huntDiagrams = () => diagram(_t("Редкие обитатели мира"),worldGrid(RareHunt.SPECIES.map(id=>worldTile(beastArt(id),Bestiary.MONSTERS[id].name,_t("Редкий зверь")))),
    _t("Цикл охоты: {0} дней, зверь остаётся на карте {1} дней.",[RareHunt.CYCLE,RareHunt.STAY]))
    + diagram(_t("Круг недельных событий"),worldGrid(Events.LIST.map(e=>worldTile(img('ui/'+({hunt:'medal-arena',games:'medal-lines',travel:'medal-visit',craft:'medal-craft'}[e.id]),'wk-workshop-icon'),e.name(),e.desc()))),_t("События сменяются по понедельникам."))
    + diagram(_t("Оборона деревни"),'<div class="wk-workshop-banner wk-siege-banner"><div><b>'+esc(_t("У ворот деревни"))+'</b></div></div>'+worldGrid([
      worldTile(mapArt('gate-tower'),_t("Башни"),_t("Ослабляют нападающих")),
      worldTile(mapArt('fence-side'),_t("Забор"),_t("Удерживает осаду и защищает добычу")),
      worldTile(mapArt('guardhouse'),_t("Стража"),_t("Может отбить набег за плату"))
    ])+'<div class="wk-depth-chances">'+[0,Siege.HALL_MAX].map(l=>'<div><b>'+esc(_t("Ратуша: {0}",[l]))+'</b><strong>'+Siege.defense(l).minutes+' '+esc(_t("мин"))+'</strong><span>'+esc(_t("Потери добычи: {0}%",[pct(Siege.defense(l).theft)]))+'</span></div>').join('')+'</div>',_t("Если осада истекла, можно вернуть украденную добычу, победив похитителей."));

  const villageIds=['hall','forge','shop','home','library','tavern','mill','kennel','bank','mail','artistWorkshop','jeweler'];
  const villagePlate = () => {
    const pts=villageIds.map(id=>{
      const cells=HexMap.BUILDINGS[id].cells,q=cells.reduce((s,c)=>s+c[0],0)/cells.length,r=cells.reduce((s,c)=>s+c[1],0)/cells.length;
      const p=HexMap.toPixel(q,r,16);return {id,x:p.x+245,y:p.y+214};
    });
    return '<svg class="wk-village-plate" viewBox="0 0 490 428" role="img" aria-label="'+esc(_t("Схема деревни"))+'"><ellipse cx="245" cy="214" rx="217" ry="192" fill="#27251e88" stroke="#b79a5c" stroke-dasharray="4 7"/>'+
      '<path d="M28 214H462" stroke="#e4c78a55" stroke-width="12" stroke-linecap="round"/>'+pts.map((p,i)=>'<g><circle cx="'+p.x+'" cy="'+p.y+'" r="21" fill="#21171ecc" stroke="#bfa26a"/>'+
      (hasArt('map/'+p.id)?'<image href="'+Art.url('map/'+p.id)+'" x="'+(p.x-27)+'" y="'+(p.y-27)+'" width="54" height="54"/>':'')+
      '<circle cx="'+(p.x+20)+'" cy="'+(p.y+20)+'" r="10" fill="#d7b771" stroke="#302315"/><text x="'+(p.x+20)+'" y="'+(p.y+23.5)+'" text-anchor="middle" font-size="9" font-weight="700" fill="#241a14">'+(i+1)+'</text></g>').join('')+'</svg>';
  };
  const buildingDiagrams = () => diagram(_t("Сердце деревни"),'<div class="wk-workshop-banner wk-siege-banner"><div><b>'+esc(_t("Путеводитель по поселению"))+'</b></div></div>'+villagePlate()+
    '<div class="wk-village-index">'+villageIds.map((id,i)=>'<div><strong>'+(i+1)+'</strong>'+mapArt(id)+'<span>'+esc(HexMap.BUILDINGS[id].name)+'</span></div>').join('')+'</div>',
    _t("Расположение основных зданий показано по игровым координатам; это условная схема, не масштабная карта."))
    + diagram(_t("Когда открываются мастерские"),'<div class="wk-unlock-ladder">'+Object.entries(Unlocks.NEED).sort((a,b)=>a[1]-b[1]).map(([id,n])=>'<div class="wk-unlock-step"><strong>'+n+'</strong>'+mapArt(id)+'<div><b>'+esc(Unlocks.NAMES[id])+'</b><span>'+esc(_t("Побед: {0}",[n]))+(Unlocks.LEVEL_NEED[id]?' · '+esc(_t("Уровень {0}",[Unlocks.LEVEL_NEED[id]])):'')+'</span></div></div>').join('')+'</div>',_t("У Питомника есть дополнительное требование к уровню героя. Остальные здания без условий доступны сразу."));
  const villageDiagrams = () => diagram(_t("Развитие мастерских"),'<div class="wk-village-upgrades">'+Village.IDS.map(id=>'<div class="wk-village-upgrade">'+img('ui/bg-'+(id==='hall'?'village':id),'wk-village-scene')+'<div><b>'+esc(Village.INFO[id].name)+'</b><span>'+esc(_t("До уровня {0}",[Village.maxOf(id)]))+'</span><strong>'+esc(Village.INFO[id].perk(Village.maxOf(id)))+'</strong></div></div>').join('')+'</div>',
    _t("Показаны максимальные эффекты улучшений. Улучшения покупаются за монеты и остаются навсегда."))
    + diagram(_t("Ратуша и торговые ряды"),'<div class="wk-workshop-banner wk-workshop-market"><div>'+mapArt('hall')+'<b>'+esc(HexMap.BUILDINGS.hall.name)+'</b></div></div><div class="wk-hall-ladder">'+[0,1,3,5,10].map(n=>'<div><b>'+esc(_t("Уровень {0}",[n]))+'</b><strong>'+Village.lots(n)+'</strong><span>'+esc(_t("Лоты"))+'</span><span>'+esc(_t("Сбор: {0}%",[Village.feePct(n)]))+'</span></div>').join('')+'</div>',_t("Рост Ратуши увеличивает число торговых мест, снижает сбор и усиливает оборону деревни."));
  const economyDiagram = () => diagram(_t("Круговорот добычи"),'<div class="wk-economy-source">'+beastArt('wolf')+'<b>'+esc(_t("Победа и награда"))+'</b></div><div class="wk-economy-branches">'+
    '<div><div class="wk-economy-head">'+workArt('coin-gold')+'<b>'+esc(_t("Монеты"))+'</b></div><div class="wk-recipe-arrow">↓</div>'+worldGrid([
      worldTile(mapArt('shop'),_t("Лавка"),_t("Покупка вещей")),worldTile(mapArt('hall'),_t("Ратуша"),_t("Развитие зданий")),worldTile(mapArt('bank'),_t("Банк"),_t("Вклад"))
    ])+'</div><div><div class="wk-economy-head">'+resArt('ore')+'<b>'+esc(_t("Ресурсы"))+'</b></div><div class="wk-recipe-arrow">↓</div>'+worldGrid([
      worldTile(mapArt('forge'),_t("Кузница"),_t("Изготовление вещей")),worldTile(mapArt('alchemist'),_t("Алхимик"),_t("Расходники")),worldTile(mapArt('library'),_t("Библиотека"),_t("Свитки"))
    ])+'</div></div>',_t("Добыча становится снаряжением и расходниками для новых приключений."));
  const marketDiagrams = () => diagram(_t("Цена и время продажи"),'<div class="wk-workshop-banner wk-workshop-market"><div><b>'+esc(_t("Торговые ряды"))+'</b></div></div><div class="wk-market-table">'+[...Market.PRICE_STEPS,Market.NEVER].map(r=>{
      const fair=100,price=Math.round(fair*r),m=Market.meanMinutes(price,fair);
      return '<div><b>'+Math.round(r*100)+'%</b><span>'+esc(Tiers.moneyText(price))+'</span><i><em style="width:'+Math.min(100,(isFinite(m)?m:60)*100/60)+'%"></em></i><strong>'+esc(isFinite(m)?_t("В среднем {0} мин",[Math.round(m)]):_t("Не купят"))+'</strong></div>';
    }).join('')+'</div>',_t("Пример при справедливой цене 100 медных монет. Это среднее ожидание, не гарантированный срок. Сбор за место платится при выставлении."))
    + diagram(_t("Визиты странствующего торговца"),'<div class="wk-trader-intro">'+img('npc/trader-portrait','wk-world-beast')+'<div><b>'+esc(_t("Странствующий торговец"))+'</b><span>'+esc(_t("Визит раз в {0} дней",[Trader.CYCLE]))+'</span></div></div><div class="wk-trader-cycle">'+Array.from({length:Trader.CYCLE},(_,i)=>'<div class="'+(Trader.at(i*Trader.DAY,0).active?'wk-trader-present':'')+'"><b>'+(i+1)+'</b><span>'+esc(Trader.at(i*Trader.DAY,0).active?_t("Торговец"):_t("В пути"))+'</span></div>').join('')+'</div>',_t("Схема одного цикла, а не календарные даты. Редкие товары обмениваются на ресурсы."));
  const bankDiagram = () => diagram(_t("Как растёт вклад"),'<div class="wk-workshop-banner wk-bank-banner"><div>'+workArt('coin-gold')+'<b>'+esc(_t("Банк"))+'</b></div></div><div class="wk-bank-ladder">'+[0,1,5,10,Math.ceil(Bank.RATE_MAX/Bank.RATE_STEP)].map(n=>'<div><b>'+esc(_t("Дней подряд: {0}",[n]))+'</b><div class="wk-bank-bar"><i style="width:'+Math.round(100*Bank.rate(n)/Bank.RATE_MAX)+'%"></i></div><strong>'+Number((Bank.rate(n)*100).toFixed(1))+'%</strong></div>').join('')+'</div>',_t("Ставка за сутки зависит от серии заходов. После пропуска серия сбрасывается; предел вклада зависит от уровня героя."));
  const craftsDiagram = () => diagram(_t("Три промысла"),'<div class="wk-village-upgrades">'+Crafts.IDS.map(id=>'<div class="wk-village-upgrade">'+img('ui/bg-'+id,'wk-village-scene')+'<div><b>'+esc(Crafts.JOBS[id].name())+'</b><strong>'+esc(_t("{0} ч.",[Crafts.JOBS[id].hours]))+'</strong><span>'+esc(Crafts.JOBS[id].desc())+'</span></div></div>').join('')+'</div>',
    _t("Запустите дело за монеты, дождитесь завершения и заберите результат. Время идёт даже при закрытой игре."));
  const houseDiagram = () => diagram(_t("Уютный дом героя"),'<div class="wk-workshop-banner wk-workshop-armory"><div><b>'+esc(_t("Ваш дом"))+'</b></div></div><div class="wk-home-decor">'+Decor.SLOTS.map(s=>{
    const it=Decor.ITEMS.find(x=>x.slot===s);
    return worldTile(img('decor/'+it.id,'wk-world-beast'),Decor.SLOT_NAME[s](),it.name());
  }).join('')+'</div>',_t("Украшения не повышают характеристики — это возможность сделать дом своим и получить косметические титулы."));
  const residentsDiagram = () => diagram(_t("От поручения к награде"),'<div class="wk-trader-intro">'+img('npc/goblin-tavern-portrait','wk-world-beast')+'<div><b>'+esc(_t("Житель даёт поручение"))+'</b><span>'+esc(_t("Следующая цель"))+'</span></div></div>'+worldGrid([
    worldTile(mapArt('tavern'),_t("Взять задание"),_t("Поговорите с жителем")),
    worldTile(mapArt('hero-human-m'),_t("Выполнить цель"),_t("Следите за журналом заданий")),
    worldTile(workArt('coin-gold'),_t("Забрать награду"),_t("Вернитесь к выдавшему поручение"))
  ]),_t("Журнал подсказывает прогресс задания, а строка цели помогает найти нужное место или существо."));
  const dailyDiagram = () => diagram(_t("Лента ежедневных наград"),'<div class="wk-day-rewards">'+Streak.REWARDS.map((r,i)=>'<div class="wk-day-tile"><strong>'+esc(_t("День {0}",[i+1]))+'</strong>'+
    (r.coins?workArt('coin-gold')+'<span>'+esc(Tiers.moneyText(r.coins))+'</span>':'')+Object.entries(r.cons||{}).map(([id,n])=>itemArt(id)+'<span>×'+n+'</span>').join('')+'</div>').join('')+'</div>',
    _t("Лента продолжается после пропуска. За полную неделю подряд есть дополнительная награда."));


  // Атлас питомцев построен на оригинальном арте и данных Pets, без изменения профиля.
  const petArt = id => img('pets/'+id,'wk-world-beast');
  const petPlate = (title, cards, note='') => diagram(title,worldGrid(cards),note);
  const petOrigins = () => petPlate(_t("Спутники четырёх народов"),Object.entries(Pets.HOME).map(([id,d])=>worldTile(petArt(id),d.name,Factions.get(d.faction).name)))
    + petPlate(_t("От яйца до спутника"),Object.entries(Pets.EGGS).map(([id,e])=>worldTile('<div class="wk-pet-duo">'+itemArt('pet-egg-'+id)+'<span aria-hidden="true">→</span>'+petArt(id)+'</div>',e.chick,Bestiary.MONSTERS[e.from].name, String(pct(Pets.EGG_DROP))+'%')),
      _t("Инкубатор: {0} боёв.",[Pets.HATCH_BATTLES]));
  const petCareDiagrams = () => petPlate(_t("Путь приручения"),[
    worldTile(petArt('wolf'),Bestiary.MONSTERS.wolf.name,_t("Победы над видом"),String(Pets.TAME_WINS)),
    worldTile(mapArt('kennel'),_t("Питомник"),_t("Приручение")),
    worldTile(petArt('wolf'),Pets.petDisplayName('wolf'),_t("Спутник"))
  ],_t("Приручить можно только зверей."))
    + petPlate(_t("Учёба и дрессировка"),[
      worldTile(statArt('health'),_t("Ремонт"),_t("Прочность"),String(Pets.MAX_DURABILITY)),
      worldTile(petArt('owl'),_t("Учёба"),_t("До {0}",[Pets.STUDY_CAP]),'+'+Pets.STUDY_XP+' XP'),
      worldTile(petArt('dog'),_t("Дрессировка"),_t("Ум"),'+'+Pets.DRILL_INT),
      worldTile(petArt('fox'),_t("Поручения"),_t("Поиск монет и ресурсов"))
    ],_t("Учёба развивает ум; после достижения предела питомец растёт в боях."))
    + petPlate(_t("Лакомства питомца"),Pets.TREAT_ORDER.map(id=>{const t=Pets.TREATS[id];return worldTile(itemArt('pet-treat-'+id),t.name,t.desc,_t("Боёв: {0}",[t.battles]));}));
  const petGrowthDiagrams = () => petPlate(_t("Характер спутника"),Pets.TRAIT_IDS.map(id=>worldTile(statArt(Pets.TRAITS[id].mul.hp?'health':'power'),Pets.TRAITS[id].name,Pets.TRAITS[id].desc)),
    _t("При появлении питомец получает две разные черты."))
    + petPlate(_t("Шкала доверия"),[0,25,50,75,100].map(trust=>worldTile('<div class="wk-pet-trust" aria-hidden="true"><i style="width:'+trust+'%"></i></div>',Pets.trustName({trust}),_t("Доверие"),trust+' / '+Pets.TRUST_MAX)))
    + petPlate(_t("Таланты питомца"),Pets.TALENT_IDS.map(id=>{const t=Pets.TALENTS[id];return worldTile(statArt(t.branch==='fighter'?'power':'health'),t.name,t.desc, Pets.BRANCH_NAMES[t.branch]+' · '+t.max);}),
      _t("Очки дают цвет, доверие и эволюция."))
    + petPlate(_t("Два пути эволюции"),Object.entries(Pets.EVOS).map(([id,e])=>worldTile(petArt(id==='hunter'?'wolf':'bear'),e.name,e.desc, String(Pets.EVO_TIERS[0])+' → '+Pets.EVO_TIERS[1])),
      _t("На {0}-м цвете выбирается путь, на {1}-м он усиливается.",Pets.EVO_TIERS))
    + petPlate(_t("Снаряжение питомца"),Pets.GEAR_IDS.map(id=>worldTile(itemArt('pet-gear-'+id),Pets.GEAR[id].name,Pets.GEAR[id].desc)),
      _t("Цвет вещи не может превышать цвет питомца."))
    + petPlate(_t("Четыре амулета"),Pets.AMULET_IDS.map(id=>worldTile(itemArt('pet-amulet-'+id),Pets.AMULETS[id].name,Pets.AMULETS[id].desc(1),_t("Цвет {0}",[1]))),
      _t("Показаны эффекты первого цвета. Амулет можно сменить."));
  const petPairDiagram = () => diagram(_t("Два поля — одна победа"),'<div class="wk-workshop-banner wk-workshop-kennel"><div><b>'+esc(_t("Бой с питомцем"))+'</b></div></div><div class="wk-pet-pair">'+worldGrid([
    worldTile('<div class="wk-pet-duo">'+img('heroes/legend-human-m','wk-world-beast')+'<span aria-hidden="true">×</span>'+img('monsters/wolf','wk-world-beast')+'</div>'+board(battleSamples()[0].before,_t("Поле героя")),_t("Поле героя"),_t("Герой управляет своим полем")),
    worldTile('<div class="wk-pet-duo">'+petArt('dog')+'<span aria-hidden="true">×</span>'+img('monsters/wolf','wk-world-beast')+'</div>'+board(battleSamples()[1].after,_t("Поле питомца")),_t("Поле питомца"),_t("Питомец играет самостоятельно"))
  ])+'</div>',_t("Если питомец проиграет, его противник перейдёт к герою после победы над первым."));


  // Все числа здесь относятся исключительно к игровым предметам и берутся из модулей игры.
  const flask = k => img('items/elx-'+k,'wk-alchemy-flask');
  const alchemyCard = (k,t=1) => worldTile(flask(k),Elixirs.KINDS[k].name,Elixirs.describe(k,t));
  const alchemyModes = () => [
    ['turn',_t("До конца хода")],['long',_t("{0} собственных ходов",[Elixirs.LONG_TURNS])],['instant',_t("Мгновенный эффект")]
  ].map(([mode,label])=>'<section class="wk-alchemy-group"><h4>'+esc(label)+'</h4>'+worldGrid(Elixirs.ORDER.filter(k=>Elixirs.KINDS[k].mode===mode&&!Elixirs.KINDS[k].tonic&&!Elixirs.KINDS[k].noBrew).map(k=>alchemyCard(k)))+'</section>').join('');
  const alchemyRecipe = () => {
    const k='health', t=1, res=Forge.ownList(k,t)[0];
    return diagram(_t("Как сварить эликсир"),'<div class="wk-workshop-banner wk-workshop-alchemy"><div>'+img('npc/alchemist-portrait','wk-alchemy-flask')+'<b>'+esc(_t("Алхимик"))+'</b></div></div><div class="wk-alchemy-recipe">'+
      tile(resArt(res),Bestiary.RESOURCES[res].name,Tiers.get(t).name,'×'+Elixirs.need(t))+
      '<span aria-hidden="true">+</span>'+tile(workArt('coin-gold'),_t("Плата за варку"),Tiers.moneyText(Elixirs.price(t)))+
      '<span aria-hidden="true">→</span>'+tile(flask(k),Elixirs.KINDS[k].name,Tiers.get(t).name,'×1')+'</div>',
      _t("Пример первого цвета: одинаковые игровые ресурсы нужного цвета и монеты. Допустимые ресурсы показывает Алхимик."));
  };
  const alchemyHealing = () => diagram(_t("Шкала лечения"),'<div class="wk-alchemy-ladder">'+Tiers.LIST.map(t=>'<div class="wk-alchemy-tier" style="--wk-tier:'+t.color+'"><span>'+esc(t.name)+'</span><div class="wk-alchemy-bar"><i style="width:'+Math.round(Elixirs.heal(t.id)/Elixirs.heal(Elixirs.MAX_TIER)*100)+'%"></i></div><strong>+'+Elixirs.heal(t.id)+'</strong></div>').join('')+'</div>',
    _t("Показано базовое количество восстанавливаемых очков здоровья по цветам."));
  const alchemyCooldown = () => diagram(_t("Когда можно выпить снова"),'<div class="wk-alchemy-cooldown">'+Object.keys(Elixirs.INSTANT_CDS).map(k=>{
    const cd=Elixirs.INSTANT_CDS[k];
    return '<div class="wk-alchemy-cdrow">'+flask(k)+'<b>'+esc(Elixirs.KINDS[k].name)+'</b><div class="wk-alchemy-turns">'+Array.from({length:4},(_,i)=>'<span class="'+(i%cd===0?'on':'wait')+'">'+(i+1)+(i%cd===0?' ✓':' ·')+'</span>').join('')+'</div></div>';
  }).join('')+'</div>',_t("Галочка — доступный собственный ход, если выпить эликсир в первом ходу и каждый раз после перезарядки."));
  const alchemyEffects = () => diagram(_t("Цвет меняет свойства"),worldGrid([1,Elixirs.FX_MIN,Elixirs.MAX_TIER].map(t=>worldTile(flask('defense'),Tiers.get(t).name,Elixirs.describe('defense',t)))),_t("Пример эликсира брони. Дополнительные свойства зависят от вида."));
  const alchemyTonics = () => diagram(_t("Тоники и особые эффекты"),worldGrid(Elixirs.ORDER.filter(k=>Elixirs.KINDS[k].tonic||Elixirs.KINDS[k].noBrew).map(k=>alchemyCard(k))),_t("Тоники используются в бою. Тоник дороги сохраняет эффект в нескольких боях; Стойкость выдаётся за заслуги и не варится."));
  const alchemyDiagrams = () => alchemyRecipe()+diagram(_t("Когда действует эликсир"),alchemyModes(),_t("Все эти эликсиры используются в свой ход боя и не тратят ход."))+alchemyHealing()+alchemyCooldown()+alchemyEffects()+alchemyTonics();
  const supplyDiagrams = () => diagram(_t("Свитки Библиотекаря"),worldGrid(Forge.SCROLLS.map(k=>worldTile(itemArt(k),Gear.CONSUMABLES[k].name,Gear.CONSUMABLES[k].desc))),_t("Свитки относятся к боевым расходникам. Свиток спешки не имеет цвета."))
    + diagram(_t("Другие боевые расходники"),worldGrid(['dust','honeyjar','storm','stoneskin'].map(k=>worldTile(itemArt(k),Gear.CONSUMABLES[k].name,Gear.CONSUMABLES[k].desc))),_t("Эликсиры жизни и силы находятся в отдельном разделе Алхимика."));
  const trophyDiagram = () => diagram(_t("Как вернуть трофеи"),'<div class="wk-alchemy-recipe">'+tile(img('monsters/wolf','wk-world-beast'),_t("Существо победило"),_t("Забирает до {0}",[Trophy.MAX_TAKE]))+'<span aria-hidden="true">→</span>'+tile(flask('health'),_t("Запас существа"),Trophy.KINDS.map(k=>Elixirs.KINDS[k].name).join(' · '))+'<span aria-hidden="true">→</span>'+tile(img('heroes/legend-human-m','wk-world-beast'),_t("Победа героя"),_t("Возвращается неиспользованный запас"))+'</div>',_t("Действует для обычных существ, которые могут забирать трофеи."));


  // Учебные поля Маяка создаются на отдельных копиях с фиксированным зерном, не из сохранения игрока.
  const gameArt = id => img('ui/'+id,'wk-workshop-icon');
  const lighthouseBoard = (cells, label, marks=[]) => board(Array.from(cells),label,{mark:marks});
  const miniGrid = cells => '<div class="wk-mini-grid">'+cells.join('')+'</div>';
  const miniCell = (content,cls='') => '<span class="wk-mini-cell '+cls+'">'+content+'</span>';
  const mirrorExample = () => {
    const p=LHGames.mrNew(384).puz, lit=LHGames.mrTrace(p).lit;
    return miniGrid(Array.from(p.mir,(m,i)=>miniCell((m===1?'／':m===2?'＼':p.gems[i]>=0?GEM_SVG[['sapphire','ruby','emerald','onyx'][p.gems[i]]]:'·'),lit[i]?'lit':'')));
  };
  const ropeExample = () => {
    const p=LHGames.rpNew(384), colors=['#ee6966','#7db9ff','#f1cd68','#73d8a0','#cd90ed'];
    let at=0; const paths=p.lens.map(n=>{const a=p.solution.slice(at,at+n);at+=n;return a;});
    return '<div class="wk-mini-grid">'+Array.from(p.node,(k,i)=>{
      const path=paths.findIndex(a=>a.includes(i)); return '<span class="wk-mini-cell wk-rope-cell" style="--rope:'+colors[path]+'">'+(k>=0?'●':'·')+'</span>';
    }).join('')+'</div>';
  };
  const digExample = () => {
    const p=LHGames.dgNew(384), i=Array.from(p.kind).findIndex(k=>k===0), h=LHGames.dgHint(p,i);
    return miniGrid(Array.from(p.kind,(k,n)=>miniCell(n===i?'<b>'+h.t+' / '+h.x+'</b>':'?',n===i?'lit':'')));
  };
  const lhPlate = (id,body,note) => diagram(LHGames.GAME_NAME[id](),'<div class="wk-lh-plate">'+body+'</div>',note);
  const lighthouseDiagrams = () => lhPlate('av',lighthouseBoard(LHGames.avNew(384).typ,_t("Учебное поле"))+tile(gameArt('lh-token'),_t("Запас камней"),'',String(LHGames.AV_RESERVE)),_t("Камни пополняются из конечного запаса. Линия из четырёх создаёт особый камень, из пяти и больше — линейный."))
    +lhPlate('mr',mirrorExample()+tile(img('npc/seal-lighthouse-portrait','wk-world-beast'),_t("Направьте луч"),'',String(LHGames.MR_BOARDS)),_t("Поворачивайте зеркала, чтобы луч освещал все самоцветы. Светлые клетки показывают текущий путь луча."))
    +lhPlate('td',miniGrid(Array.from(LHGames.tdNew(384).typ,(k,i)=>miniCell(GEM_SVG[['sapphire','ruby','emerald','onyx'][k]],i>=LHGames.N*(LHGames.N-2)?'water':'')))+tiles(tile('',_t("Подъём воды"),_t("Ходов"),String(LHGames.TD_RISE)),tile('',_t("Предел воды"),_t("Рядов"),String(LHGames.TD_MAX))),_t("Линия из четырёх отгоняет воду на ряд, из пяти и больше — на два."))
    +lhPlate('rp',ropeExample()+tile('',_t("Пары узлов"),'',String(LHGames.RP_PAIRS)),_t("Пример решения: соединяйте узлы одного цвета соседними клетками, не перекрещивая пути."))
    +lhPlate('dg',digExample()+tiles(tile('',_t("Самоцветы"),'',String(LHGames.DG_TREAS)),tile('',_t("Трещины"),'',String(LHGames.DG_TRAPS)),tile('',_t("Раскопки"),'',String(LHGames.DG_DIGS))),_t("На открытой клетке указано число соседних самоцветов и трещин."))
    +diagram(_t("Очки и жетоны Маяка"),'<div class="wk-token-table">'+LHGames.GAMES.map(k=>'<div class="wk-token-row"><b>'+esc(LHGames.GAME_NAME[k]())+'</b><div>'+LHGames.TIERS[k].map((n,i)=>'<span>'+gameArt('lh-token')+'<strong>'+n+'</strong><small>×'+(i+1)+'</small></span>').join('')+'</div></div>').join('')+'</div>',_t("Пороги очков для получения от одного до пяти жетонов. Ниже первого порога — ноль жетонов."));
  const arenaDiagrams = () => diagram(_t("Условия дня"),worldGrid(World.ARENA_RULES.map((r,i)=>worldTile(gameArt('rank-'+(i+1)),r.name,r.desc))),_t("Условие меняется ежедневно; победа даёт бонус к монетам {0}%.",[pct(World.RULE_BONUS)]))
    +diagram(_t("Испытание дня"),worldGrid([worldTile(img('heroes/legend-human-m','wk-world-beast'),_t("Стандартный герой"),_t("Уровень {0}",[World.CH_HERO.level])),worldTile(img('monsters/wolf','wk-world-beast'),_t("Одинаковый противник"),_t("Попыток: {0}",[World.CH_TRIES])),worldTile(gameArt('medal-arena'),_t("Лучший результат"),_t("Пример победы"),String(World.challengeScore(true,.6,20,1)))]),_t("Пример очков: победа с 60% здоровья за 20 ходов."))
    +diagram(_t("Забег: выбор после волны"),'<div class="wk-token-table">'+[1,5,10,Run.MAX_WAVE].map(w=>'<div class="wk-arena-wave"><b>'+esc(_t("Волна {0}",[w]))+'</b><span>'+esc(_t("Награда за волну"))+'</span><strong>'+Run.waveReward(w,100)+'</strong></div>').join('')+'</div>'+worldGrid([worldTile(gameArt('coin-gold'),_t("Забрать копилку"),_t("Вся накопленная награда"),'100%'),worldTile(gameArt('medal-arena'),_t("Поражение"),_t("Остаётся часть копилки"),String(pct(Run.LOSS_KEEP))+'%')]),_t("Условный пример с базовой наградой 100 монет. Монетных волн в сутки: {0}.",[Run.DAILY_WAVES]))
    +diagram(_t("Забег мастера"),worldGrid([1,5,10,Run.MAX_WAVE].map(w=>{const m=Run.masterScale(w);return worldTile(gameArt('rank-'+Math.min(10,Math.ceil(w/3))),_t("Волна {0}",[w]),_t("Здоровье ×{0} · Урон ×{1}",[m.hp.toFixed(2),m.dmg.toFixed(2)]));})),_t("Открывается на уровне {0}. Рекорд ведётся отдельно.",[Run.MASTER_LEVEL]));
  const rankDiagram = () => {
    const a=World.freshArena();const stages=Array.from({length:World.STARS+1},(_,i)=>{const card=worldTile(gameArt('rank-'+(a.rank+1)),World.RANKS[a.rank],_t("Звёзды"),'★'.repeat(a.stars)+'☆'.repeat(World.STARS-a.stars));if(i<World.STARS)World.arenaResult(a,true);return card;});
    return diagram(_t("От звезды к рангу"),worldGrid(stages),_t("Победа даёт звезду. После {0} звёзд ранг повышается; обычное поражение отнимает звезду, но не ранг.",[World.STARS]));
  };
  const chessDiagram = () => diagram(_t("Лестница шахматных наград"),'<div class="wk-lh-plate">'+img('chess/bob','wk-world-beast')+'<div class="wk-token-table">'+Chess.COINS.map((n,i)=>'<div class="wk-arena-wave"><b>'+esc(Tiers.LIST[i].name)+'</b><span>'+esc(_t("Первая победа"))+'</span><strong>'+esc(Tiers.moneyText(n))+'</strong></div>').join('')+'</div></div>',_t("Награда выдаётся только за первую победу на уровне без использования подсказок."));

  const BASE = [
    { id: 'battle', sec: 'battle', title: () => _t("Как устроен бой"), keys: 'бой battle combat камни линия ход таймер заклинания дополнительный ход',
      body: () => p(_t("Меняйте местами два соседних камня, чтобы собрать линию из трёх и больше камней одного цвета. Обсидиан наносит урон, а цветные камни дают запас для заклинаний. В режиме Магии урон наносят камни любого цвета."))
        + battleExample()
        + p(_t("Линия из четырёх и больше камней даёт дополнительный ход. Над ходом можно думать сколько угодно; при желании в меню включается «Таймер хода»: 30 секунд на ход, три пропуска подряд — и бой проигран."))
        + p(_t("«Ур.» везде — уровень героя: у существа — на каком уровне бой идёт на равных, у вещи — с какого её можно надеть.")),
      go: [] },
    { id: 'xp', sec: 'battle', title: () => _t("Уровни, цвета и опыт"), keys: 'опыт уровень цвет красный максимум 100',
      body: () => p(_t("Уровней всего {0}. Каждый десяток уровней — один цвет: {1}.", [typeof Hero !== 'undefined' ? Hero.MAX_LEVEL : 100, tierNames().join(', ')]))
        + journeyDiagram()
        + p(_t("Опыт за победу зависит от цвета существа и вашего: за каждый цвет выше вашего опыта на {0}% больше (не больше ×{1}), за каждый цвет ниже — на {2}% меньше (не меньше ×{3}). Ваш цвет считается плавно: внутри десятка он растёт с каждым уровнем.", [pct(Balance.hero.diff.up), Balance.hero.diff.max, pct(Balance.hero.diff.down), Balance.hero.diff.min]))
        + p(_t("Существа не растут вместе с героем: существо одного цвета и ступени всегда одинаковое — и на карте, и в бою.")),
      go: [] },
    { id: 'loot', sec: 'battle', title: () => _t("Добыча"), keys: 'добыча ресурсы монеты предметы слабые поражение отступление',
      body: () => p(_t("За победу даются опыт, монеты и иногда ресурсы и вещи. Проигрыш и отступление не дают ничего."))
        + p(_t("Если существо слабее вас на {0} цвета и больше, ресурсы с него не падают (монеты и опыт остаются): ресурсы для малых уровней остаются на рынке, торгуйте ими.", [World.QUICK.below]))
        + p(_t("Ночью (если включено время суток в меню, с 21:30 до 5:30) у существ на {0}% больше здоровья и на {1}% больше добычи.", [pct(Sky.NIGHT.hp - 1), pct(Sky.NIGHT.loot - 1)])),
      go: [['best', () => _t("Бестиарий")]] },
    { id: 'pair', sec: 'battle', title: () => _t("Бой с питомцем"), keys: 'питомец пара напарник два моба двойная добыча',
      body: () => p(_t("Если с вами питомец, бой идёт на двух досках: вы играете своё поле против врага, а питомец — своё против копии врага."))
        + p(_t("Победа засчитывается, только если выжил герой. Добыча падает с обоих существ. Если питомец проиграл, его враг идёт на вас — после того как вы победите своего."))
        + p(_t("Проигрыш героя и отступление не дают ничего, как в обычном бою."))
        + p(_t("Ум питомца задаёт, как хорошо он играет; его можно развивать в Питомнике.")) + petPairDiagram(),
      go: [['kennel', () => _t("Питомник")]] },
    { id: 'magic', sec: 'battle', title: () => _t("Заклинания"), keys: 'магия заклинания молния огонь лечение',
      body: () => p(_t("Заклинание тратит собранные камни; цена показана на кнопке. Новые заклинания открываются с новым цветом. В бой берётся не больше {0 магии|магий|магий} (на цветах {1} добавляется по слоту): выбирайте их в окне героя, менять можно бесплатно вне боя. Удар и приём фракции в слоты не входят.", [slotInfo().base, slotInfo().steps]))
        + magicDiagrams()
        + ul(Object.entries(MAGICS).sort((a, b) => (Balance.spellUnlock[a[0]] || 1) - (Balance.spellUnlock[b[0]] || 1)).map(([k, m]) => `${typeof spellIconHtml === 'function' ? '<span class="wk-spell">' + spellIconHtml(k, 'wk-' + k) + '</span>' : ''}<b>${esc(m.name)}</b> (${_t("с {0}-го цвета", [Math.ceil((Balance.spellUnlock[k] || 1) / 10)])}): ${esc(m.tip || '')}`)),
      go: [] },
    { id: 'abilities', sec: 'battle', title: () => _t("Приёмы существ"), keys: 'приёмы существ воровство вой оглушение яд щит',
      body: () => p(_t("У существ есть приёмы. Их можно посмотреть в Бестиарии, а в бою над существом подписано, что оно сделает дальше."))
        + ul(Object.values(Bestiary.ABILITIES).map((a) => `<b>${esc(a.name)}</b>: ${esc(a.desc)}`)),
      go: [['best', () => _t("Бестиарий")]] },
    { id: 'stats', sec: 'battle', title: () => _t("Характеристики"), keys: 'сила здоровье броня проворство рикошет блок ярость хитрость',
      body: () => statDiagram() + ul([
        _t("<b>Сила</b> — прибавка к каждому вашему удару."),
        _t("<b>Здоровье</b> — прибавка к максимуму здоровья."),
        _t("<b>Броня</b> — вычитается из каждого удара врага."),
        _t("<b>Проворство</b> — характеристика до 50. Шанс первого хода равен 50% плюс разница Проворства бойцов в процентных пунктах. Итоговый шанс составляет от 5% до 95%."),
        _t("<b>Рикошет</b> — шанс (до 40%), что удар отлетит в напавшего."),
        _t("<b>Блок</b> — шанс (до 50%) полностью отбить удар."),
        _t("<b>Ярость</b> — шанс (до 35%) нанести двойной урон."),
        _t("<b>Хитрость</b> — шанс (до 30%) забрать половину магических камней, которые собрал противник."),
        _t("<b>Отрава</b> — шанс (до 30%) отравить врага ударом. Отравленный враг теряет ХП несколько ходов подряд. Шанс дают бонусы комплектов, эликсир и свиток отравы."),
      ]),
      go: [] },
    { id: 'creatures', sec: 'world', title: () => _t("Рост существ и особые враги"), keys: 'рост шаги элитное существо свойства ночь страж босс',
      body: () => p(_t("Если обычное существо победило героя, оно набирает шаг: становится на {0}% крепче и даёт на {1}% больше опыта и монет. Шагов не больше {2} ({3} в зонах первых цветов). Когда существо убито, шаги обнуляются.", [Math.round(Growth.STEP * 1000) / 10, Math.round(Growth.XP_STEP * 1000) / 10, Growth.MAX, Growth.START_MAX]))
        + p(_t("Элитное существо: здоровья ×{0}, урона ×{1}, монет ×{2}, опыта ×{3}, и у него есть особое свойство.", [World.ELITE.hp, World.ELITE.dmg, World.ELITE.coins, World.ELITE.xp]))
        + p(_t("Боссы и хозяева зон, стражи осколков, логова и осады в росте не участвуют. Побег и ничья существо тоже не усиливают.")),
      go: [['best', () => _t("Бестиарий")]] },
    { id: 'dungeon', sec: 'world', title: () => _t("Подземелье и скорпионы"), keys: 'подземелье башня этаж скорпион самоцвет страж',
      body: () => p(_t("Подземелье — отдельный лабиринт с туманом: в нём цвет существ от восьмого, а глубже восьмого этажа здоровье и урон растут на 30% за этаж. Каждый пятый этаж стережёт страж у лестницы."))
        + dungeonDiagrams()
        + p(_t("Все восемь минералов гарантированно добываются на этажах 3 (цвет 8), 7 (цвет 9) и 8 (цвет 10)."))
        + p(_t("На этаже с шансом {0}% стоит скорпион (десять цветов, по цвету самоцветов). С него падает самоцвет своего цвета: шанс {1}% на первом этаже, +{2}% за этаж, не больше {3}%. Уровень героя на этот шанс не влияет.", [pct(HexMap.TOWER_SCORP_SPAWN || 0.7), Stones.SCORP.base * 100, Stones.SCORP.perFloor * 100, Stones.SCORP.cap * 100]))
        + p(_t("Вещи с существ подземелья падают только в комнатах, где вы ещё ни разу не побеждали; в зачищенной комнате остаются ресурсы и монеты."))
        + p(_t("За рекордную глубину дают по вещи комплекта «Легенда Подземелий»: за этажи 10, 15, 20, 25 и 30.")),
      go: [] },
    { id: 'gear', sec: 'gear', title: () => _t("Снаряжение и комплекты"), keys: 'вещи слоты комплекты цвет примерка',
      body: () => p(_t("Вещи надеваются в оружейной вашего дома. Цвет вещи показывает, с какого уровня её можно надеть."))
        + equipmentDiagram()
        + p(_t("Слоты: {0}.", [Gear.SLOTS.map((s) => Gear.SLOT_NAMES[s]).join(', ')]))
        + p(_t("Комплекты ({0}); части комплекта вместе дают бонус. Особые комплекты ({1}) продаются не везде: их добывают особым способом.", [Object.keys(Gear.SETS).length, [...Gear.LOCKED_SETS].map((k) => { const s = Gear.SETS[k]; return typeof s.name === 'function' ? s.name() : (s.name || k); }).join(', ')]))
        + p(_t("Три уникальных комплекта — «Молот», «Бастион» и «Легенда Подземелий» — намного сильнее остальных. Молот достаётся трофеем за бой с тенью на арене, Бастион — за хранителя глубин, Легенда — за рекордную глубину подземелья."))
        + p(_t("«Морской волк» — трофей босса-разбойника. Бонус «Отрава» (у «Легенды Подземелий») даёт шанс, что ваш удар отравит врага.")),
      go: [['shop', () => _t("Лавка")], ['forge', () => _t("Кузница")]] },
    { id: 'resources', sec: 'gear', title: () => _t("Ресурсы и минералы"), keys: 'ресурсы минералы слюда гранит кварц кожа кость смола добыча',
      body: () => p(_t("Ресурсы падают с существ и нужны Кузнице, Алхимику и мастерским. Цвет ресурса равен цвету существа, с которого он выпал; из ресурса другого цвета вещь того же цвета не сделать."))
        + p(_t("Минералы глубин (селенит, самородок, флюорит, гранит, малахит, слюда, кварц, графит) падают только с существ подземелья и башни, начиная с восьмого цвета."))
        + ul(Object.entries(Bestiary.RESOURCES).map(([k, r]) => {
          const src = Object.values(Bestiary.MONSTERS).filter((m) => (m.drops || []).some((d) => d[0] === k)).slice(0, 4).map((m) => mLink(Object.keys(Bestiary.MONSTERS).find((id) => Bestiary.MONSTERS[id] === m)));
          return `${typeof MonsterArt !== 'undefined' ? MonsterArt.resIcon(k, 1) : ''}<b>${esc(r.name)}</b>${src.length ? ' — ' + _t("падает с: {0}", [src.join(', ')]) : ''}`;
        })),
      go: [['forge', () => _t("Кузница")]] },
    { id: 'sets', sec: 'gear', title: () => _t("Комплекты вещей"), keys: 'комплекты наборы бонусы молот бастион легенда окно силы',
      body: () => p(_t("Часть комплекта даёт бонус за каждую надетую вещь, а чем больше частей, тем сильнее эффект. У каждого комплекта есть «окно силы» — цвета, на которых он сильнее всего."))
        + setDiagram()
        + Object.entries(Gear.SETS).map(([sid, st]) => {
          const pics = Object.values(Gear.ITEMS).filter((it) => it.set === sid).slice(0, 8).map((it) => `<button type="button" class="wk-pic" data-wart="i:${it.id}" title="${esc(it.name)}">${img('items/' + it.id, 'wk-ico')}</button>`).join('');
          const w = Gear.SET_WINDOWS && Gear.SET_WINDOWS[sid];
          return `<div class="wk-set"><b>${esc(st.name)}</b>${w ? ` <small>${_t("сильнее всего на цветах {0}–{1}", [w[0], w[1]])}</small>` : ''}<div class="wk-set-pics">${pics}</div></div>`;
        }).join(''),
      go: [['forge', () => _t("Кузница")], ['shop', () => _t("Лавка")]] },
    { id: 'forge', sec: 'gear', title: () => _t("Кузница и износ"), keys: 'кузница улучшение цвета ремонт износ рецепты',
      body: () => p(_t("Кузница улучшает цвет вещей (от Красного до Обсидианового) и создаёт новые вещи из ресурсов, что выпадают из существ. Вещи изнашиваются в боях; ремонт стоит монет."))
        + forgeDiagrams()
        + p(_t("Если не хватает ресурса, его можно обменять на соседний цвет прямо в Кузнице.")),
      go: [['forge', () => _t("Кузница")]] },
    { id: 'runes', sec: 'gear', title: () => _t("Руны"), keys: 'руны мощь жизнь журавль мастерская слияние',
      body: () => p(_t("Руны рисует и наносит Журавль в Мастерской художника: до двух на вещь. Сила руны зависит от цвета героя в момент нанесения; Журавль может обновить старые руны за монеты."))
        + runeDiagrams()
        + p(_t("Руна мощи наносится только на одноручное оружие, двойная руна мощи — только на двуручное. Две обычные руны мощи можно слить в двойную."))
        + ul(Runes.ORDER.map((id) => `${img('runes/' + id)}<b>${esc(Runes.CATALOG[id].name)}</b>`)),
      go: [['artistWorkshop', () => _t("Мастерская художника")]] },
    { id: 'gems', sec: 'gear', title: () => _t("Самоцветы и огранка"), keys: 'самоцветы огранка ювелир пробойник смола печать',
      body: () => p(_t("Самоцветы стражей и скорпионов подземелья сорока-ювелир превращает в огранку вещей: одна огранка на вещь, новая заменяет старую, камень не возвращается. Она же сплавляет печати и скупает камни."))
        + gemDiagrams()
        + p(_t("Гнёзда под самоцветы делает пробойник, его продаёт Журавль.")),
      go: [['jeweler', () => _t("Ювелирная лавка")]] },
    { id: 'buildings', sec: 'home', title: () => _t("Когда открываются здания"), keys: 'здания открываются победы лавка кузница таверна',
      body: () => p(_t("Здания открываются по числу побед; остальные доступны сразу.")) + buildingDiagrams()
        + ul(Object.entries(Unlocks.NEED).sort((a, b) => a[1] - b[1]).map(([id, n]) => `${img('ui/bg-' + id, 'wk-thumb')}${_t("{0} — после {1}", [Unlocks.NAMES[id], n])}`)),
      go: [] },
    { id: 'village', sec: 'home', title: () => _t("Улучшения деревни"), keys: 'деревня ратуша мельница питомник алхимик улучшения',
      body: () => p(_t("Золото можно вложить в здания деревни — улучшения остаются навсегда. Уровней у зданий до {0}.", [Village.MAX])) + villageDiagrams()
        + p(_t("В Гардеробе — титулы и рамки портрета.")),
      go: [['village', () => _t("Улучшения деревни")]] },
    { id: 'pets', sec: 'home', title: () => _t("Питомцы и яйца"), keys: 'питомец приручить яйцо инкубатор уход ум',
      body: () => p(_t("Победив зверя достаточное число раз ({0}), его можно приручить. Питомник: выбор спутника, уход (корм, лакомства, ремонт) и инкубатор.", [Pets.TAME_WINS]))
        + p(_t("Домашний питомец идёт за героем по карте: коснитесь его — он подаст голос, а раз за выход может найти монеты (чем выше доверие и «Чутьё», тем чаще)."))
        + p(_t("Запасных питомцев можно отправлять на поручения: через несколько боёв они вернутся с монетами или ресурсами."))
        + p(_t("Яйца редких питомцев падают с грифона, виверны и саламандры; высиживаются за несколько боёв ({0}).", [Pets.HATCH_BATTLES])) + petOrigins(),
      go: [['kennel', () => _t("Питомник")]] },
    { id: 'elixirs', sec: 'home', title: () => _t("Эликсиры и зелья"), keys: 'эликсиры зелья алхимик',
      body: () => p(_t("Алхимик варит зелья и эликсиры из добытых ресурсов. Их можно пить в свой ход боя без траты хода. Эликсиры силы, отравы и регенерации действуют до передачи хода противнику, включая дополнительные действия. Некоторые усиления держатся 10 собственных ходов. Жизнь, Камни и Превращение действуют сразу. Жизнь можно пить раз в ход, Камни и Превращение — раз в 3 хода."))
        + p(_t("Для обычной охоты выгоднее постоянное усиление снаряжения. Полный запас эликсиров и снарядов берегите для сложных целей: его стоимость может превышать добычу за несколько побед.")) + alchemyDiagrams(),
      go: [['alchemist', () => _t("Алхимик")]] },
    { id: 'lighthouse', sec: 'games', title: () => _t("Маяк: мини-игры и жетоны"), keys: 'маяк мини-игры жетоны обвал зеркала прилив канаты кладоискатель',
      body: () => p(_t("Хранитель маяка предлагает пять мини-игр: «Обвал», «Зеркала», «Прилив», «Канаты» и «Кладоискатель». В каждой {0 зачётный раунд|зачётных раунда|зачётных раундов} в день; дополнительные раунды — за билеты.", [LHGames.DAILY_PLAYS]))
        + p(_t("За раунд даётся от 0 до 5 жетонов — по набранным очкам. Жетоны меняются на билеты и украшения; боевых преимуществ они не дают.")) + lighthouseDiagrams(),
      go: [['lighthouse', () => _t("Маяк")]] },
    { id: 'chess', sec: 'games', title: () => _t("Шахматы с Бобром"), keys: 'шахматы бобёр библиотека монеты подсказка',
      body: () => p(_t("В Библиотеке на вкладке «Шахматы» можно сыграть с Бобром: вы — белые. Десять уровней по цветам; за первую победу на каждом уровне — монеты, чем выше уровень, тем больше."))
        + p(_t("Подсказка доступна в любой момент, но партия с подсказкой не даёт награды за первую победу. Ход можно вернуть, а после партии — открыть разбор ошибок.")) + chessDiagram(),
      go: [['library', () => _t("Библиотека")]] },
    { id: 'arena', sec: 'games', title: () => _t("Арена"), keys: 'арена тени ранги титулы испытание дня',
      body: () => p(_t("Тени — копии героев других народов: побеждайте их, чтобы подниматься в рангах ({0}) и получать титулы. Испытание дня — одно поле и один противник на всех, три попытки.", [World.RANKS.join(', ')]))
        + p(_t("Забег мастера доступен с 71-го уровня. Тени получают всё больше здоровья и урона с каждой волной, чередуют оглушение, отраву и щит; рекорд мастера ведётся отдельно.")) + arenaDiagrams(),
      go: [['arena', () => _t("Арена")]] },
    { id: 'bestiary', sec: 'world', title: () => _t("Существа: каталог"), keys: 'существа монстры звери бестиарий каталог',
      body: () => p(_t("Все существа игры по семействам. Нажмите на существо, чтобы узнать, что с него падает, какие у него приёмы и где его искать."))
        + Object.entries(Object.keys(Bestiary.MONSTERS).reduce((o, id) => { const f = Bestiary.MONSTERS[id].family || '—'; (o[f] = o[f] || []).push(id); return o; }, {}))
          .map(([f, ids]) => `<h4 class="wk-fam">${typeof Art !== 'undefined' ? Art.familyIcon(f) : ''}${esc(f)}</h4><div class="wk-grid">${ids.map((id) => card('m:' + id, 'monsters/' + id, Bestiary.MONSTERS[id].name)).join('')}</div>`).join(''),
      go: [['best', () => _t("Бестиарий")]] },
    { id: 'petlist', sec: 'home', title: () => _t("Питомцы: каталог"), keys: 'питомцы звери яйца боевые каталог',
      body: () => p(_t("Приручённые звери, боевые питомцы народов и питомцы из яиц."))
        + `<div class="wk-grid">${petIds().map((id) => card('p:' + id, 'pets/' + id, petName(id))).join('')}</div>`,
      go: [['kennel', () => _t("Питомник")]] },
    { id: 'itemlist', sec: 'gear', title: () => _t("Вещи: каталог"), keys: 'вещи предметы оружие доспехи каталог комплекты',
      body: () => p(_t("Все вещи игры: по комплектам и отдельные. Нажмите на вещь, чтобы увидеть её бонусы."))
        + [...Object.entries(Gear.SETS).map(([sid, st]) => [st.name, Object.values(Gear.ITEMS).filter((it) => it.set === sid)]), [_t("Без комплекта"), Object.values(Gear.ITEMS).filter((it) => !it.set)]]
          .filter(([, l]) => l.length).map(([n, l]) => `<h4 class="wk-fam">${esc(n)}</h4><div class="wk-grid">${l.map((it) => card('i:' + it.id, 'items/' + it.id, it.name)).join('')}</div>`).join(''),
      go: [] },
    { id: 'talents', sec: 'battle', title: () => _t("Таланты"), keys: 'таланты очки сброс сила ярость хитрость здоровье броня блок проворство рикошет ветви',
      body: () => p(_t("За каждые {0 уровень|уровня|уровней} героя даётся очко таланта. Очки вы вкладываете сами: до {1 ступени|ступеней|ступеней} в каждый талант. Бонус складывается с характеристиками вещей, рун и медалей.", [Talents.EVERY, Talents.RANK_MAX]))
        + talentsDiagram()
        + Talents.TREE.map((b) => `<h4 class="wk-fam">${esc(b.name)}</h4>` + ul(b.list.map((id) => `<b>${esc(Talents.NAMES[id])}</b>: ${_t("+{0} за ступень", [Talents.PER[id]])}`))).join('')
        + p(_t("К {4}-му уровню набирается {0 очко|очка|очков}, а талантов {1} по {2 ступени|ступеней|ступеней}, поэтому всё сразу не взять: выбирайте. Сбросить все таланты можно за плату ({3} на 1-м уровне, дороже с уровнем) — вне боя, в окне героя.", [Talents.pointsFor(Hero.MAX_LEVEL), Talents.IDS.length, Talents.RANK_MAX, Balance.talents.respec, Hero.MAX_LEVEL])),
      go: [] },
    { id: 'medals', sec: 'battle', title: () => _t("Медали"), keys: 'медали награды достижения бонус серии мастер',
      body: () => p(_t("Медали выдаются за достижения: победы над видами существ, серии побед, удары, выстрелы, заклинания, эликсиры, мир и подземелья. Каждая даёт постоянный бонус к характеристикам, а наборы медалей и «мастерские» награды дают ещё больше. Всего видов наград: {0 набор|набора|наборов} и {1 мастерская|мастерские|мастерских}.", [Medals.GROUPS ? Object.keys(Medals.GROUPS).length : 0, Medals.MASTER ? Object.keys(Medals.MASTER).length : 0])) + medalDiagrams(),
      go: [] },
    { id: 'field', sec: 'battle', title: () => _t("Урон и камни поля"), keys: 'урон камни номинал обсидиан сапфир рубин изумруд линия бонус взрыв каскад цепочка',
      body: () => p(_t("Поле состоит из камней четырёх видов: сапфир, рубин, изумруд и обсидиан. У каждого камня есть номинал: ×1, а с шансом {0}% ×3 и с шансом {1}% ×5. Номинал — это вес камня при подсчёте.", [pct(Balance.board.multiplierChance.x3), pct(Balance.board.multiplierChance.x5)]))
        + fieldDiagrams()
        + ul([_t("<b>Сапфиры, рубины и изумруды</b> копятся в запасе: из них оплачивается заклинание. Цена заклинания — столько камней каждого вида."), _t("<b>Обсидиан</b> — боевой камень: по сумме номиналов собранных обсидианов считается урон удара. Сила героя добавляется к ним."), _t("<b>Обсидиан ×5</b> при сборе взрывается и задевает соседние камни; соседний обсидиан ×5 взрывается следом.")])
        + p(_t("Урон удара = (номиналы собранных обсидианов + Сила) × множитель магии × Ярость − Броня врага. Ярость удваивает удар с шансом по вашей характеристике, Блок и Рикошет врага могут его отбить."))
        + p(_t("Линия из четырёх камней даёт ×2 к сбору и дополнительный ход, из пяти — ×3, из шести — ×10. Когда после сбора камни падают и складываются в новые линии, это каскад: он идёт без траты хода."))
        + p(_t("Неверный ход, который ничего не собирает, штрафует: {0}% максимального здоровья, и {1} таких хода подряд — поражение.", [pct(Balance.invalid.penalty), Balance.invalid.limit])),
      go: [] },
    { id: 'effects', sec: 'battle', title: () => _t("Состояния и эффекты"), keys: 'оглушение отрава яд щит блок рикошет жертва зеркало ярость молния закалка эффекты состояния',
      body: () => p(_t("Эффекты, которые вешают на вас существа и заклинания, и что с ними делать.")) + effectDiagrams()
        + `<h4 class="wk-fam">${_t("От существ")}</h4>`
        + ul([_t("<b>Оглушение</b>: накопив камни, существо заставляет вас пропустить ход. Блок даёт шанс устоять."), _t("<b>Отрава</b>: накопив камни, существо травит вас: вы теряете здоровье {0 ход|хода|ходов} подряд. Броня и Блок яд не останавливают.", [Balance.abilities.toxin.turns]), _t("<b>Щит</b>: накопив камни, существо ставит щит на {0}% своего здоровья; пока щит цел, урон идёт в него.", [pct(Balance.abilities.ward.pct)]), _t("<b>Трясина, Липкость, Морок</b> и другие приёмы описаны в статье о приёмах существ.")])
        + `<h4 class="wk-fam">${_t("От ваших заклинаний")}</h4>`
        + ul([_t("<b>Жертва</b>: сжигает 15% текущего здоровья, следующий обычный удар ×2. Ход не тратится."), _t("<b>Кулак ярости</b>: следующий обычный удар ×1,5, если родной цвет господствует на поле. Ход не тратится."), _t("Жертва и Кулак ярости не складываются. Бонус не поднимает удар выше 90% максимального ХП цели; обычный урон не снижается."), _t("<b>Зеркало</b>: один следующий удар врага отражается в него."), _t("<b>Шаровая молния</b>: в этот ход каждый собранный камень бьёт с множителем ×{0}.", [Balance.magic.lightning.mult]), _t("<b>Закалка</b>: выбранный камень и четыре соседних поднимаются на ступень номинала, ход не тратится; один раз за собственный ход.")]),
      go: [] },
    { id: 'start', sec: 'battle', title: () => _t("Первые шаги"), keys: 'начало новичок старт с чего начать советы',
      body: () => p(_t("Выберите народ и сразу идите на карту. Первые бои ведите с крысами и другими слабыми существами рядом с деревней: они дают опыт и первые трофеи."))
        + ul([_t("Собирайте линии из трёх и больше камней; линия из четырёх даёт дополнительный ход."), _t("Копите камни для заклинаний: Закалка и Целебный дождь доступны с самого начала."), _t("Ресурсы и вещи несите в Кузницу; на {0}-м уровне вы получите первое очко таланта.", [Balance.talents.every]), _t("Не ходите далеко от деревни: чем дальше от неё, тем выше цвет существ."), _t("Открывайте здания по мере уровней: каждое даёт что-то новое.")])
        + p(_t("Если не знаете, что делать дальше, загляните в статьи о бое, уровнях и ваших заклинаниях.")),
      go: [] },
    { id: 'economy', sec: 'home', title: () => _t("Экономика: монеты и траты"), keys: 'монеты золото цены доход траты ремонт обмен продажа износ деньги',
      body: () => p(_t("Монеты приносят победы над существами (чем сильнее существо и цвет, тем больше), сундуки, арена, задания жителей и сюжет. С цветом растут и доходы, и цены: вещь на высоком цвете стоит больше, чем на низком.")) + economyDiagram()
        + `<h4 class="wk-fam">${_t("Куда уходят монеты")}</h4>`
        + ul([_t("<b>Лавка</b>: вещи и расходники. Эпические вещи в лавке не продаются: их куют, находят или получают в событиях."), _t("<b>Кузница</b>: вещь стоит {0}% цены лавки (редкая и эпическая — {1}%), из них {2}% платятся монетами мастеру, остальное — ресурсами.", [pct(Forge.PRICE_SHARE.common), pct(Forge.PRICE_SHARE.rare), pct(Forge.COIN_SHARE)]), _t("<b>Ремонт</b>: вещи изнашиваются в боях. Прочность вещи — {0} плюс {1} за каждый цвет. Полный ремонт стоит треть цены вещи.", [Gear.DUR_BASE, Gear.DUR_STEP]), _t("<b>Закалка вещей</b>: до {0 ступени|ступеней|ступеней}, каждая дороже предыдущей (от {1}% до {2}% цены вещи).", [Gear.TEMPER_MAX, pct(Gear.TEMPER_COST ? Gear.TEMPER_COST[0] : 0.4), pct(Gear.TEMPER_COST ? Gear.TEMPER_COST[Gear.TEMPER_COST.length - 1] : 3.4)]), _t("<b>Деревня</b>: улучшения зданий остаются навсегда."), _t("<b>Таланты</b>: сброс очков стоит {0 монета|монеты|монет} (на первом уровне; дальше цена растёт с цветом).", [Balance.talents.respec]), _t("<b>Питомец</b>: корм, лакомства, дрессировка и ремонт.")])
        + `<h4 class="wk-fam">${_t("Обмен ресурсов")}</h4>`
        + p(_t("В Кузнице ресурс можно обменять на тот же ресурс соседнего цвета. Обмен идёт по цене ресурсов с удержанием {0}%: чем выше цвет, тем дороже единица ресурса.", [10])),
      go: [] },
    { id: 'craft', sec: 'gear', title: () => _t("Кузница и руны пошагово"), keys: 'кузница рецепт ковка закалка руна самоцвет гнездо мастерская пошагово инструкция',
      body: () => `<h4 class="wk-fam">${_t("Как сделать вещь")}</h4>`
        + craftDiagram()
        + ul([_t("Добудьте ресурсы: обычная вещь требует {0} вида, редкая — {1}, эпическая — {2}.", [Forge.SHARES.common.length, Forge.SHARES.rare.length, Forge.SHARES.epic.length + 1]), _t("Откройте Кузницу, выберите вещь и цвет: рецепт покажет, каких ресурсов и сколько не хватает."), _t("Если одного ресурса мало, обменяйте соседний цвет там же, в Кузнице."), _t("Заплатите монеты мастеру и заберите вещь.")])
        + `<h4 class="wk-fam">${_t("Как усилить вещь")}</h4>`
        + ul([_t("<b>Закалка</b>: до {0 ступени|ступеней|ступеней}, каждая даёт прибавку к характеристикам вещи.", [Gear.TEMPER_MAX]), _t("<b>Гнёзда и самоцветы</b>: пробойник открывает гнездо, смола закрепляет самоцвет. Огранка у ювелира — отдельное улучшение."), _t("<b>Руны</b>: Журавль в Мастерской наносит до двух рун на вещь. Сила руны зависит от вашего цвета в момент нанесения, старые руны можно обновить за монеты."), _t("<b>Ремонт</b>: следите за прочностью, она падает в боях; чинят вещи за монеты.")])
        + p(_t("Рецепты, ресурсы и цены подробнее — в статьях об этих предметах.")),
      go: [['forge', () => _t("Кузница")]] },
    { id: 'petcare', sec: 'home', title: () => _t("Питомцы: уход и обучение"), keys: 'питомец уход корм лакомство дрессировка учёба ум яйцо приручение питомник',
      body: () => ul([_t("<b>Когда открываются питомцы</b>: на 5-м уровне героя. До этого Питомник закрыт. Питомцы из прежних сохранений, которые уже растут, остаются."), _t("<b>Приручение</b>: победите зверя {0 раз|раза|раз}, и его можно приручить в Питомнике.", [Pets.TAME_WINS]), _t("<b>Ум</b> определяет, насколько питомец хорош на вашем поле. Новичок с умом ниже {0} на своём поле особенно крепок.", [Pets.NOVICE_INT]), _t("<b>Учёба</b> в Питомнике растит ум без боёв, но только до {0}: дальше только бои.", [Pets.STUDY_CAP]), _t("<b>Дрессировка</b> поднимает ум на {0} на пару боёв.", [Pets.DRILL_INT]), _t("<b>Лакомства</b> усиливают питомца на несколько боёв: удар, броню, здоровье или всё сразу (золотое яблоко)."), _t("<b>Яйца</b> редких питомцев падают с шансом {0}% с грифонов, виверн и саламандр; высиживаются {1 бой|боя|боёв}.", [pct(Pets.EGG_DROP), Pets.HATCH_BATTLES]), _t("<b>Ремонт</b>: питомец тоже может ослабнуть — его лечат в Питомнике за монеты.")]) + petCareDiagrams(),
      go: [['kennel', () => _t("Питомник")]] },
    { id: 'pettraits', sec: 'home', title: () => _t("Черты и кличка питомца"), keys: 'питомец черты кличка имя смелый крепкий шустрый характер',
      body: () => ul([_t("<b>Черты</b>: новый питомец (приручённый или вылупившийся) получает две разные черты. У каждой есть сильная и слабая сторона: например, «Смелый» бьёт сильнее, но у него меньше здоровья."), _t("<b>Доверие</b> (0–100) растёт от побед вместе с героем, ухода и занятий, а от поражений падает. Оно усиливает питомца до +10% к удару и здоровью."), _t("<b>Таланты</b>: очко даёт каждый цвет питомца выше первого и каждые 50 доверия. Две ветки: «Боец» (удар, здоровье, выучка, шанс уберечь прочность) и «Помощник» (клад, опыт, скорость занятий, рост доверия). У каждого таланта до 2 уровней."), _t("Таланты можно сбросить за монеты в Питомнике и распределить заново."), _t("<b>Эволюция</b>: на 5-м цвете питомец выбирает путь («Охотник» усиливает удар, «Защитник» здоровье), на 10-м цвете путь усиливается. Каждая ступень стоит монет и даёт очко талантов."), _t("<b>Снаряжение питомца</b>: ошейник (удар) и сбруя (здоровье). Цвет вещи не выше цвета питомца, улучшается за монеты в Питомнике."), _t("<b>Амулет питомца</b> даёт один особый эффект на выбор: верность (питомец встаёт после гибели), целитель (победа питомца лечит героя), удача (монеты иногда вдвое) или учёба (опыт и находки). Вид можно сменить за монеты."), _t("<b>Взаимовыручка</b> в бою вдвоём: кнопка «Помощь» вверху. Герой может отдать питомцу здоровье (минус 10% своего максимума, а получатель восстанавливает столько же единиц своего здоровья) и камни (по 2 каждого вида); питомец делится в ответ. Отдающему должно остаться больше 40% здоровья, каждое действие доступно 2 раза за бой."), _t("Питомец делится здоровьем с доверия «Друг» (50), камнями с доверия «Верный» (75). Каждая помощь укрепляет доверие. В боях по сети помощь выключена."), _t("<b>Кличку</b> можно дать в Питомнике (до 16 знаков). Она видна в бою и в дневнике."), _t("Домашние питомцы народов тоже получают черты. У питомцев из старых сохранений черт нет.")]) + petGrowthDiagrams(),
      go: [['kennel', () => _t("Питомник")]] },
    { id: 'menagerie', sec: 'home', title: () => _t("Зверинец и лавка искр"), keys: 'зверинец слот питомцы искры сердца лавка обмен монеты',
      body: () => ul([_t("<b>Зверинец</b> — запасные питомцы. Первое место бесплатно, места со 2-го по 6-е покупаются за искры Сердца в лавке искр."), _t("Новый питомец занимает свободное место, а прежний остаётся в зверинце. Если мест нет, он заменяет прежнего."), _t("В Питомнике, на вкладке «Зверинец», можно взять запасного питомца с собой или отпустить."), _t("<b>Искры Сердца</b> покупаются за реальные деньги и бесплатно не выдаются. Их можно обменять на монеты по курсу, который растёт вместе с ценами."), _t("Искры бывают трёх номиналов: красная (рубин) = 100 синих (сапфир) = 10 000 зелёных (изумруд). Покупаются красные, мелкие нужны для сдачи и точных цен."), _t("Сильнейшие комплекты («Молот», «Бастион», «Легенда Подземелий») и эпические вещи за искры не продаются.")]),
      go: [['kennel', () => _t("Питомник")]] },
    { id: 'glossary', sec: 'battle', title: () => _t("Словарь терминов"), keys: 'словарь термины указатель алфавит список статей',
      body: () => p(_t("Все статьи по алфавиту. Нажмите на название, чтобы открыть."))
        + `<div class="wk-grid">${BASE.filter((a) => a.id !== 'glossary').map((a) => ({ id: a.id, t: String(a.title()) })).sort((x, y) => x.t.localeCompare(y.t, 'ru')).map((a) => wl(a.id, a.t)).join(' ')}</div>`,
      go: [] },
    { id: 'market', sec: 'home', title: () => _t("Торговые ряды и странствующий торговец"), keys: 'рынок торговые ряды лоты продажа торговец купцы комиссия',
      body: () => p(_t("В Торговых рядах вы выставляете вещи, ресурсы, расходники и боеприпасы: базовый лимит {0 лота|лотов|лотов} одновременно. Лоты покупают странствующие купцы. Сбор за выставление — базовые {1}%; улучшение Ратуши снижает его.", [Market.MAX_LOTS, pct(Market.FEE)])) + marketDiagrams()
        + p(_t("Странствующий торговец приходит раз в {0 дня|дней|дней} на {1 день|дня|дней} (вкладка «Торговец» в Торговых рядах) и меняет редкие товары на ресурсы. Товаров четыре, у всех игроков одинаковых, и каждый можно купить один раз за визит.", [Trader.CYCLE, Trader.STAY])),
      go: [['market', () => _t("Торговые ряды")]] },
    { id: 'hunt', sec: 'world', title: () => _t("Охота, события недели и осада"), keys: 'охота редкий зверь события недели осада деревни похитители башни забор бонус',
      body: () => `<h4 class="wk-fam">${_t("Охота за редким зверем")}</h4>`
        + huntDiagrams()
        + p(_t("Раз в {0 дня|дней|дней} на карте на {1 день|дня|дней} появляется блуждающий редкий зверь ({2}) и уходит. Зверь один на всех игроков с одной картой.", [RareHunt.CYCLE, RareHunt.STAY, RareHunt.SPECIES.map((id) => Bestiary.MONSTERS[id].name).join(', ')]))
        + p(_t("За победу: монеты (втрое больше обычного тайника), {0} и трофей — счётчик побед над каждым видом хранится в зале трофеев.", [RareHunt.reward(1).res.map(([k, n]) => `${esc(Bestiary.RESOURCES[k].name)} ×${n}`).join(', ')]))
        + `<h4 class="wk-fam">${_t("События недели")}</h4>`
        + p(_t("Каждую неделю (с понедельника) в деревне идёт одно событие с небольшим бонусом, они меняются по кругу:")) + ul(Events.LIST.map((e) => `<b>${esc(e.name())}</b>: ${esc(e.desc())}`))
        + `<h4 class="wk-fam">${_t("Осада деревни")}</h4>`
        + p(_t("Раз в сутки (после {0 победы|побед|побед}) к воротам приходит волна существ из вашей зоны. Башни у ворот ослабляют врагов перед боем, забор держит осаду дольше и прячет часть добычи; всё растёт с уровнем Ратуши (до {1}). Если время вышло, враги уносят часть монет и ресурсов и убегают: «похитители» стоят на карте ещё {2 минута|минуты|минут}, победа над ними возвращает добычу.", [Siege.MIN_WINS, Siege.HALL_MAX, Siege.LOOT_MIN]))
        + p(_t("В волне {0 существо|существа|существ}, а на высоких цветах — до {1}. Башни снимают с каждого врага {2}% здоровья на Ратуше 0 и {3}% на Ратуше {4}; осада длится {5 минута|минуты|минут} на Ратуше 0 и {6} на Ратуше {4}; воры уносят {7}% добычи на Ратуше 0 и {8}% на Ратуше {4}.", [Siege.size(1), Siege.size(10), pct(Siege.defense(0).volley), pct(Siege.defense(Siege.HALL_MAX).volley), Siege.HALL_MAX, Siege.defense(0).minutes, Siege.defense(Siege.HALL_MAX).minutes, pct(Siege.defense(0).theft), pct(Siege.defense(Siege.HALL_MAX).theft)])),
      go: [] },
    { id: 'story', sec: 'world', title: () => _t("Сюжет: Осколки Великого Сердца"), keys: 'сюжет осколки сердце стражи боссы дракон бобёр летопись',
      body: () => p(_t("Великое Сердце Грани раскололось, и самые крупные осколки достались сильнейшим существам — стражам своих земель. Бобёр-хранитель в Библиотеке ведёт летопись: кто владеет осколком и где его искать."))
        + p(_t("Стражей четыре, по одному на полосу цветов 2, 4, 6 и 8. Страж — обычное существо своего вида, но в {0 раз|раза|раз} крепче и сильнее, с короной на карте. Его можно побеждать снова, но осколок даётся один раз.", [Story.HP_MULT]))
        + storyDiagram(),
      go: [] },
    { id: 'daily', sec: 'home', title: () => _t("Ежедневные награды"), keys: 'ежедневные лента заходов поручение библиотеки лотерея билет таверна головоломка дня серия',
      body: () => dailyDiagram() + ul([_t("<b>Лента заходов</b>: за каждый день, когда вы заходите, можно забрать одну из {0 награды|наград|наград} ленты. Пропуск ничего не сбрасывает, лента продолжается с того же места. За каждую полную неделю подряд — добавка {1}.", [Streak.REWARDS.length, Streak.WEEK_BONUS]), _t("<b>Поручение Библиотеки</b>: бобёр-хранитель даёт одно поручение в сутки: выиграть {0 бой|боя|боёв} за день", [Daily.LIB_GOAL]), _t("<b>Билет лотереи</b> в Таверне: один в сутки, беспроигрышный (любой исход что-то даёт), но в среднем отдача ниже цены, джекпот редок ({0}%).", [pct(Daily.TABLE.find((r) => r.kind === 'jackpot').chance)]), _t("<b>Головоломка дня</b>: одно поле на всех, 8 ходов, цель — набрать побольше очков (1–3 звезды).")])
        + p(_t("Границы суток считаются по местному времени игрока.")),
      go: [] },
    { id: 'compass', sec: 'gear', title: () => _t("Компас и путевой дневник"), keys: 'компас стрелка домой метка пояс дневник телепорт',
      body: () => p(_t("Стрелка компаса — расходник-телепорт: «домой» (к Ратуше) или «к метке» (на любую поставленную метку). Работают и хранятся только с надетым Поясом: запас каждого вида — {0} плюс цвет пояса.", [Compass.CAP_BASE]))
        + compassDiagram()
        + p(_t("Путевой дневник — одноразовый предмет, его делает Бобёр в Библиотеке. С ним метки на карте можно называть.")),
      go: [] },
    { id: 'bank', sec: 'home', title: () => _t("Банк"), keys: 'банк вклад проценты ставка серия',
      body: () => p(_t("В Банке можно положить монеты под проценты. Каждый день серии добавляет {0}%, потолок {1}% в сутки. Проценты зачисляются при заходе в новые сутки. Базовый предел вклада — {2}, он растёт с уровнем героя.", [(Bank.RATE_STEP * 100).toFixed(1), pct(Bank.RATE_MAX), Bank.CAP])) + bankDiagram(),
      go: [] },
    { id: 'crafts', sec: 'home', title: () => _t("Промыслы"), keys: 'промыслы мельница питомник библиотека помол переписка корм',
      body: () => p(_t("Промысел: «поставил, вернулся, забрал». Он занимает время (в том числе пока игра закрыта), стоит монет и возвращает чуть больше. В сутки не больше {0 сбора|сборов|сборов} на дело.", [Crafts.DAILY])) + craftsDiagram()
        + ul(Crafts.IDS.map((id) => _t("<b>{0}</b>: {1} ч. {2}", [esc(Crafts.JOBS[id].name()), Crafts.JOBS[id].hours, esc(Crafts.JOBS[id].desc())]))),
      go: [] },
    { id: 'house', sec: 'home', title: () => _t("Дом и зал трофеев"), keys: 'дом украшения зал трофеев титулы хозяин дома коллекционер',
      body: () => p(_t("Дом украшают на {0} местах: {1}. Всего {2 украшение|украшения|украшений} за монеты. Силы они не дают, это просто красиво. Заполнив все места, вы получите титул «Хозяин дома»; 10 украшений в коллекции — «Коллекционер». Зал трофеев показывает ваши трофеи и медали.", [Decor.SLOTS.length, Decor.SLOTS.map((s) => Decor.SLOT_NAME[s]()).join(', '), Decor.ITEMS.length])) + houseDiagram(),
      go: [] },
    { id: 'mail', sec: 'home', title: () => _t("Почта и журнал судьбы"), keys: 'почта письма подарок журнал судьбы хроника',
      body: () => p(_t("Письма приходят от жителей деревни и от самой игры, когда выполнено условие: первая победа, уровень, медали и так далее. К части писем приложен подарок, его забирают один раз. Всего писем в игре: {0}.", [Mail.LETTERS.length]))
        + p(_t("Журнал судьбы героя — хроника больших событий, которую можно листать.")),
      go: [] },
    { id: 'tourney', sec: 'games', title: () => _t("Тени, дуэли и турниры"), keys: 'дуэль тень турнир живые игроки сетка ранг награда рейтинг сезон',
      body: () => p(_t("Тень — копия героя другого игрока: в карточке только ник, народ, уровень, ранг арены и вещи, личных данных нет. Бои с тенями идут на арене, ранги и титулы описаны в статьях об арене."))
        + p(_t("В турнире нужно записаться, дождаться боя по сетке и получить итоги и награду. Живые бои идут через сервер. За каждый выигранный раунд платят монеты, победитель получает намного больше и титул чемпиона."))
        + `<h4 class="wk-fam">${_t("Ранги живых боёв")}</h4>`
        + ul(Tourney.PVP_RANKS.map((r) => _t("<b>{0}</b>: от {1 победы|побед|побед} над настоящими игроками", [esc(_t(r.name)), r.at])))
        + p(_t("Победы подтверждает сервер квитанциями. В конце недели и месяца тройка лучших получает награду, а за первое место ещё и титул.")),
      go: [['arena', () => _t("Арена")]] },
    { id: 'trophyelix', sec: 'world', title: () => _t("Трофейные эликсиры существ"), keys: 'эликсиры существо победило забирает пьёт трофей',
      body: () => p(_t("Если существо победило героя на карте, оно забирает у него эликсиры (от 1 до {0 штуки|штук|штук} по цвету существа) и пьёт их в следующих боях, пока его не победят. Тогда всё, что не выпито, возвращается герою.", [Trophy.MAX_TAKE]))
        + p(_t("Существа ценят силу, броню, блок и жизнь. Жизнь они пьют, когда ХП осталось меньше {0}%.", [pct(Trophy.HEALTH_BELOW)])) + trophyDiagram(),
      go: [] },
    { id: 'spellcolors', sec: 'battle', title: () => _t("Магии по цветам"), keys: 'магии цвета слоты открытие заклинания таблица',
      body: () => p(_t("Заклинания открываются с началом цвета. В бой берётся не больше {0 магии|магий|магий}; ещё по слоту добавляется на цветах {1}.", [slotInfo().base, slotInfo().steps]))
        + Tiers.LIST.map((t, i) => {
          const list = ['lightning'].concat(Object.keys(Balance.spellUnlock)).filter((k) => Math.ceil((Balance.spellUnlock[k] || 1) / 10) === i + 1 && MAGICS[k]);
          return list.length ? `<h4 class="wk-fam">${_t("Цвет {0}: {1}", [i + 1, esc(t.name)])}</h4>` + ul(list.map((k) => `${typeof spellIconHtml === 'function' ? '<span class="wk-spell">' + spellIconHtml(k, 'wsc-' + k) + '</span>' : ''}<b>${esc(MAGICS[k].name)}</b>: ${esc(MAGICS[k].tip || '')}`)) : '';
        }).join(''),
      go: [] },
    { id: 'residents', sec: 'home', title: () => _t("Жители и поручения"), keys: 'жители поручения задания трактирщик мельник маяк старьёвщик алхимик награда',
      body: () => p(_t("Жители деревни дают поручения с наградами. Строка «Следующая цель» внизу карты подскажет, что делать сейчас.")) + residentsDiagram()
        + Object.entries(BLD_NPC).map(([bid, npc]) => {
          const b = HexMap.BUILDINGS[bid]; if (!b) return '';
          const qs = (typeof Quests !== 'undefined' ? Quests.LIST : []).filter((q) => q.giver === bid);
          return `<div class="wk-resident">${img('npc/' + npc + '-portrait', 'wk-portrait')}<div><b>${wl('b:' + bid, b.name)}</b><div>${esc(b.desc || '')}</div>${qs.length ? ul(qs.map((q) => `<b>${esc(q.title)}</b>: ${esc(q.desc)}${q.rewardText ? ' — ' + esc(q.rewardText) : ''}`)) : ''}</div></div>`;
        }).join(''),
      go: [] },
    { id: 'zones', sec: 'world', title: () => _t("Зоны мира"), keys: 'зоны карта цвета существа босс побережье подземелье башня',
      body: () => p(_t("Мир делится на зоны по цветам: чем дальше от деревни, тем выше цвет существ. В каждой зоне есть свой хозяин зоны."))
        + zoneDiagrams()
        + ul(Object.entries(HexMap.ZONES).map(([z, d]) => `<b>${_t("Цвет {0}: {1}", [d.tier, esc(Tiers.get(d.tier).name)])}</b> — ${_t("хозяин зоны:")} ${mLink(d.species)}`))
        + p(`${_t("Подземелье и башня — отдельные места с туманом; подробности:")} ${wl('dungeon', _t("Подземелье и скорпионы"))}`)
        + p(_t("На побережье стоят цветные сундуки; ключи даёт тюлень на маяке, старьёвщик и алхимик. Серебряный сундук на дне открывается после трёх цветных.")),
      go: [] },
    { id: 'peoples', sec: 'world', title: () => _t("Четыре народа"), keys: 'народы фракции люди гномы эльфы ящеры герой способность',
      body: () => p(_t("Перед игрой вы выбираете народ: у каждого свой родной цвет камней, способность в бою и особая выгода."))
        + p(_t("Новые приёмы действуют в одиночных боях; правила живого сетевого боя пока прежние."))
        + peoplesDiagram()
        + Object.entries(Factions.LIST).map(([fid, f]) => `<div class="wk-resident">${img('ui/emblem-' + fid, 'wk-portrait')}<div><b>${esc(f.name)}</b> — ${esc(f.people)}<div>${esc(f.desc)}</div><div><b>${_t("Способность")}:</b> ${esc(Factions.abilityFor(f).name)} — ${esc(Factions.abilityFor(f).desc)}</div><div><b>${_t("Выгода")}:</b> ${esc(f.perkText)}</div></div></div>`).join(''),
      go: [] },
    { id: 'ranks', sec: 'games', title: () => _t("Ранги арены"), keys: 'ранги арена звёзды титулы бронза серебро медали',
      body: () => p(_t("За победы над тенями на арене вы получаете звёзды ({0} на ранг) и поднимаетесь в рангах; за ранги даются титулы и награды.", [World.STARS]))
        + rankDiagram() + `<div class="wk-grid">${World.RANKS.map((r, i) => `<div class="wk-card">${img('ui/rank-' + (i + 1), 'wk-portrait')}<span>${esc(r)}</span></div>`).join('')}</div>`,
      go: [['arena', () => _t("Арена")]] },
    { id: 'supplylist', sec: 'gear', title: () => _t("Расходники, стрелы и эликсиры"), keys: 'расходники зелья стрелы боеприпасы эликсиры свитки пыль каталог',
      body: () => p(_t("Всё, что берётся в бой и тратится: расходники ранца, боеприпасы и эликсиры Алхимика.")) + supplyDiagrams()
        + `<h4 class="wk-fam">${_t("Расходники")}</h4><div class="wk-grid">${Object.keys(Gear.CONSUMABLES).map((id) => card('c:' + id, 'items/' + id, Gear.CONSUMABLES[id].name)).join('')}</div>`
        + `<h4 class="wk-fam">${_t("Стрелы и снаряды")}</h4><div class="wk-grid">${Object.keys(Ammo.CATALOG).map((id) => card('a:' + id, 'items/ammo-' + id, Ammo.CATALOG[id].name)).join('')}</div>`
        + `<h4 class="wk-fam">${_t("Эликсиры")}</h4><div class="wk-grid">${Object.keys(Elixirs.KINDS).map((id) => card('x:' + id, 'items/elx-' + id, Elixirs.KINDS[id].name)).join('')}</div>`,
      go: [['alchemist', () => _t("Алхимик")]] },
    { id: 'buildinglist', sec: 'home', title: () => _t("Здания: каталог"), keys: 'здания деревня снаружи внутри лавка кузница таверна дом каталог',
      body: () => p(_t("Все здания деревни и побережья: как они выглядят снаружи и что внутри. Нажмите на здание, чтобы узнать подробнее."))
        + `<div class="wk-grid">${buildingIds().map((id) => card('b:' + id, 'map/' + id, HexMap.BUILDINGS[id].name)).join('')}</div>`,
      go: [] },
  ];

  // ---- Статьи-сущности: на каждое существо, питомца и вещь (создаются из данных игры) ----
  const petIds = () => [...Object.keys(Bestiary.MONSTERS).filter((id) => Pets.isTameableSpecies(id)), ...Object.keys(Pets.HOME), ...Object.keys(Pets.EGGS)].filter((x, i, a) => a.indexOf(x) === i);
  const petName = (id) => (Pets.HOME[id] && Pets.HOME[id].name) || (Pets.EGGS[id] && Pets.EGGS[id].chick) || (Bestiary.MONSTERS[id] && Bestiary.MONSTERS[id].name) || id;
  const facName = (id) => { try { return Factions.get(id).name; } catch (e) { return id; } };
  const dropPct = (x) => (x >= 0.995 ? '100%' : Math.round(x * 100) + '%');
  // Compact characteristic panels: values always come from the game catalogs.
  const factPanel = (facts) => '<div class="wk-facts">' + facts.filter((x) => x && x[1] !== undefined && x[1] !== null).map(([label, value]) =>
    '<div class="wk-fact"><span class="wk-fact-label">' + esc(label) + '</span><strong class="wk-fact-value">' + esc(value) + '</strong></div>').join('') + '</div>';
  const creatureArticle = (id) => {
    const m = Bestiary.MONSTERS[id];
    return { id: 'm:' + id, sec: 'creatures', hidden: true, banner: 'monsters/' + id, title: () => m.name, keys: `${m.family || ''} ${m.name} существо монстр`,
      body: () => {
        const ab = m.ability && Bestiary.ABILITIES[m.ability];
        const drops = (m.drops || []).map(([k, ch, lo, hi]) => `<li>${typeof MonsterArt !== 'undefined' ? MonsterArt.resIcon(k, 1) : ''}<b>${esc(Bestiary.RESOURCES[k] ? Bestiary.RESOURCES[k].name : k)}</b> — ${dropPct(ch)}, ${lo === hi ? lo : lo + '–' + hi}</li>`);
        const tame = Pets.isTameableSpecies(id);
        return p(esc(m.desc || ''))
          + factPanel([[_t("Семейство"), m.family || '—'], [_t("Здоровье"), m.hp], [_t("Сила"), (m.stats && m.stats.power) || 0], [_t("Броня"), (m.stats && m.stats.defense) || 0]])
          + (m.unlock ? p(_t("Появляется после {0 победы|побед|побед}", [m.unlock])) : '')
          + (ab ? p(`<b>${_t("Приём")}:</b> ${wl('abilities', ab.name)} — ${esc(ab.desc)}`) : '')
          + (drops.length ? `<h4 class="wk-fam">${_t("Добыча")}</h4><ul>${drops.join('')}</ul>` : '')
          + (tame ? p(`${_t("Этого зверя можно приручить:")} ${wl('p:' + id, petName(id))}`) : '');
      },
      go: [['best', () => _t("Бестиарий")]] };
  };
  const petArticle = (id) => ({ id: 'p:' + id, sec: 'pets', hidden: true, banner: 'pets/' + id, title: () => petName(id), keys: `питомец ${petName(id)}`,
    body: () => {
      const home = Pets.HOME[id], egg = Pets.EGGS[id];
      const donor = (home && home.donor) || (egg && egg.donor) || id;
      return p(Bestiary.MONSTERS[donor] ? esc(Bestiary.MONSTERS[donor].desc || '') : '')
        + (Pets.isTameableSpecies(id) ? p(_t("Приручается после {0 победы|побед|побед} над этим зверем.", [Pets.TAME_WINS])) : '')
        + (home ? p(_t("Боевой питомец народа: {0}. Получается за игру этим народом.", [esc(facName(home.faction))])) : '')
        + (egg ? p(_t("Высиживается из яйца за {0 бой|боя|боёв}. Яйцо падает с: {1} (шанс {2}%).", [Pets.HATCH_BATTLES, mLink(egg.from), Math.round(Pets.EGG_DROP * 100)])) : '')
        + (Bestiary.MONSTERS[donor] ? p(`${_t("Родственное существо")}: ${mLink(donor)}`) : '')
        + p(_t("Питомцем можно играть вторым полем в бою; чем выше ум питомца, тем лучше он ходит."));
    },
    go: [['kennel', () => _t("Питомник")]] });
  const itemArticle = (id) => {
    const it = Gear.ITEMS[id];
    return { id: 'i:' + id, sec: 'gear', hidden: true, banner: 'items/' + id, title: () => it.name, keys: `${it.name} ${Gear.TYPE_NAMES[it.type] || ''} вещь предмет`,
      body: () => factPanel([[_t("Вид"), Gear.TYPE_NAMES[it.type] || it.type], [_t("Редкость"), Gear.RARITY_NAMES[it.rarity] || it.rarity],
        ...Object.entries(it.stats || {}).map(([k, v]) => [Gear.STAT_NAMES[k] || k, (v >= 0 ? '+' : '') + v]),
        ...(it.cost && Hero.pointsOn() ? [[_t("Очков снаряжения"), it.cost]] : [])])
        + (it.perk && typeof WEAPON_PERK_NAMES !== 'undefined' && WEAPON_PERK_NAMES[it.perk.type] ? p(esc(WEAPON_PERK_NAMES[it.perk.type])) : '')
        + (it.set && Gear.SETS[it.set] ? p(`${_t("Комплект")}: ${wl('sets', Gear.SETS[it.set].name)}`) : '')
        + (it.faction ? p(_t("Подходит народу: {0}", [esc(facName(it.faction))])) : ''),
      go: [['forge', () => _t("Кузница")]] };
  };
  const supplyArticle = (pre, id, name, key, descr, extra) => ({ id: pre + ':' + id, sec: 'gear', hidden: true, banner: key, title: () => name, keys: `${name} расходник боеприпас эликсир`,
    body: () => p(esc(descr())) + (extra ? extra() : ''), go: [pre === 'x' ? ['alchemist', () => _t("Алхимик")] : pre === 'a' ? ['shop', () => _t("Лавка")] : ['shop', () => _t("Лавка")]] });
  const consumableArticle = (id) => { const c = Gear.CONSUMABLES[id]; return supplyArticle('c', id, c.name, 'items/' + id, () => c.desc, () => p(_t("Цена: {0}", [c.price]))); };
  const ammoArticle = (id) => { const a = Ammo.CATALOG[id]; return supplyArticle('a', id, a.name, 'items/ammo-' + id, () => a.desc, () => p(_t("Цена: {0}", [a.price])) + (a.faction ? p(_t("Подходит народу: {0}", [esc(facName(a.faction))])) : '')); };
  const elixirArticle = (id) => { const k = Elixirs.KINDS[id]; return supplyArticle('x', id, k.name, 'items/elx-' + id, () => { try { return Elixirs.describe(id, 1); } catch (e) { return k.name; } }, () => p(_t("Эликсиры варит Алхимик из ресурсов; пьются в бою и ход не тратят."))); };
  const BLD_NPC = { alchemist: 'alchemist', library: 'beaver-library', artistWorkshop: 'crane-artist', tavern: 'goblin-tavern', junker: 'junker', kennel: 'kennel-keeper', jeweler: 'magpie-jeweler', mill: 'mouse-mill', lighthouse: 'seal-lighthouse', shop: 'merchant' };
  const BLD_GO = { forge: 'forge', shop: 'shop', alchemist: 'alchemist', kennel: 'kennel', arena: 'arena', artistWorkshop: 'artistWorkshop', jeweler: 'jeweler', junker: 'junker', library: 'library', lighthouse: 'lighthouse', mill: 'mill', tavern: 'tavern', hunter: 'best' };
  const BLD_ART = { forge: 'forge', shop: 'gear', alchemist: 'elixirs', kennel: 'pets', arena: 'arena', artistWorkshop: 'runes', jeweler: 'gems', library: 'chess', lighthouse: 'lighthouse', hunter: 'bestiary', home: 'gear', junker: 'loot', hall: 'village', bank: 'village' };
  const buildingIds = () => Object.keys(HexMap.BUILDINGS).filter((id) => !HexMap.BUILDINGS[id].soon);
  const buildingArticle = (id) => {
    const b = HexMap.BUILDINGS[id];
    return { id: 'b:' + id, sec: 'home', hidden: true, banner: 'map/' + id, title: () => b.name, keys: `${b.name} здание деревня снаружи внутри`,
      body: () => {
        const inside = 'ui/bg-' + id, npc = BLD_NPC[id] ? 'npc/' + BLD_NPC[id] + '-portrait' : null, rel = BLD_ART[id];
        const need = typeof Unlocks !== 'undefined' && Unlocks.NEED && Unlocks.NEED[id];
        return p(esc(b.desc || ''))
          + (need ? p(_t("Открывается после {0 победы|побед|побед}.", [need])) : p(_t("Доступно с самого начала.")))
          + (hasArt('map/' + id) ? `<h4 class="wk-fam">${_t("Снаружи")}</h4><img class="wk-scene" src="${Art.url('map/' + id)}" alt="" loading="lazy">` : '')
          + (hasArt(inside) ? `<h4 class="wk-fam">${_t("Внутри")}</h4><img class="wk-scene wk-wide" src="${Art.url(inside)}" alt="" loading="lazy">` : '')
          + (npc && hasArt(npc) ? `<h4 class="wk-fam">${_t("Кто здесь")}</h4><div class="wk-npc"><img class="wk-portrait" src="${Art.url(npc)}" alt=""></div>` : '')
          + (rel ? p(`${_t("Подробнее")}: ${wl(rel, (BASE.find((x) => x.id === rel) || { title: () => rel }).title())}`) : '');
      },
      go: BLD_GO[id] ? [[BLD_GO[id], () => b.name]] : [] };
  };
  let ALL = null;
  const all = () => ALL || (ALL = BASE.concat(Object.keys(Bestiary.MONSTERS).map(creatureArticle), petIds().map(petArticle), Object.keys(Gear.ITEMS).map(itemArticle), Object.keys(Gear.CONSUMABLES).map(consumableArticle), Object.keys(Ammo.CATALOG).map(ammoArticle), Object.keys(Elixirs.KINDS).map(elixirArticle), buildingIds().map(buildingArticle)));
  const cache = new Map();
  // Картинка-шапка статьи и связанные статьи.
  const BANNER = { battle: 'bg-battle', xp: 'hero-panel', loot: 'bg-bag', pair: 'bg-kennel', magic: null, abilities: null, stats: 'bg-herocard', creatures: 'map-overview',
    dungeon: null, gear: 'bg-home', resources: 'bg-trader', sets: 'bg-shop', forge: 'bg-forge', runes: 'bg-artistWorkshop', gems: 'bg-jeweler', buildings: 'bg-village',
    village: 'bg-village', pets: 'bg-kennel', elixirs: 'bg-alchemist', lighthouse: 'bg-lighthouse', chess: 'bg-library', arena: 'bg-arena' };
  const SEE = { battle: ['field', 'effects', 'magic', 'stats', 'xp', 'loot'], field: ['battle', 'magic', 'stats'], effects: ['abilities', 'magic', 'stats'], start: ['battle', 'field', 'xp', 'craft', 'economy', 'daily', 'story'], market: ['economy', 'itemlist'], hunt: ['creatures', 'village', 'daily'], story: ['zones', 'creatures'], daily: ['market', 'hunt', 'bank'], compass: ['gear', 'zones'], bank: ['economy', 'daily'], crafts: ['pets', 'economy'], house: ['village'], mail: ['residents'], tourney: ['arena', 'ranks'], trophyelix: ['elixirs', 'creatures'], economy: ['craft', 'village', 'forge'], craft: ['forge', 'runes', 'gems', 'economy'], petcare: ['pets', 'petlist', 'elixirs'], xp: ['battle', 'creatures', 'gear'], loot: ['resources', 'forge', 'creatures'], pair: ['pets', 'battle'], magic: ['spellcolors', 'battle', 'stats', 'xp'], spellcolors: ['magic', 'battle'], talents: ['stats', 'xp', 'spellcolors'], residents: ['buildinglist', 'buildings'], zones: ['creatures', 'dungeon', 'bestiary'], peoples: ['stats', 'sets'], ranks: ['arena'],
    abilities: ['creatures', 'battle'], stats: ['talents', 'gear', 'sets', 'runes'], creatures: ['bestiary', 'abilities', 'loot', 'dungeon'], dungeon: ['resources', 'gems', 'sets'], gear: ['sets', 'forge', 'runes', 'resources'],
    resources: ['forge', 'dungeon', 'elixirs'], sets: ['gear', 'forge', 'dungeon'], forge: ['resources', 'gear', 'runes'], runes: ['gear', 'forge'], gems: ['dungeon', 'gear'], buildings: ['buildinglist', 'village', 'pets'], buildinglist: ['buildings', 'village'],
    village: ['buildings'], bestiary: ['creatures', 'abilities', 'loot'], petlist: ['pets', 'pair'], itemlist: ['sets', 'gear', 'forge', 'supplylist'], supplylist: ['elixirs', 'itemlist', 'resources'], pets: ['pair', 'elixirs'], elixirs: ['resources', 'battle'], lighthouse: ['buildings'], chess: ['arena'], arena: ['battle', 'sets'] };
  // Связи по словам: основа слова → статья. Первое упоминание в статье превращается в ссылку.
  const TERMS = () => [[_t("заклинани"), 'magic'], [_t("комплект"), 'sets'], [_t("ресурс"), 'resources'], [_t("минерал"), 'resources'], [_t("кузниц"), 'forge'], [_t("рун"), 'runes'],
    [_t("самоцвет"), 'gems'], [_t("питомц"), 'pets'], [_t("эликсир"), 'elixirs'], [_t("подземель"), 'dungeon'], [_t("характеристик"), 'stats'], [_t("приём"), 'abilities'],
    [_t("опыт"), 'xp'], [_t("маяк"), 'lighthouse'], [_t("шахмат"), 'chess'], [_t("арен"), 'arena'], [_t("здани"), 'buildings'], [_t("деревн"), 'village'], [_t("добыч"), 'loot']];
  function linked(a) {
    let html = a.body();
    const done = new Set([a.id]);
    for (const [stem, id] of TERMS()) {
      if (done.has(id) || !stem) continue;
      const re = new RegExp('(^|[^а-яёa-z])(' + stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[а-яёa-z]*)', 'i');
      let hit = false, inB = false;
      html = html.replace(/(<[^>]+>)|([^<]+)/g, (m, tag, txt) => {
        if (tag) { if (/^<(b|h4)[ >]/i.test(tag)) inB = true; else if (/^<\/(b|h4)>/i.test(tag)) inB = false; return m; }
        if (hit || inB || !txt) return m;
        return txt.replace(re, (mm, pre, word) => { hit = true; return pre + `<button type="button" class="wk-link" data-wart="${id}">${word}</button>`; });
      });
      if (hit) done.add(id);
    }
    return html;
  }
  // 2.2.7: общий поиск (Вики, Лавка, Бестиарий): «ё» = «е», окончания не мешают («питомцы» находит «питомец», «кузнице» — «кузница»),
  // короткие слова (до 3 букв) ищутся только с начала слова, чтобы «еж» не находился в «между».
  const qnorm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');
  const qstem = (w) => (w.length > 5 ? w.slice(0, -2) : w.length > 4 ? w.slice(0, -1) : w);
  const qwords = (q) => qnorm(q).split(/\s+/).filter(Boolean);
  const qhit = (h, w) => (w.length <= 3 ? (' ' + h).replace(/[^a-zа-я0-9]/g, ' ').includes(' ' + w) : (h.includes(w) || h.includes(qstem(w))));
  const qmatch = (hay, q) => { const h = qnorm(hay); return qwords(q).every((w) => qhit(h, w)); };
  const text = (a) => { if (!cache.has(a.id)) cache.set(a.id, qnorm(a.title() + ' ' + a.keys + ' ' + a.body().replace(/<[^>]+>/g, ' '))); return cache.get(a.id); };
  function search(q) {
    const words = qwords(q);
    if (!words.length) return BASE;
    const hits = all().filter((a) => { const t = text(a); return words.every((w) => qhit(t, w)); });
    const inTitle = (a) => { const t = qnorm(a.title()); return words.every((w) => qhit(t, w)) ? 0 : 1; };
    return hits.map((a, i) => [a, inTitle(a), i]).sort((x, y) => x[1] - y[1] || x[2] - y[2]).map((x) => x[0]);   // названия, совпавшие с запросом, — выше
  }
  const find = (id) => all().find((a) => a.id === id);
  return { get ARTICLES() { return all(); }, BASE, SECTIONS, search, qmatch, find, linked, battleSamples, combatExample, banner: (a) => a.banner || (BANNER[a.id] ? 'ui/' + BANNER[a.id] : null), see: (a) => (SEE[a.id] || { m: ['bestiary', 'abilities'], p: ['petlist', 'pets'], i: ['itemlist', 'sets'], c: ['supplylist', 'elixirs'], a: ['supplylist', 'abilities'], x: ['supplylist', 'elixirs'], b: ['buildinglist', 'buildings', 'village'] }[a.id.slice(0, 1)] || []).map(find).filter(Boolean), img };
})();
if (typeof module !== 'undefined') module.exports = Wiki;
