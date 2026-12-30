const {launch}=require('../tools/browser');
const assert=require('node:assert/strict');
(async()=>{
 const b=await launch();
 try{
 const p=await b.newPage({viewport:{width:1920,height:1080},reducedMotion:'reduce'});
 await p.goto(process.env.WIP_URL+'#dev-fight-wolf-1-solo');
 await p.waitForSelector('#fighter-left .avatar');
 await p.evaluate(()=>{document.querySelector('#splash')?.remove();for(let i=0;i<50;i++)logEvent('left','test '+i)});
 for(const [width,height] of [[1920,1080],[1440,900],[1280,720]]){
 await p.setViewportSize({width,height});
 await p.waitForTimeout(350);
 const data=await p.evaluate(()=>{
 const w=document.querySelector('#log-wrap'),l=w.querySelector('.log');
 w.open=true;
 const r=w.getBoundingClientRect(),s=l.getBoundingClientRect();
 l.scrollTop=l.scrollHeight;
 return [r.height,s.height,r.bottom-s.bottom,l.scrollTop,document.body.className];
 });
 console.log(width,data);
 assert.ok(data[0]>0&&data[1]>0&&Math.abs(data[2])<6&&data[3]>0);
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
