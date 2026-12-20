BEGIN;
DO $$ BEGIN IF current_database() <> 'hm_qa_test' THEN RAISE EXCEPTION 'HM database required'; END IF; END $$;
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
COMMIT;
