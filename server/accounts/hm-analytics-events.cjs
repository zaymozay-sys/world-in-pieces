'use strict';
// Internal event writer. No public HTTP endpoint. Actor and source are server-resolved.
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const integer=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const enumOf=(...values)=>v=>values.includes(v);
const id=v=>typeof v==='string'&&/^[a-z0-9_-]{1,64}$/i.test(v);
const rules={
 session_start:{sessionId:uuid},
 session_end:{sessionId:uuid,seconds:v=>integer(v,86400)},
 battle_end:{mode:enumOf('pve','pvp','friendly'),result:enumOf('win','loss','draw'),turns:v=>v===null||integer(v,10000),level:v=>integer(v,100)&&v>0,faction:enumOf('human','dwarf','elf','lizard')},
 level_up:{level:v=>integer(v,100)&&v>0},
 economy:{direction:enumOf('income','expense'),amount:v=>integer(v,Number.MAX_SAFE_INTEGER),reason:id},
 spell:{spell:id,mode:enumOf('pve','pvp','friendly')},
 save_error:{reason:enumOf('conflict','invalid','unavailable')},
 reconnect:{mode:enumOf('campaign','arena')}
};
function validate(kind,data){
 if(!Object.hasOwn(rules,kind)||!data||Object.getPrototypeOf(data)!==Object.prototype)throw Error('invalid-event');
 const r=rules[kind];
 if(Object.keys(data).length!==Object.keys(r).length||Object.entries(r).some(([k,check])=>!Object.hasOwn(data,k)||!check(data[k])))throw Error('invalid-event');
 return JSON.stringify(data);
}
async function record(pool,{account,eventId,kind,source,version,data}){
 if(typeof account!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(account)||!uuid(eventId)||!['server','client'].includes(source)||typeof version!=='string'||!/^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-z0-9.-]+)?$/i.test(version)||version.length>32)throw Error('invalid-event');
 const body=validate(kind,data);
 const r=await pool.query(`INSERT INTO hm_analytics.events(event_id,character_id,kind,source,game_version,data)
 SELECT $1,character_id,$2,$3,$4,$5::jsonb FROM hm_analytics.characters WHERE account_id=$6
 ON CONFLICT(event_id) DO NOTHING RETURNING event_id`,[eventId,kind,source,version,body,account]);
 return r.rowCount===1;
}
module.exports={validate,record};
