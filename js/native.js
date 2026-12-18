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
  el.innerHTML = _t("\n    <div class=\"avatar\" title=\"Открыть ранец и экипировку\"></div>\n    {0}\n    <div class=\"hpbar\"><i></i><span class=\"hptext\"></span></div>\n    <div class=\"counters\">{1}</div>\n    <div class=\"gearrow\" title=\"Открыть ранец и экипировку\"></div>\n    <div class=\"statline\"></div>\n    {2}\n    <div class=\"badge\"></div>\n    {3}\n    {4}", [nameRow, counters, false ? _t("<div class=\"ability-line\" title=\"{0}\">Приём: <b>{1}</b></div>", [(Bestiary.ability(f.monsterId) || {}).desc || '', (Bestiary.ability(f.monsterId) || {}).name || '—']) : '', side === 'left' ? '<div class="pet-panel" id="pet-panel" hidden><div class="name"><span class="fname"></span></div><div class="hpbar"><i></i><span class="hptext"></span></div></div>' : '', side === 'right' ? '<div class="pet-panel clone-panel" id="clone-panel" hidden><div class="clone-av"></div><div class="clone-body"><div class="name"><span class="fname"></span></div><div class="hpbar"><i></i><span class="hptext"></span></div></div></div>' : '']);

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

 function fighter(side,f,prior){
   const el=fEl(side);
   fighters[side]={...f,name:side==='left'?'Вы':'Соперник',tier:Hero.tierFor(f.level),lvl:f.level};
   buildFighter(side);
   renderCounters(side,prior?MAGIC_TYPES.filter(k=>prior.counts[k]!==f.counts[k]):[]);
   el.querySelector('.statline').classList.add('qa-effects');
   if(prior&&prior.hp!==f.hp)showFloat(side,(prior.hp<f.hp?'+':'')+(f.hp-prior.hp),prior.hp<f.hp?'heal':'hit');
 }
 function timer(n){if(n===null){timerEl.hidden=true;return;}turnTimerLeft=n;renderTurnTimer();}
 return {buildBoard,createTile,fighter,timer};
})();
