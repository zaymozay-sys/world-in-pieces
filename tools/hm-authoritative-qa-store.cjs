'use strict';
// QA only: Node 22 SQLite, one match per database, no live accounts.
// State and receipts are committed together before any successful response.
const {DatabaseSync}=require('node:sqlite');
const {createHash,timingSafeEqual}=require('node:crypto');
const digest=t=>createHash('sha256').update(t).digest('hex');
function openQAStore(filename){
 const db=new DatabaseSync(filename);
 try{
 db.exec(`PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS qa_match (
 id INTEGER PRIMARY KEY CHECK(id=1), schema_version INTEGER NOT NULL CHECK(schema_version=1),
 revision INTEGER NOT NULL CHECK(revision>=0), record TEXT NOT NULL,
 left_hash TEXT NOT NULL, right_hash TEXT NOT NULL
 ) STRICT;`);
 const select=db.prepare('SELECT * FROM qa_match WHERE id=1');
 function load(){
  const row=select.get();if(!row)return null;
  const record=JSON.parse(row.record);
  if(row.schema_version!==1||record.state?.revision!==row.revision||record.matchId!=='local-hm-qa'||record.players?.left!=='qa-left'||record.players?.right!=='qa-right'||!Array.isArray(record.receipts)||!record.state.clock||!['left','right'].includes(record.state.turn)||!/^([a-f0-9]{64})$/.test(row.left_hash)||!/^([a-f0-9]{64})$/.test(row.right_hash))throw Error('Invalid QA database');
  return {record,hashes:{'qa-left':row.left_hash,'qa-right':row.right_hash}};
 }
 function initialize(record,tokens){
  db.prepare('INSERT INTO qa_match VALUES(1,1,?,?,?,?)').run(record.state.revision,JSON.stringify(record),digest(tokens['qa-left']),digest(tokens['qa-right']));
 }
 function commit(expected,record){
  if(record.state.revision!==expected+1)throw Error('Invalid revision advance');
  const result=db.prepare('UPDATE qa_match SET revision=?,record=? WHERE id=1 AND revision=?').run(record.state.revision,JSON.stringify(record),expected);
  if(result.changes!==1)throw Error('Concurrent update');
 }
 function actor(auth,hashes){
  if(typeof auth!=='string'||!/^Bearer [a-f0-9]{64}$/.test(auth))return null;
  const presented=Buffer.from(digest(auth.slice(7)),'hex');
  return Object.keys(hashes).find(id=>timingSafeEqual(presented,Buffer.from(hashes[id],'hex')))||null;
 }
 return {load,initialize,commit,actor,close:()=>db.close()};
 }catch(e){db.close();throw e;}
}
module.exports={openQAStore};
