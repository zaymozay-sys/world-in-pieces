/* The shared module owns these CSS rules. Preserve their precise cascade positions in HM. */
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),source=path.join(root,'shared/board-surface.css'),target=path.join(root,'css/style.css');
const blocks=s=>[...s.matchAll(/\/\* shared-board:([a-z-]+):start \*\/\n([\s\S]*?)\n\/\* shared-board:\1:end \*\//g)];
function sync(canonical,stylesheet){
 const parts=blocks(canonical),existing=blocks(stylesheet);
 if(!parts.length||parts.length!==existing.length||new Set(parts.map(m=>m[1])).size!==parts.length)throw Error('Invalid shared board blocks');
 if(parts.some((m,i)=>m[1]!==existing[i][1]))throw Error('Shared board cascade order or marker mismatch');
 const data=new Map(parts.map(m=>[m[1],m[0]]));
 return stylesheet.replace(/\/\* shared-board:([a-z-]+):start \*\/\n([\s\S]*?)\n\/\* shared-board:\1:end \*\//g,(_s,id)=>data.get(id));
}
if(require.main===module){
 const old=fs.readFileSync(target,'utf8'),next=sync(fs.readFileSync(source,'utf8'),old);
 if(process.argv.includes('--check')){if(old!==next)throw Error('Shared board CSS is stale. Run npm run sync:board-style');console.log('Shared board CSS is in sync');}
 else {fs.writeFileSync(target,next);console.log('Shared board CSS synchronized');}
}
module.exports={sync};
