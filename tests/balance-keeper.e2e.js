const {launch}=require('../tools/browser');
const fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await launch({args:['--no-sandbox']});
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('http://local.test/**',r=>r.request().url().includes('/api/')?r.fulfill({json:{}}):r.fulfill({contentType:'text/html',body:fs.readFileSync('admin-analytics/index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'')}));
 await p.goto('http://local.test/#keeper');
 await p.addScriptTag({path:process.env.ADMIN_JS||'ops/hm005/admin.js'});
 await p.locator('#content select').first().waitFor({timeout:10000});
 const selects=p.locator('#content select');
 assert.equal(await selects.count(),4);
 for(const [i,v] of ['3','9','2','9'].entries())await selects.nth(i).selectOption(v);
 const tables=p.locator('#content table');
 assert.equal(await tables.count(),4);
 assert.equal(await tables.first().locator('tbody tr').count(),3);
 assert.ok(await tables.last().locator('tbody tr').count()>20);
 assert.doesNotMatch(await p.locator('#content').textContent(),/NaN|undefined|Infinity/);
 await p.locator('[data-tab="overview"]').click();
 await p.locator('[data-tab="keeper"]').click();
 await p.locator('#content select').first().waitFor({timeout:5000});
 assert.deepEqual(errors,[]);
 console.log('Keeper mobile OK');
 }finally{await browser.close()}
})();
