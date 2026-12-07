// Special loot: actual browser Profile, eligibility, guarantees, old saves.
const assert=require('node:assert/strict');
const path=require('node:path');
const {launch}=require('../tools/browser.js');
const URL=process.env.WIP_URL||'file://'+path.join(__dirname,'..','index.html');
(async()=>{
  const b=await launch();
  try{
    const ctx=await b.newContext();
    const p=await ctx.newPage();
    await p.goto(URL+'#dev-map-village');
    await p.waitForFunction(()=>typeof Profile!=='undefined'&&typeof Gear!=='undefined'&&!!Profile.data);
    const r=await p.evaluate(()=>{
      Profile.data.legendGiven={};
      const low=Profile.legendAward(40,7).length;
      const first=Profile.legendAward(30,8).map(x=>x.id);
      const repeat=Profile.legendAward(30,8).length;
      const before35=Profile.legendAward(34,8).length;
      const more=Profile.legendAward(35,8).map(x=>x.id);
      const before40=Profile.legendAward(39,8).length;
      const final=Profile.legendAward(40,8).map(x=>x.id);
      const all=Gear.ITEMS.filter(x=>x.set==='legend').map(x=>x.id).sort();
      const after=Profile.legendAward(100,10).length;
      Profile.data.lockedPity={};
      const savedRandom=Math.random;
      let blocked, guaranteed;
      try{
        Math.random=()=>0.99;
        blocked=Profile.lockedDrop('bastion',7,1,1);
        guaranteed=Array.from({length:4},()=>Profile.lockedDrop('bastion',8,0,4)?.id||null);
      }finally{Math.random=savedRandom;}
      return {low,first,repeat,before35,more,before40,final,all,after,blocked,guaranteed};
    });
    assert.equal(r.low,0);
    assert.deepEqual(r.first,['legend-blade','legend-crown','legend-robe','legend-gloves','legend-amulet']);
    assert.equal(r.repeat,0);assert.equal(r.before35,0);assert.equal(r.before40,0);
    assert.deepEqual(r.more,['legend-legs']);assert.deepEqual(r.final,['legend-shoulders']);
    assert.deepEqual([...r.first,...r.more,...r.final].sort(),r.all);
    assert.equal(r.after,0);assert.equal(r.blocked,null);
    assert.deepEqual(r.guaranteed.slice(0,3),[null,null,null]);
    assert(r.guaranteed[3]?.startsWith('bastion-'));
    const hammer=await p.evaluate(()=>{
      const ids=Gear.ITEMS.filter(i=>i.set==='hammer').map(i=>i.id);
      Profile.data.hammerSeen=[];
      Profile.data.lockedPity={};
      Profile.addItem(Gear.makeEntry(ids[0],8));
      const prev=Math.random;
      try{
        Math.random=()=>0;
        const low=Profile.lockedDrop('hammer',7,1,1);
        const drops=Array.from({length:6},()=>Profile.lockedDrop('hammer',8,1,1).id);
        const seen=[...Profile.data.hammerSeen];
        const repeat=Profile.lockedDrop('hammer',8,1,1).id;
        Math.random=()=>0.99;
        const pity=Array.from({length:25},()=>Profile.lockedDrop('hammer',8,.05,25)?.id||null);
        return {ids,low,drops,seen,repeat,pity};
      }finally{Math.random=prev;}
    });
    assert.equal(hammer.low,null);
    assert.equal(new Set(hammer.drops).size,6);
    assert(!hammer.drops.includes(hammer.ids[0]));
    assert.deepEqual([...hammer.seen].sort(),[...hammer.ids].sort());
    assert.equal(hammer.repeat,hammer.ids[0]);
    assert(hammer.pity.slice(0,24).every(x=>x===null));
    assert(hammer.pity[24]?.startsWith('hammer-'));
    await p.evaluate(()=>{Profile.sandbox(false);if(!Profile.save())throw Error('Profile did not persist');history.replaceState(null,'',location.pathname+location.search);});
    await p.reload();
    await p.waitForFunction(()=>typeof Profile!=='undefined'&&!!Profile.data);
    assert.equal(await p.evaluate(()=>Profile.legendAward(100,10).length),0,'award persists after reload');
    assert.deepEqual(await p.evaluate(()=>[...Profile.data.hammerSeen].sort()),[...hammer.ids].sort(),'Hammer history persists');
    console.log('Hammer: old item counted, six unique rewards, repeats after first collection, 25-win pity, persistence OK');
    console.log('Special loot: complete Legend set, no duplicates, tier gate, Bastion pity and persistence OK');
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
