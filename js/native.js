'use strict';
const HMView=(()=>{
 const N=6, host={main:true}, MAGIC_TYPES=GEM_TYPES.slice(0,3);
 const boardEl=document.getElementById('board'),timerEl=document.getElementById('turn-timer');
 const fEl=s=>document.getElementById('fighter-'+s),fighters={};
 let turnTimerLeft=0;
 const tierColor=t=>Tiers.get(t).color,tierChip=(t,_,l)=>'<span class="hero-lvl">ур. '+l+'</span>';
function buildFighter(side) {
  const f = fighters[side];
  const el = fEl(side);
  el.classList.remove('dead', 'active');
  // Чёрные камни не считаем: они только наносят урон.
  const counters = MAGIC_TYPES.map((t) =>
    `<div class="counter" data-type="${t}" title="${GEM_NAMES[t]}">${GEM_SVG[t]}<b>0</b></div>`).join('');
  // Уровень противника стоит прямо рядом с его именем. Имя — в своём .fname (сжимается и обрезается
  // многоточием, если не помещается), чтобы строка с именем никогда не переносилась на вторую
  // строку — иначе карточки игрока и противника оказались бы разной высоты (см. .fighter .name).
  const nameRow = side === 'right'
    ? _t("<div class=\"name\"><span class=\"fname\" style=\"color:{0}\" title=\"{1}\">{2}</span> {3}</div>", [tierColor(f.tier), f.name, f.name, tierChip(f.tier, 0, f.lvl)])
    : _t("<div class=\"name\"><span class=\"fname\" title=\"{0}\">{1}</span> <span class=\"hero-lvl\" title=\"Уровень героя\">ур. {2}</span></div>", [f.name, f.name, f.level || 1]);
  el.innerHTML = _t("\n    <div class=\"avatar\" title=\"Открыть ранец и экипировку\"></div>\n    {0}\n    <div class=\"hpbar\"><i></i><span class=\"hptext\"></span></div>\n    <div class=\"counters\">{1}</div>\n    <div class=\"gearrow\" title=\"Открыть ранец и экипировку\"></div>\n    <div class=\"statline\"></div>\n    {2}\n    <div class=\"badge\"></div>\n    {3}\n    {4}", [nameRow, counters, '', side === 'left' ? '<div class="pet-panel" id="pet-panel" hidden><div class="name"><span class="fname"></span></div><div class="hpbar"><i></i><span class="hptext"></span></div></div>' : '', side === 'right' ? '<div class="pet-panel clone-panel" id="clone-panel" hidden><div class="clone-av"></div><div class="clone-body"><div class="name"><span class="fname"></span></div><div class="hpbar"><i></i><span class="hptext"></span></div></div></div>' : '']);

  { // 1.8.1: на телефоне вместо «ур. N» / «Ур.N Цвет» — цифра в кружке цвета уровня (CSS .lv-dot)
    const dotTier = side === 'right' ? f.tier : Hero.tierFor(f.level || 1), tc = Tiers.get(dotTier), nm = el.querySelector('.name');
    if (nm && tc) nm.insertAdjacentHTML('afterbegin', `<span class="lv-dot" style="--t:${tc.color};--ti:${tc.ink}" aria-hidden="true">${side === 'right' ? (f.lvl || f.tier) : (f.level || 1)}</span>`);
  }
  miniCounters(side);
}
function buildBoard() {
  boardEl.innerHTML = '';
  const bg = document.createElement('div');
  bg.className = 'cell-bg';
  for (let i = 0; i < N * N; i++) bg.appendChild(document.createElement('i'));
  boardEl.appendChild(bg);
  // Неяркое бело-голубоватое свечение, бегущее по швам между плитками (не по самим камням), пока ходит
  // игрок — тонкая полоска света пробегает вдоль каждой линии сетки, N+1 по горизонтали и по вертикали
  // (см. .turn-glow в CSS). Разный animation-delay на каждой линии — чтобы не мигали все разом.
  const glow = document.createElement('div');
  glow.className = 'turn-glow';
  for (let i = 0; i <= N; i++) {
    const h = document.createElement('i');
    h.className = 'seam seam-h';
    h.style.top = (i * 100 / N) + '%';
    h.appendChild(document.createElement('b')).style.animationDelay = (i * 0.22).toFixed(2) + 's';   // 2.3.9: искра — отдельный узел, едет через transform (см. css)
    glow.appendChild(h);
    const v = document.createElement('i');
    v.className = 'seam seam-v';
    v.style.left = (i * 100 / N) + '%';
    v.appendChild(document.createElement('b')).style.animationDelay = (i * 0.22 + 0.5).toFixed(2) + 's';
    glow.appendChild(v);
  }
  boardEl.appendChild(glow);
  const cross = document.createElement('div');
  cross.className = 'cross';
  cross.hidden = true;
  cross.innerHTML = '<i class="row"></i><i class="col"></i><i class="sq"></i>';
  boardEl.appendChild(cross);
  const lk = document.createElement('div');
  lk.className = 'locks';
  boardEl.appendChild(lk);
}
function createTile(data, r, c, fromRow = null) {
  const el = document.createElement('div');
  el.className = 'tile';
  const badge = data.value > 1 ? `<span class="mult x${data.value}">x${data.value}</span>` : '';
  el.innerHTML = `<div class="gem">${GEM_SVG[data.type]}${badge}</div>`;
  const tile = { type: data.type, ti: data.ti, value: data.value, el };
  boardEl.appendChild(el);
  if (fromRow === null) {
    setPos(tile, r, c);
  } else {
    el.classList.add('no-anim');
    setPos(tile, fromRow, c);
    void el.offsetWidth;
    el.classList.remove('no-anim');
    setPos(tile, r, c);
  }
  return tile;
}
function setPos(tile, r, c) {
  tile.el.style.transform = `translate(${c * 100}%, ${r * 100}%)`;
  // угловые клетки: резной угол рамки закрывает номинал, поэтому значок переезжает на противоположную диагональ
  const last = N - 1;
  tile.el.classList.toggle('corner-br', r === last && c === last);
  tile.el.classList.toggle('corner-tr', r === 0 && c === last);
  tile.el.classList.toggle('corner-bl', r === last && c === 0);
  tile.el.classList.toggle('corner-tl', r === 0 && c === 0);
}
function renderTurnTimer() {
  if (!timerEl) return;
  timerEl.hidden = false;
  // 1.6.4 (WIP-03): на узком экране видно только «28 с», полная фраза — в aria-label и на широком экране
  const full = _t("Ход истекает через {0} с", [turnTimerLeft]);
  timerEl.setAttribute('role', 'timer'); timerEl.setAttribute('aria-label', full);
  timerEl.innerHTML = '<span class="tt-lead" aria-hidden="true">' + _t("Ход истекает через") + ' </span><b class="tt-n" aria-hidden="true">' + _t("{0} с", [turnTimerLeft]) + '</b>';
  timerEl.classList.toggle('low', turnTimerLeft <= 10);
}
function miniCounters(side) {
  if (!host.main) return;
  const center = document.querySelector('.arena .center'), src = fEl(side).querySelector('.counters');
  if (!center || !src) return;
  let box = center.querySelector('.mini-cnt');
  if (!box) { box = document.createElement('div'); box.className = 'mini-cnt'; box.setAttribute('aria-hidden', 'true'); box.innerHTML = '<span class="mc mc-left"></span><span class="mc mc-right"></span>'; center.appendChild(box); }
  box.querySelector(side === 'left' ? '.mc-left' : '.mc-right').innerHTML = [...src.querySelectorAll('.counter')].map((d) => `<i class="mc-i" data-type="${d.dataset.type}">${d.querySelector('svg') ? d.querySelector('svg').outerHTML : ''}<b>${d.querySelector('b').textContent}</b></i>`).join('');
}
function showFloat(side, text, cls) {
  const fighter = fEl(side);
  if (!fighter) return;
  let stack = fighter.querySelector('.battle-notices');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'battle-notices';
    fighter.appendChild(stack);
  }
  // Повторяющиеся эффекты обновляют подпись; разные эффекты не перекрывают друг друга.
  for (const old of Array.from(stack.children)) if (old.dataset.kind === cls) old.remove();
  while (stack.children.length >= 3) stack.firstElementChild.remove();
  const s = document.createElement('div');
  s.className = 'dmg battle-notice ' + cls;
  s.dataset.kind = cls;
  s.textContent = text;
  stack.appendChild(s);
  setTimeout(() => { s.remove(); if (!stack.children.length) stack.remove(); }, 1150);
}
function renderCounters(side, bumped = []) {
  const f = fighters[side];
  for (const d of fEl(side).querySelectorAll('.counter')) {
    d.querySelector('b').textContent = f.counts[d.dataset.type];
    if (bumped.includes(d.dataset.type)) {
      d.classList.remove('bump');
      void d.offsetWidth;
      d.classList.add('bump');
    }
  }
  miniCounters(side);

}

const nameFitKey = new WeakMap();
function fitFighterNames() {
  for (const el of document.querySelectorAll('.fighter .fname')) {
    const key = el.textContent + '|' + el.clientWidth + '|' + el.clientHeight;
    if (nameFitKey.get(el) === key) continue;
    const over = () => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
    el.style.removeProperty('font-size'); el.style.removeProperty('-webkit-line-clamp'); el.style.setProperty('overflow-wrap', 'normal', 'important');   // слово целиком, без разрыва посередине
    const u = parseFloat(document.body.style.getPropertyValue('--u')) || 1;   // масштаб горизонтальной раскладки
    let fs = parseFloat(getComputedStyle(el).fontSize) || 13;
    const base = fs, step = 0.5 * u;
    for (let i = 0; i < 16 && fs > 10 * u && over(); i++) { fs -= step; el.style.fontSize = fs + 'px'; }   // сначала две строки, шрифт не меньше 10px
    if (over()) {                                          // не влезло — разрешаем три строки и снова уменьшаем (до 7px)
      el.style.setProperty('-webkit-line-clamp', '3', 'important'); fs = Math.min(base, 12 * u); el.style.fontSize = fs + 'px';
      for (let i = 0; i < 16 && fs > 7 * u && over(); i++) { fs -= step; el.style.fontSize = fs + 'px'; }
    }
    if (el.scrollWidth > el.clientWidth + 1) el.style.removeProperty('overflow-wrap');   // одно слово шире карточки даже мелким шрифтом — допускаем перенос внутри слова
    nameFitKey.set(el, el.textContent + '|' + el.clientWidth + '|' + el.clientHeight);
  }
}
let fitBusy = false;
let boardScale = 100;
if (host.main) { try { const saved=Number(localStorage.getItem('wip-board-scale')); if([60,70,80,90,100].includes(saved)) boardScale=saved; } catch(e){} }
function mountBoardScale() {
  if (!host.main) return;
  const bar=document.querySelector('.game:not(.duo-hidden) .bar .btns');
  if (!bar || document.querySelector('.board-scale-control')) return;
  const wrap=document.createElement('span'); wrap.className='board-scale-control';
  const trigger=document.createElement('button'); trigger.type='button'; trigger.className='board-scale-trigger'; trigger.setAttribute('aria-expanded','false'); trigger.title=_t("Размер игрового поля");
  const panel=document.createElement('span'); panel.className='board-scale-panel'; panel.hidden=true; panel.setAttribute('role','group'); panel.setAttribute('aria-label',_t("Размер игрового поля"));
  const setOpen=on=>{panel.hidden=!on;trigger.setAttribute('aria-expanded',String(on));};
  trigger.addEventListener('click',()=>setOpen(panel.hidden));
  document.addEventListener('pointerdown',ev=>{if(!wrap.contains(ev.target))setOpen(false);});
  wrap.addEventListener('keydown',ev=>{if(ev.key==='Escape'){ev.stopPropagation();setOpen(false);trigger.focus();}});
  const label=document.createElement('button'); label.type='button'; label.className='board-scale-value'; label.title=_t("Автоматический размер поля");
  const minus=document.createElement('button'),plus=document.createElement('button');
  minus.type=plus.type='button'; minus.textContent='−';plus.textContent='+';
  minus.setAttribute('aria-label',_t("Уменьшить поле")); plus.setAttribute('aria-label',_t("Увеличить поле"));
  function update(n) { boardScale=Math.max(60,Math.min(100,n)); label.textContent=boardScale+'%';trigger.textContent=_t("Поле")+' '+boardScale+'%';minus.disabled=boardScale===60;plus.disabled=boardScale===100;try{localStorage.setItem('wip-board-scale',String(boardScale));}catch(e){} fitBattleHeight();requestAnimationFrame(fitFighterNames); }
  minus.addEventListener('click',()=>update(boardScale-10));plus.addEventListener('click',()=>update(boardScale+10));label.addEventListener('click',()=>update(100));
  label.textContent=boardScale+'%';minus.disabled=boardScale===60;plus.disabled=boardScale===100;
  trigger.textContent=_t("Поле")+' '+boardScale+'%'; panel.append(minus,label,plus); wrap.append(trigger,panel);bar.append(wrap);
}
function fitBattleHeight() {
  if (!host.main || fitBusy) return;
  const b = document.body;
  fitBusy = true;
  try {
    b.style.setProperty('--board-scale', String(boardScale / 100));
    b.style.removeProperty('--board');
    // 2.2.9 mobile dock: mobile CSS already sizes the board from available viewport;
    // the legacy scroll-height fitter must not unexpectedly shrink it.
    if (b.classList.contains('phone') && !document.body.classList.contains('old-dock')) return;
    if (!b.classList.contains('mode-battle') || !b.classList.contains('ui-columns')) return;   // прежние оформления 1 и 2 — длинная страница с прокруткой, их не трогаем
    const H = () => Math.max(document.documentElement.scrollHeight, b.scrollHeight);
    mountBoardScale();
    const start = boardEl.getBoundingClientRect().width;
    let size = start;
    if (!b.classList.contains('phone') && boardScale < 100 && start > 0) {
      size=Math.max(150,Math.floor(start*boardScale/100));
      b.style.setProperty('--board',size+'px');
    }
    let ov = H() - window.innerHeight;
    if (ov <= 0) return;
    for (let i = 0; i < 4 && ov > 0; i++) {
      size = Math.max(150, size - ov - 1);
      b.style.setProperty('--board', size + 'px');
      const now = H() - window.innerHeight;
      if (now >= ov) { if (!b.classList.contains('phone') && boardScale<100) b.style.setProperty('--board',Math.max(150,Math.floor(start*boardScale/100))+'px'); else b.style.removeProperty('--board'); return; }   // не помогло
      ov = now;
    }
  } finally {
    if (b.classList.contains('mode-battle') && !b.classList.contains('phone')) {
      b.style.setProperty('--mini-fitted-board', b.style.getPropertyValue('--board'));
    }
    fitBusy = false;
  }
}
function renderGear(side) {
  const f = fighters[side];
  const el = fEl(side);
  const row = el.querySelector('.gearrow');
  if (!row) return;
  row.style.display = side === 'right' && !f.gearBudget ? 'none' : '';    // у существ без снаряжения полосы нет
  row.innerHTML = Gear.SLOTS.map((slot) => {
    const it = Gear.item(f.gear[slot]);
    return `<span class="gslot ${it ? 'on' : ''}" title="${Gear.SLOT_NAMES[slot]}: ${it ? it.name : _t("пусто")}">${it ? itemIcon(it.type, itemColor(it), it.id) : ''}</span>`;
  }).join('');
  const tc = Tiers.get(side === 'right' || f.isPet ? f.tier : Hero.tierFor(f.level || 1));
  el.style.setProperty('--fighter-tier', tc.color); el.style.setProperty('--fighter-tier-edge', tc.edge); el.style.setProperty('--fighter-tier-ink', tc.ink);
  const st = f.stats, power = Math.round(Combat.power(f));   // Сила = вещи + уровень + усиления: столько прибавляется к каждому удару
  const chips = [];
  const chip = (key, txt, tip) => { const ic = typeof Art !== 'undefined' && Art.has('ui/stat-' + key) ? `<img src="${Art.url('ui/stat-' + key)}" alt="" draggable="false">` : ''; chips.push(`<span class="sc stat-${key}" title="${tip}" aria-label="${tip}: ${txt}">${ic}${txt}</span>`); };
  if (power) chip('power', '+' + power, _t("Сила: столько прибавляется к каждому удару"));
  if (st.defense) chip('defense', String(Combat.armorOf(f)), _t("Броня: вычитается из каждого удара"));
  if (st.block) chip('block', st.block + '%', _t("Блок: шанс полностью отразить удар"));
  if (st.ricochet) chip('ricochet', st.ricochet + '%', _t("Рикошет: шанс вернуть часть удара"));
  if (st.leech && st.leechPower) chip('leech', st.leech + '%/' + st.leechPower + '%', _t("Регенерация: шанс и доля нанесённого урона, возвращаемая здоровьем"));
  if (st.initiative) chip('initiative', st.initiative + '%', _t("Проворство: прибавка к шансу первого хода в процентных пунктах"));
  if (st.fury) chip('fury', st.fury+'%', _t("Ярость"));
  if (st.cunning) chip('cunning',st.cunning+'%',_t("Хитрость"));
  if (st.venom) chip('venom',st.venom+'%',_t("Отрава"));
  el.querySelector('.statline').innerHTML = chips.join('') || _t("Без снаряжения");
}
const EC_GLYPH = {
  shield: '<path d="M12 3l7 3v5c0 5-3.4 8.2-7 10-3.6-1.8-7-5-7-10V6z"/>',
  spikes: '<path d="M3 19h18M5 19l2.5-8L10 19M10 19l2-11 2 11M14 19l2.5-8L19 19"/>',
  power:  '<path d="M12 3v13M7 8l5-5 5 5M8 20h8"/>',
  down:   '<path d="M12 21V8M7 16l5 5 5-5M8 4h8"/>',
  drop:   '<path d="M12 3c4 6 6.5 9 6.5 12.2a6.5 6.5 0 0 1-13 0C5.5 12 8 9 12 3z"/><path d="M9.5 15.5a2.6 2.6 0 0 0 2.5 2.5"/>',
  bolt:   '<path d="M13 2L4.5 13.5h6.5L10 22l9-12h-6.5z"/>',
  sand:   '<path d="M6 3h12M6 21h12M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"/>',
  spores: '<circle cx="8" cy="9" r="2.6"/><circle cx="15.5" cy="7" r="1.8"/><circle cx="15" cy="15" r="3"/><circle cx="7.5" cy="17" r="1.6"/>',
};
const ecSvg = (g) => (typeof Art !== 'undefined' && Art.has('ui/fx-' + g)) ? `<img class="ec-glyph ec-img" src="${Art.url('ui/fx-' + g)}" alt="" draggable="false">` : `<svg class="ec-glyph" viewBox="0 0 24 24" aria-hidden="true">${EC_GLYPH[g]}</svg>`;
// Подпись «через N ход/хода/ходов».
const turnsWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? _t("ход") : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? _t("хода") : _t("ходов"));
// Свои имена эффектов для столбца (у BUFF_NAMES нет Изворотливости и Возмездия — бейдж «1/2» не трогаем).

const enemyColEl=document.getElementById('enemy-col');
function renderEnemyColumn() {

  if (!enemyColEl) return;
  if (!document.body.classList.contains('ui-columns')) { enemyColEl.innerHTML = ''; enemyColEl._html = ''; return; }
  const f = fighters.right;
  const tile = (cls, inner, title, num) =>
    `<div class="ec-tile ${cls}" title="${title.replace(/"/g, '&quot;')}">${inner}${num !== undefined && num !== '' ? `<b>${num}</b>` : ''}</div>`;
  const top = [];
  if (f.ward > 0) top.push(tile('buff', ecSvg('shield'), _t("Щит: примет ещё {0} урона, прежде чем существо начнёт терять ХП", [f.ward]), f.ward));
  if (f.magic) top.push(tile('buff', ecSvg('bolt'), _t("Шаровая молния: в этот ход любые собранные им камни наносят урон")));
  if (f.haste) top.push(tile('buff', ecSvg('sand'), _t("Спешка: следующий ход даст ему дополнительный ход")));
  if (f.poison && f.poison.turns > 0) top.push(tile('bad', ecSvg('drop'), _t("Яд: теряет по {0} ХП в начале хода, ещё {1} {2}", [f.poison.dmg, f.poison.turns, turnsWord(f.poison.turns)]), f.poison.turns));
  const bag=[];
  const colHtml = `<div class="ec-group">${top.join('')}</div><div class="ec-group ec-bag">${bag.join('')}</div>`;
  if (enemyColEl._html === colHtml) return;         // без изменений не пересоздаём плитки (значки не мигают)
  enemyColEl._html = colHtml; enemyColEl.innerHTML = colHtml;
}


 function fighter(side,f,prior){
   const el=fEl(side),tc=Tiers.get(f.tier);
   fighters[side]={...f,name:Factions.get(f.faction).name||f.faction,lvl:f.level,dmg:Hero.dmgMult(f.level),gear:Gear.emptyLoadout(),gearBudget:1,buffs:[]};
   if(el.dataset.hero!==f.faction+f.level){
     buildFighter(side);
     el.dataset.hero=f.faction+f.level;
     const av=el.querySelector('.avatar');
     av.innerHTML=Art.portrait(Factions.heroKind(f.faction,'m'));
     av.title=Factions.get(f.faction).name;
     if(side==='right'){av.style.borderColor=tc.color;av.style.boxShadow='0 0 12px '+tc.color+'88';}
   }
   renderGear(side);
   if(side==='right')renderEnemyColumn();
   renderCounters(side,prior?MAGIC_TYPES.filter(k=>prior.counts[k]!==f.counts[k]):[]);
   if(prior&&prior.hp!==f.hp)showFloat(side,(prior.hp<f.hp?'+':'')+(f.hp-prior.hp),prior.hp<f.hp?'heal':'hit');
 }
 function refresh(){
  for(const side of ['left','right']){const f=fighters[side],el=fEl(side);
    el.querySelector('.hpbar i').style.width = (f.hp / f.max) * 100 + '%';
    { // 2.0.9: бледный «след» потерянного ХП догоняет полосу с задержкой; лечение — без следа
      const bar = el.querySelector('.hpbar'); let tr = bar.querySelector('.trail');
      if (!tr) { tr = document.createElement('b'); tr.className = 'trail'; tr.style.width = '100%'; bar.insertBefore(tr, bar.firstChild); }
      const w = Math.max(0, (f.hp / f.max) * 100), cur = parseFloat(tr.style.width) || 0;
      if (w >= cur) { tr.style.transition = 'none'; tr.style.width = w + '%'; void tr.offsetWidth; tr.style.transition = ''; } else tr.style.width = w + '%';
    }
    el.querySelector('.hptext').textContent = `${f.hp} / ${f.max}`;
    el.classList.toggle('dead', f.hp <= 0);
  }

   fitBattleHeight(); fitFighterNames();
 }
 function timer(n){if(n===null){timerEl.hidden=true;return;}turnTimerLeft=n;renderTurnTimer();}
 return {refresh,buildBoard,createTile,fighter,timer};
})();
