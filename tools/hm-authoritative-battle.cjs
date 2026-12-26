'use strict';
// HM QA fork of pinned ef89f8b battle controller. Native HM mastery and approved Tide are retained.
const Tactical=require('./hm-tactical-rules.cjs');
const {nativeCombat:Native}=require('./hm-authoritative-card.cjs');
const Engine=require('./vendor/hm-core/engine.cjs');
const {createBattleRng,restoreBattleRng}=require('./vendor/hm-core/rng.cjs');
const {createCombat}=require('./vendor/hm-core/combat.cjs');
const {createAI}=require('./vendor/hm-core/ai.cjs');
const {createBattleItems}=require('./vendor/hm-core/battle-items.cjs');
const TYPES=Object.freeze(['sapphire','ruby','emerald','onyx']);
const other=s=>s==='left'?'right':'left';
const copy=structuredClone;
const VERSION=1;
const SPELLS=Object.freeze(['lightning','fire','square','transmute','heal','pierce','strike','mirror','tide','sacrifice','temper','fury','chaos']);
const ACTIVE=Object.freeze(['rage','regen','steal','prank','howl','petrify','veil','drum','breath','weaken','pinch','mire','sap','clone','evasion','retribution','stun','toxin','ward']);
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
function validBoard(b){
  return b&&Array.isArray(b.typ)&&Array.isArray(b.val)&&b.typ.length===36&&b.val.length===36&&b.typ.every((t,i)=>integer(t,-1,3)&&(t===-1?b.val[i]===0:[1,3,5].includes(b.val[i])));
}
function adjacent(a,b){return integer(a,0,35)&&integer(b,0,35)&&Math.abs(Math.floor(a/6)-Math.floor(b/6))+Math.abs(a%6-b%6)===1;}
function createBattleRules({balance,caps,factions={},ruleId='wip-swap-v1', spellsEnabled=false, ignoreUnlocks=false, factionsEnabled=false, chaosMode='local', monstersEnabled=false, itemsEnabled=false, elixirDuration='one-turn', elixirExtra=0, penaltiesEnabled=false, timerEnabled=false,tactical=null}={}){
  if(!balance||!balance.board||!balance.magic||!balance.faction)throw new TypeError('Missing battle rules');
  const B=copy(balance),F=copy(factions),ch=B.board.multiplierChance;
  if(!ch||![ch.x3,ch.x5].every(x=>Number.isFinite(x)&&x>=0)||ch.x3+ch.x5>1)throw new TypeError('Invalid board chances');
  if(typeof ruleId!=='string'||!ruleId)throw new TypeError('Missing rule id');
  if(!['local','legacy-enemy'].includes(chaosMode))throw new TypeError('Invalid chaos mode');
  const items=itemsEnabled?createBattleItems({balance:B,caps,duration:elixirDuration,extra:elixirExtra}):null;
  if(tactical&&(!['flat','progress','wind4','wind8','release'].includes(tactical)||!ruleId.startsWith('hm-tactical-offline-')||monstersEnabled||(itemsEnabled&&tactical!=='progress')))throw Error('Isolated symmetric tactical rules only');
  const round=n=>Math.round(n*1000)/1000;
  const cfg=f=>{const p=tactical==='flat'?1:Math.floor((f.level-1)/10)/9;return {...Tactical.config,...(tactical==='release'?{vowTurns:5}:{}),vowReduce:.6,vowCap:.2,vowMulti:true,vowCounterMult:round(1.5+.5*p),vowCounterCap:round(.25+.05*p),runePower:1,runeCap:.35,runeResonance:round(3+p)};};
  let hitFx=null;
  const adjust=(a,t,n)=>{
    if(a.qaVow){const x=Tactical.strikeVow(a.qaVow,n);a.qaVow=x.vow;n=x.damage;if(x.bonus&&hitFx)hitFx.push({kind:'vow-counter',amount:x.bonus});}
    n+=a.qaRuneBonus||0;
    if(t.qaVow){const x=Tactical.guardVow(t.qaVow,n,cfg(t));t.qaVow=x.vow;n=x.damage;if(x.prevented&&hitFx)hitFx.push({kind:'vow-guard',amount:x.prevented});}
    return n;
  };
  const combat=rng=>({...createCombat({balance:B,random:rng.next,caps,qaAdjustDamage:tactical?adjust:null}),tickPoison:Native.tickPoison,finishAction:Native.finishAction});
  const runeView=b=>b.typ.map((type,i)=>type<0?null:{id:i,type,value:b.val[i],...(b.runes?.[i]?{rune:b.runes[i]}:{})});
  const saveRunes=(b,x)=>{b.runes=x.map(t=>t?.rune??null);};
  const compactRunes=(b,axis)=>{for(const [a,z] of Engine.compactMoves(b.typ,axis)){b.typ[z]=b.typ[a];b.val[z]=b.val[a];b.typ[a]=-1;b.val[a]=0;b.runes[z]=b.runes[a];b.runes[a]=null;}};
  function runeDamage(b,bon,side,f,events){
    const x=Tactical.runeWave(runeView(b),bon,side);saveRunes(b,x.board);f.qaRuneBonus=x.bonus;
    if(x.triggered||x.defused)events.push({kind:'rune-wave',side,triggered:x.triggered,defused:x.defused,bonus:x.bonus,resonated:x.resonated});
  }
  function fill(board,rng){
    board.typ.fill(-1);board.val.fill(0);if(tactical)board.runes=Array(36).fill(null);
    Engine.fillEmpty(board.typ,board.val,rng.next,ch,TYPES.length);
    if(Engine.bonusMap(board.typ)||!Engine.hasMoves(board.typ)||board.typ.includes(-1))throw new Error('Board generation failed');
  }
  function fighter(f,side){
    if(!f||!Number.isFinite(f.hp)||!Number.isFinite(f.max)||f.hp<=0||f.hp>f.max||!f.stats||!Number.isFinite(f.dmg)||f.dmg<=0)throw new TypeError('Invalid fighter');
    // First controller deliberately excludes active creature turns, clones, external elixir recalculation.
    if(f.ability&&!['wisp','undying','charge','backstab'].includes(f.ability)&&!(monstersEnabled&&side==='right'&&ACTIVE.includes(f.ability))||f.clone||f.elx&&Object.keys(f.elx).length||f.stunned||f.locked||(!spellsEnabled&&f.soloPreparation))throw new TypeError('Unsupported fighter state in swap prototype');
    if(monstersEnabled&&f.affixes&&(!Array.isArray(f.affixes)||side!=='right'||f.affixes.some(k=>!ACTIVE.includes(k))))throw new TypeError('Unsupported affix');
    const out=copy(f);if(spellsEnabled){if(out.isPet)throw new TypeError('Pet spells unsupported');if(out.spells!==undefined&&(!Array.isArray(out.spells)||out.spells.some(k=>!SPELLS.includes(k))))throw new TypeError('Invalid spell loadout');}out.buffs=out.buffs||[];out.counts={sapphire:0,ruby:0,emerald:0,onyx:0,...out.counts};
    for(const key of TYPES)if(!integer(out.counts[key],0,Number.MAX_SAFE_INTEGER))throw new TypeError('Invalid stone count');
    for(const key of ['power','defense','block','ricochet','fury','venom','leech','leechPower','initiative','cunning','health'])if(out.stats[key]===undefined)out.stats[key]=0;else if(!Number.isFinite(out.stats[key]))throw new TypeError('Invalid fighter stat');
    if(items)items.initialize(out);
    return out;
  }
  function createBattle({left,right,seed,first,board,nowMs}={}){
    const rng=createBattleRng(seed),c=combat(rng),fighters={left:fighter(left,'left'),right:fighter(right,'right')};
    if(first!==undefined&&!['left','right'].includes(first))throw new TypeError('Invalid first side');
    const turn=first??(rng.next()*100<c.firstMoveChance(fighters.left,fighters.right)?'left':'right');
    const b=board?copy(board):{typ:Array(36).fill(-1),val:Array(36).fill(0)};
    if(!validBoard(b))throw new TypeError('Invalid board');
    if(board){if(Engine.bonusMap(b.typ)||!Engine.hasMoves(b.typ))throw new TypeError('Initial board must be settled and playable');}else fill(b,rng);
    if(tactical)b.runes=Array(36).fill(null);
    const state={version:VERSION,ruleId,board:b,fighters,turn,revision:0,moves:0,result:null,rng:rng.snapshot()};
    if(monstersEnabled){state.lockCol=null;state.veiled=[];const events=[];if(turn==='right'){startMonster(state,c,rng,events);if(!state.result&&fighters.right.hp<=0)advanceMonsterMode(state,'right',c,rng,events);}state.initialEvents=events;state.rng=rng.snapshot();}
    if(penaltiesEnabled||timerEnabled)state.streaks={left:{invalid:0,skips:0},right:{invalid:0,skips:0}};
    if(timerEnabled){if(!integer(nowMs,0,Number.MAX_SAFE_INTEGER-30000))throw new TypeError('Trusted nowMs required');state.clock={lastMs:nowMs,deadlineMs:state.result?null:nowMs+c.TURN_TIMER.seconds*1000};}
    return state;
  }
  const cDefeated=f=>f.hp<=0&&!(f.clone&&f.clone.hp>0);
  const victim=(state,side,c)=>monstersEnabled&&side==='left'?c.enemyTarget(state.fighters.right):state.fighters[other(side)];
  const lockOK=(state,m)=>!monstersEnabled||state.turn!=='left'||state.lockCol==null||(m.a%6!==state.lockCol&&m.b%6!==state.lockCol);
  function clearHeroEffects(state){if(monstersEnabled){state.lockCol=null;state.veiled=[];}}
  function ensureUnlocked(state,events){if(monstersEnabled&&state.lockCol!=null&&!Engine.legalMoves(state.board.typ.slice()).some(m=>m.a%6!==state.lockCol&&m.b%6!==state.lockCol)){state.lockCol=null;events.push({kind:'lock-released',reason:'no-legal-move'});}}
  const hitWithItems=(c,...args)=>{if(!tactical)return items?items.hit(c,...args):c.hit(...args);hitFx=[];try{const hit=items?items.hit(c,...args):c.hit(...args);return hitFx.length?{...hit,qaEffects:hitFx}:hit;}finally{hitFx=null;}};
  function finish(state,events){
    // Source checkEnd gives right defeat priority; retain for prototype.
    const winner=(monstersEnabled?cDefeated(state.fighters.right):state.fighters.right.hp<=0)?'left':state.fighters.left.hp<=0?'right':null;
    if(winner){state.result={winner,reason:'hp'};events.push({kind:'end',...state.result});return true;}return false;
  }
  function wave(state,side,c,events,cascadeMult=1,isTide=false,recolored=null,wind=false){
    const {typ,val}=state.board,f=state.fighters[side],target=state.fighters[other(side)];
    let extra=false,step=0,windRefund=0;const gained={};
    const collectTide=isTide?c.tideCollector():null;
    // Capture the actual engine moves, in their original order. No RNG or rule change.
    const compactWave=axis=>{
      const moves=[];
      for(const [a,b] of Engine.compactMoves(typ,axis)){
        moves.push({from:a,to:b,type:typ[a],value:val[a]});
        typ[b]=typ[a];val[b]=val[a];
        if(tactical){state.board.runes[b]=state.board.runes[a];state.board.runes[a]=null;}
        if(recolored){recolored[b]=recolored[a];recolored[a]=false;}
        typ[a]=-1;val[a]=0;
      }
      return moves;
    };
    for(let bon=Engine.matchWave(typ,val,3);bon;bon=Engine.matchWave(typ,val,3)){
      const tide=collectTide?.(typ,val,recolored?Array.from(bon,(b,i)=>recolored[i]?0:b):bon,3,side==='left'&&target.ability==='wisp');
      step++;let dmg=0,maxBonus=1,charge=0;const cells=[],home=f.faction&&Object.hasOwn(F,f.faction)?F[f.faction].gem:null;
      for(let k=0;k<36;k++){
        if(!bon[k])continue;
        const type=TYPES[typ[k]],amount=val[k]*bon[k],blocked=side==='left'&&target.ability==='wisp'&&val[k]<3;
        cells.push({index:k,type,value:val[k],bonus:bon[k],blocked,...(recolored?{recolored:recolored[k]}:{})});
        if(blocked)continue;
        const mana=tide&&typ[k]!==3?tide[k]:amount;
        f.counts[type]+=mana;
        if(typ[k]!==3)gained[type]=(gained[type]||0)+mana;
        if(type===home)charge+=mana;
        if(typ[k]===3||f.magic)dmg+=amount;
        maxBonus=Math.max(maxBonus,bon[k]);
      }
      if(wind){
        const limit=tactical==='wind4'?4:tactical==='wind8'?8:0;
        charge=Math.min(charge,Math.max(0,limit-windRefund));windRefund+=charge;
      }
      if(charge)f.charge=Math.min(B.faction.charge,(f.charge||0)+charge);
      if(maxBonus>1)extra=true;
      const waveEvent={kind:'wave',side,step,cells,maxBonus,damageStones:dmg,...(wind?{longest:Math.max(...[0,1,2,3].map(k=>Engine.longestLine(typ,k)))}:{})};events.push(waveEvent);
      if(monstersEnabled&&side==='right'&&f.ability==='clone')c.addSpores(f,cells.reduce((sum,k)=>sum+k.value*k.bonus,0));
      if(tactical)runeDamage(state.board,bon,side,f,events);
      if(dmg>0){const hit=hitWithItems(c,f,victim(state,side,c),dmg,false,undefined,Engine.cascadeMultiplier(typ,3,cascadeMult)*(f.magic?(f.stormMult||B.magic.lightning.mult):1));events.push({kind:'hit',side,target:other(side),hit});}
      if(tactical)delete f.qaRuneBonus;
      for(const cell of cells){typ[cell.index]=-1;val[cell.index]=0;if(tactical)state.board.runes[cell.index]=null;if(recolored)recolored[cell.index]=false;}
      waveEvent.down=compactWave('down');waveEvent.right=compactWave('right');
      if(finish(state,events)||monstersEnabled&&side==='right'&&f.hp<=0)return extra;
    }
    const stolen=c.cunningSteal(target,f,gained);if(stolen)events.push({kind:'steal',side:other(side),...stolen});
    return extra;
  }
  // Input is trusted server-owned state, never a client-provided snapshot.
  // Rejected requests leave both state and RNG unchanged. No network timer in this prototype.
  function swap(state,{side,a,b,revision}={}){
    const reject=reason=>({ok:false,reason,state,events:[]});
    if(!state||state.version!==VERSION||state.ruleId!==ruleId)throw new TypeError('Unsupported battle state');
    if(state.result)return reject('battle-ended');
    if(revision!==state.revision)return reject('stale-revision');
    if(side!==state.turn)return reject('wrong-turn');
    if(!adjacent(a,b))return reject('invalid-cells');
    if(!lockOK(state,{a,b}))return reject('locked-cell');
    if(!validBoard(state.board))throw new TypeError('Corrupt board');
    const t=state.board.typ;
    if(!Engine.legalMoves(t.slice()).some(m=>(m.a===a&&m.b===b)||(m.a===b&&m.b===a))){if(penaltiesEnabled&&t[a]!==t[b])return invalidSwap(state,side,a,b);return reject('no-match');}
    const next=copy(state),rng=restoreBattleRng(next.rng),c=combat(rng),events=[{kind:'swap',side,a,b,moves:[{from:a,to:b,type:state.board.typ[a],value:state.board.val[a]},{from:b,to:a,type:state.board.typ[b],value:state.board.val[b]}].filter(m=>m.type>=0)}];
    const {typ,val}=next.board;
    [typ[a],typ[b]]=[typ[b],typ[a]];[val[a],val[b]]=[val[b],val[a]];
    if(tactical)[next.board.runes[a],next.board.runes[b]]=[next.board.runes[b],next.board.runes[a]];
    next.moves++;next.revision++;if(next.streaks){next.streaks[side].invalid=0;next.streaks[side].skips=0;}if(side==='left')clearHeroEffects(next);
    const extra=wave(next,side,c,events),f=next.fighters[side];
    if(spellsEnabled&&f.magic)f.magicCommitted=true;
    completeAction(next,side,c,rng,events,extra,true);
    next.rng=rng.snapshot();
    return {ok:true,state:next,events};
  }
  function completeAction(next,side,c,rng,events,extra,finishTurn,forcePass=false){
    const f=next.fighters[side];
    if(!next.result){
      if(!Engine.hasMoves(next.board.typ)){fill(next.board,rng);events.push({kind:'refill'});}
      if(!finishTurn&&!(monstersEnabled&&side==='right'&&f.hp<=0)){ensureUnlocked(next,events);return;}
      if(forcePass)f.haste=false;
      const end=c.finishAction(f,extra);
      if(end.extra&&!(monstersEnabled&&side==='right'&&f.hp<=0))events.push({kind:'extra',side,haste:end.haste});
      else {
        if(tactical){f.qaVow=Tactical.tickVow(f.qaVow);f.qaUsed=false;saveRunes(next.board,Tactical.tickRunes(runeView(next.board),side));}
        c.clearTurnEndBuffs(f);if(items)items.endTurn(f);f.magic=false;f.magicPaid=0;f.magicFree=false;f.stormMult=0;if(spellsEnabled){f.magicCommitted=false;f.prepUsed={};}Native.masteryGrowthEndTurn(f);
        if(monstersEnabled){advanceMonsterMode(next,side,c,rng,events);return;}
        next.turn=other(side);const incoming=next.fighters[next.turn];if(items)items.beginTurn(incoming);incoming.turnNo=(incoming.turnNo||0)+1;
        events.push({kind:'turn',side:next.turn});
        if(incoming.poison&&incoming.poison.turns>0&&incoming.hp>0){
          const damage=c.tickPoison(incoming.poison);const revived=c.loseHp(incoming,damage);
          events.push({kind:'poison',side:next.turn,damage,revived});finish(next,events);
        }
      }
    }
  }
  function forfeit(state,side,reason,events){
    state.result={winner:other(side),reason};events.push({kind:'end',...state.result});
  }
  function invalidSwap(state,side,a,b){
    const next=copy(state),rng=restoreBattleRng(next.rng),c=combat(rng),f=next.fighters[side],streak=next.streaks[side];
    next.revision++;next.moves++;streak.invalid++;streak.skips=0;
    const damage=c.invalidPenalty(f),revived=c.loseHp(f,damage),events=[{kind:'invalid-swap',side,a,b,damage,revived,streak:streak.invalid}];
    if(side==='left')clearHeroEffects(next);
    if(streak.invalid>=B.invalid.limit)forfeit(next,side,'invalid-limit',events);
    else if(!finish(next,events))completeAction(next,side,c,rng,events,false,true,true);
    next.rng=rng.snapshot();return {ok:true,state:next,events};
  }
  function clockError(state,nowMs){
    if(!integer(nowMs,0,Number.MAX_SAFE_INTEGER-30000)||!state.clock||nowMs<state.clock.lastMs)return 'invalid-server-time';
    return null;
  }
  // Time comes from a trusted server adapter, never from the command payload.
  function timed(fn,kind){
    return function(state,command,nowMs){
      if(!timerEnabled)return fn(state,command);
      const reject=reason=>({ok:false,reason,state,events:[]});
      if(!state||state.version!==VERSION||state.ruleId!==ruleId)throw new TypeError('Unsupported battle state');
      if(state.result)return reject('battle-ended');
      const err=clockError(state,nowMs);if(err)return reject(err);
      if(nowMs>=state.clock.deadlineMs)return reject('deadline-expired');
      const r=fn(state,command);if(!r.ok)return r;
      const reset=r.events.some(e=>['swap','invalid-swap','turn','extra'].includes(e.kind));
      const duration=combat(restoreBattleRng(r.state.rng)).TURN_TIMER.seconds*1000;
      r.state.clock={lastMs:nowMs,deadlineMs:r.state.result?null:reset?nowMs+duration:state.clock.deadlineMs};
      return r;
    };
  }
  function expireTurn(state,{side,revision}={},nowMs){
    const reject=reason=>({ok:false,reason,state,events:[]});
    if(!state||state.version!==VERSION||state.ruleId!==ruleId)throw new TypeError('Unsupported battle state');
    if(state.result)return reject('battle-ended');
    if(!timerEnabled)return reject('timer-disabled');
    if(revision!==state.revision)return reject('stale-revision');
    if(side!==state.turn)return reject('wrong-turn');
    const err=clockError(state,nowMs);if(err)return reject(err);
    if(nowMs<state.clock.deadlineMs)return reject('not-expired');
    const next=copy(state),rng=restoreBattleRng(next.rng),c=combat(rng),streak=next.streaks[side];
    const r=c.registerSkip(streak.skips);streak.skips=r.skips;next.revision++;
    const events=[{kind:'timeout',side,skips:r.skips}];if(side==='left')clearHeroEffects(next);
    if(r.defeated)forfeit(next,side,'timeout-limit',events);
    else completeAction(next,side,c,rng,events,false,true,true);
    next.rng=rng.snapshot();next.clock={lastMs:nowMs,deadlineMs:next.result?null:nowMs+c.TURN_TIMER.seconds*1000};
    return {ok:true,state:next,events};
  }
  function poisonStart(state,side,c,events){
    const f=state.fighters[side];
    if(f.poison&&f.poison.turns>0&&f.hp>0){const damage=c.tickPoison(f.poison),revived=c.loseHp(f,damage);events.push({kind:'poison',side,damage,revived});finish(state,events);}
  }
  function startMonster(state,c,rng,events){
    const f=state.fighters.right,hero=state.fighters.left,{typ,val}=state.board;
    if(items)items.beginTurn(f);f.turnNo=(f.turnNo||0)+1;poisonStart(state,'right',c,events);
    if(state.result||f.hp<=0)return;
    for(const ability of [f.ability,...(f.affixes||[])]){
      const keep=f.ability;let act;f.ability=ability;
      try{act=c.monsterTurnStart(f,hero,TYPES.slice(0,3));}finally{f.ability=keep;}
      if(!act)continue;
      events.push({kind:'monster-ability',side:'right',ability:act.kind,effect:copy(act)});
      const occupied=typ.flatMap((t,k)=>t>=0?[k]:[]);
      const pick=xs=>xs[Math.floor(rng.next()*xs.length)];
      if(act.kind==='prank'){
        for(let n=0;n<40&&occupied.length>1;n++){
          const a=pick(occupied),b=pick(occupied);
          if(typ[a]===typ[b])continue;
          [typ[a],typ[b]]=[typ[b],typ[a]];[val[a],val[b]]=[val[b],val[a]];
          if(!Engine.bonusMap(typ)&&Engine.hasMoves(typ)){events.push({kind:'prank',a,b});break;}
          [typ[a],typ[b]]=[typ[b],typ[a]];[val[a],val[b]]=[val[b],val[a]];
        }
      }
      if(act.kind==='petrify'){
        const cols=[...new Set(occupied.map(k=>k%6))];
        if(cols.length){state.lockCol=pick(cols);events.push({kind:'lock',column:state.lockCol});}
      }
      if(act.kind==='veil'){
        const cells=occupied.slice(),hidden=[];
        for(let n=0;n<act.stones&&cells.length;n++)hidden.push(cells.splice(Math.floor(rng.next()*cells.length),1)[0]);
        state.veiled=[...new Set([...state.veiled,...hidden])];events.push({kind:'veil',cells:hidden});
      }
      if(act.kind==='breath'){
        let row=-1,count=0;
        for(let r=0;r<6;r++){const n=typ.slice(r*6,r*6+6).filter(t=>t>=0).length;if(n>count){count=n;row=r;}}
        if(row>=0){
          const cells=occupied.filter(k=>Math.floor(k/6)===row),amount=cells.reduce((n,k)=>n+val[k]*act.mult,0);
          const hit=hitWithItems(c,f,hero,amount);events.push({kind:'breath',row,cells,hit});
          for(const k of cells){typ[k]=-1;val[k]=0;}
          if(finish(state,events))return;
          Engine.gravity(typ,val);Engine.shiftRight(typ,val);
          // Board positions changed; veil metadata must not point to different tiles.
          state.veiled=[];
          if(f.hp>0)wave(state,'right',c,events);
          if(state.result)return;
          if(!Engine.hasMoves(typ)){fill(state.board,rng);events.push({kind:'refill'});}
        }
      }
      if(state.result||f.hp<=0)return;
    }
  }
  function advanceMonsterMode(state,side,c,rng,events){
    // Automatic slots are bounded; an original that has died may still have a live clone.
    for(let n=0;n<4&&!state.result;n++){
      if(side==='right'&&c.cloneAlive(state.fighters.right)){
        const hit=hitWithItems(c,state.fighters.right.clone,state.fighters.left,c.cloneAttackAmount());
        events.push({kind:'clone-hit',side:'right',hit});if(finish(state,events))return;
      }
      if(side==='right'&&state.fighters.left.stunned){
        state.fighters.left.stunned=false;clearHeroEffects(state);events.push({kind:'stun-skip',side:'left'});
        state.turn='right';startMonster(state,c,rng,events);
        if(state.result||state.fighters.right.hp>0)return;
        continue;
      }
      state.turn=other(side);events.push({kind:'turn',side:state.turn});
      if(state.turn==='left'){
        const f=state.fighters.left;if(items)items.beginTurn(f);f.turnNo=(f.turnNo||0)+1;poisonStart(state,'left',c,events);ensureUnlocked(state,events);return;
      }
      startMonster(state,c,rng,events);
      if(state.result||state.fighters.right.hp>0)return;
      side='right';
    }
    if(!state.result)throw new Error('Automatic turn bound exceeded');
  }
  function cast(state,{side,revision,spell,cell,from,to}={}){
    const reject=reason=>({ok:false,reason,state,events:[]});
    if(!state||state.version!==VERSION||state.ruleId!==ruleId)throw new TypeError('Unsupported battle state');
    if(state.result)return reject('battle-ended');
    if(revision!==state.revision)return reject('stale-revision');
    if(side!==state.turn)return reject('wrong-turn');
    if(!spellsEnabled||!SPELLS.includes(spell))return reject('unsupported-spell');
    if(!validBoard(state.board))throw new TypeError('Corrupt board');
    const old=state.fighters[side],rng=restoreBattleRng(state.rng),c=combat(rng);
    if(spell!=='strike'&&old.spells&&!old.spells.includes(spell))return reject('spell-not-equipped');
    if(!ignoreUnlocks&&(old.level||1)<(B.spellUnlock?.[spell]||1))return reject('spell-locked');
    if(spell==='lightning'&&old.magic){
      if(old.magicCommitted)return reject('lightning-committed');
      const next=copy(state),f=next.fighters[side],paid=f.magicFree?0:(f.magicPaid||0);
      for(const k of TYPES.slice(0,3))f.counts[k]+=paid;
      f.magic=false;f.magicPaid=0;f.magicFree=false;f.stormMult=0;f.magicCommitted=false;
      next.revision++;return {ok:true,state:next,events:[{kind:'spell-cancel',side,spell,refund:paid}]};
    }
    if(old.magic&&!['transmute','pierce'].includes(spell))return reject('lightning-active');
    if(!c.preparedSpellAvailable(old,spell))return reject('preparation-unavailable');
    const cost=c.spellCost(old,spell);
    if(!Number.isSafeInteger(cost)||cost<0)throw new TypeError('Invalid spell cost');
    if(TYPES.slice(0,3).some(k=>old.counts[k]<cost))return reject('insufficient-stones');
    const aimed=['fire','square','transmute','pierce','temper'].includes(spell)||(spell==='chaos'&&!(chaosMode==='legacy-enemy'&&side==='right')),t=state.board.typ,v=state.board.val;
    if(aimed&&!integer(cell,0,35))return reject('invalid-cell');
    const near=(radius,cross=false)=>Array.from({length:36},(_,k)=>k).filter(k=>t[k]>=0&&Math.abs(Math.floor(k/6)-Math.floor(cell/6))<=radius&&Math.abs(k%6-cell%6)<=radius&&(!cross||Math.floor(k/6)===Math.floor(cell/6)||k%6===cell%6));
    let picks=[];
    if(spell==='fire')picks=near(2,true);
    if(spell==='square')picks=near(1);
    if(spell==='pierce')picks=t[cell]>=0?[cell]:[];
    if(spell==='temper')picks=near(1,true).filter(k=>v[k]<5);
    if(spell==='transmute')picks=t[cell]>=0&&t[cell]!==3?near(1).filter(k=>t[k]===t[cell]):[];
    if(spell==='chaos'&&aimed)picks=near(1);
    if(aimed&&!picks.length)return reject('no-target');
    if(spell==='chaos'&&aimed&&picks.length<2)return reject('no-target');
    if(spell==='heal'&&old.hp>=old.max)return reject('full-health');
    if(spell==='fury'&&Engine.dominantType(t,v)!==TYPES.indexOf(F[old.faction]?.gem))return reject('wrong-dominant-color');
    if(spell==='fury'&&!F[old.faction]?.gem)return reject('no-faction');
    const pairs=spell==='tide'?c.tidePairs(t):[];
    if(spell==='tide'&&(!pairs.length||old.soloPreparation&&!pairs.some(p=>p.from===from&&p.to===to)))return reject('invalid-tide');
    const next=copy(state),f=next.fighters[side],target=next.fighters[other(side)],{typ,val}=next.board,events=[{kind:'spell',side,spell,cost}];
    for(const k of TYPES.slice(0,3))f.counts[k]-=cost;
    next.revision++;
    if(spell==='lightning'){f.magic=true;f.magicPaid=cost;f.magicCommitted=false;return {ok:true,state:next,events};}
    const enemyChaos=spell==='chaos'&&chaosMode==='legacy-enemy'&&side==='right';
    const free=!enemyChaos&&(c.freePreparation(spell,f)||spell==='pierce');
    if(!enemyChaos&&c.freePreparation(spell,f))(f.prepUsed||(f.prepUsed={}))[spell]=true;
    if(f.magic)f.magicCommitted=true;
    let cascadeMult=1,recolored=null;
    if(spell==='chaos'){
      const indices=enemyChaos?typ.flatMap((k,i)=>k>=0?[i]:[]):picks;
      const tiles=indices.map(i=>[typ[i],val[i],...(tactical?[next.board.runes[i]]:[])]);
      const place=perm=>indices.forEach((i,n)=>{[typ[i],val[i]]=perm[n];if(tactical)next.board.runes[i]=perm[n][2];});
      const shuffle=arr=>{for(let i=arr.length-1;i>0;i--){const j=Math.floor(rng.next()*(i+1));[arr[i],arr[j]]=[arr[j],arr[i]];}return arr;};
      let best;
      if(enemyChaos){
        let fallback;
        for(let k=0;k<200&&!best;k++){const perm=shuffle(tiles.slice());place(perm);fallback=fallback||perm;if(!Engine.bonusMap(typ)&&Engine.hasMoves(typ))best=perm;}
        best=best||fallback||tiles;
      }else{
        const ai=createAI({magic:B.magic,random:rng.next,now:()=>0});
        const value=perm=>{place(perm);return ai.layoutValue(typ,val);};
        best=tiles.slice();let bestV=value(best),cur=best,curV=bestV;
        for(let k=0;k<120;k++){
          const perm=k%3?cur.slice():shuffle(tiles.slice());
          if(k%3){const i=Math.floor(rng.next()*perm.length),j=Math.floor(rng.next()*perm.length);[perm[i],perm[j]]=[perm[j],perm[i]];}
          const score=value(perm);if(score>curV){cur=perm;curV=score;}if(score>bestV){best=perm;bestV=score;}
        }
        for(let k=0;k<200&&bestV===-Infinity;k++){const perm=shuffle(tiles.slice()),score=value(perm);if(score>-Infinity){best=perm;bestV=score;}}
        if(best.every((t,i)=>t[0]===tiles[i][0]&&t[1]===tiles[i][1]))return reject('unchanged-layout');
      }
      place(best);events.push({kind:'chaos',side,cells:indices});
      if(enemyChaos&&indices.length<36){const hit=hitWithItems(c,f,victim(next,side,c),(36-indices.length)*B.magic.chaos.perEmpty);events.push({kind:'hit',side,target:other(side),hit});finish(next,events);}
    }
    if(spell==='heal'){let sum=0;for(let k=0;k<36;k++)if(typ[k]===2){sum+=val[k];if(val[k]>1)val[k]-=2;}const amount=c.rainHeal(f,sum);f.hp+=amount;events.push({kind:'heal',side,amount});}
    if(spell==='strike'){const hit=hitWithItems(c,f,victim(next,side,c),c.strikeDamage(f),true);events.push({kind:'hit',side,target:other(side),hit});finish(next,events);}
    if(spell==='mirror')c.applyMirror(f);
    if(spell==='sacrifice'){const r=c.applySacrifice(f);events.push({kind:'sacrifice',side,...r});finish(next,events);}
    if(spell==='fury')c.applyFury(f);
    if(spell==='temper')for(const k of picks)val[k]+=2;
    if(spell==='transmute')for(const k of picks)typ[k]=3;
    if(spell==='tide'){
      (f.prepUsed ||= {}).tide=true;
      if(!f.soloPreparation){const present=[0,1,2].filter(k=>typ.includes(k));from=present[Math.floor(rng.next()*present.length)];const rest=[0,1,2].filter(k=>k!==from);to=rest[Math.floor(rng.next()*rest.length)];}
      recolored=typ.map(t=>t===from);
      const changed=Engine.convertColor(typ,from,to);events.push({kind:'tide',side,from,to,changed});
    }
    if(['fire','square','pierce'].includes(spell)){
      const shape=spell==='fire'?'cross':spell==='pierce'?'point':'square',area=c.areaSpellRules(shape),damageRule=shape==='square'?B.magic.square:B.magic.cross;
      let obs=0,charge=0;const home=F[f.faction]?.gem;
      for(const k of picks){const type=TYPES[typ[k]],value=val[k];if(side==='left'&&target.ability==='wisp'&&value<3)continue;if(typ[k]===3)obs+=value;if(area.collect){f.counts[type]+=value;if(type===home)charge+=value;}}
      if(charge)f.charge=Math.min(B.faction.charge,(f.charge||0)+charge);
      if(shape!=='point'){const hit=hitWithItems(c,f,victim(next,side,c),damageRule.fixed+obs,false,undefined,damageRule.mult);events.push({kind:'hit',side,target:other(side),hit});}
      // Direct destruction defuses marks; resonance requires a collected wave.
      for(const k of picks){typ[k]=-1;val[k]=0;if(tactical)next.board.runes[k]=null;}
      events.push({kind:'area',side,shape,cells:picks,collect:area.collect});
      if(!finish(next,events)){if(tactical){compactRunes(next.board,'down');compactRunes(next.board,'right');}else{Engine.gravity(typ,val);Engine.shiftRight(typ,val);}}
      cascadeMult=area.cascadeMult;
    }
    if(monstersEnabled&&side==='left'&&(!free||['chaos','pierce'].includes(spell))){if(!free)clearHeroEffects(next);else next.veiled=[];}
    if(next.streaks&&!free){next.streaks[side].invalid=0;next.streaks[side].skips=0;}
    // Visual delta after the spell, before any cascade. No additional simulation.
    if(tactical){
      const fx=events[0];
      if(aimed)fx.cells=picks;
      fx.changes=[];
      for(let i=0;i<36;i++)if(typ[i]!==t[i]||val[i]!==v[i])
        fx.changes.push({index:i,type:typ[i],value:val[i]});
    }
    if(!next.result){const extra=wave(next,side,c,events,cascadeMult,spell==='tide',recolored);completeAction(next,side,c,rng,events,extra,!free);}
    next.rng=rng.snapshot();
    return {ok:true,state:next,events};
  }
  function factionAbility(state,{side,revision,cell,dir,cells}={}){
    const reject=reason=>({ok:false,reason,state,events:[]});
    if(!state||state.version!==VERSION||state.ruleId!==ruleId)throw new TypeError('Unsupported battle state');
    if(state.result)return reject('battle-ended');
    if(revision!==state.revision)return reject('stale-revision');
    if(side!==state.turn)return reject('wrong-turn');
    if(!factionsEnabled)return reject('factions-disabled');
    if(!validBoard(state.board))throw new TypeError('Corrupt board');
    const old=state.fighters[side],fac=Object.hasOwn(F,old.faction)?F[old.faction]:null,id=fac?.ability?.id;
    if(!['banner','venom','hammer','growth'].includes(id))return reject('no-faction-ability');
    if(!Number.isFinite(old.charge)||old.charge<B.faction.charge)return reject('insufficient-charge');
    if(!tactical&&id==='growth'&&!Native.masteryGrowthReady(old,Native.factionMastery(old.level)))return reject('growth-already-used');
    if(!tactical&&id==='growth'&&(!integer(cell,0,35)||state.board.typ[cell]<0))return reject('invalid-cell');
    const next=copy(state),f=next.fighters[side],foe=next.fighters[other(side)],rng=restoreBattleRng(next.rng),c=combat(rng),{typ,val}=next.board,events=[{kind:'faction',side,ability:id}];
    if(tactical){
      if(id==='hammer'?(!Array.isArray(cells)||cell!==undefined||dir!==undefined):id==='growth'?(cells!==undefined||!integer(cell,0,35)||![-1,1].includes(dir)):(cell!==undefined||dir!==undefined||cells!==undefined))return reject('invalid-target-shape');
      if(id!=='venom'){
        if(f.qaUsed)return reject('faction-used');
        if(id==='banner'){const vow=Tactical.armVow(f.qaVow,f.max,cfg(f));if(!vow)return reject('vow-active');f.qaVow=vow;events[0].ability='vow';}
        if(id==='hammer'){const b=Tactical.runeSeal(runeView(next.board),cells,side,c.power(f),foe.max,cfg(f));if(!b)return reject('invalid-runes');saveRunes(next.board,b);events[0].ability='resonance';events[0].cells=[...cells].sort((a,b)=>a-b);}
        if(id==='growth'){
          const b=Tactical.wind(runeView(next.board),cell,dir);if(!b)return reject('invalid-wind');
          next.board.typ=b.map(t=>t?.type??-1);next.board.val=b.map(t=>t?.value??0);saveRunes(next.board,b);
          f.charge=0;f.qaUsed=true;next.revision++;events[0].ability='wind';events[0].cells=[cell,cell+1,cell+7,cell+6];events[0].dir=dir;
          if(Engine.bonusMap(next.board.typ)){if(f.magic)f.magicCommitted=true;wave(next,side,c,events,1,false,null,true);}
          const threshold=tactical!=='flat'&&f.level<51?5:4;
          if(!next.result&&events.some(e=>e.kind==='wave'&&e.longest>=threshold)&&!f.haste){f.haste=true;events.push({kind:'wind-haste',side});}
          completeAction(next,side,c,rng,events,false,false);next.rng=rng.snapshot();return {ok:true,state:next,events};
        }
        f.charge=0;f.qaUsed=true;next.revision++;next.rng=rng.snapshot();return {ok:true,state:next,events};
      }
    }
    f.charge=0;next.revision++;
    const mastery=Native.factionMastery(f.level,{hammerRegion:true,growthCap:15,growthGate:true});
    if(id==='banner')f.buffs.push({kind:'banner',pct:mastery.bannerPct,turns:B.faction.banner.turns,masteryRetain:!!mastery.bannerRetainExtra});
    if(id==='venom'){const poison=Native.masteryVenom(foe,Native.power(f),f.dmg,Native.factionMastery(f.level));events.push({kind:'venom',side,target:other(side),damage:poison.dmg,poison:copy(poison)});}
    if(id==='hammer'){
      if(monstersEnabled&&side==='left')next.veiled=[];
      const picks=Array.from(Native.masteryHammer(typ,3,mastery,Engine.makesLine,rng.next),p=>({i:p.i,value:p.value}));
      for(const p of picks){typ[p.i]=3;val[p.i]=p.value;}
      events.push({kind:'transform',side,cells:picks.map(p=>p.i),type:3,values:picks.map(p=>p.value)});
      completeAction(next,side,c,rng,events,false,false);
    }
    if(id==='growth'){
      if(monstersEnabled&&side==='left')next.veiled=[];
      const value=mastery.growthValue,picks=Array.from(Native.masteryGrowthPicks(typ,val,cell,2,3,mastery,Engine.resolve,rng.next));
      if(mastery.growthGate)f.masteryGrowthUsed=true;
      for(const k of picks){typ[k]=2;val[k]=value;}
      events.push({kind:'transform',side,cells:picks,type:2,value});
      if(Engine.bonusMap(typ)){if(f.magic)f.magicCommitted=true;wave(next,side,c,events);}
      f.charge=Native.masteryGrowthCharge(f.charge,mastery);
      completeAction(next,side,c,rng,events,false,false);
    }
    next.rng=rng.snapshot();return {ok:true,state:next,events};
  }
  function useItem(state,{side,revision,key}={}){
    const reject=reason=>({ok:false,reason,state,events:[]});
    if(!state||state.version!==VERSION||state.ruleId!==ruleId)throw new TypeError('Unsupported battle state');
    if(state.result)return reject('battle-ended');
    if(revision!==state.revision)return reject('stale-revision');
    if(side!==state.turn)return reject('wrong-turn');
    if(!items)return reject('items-disabled');
    const next=copy(state),rng=restoreBattleRng(next.rng),c=combat(rng);
    const r=items.use(next.fighters[side],key,c);
    if(!r.ok)return reject(r.reason);
    next.revision++;next.rng=rng.snapshot();
    return {ok:true,state:next,events:[{kind:'item',side,key,effect:r.effect}]};
  }
  function legalMoves(state){return state.result?[]:Engine.legalMoves(state.board.typ.slice()).filter(m=>lockOK(state,m));}
  return Object.freeze({arenaItems:!!items&&tactical==='progress',createBattle,swap:timed(swap,'swap'),cast:timed(cast,'cast'),factionAbility:timed(factionAbility,'faction'),useItem:timed(useItem,'item'),expireTurn,legalMoves,ruleId});
}
module.exports=Object.freeze({createBattleRules,VERSION});
