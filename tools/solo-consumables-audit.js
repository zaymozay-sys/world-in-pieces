/* Matched-seed consumable economics using actual ordinary map targets.
   All gear is fixed per matchup, no locked sets or paid perks.
   10 colours x 4 factions x 2 targets x 9 strategies x N battles. */
const assert=require('node:assert/strict');
const sim=require('./sim'),{targetsAt}=require('./career');
const {Hero:H,Gear:G,Bestiary:B,Factions:F,Elixirs:E,Balance}=global;
const Forge=require('../js/forge'),Ammo=require('../js/ammo');
const n=Number(process.argv[2]||24);
assert(Number.isInteger(n)&&n>0);
const sets={human:'crown',dwarf:'rune',elf:'grove',lizard:'scale'};
function fitted(faction,level,t){
  const pool=G.itemsFor(faction);
  let gear=G.emptyLoadout(),best=gear;
  const entries=pool.filter(i=>i.set===sets[faction]).map(i=>G.makeEntry(i.id,t));
  function visit(i,g){
    if(i===entries.length){if(G.equipped(g).length>G.equipped(best).length)best=g;return;}
    visit(i+1,g);
    for(const slot of G.SLOTS)if(!g[slot]&&G.canEquip(g,entries[i],slot,faction,level).ok){
      const next=G.equip(g,entries[i],slot);
      if(G.equipped(next).length===G.equipped(g).length+1)visit(i+1,next);
    }
  }
  visit(0,gear);gear=best;
  assert(G.equipped(gear).length>=2);
  for(const slot of G.SLOTS)if(!gear[slot]){
    const choices=pool.filter(i=>G.fits(slot,i.type)).map(i=>G.makeEntry(i.id,t)).filter(e=>G.canEquip(gear,e,slot,faction,level).ok).sort((a,b)=>G.item(b).cost-G.item(a).cost);
    for(const e of choices){const next=G.equip(gear,e,slot);if(G.equipped(next).length===G.equipped(gear).length+1){gear=next;break;}}
  }
  return gear;
}
const sum=(v,fn)=>Object.entries(v).reduce((a,[k,n])=>a+n*fn(k),0);
for(let tier=1;tier<=10;tier++){
  const level=Math.min(100,H.itemLevel(tier)+4);
  const available=Object.keys(B.RESOURCES).filter(k=>Forge.sourceOf(k,tier));
  const elixirCost=key=>{const {kind,tier:t}=E.split(key);const src=Forge.ownList(kind,t).filter(k=>available.includes(k));assert(src.length,key);return E.price(t,kind)+E.need(t)*Math.min(...src.map(k=>B.resSellPrice(k,t)));};
  const targets=targetsAt(tier).filter(x=>!B.MONSTERS[x.id].setDrop);
  assert(targets.length);
  for(const faction of F.ORDER){
    const gear=fitted(faction,level,tier),shot=G.shotKind(gear)||Ammo.forFaction(faction);
    const unit=H.battleConsumablePrice(Ammo.CATALOG[shot].price,level);
    const shotCost=Math.min(...available.map(k=>(Ammo.brewNeed(null,unit,B.resPrice(k,tier),1)*B.resSellPrice(k,tier)+Ammo.brewFee(unit))/Ammo.brewOut(null,1)));
    const repair=Object.entries(gear).reduce((a,[slot,e])=>{if(!e||G.WEAR_SLOTS_SKIP.includes(slot))return a;const c=G.repairCost({...e,dur:G.durMax(e.tier)-1},1);return a+(c>0?Math.max(1,Math.round(c*F.perk(faction,'forge'))):0);},0);
    const selected=[...targets].sort((a,b)=>Math.abs(a.mlvl-level)-Math.abs(b.mlvl-level)||a.id.localeCompare(b.id));
    const equal=selected[0];
    const hard=[...targets].filter(x=>x.id!==equal.id).sort((a,b)=>Math.abs(a.mlvl-(level+3))-Math.abs(b.mlvl-(level+3))||a.id.localeCompare(b.id))[0]||equal;
    for(const [targetType,target] of [['near',equal],['harder',hard]]){
      const coin=B.coinsAt(target.id,tier,target.mlvl)*F.perk(faction,'coins');
      const res=B.MONSTERS[target.id].drops.reduce((a,[k,p,lo,hi])=>a+Math.min(1,p/(Balance.gameLength||1))*(lo+hi)/2*B.resSellPrice(k,tier),0);
      const loot=coin+res;
      const strategies={base:{},health:{elixirs:{health:tier}},power:{elixirs:{power:tier}},powerSelective:{elixirs:{power:tier},powerAudit:{selective:true}},power2:{elixirs:{power:tier},powerAudit:{turns:2}},power3:{elixirs:{power:tier},powerAudit:{turns:3}},powerSelective2:{elixirs:{power:tier},powerAudit:{selective:true,turns:2}},shot:{ammo:{[shot]:1}},combined:{elixirs:{health:tier,power:tier},ammo:{[shot]:2}}};
      let base=null;
      for(const [strategy,opts] of Object.entries(strategies)){
        const r=sim.simulate({faction,level,monster:target.id,tier,mlvl:target.mlvl,gear,n,seedBase:293,player:()=>sim.humanPlayer({onlySpells:Object.keys(Balance.magic.costs).filter(k=>level>=(Balance.spellUnlock[k]||1))}),...opts});
        const expense=(sum(r.elixirsUsed,elixirCost)+sum(r.ammoUsed,()=>shotCost))/n;
        const net=r.win*loot-expense-(1-r.win-r.draws)*repair;
        assert(Number.isFinite(net));
        if(strategy==='base')base={win:r.win,net};
        console.log(JSON.stringify({kind:'combat-economy',tier,level,faction,targetType,monster:target.id,monsterLevel:target.mlvl,strategy,n,win:r.win,draw:r.draws,loot,expense,repair,net,deltaWin:r.win-base.win,deltaNet:net-base.net,elixirsUsed:r.elixirsUsed,ammoUsed:r.ammoUsed}));
      }
    }
  }
}
