-- Additive migration for isolated HM database. No existing saves are changed.
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'hm_qa_test' THEN RAISE EXCEPTION 'HM database required'; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS hm_analytics;
REVOKE ALL ON SCHEMA hm_analytics FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hm_analytics.characters (
 character_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id text UNIQUE NOT NULL REFERENCES hm_hero_v1.characters(account_id) ON DELETE CASCADE,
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
COMMIT;
