'use strict';
const cp=require('node:child_process'),assert=require('node:assert/strict');
const permitted=new Set(['vow','resonance','wind'].flatMap(x=>['art/spells/ability-'+x+'.svg','art/spells/ability-'+x+'.webp','art/spells/ability-'+x+'-art.webp']));
function check(raw){const items=raw.split('\0');if(items.at(-1)==='')items.pop();assert.equal(items.length%2,0);const rejected=[];for(let i=0;i<items.length;i+=2){const [status,path]=items.slice(i,i+2);if(status!=='A'||!permitted.has(path))rejected.push({status,path});}return rejected;}
assert.deepEqual(check('A\0art/spells/ability-vow.svg\0'),[]);
assert.equal(check('M\0art/spells/ability-vow.svg\0').length,1);
assert.equal(check('A\0art/spells/ability-venom.webp\0').length,1);
assert.equal(check('D\0art/gems/board.webp\0').length,1);
assert.equal(check('M\0js/art.js\0').length,1);
if(process.argv[2]==='--self-test'){console.log('GRAPHICS_GUARD_SELFTEST_OK');process.exit(0);}
const base=process.argv[2];assert.match(base||'',/^[0-9a-f]{40}$/i);
const raw=cp.execFileSync('git',['diff','--name-status','--no-renames','-z',base,'HEAD','--','art/','js/art-files.js','js/art.js'],{encoding:'utf8'});
const rejected=check(raw);if(rejected.length){console.error('Original graphics changed:',rejected);process.exit(1);}
console.log('GRAPHICS_GUARD_OK: existing artwork unchanged; only explicitly allowed new tactical assets');
