const Engine=require('../js/engine');
function fixtures(count, shallow = false) {
let seed=294;
function rand(){seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;}
const boards=[];
for(let i=0;i<count;i++){
  const t=new Int8Array(36).fill(-1),v=new Uint8Array(36);
  for(let j=0;j<36;j++){
    if(i%5===1&&rand()<0.25)continue;
    const opts=i%5===2?[0,1,2,3]:[0,1,2,3].filter(c=>!Engine.makesLine(t,j,c));
    t[j]=opts[Math.floor(rand()*opts.length)];const x=rand();v[j]=x<0.15?5:x<0.45?3:1;
  }
  if(i===0){t.fill(-1);v.fill(0);}
  if(i===1){t.fill(3);v.fill(5);}
  if(i===2){t.fill(-1);v.fill(0);for(const j of [0,1,8,9]){t[j]=3;v[j]=5;}}
  const level=[25,50,75,100][i%4],depth=shallow && i % 40 !== 3 ? 1 : 1+i%4,me=20+Math.floor(rand()*180),opp=20+Math.floor(rand()*180);
  const magic=i%3===0;
  const locked=Array.from({length:36},(_,j)=>i%11===0|| (i%4===1&&((j+i)%7===0)) ? 1:0);
  const want=i%5===0?[0.25,0.7,1.5]:i%5===1?[1,-0.3,0.4]:i%5===2?[-1,-2,0]:[0,0,0];
  boards.push({t:Array.from(t),v:Array.from(v),level,depth,me:me+(i%4)/4,opp:opp+(i%7)/8,magic,locked,want});
}
return boards;
}

module.exports = fixtures;
