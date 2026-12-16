const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const script=execFileSync('python3',['-c','from ops.invite import SCRIPT; print(SCRIPT)'],{encoding:'utf8'});
const sw=fs.readFileSync('dist/sw.js','utf8');
const handlers={};
vm.runInNewContext(sw,{self:{addEventListener:(k,f)=>handlers[k]=f},URL,location:{origin:'https://wipgame.ru'}});
for(const suffix of ['/about','/about/','/about/art/1.webp']){
 handlers.fetch({request:{url:'https://wipgame.ru'+suffix,mode:'navigate',method:'GET'},respondWith(){throw Error('promo cached')}});
}
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{
  for(const domain of ['https://wipgame.ru','https://wiparena.ru']){
   const arena=domain.includes('arena'),page=await browser.newPage({viewport:{width:320,height:568},hasTouch:true});
   await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<body><div id="mm-sub-help"></div>'+script+'</body>'}));
   await page.goto(domain);
   if(arena)await page.evaluate(()=>{
     for(let i=0;i<2;i++)document.querySelector('div').innerHTML='<div><button id="psr-export-save">Сохранить</button></div>';
   });
   await page.evaluate(()=>{
     window.seen=[];
     window.open=url=>seen.push(url);
     window.prompt=(_,url)=>seen.push(url);
     Object.defineProperty(navigator,'share',{configurable:true,value:async data=>seen.push(data.url)});
     Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async url=>seen.push(url)}});
   });
   const invite=page.locator('#invite-friend');
   await page.locator('#invite-about').tap();
   await invite.tap();
   await page.evaluate(()=>Object.defineProperty(navigator,'share',{value:async()=>{throw new DOMException('cancel','AbortError')}}));
   await invite.tap();
   assert.equal(await page.evaluate(()=>seen.length),2);
   await page.evaluate(()=>Object.defineProperty(navigator,'share',{value:null}));
   await invite.tap();
   await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:null}));
   await invite.tap();
   assert.deepEqual(await page.evaluate(()=>seen),Array(4).fill(domain+'/about'));
   console.log(domain,'touch / share / cancel / copy / fallback OK');
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
