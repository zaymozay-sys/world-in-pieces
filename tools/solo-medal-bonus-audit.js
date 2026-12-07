// Compare identical heroes and seed pairs; change only unlocked medal bonuses.
const assert=require('node:assert/strict');
const sim=require('./sim'),{targetsAt}=require('./career');
const {Hero:H,Gear:G,Bestiary:B,Factions:F,Medals:M,Combat:C}=global;
const n=Number(process.argv[2]||48);
const old={strike:[5,15,40,100,220,450,850,1500,2500,4000],spell:[100,300,750,1500,3000,6000,12000,25000,50000,100000],drunk:[50,150,400,900,1800,3000,4500,6500,9000,12000]};
const now={strike:M.STRIKE_MILESTONES,spell:M.SPELL_MILESTONES,drunk:M.DRUNK_MILESTONES};
const sets={human:'crown',dwarf:'rune',elf:'grove',lizard:'scale'};
function fitted(faction,level,tier){
 const pool=G.itemsFor(faction);let best=G.emptyLoadout();
 const entries=pool.filter(i=>i.set===sets[faction]).map(i=>G.makeEntry(i.id,tier));
 function visit(i,g){if(i===entries.length){if(G.equipped(g).length>G.equipped(best).length)best=g;return;}
 visit(i+1,g);for(const slot of G.SLOTS)if(!g[slot]&&G.canEquip(g,entries[i],slot,faction,level).ok){const next=G.equip(g,entries[i],slot);if(G.equipped(next).length===G.equipped(g).length+1)visit(i+1,next);}}
 visit(0,best);return best;
}
function earned(thresholds,counters){return Object.entries(thresholds).flatMap(([prefix,ms])=>ms.flatMap((v,i)=>counters[prefix]>=v?[{id:prefix+':'+now[prefix][i],tier:1}]:[]));}
function stats(ids,L){const s=M.bonusStats(ids,{});if(s.defense)s.defense=Math.max(1,Math.round(s.defense*C.armorUnit(H.dmgMult(L))));return s;}
const fixtures=[{level:25,strike:100,spell:3000,drunk:150},{level:55,strike:500,spell:12000,drunk:750},{level:85,strike:1500,spell:30000,drunk:1500},{level:100,strike:2500,spell:45000,drunk:2500}];
for(const c of fixtures){
 const L=c.level,t=H.tierFor(L),idsOld=earned(old,c),idsNew=earned(now,c),extraOld=stats(idsOld,L),extraNew=stats(idsNew,L);
 console.log(JSON.stringify({kind:'medal-stats',level:L,counters:c,old:extraOld,new:extraNew,oldCount:idsOld.length,newCount:idsNew.length}));
 const choices=targetsAt(t).filter(x=>!B.MONSTERS[x.id].setDrop).sort((a,b)=>Math.abs(a.mlvl-L)-Math.abs(b.mlvl-L));
 assert(choices.length);
 for(const faction of F.ORDER){
 const gear=fitted(faction,L,t);
 for(const target of choices.slice(0,2)){
  const opts={faction,level:L,monster:target.id,tier:t,mlvl:target.mlvl,gear,n,seedBase:293,player:()=>sim.humanPlayer({fullSpells:true,onlySpells:['strike',...['lightning',...Object.keys(Balance.spellUnlock)].filter(k=>H.isSpellUnlocked(k,L)).slice(0,H.spellSlots(L))]})};
  const a=sim.simulate({...opts,extra:extraOld}),b=sim.simulate({...opts,extra:extraNew});
  console.log(JSON.stringify({kind:'medal-combat',level:L,faction,monster:target.id,n,oldWin:a.win,newWin:b.win,delta:b.win-a.win}));
 }
 }
}
