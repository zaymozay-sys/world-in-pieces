// Offline only. No writes to game data or player profiles.
const fs=require('node:fs'),assert=require('node:assert/strict');
const G=require('../js/items'),H=require('../js/hero'),B=require('../js/bestiary'),F=require('../js/factions');
const E=require('../js/world-economy'),X=require('../js/hexmap'),A=require('../js/elixirs'),Forge=require('../js/forge');
const chance=require('../js/balance').rewards.consumableChance;
const stock=Object.keys(G.CONSUMABLES);
const header=s=>[s.split(' ')];
function save(name,rows){
  const path='docs/fair-'+name+'.csv',csv=rows.map(r=>r.join(',')).join('\n')+'\n';
  assert.ok(!/NaN|undefined|Infinity/.test(csv));
  if(process.argv.includes('--check'))assert.equal(fs.readFileSync(path,'utf8')===csv,true,path);
  else fs.writeFileSync(path,csv);
  console.log(path,rows.length-1);
}
const paths=header('faction win_percent seed reached_level battles wins coins pouches milestones item_count sold_items resource_count sold_resources consumables gift_elixirs purchases repairs scroll_cost balance lowest_balance');
const access=header('faction level kind item fee full_cost wins proposed_ceiling');
const repair=header('faction level win_reward loss_repair proposed_repair');
const guard=G.ITEMS.filter(b=>b.set==='guard');
const outfit=t=>Object.fromEntries(guard.map(b=>[b.type==='shield'?'off':b.type,{id:b.id,tier:t}]));
for(const f of ['human','dwarf','elf','lizard']){
  const shop=n=>Math.round(n*F.perk(f,'shop'));
  const levels=[null];
  for(let l=1;l<=100;l++){
    const t=H.tierFor(l),p=E.forecast(l,f,outfit(t),0);
    levels.push(p);
    repair.push([f,l,p.reward,p.repair,Math.min(p.repair,Math.floor(p.reward*.75))]);
    const add=(kind,id,fee,cost)=>access.push([f,l,kind,id,fee,cost,(cost/p.reward).toFixed(3),Math.min(cost,p.reward)]);
    for(const [k,c] of Object.entries(G.CONSUMABLES)){
      if(c.alchemy || !k.startsWith('scroll') && k!=='luck')continue;
      const cost=shop(H.battleConsumablePrice(c.price,l));
      add('shop',k,cost,cost);
    }
    for(const k of A.ORDER){
      if(A.KINDS[k].noBrew)continue;
      const fee=A.price(t,k);
      const options=Forge.ownList(k,t).map(r=>shop(3*B.resPrice(r,t))*A.need(t));
      assert.ok(options.length,k);
      add('brew',k,fee,fee+Math.min(...options));
    }
  }
  for(const rate of [60,80,95])for(let seed=1;seed<=10;seed++){
    const rng=X.rng(seed+rate*100),kills={};
    let xp=0,l=1,battles=0,wins=0,coins=0,pouches=0,milestones=0,items=0,sold=0,res=0,materials=0,cons=0,gift=0;
    let buys=0,repairs=0,scroll=0,lowest=500,colour=0,free=0;
    const balance=()=>500+coins+pouches+milestones+sold+materials-buys-repairs-scroll;
    while(l<100){
      assert.ok(++battles<100000);
      const t=H.tierFor(l),p=levels[l],id=p.foe;
      if(colour!==t){
        colour=t;
        buys+=guard.reduce((sum,b)=>sum+shop(G.item({id:b.id,tier:t}).price),0);
      }
      if(battles%5===0){
        if(free)free--;else scroll+=p.scroll;
      }
      lowest=Math.min(lowest,balance());
      if(rng()*100>=rate){repairs+=p.repair;lowest=Math.min(lowest,balance());continue;}
      wins++;
      const d=B.rollDrops(id,t,rng,f,t,1,l);
      const reward=Math.round(d.coins*F.perk(f,'coins'));
      coins+=reward;
      kills[id]=(kills[id]||0)+1;
      const mult=({10:10,50:30,100:80})[kills[id]];
      if(mult)milestones+=Math.max(20,reward*mult);
      for(const r of d.resources){res+=r.n;materials+=r.n*B.resSellPrice(r.kind,r.tier);}
      if(d.item){const it=G.item(d.item);items++;sold+=G.sellValue(it.price,it.tier);}
      if(rng()<chance){cons++;if(stock[Math.floor(rng()*stock.length)]==='scroll')free++;}
      if(rng()<.03)pouches+=Math.max(30,reward*5);
      xp+=H.xpReward(B.MONSTERS[id],t,l,l);
      const next=H.levelOf(xp).level;
      if(next>=3&&next<=5)gift=1;
      if(next!==l){
        l=next;
        if(l%10===0)paths.push([f,rate,seed,l,battles,wins,coins,pouches,milestones,items,sold,res,materials,cons,gift,buys,repairs,scroll,balance(),lowest]);
      }
    }
  }
}
const upgrades=header('faction item tier current_min replacement target savings_needed');
for(const row of fs.readFileSync('docs/economy-upgrades.csv','utf8').trim().split('\n').slice(1)){
  const [f,id,t,,,,,replace,,best]=row.split(',');
  const target=Math.min(+best,Math.floor(.9*replace));
  upgrades.push([f,id,t,best,replace,target,best-target]);
}
assert.equal(paths.filter(r=>r[3]===100).length,120);
save('paths',paths);save('access',access);save('repair',repair);save('upgrades',upgrades);
