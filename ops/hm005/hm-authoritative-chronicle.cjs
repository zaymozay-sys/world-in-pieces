'use strict';
const {randomBytes}=require('node:crypto');
// Positive list only: no RNG, account IDs, command receipts, gear or inventory.
function frame(record,previous){
 const s=record.state;
 const first=!previous;
 const action=first?{kind:'start'}:record.lastAction?.rev===s.revision?record.lastAction:{kind:'timeout'};
 const fighters={};
 for(const side of ['left','right']){
  const f=s.fighters[side];
  fighters[side]={hp:f.hp,max:f.max,charge:f.charge,
   ...(first?{name:f.name,level:f.level,faction:f.faction}:{})};
 }
 const {typ,val,runes}=s.board;
 return {side:first?s.turn:previous.state.turn,turn:s.turn,action,left:fighters.left.hp,right:fighters.right.hp,
  fighters,board:{typ,val,runes},result:s.result,
  ...(first&&record.publicMatch===true&&record.rankedAt&&!record.friendly?{watch:randomBytes(16).toString('hex')}:{})};
}
const miss=()=>({status:404,body:{reason:'replay-unavailable'}});
const delay="clock_timestamp()-interval '60 seconds'";
async function chronicle(pool,actor,action,code){
 if(action==='broadcasts'){
  const {rows}=await pool.query(`SELECT s.detail->>'watch' AS token,
   (SELECT count(*)::int FROM hm_arena.viewers WHERE token=s.detail->>'watch' AND seen>now()-interval '25 seconds') AS viewers,
   s.detail#>>'{fighters,left,name}' AS first,s.detail#>>'{fighters,right,name}' AS second
   FROM hm_arena.rooms m JOIN hm_arena.steps s ON m.id=s.match_id AND s.rev=0
   WHERE s.detail ? 'watch' AND s.at<=${delay} AND m.record#>>'{state,result}' IS NULL
   ORDER BY s.at DESC LIMIT 50`);
  return {status:200,body:{rooms:rows}};
 }
 if(action==='watch'){
  const m=typeof code==='string'&&/^([a-f0-9]{32}):(-1|\d{1,9})$/.exec(code);
  if(!m)return miss();
  const {rows}=await pool.query(`SELECT s.rev,s.at,s.detail-'watch' AS detail
    FROM hm_arena.steps initial JOIN hm_arena.steps s USING(match_id)
    WHERE initial.rev=0 AND initial.detail->>'watch'=$1 AND initial.at<=${delay}
    AND s.at<=${delay} AND s.rev>$2 ORDER BY s.rev LIMIT 100`,[m[1],Number(m[2])]);
  if(!rows.length&&m[2]==='-1')return miss();
  await pool.query(`INSERT INTO hm_arena.viewers SELECT $1,$2,now() WHERE EXISTS(
   SELECT FROM hm_arena.steps s JOIN hm_arena.rooms m ON s.match_id=m.id WHERE s.rev=0 AND s.detail->>'watch'=$2 AND s.at<=${delay})
   ON CONFLICT(actor) DO UPDATE SET seen=now(),token=$2`,[actor,m[1]]);
  return {status:200,body:{steps:rows}};
 }
 if(typeof code!=='string'||!/^\d{12}$/.test(code))return miss();
 const {rows:[replay]}=await pool.query(`SELECT r.winner,r.reason,
   (initial.detail ? 'watch' AND NOT r.friendly) IS TRUE AS public,
   (SELECT jsonb_agg(jsonb_build_object('rev',s.rev,'at',s.at,'detail',s.detail-'watch') ORDER BY s.rev)
    FROM hm_arena.steps s WHERE s.match_id=r.match_id) AS steps
   FROM hm_arena.results r LEFT JOIN hm_arena.steps initial ON initial.match_id=r.match_id AND initial.rev=0
   WHERE r.battle_no=$1 AND (r.a=$2 OR r.b=$2 OR (NOT r.friendly AND initial.detail ? 'watch'))`,[code,actor]);
 if(!replay?.steps?.length)return miss();
 return {status:200,body:replay};
}
module.exports={frame,chronicle};
