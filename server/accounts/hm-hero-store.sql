-- Apply only to the isolated HM stage DB, never to the identity or PSR database.
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'hm_qa_test' THEN
    RAISE EXCEPTION 'HM stage database required';
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS hm_hero_v1;
REVOKE ALL ON SCHEMA hm_hero_v1 FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hm_hero_v1.characters (
  account_id text PRIMARY KEY CHECK (account_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  profile jsonb NOT NULL CHECK (jsonb_typeof(profile) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON hm_hero_v1.characters FROM PUBLIC;
COMMIT;
