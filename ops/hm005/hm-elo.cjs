'use strict';
const fs=require('node:fs');
const {START,K,PAIR_DAILY,MIN_MS,change}=fs.existsSync(__dirname+'/rating.cjs')
 ?require('./rating.cjs'):require('../../server/src/rating.js');

function eligible(r){
 const {winner,reason}=r.state.result;
 if(!r.rankedAt||r.friendly||!['left','right'].includes(winner))return false;
 const elapsed=r.state.clock?.lastMs-r.rankedAt;
 if(!(elapsed>=MIN_MS)||!r.played?.[winner])return false;
 return reason==='timeout-limit'||(reason==='hp'&&r.played.left&&r.played.right);
}

// Caller has inserted a unique result and owns the surrounding SQL transaction.
async function rate(c,r){
 if(!eligible(r))return;
 const {left:a,right:b}=r.players;
 const ids=[a,b].sort();
 await c.query('INSERT INTO hm_arena.ratings(actor,elo) VALUES($1,$3),($2,$3) ON CONFLICT DO NOTHING',[...ids,START]);
 const {rows}=await c.query('SELECT actor,elo FROM hm_arena.ratings WHERE actor IN ($1,$2) ORDER BY actor FOR UPDATE',ids);
 const scores=new Map(rows.map(x=>[x.actor,x.elo]));
 const recent=await c.query(`SELECT 1 FROM hm_arena.rating_log
  WHERE least(a,b)=$1 AND greatest(a,b)=$2 AND at_time>clock_timestamp()-interval '24 hours' LIMIT $3`,[...ids,PAIR_DAILY]);
 if(recent.rowCount>=PAIR_DAILY)return;
 const win=r.state.result.winner==='left';
 const delta=change(scores.get(a),scores.get(b),win,K).a;
 const inserted=await c.query(`INSERT INTO hm_arena.rating_log(match_id,a,b,delta,after_a,after_b)
  VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,[r.matchId,a,b,delta,scores.get(a)+delta,scores.get(b)-delta]);
 if(!inserted.rowCount)return;
 await c.query(`UPDATE hm_arena.ratings SET played=played+1,
  wins=wins+CASE WHEN actor=$3 THEN 1 ELSE 0 END,
  elo=elo+CASE WHEN actor=$1 THEN $4::int ELSE -$4::int END WHERE actor IN ($1,$2)`,[a,b,win?a:b,delta]);
}
module.exports={eligible,rate};
