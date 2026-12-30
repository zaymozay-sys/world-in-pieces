const assert=require('node:assert/strict');
const {rounds,advance}=require('../ops/hm005/bracket.cjs');
for(const size of [4,8,16]){
 const names=Array.from({length:size},(_,i)=>'p'+i);
 const tree=rounds(names);
 assert.equal(tree.length,Math.log2(size));
 assert.throws(()=>advance(tree,1,0,'p0'));
 assert.throws(()=>advance(tree,0,0,'stranger'));
 let champion;
 for(const [r,games] of tree.entries())for(const [i,game] of games.entries()){
  champion=advance(tree,r,i,game.players[0]);
  assert.throws(()=>advance(tree,r,i,game.players[1]));
 }
 assert.equal(champion,'p0');
}
assert.throws(()=>rounds(['a','a','b','c']));
assert.throws(()=>rounds(['a','b']));
