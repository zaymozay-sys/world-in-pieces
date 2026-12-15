const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 try{
 const p=await b.newPage({viewport:{width:360,height:760}});
 p.setDefaultTimeout(5000);
 await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:r.request().url().includes('transfer.html')?fs.readFileSync('transfer.html','utf8'):'<body><script>'+fs.readFileSync('move-notice.js','utf8')+'</script></body>'}));
 const host='https://zaymozay-sys.github.io';
 await p.goto(host+'/world-in-pieces/');
 await p.locator('dialog button').click();
 await p.reload();assert.equal(await p.locator('dialog').count(),0);
 await p.goto(host+'/first-among-equals/');
 await p.locator('dialog button').click();
 await p.evaluate(()=>{
 localStorage.setItem('gem-match-profile-v2',JSON.stringify({items:[],coins:23,loadout:{},xp:123}));
 localStorage.setItem('first-among-equals:preview-original:hunt:v1',JSON.stringify({version:1,id:'demo',name:'Тест',wins:3,xp:45,faction:'human',gender:'m'}));
 });
 await p.goto(host+'/world-in-pieces/transfer.html');
 for(const id of ['hm','psr']){
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#'+id+' button')]);
 const json=JSON.parse(fs.readFileSync(await dl.path(),'utf8'));
 if(id==='hm')assert.equal(json.coins,23);else assert.equal(json.profile.name,'Тест');
 }
 for(const d of ['wiparena.ru','wipgame.ru']){
 await p.goto('https://'+d+'/');assert.equal(await p.locator('dialog').count(),0);
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
