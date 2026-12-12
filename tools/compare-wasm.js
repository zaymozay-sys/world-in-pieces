// Compare identical ordered legal moves on stable boards, including copying and decoding.
const fs = require('node:fs'), assert = require('node:assert/strict');
const E = require('../js/engine');
const wasm = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(process.argv[2]))).exports;
const buf = new Int8Array(wasm.memory.buffer, wasm.board_ptr(), 36);
let seed = 296;
const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
const boards = [], edges = [];
for (let a=0;a<36;a++) {
  if (a%6<5) edges.push({a,b:a+1});
  if (a<30) edges.push({a,b:a+6});
}
while (boards.length<10000) {
  const t = Array.from({length:36},()=>Math.floor(4*random()));
  if (!E.bonusMap(t)) boards.push(t);
}
function rust(t) {
  buf.set(t);
  const mask = wasm.moves(), out = [];
  const low = Number(mask & 0xffffffffn), high = Number(mask >> 32n);
  for(let i=0;i<60;i++) if ((i<32?low:high) & (1<<(i%32))) out.push({...edges[i]});
  return out;
}
for (const t of boards) assert.deepEqual(rust(t),E.legalMoves(t));
for(const [name,fn] of [['JS',E.legalMoves],['Rust/WASM',rust]]) {
  const times = [];
  let total = 0;
  for(let i=0;i<9;i++){
    const start = performance.now();
    for(const t of boards) total += fn(t).length;
    times.push(performance.now()-start);
  }
  console.log(name, '10000 boards median ms',times.sort((a,b)=>a-b)[4], 'checksum',total);
}
