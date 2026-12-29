// Paired comparisons, with identical slots and board seed in each group.
const sim=require('./sim'), G=require('../js/items'), H=require('../js/hero');
const assert=require('node:assert/strict');
const n=Number(process.argv[2]||40);
const stress=process.argv[3]==='stress';
for(const level of (stress?[30,90]:[10,30,60,90,100])){
  const tier=H.tierFor(level);
  const [a,b]=level>=90?['bastion','granite']:level>=60?['mage','berserk']:['guard','swift'];
  const slots=level>=90?['head','chest','legs','shoulders','weapon1','shield']:level>=60?
    ['head','chest','legs','arms','belt','amulet','weapon2']:['head','chest','legs','arms'];
  const piece=(set,type)=>G.ITEMS.find(i=>i.set===set&&i.type===type).id;
  function build(ids){
    let gear=G.emptyLoadout();
    for(const id of ids){
      const e={id,tier}, slot=G.SLOTS.find(s=>!gear[s]&&G.canEquip(gear,e,s,'human',level).ok);
      assert.ok(slot,id);
      gear=G.equip(gear,e,slot);
    }
    assert.equal(G.equipped(gear).length,ids.length);
    return gear;
  }
  const cases=[];
  for(const count of [slots.length,0,Math.ceil(slots.length/2)]){
    const ids=slots.map((type,i)=>piece(i<count?a:b,type));
    if(level<60)ids.push('sword-novice','shield-wood');
    cases.push([count===slots.length?a:count===0?b:a+'+'+b,build(ids),false]);
  }
  for(const id of ['crossbow-heavy','morningstar']){
    const gear=stress?build([id,...['head','chest','legs','arms'].map(t=>piece(a,t))]):build([id,'leather-head','leather-chest','leather-legs','leather-arms','amulet-power']);
    cases.push([id+'-off',gear,true],[id,gear,false]);
  }
  for(let i=0;i<n;i++){
    const seed=level*10000+i+(stress?500:0);
    for(const [key,gear,disable] of cases){
      if(stress && !gear.main.id.match(/^(crossbow-heavy|morningstar)$/))continue;
      sim.seed(seed);
      const hero=sim.makeHero({level,faction:'human',gear});
      if(disable)hero.weaponPerk=null;
      const rival=sim.makeShadow({level,faction:'human',ai:55,seed});
      if(stress)rival.stats.block=40;
      const result=sim.Battle(hero,rival,sim.PLAYERS.good()).run();
      console.log([level,seed,key,G.totalCost(gear),result.winner,hero.hp/hero.max-rival.hp/rival.max].join(','));
    }
  }
}
