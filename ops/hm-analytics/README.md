# HM Analytics — deployment of admin.wipgame.ru

Isolated control-panel deployment for the **existing** HM QA database and working tree.
This installer deliberately does not touch the existing wipgame.ru Nginx site, game service, port 18144, or campaign saves.

## Prerequisites

- Ubuntu VPS with existing Nginx, Node.js >=20, npm, git, PostgreSQL, psql, pg_dump and sudo.
- Existing **hm_qa_test** database, with **hm_hero_v1.characters**; the installer will *stop* rather than create/recreate it.
- Public DNS A record: admin.wipgame.ru -> 194.147.114.248. Do not point any AAAA record to a different server.
- Inbound ports 80/443 available for this hostname, and outbound access to GitHub / Let's Encrypt.
- A terminal session for entering the first administrator password (at least 16 UTF-8 bytes).

## First installation

From a root-capable shell on the VPS:

~~~bash
cd /tmp
git clone --depth 1 --branch dev/hm-3.0.2-save-safety https://github.com/zaymozay-sys/world-in-pieces.git hm-admin-setup
sudo bash /tmp/hm-admin-setup/ops/hm-analytics/install-hm-analytics.sh
~~~

The installer obtains the latest commit from the same branch, performs a full PostgreSQL custom-format backup, installs an isolated release under /opt/hm-analytics/releases, installs production Node.js packages into *that release only*, applies additive analytics SQL migrations, creates local OS/database role hm_analytics_app (peer auth), grants minimal analytics/hero-read permissions, seeds character IDs, provisions an independent initial admin login (password read securely via console), enables hm-analytics.service, adds an Nginx virtual host and limits, obtains Let's Encrypt HTTPS, and verifies access.

The PostgreSQL backup covers **all** hm_qa_test schemas; the extra analytics application service can write only to its analytic tables. Game saves are never reset. Existing game analytics ingestion is a separate, optional feature; only events already wired by the game are recorded.

Credentials are **not** passed as command arguments, committed to Git, or stored in an environment file. The admin password prompt is interactive and hidden. The login name is separate from game account identities. The service binds to 127.0.0.1:18145; public access is only through admin.wipgame.ru HTTPS.

The script exits before changing production configuration if admin.wipgame.ru already has a configured virtual host, or if its DNS record is missing. If Certbot is not installed, the installer attempts to install it with apt. It does **not** upgrade Node.js.

Optional certificate registration contact: run sudo with CERTBOT_EMAIL configured for the root shell. Without it, Certbot registers without an email address.

## Updates

Once installed, update the local working checkout, or use the installed update script:

~~~bash
sudo bash /opt/hm-analytics/current/ops/hm-analytics/update-hm-analytics.sh
~~~

This fetches a **new** immutable release from dev/hm-3.0.2-save-safety, makes another full hm_qa_test DB backup, checks syntax, applies additive migrations, atomically switches /opt/hm-analytics/current and restarts **only** hm-analytics.service. A failed post-switch smoke test restores the previous symlink and restarts the previous analytics code. No game components are restarted.

**Note:** rollback is **code-only**. SQL migrations are additive and never automatically reversed, because automated restoration of a full DB could overwrite concurrent player progress. Preserve the full backup for explicit, reviewed manual recovery if ever required.

## Operations / checks

~~~bash
sudo systemctl status hm-analytics.service --no-pager
sudo journalctl -u hm-analytics.service -n 50 --no-pager
sudo nginx -t
curl -I https://admin.wipgame.ru/
sudo ss -ltnp | grep 18145
sudo ls -lh /var/backups/hm-analytics/
~~~

Expected bound listener: 127.0.0.1:18145 only. Requests to the admin API without an admin session should receive HTTP 403, not data. The initial page uses original portraits from /art/heroes/ and emblems from /art/ui/. Ordinary game logins cannot authenticate to the panel.

## Recovery

- Release versions remain under /opt/hm-analytics/releases.
- If update fails, the update script automatically restores the previous symlink and restarts the old analytics service.
- If first install fails, it removes only new analytics Nginx and systemd integration; database migrations and the pre-install backup remain available for manual inspection.
- Do not restore the full hm_qa_test database while the game is accepting writes; that would overwrite newer progress. Use a controlled maintenance window and a separately reviewed restore plan.

## Known limits

The installation has not been executed on the live VPS by this repository change. It assumes the existing QA database is present and PostgreSQL local peer authentication is available. External DNS, certificate issuance, actual PostgreSQL permissions, page login and data ingestion must be verified on the VPS. A successful admin-panel deployment alone does not prove that all planned PvE, quest, spell or save-error events are being emitted.
