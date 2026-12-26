'use strict';
const {createElixirs}=require('./elixirs.cjs');
const LEGACY=['potion','elixir','dust','scroll','luck','honeyjar','storm','scrollvenom','scrollregen','stoneskin'];
const TYPES=['sapphire','ruby','emerald'];
const DEFAULT_CAPS={initiative:50,ricochet:40,block:50,fury:35,cunning:30,venom:30,leech:50,leechPower:30};
function createBattleItems({balance,caps={},duration='one-turn',extra=0}={}){
  if(!balance?.consumables||!Number.isInteger(extra)||extra<0||extra>100)throw new TypeError('Invalid item rules');
  const E=createElixirs({duration}),limits={...DEFAULT_CAPS,...caps};
  function parse(key){
    if(typeof key!=='string')return null;
    const m=/^([a-z]+)(?:@([1-9]|10))?$/.exec(key);
    if(m&&LEGACY.includes(m[1]))return {kind:m[1],legacy:true,tier:Number(m[2]||0)};
    const e=/^([a-z]+):([1-9]|10)$/.exec(key);
    if(e&&Object.hasOwn(E.KINDS,e[1])&&e[1]!=='food')return {kind:e[1],legacy:false,tier:Number(e[2])};
    return null;
  }
  function initialize(f){
    const bag=f.bag??{};
    if(typeof bag!=='object'||Array.isArray(bag)||!bag)throw new TypeError('Invalid bag');
    for(const [key,n] of Object.entries(bag))if(!parse(key)||!Number.isSafeInteger(n)||n<0)throw new TypeError('Invalid bag entry '+key);
    f.bag={...bag};f.itemsUsed={};f.elx={};f.elxCds={};f.elxDelta={};f.elxPct=0;f.elxSide={};f.elxUsed={};
  }
  // Reversible overlay on the already assembled stats. Preserve intervening permanent changes.
  // Not a substitute for the original gear/profile recalc pipeline.
  function recalc(f){
    for(const [k,v] of Object.entries(f.elxDelta))f.stats[k]=(f.stats[k]||0)-v;
    f.elxDelta={};
    for(const [k,v] of Object.entries(E.bonusStats(f.elx))){
      const base=f.stats[k]||0,delta=Math.max(0,Math.min(v,(limits[k]??Infinity)-base));
      f.stats[k]=base+delta;f.elxDelta[k]=delta;
    }
    f.elxPct=E.activePct(f.elx);
  }
  function endTurn(f){E.tick(f.elx);recalc(f);f.itemsUsed={};}
  function beginTurn(f){for(const k of Object.keys(f.elxCds))f.elxCds[k]=Math.max(0,f.elxCds[k]-1);}
  const defaultExtra=extra;
  function use(f,key,c){
    const reject=reason=>({ok:false,reason});
    const extra=f.elixirExtra??defaultExtra,mult=1+.05*extra;
    const p=parse(key);if(!p)return reject('unsupported-item');
    if(!Object.hasOwn(f.bag,key)||!(f.bag[key]>0))return reject('item-unavailable');
    const {kind,tier,legacy}=p,used=legacy?kind:'elx:'+kind;
    if(f.itemsUsed[used])return reject('already-used-this-turn');
    let effect;
    if(legacy){
      effect=c.useConsumable(f,key,TYPES);
      if(!effect)return reject('effect-unavailable');
      if(kind==='storm'){f.magicCommitted=false;f.magicPaid=0;}
    }else{
      const K=E.KINDS[kind];
      if(K.mode==='instant'){
        if(f.elxCds[kind]>0)return reject('cooldown');
        if(kind==='health'){if(f.hp>=f.max)return reject('full-health');const heal=Math.min(f.max-f.hp,Math.round(E.heal(tier)*mult));f.hp+=heal;effect={kind,heal};}
        if(kind==='stones'){const stones=Math.round(E.stonesGain(tier)*mult);for(const k of TYPES)f.counts[k]+=stones;effect={kind,stones};}
        if(kind==='swap'){let hi=TYPES[0],lo=TYPES[0];for(const k of TYPES){if(f.counts[k]>f.counts[hi])hi=k;if(f.counts[k]<f.counts[lo])lo=k;}const n=E.swapMove(tier,f.counts[hi],f.counts[lo],mult);if(!n)return reject('no-imbalance');f.counts[hi]-=n;f.counts[lo]+=n;effect={kind,from:hi,to:lo,stones:n};}
        f.elxCds[kind]=E.cdOf(kind);
      }else if(kind==='endure'){
        if(f.endure)return reject('effect-unavailable');f.endure=true;effect={kind};
      }else{
        const active=f.elx[kind];if(active&&active.left>0&&(active.tier>tier||(K.mode==='turn'&&active.tier===tier)))return reject('stronger-active');
        if(!E.drink(f.elx,kind,tier,extra))return reject('effect-unavailable');
        if(K.haste)f.haste=true;
        f.elxUsed[kind]=false;recalc(f);effect={kind,tier,turns:f.elx[kind].left};
      }
      // Original high-tier life/cunning side bonuses are once per battle.
      const fx=E.effect(kind,tier);
      if(fx&&!f.elxSide[kind]&&(fx.venom||fx.leech)){
        f.elxSide[kind]=true;
        for(const k of ['venom','leech','leechPower'])if(fx[k])f.stats[k]=(f.stats[k]||0)+fx[k];
        effect.sideEffect={...fx};
      }
    }
    f.itemsUsed[used]=true;f.bag[key]--;return {ok:true,effect};
  }
  // Reactive effects are consumed once per dose, only while that dose is active.
  function react(f,kind){
    const active=f.elx?.[kind];
    if(!active||active.left<=0||f.elxUsed?.[kind])return null;
    const fx=E.effect(kind,active.tier);if(!fx)return null;
    (f.elxUsed||(f.elxUsed={}))[kind]=true;return fx;
  }
  function hit(c,attacker,target,amount,raw=false,rand=undefined,multiplier=1){
    const reactions=[];
    if(amount>0&&!raw){
      const fx=react(target,'defense');
      if(fx){multiplier*=Math.max(.01,1-fx.v/100);reactions.push({kind:'defense',percent:fx.v});}
    }
    const result=c.hit(attacker,target,amount,raw,rand,multiplier);
    if(result.kind==='block'||result.kind==='blockreflect'){
      const fx=react(target,'block');
      if(fx){const damage=Math.max(1,Math.round(amount*fx.v/100));const revived=c.loseHp(attacker,damage);reactions.push({kind:'block',damage,revived});}
    }
    if((result.kind==='reflect'||result.kind==='blockreflect')&&target.hp>0){
      const fx=react(target,'ricochet');
      if(fx){const heal=Math.min(target.max-target.hp,Math.max(1,Math.round((target.dmg||1)*balance.damage.stone*fx.v)));target.hp+=heal;reactions.push({kind:'ricochet',heal});}
    }
    return reactions.length?{...result,reactions}:result;
  }
  return Object.freeze({initialize,use,endTurn,beginTurn,hit});
}
module.exports=Object.freeze({createBattleItems});
