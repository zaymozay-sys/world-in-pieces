'use strict';
// QA-only shared snapshot transaction. Deliberate global lock; not a production scaling design.
const fs=require('node:fs'),path=require('node:path'),{isDeepStrictEqual}=require('node:util');
async function openMatchPGQA(pool){
 const {rows:[r]}=await pool.query('SELECT current_database() AS db,current_user AS role');
 if(r.db!=='hm_qa_test'||r.role!=='hm_qa_test')throw Error('Dedicated QA database required');
 await pool.query(fs.readFileSync(path.join(__dirname,'hm-authoritative-pg-qa.sql'),'utf8'));
 async function transact(fn){
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   await c.query("SET LOCAL lock_timeout='5s'");
   await c.query("SET LOCAL statement_timeout='10s'");
   await c.query("SET LOCAL idle_in_transaction_session_timeout='15s'");
   const {rows:[row]}=await c.query('SELECT revision,snapshot FROM hm_match_qa.state WHERE id=1 FOR UPDATE');
   if(!row)throw Error('Missing QA state');
   const before=JSON.parse(JSON.stringify(row.snapshot));
   const out=await fn(row.snapshot);
   if(!isDeepStrictEqual(out.snapshot,before)){
    const after=JSON.stringify(out.snapshot);
    const result=await c.query('UPDATE hm_match_qa.state SET revision=revision+1,snapshot=$1::jsonb WHERE id=1 AND revision=$2',[after,row.revision]);
    if(result.rowCount!==1)throw Error('QA revision conflict');
   }
   await c.query('COMMIT');
   return out.response;
  }catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}
  finally{c.release();}
 }
 return Object.freeze({transact});
}
module.exports={openMatchPGQA};
