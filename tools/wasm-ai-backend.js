/* ABI v1. Explicitly supplied QA backend. Loading starts on the first request. */
'use strict';
const WasmAI = (() => {
  const INPUT_BYTES = 152;
  const OUTPUT_BYTES = 601;
  const MAX_WASM_BYTES = 65536;
  const inRange = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
  const numeric = (value) => Number.isFinite(value) && Math.abs(value) <= 1e12;

  function encode(input, request) {
    const { typ, val, level, depth, magic, want, locked, me, opp, operation = 0 } = request;
    if (typ.length !== 36 || val.length !== 36 || !inRange(level, 100) || level < 1 ||
        !inRange(depth, 1 + Math.floor((level - 1) / 25)) || depth < 1 ||
        !numeric(me) || !numeric(opp) || (want && (want.length !== 3 || !Array.from(want).every(numeric))) ||
        (locked && !Array.from(locked).every((i) => inRange(i, 35)))) return false;
    for (let i = 0; i < 36; i++) {
      if (!inRange(typ[i] + 1, 4) || !inRange(val[i], 255) || (typ[i] === -1) !== (val[i] === 0)) return false;
      input.setUint8(i, typ[i] + 1);
      input.setUint8(36 + i, val[i]);
      input.setUint8(116 + i, locked?.has(i) ? 1 : 0);
    }
    input.setUint8(72, level);
    input.setUint8(73, depth);
    input.setUint8(74, magic ? 1 : 0);
    input.setUint8(75, operation);
    input.setFloat64(76, me, true);
    input.setFloat64(84, opp, true);
    for (let i = 0; i < 3; i++) input.setFloat64(92 + i * 8, want?.[i] ?? 0, true);
    return true;
  }

  function decode(view, request) {
    if (request.operation) {
      if (view.byteLength !== 8) throw Error('WASM score length');
      const score = view.getFloat64(0, true);
      if (!numeric(score)) throw Error('WASM score');
      return score;
    }
    const count = view.getUint8(0);
    if (view.byteLength !== 1 + count * 10) throw Error('WASM rank length');
    const ranked = [];
    const seen = new Set();
    for (let i = 0; i < count; i++) {
      const offset = 1 + i * 10;
      const a = view.getUint8(offset);
      const b = view.getUint8(offset + 1);
      const v = view.getFloat64(offset + 2, true);
      const key = a * 36 + b;
      if (b >= 36 || !(b === a + 6 || (b === a + 1 && a % 6 < 5)) ||
          request.typ[a] === request.typ[b] || request.locked?.has(a) || request.locked?.has(b) ||
          !numeric(v) || (i && v > ranked[i - 1].v) || seen.has(key)) throw Error('WASM rank entry');
      seen.add(key);
      ranked.push({ m: { a, b }, v });
    }
    return ranked;
  }

  function create(loadBytes, now = () => performance.now()) {
    let pending;
    let instance;

    async function initialize() {
      try {
        const bytes = await loadBytes();
        if (!bytes || bytes.byteLength > MAX_WASM_BYTES) return false;
        const { instance: loaded } = await WebAssembly.instantiate(bytes);
        const e = loaded.exports;
        if (!(e.memory instanceof WebAssembly.Memory) || e.abi_version() !== 1 ||
            typeof e.rank_record !== 'function') return false;
        const input = e.input_ptr();
        const output = e.output_ptr();
        const size = e.memory.buffer.byteLength;
        if (!inRange(input, size - INPUT_BYTES) || !inRange(output, size - OUTPUT_BYTES) ||
            (input < output + OUTPUT_BYTES && output < input + INPUT_BYTES)) return false;
        instance = { e, input, output };
        return true;
      } catch {
        return false;
      }
    }

    const ready = () => pending ??= initialize();
    function evaluate(request, deadline = Infinity) {
      if (!instance) {
        void ready();
        return null;
      }
      if (now() >= deadline) return null;
      const { e, input, output } = instance;
      try {
        if (!encode(new DataView(e.memory.buffer, input, INPUT_BYTES), request)) return null;
        const size = e.rank_record();
        if (size === -1 || now() >= deadline) return null;
        if (!inRange(size, OUTPUT_BYTES) || size === 0) throw Error('WASM record length');
        return decode(new DataView(e.memory.buffer, output, size), request);
      } catch {
        instance = null;
        return null;
      }
    }

    async function retry() {
      await pending;
      pending = null;
      return ready();
    }

    return { ready, evaluate, retry };
  }

  return { create, encode, decode, INPUT_BYTES, OUTPUT_BYTES };
})();
if (typeof module !== 'undefined') module.exports = WasmAI;
