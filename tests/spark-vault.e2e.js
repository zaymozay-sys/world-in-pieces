const {launch}=require('../tools/browser');
const fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await launch({args:['--no-sandbox']});
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('http://local.test/**',async r=>r.request().url().includes('/api/')?r.fulfill({json:await require('../ops/hm005/hm-spark-vault.cjs').handle(null,'admin',r.request().postDataJSON(),false)}):r.fulfill({contentType:'text/html',body:fs.readFileSync('admin-analytics/index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'')}));
 await p.goto('http://local.test/#vault');
 await p.addScriptTag({path:process.env.ADMIN_JS||'ops/hm005/admin.js'});
 await p.locator('#content select').first().waitFor({timeout:5000});
 await p.locator('#content select').selectOption('elf');
 assert.equal(await p.locator('#content table').nth(1).locator('tbody tr').count(),100);
 await p.getByText('Рассчитать',{exact:true}).click();
 await p.getByText('При изменении аудитории').waitFor({timeout:5000});
 assert.equal(await p.getByText('Выручка, ₽',{exact:true}).count(),2);
 assert.doesNotMatch(await p.locator('#content').textContent(),/NaN|undefined|Infinity/);
 assert.deepEqual(errors,[]);
 console.log('Vault browser OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
