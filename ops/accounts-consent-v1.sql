-- Additive migration for the shared wip_auth identity database.
-- Consent recording stays inactive until WIP_CONSENT_VERSION is configured after legal approval.
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'wip_auth' THEN RAISE EXCEPTION 'wip_auth database required'; END IF;
END $$;
CREATE TABLE IF NOT EXISTS identity_v1.consents(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES identity_v1.accounts(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('account_processing')),
 version text NOT NULL CHECK(version ~ '^[a-z0-9][a-z0-9._-]{0,63}$'),
 accepted_at timestamptz NOT NULL DEFAULT now(),
 source text NOT NULL CHECK(source IN ('hm-otp','psr-otp')),
 UNIQUE(account_id,kind,version)
);
CREATE INDEX IF NOT EXISTS consents_account ON identity_v1.consents(account_id,accepted_at DESC);
REVOKE ALL ON identity_v1.consents FROM PUBLIC;
COMMIT;
