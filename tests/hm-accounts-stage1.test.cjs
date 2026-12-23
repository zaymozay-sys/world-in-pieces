'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { createHash, createHmac, randomBytes, randomUUID } = require('node:crypto');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const login = require('../server/accounts/login.cjs');
const createAPI = require('../server/accounts/api.cjs');
const accountClient = require('../js/hm-account-client.js');
const installer = require('../ops/online-accounts-install.cjs');

function fakeAuthPool() {
  const state = { accounts: new Map(), challenges: new Map(), sessions: [], consents: [] };
  let seq = 0;
  const hash = token => createHash('sha256').update(token).digest();
  const sessionRef = s => createHash('sha256').update(s.token_hash).digest('hex');
  function activeSessions(account) {
    return state.sessions.filter(s => s.account_id === account && !s.revoked_at && s.expires_at > Date.now());
  }
  const client = {
    async query(sql, params = []) {
      const q = sql.trim();
      if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK') return { rows: [], rowCount: 0 };
      if (sql.includes('SELECT email,code_mac FROM identity_v1.challenges')) {
        const c = state.challenges.get(params[0]);
        if (!c || c.used_at || c.attempts >= 5 || c.expires_at <= Date.now()) return { rows: [] };
        return { rows: [{ email: c.email, code_mac: c.code_mac }] };
      }
      if (sql.includes('UPDATE identity_v1.challenges SET attempts=attempts+1')) {
        const c = state.challenges.get(params[0]);
        if (c) c.attempts++;
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('UPDATE identity_v1.challenges SET used_at=now() WHERE id=$1')) {
        const c = state.challenges.get(params[0]);
        if (c) c.used_at = Date.now();
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO identity_v1.accounts(email)')) {
        const email = params[0].toLowerCase();
        if (!state.accounts.has(email)) {
          state.accounts.set(email, { id: randomUUID(), email, verified_at: new Date() });
        }
        return { rows: [{ id: state.accounts.get(email).id }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO identity_v1.consents')) {
        const [account_id, kind, version, source] = params;
        if (!state.consents.some(c => c.account_id === account_id && c.kind === kind && c.version === version)) {
          state.consents.push({ id: ++seq, account_id, kind, version, source, accepted_at: new Date().toISOString() });
        }
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO identity_v1.sessions')) {
        const [token_hash, account_id, game, device] = params;
        state.sessions.push({
          token_hash, account_id, game, device, created_at: new Date().toISOString(),
          revoked_at: null, expires_at: Date.now() + 86400000
        });
        return { rows: [], rowCount: 1 };
      }
      throw Error('unexpected client SQL: ' + sql);
    },
    release() {}
  };
  return {
    state,
    hash,
    seedChallenge(id, email, game, code, key) {
      state.challenges.set(id, {
        email,
        code_mac: createHmac('sha256', key).update([id, game, code].join(':')).digest(),
        attempts: 0, used_at: null, expires_at: Date.now() + 600000
      });
    },
    async connect() { return client; },
    async query(sql, params = []) {
      if (sql.includes('SELECT account_id FROM identity_v1.sessions')) {
        const [tokenHash, game] = params;
        const row = state.sessions.find(s => s.game === game && !s.revoked_at && s.expires_at > Date.now()
          && Buffer.isBuffer(s.token_hash) && s.token_hash.equals(tokenHash));
        return { rows: row ? [{ account_id: row.account_id }] : [] };
      }
      if (sql.includes('UPDATE identity_v1.sessions SET revoked_at=now() WHERE token_hash=$1 AND game=$2')) {
        const [tokenHash, game] = params;
        let rowCount = 0;
        for (const s of state.sessions) {
          if (s.game === game && Buffer.isBuffer(s.token_hash) && s.token_hash.equals(tokenHash) && !s.revoked_at) {
            s.revoked_at = Date.now(); rowCount++;
          }
        }
        return { rows: [], rowCount };
      }
      if (sql.includes('FROM identity_v1.sessions s JOIN identity_v1.accounts a')) {
        const [tokenHash, account] = params;
        const rows = activeSessions(account).map(s => ({
          email: [...state.accounts.values()].find(a => a.id === account)?.email,
          id: sessionRef(s),
          device: s.device,
          game: s.game,
          createdAt: s.created_at,
          current: Buffer.isBuffer(s.token_hash) && s.token_hash.equals(tokenHash)
        })).sort((a, b) => Number(b.current) - Number(a.current));
        if (!rows.length || !rows[0].current) return { rows: [] };
        return { rows };
      }
      if (sql.includes('SELECT version,"acceptedAt" FROM')) {
        const [account, kind] = params;
        const list = state.consents.filter(c => c.account_id === account && c.kind === kind)
          .sort((a, b) => b.id - a.id);
        return { rows: list.length ? [{ version: list[0].version, acceptedAt: list[0].accepted_at }] : [] };
      }
      throw Error('unexpected pool SQL: ' + sql);
    }
  };
}

test('consent is gated by server configuration and recorded once with a valid OTP', async () => {
  const key = randomBytes(32);
  const pool = fakeAuthPool();
  assert.throws(() => login(pool, key, async () => {}, { consentVersion: 'Bad Version' }), /configuration/);
  const auth = login(pool, key, async () => {}, { consentVersion: '2026-12' });
  const id = randomUUID();
  const email = 'Player@Example.invalid';
  pool.seedChallenge(id, email.toLowerCase(), 'hm', '123456', key);

  await assert.rejects(auth.verify(id, 'hm', '123456', 'Mozilla/5.0 (Windows)', undefined), /consent_required/);
  await assert.rejects(auth.verify(id, 'hm', '123456', 'Mozilla/5.0 (Windows)', { accepted: true, version: 'other' }), /consent_required/);
  await assert.rejects(auth.verify(id, 'hm', '123456', 'Mozilla/5.0 (Windows)', { accepted: 'yes', version: '2026-12' }), /consent_required/);
  assert.equal(pool.state.challenges.get(id).used_at, null);
  assert.equal(pool.state.accounts.size, 0);
  assert.equal(pool.state.consents.length, 0);

  const token = await auth.verify(id, 'hm', '123456', 'Mozilla/5.0 (Windows)', { accepted: true, version: '2026-12' });
  assert.match(token, /^[a-f0-9]{64}$/);
  const uid = await auth.identify(token, 'hm');
  assert.ok(uid);
  assert.equal(pool.state.consents.length, 1);
  assert.deepEqual(
    { kind: pool.state.consents[0].kind, version: pool.state.consents[0].version, source: pool.state.consents[0].source },
    { kind: 'account_processing', version: '2026-12', source: 'hm-otp' }
  );
  assert.equal(await auth.verify(id, 'hm', '123456', 'Mozilla/5.0 (Windows)', { accepted: true, version: '2026-12' }), null);
  const devices = await auth.devices(token, 'hm', uid);
  assert.equal(devices.email, email.toLowerCase());
  assert.equal(devices.consent.version, '2026-12');
  assert.equal(devices.devices.length, 1);
  assert.match(devices.devices[0].device, /Windows/);
  assert.equal(devices.devices[0].current, true);

  await auth.logout(token, 'hm');
  assert.equal(await auth.identify(token, 'hm'), null);
});

test('OTP login without configured consent keeps its previous contract', async () => {
  const key = randomBytes(32);
  const pool = fakeAuthPool();
  const auth = login(pool, key, async () => {});
  const id = randomUUID();
  pool.seedChallenge(id, 'plain@example.invalid', 'hm', '654321', key);
  const token = await auth.verify(id, 'hm', '654321');
  assert.ok(token);
  assert.equal(pool.state.consents.length, 0);
  const uid = await auth.identify(token, 'hm');
  assert.equal((await auth.devices(token, 'hm', uid)).consent, null);
});

test('API forwards consent, maps consent_required and supports cookie-clearing logout', async () => {
  const token = 'a'.repeat(64);
  const uid = randomUUID();
  let verifyConsent;
  let loggedOut = false;
  const sessions = {
    request: async (email, game) => game === 'hm' && email === 'test@example.invalid' ? 'test-id' : null,
    verify: async (id, game, code, ua, consent) => {
      verifyConsent = consent;
      if (code === 'consent-test') throw Error('consent_required');
      return id === 'test-id' && game === 'hm' && code === '012345' ? token : null;
    },
    identify: async (t, game) => t === token && game === 'hm' ? uid : null,
    devices: async () => ({}),
    revoke: async () => 0,
    logout: async (t, game) => { loggedOut = t === token && game === 'hm'; return true; }
  };
  const pool = {
    async query(sql) {
      if (sql.includes('SELECT current_user AS role,current_database() AS db')) return { rows: [{ role: 'wip_hm', db: 'wip_hm' }] };
      if (sql.includes('FROM cloud_v1.saves')) return { rows: [] };
      throw Error('unexpected SQL: ' + sql);
    }
  };
  const handler = await createAPI(pool, 'hm', sessions);
  const server = http.createServer((req, res) => handler(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const host = 'http://127.0.0.1:' + server.address().port;
  const origin = 'https://wipgame.ru';
  const post = (pathname, body, headers = {}) => fetch(host + pathname, {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body)
  });
  try {
    const verified = await post('/api/v1/verify', {
      challenge: 'test-id', code: '012345', consent: { accepted: true, version: '2026-12' }
    });
    assert.equal(verified.status, 200);
    assert.deepEqual(await verified.json(), { verified: true });
    assert.deepEqual(verifyConsent, { accepted: true, version: '2026-12' });

    const missing = await post('/api/v1/verify', { challenge: 'test-id', code: 'consent-test' });
    assert.equal(missing.status, 400);
    assert.deepEqual(await missing.json(), { error: 'consent_required' });

    const denied = await fetch(host + '/api/v1/logout', {
      method: 'POST', headers: { origin: 'https://evil.invalid', cookie: '__Host-wip=' + token }
    });
    assert.equal(denied.status, 403);

    const anonymous = await post('/api/v1/logout', {});
    assert.equal(anonymous.status, 401);

    const logout = await fetch(host + '/api/v1/logout', {
      method: 'POST', headers: { origin, cookie: '__Host-wip=' + token }
    });
    assert.equal(logout.status, 200);
    assert.deepEqual(await logout.json(), { loggedOut: true });
    assert.equal(logout.headers.get('set-cookie'), '__Host-wip=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0');
    assert.equal(loggedOut, true);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('shared browser account client covers consent, logout and error states', async () => {
  assert.deepEqual(accountClient.consentPayload('v1', true), { accepted: true, version: 'v1' });
  assert.equal(accountClient.consentPayload('v1', false), null);
  assert.equal(accountClient.consentPayload(null, true), undefined);
  assert.match(accountClient.mapError({ code: 'limit' }), /Слишком много попыток/);
  assert.match(accountClient.mapError({ code: 'consent_required' }), /Подтвердите согласие/);
  assert.match(accountClient.mapError({ code: 'invalid_code' }), /Код неверен/);
  assert.match(accountClient.mapError({ code: 'invalid' }, { stage: 'verify' }), /Код неверен/);
  assert.match(accountClient.mapError({ code: 'invalid' }, { stage: 'request' }), /Проверьте адрес/);
  assert.match(accountClient.mapError({ code: 'delivery' }), /Не удалось отправить письмо/);
  assert.match(accountClient.mapError({ code: 'unavailable' }), /временно недоступен/);
  assert.match(accountClient.mapError({ code: 'network' }), /Нет соединения/);

  const calls = [];
  const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  const client = accountClient.create({
    fetcher: async (url, init) => {
      calls.push([url, init]);
      if (url === '/api/v1/status') return response({ game: 'hm', ready: true, login: true, consentVersion: '2026-12' });
      if (url === '/api/v1/request') return response({ challenge: 'ch' }, 202);
      if (url === '/api/v1/verify') return response({ verified: true });
      if (url === '/api/v1/logout') return response({ loggedOut: true });
      if (url === '/api/v1/save') return response({ error: 'revision_conflict' }, 409);
      throw Error('unexpected fetch');
    }
  });
  assert.equal((await client.status()).consentVersion, '2026-12');
  assert.equal(calls[0][1].credentials, 'same-origin');
  assert.equal(calls[0][1].cache, 'no-store');
  assert.equal((await client.request('test@example.invalid')).challenge, 'ch');
  assert.equal(calls[1][1].method, 'POST');
  assert.equal(calls[1][1].headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[1][1].body), { email: 'test@example.invalid' });
  await client.verify('ch', '123456', { accepted: true, version: '2026-12' });
  assert.deepEqual(JSON.parse(calls[2][1].body).consent, { accepted: true, version: '2026-12' });
  await client.verify('ch', '123456');
  assert.equal(Object.hasOwn(JSON.parse(calls[3][1].body), 'consent'), false);
  await client.logout();
  assert.equal(calls[4][0], '/api/v1/logout');
  assert.equal(calls[4][1].method, 'POST');
  assert.equal(Object.hasOwn(calls[4][1], 'body'), false);
  await assert.rejects(client.save(), err => err.code === 'revision_conflict' && err.status === 409);
  const offline = accountClient.create({ fetcher: async () => { throw Error('offline'); } });
  await assert.rejects(offline.status(), err => err.code === 'network' && err.status === 0);
});

test('online UI wiring keeps consent unchecked, uses the shared client and preserves production overrides', () => {
  const html = read('network-lobby.html');
  assert.match(html, /<input type="checkbox" id="consent">/);
  assert.doesNotMatch(html, /id="consent"[^>]*\bchecked\b/);
  assert.match(html, /id="consent-row" hidden/);
  assert.ok(html.includes('src="/js/hm-account-client.js"'));
  assert.ok(html.includes('id="consent-version"'));

  for (const rel of ['js/hm-network-lobby-ui.js', 'ops/hm005/hm-network-lobby-ui.js']) {
    const ui = read(rel);
    assert.ok(ui.includes('HMAccountClient.create()'), rel);
    assert.ok(ui.includes('consentPayload'), rel);
    assert.ok(ui.includes('account.logout()'), rel);
    assert.ok(ui.includes('account.verify('), rel);
    assert.ok(ui.includes('HMAccountClient.mapError'), rel);
  }
  const repoUi = read('js/hm-network-lobby-ui.js');
  const prodUi = read('ops/hm005/hm-network-lobby-ui.js');
  assert.ok(repoUi.includes('form.hidden=heroReady'));
  assert.ok(prodUi.includes('form.hidden=true'));
  assert.ok(repoUi.includes("location.replace('/online/battle.html#hm-arena')"));
  assert.ok(prodUi.includes("location.replace('/online/battle.html#hm-arena')"));

  const accountUi = read('js/hm-online-account.js');
  for (const needle of ['HMAccountClient.create()', 'account.devices()', 'account.revoke(', 'account.logout()', '/online/arena.html#start', 'showModal()']) {
    assert.ok(accountUi.includes(needle), needle);
  }
  assert.doesNotMatch(accountUi, /localStorage|console\.(?:log|info|error)/);
});

test('identity schema, runtime and migration keep consent additive and gated', () => {
  const schema = read('ops/database-v1.sh');
  const migration = read('ops/accounts-consent-v1.sql');
  for (const source of [schema, migration]) {
    assert.match(source, /CREATE TABLE IF NOT EXISTS (?:identity_v1\.)?consents/);
    assert.match(source, /account_id uuid NOT NULL REFERENCES (?:identity_v1\.)?accounts\(id\) ON DELETE CASCADE/);
    assert.match(source, /kind text NOT NULL CHECK\(kind IN \('account_processing'\)\)/);
    assert.match(source, /version text NOT NULL CHECK\(version ~ '\^\[a-z0-9\]\[a-z0-9\._-\]\{0,63\}\$'\)/);
    assert.match(source, /source text NOT NULL CHECK\(source IN \('hm-otp','psr-otp'\)\)/);
    assert.match(source, /UNIQUE\(account_id,kind,version\)/);
    assert.match(source, /REVOKE ALL ON (?:identity_v1\.)?consents FROM PUBLIC/);
  }
  assert.ok(migration.includes("current_database() <> 'wip_auth'"));
  assert.ok(migration.includes('WIP_CONSENT_VERSION'));
  const runtime = read('server/accounts/runtime.cjs');
  assert.ok(runtime.includes("process.env.WIP_CONSENT_VERSION"));
  assert.ok(runtime.includes("req.url==='/config'"));
  assert.ok(runtime.includes("rpc('config',null,game)"));
  assert.ok(runtime.includes("if(req.url==='/logout')"));
  assert.ok(runtime.includes("e.message==='consent_required'"));
  assert.ok(runtime.includes('status.consentVersion'));
  const api = read('server/accounts/api.cjs');
  assert.ok(api.includes("['consent_required',400]"));
  assert.ok(api.includes("route==='POST /api/v1/logout'"));
  assert.ok(api.includes("__Host-wip=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0"));
});

test('online accounts installer adds the /api/v1/ route and validates server units', () => {
  const sample = [
    'server {',
    '    server_name wipgame.ru;',
    '    location = /about { return 301 /about/$is_args$args; }',
    '    location ^~ /about/ { alias /srv/wip-games/about-sites/current/wipgame.ru/; index index.html; }',
    '}',
    'server {',
    '    server_name wiparena.ru;',
    '    location = /about { return 301 /about/$is_args$args; }',
    '    location ^~ /about/ { alias /srv/wip-games/about-sites/current/wiparena.ru/; index index.html; }',
    '}'
  ].join('\n');
  const once = installer.insertApiRoutes(sample);
  assert.ok(once.includes('proxy_pass http://unix:/run/wip-api-hm.sock:;'));
  assert.ok(once.includes('proxy_pass http://unix:/run/wip-api-psr.sock:;'));
  assert.ok(once.includes('client_max_body_size 2100k;'));
  assert.equal(installer.insertApiRoutes(once), once);
  assert.throws(() => installer.insertApiRoutes('location ^~ /api/v1/ { }'), /Incomplete/);
  assert.throws(() => installer.insertApiRoutes('server {}'), /Missing about configuration/);
  const units = installer.unitFiles('/opt/wip-accounts-1', '/opt/wip-runtime/node24/bin');
  assert.deepEqual(Object.keys(units).sort(), [
    'wip-api-hm.service', 'wip-api-hm.socket', 'wip-api-psr.service', 'wip-api-psr.socket',
    'wip-id-hm.service', 'wip-id-hm.socket', 'wip-id-psr.service', 'wip-id-psr.socket'
  ]);
  assert.match(units['wip-id-hm.service'], /User=wip_auth/);
  assert.match(units['wip-api-hm.service'], /User=wip_hm/);
  assert.match(units['wip-id-hm.socket'], /SocketUser=wip_hm/);
  assert.match(units['wip-api-hm.socket'], /SocketUser=www-data/);
  const source = read('ops/online-accounts-install.cjs');
  for (const needle of ['accounts-consent-v1.sql', 'wip-id-hm', 'hm-account-client.js', 'hm-online-account.js', 'verifyHttp', 'wip-db-backup.service', 'nginx']) {
    assert.ok(source.includes(needle), needle);
  }
  const install = read('ops/hm005/install.sh');
  assert.ok(install.includes('online/hm-account-client.js'));
  assert.ok(install.includes('online/hm-online-account.js'));
  assert.ok(install.includes('id="consent"'));
  const builder = read('ops/hm005/package.cjs');
  assert.ok(builder.includes('hm-account-client.js'));
  assert.ok(builder.includes('hm-online-account.js'));
  const pyBuilder = read('tools/hm-online-build.py');
  assert.ok(pyBuilder.includes('hm-account-client.js'));
  assert.ok(pyBuilder.includes('hm-online-account.js'));
});

test('HM admin exposes no-character wip_auth accounts without email or direct auth DB access', () => {
  const sync = read('ops/hm004/sync.sh');
  assert.ok(sync.includes("FROM identity_v1.accounts a LEFT JOIN identity_v1.sessions s ON s.account_id=a.id AND s.game='hm' GROUP BY a.id"));
  assert.ok(sync.includes('INSERT INTO hm_analytics.players(account_id,first_session)'));
  assert.ok(sync.includes('WHERE players.first_session IS NULL OR (excluded.first_session IS NOT NULL AND players.first_session>excluded.first_session)'));
  assert.doesNotMatch(sync, /revoked_at|expires_at/);
  const schema = read('ops/hm004/schema.sql');
  assert.match(schema, /GRANT SELECT ON hm_analytics\.latest,hm_analytics\.players,hm_analytics\.sync_clock,hm_analytics\.admin_users,hm_analytics\.events TO hm_analytics_app/);
  assert.doesNotMatch(schema, /GRANT .*identity_v1|GRANT .*wip_auth/i);
  for (const rel of ['ops/hm004/hm-analytics-http.cjs', 'ops/hm005/hm-analytics-http.cjs']) {
    const httpSource = read(rel);
    const start = httpSource.indexOf("u.pathname==='/api/analytics/players'");
    const end = httpSource.indexOf("if(u.pathname==='/api/analytics/trends')", start);
    assert.ok(start > 0 && end > start, rel);
    const route = httpSource.slice(start, end);
    assert.ok(route.includes('p.public_id AS id'));
    assert.ok(route.includes('LEFT JOIN hm_analytics.latest'));
    assert.ok(route.includes('LEFT JOIN hm_analytics.characters a ON a.account_id=p.account_id::text'));
    assert.doesNotMatch(route, /h\.account_id::text/);
    assert.doesNotMatch(route, /email/i);
    assert.doesNotMatch(route, /SELECT\s+p\.account_id|h\.account_id\s+AS/i);
  }
  for (const rel of ['ops/hm004/admin.js', 'ops/hm005/admin.js']) {
    const admin = read(rel);
    assert.ok(admin.includes("playersTab"));
    assert.ok(admin.includes("x.character_id"));
    assert.ok(admin.includes('Аккаунты ХМ, включая аккаунты без сессии, персонажа или сохранения.'));
    assert.ok(admin.includes("registeredTotal:'Зарегистрировано аккаунтов ХМ'"));
    assert.ok(admin.includes('Без персонажа'));
  }
});
