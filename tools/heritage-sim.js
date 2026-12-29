// Paired shadow fights. Equal level and point ceiling, no fillers or runes.
const sim = require('./sim');
const Gear = require('../js/items'), Hero = require('../js/hero');
const assert = require('node:assert/strict');
const cap=tier=>({3:268,6:550,9:1250})[tier];
function suit(id,tier,faction,level) {
  let gear=Gear.emptyLoadout();
  for(const b of Gear.ITEMS.filter(i=>i.set===id && !(id==='sea' && i.type==='weapon2'))) {
    const e=Gear.makeEntry(b.id,tier);
    const slot=Gear.SLOTS.find(s=>!gear[s] && Gear.canEquip(gear,e,s,faction,level).ok);
    assert.ok(slot,id+' '+b.id);
    gear=Gear.equip(gear,e,slot);
  }
  assert.equal(Gear.equipped(gear).length,Gear.setMaxPieces(id));
  assert.ok(Gear.totalCost(gear)<=cap(tier),id);
  return gear;
}
const n=Number(process.argv[2]||12);
for(const [tier,ids] of [[3,'guard swift wanderer archer'],[6,'mage berserk ancient crown rune grove scale tracker'],[9,'hammer bastion legend sea moon granite']]) {
  const level=Hero.itemLevel(tier)+9;
  const group=ids.split(' ');
  for(const [j,id] of group.entries()) {
    const other=group[(j+1)%group.length];
    const a=Gear.SETS[id].faction,b=Gear.SETS[other].faction;
    const opponent=a && b && a!==b ? 'ancient' : other;
    if(process.argv[4] && !process.argv[4].split(",").includes(id))continue;
    const faction=a||b||'human';
    const gear=suit(id,tier,faction,level), rival=suit(opponent,tier,faction,level);
    let wins=0,draws=0;
    for(let i=1;i<=n;i++)for(const reverse of [false,true]){
      sim.seed(i+Number(process.argv[3]||0));
      const left=sim.makeHero({level,faction,gear:reverse?rival:gear});
      const right=sim.makeHero({level,faction,gear:reverse?gear:rival});
      const shadow=sim.makeShadow({level,faction,ai:80,seed:i+Number(process.argv[3]||0)});
      for(const k of ['gear','stats','weaponPerk','base','max','hp'])shadow[k]=right[k];
      const {winner}=sim.Battle(left,shadow,sim.PLAYERS.strong()).run();
      if(winner===(reverse?'right':'left'))wins++;
      if(!['left','right'].includes(winner))draws++;
    }
    console.log([level,faction,id,opponent,Gear.totalCost(gear),Gear.totalCost(rival),cap(tier),wins,2*n,draws].join(' '));
  }
}
