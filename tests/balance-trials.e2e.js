const {launch}=require('../tools/browser');
const fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await launch({args:['--no-sandbox']});
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('http://local.test/**',r=>r.request().url().includes('/api/')?r.fulfill({json:{}}):r.fulfill({contentType:'text/html',body:fs.readFileSync('admin-analytics/index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'')}));
 await p.goto('http://local.test/#trials');
 await p.addScriptTag({path:process.env.ADMIN_JS||'ops/hm005/admin.js'});
 await p.locator('#content select').first().waitFor({timeout:10000});
 const pick=p.locator('#content select').first();
 for(const [k,n] of [2,2,2,4].entries()){
   await pick.selectOption(String(k));
   assert.equal(await p.locator('#content table').count(),n);
   if(k===2){
     const spells=p.locator('#content select').last();
     assert.equal(await spells.locator('option').count(),13);
     for(let i=0;i<13;i++){
       await spells.selectOption({index:i});
       assert.equal(await p.locator('#content table').first().locator('tbody tr').count(),12);
     }
   }
   assert.doesNotMatch(await p.locator('#content').textContent(),/NaN|undefined|Infinity/);
 }
 await p.locator('[data-tab="overview"]').click();
 await p.locator('[data-tab="trials"]').click();
 await p.locator('#content select').first().waitFor({timeout:5000});
 assert.deepEqual(errors,[]);
 console.log('Trials mobile OK');
 }finally{await browser.close()}
})();
