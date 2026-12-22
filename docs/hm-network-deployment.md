# HM network integration — deployment contract (not installed)
> Historical staging contract for the 3.0.0 QA contour. The production 3.0.2 deployment
> is described in `ops/hm005/README.md`, `docs/hm-analytics.md` and `docs/hm-3.0.2-state.md`;
> do not apply this stage contract to the live `wip_hm` service.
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
    proxy_pass http://127.0.0.1:18144;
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

## Restricted stage
Install the source tree under /opt/wip-hm-network/current with pg available.
Use server/accounts/wip-hm-network.service only after checking peer authentication
as hm_qa_test, identity socket access and port availability. Keep the service
disabled until the checks pass. Supply /etc/wip-hm-network/reviewed.json as
a root-owned, service-readable, non-writable array of {account,profile} pairs.
Each account is the identity service ID. Independently verify ownership, level,
faction, gear and spells before admission. Never copy uploaded profiles into
this file automatically. Restart after changes. Existing rooms pin loadouts.
No ranked or economic rewards. Restrict the HTTPS location to testers.
Before rollout back up the vhost and QA database, verify nginx -t, then reload.
To roll back restore the vhost, validate and reload, then stop the new service.
Run node tools/hm-network-smoke.cjs for a local protocol check only.
