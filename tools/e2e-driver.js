// Водитель для e2e-проверок живого боя: в свой ход выбирает ход ИИ и делает его так, как сделал бы игрок.
const DRIVER = `
window.__drive = (opts) => {
  const log = (window.__log = window.__log || []);
  let busyTick = false, openingDone=!opts.opening, openingStarted=false, openingFac=false;
  const tick = async () => {
    if (busyTick) return; busyTick = true;
    try {
      if (over || !liveActive) return;
      if (turnSide !== 'left' || busy || aiming) return;
      const f = fighters.left;
      if(!openingDone&&!openingStarted){openingStarted=true;await new Promise(r=>setTimeout(r,6500));if(over||turnSide!=='left'||busy)return;}

      if (opts.facs && (openingDone||!openingFac) && (f.charge || 0) >= Factions.CHARGE && !f.masteryGrowthUsed) {
        const id = playerFaction().ability.id;
        if (id === 'growth') { await useFactionAbility(); let cell = null; for (let r = 0; r < N && !cell; r++) for (let c = 0; c < N; c++) if (grid[r][c]) { cell = { r, c }; break; } if (cell) await castGrowth(cell); else stopAim(); }
        else await useFactionAbility();
        if((f.charge||0)<Factions.CHARGE||f.masteryGrowthUsed){log.push('fac '+id);openingFac=true;}else if(!over)throw Error('faction action did not consume charge');
        await new Promise((r) => setTimeout(r, 100));
      }
      if(over||turnSide!=='left'||busy)return;
      // First turn: deliberately choose a legal low-damage move without a bonus turn.
      // Both real players must act before rating can be awarded; no synthetic server actions.
      if(!openingDone){
        const t=typOf(),v=valOf();
        const candidates=Engine.legalMoves(t.slice()).map(m=>{
          const a=t.slice(),b=v.slice();
          [a[m.a],a[m.b]]=[a[m.b],a[m.a]];[b[m.a],b[m.b]]=[b[m.b],b[m.a]];
          const gain=Engine.resolve(a,b,[0,0,0,0],ONYX);
          return {...m,extra:!!gain.extra,damage:gain[ONYX]||0};
        }).sort((a,b)=>Number(a.extra)-Number(b.extra)||a.damage-b.damage||a.a-b.a||a.b-b.b);
        const mv=candidates[0];if(!mv)throw Error('no legal opening move');
        openingDone=!mv.extra;
        log.push('opening '+mv.a+':'+mv.b);
        await playerMove({r:Math.floor(mv.a/N),c:mv.a%N},{r:Math.floor(mv.b/N),c:mv.b%N});
        return;
      }
      const v = Combat.aiView(f, fighters.right);
      const afford = f.magic ? {} : Object.fromEntries(Object.keys(MAGICS).map((k) => [k, ['lightning','fire','square','transmute','heal','chaos','pierce','strike','mirror','tide','sacrifice','temper'].includes(k) && opts.spells && spellOpen(k) && canAffordMagic('left', k) && Combat.preparedSpellAvailable(f, k)]));
      if (opts.force) {
        for (const k of opts.force) {
          if (!spellOpen(k) || !canAffordMagic('left', k) || f.magic || !Combat.preparedSpellAvailable(f, k)) continue;
          if (k === 'heal' && f.hp >= f.max) continue;
          if (['fire', 'square', 'transmute', 'chaos', 'pierce', 'temper'].includes(k)) {
            let cell = null; for (let r = 0; r < N && !cell; r++) for (let c = 0; c < N; c++) if (grid[r][c] && (k !== 'transmute' || grid[r][c].ti !== ONYX) && (k !== 'temper' || temperCells({r,c}).length)) { cell = { r, c }; break; }
            if (!cell) continue; aimKind = k; aiming = true; log.push('cast ' + k); await playerCast(cell); return;
          }
          if (k === 'fury' && !furyState().ok) continue;
          if (k === 'lightning') continue;
          log.push('inst ' + k); await playerInstant(k); return;
        }
      }
      const mv = AI.choose(typOf(), valOf(), v.hpMe, v.hpOpp, 60, afford, { maxMe: v.maxMe, healMult: v.healMult, locked: lockedCells('left'), lightning: lightningMult(f) });
      if (!mv) { log.push('нет хода'); return; }
      if (mv.kind === 'lightning') { toggleMagic(); await new Promise((r) => setTimeout(r, 50)); }
      else if (mv.kind === 'fire' || mv.kind === 'square' || mv.kind === 'transmute' || mv.kind === 'chaos' || mv.kind === 'pierce' || mv.kind === 'temper') {
        const idx = Number.isInteger(mv.idx) ? mv.idx : typOf().findIndex(t => t >= 0);
        if (idx < 0) return;
        aimKind = mv.kind; aiming = true; log.push('cast ' + mv.kind); await playerCast({ r: Math.floor(idx / N), c: idx % N }); return;
      } else if (mv.kind === 'heal' || mv.kind === 'strike' || mv.kind === 'mirror' || mv.kind === 'tide' || mv.kind === 'sacrifice') { log.push('inst ' + mv.kind); await playerInstant(mv.kind); return; }
      if (mv.a !== undefined) { await playerMove({ r: Math.floor(mv.a / N), c: mv.a % N }, { r: Math.floor(mv.b / N), c: mv.b % N }); }
    } catch (e) { log.push('ERR ' + e.message); } finally { busyTick = false; }
  };
  window.__timer = setInterval(tick, 120);
};
`;
module.exports = DRIVER;
