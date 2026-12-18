-- QA ONLY. Run in a dedicated database and role, never in wip_hm/wip_psr.
CREATE SCHEMA IF NOT EXISTS hm_match_qa;
CREATE TABLE IF NOT EXISTS hm_match_qa.state (
  id integer PRIMARY KEY CHECK (id=1),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision>=0),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot)='object' AND snapshot->>'version'='1')
);
INSERT INTO hm_match_qa.state(id,snapshot)
VALUES(1,'{"version":1,"queue":[],"invites":[],"rooms":[],"byAccount":[]}'::jsonb)
ON CONFLICT(id) DO NOTHING;
