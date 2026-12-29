// Run from repository root. Costs in copper, normal daytime PvE, no sales.
const fs=require('node:fs'),assert=require('node:assert/strict');
const E=require('../js/world-economy'),G=require('../js/items'),F=require('../js/factions');
const H=require('../js/hero'),B=require('../js/bestiary'),Forge=require('../js/forge');
const recipes=require('../js/forge-data').upgrade;
function *choices(slots,i=0){
  if(i===slots.length){yield [];return;}
  for(let j=0;j<slots[i][2].length;j++)for(const rest of choices(slots,i+1))yield [j,...rest];
}
const read=file=>fs.readFileSync('docs/'+file+'.csv','utf8').trim().split('\n').slice(1).map(x=>x.split(','));
function write(file,rows){
  const csv=rows.map(r=>r.join(',')).join('\n')+'\n';
  assert.ok(!/NaN|undefined|Infinity/.test(csv));
  const path='docs/'+file+'.csv';
  if(process.argv.includes('--check'))assert.ok(fs.readFileSync(path,'utf8')===csv,path);
  else fs.writeFileSync(path,csv);
  console.log(path,rows.length-1);
}
const fields=s=>s.split(' ');
const saves=[fields('faction level foe coins_win repair_loss scroll net60 net80 net80_scroll5 net80_scroll1')];
const sets=[fields('faction set tier level coin_target materials_count wins_only battles60 battles80 battles80_scroll5 battles80_scroll1')];
const upgrades=[fields('faction id from_tier fee materials total new_shop_price net_replacement ratio best_total best_choice')];
function forecast(level,faction,amount){
  const gear={};
  for(const b of G.ITEMS.filter(i=>i.set==='guard'))gear[b.type==='shield'?'off':b.type]={id:b.id,tier:H.tierFor(level)};
  return E.forecast(level,faction,gear,amount);
}
for(const [f,id,t,l,,,,total,,materials,drops] of read('gear-path')){
  if(+drops)continue;
  const p=forecast(+l,f,+total);
  sets.push([f,id,t,l,total,materials,...[p.perfect,p.hard,p.regular,p.occasional,p.frequent].map(s=>s.battles??'deficit')]);
}
for(const f of ['human','elf','dwarf','lizard']){
  const shop=n=>Math.round(n*F.perk(f,'shop'));
  for(let l=1;l<=100;l++){
    const p=forecast(l,f,0);
    saves.push([f,l,p.foe,p.reward,p.repair,p.scroll,p.hard.net,p.regular.net,p.occasional.net,p.frequent.net]);
  }
  for(const b of G.itemsFor(f).filter(x=>x.rarity!=='epic'))for(let tier=1;tier<10;tier++){
    const entry={id:b.id,tier},ref={mode:'upgrade',entry};
    const plan=Forge.hasPlan(ref)?Forge.plan(ref,Forge.autopick(ref,()=>0,()=>false)):G.upgradeCost(entry);
    assert.ok(plan&&plan.ok!==false,b.id);
    const fee=Math.round(plan.coins*F.perk(f,'forge'));
    const materials=plan.res.reduce((sum,r)=>sum+r.n*shop(3*B.resPrice(r.kind,r.tier)),0);
    const price=shop(G.item({id:b.id,tier:tier+1}).price);
    const replace=price-G.sellValue(G.item(entry).price,tier);
    let best=fee+materials,choice='default';
    const rec=recipes[b.id]?.[tier];
    if(rec)for(const selected of choices(rec.slots)){
      const option=Forge.plan(ref,selected);
      assert.ok(option.ok);
      const amount=Math.round(option.coins*F.perk(f,'forge'))+
        option.res.reduce((n,r)=>n+r.n*shop(3*B.resPrice(r.kind,r.tier)),0);
      if(amount<best){best=amount;choice=selected.map(k=>k+1).join('|');}
    }
    upgrades.push([f,b.id,tier,fee,materials,fee+materials,price,replace,((fee+materials)/replace).toFixed(3),best,choice]);
  }
}
write('economy-income',saves);
write('economy-sets',sets);
write('economy-upgrades',upgrades);
