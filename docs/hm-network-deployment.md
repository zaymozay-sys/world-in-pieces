# HM network integration — deployment contract (not installed)
Base: 3.0.0, branch qa/hm-network-300. Existing core: qa/hm-private-duel.
Do not deploy until the entrypoint injects verified profiles, persistent isolated
storage and the compatible authoritative rules. Never use uploaded cloud saves
as trusted inventory without validating ownership and progression.

## Service
Use existing /opt/wip-runtime/node24/bin/node, a dedicated systemd service,
loopback or a dedicated Unix socket, no public Node port. The service identity
must have authorized access to /run/wip-id-hm.sock and only the required HM DB
role. No root runtime, no changes to PSR or FotoKot. Reuse existing account
identity adapter and HTTP bridge in server/accounts/hm-network-*.cjs.
The entrypoint must await DB readiness, bind only locally, handle SIGTERM,
close the HTTP bridge and DB pool. Do not log cookies or invitation codes.

## Nginx candidate (inside existing wipgame.ru HTTPS server only)
```nginx
location ^~ /qa/hm/ {
    client_max_body_size 2k;
    proxy_pass http://unix:/run/wip-hm-network.sock:;
    proxy_set_header Host $host;
    proxy_set_header Origin $http_origin;
    proxy_set_header Cookie $http_cookie;
    proxy_read_timeout 20s;
    proxy_cache off;
}
```
Validate socket permissions, syntax and actual service before enabling.
Preserve /api/v1/ and existing static roots. Backup config, nginx -t before
reload; rollback only the new route/service if necessary.

## Outstanding blockers
- Port core dependencies from the older branch without replacing 3.0.0 native files.
- Verify identity format and socket permissions on VPS.
- Implement trusted profile loader using existing protection; fail closed.
- Wire PostgreSQL store and tactical progress rules.
- Queue heartbeat: server lease renewal implemented in qa/hm-private-duel commit
  819933e4c13bb2aca54de3194c529409b5817614. Port this change with the core and
  verify renewal and expiration. Client heartbeat interval is 12 seconds.
- Native battle handoff from matched state, no demo UI or local combat replay.
- Test two real accounts, invitation, queue, refresh and full fight.
- No rewards/rating until verified. No release number assigned.
