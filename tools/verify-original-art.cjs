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
// The manifest may gain only the exact six verified new paths, byte for byte.
const anchor="const ART_FILES = {\n",insertion=" \"spells/ability-resonance-art\": \"art/spells/ability-resonance-art.webp\",\n \"spells/ability-resonance\": \"art/spells/ability-resonance.webp\",\n \"spells/ability-vow-art\": \"art/spells/ability-vow-art.webp\",\n \"spells/ability-vow\": \"art/spells/ability-vow.webp\",\n \"spells/ability-wind-art\": \"art/spells/ability-wind-art.webp\",\n \"spells/ability-wind\": \"art/spells/ability-wind.webp\",\n";
function manifestOK(before,after){return after===before||(before.includes(anchor)&&after===before.replace(anchor,anchor+insertion));}
assert.ok(manifestOK(anchor+'};',anchor+insertion+'};'));
assert.ok(!manifestOK(anchor+'};',anchor+insertion+'extra();\n};'));
const before=cp.execFileSync('git',['show',base+':js/art-files.js'],{encoding:'utf8'}),after=cp.execFileSync('git',['show','HEAD:js/art-files.js'],{encoding:'utf8'});
assert.ok(manifestOK(before,after),'Original art manifest changed beyond the six approved entries');
const raw=cp.execFileSync('git',['diff','--name-status','--no-renames','-z',base,'HEAD','--','art/','js/art.js'],{encoding:'utf8'});
const rejected=check(raw);if(rejected.length){console.error('Original graphics changed:',rejected);process.exit(1);}
console.log('GRAPHICS_GUARD_OK: existing artwork unchanged; only explicitly allowed new tactical assets');
