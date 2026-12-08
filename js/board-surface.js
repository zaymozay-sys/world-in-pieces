/* Shared board surface extracted from the original World in Pieces implementation.
   Source: 0fa804358003972b61193e509531a6ed139d83f3, js/game.js.
   One instance per board. Combat, RNG, rewards, and profile are owned by the host.
   Only dependency injection and grid access changed; original drawing and motion retained. */
function createBoardSurface({boardEl, N, GEM_SVG, Engine, getGrid, typOf, hasMatches, sleep, RULES, SND, document}) {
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

  function setPos(tile, r, c) {
    tile.el.style.transform = `translate(${c * 100}%, ${r * 100}%)`;
    // угловые клетки: резной угол рамки закрывает номинал, поэтому значок переезжает на противоположную диагональ
    const last = N - 1;
    tile.el.classList.toggle('corner-br', r === last && c === last);
    tile.el.classList.toggle('corner-tr', r === 0 && c === last);
    tile.el.classList.toggle('corner-bl', r === last && c === 0);
    tile.el.classList.toggle('corner-tl', r === 0 && c === 0);
  }

  function placeTile(pos) {
    const grid = getGrid();
    const t = grid[pos.r][pos.c];
    if (t) setPos(t, pos.r, pos.c);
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

  function swapCells(a, b) {
    const grid = getGrid();
    const t = grid[a.r][a.c];
    grid[a.r][a.c] = grid[b.r][b.c];
    grid[b.r][b.c] = t;
  }

  async function attemptSwap(a, b) {
    // 2.4.7: звук обмена камней убран (мешал); SND.swap остаётся для блока и щита
    swapCells(a, b);
    placeTile(a);
    placeTile(b);
    await sleep(RULES.timing.swap);
  
    if (hasMatches()) return true;
  
    SND.bad();
    swapCells(a, b);
    placeTile(a);
    placeTile(b);
    await sleep(RULES.timing.swap);
    return false;
  }

  function compactBoard(axis) {
    const grid = getGrid();
    for (const [from, to] of Engine.compactMoves(typOf(), axis)) {
      const r = Math.floor(from / N), c = from % N;
      const rr = Math.floor(to / N), cc = to % N;
      grid[rr][cc] = grid[r][c];
      grid[r][c] = null;
      setPos(grid[rr][cc], rr, cc);
    }
  }

  function cellFromEvent(e) {
    const rect = boardEl.getBoundingClientRect();
    const c = Math.floor(((e.clientX - rect.left) / rect.width) * N);
    const r = Math.floor(((e.clientY - rect.top) / rect.height) * N);
    if (r < 0 || c < 0 || r >= N || c >= N) return null;
    return { r, c };
  }
  function showCross(cell, aimKind, FIRE_RADIUS) {
    if (aimKind === 'tide') return hideCross();
    const cross = boardEl.querySelector('.cross');
    if (!cross || !cell) return hideCross();
    const u = 100 / N;
    cross.dataset.mode = aimKind || 'fire';
    if (aimKind === 'growth' || aimKind === 'pierce') {
      cross.querySelector('.sq').style.cssText = `top:${cell.r * u}%;left:${cell.c * u}%;height:${u}%;width:${u}%`;
    } else if (aimKind === 'transmute' || aimKind === 'square' || aimKind === 'bomb' || aimKind === 'chaos') {
      const r0 = Math.max(0, cell.r - 1), r1 = Math.min(N - 1, cell.r + 1);
      const c0 = Math.max(0, cell.c - 1), c1 = Math.min(N - 1, cell.c + 1);
      cross.querySelector('.sq').style.cssText =
        `top:${r0 * u}%;left:${c0 * u}%;height:${(r1 - r0 + 1) * u}%;width:${(c1 - c0 + 1) * u}%`;
    } else if (aimKind === 'temper') {
      const rc0 = Math.max(0, cell.c - 1), rc1 = Math.min(N - 1, cell.c + 1);
      const cr0 = Math.max(0, cell.r - 1), cr1 = Math.min(N - 1, cell.r + 1);
      cross.querySelector('.row').style.cssText = `top:${cell.r * u}%;height:${u}%;left:${rc0 * u}%;width:${(rc1 - rc0 + 1) * u}%`;
      cross.querySelector('.col').style.cssText = `left:${cell.c * u}%;width:${u}%;top:${cr0 * u}%;height:${(cr1 - cr0 + 1) * u}%`;
    } else {
      // Крест ограничен областью 5x5 вокруг клетки — подсветка обрезается границей поля, как и сам эффект.
      const rc0 = Math.max(0, cell.c - FIRE_RADIUS), rc1 = Math.min(N - 1, cell.c + FIRE_RADIUS);
      const cr0 = Math.max(0, cell.r - FIRE_RADIUS), cr1 = Math.min(N - 1, cell.r + FIRE_RADIUS);
      cross.querySelector('.row').style.cssText = `top:${cell.r * u}%;height:${u}%;left:${rc0 * u}%;width:${(rc1 - rc0 + 1) * u}%`;
      cross.querySelector('.col').style.cssText = `left:${cell.c * u}%;width:${u}%;top:${cr0 * u}%;height:${(cr1 - cr0 + 1) * u}%`;
    }
    cross.hidden = false;
  }

  function hideCross() {
    const cross = boardEl.querySelector('.cross');
    if (cross) cross.hidden = true;
  }

  function setTileValue(t, v) {
    t.value = v;
    const g = t.el && t.el.querySelector('.gem');
    if (!g) return;
    const old = g.querySelector('.mult'); if (old) old.remove();
    if (v > 1) g.insertAdjacentHTML('beforeend', `<span class="mult x${v}">x${v}</span>`);
  }

  function spawnFilled(cells) {
    const grid = getGrid();
    const perCol = {};
    for (const { r, c } of [...cells].sort((a, b) => b.r - a.r)) {
      const k = perCol[c] = (perCol[c] ?? -1) + 1;
      grid[r][c] = createTile(grid[r][c], r, c, -1 - k);
    }
  }

  function removeWave(bon) {
    const grid = getGrid();
    for (let i = 0; i < N * N; i++) {
      if (!bon[i]) continue;
      const r = Math.floor(i / N), c = i % N;
      grid[r][c].el.remove();
      grid[r][c] = null;
    }
  }

  async function settle() {
    compactBoard('down');                            // 1. вертикально вниз
    await sleep(RULES.timing.fall);
    compactBoard('right');                           // 2. вправо на свободные места
    await sleep(RULES.timing.shift);
  }

  function markBurn(tile, dist) {
    tile.el.style.setProperty('--d', dist * 70 + 'ms');
    tile.el.classList.add('burn');
    const flame = document.createElement('div');
    flame.className = 'flame';
    tile.el.appendChild(flame);
  }

  function showRain(fighter) {
    const rain = document.createElement('div');
    rain.className = 'rain';
    for (let i = 0; i < 12; i++) {
      const d = document.createElement('i');
      d.style.left = 6 + Math.random() * 88 + '%';
      d.style.animationDelay = Math.random() * 0.5 + 's';
      rain.appendChild(d);
    }
    fighter.appendChild(rain);
    setTimeout(() => rain.remove(), 1700);
  }
  return Object.freeze({buildBoard, setPos, placeTile, createTile, swapCells, attemptSwap, compactBoard, cellFromEvent, showCross, hideCross, setTileValue, spawnFilled, removeWave, settle, markBurn, showRain});
}
if (typeof module !== 'undefined') module.exports = {createBoardSurface};
