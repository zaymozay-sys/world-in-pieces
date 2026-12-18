'use strict';
// Run only after the corresponding HM release is accepted, in a checked-out
// promo repo. Keep the version number and historical release notes intact.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const copy=require('../docs/tactical-ability-copy.json');
const promo=path.resolve(process.argv[2]||'../world-in-pieces-promo');
const file=path.join(promo,'index.html');
let html=fs.readFileSync(file,'utf8');
const old={
 human:'<div class="ability"><b>Приём «Знамя»</b><p>На три хода урон героя растёт на 50%. Время ломать оборону.</p></div>',
 dwarf:'<div class="ability"><b>Приём «Рунный молот»</b><p>Три случайных камня на поле становятся обсидианом x3.</p></div>',
 elf:'<div class="ability"><b>Приём «Дикий рост»</b><p>Выбранный камень и два соседних прорастают изумрудами x3 (с 10-го уровня — x5), готовые линии собираются сразу.</p></div>'
};
function once(before,after){
 assert.equal(html.split(before).length,2,'Unexpected promo markup: '+before.slice(0,100));
 html=html.replace(before,after);
}
for(const [id,before] of Object.entries(old)){
 const a=copy[id];
 once(before,'<div class="ability"><b>Приём «'+a.name+'»</b><p>'+a.desc+'</p></div>');
}
once('У каждого народа своё умение, а у каждого народа — герой и героиня на выбор. Выбирай того, чья тактика тебе ближе по духу.',
'У каждого народа своё умение, а у каждого народа — герой и героиня на выбор. Выбирай того, чья тактика тебе ближе по духу. Новые приёмы действуют в одиночных боях; правила живого сетевого боя пока прежние.');
const en='Choose a male or female hero from one of four factions. Each faction has its own ability, preferred gem and approach to battle.';
once(en+'</p></div>',en+' The new abilities below apply to solo battles; live network battles still use the previous rules.</p></div><div class="grid g3">'+Object.entries(copy).map(([id,a])=>'<article class="card" style="padding:22px"><h3>'+({human:'Humans',dwarf:'Dwarves',elf:'Elves',lizard:'Lizards'}[id])+': '+a.en+'</h3><p>'+a.enDesc+'</p></article>').join('')+'</div>');
if(process.env.CHECK_ONLY!=='1')fs.writeFileSync(file,html);
console.log('Promo RU/EN update prepared; historical release notes preserved.');
