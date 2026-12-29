// Display-only estimate in health equivalents. No price, equip or combat hooks.
const GearValue = (() => {
  const H = typeof Hero !== 'undefined' ? Hero : require('./hero');
  const G = typeof Gear !== 'undefined' ? Gear : require('./items');
  const weights = {health:1,power:5.2,defense:9.3,initiative:0.48,block:1.36,ricochet:3.34,fury:0.49,cunning:0.53,venom:1.01};
  const regen = 0.0115;
  function value(stats, level) {
    const capped = G.combine(G.blankStats(),stats);
    const unit = H.baseHp(level)/100;
    let total = regen*capped.leech*capped.leechPower*unit;
    for(const [key,w] of Object.entries(weights))total+=w*capped[key]*(G.CAPS[key]?unit:1);
    return total;
  }
  function equipped(gear) {
    const level=Profile.level();
    const base=Profile.totalStats(G.emptyLoadout());
    return Math.round(value(Profile.totalStats(gear),level)-value(base,level));
  }
  return {value,equipped,weights,regen};
})();
if(typeof module !== 'undefined' && module.exports)module.exports=GearValue;
