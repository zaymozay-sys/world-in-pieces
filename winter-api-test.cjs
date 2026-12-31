const assert=require('node:assert/strict'),create=require('./server/accounts/api.cjs'),{Readable}=require('stream');
const key='a'.repeat(64),origin='https://wipgame.ru';
process.env.HM_WINTER_HASH=require('crypto').createHash('sha256').update(key).digest('hex');
let owner='one',existing=false;
const gifts=new Map();
const pool={async query(sql,args){
if(sql.includes('current_user'))return {rows:[{role:'wip_hm',db:'wip_hm'}]};
if(sql.includes('cloud_v1.saves'))return {rows:existing?[{revision:1,payload:{}}]:[]};
const [id,gender,nickname]=args;
if(sql.startsWith('INSERT')&&!gifts.has(id)&&![...gifts.values()].some(g=>g.gender===gender))gifts.set(id,{gender,nickname});
return {rows:[gifts.get(id)]};
}};
(async()=>{
const handle=await create(pool,'hm',async()=>owner);
async function request(gender,secret=key){
const r=Readable.from([Buffer.from(JSON.stringify({gender,nickname:'Тест',key:secret}))]);
Object.assign(r,{method:gender?'POST':'GET',url:'/api/v1/'+(gender?'winter':'save'),headers:{origin,cookie:'__Host-wip='+key,'content-type':'application/json'}});
let status,data;
await handle(r,{writeHead(s){status=s},end(s){data=JSON.parse(s)}});
return {status,data};
}
Date.now=()=>Date.parse('2027-01-01');
assert.equal((await request('f','bad')).status,403);
assert.equal((await request('f')).status,200);
assert.equal((await request('f')).status,200);
assert.equal((await request('m')).status,409);
owner='two';
assert.equal((await request('f')).status,409);
existing=true;assert.equal((await request('m')).status,409);
existing=false;assert.equal((await request('m')).status,200);
Date.now=()=>Date.parse('2027-02-02');
assert.equal((await request('m')).status,410);
delete process.env.HM_WINTER_HASH;
assert.equal((await request()).data.winter.gender,'m');
assert.equal((await request('f')).status,404);
console.log('PASS winter claims');
})();
