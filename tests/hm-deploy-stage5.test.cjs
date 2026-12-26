'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const hm004 = require('../ops/hm004/refresh.cjs');
const hm005 = require('../ops/hm005/refresh.cjs');

const repo = path.resolve(__dirname, '..');
const hm004Dir = path.join(repo, 'ops', 'hm004');
const hm005Dir = path.join(repo, 'ops', 'hm005');
const HM004_NAMES = fs.readdirSync(hm004Dir)
  .filter(name => /^hm-analytics-.*\.cjs$/.test(name)).sort();

function write(file, text = 'x') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
function read(file) { return fs.readFileSync(file, 'utf8'); }
function norm(file) { return String(file).replaceAll('\\', '/'); }

function makeHm004Fixture() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hm004-refresh-test-'));
  const analyticsDir = path.join(tmp, 'opt', 'hm-analytics', 'current');
  const accountsDir = path.join(analyticsDir, 'server', 'accounts');
  const adminTarget = path.join(analyticsDir, 'admin-analytics', 'admin.js');
  write(adminTarget, 'old admin');
  for (const name of HM004_NAMES) write(path.join(accountsDir, name), 'old ' + name);
  const syncTarget = path.join(tmp, 'usr', 'local', 'sbin', 'hm004-sync');
  write(syncTarget, 'old sync');
  const backupRoot = path.join(tmp, 'root');
  fs.mkdirSync(backupRoot, { recursive: true });
  const lock = path.join(tmp, 'run', 'hm004-refresh.lock');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  return {
    tmp, analyticsDir, accountsDir, adminTarget, syncTarget, backupRoot, lock,
    paths: { analyticsCurrent: analyticsDir, sync: syncTarget, lock },
    cleanup: () => fs.rmSync(tmp, { recursive: true, force: true })
  };
}
function hm004Context(ws, options = {}) {
  const calls = options.calls || [];
  let restarts = 0;
  const run = (cmd, args, opts = {}) => {
    calls.push({ cmd, args: [...args], cwd: opts.cwd });
    if (cmd === 'systemctl' && args[0] === 'is-active') {
      if (options.activeError) throw Error(options.activeError);
      return '';
    }
    if (cmd === 'systemctl' && args[0] === 'restart') {
      restarts++;
      if (options.restartFailures && restarts <= options.restartFailures) {
        throw Error('restart failed ' + restarts);
      }
      return '';
    }
    if (cmd === 'curl') {
      return typeof options.curlCode === 'function' ? options.curlCode() : (options.curlCode || '403');
    }
    throw Error('Unexpected command: ' + cmd + ' ' + args.join(' '));
  };
  return hm004.createContext({
    uid: options.uid ?? 0,
    paths: { ...ws.paths, ...(options.paths || {}) },
    backupRoot: ws.backupRoot,
    sourceDir: options.sourceDir || hm004Dir,
    run
  });
}
function assertHm004Old(ws) {
  assert.equal(read(ws.adminTarget), 'old admin');
  for (const name of HM004_NAMES) assert.equal(read(path.join(ws.accountsDir, name)), 'old ' + name);
  assert.equal(read(ws.syncTarget), 'old sync');
}

test('HM 004 refresh updates existing analytics, admin and sync files and can be rolled back', () => {
  const ws = makeHm004Fixture();
  try {
    const calls = [];
    const ctx = hm004Context(ws, { calls });
    const result = hm004.runRefresh(ctx);
    assert.match(path.basename(result.backup), /^hm004-refresh-[A-Za-z0-9]+$/);
    assert.equal(result.analyticsDir, fs.realpathSync(ws.analyticsDir));
    for (const name of HM004_NAMES) {
      assert.equal(read(path.join(ws.accountsDir, name)), read(path.join(hm004Dir, name)));
      assert.equal(read(path.join(result.backup, 'analytics', name)), 'old ' + name);
    }
    assert.equal(read(ws.adminTarget), read(path.join(hm004Dir, 'admin.js')));
    assert.equal(read(path.join(result.backup, 'admin.js')), 'old admin');
    assert.equal(read(ws.syncTarget), read(path.join(hm004Dir, 'sync.sh')));
    assert.equal(read(path.join(result.backup, 'sync.sh')), 'old sync');
    assert.equal(fs.existsSync(ws.lock), false);
    const manifest = JSON.parse(read(path.join(result.backup, 'manifest.json')));
    assert.equal(manifest.version, 1);
    assert.equal(manifest.analyticsDir, result.analyticsDir);
    assert.equal(manifest.sync.path, ws.syncTarget);
    assert.deepEqual(manifest.analytics.map(item => item.name), HM004_NAMES);
    assert.deepEqual(calls.map(call => call.cmd + ' ' + call.args[0]),
      ['systemctl is-active', 'systemctl restart', 'curl --retry']);
    assert.ok(calls[2].args.includes('-sS') && calls[2].args.includes('--retry-connrefused'));

    const rollbackCalls = [];
    const rolled = hm004.rollbackRefresh(hm004Context(ws, { calls: rollbackCalls }), result.backup);
    assert.deepEqual(rolled, { backup: result.backup });
    assertHm004Old(ws);
    assert.deepEqual(rollbackCalls.map(call => call.cmd + ' ' + call.args[0]), ['systemctl restart']);
    assert.equal(rollbackCalls[0].args[1], 'hm-analytics');
  } finally { ws.cleanup(); }
});

test('HM 004 refresh validates the existing target and reports failures without partial files', () => {
  const ws = makeHm004Fixture();
  try {
    assert.throws(() => hm004.runRefresh(hm004Context(ws, { uid: 1000 })), /Root required/);
    assert.throws(() => hm004.validateRefresh(hm004Context(ws, {
      sourceDir: path.join(ws.tmp, 'missing-source')
    })), /Source admin\.js missing/);
    fs.rmSync(path.join(ws.accountsDir, HM004_NAMES[0]));
    assert.throws(() => hm004.validateRefresh(hm004Context(ws)),
      /Installed analytics module missing/);
    write(path.join(ws.accountsDir, HM004_NAMES[0]), 'old ' + HM004_NAMES[0]);
    fs.rmSync(ws.adminTarget);
    assert.throws(() => hm004.validateRefresh(hm004Context(ws)), /Installed admin panel missing/);
    write(ws.adminTarget, 'old admin');
    fs.rmSync(ws.syncTarget);
    assert.throws(() => hm004.validateRefresh(hm004Context(ws)), /Installed HM 004 sync helper missing/);
    write(ws.syncTarget, 'old sync');

    const failCalls = [];
    assert.throws(() => hm004.runRefresh(hm004Context(ws, {
      calls: failCalls, curlCode: '500'
    })), /HM 004 refresh failed and was rolled back.*Expected 403 from admin analytics, got 500/);
    assertHm004Old(ws);
    assert.equal(failCalls.filter(call => call.cmd === 'systemctl' && call.args[0] === 'restart').length, 2);
    assert.equal(fs.existsSync(ws.lock), false);

    const restartCalls = [];
    assert.throws(() => hm004.runRefresh(hm004Context(ws, {
      calls: restartCalls, restartFailures: 2
    })), /HM 004 refresh failed: restart failed 1; Rollback incomplete.*restart hm-analytics/);
    assertHm004Old(ws);
    assert.equal(fs.existsSync(ws.lock), false);

    const before = fs.readdirSync(ws.backupRoot);
    assert.throws(() => hm004.runRefresh(hm004Context(ws, { activeError: 'inactive' })),
      /HM 004 refresh failed before changes: inactive/);
    assert.deepEqual(fs.readdirSync(ws.backupRoot), before);
    assertHm004Old(ws);
    assert.equal(fs.existsSync(ws.lock), false);

    fs.mkdirSync(ws.lock);
    assert.throws(() => hm004.runRefresh(hm004Context(ws)), /Another HM 004 refresh is running/);
    assert.equal(fs.existsSync(ws.lock), true);
    fs.rmdirSync(ws.lock);
  } finally { ws.cleanup(); }
});

test('HM 004 rollback validates its path, manifest and backup before touching files', () => {
  const ws = makeHm004Fixture();
  try {
    const result = hm004.runRefresh(hm004Context(ws));
    const calls = [];
    const ctx = options => hm004Context(ws, { calls, ...options });
    const manifest = JSON.parse(read(path.join(result.backup, 'manifest.json')));
    let counter = 0;
    function copyBackup(mutator) {
      const dest = path.join(ws.backupRoot, 'hm004-refresh-Bad' + (++counter));
      fs.cpSync(result.backup, dest, { recursive: true });
      if (mutator) {
        const data = JSON.parse(JSON.stringify(manifest));
        const next = mutator(data, dest);
        if (next !== false) fs.writeFileSync(path.join(dest, 'manifest.json'), JSON.stringify(data));
      }
      return dest;
    }
    assert.throws(() => hm004.rollbackRefresh(ctx({ uid: 1000 }), result.backup), /Root required/);
    assert.throws(() => hm004.rollbackRefresh(ctx(), path.join(ws.tmp, 'hm004-refresh-Other')),
      /Unexpected refresh backup path/);
    assert.throws(() => hm004.rollbackRefresh(ctx(),
      path.join(ws.backupRoot, 'hm004-refresh-bad-name')), /Unexpected refresh backup path/);
    const noManifest = path.join(ws.backupRoot, 'hm004-refresh-NoManifest');
    fs.mkdirSync(noManifest);
    assert.throws(() => hm004.rollbackRefresh(ctx(), noManifest), /manifest missing or unreadable/);
    assert.throws(() => hm004.rollbackRefresh(ctx(), copyBackup(data => {
      data.version = 2;
    })), /Invalid refresh manifest/);
    assert.throws(() => hm004.rollbackRefresh(ctx(), copyBackup(data => {
      data.sync.path = path.join(ws.tmp, 'other-sync');
    })), /Invalid refresh manifest/);
    assert.throws(() => hm004.rollbackRefresh(ctx(), copyBackup(data => {
      data.analytics.push({ name: '../escape.cjs', mode: 420 });
    })), /Invalid refresh manifest entry/);
    assert.throws(() => hm004.rollbackRefresh(ctx(), copyBackup((data, dest) => {
      fs.rmSync(path.join(dest, 'sync.sh'));
    })), /Missing refresh backup: sync\.sh/);
    assert.throws(() => hm004.rollbackRefresh(ctx(), copyBackup((data, dest) => {
      fs.rmSync(path.join(dest, 'analytics', HM004_NAMES[0]));
    })), /Missing analytics backup/);
    const otherAnalytics = path.join(ws.tmp, 'opt', 'hm-analytics', 'other');
    fs.mkdirSync(path.join(otherAnalytics, 'admin-analytics'), { recursive: true });
    fs.mkdirSync(path.join(otherAnalytics, 'server', 'accounts'), { recursive: true });
    assert.throws(() => hm004.rollbackRefresh(ctx({
      paths: { analyticsCurrent: otherAnalytics }
    }), result.backup), /HM analytics target changed since refresh/);
    assert.equal(calls.length, 0);
    assert.equal(read(ws.adminTarget), read(path.join(hm004Dir, 'admin.js')));
    for (const name of HM004_NAMES) {
      assert.equal(read(path.join(ws.accountsDir, name)), read(path.join(hm004Dir, name)));
    }
    assert.equal(read(ws.syncTarget), read(path.join(hm004Dir, 'sync.sh')));
  } finally { ws.cleanup(); }
});

function makeHm005Fixture() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hm005-refresh-test-'));
  const core = path.join(tmp, 'opt', 'hm005');
  write(path.join(core, 'server', 'accounts', 'hm-live.cjs'), 'old core live');
  write(path.join(core, 'old-extra.cjs'), 'old core extra');
  const analyticsDir = path.join(tmp, 'opt', 'hm-analytics', 'current');
  const accountsDir = path.join(analyticsDir, 'server', 'accounts');
  const adminTarget = path.join(analyticsDir, 'admin-analytics', 'admin.js');
  write(adminTarget, 'old admin');
  write(path.join(accountsDir, 'hm-analytics-http.cjs'), 'old http');
  write(path.join(accountsDir, 'hm-analytics-summary.cjs'), 'old summary');
  write(path.join(accountsDir, 'hm-analytics-store.cjs'), 'existing store');
  const dropin = path.join(tmp, 'etc', 'systemd', 'system', 'wip-hm-network.service.d', '005.conf');
  write(dropin, 'old dropin');
  const onlineDir = path.join(tmp, 'opt', 'site', 'online');
  write(path.join(onlineDir, 'campaign.js'), 'window.HMCampaignStorage={};window.old=1;');
  write(path.join(onlineDir, 'battle.js'), 'old battle');
  write(path.join(onlineDir, 'arena.html'), 'old arena');
  write(path.join(onlineDir, 'game.js'), 'old game');
  write(path.join(onlineDir, 'old-extra.js'), 'old online extra');
  const backupRoot = path.join(tmp, 'root');
  fs.mkdirSync(backupRoot, { recursive: true });
  const lock = path.join(tmp, 'run', 'hm005-refresh.lock');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const node = path.join(tmp, 'opt', 'wip-runtime', 'node24', 'bin', 'node');
  write(node, 'node');
  const packageDir = path.join(tmp, 'package');
  write(path.join(packageDir, 'core', 'server', 'accounts', 'hm-live.cjs'), 'new core live');
  write(path.join(packageDir, 'core', 'new-module.cjs'), 'new core file');
  write(path.join(packageDir, 'service.conf'), 'new dropin');
  write(path.join(packageDir, 'admin.js'), 'new admin');
  write(path.join(packageDir, 'hm-analytics-http.cjs'), 'new http');
  write(path.join(packageDir, 'hm-analytics-summary.cjs'), 'new summary');
  write(path.join(packageDir, 'online', 'arena.html'), 'new arena');
  write(path.join(packageDir, 'online', 'campaign.js'), 'window.HMCampaignStorage={};window.new=1;');
  write(path.join(packageDir, 'online', 'battle.js'), 'new battle');
  write(path.join(packageDir, 'online', 'hm-account-client.js'), 'new client');
  write(path.join(packageDir, 'online', 'hm-online-account.js'), 'new account ui');
  write(path.join(packageDir, 'online', 'css', 'app.css'), 'new css');
  const paths = {
    core, analyticsCurrent: analyticsDir, dropin, node,
    accountsNodeModules: path.join(tmp, 'opt', 'wip-accounts-1', 'node_modules'),
    lock
  };
  return {
    tmp, core, analyticsDir, accountsDir, adminTarget, dropin, onlineDir,
    backupRoot, lock, node, packageDir, paths,
    cleanup: () => fs.rmSync(tmp, { recursive: true, force: true })
  };
}
function hm005Context(ws, options = {}) {
  const calls = options.calls || [];
  let stops = 0, starts = 0;
  const run = (cmd, args, opts = {}) => {
    calls.push({ cmd, args: [...args], cwd: opts.cwd, input: opts.input });
    if (cmd === 'systemctl') {
      if (args[0] === 'is-active') {
        if (options.activeError) throw Error(options.activeError);
        return '';
      }
      if (args[0] === 'stop') {
        stops++;
        if (options.failStop && options.failStop(stops)) throw Error('stop failed ' + stops);
        return '';
      }
      if (args[0] === 'start') {
        starts++;
        if (options.failStart && options.failStart(starts)) throw Error('start failed ' + starts);
        return '';
      }
      if (args[0] === 'daemon-reload') {
        if (options.reloadError) throw Error(options.reloadError);
        return '';
      }
      throw Error('Unexpected systemctl: ' + args.join(' '));
    }
    if (cmd === 'chown' || cmd === 'chmod') return '';
    if (cmd === 'runuser') {
      if (args.includes('psql')) {
        if (options.psqlError) throw Error(options.psqlError);
        return '';
      }
      if (args.includes('hm_arena')) {
        if (options.requireError) throw Error(options.requireError);
        return '';
      }
      throw Error('Unexpected runuser: ' + args.join(' '));
    }
    if (cmd === 'curl') {
      const url = args.at(-1) || '';
      if (url.includes('/qa/hm/hero')) return options.heroCode || '401';
      if (url.includes('/qa/hm/campaign')) return options.campaignCode || '410';
      if (url.includes('/api/analytics/online')) return options.adminCode || '403';
      throw Error('Unexpected curl URL: ' + url);
    }
    throw Error('Unexpected command: ' + cmd + ' ' + args.join(' '));
  };
  return hm005.createContext({
    uid: options.uid ?? 0,
    paths: { ...ws.paths, ...(options.paths || {}) },
    onlineRoots: options.onlineRoots || [ws.tmp],
    backupRoot: ws.backupRoot,
    run
  });
}
function assertHm005Old(ws) {
  assert.equal(read(path.join(ws.core, 'server', 'accounts', 'hm-live.cjs')), 'old core live');
  assert.equal(read(path.join(ws.core, 'old-extra.cjs')), 'old core extra');
  assert.equal(fs.existsSync(path.join(ws.core, 'new-module.cjs')), false);
  assert.equal(read(path.join(ws.onlineDir, 'campaign.js')), 'window.HMCampaignStorage={};window.old=1;');
  assert.equal(read(path.join(ws.onlineDir, 'battle.js')), 'old battle');
  assert.equal(read(path.join(ws.onlineDir, 'arena.html')), 'old arena');
  assert.equal(read(path.join(ws.onlineDir, 'old-extra.js')), 'old online extra');
  assert.equal(fs.existsSync(path.join(ws.onlineDir, 'css')), false);
  assert.equal(read(ws.adminTarget), 'old admin');
  assert.equal(fs.existsSync(path.join(ws.analyticsDir, 'admin.js')), false);
  assert.equal(read(path.join(ws.accountsDir, 'hm-analytics-http.cjs')), 'old http');
  assert.equal(read(path.join(ws.accountsDir, 'hm-analytics-summary.cjs')), 'old summary');
  assert.equal(read(path.join(ws.accountsDir, 'hm-analytics-store.cjs')), 'existing store');
  assert.equal(read(ws.dropin), 'old dropin');
  assert.equal(fs.readdirSync(path.dirname(ws.core)).some(name => name.includes('.next-')), false);
  assert.equal(fs.readdirSync(path.dirname(ws.onlineDir)).some(name => name.includes('.next-')), false);
}

test('HM 005 refresh updates core, online, analytics and drop-in and can be rolled back', () => {
  const ws = makeHm005Fixture();
  try {
    const calls = [];
    const ctx = hm005Context(ws, { calls });
    const result = hm005.runRefresh(ctx, { packageDir: ws.packageDir, onlineDir: ws.onlineDir });
    assert.match(path.basename(result.backup), /^hm005-refresh-[A-Za-z0-9]+$/);
    assert.equal(result.onlineDir, fs.realpathSync(ws.onlineDir));
    assert.equal(result.analyticsDir, fs.realpathSync(ws.analyticsDir));
    assert.equal(read(path.join(ws.core, 'server', 'accounts', 'hm-live.cjs')), 'new core live');
    assert.equal(read(path.join(ws.core, 'new-module.cjs')), 'new core file');
    assert.equal(fs.existsSync(path.join(ws.core, 'old-extra.cjs')), false);
    assert.equal(read(path.join(result.backup, 'core-old', 'server', 'accounts', 'hm-live.cjs')), 'old core live');
    assert.equal(read(path.join(result.backup, 'core-old', 'old-extra.cjs')), 'old core extra');
    assert.equal(read(path.join(ws.onlineDir, 'campaign.js')), 'window.HMCampaignStorage={};window.new=1;');
    assert.equal(read(path.join(ws.onlineDir, 'battle.js')), 'new battle');
    assert.equal(read(path.join(ws.onlineDir, 'arena.html')), 'new arena');
    assert.equal(read(path.join(ws.onlineDir, 'old-extra.js')), 'old online extra');
    assert.equal(read(path.join(ws.onlineDir, 'css', 'app.css')), 'new css');
    assert.equal(read(path.join(result.backup, 'online-old', 'campaign.js')), 'window.HMCampaignStorage={};window.old=1;');
    assert.equal(read(path.join(result.backup, 'online-old', 'old-extra.js')), 'old online extra');
    assert.equal(read(ws.adminTarget), 'new admin');
    assert.equal(fs.existsSync(path.join(ws.analyticsDir, 'admin.js')), false);
    assert.equal(read(path.join(ws.accountsDir, 'hm-analytics-http.cjs')), 'new http');
    assert.equal(read(path.join(ws.accountsDir, 'hm-analytics-summary.cjs')), 'new summary');
    assert.equal(read(path.join(ws.accountsDir, 'hm-analytics-store.cjs')), 'existing store');
    assert.equal(read(ws.dropin), 'new dropin');
    assert.equal(read(path.join(result.backup, 'admin.js')), 'old admin');
    assert.equal(read(path.join(result.backup, '005.conf')), 'old dropin');
    assert.equal(read(path.join(result.backup, 'analytics', 'hm-analytics-http.cjs')), 'old http');
    assert.equal(fs.existsSync(path.join(result.backup, 'analytics', 'hm-analytics-store.cjs')), false);
    assert.equal(fs.existsSync(ws.lock), false);

    const manifest = JSON.parse(read(path.join(result.backup, 'manifest.json')));
    assert.equal(manifest.version, 1);
    assert.equal(manifest.core, ws.core);
    assert.equal(manifest.onlineDir, fs.realpathSync(ws.onlineDir));
    assert.equal(manifest.analyticsDir, result.analyticsDir);
    assert.equal(manifest.dropin, ws.dropin);
    assert.deepEqual(manifest.analytics.map(item => item.name),
      ['hm-analytics-http.cjs', 'hm-analytics-summary.cjs']);
    assert.ok(manifest.analytics.every(item => typeof item.mode === 'number'));
    assert.equal(typeof manifest.adminMode, 'number');
    assert.equal(typeof manifest.dropinMode, 'number');

    const index = predicate => calls.findIndex(predicate);
    const psqlIndex = index(call => call.cmd === 'runuser' && call.args.includes('psql'));
    const stopIndex = index(call => call.cmd === 'systemctl' && call.args[0] === 'stop');
    const startIndex = index(call => call.cmd === 'systemctl' && call.args[0] === 'start');
    const requireIndex = index(call => call.cmd === 'runuser' && call.args.includes('hm_arena'));
    const firstCurl = index(call => call.cmd === 'curl');
    assert.ok(psqlIndex >= 0 && psqlIndex < stopIndex && stopIndex < startIndex
      && startIndex < requireIndex && requireIndex < firstCurl);
    assert.equal(calls.filter(call => call.cmd === 'systemctl' && call.args[0] === 'is-active').length, 3);
    const psql = calls[psqlIndex];
    assert.deepEqual(psql.args, ['-u', 'postgres', '--', 'psql', '-Xq', '-v', 'ON_ERROR_STOP=1',
      '-1', '-f', '-', 'wip_hm']);
    assert.ok(psql.input.includes("current_database()<>'wip_hm'"));
    assert.ok(psql.input.includes('hm_arena.online_peak'));
    const requireCall = calls[requireIndex];
    assert.deepEqual(requireCall.args, ['-u', 'hm_arena', '--', 'env',
      'NODE_PATH=' + ws.paths.accountsNodeModules, ws.paths.node, '-e',
      "require('./server/accounts/hm-live.cjs')"]);
    assert.equal(requireCall.cwd, ws.core);
    const curls = calls.filter(call => call.cmd === 'curl');
    assert.equal(curls.length, 3);
    assert.ok(curls[0].args.at(-1).endsWith('/qa/hm/hero'));
    assert.ok(curls[1].args.at(-1).endsWith('/qa/hm/campaign'));
    assert.ok(curls[2].args.at(-1).endsWith('/api/analytics/online'));

    const rollbackCalls = [];
    const rolled = hm005.rollbackRefresh(hm005Context(ws, { calls: rollbackCalls }), result.backup);
    assert.deepEqual(rolled, { backup: result.backup });
    assertHm005Old(ws);
    assert.deepEqual(rollbackCalls.map(call => call.cmd + ' ' + call.args[0]),
      ['systemctl stop', 'systemctl daemon-reload', 'systemctl start']);
    assert.deepEqual(rollbackCalls[0].args.slice(1), ['wip-hm-network', 'hm-analytics']);
    assert.equal(fs.existsSync(ws.lock), false);
  } finally { ws.cleanup(); }
});

test('HM 005 refresh validation, lock and failures keep files safe', () => {
  const ws = makeHm005Fixture();
  try {
    const validate = ctx => hm005.validateRefresh(ctx, ws.packageDir, ws.onlineDir);
    assert.throws(() => validate(hm005Context(ws, { uid: 1000 })), /Root required/);
    assert.throws(() => validate(hm005Context(ws, { onlineRoots: [path.join(ws.tmp, 'other')] })),
      /Unexpected \/online\/ path/);
    assert.throws(() => hm005.validateRefresh(hm005Context(ws), ws.packageDir,
      path.join(ws.tmp, 'missing-online')), /Online directory not found/);
    fs.rmSync(path.join(ws.packageDir, 'service.conf'));
    assert.throws(() => validate(hm005Context(ws)), /Missing package file: service\.conf/);
    write(path.join(ws.packageDir, 'service.conf'), 'new dropin');
    fs.rmSync(path.join(ws.onlineDir, 'battle.js'));
    assert.throws(() => validate(hm005Context(ws)), /Missing \/online\/ file: battle\.js/);
    write(path.join(ws.onlineDir, 'battle.js'), 'old battle');
    fs.rmSync(path.join(ws.core, 'server', 'accounts', 'hm-live.cjs'));
    assert.throws(() => validate(hm005Context(ws)), /HM 005 core entrypoint missing/);
    write(path.join(ws.core, 'server', 'accounts', 'hm-live.cjs'), 'old core live');
    fs.rmSync(ws.dropin);
    assert.throws(() => validate(hm005Context(ws)), /HM 005 service drop-in missing/);
    write(ws.dropin, 'old dropin');
    fs.rmSync(ws.adminTarget);
    assert.throws(() => validate(hm005Context(ws)), /Installed admin panel missing/);
    write(ws.adminTarget, 'old admin');
    write(path.join(ws.packageDir, 'hm-analytics-extra.cjs'), 'new extra');
    assert.throws(() => validate(hm005Context(ws)), /Installed analytics file missing: .*hm-analytics-extra\.cjs/);
    fs.rmSync(path.join(ws.packageDir, 'hm-analytics-extra.cjs'));
    let linked = true;
    try {
      fs.symlinkSync(path.join(ws.tmp, 'outside-target'),
        path.join(ws.onlineDir, 'unexpected-link'), 'file');
    } catch { linked = false; }
    if (linked) {
      assert.throws(() => validate(hm005Context(ws)), /Unexpected symlink in \/online\//);
      fs.rmSync(path.join(ws.onlineDir, 'unexpected-link'));
    }

    fs.mkdirSync(ws.lock);
    assert.throws(() => hm005.runRefresh(hm005Context(ws), {
      packageDir: ws.packageDir, onlineDir: ws.onlineDir
    }), /Another HM 005 refresh is running/);
    assert.equal(fs.existsSync(ws.lock), true);
    fs.rmdirSync(ws.lock);

    const verifyCalls = [];
    assert.throws(() => hm005.runRefresh(hm005Context(ws, {
      calls: verifyCalls, heroCode: '500'
    }), { packageDir: ws.packageDir, onlineDir: ws.onlineDir }),
    /HM 005 refresh failed and was rolled back.*Expected 401 from \/qa\/hm\/hero, got 500/);
    assertHm005Old(ws);
    assert.equal(fs.existsSync(ws.lock), false);
    assert.equal(verifyCalls.some(call => call.cmd === 'runuser' && call.args.includes('hm_arena')), true);

    const before = fs.readdirSync(ws.backupRoot);
    assert.throws(() => hm005.runRefresh(hm005Context(ws, { psqlError: 'psql failed' }), {
      packageDir: ws.packageDir, onlineDir: ws.onlineDir
    }), /HM 005 refresh failed before changes: psql failed/);
    assert.deepEqual(fs.readdirSync(ws.backupRoot), before);
    assertHm005Old(ws);
    assert.equal(fs.existsSync(ws.lock), false);

    const rollbackErrorCalls = [];
    assert.throws(() => hm005.runRefresh(hm005Context(ws, {
      calls: rollbackErrorCalls,
      failStart: n => n === 1,
      failStop: n => n === 2
    }), { packageDir: ws.packageDir, onlineDir: ws.onlineDir }),
    /HM 005 refresh failed: start failed 1; Rollback incomplete.*stop services: stop failed 2/);
    assertHm005Old(ws);
    assert.equal(fs.existsSync(ws.lock), false);
  } finally { ws.cleanup(); }
});

test('HM 005 rollback validates its path, manifest and backup before touching files', () => {
  const ws = makeHm005Fixture();
  try {
    const result = hm005.runRefresh(hm005Context(ws), {
      packageDir: ws.packageDir, onlineDir: ws.onlineDir
    });
    const calls = [];
    const ctx = options => hm005Context(ws, { calls, ...options });
    const manifest = JSON.parse(read(path.join(result.backup, 'manifest.json')));
    let counter = 0;
    function copyBackup(mutator) {
      const dest = path.join(ws.backupRoot, 'hm005-refresh-Bad' + (++counter));
      fs.cpSync(result.backup, dest, { recursive: true });
      if (mutator) {
        const data = JSON.parse(JSON.stringify(manifest));
        const next = mutator(data, dest);
        if (next !== false) fs.writeFileSync(path.join(dest, 'manifest.json'), JSON.stringify(data));
      }
      return dest;
    }
    assert.throws(() => hm005.rollbackRefresh(ctx({ uid: 1000 }), result.backup), /Root required/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), path.join(ws.tmp, 'hm005-refresh-Other')),
      /Unexpected refresh backup path/);
    assert.throws(() => hm005.rollbackRefresh(ctx(),
      path.join(ws.backupRoot, 'hm005-refresh-bad-name')), /Unexpected refresh backup path/);
    const noManifest = path.join(ws.backupRoot, 'hm005-refresh-NoManifest');
    fs.mkdirSync(noManifest);
    assert.throws(() => hm005.rollbackRefresh(ctx(), noManifest), /manifest missing or unreadable/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup(data => {
      data.version = 2;
    })), /Invalid refresh manifest/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup(data => {
      data.core = path.join(ws.tmp, 'other-core');
    })), /Refresh target changed since backup/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup(data => {
      data.dropin = path.join(ws.tmp, 'other-dropin');
    })), /Refresh target changed since backup/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup(data => {
      data.onlineDir = path.join(path.dirname(ws.tmp), 'outside-online');
    })), /Invalid online target in refresh manifest/);
    const otherAnalytics = path.join(ws.tmp, 'other-analytics');
    fs.mkdirSync(otherAnalytics, { recursive: true });
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup(data => {
      data.analyticsDir = otherAnalytics;
    })), /HM analytics target changed since refresh/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup(data => {
      data.analytics.push({ name: '../escape.cjs', mode: 420 });
    })), /Invalid refresh manifest entry/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup(data => {
      data.adminMode = -1;
    })), /Invalid refresh manifest/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup(data => {
      data.analytics[0].mode = '420';
    })), /Invalid refresh manifest entry/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup((data, dest) => {
      fs.rmSync(path.join(dest, 'analytics', 'hm-analytics-http.cjs'));
    })), /Missing analytics backup: hm-analytics-http\.cjs/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup((data, dest) => {
      fs.rmSync(path.join(dest, 'admin.js'));
    })), /Missing refresh backup: admin\.js/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup((data, dest) => {
      fs.rmSync(path.join(dest, '005.conf'));
    })), /Missing refresh backup: 005\.conf/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup((data, dest) => {
      fs.rmSync(path.join(dest, 'core-old'), { recursive: true, force: true });
    })), /Missing refresh backup: core-old/);
    assert.throws(() => hm005.rollbackRefresh(ctx(), copyBackup((data, dest) => {
      fs.rmSync(path.join(dest, 'online-old'), { recursive: true, force: true });
    })), /Missing refresh backup: online-old/);
    assert.equal(calls.length, 0);
    assert.equal(read(path.join(ws.core, 'server', 'accounts', 'hm-live.cjs')), 'new core live');
    assert.equal(read(ws.adminTarget), 'new admin');
  } finally { ws.cleanup(); }
});

test('refresh SQL is guarded and additive and reuses existing analytics modules', () => {
  const sql = hm005.refreshSql();
  assert.ok(sql.includes("current_database()<>'wip_hm'"));
  assert.ok(sql.includes('to_regclass(\'hm_analytics.latest\')'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS hm_arena.online_peak'));
  assert.ok(sql.includes('ADD COLUMN IF NOT EXISTS'));
  assert.ok(sql.includes('CREATE OR REPLACE VIEW hm_arena.online'));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION hm_arena.touch'));
  assert.ok(sql.includes('ON CONFLICT'));
  for (const forbidden of [/DROP\s+TABLE/i, /DROP\s+SCHEMA/i, /TRUNCATE/i,
    /DELETE\s+FROM\s+hm_analytics/i, /DELETE\s+FROM\s+cloud_v1/i, /UPDATE\s+cloud_v1/i]) {
    assert.equal(forbidden.test(sql), false, 'unexpected destructive SQL: ' + forbidden);
  }
  assert.ok(fs.existsSync(path.join(hm004Dir, 'hm-analytics-store.cjs')));
  assert.ok(fs.existsSync(path.join(hm004Dir, 'hm-analytics-detail.cjs')));
  assert.ok(fs.existsSync(path.join(repo, 'server', 'accounts', 'hm-analytics-admin.cjs')));
  const packageAnalytics = fs.readdirSync(hm005Dir)
    .filter(name => /^hm-analytics-.*\.cjs$/.test(name)).sort();
  assert.deepEqual(packageAnalytics, ['hm-analytics-http.cjs', 'hm-analytics-summary.cjs']);
  for (const name of ['hm-analytics-store.cjs', 'hm-analytics-detail.cjs', 'hm-analytics-admin.cjs']) {
    assert.equal(fs.existsSync(path.join(hm005Dir, name)), false,
      'HM 005 must not duplicate ' + name);
  }
});
