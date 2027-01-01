// Original vector miniatures. All coordinates are in a 100-unit tile.
const palettes=['#289c98','#d26236','#5273bf','#b0496a','#679944','#8464ab'];
const path=(d,fill='none',stroke='#ffe298',width=3)=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot=(x,y,r,c='#ffe49c')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
const spin=(n,s)=>repeat(n,i=>`<g transform="rotate(${360*i/n} 50 50)">${s}</g>`);
const gold='url(#gold)',ink='#261322';
const motifs=[
 'M29 27H71V58H52L38 72V58H29Z M38 38H62 M38 47H55',
 'M50 74Q19 49 28 35Q38 23 50 37Q62 23 72 35Q81 49 50 74Z',
 'M24 50L50 25 76 50H65V73H54V55H46V73H35V50Z',
 'M50 77Q13 39 50 25Q87 39 50 77Z M41 44A9 9 0 1 0 59 44A9 9 0 1 0 41 44',
 'M33 68L62 30 75 25 71 39 38 73Z M29 52L49 71 M28 74L37 65',
 'M26 35L40 46 50 25 60 46 74 35 66 63H34Z M35 71H65',
 'M28 47H72V72H28Z M50 72V41C11 39 33 14 50 41C67 14 89 39 50 41 M25 40H75',
 'M50 24L70 33V48Q70 65 50 76Q30 65 30 48V33Z M50 31V67',
 'M27 34H73V66H27Z M27 34L50 52 73 34 M27 66L43 48 M73 66L57 48',
 'M25 50Q50 17 75 50Q50 83 25 50 M41 50A9 9 0 1 0 59 50A9 9 0 1 0 41 50',
 'M35 74V25Q51 37 70 28V54Q51 63 35 51',
 'M25 49L42 66 75 31 M30 48L42 59 70 30',
 'M50 23V77 M23 50H77 M33 33L67 67 M33 67L67 33',
 'M26 39L38 26H62L74 39 50 74Z M26 39H74 M38 26L50 74 62 26',
 'M64 27A24 24 0 1 0 73 62Q39 62 64 27Z',
 'M28 68L47 49 M40 56L46 62 M32 65L38 71 M45 41A14 14 0 1 0 73 41A14 14 0 1 0 45 41',
 'M36 27H64Q64 56 50 56Q36 56 36 27 M50 56V71 M38 71H62 M36 32H26Q26 49 41 49 M64 32H74Q74 49 59 49',
 'M35 72L42 41H58L65 72Z M36 41V30L50 21 64 30V41Z M25 72H75 M27 30H18 M73 30H82',
 'M27 32Q41 29 50 38Q59 29 73 32V69Q60 65 50 72Q40 65 27 69Z M50 38V72',
 'M33 28H67 M33 72H67 M37 28Q37 43 50 50Q37 57 37 72H63Q63 57 50 50Q63 43 63 28Z',
 'M25 50H75 M50 25V75 M29 71L43 43 71 29 57 57Z',
 'M26 38L42 54 26 70 M49 38L65 54 49 70',
 'M30 32L70 70 M70 32L30 70',
 'M25 59Q33 32 50 32Q67 32 75 59H25 M50 32V23 M32 68H68'
];
function tile(i){
 const jewel=palettes[i%6];
 let art=dot(50,50,48,ink)+dot(50,50,46,gold)+dot(50,50,43,jewel)+dot(50,50,41,'url(#shade)');
 art+=spin(4,path('M33 14Q50 4 67 14L50 9Z',gold,'#ad7336',1)+path('M45 11L50 5 55 11 50 17Z',jewel,'#fff1ad',1));
 if(i<24){
  const smile=[12,20,9,0,11,8,7,0,1,6,16,6,-7,7,-10,-6,-4,-9,0,2,-3,0,9,10][i];
  const brow=[1,0,-3,6,2,-5,0,-7,8,0,3,2,-8,-4,-6,-7,-5,9,5,0,4,7,-2,2][i];
  art+=dot(50,51,32,gold)+dot(50,52,29,'url(#skin)');
  for(const sign of [-1,1]){
   const x=50+sign*12;
   art+=path(`M${x-7} ${39+sign*brow/2} q7 -3 14 ${-sign*brow}`,'none',ink,3);
   art+=[1,9,10,19,22].includes(i)?path(`M${x-6} 49q6 -7 12 0`,'none',ink):dot(x,49,i===7?6:4,ink)+dot(x+1,47,1.6,'white');
  }
  art+=[7,12,15].includes(i)?dot(50,64,6,ink):path(`M37 62q13 ${smile} 26 0`,smile>12?ink:'none',ink,3);
  if([2,13,22].includes(i))art+=dot(30,56,4,'#dd6841')+dot(70,56,4,'#dd6841');
  if([14,16].includes(i))art+=path('M66 52q-10 14 0 14q10 0 0 -14','#65d4ed','white',1);
  art+=`<g transform="translate(38 10) scale(.24)">${path(motifs[i],ink,ink,8)}</g>`;
 }else if(i<74){
  if(i>=68)art+=spin(i-60,path('M38 15Q51 30 62 15L50 13Z',gold,'#ffd699',1))+dot(50,50,29,ink);
  else{
   const d=motifs[(i-24)%24];
   if(i>=44)art+=spin(8,path('M50 13L54 22 50 20 46 22Z',gold,'#d79450',1));
   art+=path(d,'none',ink,8)+path(d,'none',gold,4);
  }
 }else{
  art=`<rect width="100" height="100" fill="${jewel}"/><rect width="100" height="100" fill="url(#shade)"/>`;
  art+=repeat(21,j=>dot((j*47+i)%100,(j*23)%39,.5))+dot(18+i%6*11,29,12,gold);
  art+=path(`M0 65L${i%6*10} 32 60 58 83 33 100 60V100H0Z`,'#352739','none');
  art+=repeat(6,j=>{
   const x=14*j+6,y=40+(i*j+3*j)%27;
   return path(`M${x} 84V${y}l5 -14 5 14V84Z`,ink,'none')+dot(x+5,y+4,1.4);
  });
  art+=path('M0 68Q40 90 100 64V100H0Z',ink,'none')+path('M50 77Q74 85 39 100H16Q65 84 50 77',gold,'none');
 }
 return art;
}
const defs='<defs>'+[['gold','#fff6be','#c07826'],['shade','#ffffff22','#0b041dd9'],['skin','#fff6bf','#e38a30']].map(([id,a,b])=>`<radialGradient id="${id}" cy="30%" r="75%"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`).join('')+'</defs>';
module.exports=()=>`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="800" viewBox="0 0 1000 800">${defs}${repeat(80,i=>`<g id="tile${i}" transform="translate(${i%10*100} ${Math.floor(i/10)*100})">${tile(i)}</g>`)}</svg>`;
