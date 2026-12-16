// Independent browser storage probe. No game scripts, profile, migration or real player data.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {launch}=require('../tools/browser');
(async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'wip-storage-probe-'));
 let b;
 try{
  const filename=path.join(root,'index.html');
  await fs.writeFile(filename,'<!doctype html><meta charset="utf-8"><title>Storage probe</title>');
  const url=pathToFileURL(filename).href;
  b=await launch();
  const failures=[];
  for(let n=0;n<20;n++){
   const ctx=await b.newContext();
   try{
    const p=await ctx.newPage();
    await p.goto(url);
    const key='wip-probe',value='synthetic-'+n;
    await p.evaluate(({key,value})=>{localStorage.setItem(key,value);sessionStorage.setItem(key,value);},{key,value});
    assert.equal(await p.evaluate(key=>localStorage.getItem(key),key),value);
    for(let reload=0;reload<3;reload++){
     await p.reload();
     const actual=await p.evaluate(key=>({local:localStorage.getItem(key),session:sessionStorage.getItem(key),origin:location.origin,url:location.href}),key);
     if(actual.local!==value||actual.session!==value){failures.push({n,reload,actual});break;}
    }
   }finally{await ctx.close();}
  }
  console.log('FILE_STORAGE_PROBE '+JSON.stringify({browser:b.version(),contexts:20,reloadsPerContext:3,failures}));
  assert.deepEqual(failures,[],'standalone file:// storage failed without game scripts');
 }finally{if(b)await b.close();await fs.rm(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
