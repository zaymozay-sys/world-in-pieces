const assert=require('node:assert/strict');
const Story=require('../js/story');
const ids=Story.CHAPTERS.filter(x=>!x.final).map(x=>x.id);
const final=Story.CHAPTERS.find(x=>x.final).id;
function permutations(xs){return xs.length?xs.flatMap((x,i)=>permutations(xs.filter((_,j)=>i!==j)).map(p=>[x,...p])):[[]];}
let claims=0;
for(const order of permutations(ids)){
 const s={shards:{},cycle:0};
 assert(!Story.newCycle(s));
 for(let cycle=0;cycle<3;cycle++){
  assert.equal(Story.cycle(s),cycle);
  assert.equal(Story.progress(s).done,0);
  assert.equal(Story.claimShard(s,'invalid'),null);
  for(const [i,id] of order.entries()){
   const snap=JSON.stringify(s);
   assert.equal(Story.claimShard(s,final),null);
   assert.equal(JSON.stringify(s),snap);
   const reward=Story.claimShard(s,id);
   assert.deepEqual(reward,Story.shardReward(id,cycle));claims++;
   assert(reward.coins>0&&reward.xp>0);
   assert.equal(Story.claimShard(s,id),null);
   assert.equal(Story.shards(s),i+1);
   assert.equal(Story.finalOpen(s),i===3);
   assert(!Story.finished(s));
   assert(!Story.newCycle(s));
  }
  assert.deepEqual(Story.claimShard(s,final),Story.shardReward(final,cycle));claims++;
  assert.equal(Story.claimShard(s,final),null);
  assert(Story.finished(s)&&Story.progress(s).complete);
  assert.equal(Story.progress(s).done,5);
  assert.equal(Story.newsAll(s).length,5);
  assert(Story.newCycle(s));
 }
}
console.log('Story: 24 shard orders, 3 cycles each, '+claims+' valid claims, final lock and duplicate protection OK');
