'use strict';
const http=require('node:http'), os=require('node:os'),fs=require('node:fs');
const {startLobbyQA,browserFiles}=require('./tools/hm-authoritative-local-http.cjs');
const local=ip=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const routes={...browserFiles,'/qa/lobby':['tools/duel.html','text/html'],'/qa/browser.js':['js/duel.js','text/javascript']};
for(const file of ["art/ui/battle3-board-full.webp","art/ui/battle3-card-frame.webp","art/ui/battle3-panel.webp","art/ui/battle3-slot-magic.webp","art/ui/battle3-slot-item.webp","art/ui/battle3-turn-plate.webp","art/ui/battle3-turn-crest.webp","art/ui/panel.webp","art/ui/bg-battle.webp"])routes["/"+file]=[file,"image/webp"];
for(const n of ['art-files','art','items','factions','combat','native','tiers','balance','hero','sound'])routes['/js/'+n+'.js']=['js/'+n+'.js','text/javascript'];
for(const k of ['stat-power','stat-defense','stat-block','stat-initiative','stat-ricochet','stat-leech','stat-fury','stat-venom','stat-cunning','fx-shield','fx-sand','fx-bolt','fx-drop']){
 const path='art/ui/'+k+'.webp';if(fs.existsSync(__dirname+'/'+path))routes['/'+path]=[path,'image/webp'];
}
async function start(ip,port=18081){
 if(ip!=='127.0.0.1'&&!local(ip))throw Error('Private network only');
 const player=faction=>({level:51,faction,gear:{},spells:['fire','heal','lightning','square','tide','mirror']});
 const inner=await startLobbyQA({profiles:{a:player('human'),b:player('dwarf')},tacticalProfile:'progress'});
 let origin;
 const tls=process.env.CREDENTIALS_DIRECTORY;
 const handle=async(req,res)=>{
  const fail=n=>{res.writeHead(n);res.end()};
  res.setHeader('Cache-Control','no-store');
  if(req.headers.host!==new URL(origin).host||(!tls&&!local(req.socket.remoteAddress)&&req.socket.remoteAddress!=='127.0.0.1'))return fail(403);
  if(req.headers.origin&&req.headers.origin!==origin)return fail(403);
  try{
   if(req.method==='GET'&&Object.hasOwn(routes,req.url)){
    const [file,type]=routes[req.url],buf=fs.readFileSync(__dirname+'/'+file);
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'");
    res.writeHead(200,{'content-type':type.startsWith('text/')?type+';charset=utf-8':type});return res.end(buf);
   }
   if(!/^\/qa\/hm\/[a-z-]+$/.test(req.url)||!['POST','GET'].includes(req.method))return fail(404);
   if(req.method==='POST'&&req.headers.origin!==origin)return fail(403);
   const chunks=[];let size=0;
   for await(const chunk of req){if((size+=chunk.length)>2048)return fail(413);chunks.push(chunk)}
   const r=await fetch(inner.url+req.url,{method:req.method,headers:{origin:inner.url,authorization:req.headers.authorization||'','content-type':'application/json'},body:req.method==='POST'?Buffer.concat(chunks):undefined});
   const data=await r.text();res.writeHead(r.status,{'content-type':'application/json','x-hm-now':Date.now()});res.end(data);
  }catch{fail(500)}
 };
 const server=tls?require('node:https').createServer({key:fs.readFileSync(tls+'/key'),cert:fs.readFileSync(tls+'/chain')},handle):http.createServer(handle);
 await new Promise((ok,bad)=>server.once('error',bad).listen(port,tls?"0.0.0.0":ip,ok)).catch(async e=>{await inner.stop();throw e});
 origin=(tls?'https://wipgame.ru':'http://'+ip)+':'+server.address().port;
 const links=Object.values(inner.tokens).map(k=>origin+'/qa/lobby#seat='+k);
 return {links,stop:async()=>{server.close();await inner.stop()}};
}
module.exports=start;
if(require.main===module&&process.env.CREDENTIALS_DIRECTORY){
 start('127.0.0.1',18443).then(({links})=>fs.writeFileSync('/run/hm-duel/links',links.join('\n')+'\n',{mode:0o600}));
}else if(require.main===module){
 const ips=Object.values(os.networkInterfaces()).flat().filter(a=>a.family==='IPv4'&&local(a.address)).map(a=>a.address);
 const ip=process.argv[2]||ips.find(i=>i.startsWith('192.168.'))||ips[0];
 if(!ip)throw Error('Подключитесь к домашней сети');
 start(ip).then(({links})=>{console.log('Откройте разные ссылки на двух ПК в одной сети. На обоих нажмите «Найти соперника».\nИгрок 1\n'+links[0]+'\nИгрок 2\n'+links[1]+'\nОставьте окно открытым. Для выхода Ctrl+C.');});
}
