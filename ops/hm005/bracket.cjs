'use strict';
// Pure single-elimination bracket. No routes, matchmaking or awards.
function rounds(entries){
 if(![4,8,16].includes(entries.length)||new Set(entries).size!==entries.length||
   !entries.every(x=>typeof x==='string'&&x.length))throw Error('invalid roster');
 let current=entries.slice();
 const tree=[];
 while(current.length>1){
  const row=[];
  for(let i=0;i<current.length;i+=2)row.push({players:current.slice(i,i+2),winner:null});
  tree.push(row);current=row.map(()=>null);
 }
 return tree;
}
function advance(tree,r,i,winner){
 const game=tree[r]?.[i];
 if(!game||game.winner||!game.players.every(Boolean)||!game.players.includes(winner))throw Error('invalid result');
 game.winner=winner;
 if(tree[r+1])tree[r+1][i>>1].players[i%2]=winner;
 return tree.at(-1)[0].winner;
}
module.exports={rounds,advance};
