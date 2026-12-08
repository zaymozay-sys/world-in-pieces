const assert=require('node:assert/strict');
const {createBoardSurface}=require('../js/board-surface.js');
const Engine=require('../js/engine.js');
class El {
 constructor(){this.children=[];this.style={setProperty:(k,v)=>{this.style[k]=v;}};this.classes=new Set();this.classList={add:k=>this.classes.add(k),remove:k=>this.classes.delete(k),toggle:(k,on)=>on?this.classes.add(k):this.classes.delete(k)};}
 appendChild(el){this.children.push(el);el.parent=this;return el;}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(e=>e!==this);}
 set innerHTML(v){this.html=v;this.children=[];}get innerHTML(){return this.html;}
 getBoundingClientRect(){return {left:10,top:20,width:600,height:600};}
}
async function main(){
 const boardEl=new El(),delays=[],sounds=[];let grid=Array.from({length:6},()=>Array(6).fill(null)),matched=true;
 const view=createBoardSurface({boardEl,N:6,GEM_SVG:{ruby:'<svg>ruby</svg>',sapphire:'<svg>sapphire</svg>'},Engine,getGrid:()=>grid,typOf:()=>grid.flat().map(t=>t?t.ti:-1),hasMatches:()=>matched,sleep:async ms=>delays.push(ms),RULES:{timing:{swap:250,fall:250,shift:260}},SND:{bad:()=>sounds.push('bad')},document:{createElement:()=>new El()}});
 view.buildBoard();assert.equal(boardEl.children[0].children.length,36);assert.equal(boardEl.children[1].children.length,14);
 const a=view.createTile({type:'ruby',ti:1,value:5},0,0);const b=view.createTile({type:'sapphire',ti:0,value:1},0,1);
 grid[0][0]=a;grid[0][1]=b;
 assert.equal(a.el.style.transform,'translate(0%, 0%)');assert.ok(a.el.classes.has('corner-tl'));assert.ok(a.el.innerHTML.includes('mult x5'));
 assert.equal(await view.attemptSwap({r:0,c:0},{r:0,c:1}),true);assert.equal(grid[0][1],a);assert.equal(a.el.style.transform,'translate(100%, 0%)');
 matched=false;assert.equal(await view.attemptSwap({r:0,c:0},{r:0,c:1}),false);assert.equal(grid[0][1],a);assert.deepEqual(sounds,['bad']);assert.deepEqual(delays,[250,250,250]);
 view.compactBoard('down');view.compactBoard('right');assert.equal(grid[5][5],a);assert.equal(grid[5][4],b);assert.ok(a.el.classes.has('corner-br'));
 assert.deepEqual(view.cellFromEvent({clientX:110,clientY:220}),{r:2,c:1});assert.equal(view.cellFromEvent({clientX:610,clientY:620}),null);
 grid=Array.from({length:6},()=>Array(6).fill(null));grid[0][0]=a;view.compactBoard('down');assert.equal(grid[5][0],a);
 // Original visual effects do not mutate combat resources or RNG.
 view.markBurn(a,2);assert.equal(a.el.style['--d'],'140ms');assert.ok(a.el.classes.has('burn'));assert.equal(a.el.children.at(-1).className,'flame');
 const bon=Array(36).fill(0);bon[30]=1;view.removeWave(bon);assert.equal(grid[5][0],null);
 grid[0][0]=b;await view.settle();assert.equal(grid[5][5],b);assert.deepEqual(delays.slice(-2),[250,260]);
 grid[0][0]={type:'ruby',ti:1,value:3};view.spawnFilled([{r:0,c:0}]);assert.equal(grid[0][0].value,3);assert.ok(grid[0][0].el);
 console.log('Original shared board: grid, seams, original tile markup, swap and rollback, compaction, pointer coordinates, grid replacement.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
