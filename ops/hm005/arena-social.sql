-- Additive. Run in wip_hm in one transaction before starting the new network service.
CREATE TABLE IF NOT EXISTS hm_arena.contacts (
 account_id uuid PRIMARY KEY,
 code text NOT NULL UNIQUE DEFAULT substr(replace(gen_random_uuid()::text,'-',''),1,16)
);
CREATE TABLE IF NOT EXISTS hm_arena.friendships (
 sender uuid NOT NULL REFERENCES hm_arena.contacts(account_id),
 recipient uuid NOT NULL REFERENCES hm_arena.contacts(account_id),
 accepted boolean NOT NULL DEFAULT false,
 CHECK(sender<>recipient), PRIMARY KEY(sender,recipient)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_friend_pair ON hm_arena.friendships
 (least(sender,recipient),greatest(sender,recipient));
CREATE INDEX IF NOT EXISTS friends_received ON hm_arena.friendships(recipient);
REVOKE ALL ON hm_arena.contacts,hm_arena.friendships FROM PUBLIC;
-- PostgreSQL requires UPDATE privilege on a column for SELECT FOR UPDATE.
GRANT SELECT,INSERT,UPDATE(code) ON hm_arena.contacts TO hm_arena;
GRANT SELECT,INSERT,UPDATE,DELETE ON hm_arena.friendships TO hm_arena;
GRANT SELECT ON hm_arena.online TO hm_arena;
ALTER TABLE hm_arena.results ADD COLUMN IF NOT EXISTS reason text,
 ADD COLUMN IF NOT EXISTS moves integer, ADD COLUMN IF NOT EXISTS queue_ms integer;
