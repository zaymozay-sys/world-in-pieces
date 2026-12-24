'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const deployer = require('../ops/hm-deploy-3.0.2.cjs');
const accounts = require('../ops/online-accounts-install.cjs');

const PACKAGE_FILES = [
  'install.sh', 'rollback.sh', 'online/arena.html',
  'online/hm-account-client.js', 'online/hm-online-account.js',
  'core/server/accounts/hm-live.cjs'
];

function write(file, text = 'x') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
function makeWorkspace() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hm-deploy-test-'));
  const onlineDir = path.join(tmp, 'online');
  write(path.join(onlineDir, 'campaign.js'), 'window.HMCampaignStorage={};');
  write(path.join(onlineDir, 'battle.js'), 'battle');
  write(path.join(onlineDir, 'arena.html'), 'arena');
  write(path.join(onlineDir, 'game.js'), 'game');
  const paths = {
    node: path.join(tmp, 'runtime', 'node'),
    accountsApp: path.join(tmp, 'wip-accounts-1'),
    hm005Dir: path.join(tmp, 'hm005'),
    hm004Conf: path.join(tmp, 'systemd', '004.conf'),
    hm004Sync: path.join(tmp, 'sbin', 'hm004-sync'),
    hm004Timer: path.join(tmp, 'systemd', 'hm004-sync.timer'),
    hm004Service: path.join(tmp, 'systemd', 'hm004-sync.service'),
    hm005Conf: path.join(tmp, 'systemd', '005.conf'),
    hmAnalyticsCurrent: path.join(tmp, 'hm-analytics-current')
  };
  write(paths.node, 'node');
  write(paths.hmAnalyticsCurrent, 'current');
  return { tmp, onlineDir, paths, cleanup: () => fs.rmSync(tmp, { recursive: true, force: true }) };
}
function mark004(ws) {
  for (const key of ['hm004Conf', 'hm004Sync', 'hm004Timer', 'hm004Service']) write(ws.paths[key], 'marker');
}
function mark005(ws) {
  fs.mkdirSync(ws.paths.hm005Dir, { recursive: true });
  write(ws.paths.hm005Conf, 'marker');
}
function context(ws, overrides = {}) {
  return deployer.createContext({
    uid: 0,
    paths: ws.paths,
    onlineRoots: [ws.tmp],
    ...overrides
  });
}
function norm(file) { return String(file).replaceAll('\\', '/'); }
function fakeBuild(log) {
  return out => {
    log.push(out);
    for (const rel of PACKAGE_FILES) write(path.join(out, rel), rel);
  };
}
function routeRunner(log, routes) {
  return (cmd, args, options = {}) => {
    log.push({ cmd, args: [...args], cwd: options.cwd });
    for (const route of routes) {
      if (route.match(cmd, args)) {
        if (route.error) throw Error(route.error);
        return route.result;
      }
    }
    throw Error('Unexpected command: ' + cmd + ' ' + args.join(' '));
  };
}
const isHm004Install = (cmd, args) => cmd === 'bash' && norm(args[0]).endsWith('/ops/hm004/install.sh');
const isPackageInstall = (cmd, args) => cmd === 'bash' && norm(args[0]).endsWith('/install.sh')
  && !norm(args[0]).endsWith('/ops/hm004/install.sh');
const isHm004Rollback = (cmd, args) => cmd === 'bash' && /^\/root\/hm004\.[A-Za-z0-9]{8}\/rollback\.sh$/.test(norm(args[0]));
const isHm005Rollback = (cmd, args) => cmd === 'bash' && /^\/root\/hm005\.[A-Za-z0-9]{8}\/rollback\.sh$/.test(norm(args[0]));
const isAccountsInstall = (cmd, args) => norm(args[0]).endsWith('/ops/online-accounts-install.cjs')
  && !args.includes('--rollback');
const isAccountsRollback = (cmd, args) => norm(args[0]).endsWith('/ops/online-accounts-install.cjs')
  && args.includes('--rollback');
const rollbackRoutes = [
  { match: isHm004Install, result: 'HM-ADMIN-PATCH-004 установлен. Откат: bash /root/hm004.ABCDEFGH/rollback.sh' },
  { match: isPackageInstall, result: 'HM 005 установлен. Откат: bash /root/hm005.HGFEDCBA/rollback.sh' },
  { match: isAccountsInstall, result: 'ONLINE ACCOUNTS OK /online\nONLINE ACCOUNTS BACKUP /root/online-accounts-Ab12Cd' },
  { match: isHm004Rollback, result: '004 rolled back' },
  { match: isHm005Rollback, result: '005 rolled back' },
  { match: isAccountsRollback, result: 'accounts rolled back' }
];

test('cumulative deploy locates and validates the existing /online/ directory', () => {
  const ws = makeWorkspace();
  try {
    const ctx = context(ws);
    assert.equal(deployer.locateOnline(ctx, ws.onlineDir), fs.realpathSync(ws.onlineDir));
    assert.equal(deployer.locateOnline(ctx, null), fs.realpathSync(ws.onlineDir));
    assert.throws(() => deployer.locateOnline(context(ws, { onlineRoots: [path.join(ws.tmp, 'other')] }), ws.onlineDir),
      /Unexpected \/online\/ path/);
    fs.rmSync(path.join(ws.onlineDir, 'battle.js'));
    assert.throws(() => deployer.locateOnline(ctx, ws.onlineDir), /Missing \/online\/ file: battle\.js/);
    write(path.join(ws.onlineDir, 'battle.js'), 'battle');
    write(path.join(ws.onlineDir, 'campaign.js'), 'other storage');
    assert.throws(() => deployer.locateOnline(ctx, ws.onlineDir), /Not an HM online directory/);
    write(path.join(ws.onlineDir, 'campaign.js'), 'window.HMCampaignStorage={};');
    const second = path.join(ws.tmp, 'second-online');
    for (const [name, content] of Object.entries({
      'campaign.js': 'window.HMCampaignStorage={};', 'battle.js': 'b', 'arena.html': 'a', 'game.js': 'g'
    })) write(path.join(second, name), content);
    assert.throws(() => deployer.locateOnline(ctx, null), /found 2/);
    fs.rmSync(second, { recursive: true, force: true });
    assert.equal(deployer.locateOnline(ctx, null), fs.realpathSync(ws.onlineDir));
  } finally { ws.cleanup(); }
});

test('cumulative deploy detects installed stages and refuses partial markers', () => {
  const ws = makeWorkspace();
  try {
    const ctx = context(ws);
    assert.deepEqual(deployer.detectState(ctx), { hm004: false, hm005: false, accountsInstalled: false });
    assert.deepEqual(deployer.planSteps(deployer.detectState(ctx)), ['hm004', 'hm005', 'accounts']);
    write(ws.paths.hm004Conf, 'partial');
    assert.throws(() => deployer.detectState(ctx), /Incomplete HM 004 installation markers/);
    fs.rmSync(ws.paths.hm004Conf);
    fs.mkdirSync(ws.paths.hm005Dir, { recursive: true });
    assert.throws(() => deployer.detectState(ctx), /Incomplete HM 005 installation markers/);
    fs.rmSync(ws.paths.hm005Dir, { recursive: true });
    mark005(ws);
    assert.throws(() => deployer.detectState(ctx), /without HM 004/);
    mark004(ws);
    assert.deepEqual(deployer.detectState(ctx), { hm004: true, hm005: true, accountsInstalled: false });
    assert.deepEqual(deployer.planSteps(deployer.detectState(ctx)), ['accounts']);
    fs.mkdirSync(ws.paths.accountsApp, { recursive: true });
    assert.throws(() => deployer.detectState(ctx), /without installed marker/);
    write(path.join(ws.paths.accountsApp, 'installed'));
    assert.deepEqual(deployer.detectState(ctx), { hm004: true, hm005: true, accountsInstalled: true });
    mark004(ws);
    assert.deepEqual(deployer.detectState(ctx), { hm004: true, hm005: true, accountsInstalled: true });
  } finally { ws.cleanup(); }
});

test('cumulative deploy preflight and check mode never mutate the server', () => {
  const ws = makeWorkspace();
  try {
    let touched = false;
    const ctx = context(ws, {
      runCommand: () => { touched = true; throw Error('must not run'); },
      buildPackage: () => { touched = true; throw Error('must not build'); },
      verify: () => { touched = true; throw Error('must not verify'); }
    });
    const result = deployer.deploy(ctx, { onlineDirArg: ws.onlineDir, checkOnly: true });
    assert.deepEqual(result.steps, ['hm004', 'hm005', 'accounts']);
    assert.equal(result.onlineDir, fs.realpathSync(ws.onlineDir));
    assert.equal(touched, false);
    const state = deployer.detectState(ctx);
    assert.throws(() => deployer.validatePreflight(context(ws, { uid: 1000 }), ws.onlineDir, state), /Root required/);
    fs.rmSync(ws.paths.node);
    assert.throws(() => deployer.validatePreflight(context(ws), ws.onlineDir, state), /Node runtime missing/);
    write(ws.paths.node, 'node');
    fs.rmSync(ws.paths.hmAnalyticsCurrent, { recursive: true, force: true });
    assert.throws(() => deployer.validatePreflight(context(ws), ws.onlineDir, state), /003A target is missing/);
    write(ws.paths.hmAnalyticsCurrent, 'current');
    const missingRepo = context(ws, { repo: path.join(ws.tmp, 'empty-repo') });
    assert.throws(() => deployer.validatePreflight(missingRepo, ws.onlineDir, state), /Missing deployment source/);
  } finally { ws.cleanup(); }
});

test('cumulative deploy runs 004, package build, 005 and accounts in order on a fresh target', () => {
  const ws = makeWorkspace();
  try {
    const calls = [];
    const log = [];
    let built = null, verified = null;
    const ctx = context(ws, {
      buildPackage: out => { built = out; fakeBuild(log)(out); },
      runCommand: routeRunner(calls, [
        { match: isHm004Install, result: 'HM-ADMIN-PATCH-004 установлен. Откат: bash /root/hm004.ABCDEFGH/rollback.sh' },
        { match: isPackageInstall, result: 'HM 005 установлен. Откат: bash /root/hm005.HGFEDCBA/rollback.sh' },
        { match: isAccountsInstall, result: 'ONLINE ACCOUNTS OK /online\nONLINE ACCOUNTS BACKUP /root/online-accounts-Ab12Cd' }
      ]),
      verify: info => { verified = info; }
    });
    const result = deployer.deploy(ctx, { onlineDirArg: ws.onlineDir });
    assert.deepEqual(result.steps, ['hm004', 'hm005', 'accounts']);
    assert.equal(calls.length, 3);
    assert.equal(isHm004Install(calls[0].cmd, calls[0].args), true);
    assert.equal(norm(calls[0].cwd), norm(path.join(deployer.createContext().repo, 'ops', 'hm004')));
    assert.equal(calls[1].args[0], path.join(built, 'install.sh'));
    assert.equal(calls[1].args[1], fs.realpathSync(ws.onlineDir));
    assert.equal(calls[1].cwd, built);
    assert.equal(calls[2].args[0], path.join(deployer.createContext().repo, 'ops', 'online-accounts-install.cjs'));
    assert.equal(calls[2].args[1], fs.realpathSync(ws.onlineDir));
    assert.deepEqual(verified.steps, ['hm004', 'hm005', 'accounts']);
    assert.equal(fs.existsSync(path.dirname(built)), false, 'package temp directory is cleaned');
  } finally { ws.cleanup(); }
});

test('cumulative deploy resumes an existing 004 or updates only accounts when 005 is present', () => {
  const ws = makeWorkspace();
  try {
    mark004(ws);
    let calls = [];
    let built = 0;
    const ctx = context(ws, {
      buildPackage: out => { built++; fakeBuild([])(out); },
      runCommand: routeRunner(calls, [
        { match: isPackageInstall, result: 'bash /root/hm005.12345678/rollback.sh' },
        { match: isAccountsInstall, result: 'ONLINE ACCOUNTS BACKUP /root/online-accounts-Resume1' }
      ]),
      verify: () => {}
    });
    let result = deployer.deploy(ctx, { onlineDirArg: ws.onlineDir });
    assert.deepEqual(result.steps, ['hm005', 'accounts']);
    assert.equal(built, 1);
    assert.equal(calls.some(call => isHm004Install(call.cmd, call.args)), false);
    mark005(ws);
    write(path.join(ws.paths.accountsApp, 'installed'));
    calls = [];
    built = 0;
    const updateCtx = context(ws, {
      buildPackage: () => { built++; throw Error('must not rebuild'); },
      runCommand: routeRunner(calls, [
        { match: isAccountsInstall, result: 'ONLINE ACCOUNTS BACKUP /root/online-accounts-Existing1' }
      ]),
      verify: () => {}
    });
    result = deployer.deploy(updateCtx, { onlineDirArg: ws.onlineDir });
    assert.deepEqual(result.steps, ['accounts']);
    assert.equal(built, 0);
    assert.equal(calls.length, 1);
    assert.equal(isAccountsInstall(calls[0].cmd, calls[0].args), true);
  } finally { ws.cleanup(); }
});

test('cumulative deploy rolls back completed stages in reverse order after failure or failed verification', () => {
  const ws = makeWorkspace();
  try {
    let calls = [];
    let built = null;
    const common = {
      buildPackage: out => { built = out; fakeBuild([])(out); },
      verify: () => {}
    };
    const ok004 = rollbackRoutes[0];
    const ok005 = rollbackRoutes[1];
    const okAccounts = rollbackRoutes[2];
    const failInstall = { match: isPackageInstall, error: 'HM 005 install failed on line 42' };

    const fail005 = context(ws, {
      ...common,
      runCommand: routeRunner(calls, [ok004, failInstall, ...rollbackRoutes.slice(3)])
    });
    assert.throws(() => deployer.deploy(fail005, { onlineDirArg: ws.onlineDir }),
      /HM 005 install failed.*rolled back: hm004/);
    assert.equal(calls.length, 3);
    assert.equal(norm(calls[2].args[0]), '/root/hm004.ABCDEFGH/rollback.sh');
    assert.equal(calls[2].cwd, '/');
    assert.equal(built !== null, true);

    calls = [];
    const failVerify = context(ws, {
      ...common,
      runCommand: routeRunner(calls, [
        ok004, ok005, okAccounts, ...rollbackRoutes.slice(3)
      ]),
      verify: () => { throw Error('final HTTPS check failed'); }
    });
    assert.throws(() => deployer.deploy(failVerify, { onlineDirArg: ws.onlineDir }),
      /final HTTPS check failed.*rolled back: accounts, hm005, hm004/);
    assert.equal(calls.length, 6);
    assert.equal(isAccountsRollback(calls[3].cmd, calls[3].args), true);
    assert.equal(calls[3].args.at(-2), '--rollback');
    assert.equal(calls[3].args.at(-1), '/root/online-accounts-Ab12Cd');
    assert.equal(norm(calls[4].args[0]), '/root/hm005.HGFEDCBA/rollback.sh');
    assert.equal(norm(calls[5].args[0]), '/root/hm004.ABCDEFGH/rollback.sh');

    calls = [];
    const rollbackFail = context(ws, {
      ...common,
      runCommand: routeRunner(calls, [
        ok004, ok005, okAccounts, rollbackRoutes[3], rollbackRoutes[5],
        { match: isHm005Rollback, error: 'rollback 005 failed' }
      ]),
      verify: () => { throw Error('final HTTPS check failed'); }
    });
    assert.throws(() => deployer.deploy(rollbackFail, { onlineDirArg: ws.onlineDir }),
      /final HTTPS check failed.*rollback errors: hm005: rollback 005 failed/);
    assert.equal(norm(calls.at(-1).args[0]), '/root/hm004.ABCDEFGH/rollback.sh',
      '004 rollback still runs after 005 rollback failure');
  } finally { ws.cleanup(); }
});

test('cumulative deploy rejects missing rollback/backup paths instead of reporting success', () => {
  const ws = makeWorkspace();
  try {
    let calls = [];
    let built = 0;
    const ctx = context(ws, {
      buildPackage: out => { built++; fakeBuild([])(out); },
      runCommand: routeRunner(calls, [
        { match: isHm004Install, result: 'installed without backup path' }
      ]),
      verify: () => {}
    });
    assert.throws(() => deployer.deploy(ctx, { onlineDirArg: ws.onlineDir }),
      /Cannot determine hm004 rollback script/);
    mark004(ws);
    calls = [];
    built = 0;
    const missingBackup = context(ws, {
      buildPackage: out => { built++; fakeBuild([])(out); },
      runCommand: routeRunner(calls, [
        rollbackRoutes[1], rollbackRoutes[4],
        { match: isAccountsInstall, result: 'ONLINE ACCOUNTS OK /online\nONLINE ACCOUNTS BACKUP /tmp/online-accounts-bad' },
        rollbackRoutes[5]
      ]),
      verify: () => {}
    });
    assert.throws(() => deployer.deploy(missingBackup, { onlineDirArg: ws.onlineDir }),
      /Unexpected accounts backup path/);
    assert.equal(calls.length, 3);
    assert.equal(isAccountsInstall(calls[1].cmd, calls[1].args), true);
    assert.equal(isAccountsRollback(calls.at(-1).cmd, calls.at(-1).args), false,
      'accounts rollback is not attempted without a valid reported backup');
    assert.equal(norm(calls.at(-1).args[0]), '/root/hm005.HGFEDCBA/rollback.sh');
    assert.equal(norm(calls[0].args[0]).endsWith('/install.sh'), true);
  } finally { ws.cleanup(); }
});

test('accounts backup manifest restores updated files, nginx, units and removes fresh installs', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'accounts-manifest-test-'));
  try {
    const backup = path.join(tmp, 'online-accounts-Ab12Cd');
    const saved = path.join(backup, 'saved');
    const targetDir = path.join(tmp, 'target');
    const api = path.join(targetDir, 'api.cjs');
    const extra = path.join(targetDir, 'new.cjs');
    const nginx = path.join(tmp, 'nginx.conf');
    write(path.join(saved, 'api.cjs'), 'old api');
    write(path.join(saved, 'nginx.conf'), 'old nginx');
    write(api, 'new api');
    write(extra, 'new file');
    write(nginx, 'new nginx');
    fs.writeFileSync(path.join(backup, 'manifest.json'), JSON.stringify({
      version: 1, fresh: false, app: targetDir, files: [
        { file: api, existed: true, saved: 'saved/api.cjs' },
        { file: extra, existed: false, saved: null }
      ],
      nginx: { path: nginx, changed: true, saved: 'saved/nginx.conf' },
      services: ['wip-api-hm'], socketUnits: []
    }));
    const calls = [];
    const result = accounts.rollbackBackup(backup, (cmd, args) => { calls.push([cmd, ...args].join(' ')); });
    assert.deepEqual(result, { backup, fresh: false, files: 2 });
    assert.equal(fs.readFileSync(api, 'utf8'), 'old api');
    assert.equal(fs.existsSync(extra), false);
    assert.equal(fs.readFileSync(nginx, 'utf8'), 'old nginx');
    assert.deepEqual(calls, ['nginx -t', 'systemctl reload nginx', 'systemctl restart wip-api-hm']);

    const freshBackup = path.join(tmp, 'online-accounts-Fresh1');
    const app = path.join(tmp, 'fresh-app');
    const runtime = path.join(app, 'runtime.cjs');
    const freshNginx = path.join(tmp, 'fresh-nginx.conf');
    write(path.join(freshBackup, 'saved', 'nginx.conf'), 'restored nginx');
    write(runtime, 'new runtime');
    write(path.join(app, 'installed'), '');
    write(freshNginx, 'generated nginx');
    fs.writeFileSync(path.join(freshBackup, 'manifest.json'), JSON.stringify({
      version: 1, fresh: true, app, files: [{ file: runtime, existed: false, saved: null }],
      nginx: { path: freshNginx, changed: true, saved: 'saved/nginx.conf' },
      services: ['wip-api-hm'], socketUnits: ['wip-id-hm.socket', 'wip-api-hm.socket']
    }));
    const freshCalls = [];
    accounts.rollbackBackup(freshBackup, (cmd, args) => { freshCalls.push([cmd, ...args].join(' ')); });
    assert.equal(fs.existsSync(runtime), false);
    assert.equal(fs.existsSync(app), false);
    assert.equal(fs.readFileSync(freshNginx, 'utf8'), 'restored nginx');
    assert.deepEqual(freshCalls, [
      'systemctl disable --now wip-id-hm.socket wip-api-hm.socket',
      'systemctl stop wip-api-hm',
      'systemctl daemon-reload',
      'nginx -t',
      'systemctl reload nginx'
    ]);

    assert.throws(() => accounts.rollbackBackup(path.join(tmp, 'other'), () => {}), /Unexpected backup path/);
    assert.throws(() => accounts.rollbackBackup(path.join(tmp, 'online-accounts-Missing'), () => {}),
      /Backup manifest missing/);
    fs.writeFileSync(path.join(freshBackup, 'manifest.json'), JSON.stringify({
      version: 1, fresh: false, app, files: [{ file: runtime, existed: true, saved: '../escape' }],
      nginx: { path: freshNginx, changed: false }, services: [], socketUnits: []
    }));
    assert.throws(() => accounts.rollbackBackup(freshBackup, () => {}), /Missing saved file/);
    const source = fs.readFileSync(path.join(__dirname, '..', 'ops', 'online-accounts-install.cjs'), 'utf8');
    assert.ok(source.includes('ONLINE ACCOUNTS BACKUP'));
    assert.ok(source.includes('--rollback'));
    assert.ok(source.includes("writeManifest(backup, {"));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
