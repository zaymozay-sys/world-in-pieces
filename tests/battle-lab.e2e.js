const {launch}=require('../tools/browser');
const fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await launch({args:['--no-sandbox']});
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('http://local.test/**',r=>r.request().url().includes('/api/')?r.fulfill({json:{}}):r.fulfill({contentType:'text/html',body:fs.readFileSync('admin-analytics/index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'')}));
 await p.goto('http://local.test/#lab');
 await p.addScriptTag({path:process.env.ADMIN_JS||'ops/hm005/admin.js'});
 await p.locator('#content select').first().waitFor({timeout:10000});
 const pick=p.locator('#content select');
 assert.equal(await pick.locator('option').count(),8);
 for(const [k,n] of Object.entries({control:1,nations:6,sets:18,magic:13,items:9,alchemy:15,levels:9,pairs:5})){
   await pick.selectOption(k);
   assert.equal(await p.locator('#content table').last().locator('tbody tr').count(),n);
   assert.doesNotMatch(await p.locator('#content').textContent(),/NaN|undefined|Infinity/);
 }
 await p.locator('[data-tab="overview"]').click();
 await p.locator('[data-tab="lab"]').click();
 await p.locator('#content select').first().waitFor({timeout:5000});
 assert.deepEqual(errors,[]);
 console.log('Battle Lab mobile OK');
 }finally{await browser.close()}
})();
