-- Additive migration for isolated HM database. No existing saves are changed.
DO $$ BEGIN
 IF current_database() <> 'wip_hm' THEN RAISE EXCEPTION 'HM database required'; END IF;
END $$;
CREATE SCHEMA hm_analytics;
CREATE TABLE hm_analytics.live_accounts(account_id text primary key);
CREATE VIEW hm_analytics.latest AS
SELECT DISTINCT ON (account_id) account_id,revision,saved_at,
 min(saved_at) over(partition by account_id) as created_at,payload as campaign,NULL::jsonb as profile
 FROM cloud_v1.saves ORDER BY account_id,revision DESC;
REVOKE ALL ON SCHEMA hm_analytics FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hm_analytics.characters (
 character_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id text UNIQUE NOT NULL REFERENCES hm_analytics.live_accounts(account_id) ON DELETE RESTRICT,
 role text NOT NULL DEFAULT 'player' CHECK(role IN ('player','tester','admin')),
 favorite boolean NOT NULL DEFAULT false,
 tags text[] NOT NULL DEFAULT '{}',
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS hm_analytics.notes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 character_id uuid NOT NULL REFERENCES hm_analytics.characters(character_id) ON DELETE CASCADE,
 author_id uuid NOT NULL,
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS hm_analytics.events (
 event_id uuid PRIMARY KEY,
 character_id uuid NOT NULL REFERENCES hm_analytics.characters(character_id) ON DELETE CASCADE,
 occurred_at timestamptz NOT NULL DEFAULT now(),
 kind text NOT NULL CHECK(kind IN ('session_start','session_end','battle_end','level_up','economy','equipment','quest','spell','save_error','reconnect')),
 source text NOT NULL CHECK(source IN ('server','client')),
 game_version text NOT NULL CHECK(length(game_version)<=32),
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<=4096)
);
CREATE INDEX IF NOT EXISTS hm_events_character_time ON hm_analytics.events(character_id,occurred_at DESC);
CREATE INDEX IF NOT EXISTS hm_events_kind_time ON hm_analytics.events(kind,occurred_at DESC);
CREATE TABLE IF NOT EXISTS hm_analytics.admin_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor_id uuid NOT NULL,
 target_id uuid,
 action text NOT NULL CHECK(action IN ('role_change','note_add','tags_change','favorite_change','export','login')),
 occurred_at timestamptz NOT NULL DEFAULT now(),
 detail jsonb NOT NULL DEFAULT '{}'
);
REVOKE ALL ON ALL TABLES IN SCHEMA hm_analytics FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA hm_analytics FROM PUBLIC;


DO $$ BEGIN IF current_database() <> 'wip_hm' THEN RAISE EXCEPTION 'HM database required'; END IF; END $$;
CREATE TABLE IF NOT EXISTS hm_analytics.admin_users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), login text UNIQUE NOT NULL CHECK(login ~ '^[a-z0-9_.-]{3,64}$'),
 password_hash text NOT NULL, enabled boolean NOT NULL DEFAULT true, can_manage boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS hm_analytics.admin_sessions (
 token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'), user_id uuid NOT NULL REFERENCES hm_analytics.admin_users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL, last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hm_admin_sessions_expiry ON hm_analytics.admin_sessions(expires_at);
REVOKE ALL ON hm_analytics.admin_users,hm_analytics.admin_sessions FROM PUBLIC;


ALTER TABLE hm_analytics.admin_sessions ADD COLUMN remember_device boolean NOT NULL DEFAULT false;
CREATE TABLE hm_analytics.players(account_id uuid PRIMARY KEY, public_id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(), first_session timestamptz);
CREATE TABLE hm_analytics.sync_clock(id boolean PRIMARY KEY CHECK(id), synced_at timestamptz);
REVOKE ALL ON ALL TABLES IN SCHEMA hm_analytics FROM PUBLIC;
GRANT USAGE ON SCHEMA hm_analytics TO hm_analytics_app;
GRANT SELECT ON hm_analytics.latest,hm_analytics.players,hm_analytics.sync_clock,hm_analytics.admin_users,hm_analytics.events TO hm_analytics_app;
GRANT SELECT,INSERT ON hm_analytics.live_accounts,hm_analytics.notes TO hm_analytics_app;
GRANT SELECT,INSERT,UPDATE ON hm_analytics.characters TO hm_analytics_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON hm_analytics.admin_sessions TO hm_analytics_app;
GRANT INSERT ON hm_analytics.admin_audit TO hm_analytics_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA hm_analytics TO hm_analytics_app;
