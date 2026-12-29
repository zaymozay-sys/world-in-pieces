// Same board seed, equipment and opponent for every intervention.
const sim=require('./sim'), Hero=require('../js/hero'), Gear=require('../js/items');
const n=Number(process.argv[2]||20);
for(let level=10;level<=100;level+=10){
  const hp=Hero.baseHp(level);
  const steps={baseline:0,health:Math.round(hp*.2),power:Math.ceil(hp/80),defense:Math.ceil(hp/100),
    initiative:15,block:15,ricochet:15,fury:15,cunning:15,venom:15,leech:15,leechPower:15};
  for(let i=0;i<n;i++){
    const seed=level*1000+i+Number(process.argv[3]||0), faction=['human','elf','lizard','dwarf'][i%4];
    sim.seed(seed);
    const gear=sim.typicalGear(level,.85);
    for(const [key,step] of Object.entries(steps)){
      sim.seed(seed);
      const hero=sim.makeHero({level,faction,gear,extra:{leech:10,leechPower:10}});
      const shadow=sim.makeShadow({level,faction,ai:55,seed});
      const delta=Math.min(step,(Gear.CAPS[key]??Infinity)-(hero.stats[key]||0));
      if(step)hero.stats[key]+=delta;
      if(key==='health'){hero.max+=delta;hero.hp+=delta;}
      const result=sim.Battle(hero,shadow,sim.PLAYERS[process.argv[4]||'avg']()).run();
      console.log([level,seed,key,delta,result.winner,hero.hp/hero.max-shadow.hp/shadow.max].join(','));
    }
  }
}
