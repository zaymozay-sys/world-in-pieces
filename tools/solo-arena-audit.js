/* Arena difficulty screen, simulation only. Uses generated shadows, not live PvP.
   node tools/solo-arena-audit.js [samples per cell] */
const assert=require('node:assert/strict');
const sim=require('./sim');
const World=require('../js/world.js');
const {Gear,Factions,Hero}=global;
const n=Number(process.argv[2]||24);
assert(Number.isInteger(n)&&n>0);
// Non-locked full sets, legal slots; fill remaining slots with regular equipment.
function optimizedGear(faction,level,tier,set){
  const entries=Gear.ITEMS.filter(i=>i.set===set).map(i=>Gear.makeEntry(i.id,tier));
  let best=Gear.emptyLoadout();
  function visit(i,g){
    if(i===entries.length){if(Gear.equipped(g).length>Gear.equipped(best).length)best=g;return;}
    visit(i+1,g);
    for(const slot of Gear.SLOTS)if(!g[slot]&&Gear.canEquip(g,entries[i],slot,faction,level).ok)visit(i+1,Gear.equip(g,entries[i],slot));
  }
  visit(0,Gear.emptyLoadout());
  assert.equal(Gear.equipped(best).length,Gear.setMaxPieces(set));
  const random=Gear.randomLoadout(Infinity,sim.rand,tier);
  for(const slot of Gear.SLOTS)if(!best[slot]&&random[slot]&&Gear.canEquip(best,random[slot],slot,faction,level).ok){
    const next=Gear.equip(best,random[slot],slot);
    if(Gear.equipped(next).length===Gear.equipped(best).length+1)best=next;
  }
  return best;
}
for(const [fi,faction] of Factions.ORDER.entries()){
  for(const level of [71,81,91,100]){
    for(const rank of [5,7,9]){
      for(const profile of ['ordinary','equipped','tracker','granite']){
        let wins=0,draws=0,actions=0;
        const byRule={};
        for(let i=0;i<n;i++){
          sim.seed((294+Math.imul(1+i+n*(fi+4*(level+101*rank)),2654435761))>>>0);
          const tier=Hero.tierFor(level);
          const gear=['tracker','granite'].includes(profile)?optimizedGear(faction,level,tier,profile):Gear.randomLoadout(Infinity,sim.rand,Math.max(1,tier-(profile==='ordinary'?1:0)));
          const sh=World.shadow(rank,level,sim.rand);
          sh.rule=World.ARENA_RULES[i%World.ARENA_RULES.length].id;
          const a=sim.makeHero({faction,level,gear});
          const b=sim.makeShadow(sh);
          const S=sim.Battle(a,b,sim.humanPlayer()).run();
          const win=S.winner==='left';
          wins+=Number(win);draws+=Number(S.winner==='draw');actions+=S.stats.heroActions;
          const row=byRule[sh.rule]??={n:0,wins:0};row.n++;row.wins+=Number(win);
        }
        console.log(JSON.stringify({kind:'arena',faction,level,rank,profile,n,wins,draws,actions,byRule}));
      }
    }
  }
}
