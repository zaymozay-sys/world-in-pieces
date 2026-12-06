/* Four-arm ordinary combat audit: identical initial hero, monster and board
   seed, then remove only equipment and/or consumables from the simulator. */
const sim=require('./sim');
const {targetsAt}=require('./career');
const {Hero,Gear,Bestiary,Combat}=global;
const args=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,'').split('=')));
const n=Number(args.n||50),seed=Number(args.seed||211);
if(!Number.isInteger(n)||n<1||!Number.isInteger(seed))throw Error('invalid sample');
const levels=[1,21,41,61,81,100],factions=['human','dwarf','elf','lizard'];
const modes=['normal','noGear','noBag','neither'];
const sums={};
const blank=()=>({n:0,forecast:0,actualGearForecast:0,wins:Object.fromEntries(modes.map(k=>[k,0])),actions:Object.fromEntries(modes.map(k=>[k,0]))});
let serial=0;
for(const level of levels){
  const tier=Hero.tierFor(level),targets=[tier-1,tier,tier+1].flatMap(t=>targetsAt(t));
  for(const faction of factions)for(let k=0;k<n;k++){
    const s=(seed+Math.imul(++serial,2654435761))>>>0;
    sim.seed(s);
    const target=targets[Math.floor(sim.rand()*targets.length)];
    const gt=k%2===0?tier:Math.max(1,tier-1);
    const gear=Gear.randomLoadout(Infinity,sim.rand,gt);
    const sc=Bestiary.scaledAt(target.id,target.mlvl,1,level);
    const encounterSeed=(s^0x91c473af)>>>0,boardSeed=(s^0x3f652b19)>>>0;
    const result={};let p,actualP,hasGear,hasBag;
    for(const mode of modes){
      sim.seed(encounterSeed);
      const h=sim.makeHero({faction,level,gear});
      const m=sim.makeMonster(target.id,target.t,{level,mlvl:target.mlvl});
      if(mode==='normal'){
        p=Combat.winChance(h,{max:sc.hp,dmg:sc.dmg,stats:sc.stats,ai:sc.ai},target.id);
        actualP=Combat.winChance(h,{max:m.max,dmg:m.dmg,stats:m.stats,ai:m.level},target.id);
        hasGear=Gear.totalCost(m.gear)>0;hasBag=Object.values(m.bag).some(v=>v>0);
      }
      if(mode==='noGear'||mode==='neither'){
        m.gear=Gear.emptyLoadout();m.stats=Gear.combine(Gear.stats(m.gear),sc.stats);m.weaponPerk=Gear.weaponPerk(m.gear);m.max=m.hp=Math.round(sc.hp+m.stats.health);
      }
      if(mode==='noBag'||mode==='neither')m.bag={};
      sim.seed(boardSeed);
      const r=sim.Battle(h,m,sim.humanPlayer()).run();
      result[mode]={won:Number(r.winner==='left'),actions:r.stats.heroActions};
    }
    if(!hasGear&&(result.normal.won!==result.noGear.won||result.normal.actions!==result.noGear.actions||result.noBag.won!==result.neither.won||result.noBag.actions!==result.neither.actions))throw Error('empty equipment changed the matched control');
    const groups=['all',`level${level}`,hasGear?'gear':'noGearAvailable',hasBag?'bag':'noBagAvailable',p>=.8?'forecast80plus':p>=.55?'forecast55to80':'forecastBelow55'];
    if(hasGear&&hasBag)groups.push('gearAndBag');
    for(const g of groups){const a=sums[g]??=blank();a.n++;a.forecast+=p;a.actualGearForecast+=actualP;for(const mode of modes){a.wins[mode]+=result[mode].won;a.actions[mode]+=result[mode].actions;}}
  }
  console.error(`Level ${level}: ${serial} encounters`);
}
for(const [group,a] of Object.entries(sums))console.log(JSON.stringify({group,...a}));
