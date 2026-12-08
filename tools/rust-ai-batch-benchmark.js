'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const fixtures = require('./ai-rank-fixtures');
const { encode, decode, INPUT_BYTES, OUTPUT_BYTES } = require('./wasm-ai-backend');

const source = fs.readFileSync(path.join(__dirname, '../js/ai.js'), 'utf8');
const anchor = 'return { choose, settings, advise, layoutValue };';
assert.equal(source.split(anchor).length, 2);
const rank = vm.runInNewContext(source.replace(anchor, `return { rank: (r) => {
  const cfg = settings(r.level);
  cfg.want = r.want.some((x) => x > 0) ? r.want : null;
  cfg.locked = r.locked;
  return rankRoot(r.typ, r.val, r.me, r.opp, r.depth, cfg, Infinity, r.magic ? MAGIC : NORMAL);
} };`) + '\nAI.rank;', { Engine: require('../js/engine'), performance });

const counts = process.argv.slice(3).map(Number);
assert.ok(counts.length && counts.every((n) => Number.isInteger(n) && n > 0 && n <= 100000));
for (const count of counts) {
  const requests = fixtures(count, true).map((b) => ({
    ...b, typ: Int8Array.from(b.t), val: Uint8Array.from(b.v),
    locked: new Set(b.locked.flatMap((x, i) => x ? [i] : []))
  }));

  function check() {
    const begin = performance.now();
    const input = Buffer.alloc(count * INPUT_BYTES);
    requests.forEach((r, i) => assert.ok(encode(new DataView(input.buffer, i * INPUT_BYTES, INPUT_BYTES), r)));
    const result = spawnSync(process.argv[2], [], { input, maxBuffer: count * (OUTPUT_BYTES + 2) });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr.toString());
    const nativeMs = performance.now() - begin;
    let offset = 0;
    let decodeMs = 0;
    let jsMs = 0;
    for (const request of requests) {
      const start = performance.now();
      const size = result.stdout.readUInt16LE(offset);
      offset += 2;
      const native = decode(new DataView(result.stdout.buffer, result.stdout.byteOffset + offset, size), request);
      offset += size;
      const jsStart = performance.now();
      const js = rank(request);
      jsMs += performance.now() - jsStart;
      decodeMs += jsStart - start;
      assert.equal(native.length, js.length);
      for (let i = 0; i < native.length; i++) {
        assert.equal(native[i].m.a, js[i].m.a);
        assert.equal(native[i].m.b, js[i].m.b);
        assert.ok(Math.abs(native[i].v - js[i].v) < 1e-9);
      }
    }
    assert.equal(offset, result.stdout.length);
    return { jsMs, nativeMs: nativeMs + decodeMs };
  }
  console.log(JSON.stringify({ count, rankParity: true, runs: Array.from({ length: 3 }, check) }));
}
