const {chromium}=require('playwright-core'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 try{
 for(const game of ['hm','psr']){
 const p=await b.newPage({viewport:{width:320,height:640}});
 p.setDefaultTimeout(5000);
 await p.route('**/*',route=>{
 const path=new URL(route.request().url()).pathname;
 if(['/sync-view.mjs','/sync.mjs'].includes(path))return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(__dirname+path,'utf8')});
 return route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><main></main>'});
 });
 await p.goto('https://test.invalid/');
 await p.evaluate(async game=>{
 const {mountSync}=await import('/sync-view.mjs');
 window.applied=0;
 const view=mountSync({game,account:'demo',slot:document.querySelector('main'),apply:v=>{window.applied=v.xp;return true},
 storage:localStorage,revision:1,request:async(_,o)=>o.method==='PUT'?Response.json({},{status:409}):Response.json({account:'demo',save:{revision:2,profile:{xp:55,wins:2}}})});
 view.capture({name:'Герой',xp:42,wins:1});await view.send();
 },game);
 const click=name=>p.getByRole('button',{name}).click();
 await click('Выбрать версию героя');
 assert(await p.locator('#accept').isDisabled());
 assert(await p.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth));
 await click('Сервер');await click('Решить позже');
 assert.equal(await p.evaluate(()=>window.applied),0);
 await click('Выбрать версию героя');await click('Сервер');await click('Подтвердить');
 await p.getByText('Сохранено на сервере').waitFor();
 assert.equal(await p.evaluate(()=>window.applied),55);
 await p.close();
 console.log(game,'mobile choice OK');
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
