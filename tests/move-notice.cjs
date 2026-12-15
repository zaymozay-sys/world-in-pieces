const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');
const code=fs.readFileSync(require('path').join(__dirname,'../move-notice.js'),'utf8');
const storage=new Map();
function visit(origin,path){
 let shown=false;
 const window={HTMLDialogElement:true};window.top=window;
 const box={style:{},querySelector:()=>({}),setAttribute(){},remove(){},showModal(){shown=true}};
 vm.runInNewContext(code,{window,location:{origin,pathname:path},document:{body:{append(){}},createElement:()=>box},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
 if(shown){box.onclose();return box.innerHTML}
 return '';
}
const old='https://zaymozay-sys.github.io';
for(const [path,domain] of [['/world-in-pieces/','wipgame.ru'],['/first-among-equals/','wiparena.ru']]){
 assert.equal(visit('https://'+domain,path),'');
 const html=visit(old,path);
 assert(html.includes('https://'+domain+'/')&&html.includes('/world-in-pieces/transfer.html#'));
 assert.equal(visit(old,path),'');
}
assert.equal(visit(old,'/world-in-pieces-promo/'),'');
console.log('OK');
