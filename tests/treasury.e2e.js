const {launch}=require('../tools/browser');
const fs=require('fs'),assert=require('node:assert/strict');
const {summarizeTreasury}=require('../ops/hm005/hm-analytics-http.cjs');
(async()=>{
 const browser=await launch({args:['--no-sandbox']});
 try{
 const p=await browser.newPage({viewport:{width:360,height:740},hasTouch:true});
 p.on('pageerror',e=>console.error(e.message));
 const data={...summarizeTreasury([{xp:0,coins:25,gear:['crown-head']}],30,Date.now()),confirmed:[]};
 await p.route('http://local.test/**',r=>r.request().url().includes('/api/')?r.fulfill({json:data}):r.fulfill({contentType:'text/html',body:fs.readFileSync('admin-analytics/index.html','utf8').replace(/<script[^>]*>[\s\S]*?<\/script>/g,'')}));
 await p.goto('http://local.test/#treasury');
 await p.addScriptTag({path:'ops/hm005/admin.js'});
 await p.getByText('Корона',{exact:true}).first().waitFor({timeout:5000});
 await p.goto(process.env.WIP_URL+'#dev-map-village',{timeout:90000});
 await p.waitForSelector('.play-barrier select',{state:'attached',timeout:20000});
 await p.evaluate(()=>{Profile.sandbox(false);Profile.save()});
 for(const value of ['prices','']){
 const result=await p.evaluate(v=>{
 document.querySelector('.play-barrier select').value=v;
 document.querySelector('.play-barrier button').click();
 return JSON.parse(localStorage.getItem('gem-match-profile-v2')).playBarrier?.[1]||'';
 },value);
 assert.equal(result,value);
 await p.reload({timeout:90000});
 await p.waitForSelector('.play-barrier select',{state:'attached'});
 assert.equal(await p.locator('.play-barrier select').inputValue(),value);
 await p.evaluate(()=>Profile.sandbox(false));
 }
 console.log('Treasury browser OK');
 }finally{await browser.close()}
})();
