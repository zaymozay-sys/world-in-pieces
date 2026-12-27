const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../js/hm-campaign.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const profile={items:[],name:'Hero',gender:'f',faction:'elf',coins:50};
function storage(){
 const data=new Map();
 return {get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
async function boot(respond,localStorage=storage(),sessionStorage=storage()){
 const window=new EventTarget(),document=new EventTarget(),navigator={onLine:true},puts=[];
 let gets=0;
 const save={account:'a',save:{revision:4,profile}};
 const ok=(value,status=200)=>({ok:status===200,status,json:async()=>value});
 Object.assign(document,{body:{append(){}},createElement:()=>({style:{},append(){},remove(){},showModal(){}}),getElementById:()=>null});
 const fetch=async(_,opts)=>{
  const write=opts.method==='PUT';
  if(write)puts.push(JSON.parse(opts.body));else gets++;
  if(!write&&gets===1)return ok(save);
  return respond({write,ok,puts,save});
 };
 await vm.runInNewContext(source,{window,document,navigator,localStorage,sessionStorage,fetch,crypto:require('crypto'),setInterval(){},setTimeout,clearTimeout,Blob,AbortSignal});
 const fire=k=>window.dispatchEvent(new Event(k));
 fire('wip-game-ready');
 return {navigator,fire,puts,localStorage,sessionStorage,window,reads:()=>gets,change:coins=>window.HMCampaignStorage.setItem('gem-match-profile-v2',JSON.stringify({...profile,coins}))};
}
test('offline writes resume immediately on online and preserve consecutive revisions',async()=>{
 const h=await boot(({ok,puts})=>ok({account:'a',revision:4+puts.length}));
 h.navigator.onLine=false;h.change(51);h.change(52);
 assert.equal(h.puts.length,0);assert.equal(h.localStorage.length,1);
 h.navigator.onLine=true;h.fire('online');await flush();
 assert.deepEqual(h.puts.map(p=>[p.expected,p.profile.coins]),[[4,51],[5,52]]);
 assert.equal(h.localStorage.length,0);assert.equal(h.window.hmCanLeave(),true);
});
test('refresh signals share one in-flight GET',async()=>{
 let done;
 const h=await boot(({save,ok})=>new Promise(resolve=>{done=()=>resolve(ok(save))}));
 h.fire('focus');h.fire('online');h.fire('focus');assert.equal(h.reads(),2);done();await flush();
 h.fire('focus');assert.equal(h.reads(),3);done();await flush();
});
test('lost acknowledgement accepts identical server revision without double credit',async()=>{
 const h=await boot(({write,ok,save})=>write?ok({},409):ok({...save,save:{revision:5,profile:{...profile,coins:51}}}));
 h.change(51);await flush();
 assert.equal(h.puts.length,1);assert.equal(h.localStorage.length,0);assert.equal(h.window.hmCanLeave(),true);
});
test('conflicting device keeps local copy and stops subsequent writes',async()=>{
 const h=await boot(({write,ok,save})=>write?ok({},409):ok({...save,save:{revision:5,profile:{...profile,coins:77}}}));
 h.change(51);await flush();h.change(52);
 assert.equal(h.puts.length,1);assert.match(h.localStorage.key(0),/^hm-conflict:/);assert.equal(h.window.hmCanLeave(),false);
});
test('reopen replays an interrupted write and its newest queued snapshot in order',async()=>{
 const local=storage(),session=storage(),journal='hm-cloud-v1:a:test';
 local.setItem(journal,JSON.stringify({account:'a',version:4,requestBody:JSON.stringify({account:'a',version:4,data:{...profile,coins:51}}),pending:JSON.stringify({...profile,coins:55})}));
 session.setItem('hm-online-journal:a',journal);
 const h=await boot(({write,ok,puts,save})=>write?ok({account:'a',revision:4+puts.length}):ok({...save,save:{revision:6,profile:{...profile,coins:55}}}),local,session);
 assert.deepEqual(h.puts.map(p=>[p.expected,p.profile.coins]),[[4,51],[5,55]]);
 assert.equal(local.length,0);assert.equal(h.window.hmCanLeave(),true);
});
