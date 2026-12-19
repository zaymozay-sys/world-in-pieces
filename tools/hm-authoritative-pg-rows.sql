-- Separate experimental schema. Never migrate or delete the existing QA snapshot.
CREATE SCHEMA IF NOT EXISTS hm_match_rows_qa;
CREATE TABLE IF NOT EXISTS hm_match_rows_qa.lobby(
 id integer PRIMARY KEY CHECK(id=1),
 waiting jsonb NOT NULL
);
INSERT INTO hm_match_rows_qa.lobby(id,waiting) VALUES(1,'{"queue":[],"invites":[]}'::jsonb) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS hm_match_rows_qa.rooms(
 id text PRIMARY KEY,
 record jsonb NOT NULL CHECK(record->>'matchId'=id),
 revision bigint NOT NULL DEFAULT 0 CHECK(revision>=0)
);
CREATE TABLE IF NOT EXISTS hm_match_rows_qa.members(
 actor text PRIMARY KEY,
 room text NOT NULL REFERENCES hm_match_rows_qa.rooms(id)
);
CREATE INDEX IF NOT EXISTS hm_match_rows_qa_members_room ON hm_match_rows_qa.members(room);
