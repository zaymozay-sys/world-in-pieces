'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const zlib = require('node:zlib');

const archive = require('../ops/hm-3.0.2-archive.cjs');

const TOP = archive.TOP;

// ---------- helpers ----------

function mkFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-arch-'));
  const write = (rel, content) => {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  };

  const required = [
    'ops/hm-3.0.2-archive.cjs', 'ops/hm-deploy-3.0.2.cjs', 'ops/online-accounts-install.cjs',
    'ops/hm004/install.sh', 'ops/hm004/refresh.cjs',
    'ops/hm005/install.sh', 'ops/hm005/package.cjs', 'ops/hm005/package.py',
    'ops/hm005/refresh.cjs', 'ops/hm005/refresh.sql',
    'ops/accounts-consent-v1.sql',
    'server/accounts/api.cjs', 'server/accounts/cloud.cjs', 'server/accounts/login.cjs',
    'server/accounts/runtime.cjs', 'server/accounts/hm-network-http.cjs',
    'server/accounts/hm-network-identity.cjs',
    'server/rules/hero.js', 'server/package.json',
    'js/hm-account-client.js', 'js/hm-online-account.js',
    'js/hm-campaign.js', 'js/hm-network-battle.js',
    'index.html', 'network-lobby.html'
  ];
  for (const rel of required) write(rel, '// stub\n');

  write('hero.html', '<html></html>');
  write('manifest.webmanifest', '{}');
  write('package.json', '{"name":"hm","version":"3.0.2"}');
  write('package-lock.json', '{}');
  write('server/package-lock.json', '{}');
  write('docs/hm-3.0.2-state.md', '# state');
  write('docs/hm-accounts-3.0.2.md', '# accounts');

  // Realistic .sh with shebang
  write('ops/hm004/install.sh', '#!/bin/bash\necho install-004\n');
  write('ops/hm005/install.sh', '#!/bin/bash\necho install-005\n');

  // ART_FILES manifest with >=100 entries and the required spell art
  const artEntries = {};
  for (let i = 0; i < 105; i++) {
    artEntries['a' + i] = 'art/fake-' + i + '.webp';
    write('art/fake-' + i + '.webp', Buffer.alloc(600, 0xff));
  }
  for (const name of ['vow', 'resonance', 'wind']) {
    artEntries[name + '_main'] = 'art/spells/ability-' + name + '.webp';
    artEntries[name + '_art'] = 'art/spells/ability-' + name + '-art.webp';
    write('art/spells/ability-' + name + '.webp', Buffer.alloc(600, 0xff));
    write('art/spells/ability-' + name + '-art.webp', Buffer.alloc(600, 0xff));
  }
  write('js/art-files.js', 'var ART_FILES = ' + JSON.stringify(artEntries) + ';\n');

  write('css/main.css', 'body { background: url(../art/fake-0.webp); }\n');
  write('fonts/x.woff2', Buffer.alloc(100, 0));

  return dir;
}
function rmFixture(dir) { fs.rmSync(dir, { recursive: true, force: true }); }

function readTarMeta(tarBuf) {
  const result = {};
  let off = 0;
  while (off + 512 <= tarBuf.length) {
    const h = tarBuf.subarray(off, off + 512);
    if (h.every(b => b === 0)) break;
    const name = h.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = h.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const full = (prefix ? prefix + '/' : '') + name;
    const mode = parseInt(h.subarray(100, 108).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    const size = parseInt(h.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    const type = h.subarray(156, 157).toString('ascii');
    result[full] = { mode, size, type };
    off = off + 512 + Math.ceil(size / 512) * 512;
  }
  return result;
}
function headChunksRaw(rawEntries) {
  // rawEntries: [{ name, size, type, data?, mode? }] — name already includes TOP prefix
  const chunks = [];
  for (const e of rawEntries) {
    const mode = e.mode ?? 0o644;
    chunks.push(archive.tarHeader(e.name, e.data ? e.data.length : (e.size ?? 0), e.type, mode));
    if (e.data) {
      chunks.push(e.data);
      const pad = (512 - (e.data.length % 512)) % 512;
      if (pad) chunks.push(Buffer.alloc(pad, 0));
    }
  }
  chunks.push(Buffer.alloc(1024, 0));
  return Buffer.concat(chunks);
}
function rebuildFromEntries(entries, modify = {}) {
  // entries: Map<fullName, {type, mode, size, data}>; modify: { relPath: Buffer }
  const kept = [];
  for (const [name, e] of entries) {
    if (!name.startsWith(TOP + '/')) continue;
    const rel = name.slice(TOP.length + 1);
    if (e.type === '5') {
      kept.push({ path: rel, type: 'dir', mode: e.mode });
    } else {
      const data = modify[rel] ? Buffer.from(modify[rel]) : e.data;
      kept.push({ path: rel, type: 'file', data, mode: e.mode });
    }
  }
  return archive.packTar(kept);
}

// ---------- text normalization ----------

test('normalizeTextBuffer: CRLF -> LF', () => {
  const out = archive.normalizeTextBuffer('a.sh', Buffer.from('#!/bin/bash\r\necho hi\r\n'));
  assert.equal(out.toString('utf8'), '#!/bin/bash\necho hi\n');
});

test('normalizeTextBuffer: strips UTF-8 BOM', () => {
  const bom = Buffer.from([0xEF, 0xBB, 0xBF, 0x23, 0x21]); // BOM + "!"
  const out = archive.normalizeTextBuffer('a.sh', bom);
  assert.equal(out.toString('utf8'), '#!');
});

test('normalizeTextBuffer: preserves binary', () => {
  const bin = Buffer.from([0x00, 0x01, 0xFF, 0xFE, 0x00]);
  const out = archive.normalizeTextBuffer('a.webp', bin);
  assert.deepEqual(out, bin);
});

test('isTextFile: shell/python/js/sql are text', () => {
  for (const f of ['a.sh', 'a.py', 'a.cjs', 'a.sql', 'a.json', 'a.md']) {
    assert.ok(archive.isTextFile(f), f);
  }
  assert.ok(!archive.isTextFile('a.webp'));
  assert.ok(!archive.isTextFile('a.png'));
});

// ---------- secrets ----------

test('isSecretPath: .env, keys, ssh', () => {
  assert.ok(archive.isSecretPath('js/.env'));
  assert.ok(archive.isSecretPath('ops/.env.local'));
  assert.ok(archive.isSecretPath('ops/server.key'));
  assert.ok(archive.isSecretPath('ops/id_rsa'));
  assert.ok(archive.isSecretPath('ops/id_ed25519.pub'));
  assert.ok(archive.isSecretPath('.ssh/config'));
  assert.ok(archive.isSecretPath('ops/secrets/token.txt'));
  assert.ok(archive.isSecretPath('ops/credentials.json'));
  assert.ok(archive.isSecretPath('ops/.npmrc'));
  // Allowed templates
  assert.ok(!archive.isSecretPath('ops/.env.example'));
  assert.ok(!archive.isSecretPath('ops/.env.sample'));
  assert.ok(!archive.isSecretPath('ops/.env.template'));
  // Regular files
  assert.ok(!archive.isSecretPath('js/hm-account-client.js'));
});

test('buildArchive: .env file is excluded with warning', () => {
  const fixture = mkFixture();
  try {
    fs.writeFileSync(path.join(fixture, 'js', '.env'), 'SECRET=abc123\n');
    const out = path.join(fixture, '..', 'hm-arch-env.tar.gz');
    archive.buildArchive(fixture, out);
    const entries = archive.parseTar(zlib.gunzipSync(fs.readFileSync(out)));
    assert.equal(entries.has(TOP + '/js/.env'), false);
    assert.ok(entries.has(TOP + '/js/hm-account-client.js'));
  } finally { rmFixture(fixture); }
});

test('buildArchive: file with private key marker aborts', () => {
  const fixture = mkFixture();
  try {
    fs.writeFileSync(path.join(fixture, 'js', 'leaked.txt'), '-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----\n');
    const out = path.join(fixture, '..', 'hm-arch-key.tar.gz');
    assert.throws(() => archive.buildArchive(fixture, out), /private key/i);
  } finally { rmFixture(fixture); }
});

// ---------- tar header / checksum ----------

test('tarHeader: checksum valid with long path (prefix written before checksum)', () => {
  const longPath = TOP + '/' + 'a/'.repeat(60) + 'file.txt';
  const header = archive.tarHeader(longPath, 10, '0', 0o644);
  assert.ok(archive.verifyTarHeaderChecksum(header));
  const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
  assert.ok(prefix.length > 0, 'prefix must be populated');
});

test('parseTar: rejects bad checksum', () => {
  const header = Buffer.alloc(512, 0);
  header.write(TOP + '/x', 0, 100, 'utf8');
  header.write('0000644\0', 100, 8, 'ascii');
  header.write('0000000\0', 108, 8, 'ascii');
  header.write('0000000\0', 116, 8, 'ascii');
  header.write('00000000000\0', 124, 12, 'ascii');
  header.write('00000000000\0', 136, 12, 'ascii');
  header.fill(0x20, 148, 156);
  header.write('0', 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  // Intentionally wrong checksum
  header.write('000000\0 ', 148, 8, 'ascii');
  assert.throws(() => archive.parseTar(Buffer.concat([header, Buffer.alloc(1024, 0)])), /checksum/i);
});

// ---------- parseTar strictness ----------

test('parseTar: rejects duplicate entries', () => {
  const tar = headChunksRaw([
    { name: TOP + '/dup.txt', type: '0', data: Buffer.from('aaaaa') },
    { name: TOP + '/dup.txt', type: '0', data: Buffer.from('bbbbb') }
  ]);
  assert.throws(() => archive.parseTar(tar), /Duplicate/);
});

test('parseTar: rejects unsafe path with traversal', () => {
  const tar = headChunksRaw([{ name: TOP + '/../evil.txt', type: '0', data: Buffer.from('x') }]);
  assert.throws(() => archive.parseTar(tar), /Unsafe/);
});

test('parseTar: rejects absolute path', () => {
  const tar = headChunksRaw([{ name: '/etc/passwd', type: '0', data: Buffer.from('x') }]);
  assert.throws(() => archive.parseTar(tar), /Unsafe/);
});

test('parseTar: rejects unsupported type (symlink)', () => {
  const tar = headChunksRaw([{ name: TOP + '/link', type: '2', mode: 0o777 }]);
  assert.throws(() => archive.parseTar(tar), /Unsupported/);
});

test('parseTar: accepts directory type 5', () => {
  const tar = headChunksRaw([{ name: TOP + '/d/', type: '5', mode: 0o755 }]);
  const entries = archive.parseTar(tar);
  const d = entries.get(TOP + '/d/');
  assert.ok(d && d.type === '5');
});

// ---------- permissions ----------

test('buildArchive: dirs 0755, .sh/.py 0755, .js 0644', () => {
  const fixture = mkFixture();
  try {
    const out = path.join(fixture, '..', 'hm-arch-perm.tar.gz');
    archive.buildArchive(fixture, out);
    const meta = readTarMeta(zlib.gunzipSync(fs.readFileSync(out)));
    assert.equal(meta[TOP + '/ops/'].mode, 0o755);
    assert.equal(meta[TOP + '/js/'].mode, 0o755);
    assert.equal(meta[TOP + '/ops/hm004/install.sh'].mode, 0o755);
    assert.equal(meta[TOP + '/ops/hm005/install.sh'].mode, 0o755);
    assert.equal(meta[TOP + '/ops/hm005/package.py'].mode, 0o755);
    assert.equal(meta[TOP + '/js/hm-account-client.js'].mode, 0o644);
  } finally { rmFixture(fixture); }
});

// ---------- CRLF in packed scripts ----------

test('buildArchive: CRLF in .sh is normalized to LF', () => {
  const fixture = mkFixture();
  try {
    fs.writeFileSync(path.join(fixture, 'ops/hm004/install.sh'), '#!/bin/bash\r\necho hi\r\n');
    const out = path.join(fixture, '..', 'hm-arch-crlf.tar.gz');
    archive.buildArchive(fixture, out);
    const entries = archive.parseTar(zlib.gunzipSync(fs.readFileSync(out)));
    const content = entries.get(TOP + '/ops/hm004/install.sh').data.toString('utf8');
    assert.ok(!content.includes('\r'));
    assert.equal(content, '#!/bin/bash\necho hi\n');
  } finally { rmFixture(fixture); }
});

// ---------- verifyArchive strictness ----------

test('verifyArchive: catches missing file', () => {
  const fixture = mkFixture();
  try {
    const out = path.join(fixture, '..', 'hm-arch-miss.tar.gz');
    archive.buildArchive(fixture, out);
    const entries = archive.parseTar(zlib.gunzipSync(fs.readFileSync(out)));
    const drop = TOP + '/js/hm-account-client.js';
    const kept = [];
    for (const [name, e] of entries) {
      if (name === drop) continue;
      if (e.type === '5') kept.push({ path: name.slice(TOP.length + 1), type: 'dir', mode: e.mode });
      else kept.push({ path: name.slice(TOP.length + 1), type: 'file', data: e.data, mode: e.mode });
    }
    fs.writeFileSync(out, zlib.gzipSync(archive.packTar(kept)));
    assert.throws(() => archive.verifyArchive(out), /Missing manifest file/);
  } finally { rmFixture(fixture); }
});

test('verifyArchive: catches unexpected extra file', () => {
  const fixture = mkFixture();
  try {
    const out = path.join(fixture, '..', 'hm-arch-extra.tar.gz');
    archive.buildArchive(fixture, out);
    const entries = archive.parseTar(zlib.gunzipSync(fs.readFileSync(out)));
    const kept = [];
    for (const [name, e] of entries) {
      if (e.type === '5') kept.push({ path: name.slice(TOP.length + 1), type: 'dir', mode: e.mode });
      else kept.push({ path: name.slice(TOP.length + 1), type: 'file', data: e.data, mode: e.mode });
    }
    kept.push({ path: 'extra.txt', type: 'file', data: Buffer.from('extra'), mode: 0o644 });
    fs.writeFileSync(out, zlib.gzipSync(archive.packTar(kept)));
    assert.throws(() => archive.verifyArchive(out), /Unexpected file/);
  } finally { rmFixture(fixture); }
});

test('verifyArchive: catches checksum mismatch', () => {
  const fixture = mkFixture();
  try {
    const out = path.join(fixture, '..', 'hm-arch-bad.tar.gz');
    archive.buildArchive(fixture, out);
    const entries = archive.parseTar(zlib.gunzipSync(fs.readFileSync(out)));
    const tampered = rebuildFromEntries(entries, { 'js/hm-account-client.js': Buffer.from('TAMPERED') });
    fs.writeFileSync(out, zlib.gzipSync(tampered));
    assert.throws(() => archive.verifyArchive(out), /Checksum mismatch/);
  } finally { rmFixture(fixture); }
});

// ---------- extractArchive verifies first ----------

test('extractArchive: refuses tampered archive, writes nothing', () => {
  const fixture = mkFixture();
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-extract-'));
  try {
    const out = path.join(fixture, '..', 'hm-arch-extract.tar.gz');
    archive.buildArchive(fixture, out);
    const entries = archive.parseTar(zlib.gunzipSync(fs.readFileSync(out)));
    const tampered = rebuildFromEntries(entries, { 'js/hm-account-client.js': Buffer.from('TAMPERED') });
    fs.writeFileSync(out, zlib.gzipSync(tampered));
    assert.throws(() => archive.extractArchive(out, dest), /Checksum mismatch/);
    assert.equal(fs.readdirSync(dest).length, 0, 'nothing should be extracted');
  } finally {
    rmFixture(fixture);
    fs.rmSync(dest, { recursive: true, force: true });
  }
});

// ---------- verifyResources ----------

test('verifyResources: fixture passes', () => {
  const fixture = mkFixture();
  try {
    const result = archive.verifyResources(fixture);
    assert.ok(result.art >= 100);
    assert.equal(result.requiredSpellArt, 6);
    assert.ok(result.css >= 1);
  } finally { rmFixture(fixture); }
});

// ---------- end-to-end round trip ----------

test('buildArchive + verifyArchive + extractArchive round-trip', () => {
  const fixture = mkFixture();
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-extract-'));
  try {
    const out = path.join(fixture, '..', 'hm-arch-rt.tar.gz');
    const build = archive.buildArchive(fixture, out);
    assert.ok(build.files > 0);
    const verify = archive.verifyArchive(out);
    assert.equal(verify.files, build.files - 2); // manifest.json excluded from manifest.files
    const count = archive.extractArchive(out, dest);
    assert.ok(count > 0);
    assert.ok(fs.existsSync(path.join(dest, 'ops/hm004/install.sh')));
    assert.ok(fs.existsSync(path.join(dest, 'js/art-files.js')));
    // Verify .sh extracted with LF
    const sh = fs.readFileSync(path.join(dest, 'ops/hm004/install.sh'), 'utf8');
    assert.ok(!sh.includes('\r'));
  } finally {
    rmFixture(fixture);
    fs.rmSync(dest, { recursive: true, force: true });
  }
});
