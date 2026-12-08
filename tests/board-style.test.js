const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{sync}=require('../tools/sync-board-style.js');
const root=path.join(__dirname,'..'),src=fs.readFileSync(path.join(root,'shared/board-surface.css'),'utf8'),css=fs.readFileSync(path.join(root,'css/style.css'),'utf8');
assert.equal(sync(src,css),css,'Generated HM style must match the canonical board blocks');
const changed=src.replace('opacity: .55;','opacity: .56;');assert.notEqual(changed,src);assert.notEqual(sync(changed,css),css);
assert.throws(()=>sync(src,css.replace('shared-board:grid:start','shared-board:missing:start')),/Invalid|mismatch/);
console.log('Original shared board CSS: verified canonical blocks and original cascade order.');
