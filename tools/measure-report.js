// Regenerate the two balance review tables. No game files are modified.
const fs=require('node:fs'),assert=require('node:assert/strict');
const G=require('../js/items'),H=require('../js/hero'),V=require('../js/gear-value');
const shares={weapon1:100,weapon2:180,shield:80,chest:100,head:65,legs:60,shoulders:45,arms:40,gloves:35,belt:35,amulet:60};
const rarity={common:1,rare:1.05,epic:1.10};
const median=a=>{
  assert.ok(a.length);
  const b=a.slice().sort((x,y)=>x-y);
  return (b[Math.floor((b.length-1)/2)]+b[Math.floor(b.length/2)])/2;
};
const fixed=n=>Number(n.toFixed(2));
const items=['level,tier,id,name,type,set,rarity,base_price,value,target,gap_percent,price_per_point,price_vs_slot_median,review'];
const sets=['level,tier,id,name,count,base,with_set,bonus,window'];
for(let tier=1;tier<=10;tier++){
  const level=H.itemLevel(tier);
  const rows=G.ITEMS.map(b=>{
    const it=G.item({id:b.id,tier});
    const value=V.value(it.stats,level);
    assert.ok(Number.isFinite(value)&&value>=0 && rarity[b.rarity],b.id);
    return {b,value,price:it.price};
  });
  const unit=median(rows.filter(r=>shares[r.b.type]).map(({b,value})=>value/(shares[b.type]*rarity[b.rarity])));
  for(const {b,value,price} of rows){
    const slot=rows.filter(r=>r.b.type===b.type);
    const target=(shares[b.type]?unit*shares[b.type]:median(slot.map(r=>r.value/rarity[r.b.rarity])))*rarity[b.rarity];
    const gap=100*(value/target-1);
    const rate=median(slot.filter(r=>r.value>0).map(r=>r.price/r.value));
    const ratio=value?price/value/rate:null;
    const flags=[gap>30?'high':gap< -30?'low':'',!value?'utility':ratio>1.5?'expensive':ratio<2/3?'cheap':'',b.perk?'perk':''].filter(Boolean);
    items.push([level,tier,b.id,JSON.stringify(b.name),b.type,b.set||'',b.rarity,price,fixed(value),fixed(target),fixed(gap),value?fixed(price/value):'',ratio?fixed(ratio):'',flags.join('|')].join(','));
  }
  for(const [id,set] of Object.entries(G.SETS)){
    let gear=G.emptyLoadout();
    for(const b of G.ITEMS.filter(b=>b.set===id && !(id==='sea'&&b.type==='weapon2'))){
      const e={id:b.id,tier};
      const slot=G.SLOTS.find(s=>!gear[s] && G.canEquip(gear,e,s,set.faction||'human',level).ok);
      assert.ok(slot,b.id);
      gear=G.equip(gear,e,slot);
    }
    const worn=G.equipped(gear);
    assert.equal(worn.length,G.setMaxPieces(id));
    const base=V.value(worn.reduce((a,it)=>G.combine(a,it.stats),G.blankStats()),level);
    const full=V.value(G.stats(gear),level);
    const [lo,hi]=G.SET_WINDOWS[id];
    sets.push([level,tier,id,JSON.stringify(set.name),worn.length,fixed(base),fixed(full),fixed(full-base),tier>=lo&&tier<=hi?'full':'reduced'].join(','));
  }
}
for(const [name,rows] of Object.entries({items,sets})){
  const file='docs/measure-'+name+'.csv',csv=rows.join('\n')+'\n';
  if(process.argv.includes('--check'))assert.ok(fs.readFileSync(file,'utf8')===csv,'Update '+file);
  else fs.writeFileSync(file,csv);
  console.log(file,rows.length-1);
}
