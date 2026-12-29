const {launch}=require('../tools/browser');
const fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await launch({args:['--no-sandbox']});
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('http://local.test/**',async r=>{
   const path=new URL(r.request().url()).pathname;
   if(path.startsWith('/art/'))return r.fulfill({path:'.'+path});
   if(path.startsWith('/api/'))return r.fulfill({json:{model:require('../ops/hm005/heart-model.json'),data:{retention:[]}}});
   return r.fulfill({contentType:'text/html',body:fs.readFileSync('admin-analytics/index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'')});
 });
 await p.goto('http://local.test/#heart');
 await p.addScriptTag({path:process.env.ADMIN_JS||'ops/hm005/admin.js'});
 await p.getByLabel('Народ',{exact:true}).selectOption('elf',{timeout:5000});
 await p.getByLabel('Комплект',{exact:true}).selectOption('guard');
 assert.equal(await p.locator('#content table').last().locator('tbody tr').count(),100);
 await p.goto('http://local.test/online/index.html');
 await p.addScriptTag({path:'js/heart.js'});
 await p.evaluate(()=>HeartWorld.open(Object.freeze({faction:'elf',gender:'f',wins:1})));
 await p.getByText('Примерочная',{exact:true}).click();
 await p.getByLabel('Спутник').selectOption('dragon');
 await p.getByLabel('Дом').selectOption('wall-map');
 await p.getByLabel('Образ').selectOption('3');
 await p.evaluate(()=>Promise.all([...document.querySelectorAll('#hm-heart img')].map(x=>x.decode())));
 for(const [width,height] of [[320,568],[740,360],[390,840]]){
   await p.setViewportSize({width,height});
   assert.ok(await p.locator('#hm-heart').evaluate(d=>d.scrollWidth<=d.clientWidth));
 }
 await p.locator('#hm-heart header button').click();
 assert.deepEqual(errors,[]);
 console.log('Heart browser OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
