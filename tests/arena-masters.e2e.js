const {launch}=require('../tools/browser');
const fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await launch({args:['--no-sandbox']});
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('http://local.test/**',r=>r.request().url().includes('/api/')?r.fulfill({json:{}}):r.fulfill({contentType:'text/html',body:fs.readFileSync('admin-analytics/index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'')}));
 await p.goto('http://local.test/#masters');
 await p.addScriptTag({path:process.env.ADMIN_JS||'ops/hm005/admin.js'});
 await p.locator('#content select').first().waitFor({timeout:10000});
 const pick=p.locator('#content select');
 assert.equal(await pick.locator('option').count(),3);
 for(const t of [2,5,9]){
   await pick.selectOption(String(t));
   const tables=p.locator('#content table');
   assert.equal(await tables.count(),2);
   assert.equal(await tables.last().locator('tbody tr').count(),t===2?2:3);
   assert.doesNotMatch(await p.locator('#content').textContent(),/NaN|undefined|Infinity/);
 }
 await p.locator('[data-tab="overview"]').click();
 await p.locator('[data-tab="masters"]').click();
 await p.locator('#content select').first().waitFor({timeout:5000});
 assert.deepEqual(errors,[]);
 console.log('Masters mobile OK');
 }finally{await browser.close()}
})();
