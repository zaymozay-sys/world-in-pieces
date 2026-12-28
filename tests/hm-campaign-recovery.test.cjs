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
 let gets=0,reloads=0,dialog;
 const location={reload:()=>reloads++};
 const save={account:'a',save:{revision:4,profile}};
 const ok=(value,status=200)=>({ok:status===200,status,json:async()=>value});
 Object.assign(document,{body:{append(){}},createElement:()=>({style:{},setAttribute(){},children:[],append(...children){this.children.push(...children)},remove(){},showModal(){dialog=this}}),getElementById:()=>null});
 const fetch=async(_,opts)=>{
  const write=opts.method==='PUT';
  if(write)puts.push(JSON.parse(opts.body));else gets++;
  if(!write&&gets===1)return ok(save);
  return respond({write,ok,puts,save});
 };
 await vm.runInNewContext(source,{window,location,document,navigator,localStorage,sessionStorage,fetch,crypto:require('crypto'),setInterval(){},setTimeout,clearTimeout,Blob,AbortSignal});
 const fire=k=>window.dispatchEvent(new Event(k));
 fire('wip-game-ready');
 return {dialog:()=>dialog,reloads:()=>reloads,navigator,fire,puts,localStorage,sessionStorage,window,reads:()=>gets,change:coins=>window.HMCampaignStorage.setItem('gem-match-profile-v2',JSON.stringify({...profile,coins}))};
}
test('offline writes resume immediately on online and preserve consecutive revisions',async()=>{
 const h=await boot(({ok,puts})=>ok({account:'a',revision:4+puts.length}));
 h.navigator.onLine=false;h.change(51);h.change(52);
 const key=h.localStorage.key(0),saved=h.localStorage.getItem(key);
 h.localStorage.removeItem(key);h.fire("pagehide");assert.equal(h.localStorage.getItem(key),saved);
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

function interrupted(){
 const local=storage(),session=storage(),key='hm-cloud-v1:a:tab';
 const requestBody=JSON.stringify({account:'a',version:4,data:{...profile,coins:61}});
 local.setItem(key,JSON.stringify({account:'a',version:4,requestBody,pending:null}));
 session.setItem('hm-online-journal:a',key);
 return {local,session,key};
}
test('422 archives the rejected write and newer edits; server reload cannot replay them',async()=>{
 const h=await boot(({ok})=>ok({},422));
 h.change(52);h.change(58);await flush();
 assert.equal(h.puts.length,1);
 const key=h.localStorage.key(0);
 assert.match(key,/^hm-rejected:/);
 const j=JSON.parse(h.localStorage.getItem(key));
 assert.equal(JSON.parse(j.requestBody).data.coins,52);
 assert.equal(JSON.parse(j.pending).coins,58);
 assert.equal(h.window.hmCanLeave(),false);
 const button=h.dialog().children[1];
 assert.match(button.textContent,/Загрузить с сервера/);button.onclick();
 assert.equal(h.reloads(),1);
 const reopened=await boot(({ok})=>ok({},422),h.localStorage,h.sessionStorage);
 assert.equal(reopened.puts.length,0);assert.equal(reopened.window.hmCanLeave(),true);
 assert.equal(JSON.parse(reopened.window.HMCampaignStorage.getItem('gem-match-profile-v2')).coins,50);
 assert.equal(reopened.localStorage.getItem(key),JSON.stringify(j));
});
test('rejection during replay with storage full never discards the only copy',async()=>{
 const {local,session,key}=interrupted(),raw=local.getItem(key),write=local.setItem;
 local.setItem=()=>{throw Error('quota')};
 const h=await boot(({ok})=>ok({},422),local,session);
 const button=h.dialog().children[1];button.onclick();
 assert.equal(h.reloads(),0);assert.equal(local.getItem(key),raw);
 local.setItem=write;button.onclick();
 assert.equal(local.getItem(key),null);
 assert.equal(local.getItem(local.key(0)),raw);
 button.onclick();assert.equal(h.reloads(),1);assert.equal(h.puts.length,1);
});
test('503 after recovery retries only the read and opens the accepted profile',async()=>{
 const {local,session}=interrupted();let reads=0;
 const h=await boot(({ok,write})=>write?ok({account:'a',revision:5}):++reads===1?ok({},503):ok({account:'a',save:{revision:5,profile:{...profile,coins:61}}}),local,session);
 assert.equal(h.reads(),3);assert.equal(h.puts.length,1);
 assert.equal(h.window.hmCanLeave(),true);assert.equal(local.length,0);
 assert.equal(JSON.parse(h.window.HMCampaignStorage.getItem('gem-match-profile-v2')).coins,61);
});
test('a failed conflict read does not send the write a second time',async()=>{
 const {local,session}=interrupted();let reads=0;
 const h=await boot(({ok,write})=>write?ok({},409):++reads===1?ok({},503):ok({account:'a',save:{revision:5,profile:{...profile,coins:61}}}),local,session);
 assert.equal(h.puts.length,1);assert.equal(h.window.hmCanLeave(),true);
});
test('a changed account during recovery cannot replace or load the local hero',async()=>{
 const {local,session}=interrupted();
 const h=await boot(({ok,write})=>write?ok({},409):ok({account:'other',save:null}),local,session);
 assert.equal(h.puts.length,1);assert.equal(local.length,1);
 assert.equal(h.window.HMCampaignStorage,undefined);
 assert.match(h.window.hmProgressStatus,/Аккаунт изменился/);
});
test('invalid conflict response leaves the journal intact and stops the retry loop',async()=>{
 const {local,session,key}=interrupted(),raw=local.getItem(key);
 const h=await boot(({ok,write})=>write?ok({},409):ok({}),local,session);
 assert.equal(h.puts.length,1);assert.equal(h.reads(),2);
 assert.equal(local.getItem(key),raw);assert.equal(h.window.HMCampaignStorage,undefined);
 assert.match(h.window.hmProgressStatus,/проверить версию/);
});
