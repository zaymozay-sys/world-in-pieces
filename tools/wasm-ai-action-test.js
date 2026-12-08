'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch } = require('./browser');
const fixtures = require('./ai-rank-fixtures');
const Combat = require('../js/combat');

async function main() {
  const browser = await launch();
  const bytes = fs.readFileSync(process.argv[2]).toString('base64');
  try {
    const page = await browser.newPage();
    for (const file of ['js/engine.js', 'js/balance.js', 'js/ai.js', 'tools/wasm-ai-backend.js']) {
      await page.addScriptTag({ path: path.join(__dirname, '..', file) });
    }
    const spells = ['lightning', 'fire', 'square', 'transmute', 'heal', 'chaos'];
    const costs = Array.from({ length: 4 }, (_, i) => Object.fromEntries(spells.map((spell) =>
      [spell, Combat.spellCost({ soloSupportCosts: i % 2 === 1, buffs: i > 1 ? [{ kind: 'sap', extra: 1 }] : [] }, spell)])));
    const report = await page.evaluate(async ({ bytes, boards, supported, costs }) => {
      const check = (condition, message) => { if (!condition) throw Error(message); };
      const buffer = Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0));
      let tick = 0;
      let loads = 0;
      const load = () => { loads++; return buffer; };
      const first = WasmAI.create(load, () => tick++);
      const second = WasmAI.create(load);
      const request = { typ: boards[3].t, val: boards[3].v, me: 20.125, opp: 30.75,
        depth: 4, level: 100, locked: new Set(), want: [0.2, 1, -0.3] };
      check(loads === 0, 'eager load');
      check(first.evaluate(request) === null, 'first-call fallback');
      check(await first.ready() && await second.ready() && loads === 2, 'separate instances');
      const expectedRank = second.evaluate(request);
      check(expectedRank.length > 0, 'nonempty request');
      check(first.evaluate(request, tick + 1) === null, 'late result discarded');
      check(first.evaluate(request, tick) === null, 'expired request');
      check(first.evaluate({ ...request, opp: NaN }) === null, 'invalid HP');
      check(first.evaluate({ ...request, val: request.val.map(() => 256) }) === null, 'invalid values');
      check(first.evaluate({ ...request, depth: 5 }) === null, 'invalid depth');
      check(JSON.stringify(first.evaluate(request)) === JSON.stringify(expectedRank), 'instance remains usable');
      let failures = 0;
      const recovering = WasmAI.create(() => {
        if (!failures++) throw Error('offline');
        return buffer;
      });
      check(!await recovering.ready() && recovering.evaluate(request) === null, 'failed load falls back');
      check(await recovering.retry() && recovering.evaluate(request) !== null, 'explicit retry');
      const incompatible = WasmAI.create(() => Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0));
      check(!await incompatible.ready() && incompatible.evaluate(request) === null, 'reject missing ABI');

      const actions = {};
      let comparisons = 0;
      let rngCalls = 0;
      const compare = (js, wasm) => {
        comparisons++;
        if (typeof js === 'number') {
          check(Math.abs(js - wasm) < 1e-9, 'continuation score');
          return;
        }
        check(js.length === wasm.length, 'rank count');
        js.forEach(({ m, v }, i) => check(m.a === wasm[i].m.a && m.b === wasm[i].m.b &&
          Math.abs(v - wasm[i].v) < 1e-9, 'rank score/order'));
      };

      for (const [i, board] of boards.entries()) {
        const cost = (spell) => costs[i % costs.length][spell];
        const spell = supported[i % supported.length];
        const gems = Math.max(0, cost(spell) - (i % 7 === 0 ? 1 : 0));
        const canCast = Object.fromEntries(supported.map((k) => [k,
          (k === spell || i % 7 === 1) && gems >= cost(k)]));
        const ctx = { want: board.want, locked: board.locked.flatMap((x, cell) => x ? [cell] : []),
          maxMe: 150, healMult: 1.25, lightning: i % 5 === 1 ? 1.5 : 0 };
        // The engine owns RNG. Replay and compare the entire draw sequence.
        const draws = [i % 8 === 7 ? 0.95 : 0, (i % 31) / 31, 0.25];
        let jsDraws = 0;
        let wasmDraws = 0;
        const js = createAI({ fixedDepth: true, rng: () => draws[jsDraws++] });
        const wasm = createAI({ backend: second, fixedDepth: true, rng: () => draws[wasmDraws++], compare });
        const args = [board.t, board.v, i % 3 === 0 ? 8.75 : board.me, i % 9 === 0 ? 0.125 : board.opp,
          board.level, canCast, ctx];
        const a = js.choose(...args);
        const b = wasm.choose(...args);
        check(JSON.stringify(a) === JSON.stringify(b), 'different chosen action ' + i);
        check(jsDraws === wasmDraws && jsDraws <= draws.length, 'different RNG draw count ' + i);
        rngCalls += jsDraws;
        const kind = a?.kind ?? 'none';
        actions[kind] = (actions[kind] ?? 0) + 1;
      }
      for (const kind of [...supported, 'move', 'none']) check(actions[kind], 'missing action coverage: ' + kind);
      return { boards: boards.length, comparisons, rngCalls, actions };
    }, { bytes, boards: fixtures(1024), supported: spells, costs });
    // Serve under a Pages-style subpath and check cold load, reload and restrictive CSP.
    const base = 'https://example.invalid/world-in-pieces/';
    const backendSource = fs.readFileSync(path.join(__dirname, 'wasm-ai-backend.js'), 'utf8');
    await page.route(base + '**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/ai.wasm')) return route.fulfill({
        contentType: 'application/wasm', body: Buffer.from(bytes, 'base64')
      });
      if (url.pathname.endsWith('/backend.js')) return route.fulfill({
        contentType: 'text/javascript', body: backendSource
      });
      return route.fulfill({
        contentType: 'text/html',
        headers: { 'Content-Security-Policy': "default-src 'self'; script-src 'self'" +
          (url.searchParams.has('deny') ? '' : " 'wasm-unsafe-eval'") },
        body: '<script src="./backend.js"></script>'
      });
    });
    const initialize = () => page.evaluate(() => WasmAI.create(async () => {
      const response = await fetch(new URL('./ai.wasm', document.baseURI));
      if (!response.ok) throw Error('WASM HTTP ' + response.status);
      return response.arrayBuffer();
    }).ready());
    await page.goto(base);
    assert.equal(await initialize(), true);
    await page.reload();
    assert.equal(await initialize(), true);
    await page.goto(base + '?deny');
    assert.equal(await initialize(), false);
    await page.goto(base);
    await page.route(base + 'ai.wasm', (route) => route.abort('internetdisconnected'));
    assert.equal(await initialize(), false);
    assert.ok(report.comparisons >= report.boards);
    console.log(JSON.stringify(report));
  } finally {
    await browser.close();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
