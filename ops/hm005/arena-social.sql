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

-- Existing results keep NULL. A cancelled transaction may leave a gap.
CREATE SEQUENCE IF NOT EXISTS hm_arena.battle_no MAXVALUE 999999999999 NO CYCLE;
ALTER TABLE hm_arena.results ADD COLUMN IF NOT EXISTS battle_no bigint;
ALTER TABLE hm_arena.results ALTER COLUMN battle_no SET DEFAULT nextval('hm_arena.battle_no');
CREATE UNIQUE INDEX IF NOT EXISTS battle_number ON hm_arena.results(battle_no);
GRANT USAGE ON SEQUENCE hm_arena.battle_no TO hm_arena;
CREATE TABLE IF NOT EXISTS hm_arena.steps(
 match_id text NOT NULL, rev integer NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp(),
 detail jsonb NOT NULL, PRIMARY KEY(match_id,rev)
);
CREATE TABLE IF NOT EXISTS hm_arena.health(
 singleton boolean PRIMARY KEY CHECK(singleton), seen timestamptz NOT NULL DEFAULT now(),
 started timestamptz NOT NULL, requests bigint NOT NULL, failures bigint NOT NULL,
 tick_errors bigint NOT NULL, waiting integer NOT NULL, latency integer NOT NULL
);
GRANT INSERT ON hm_arena.steps TO hm_arena;
GRANT SELECT,INSERT,UPDATE ON hm_arena.health TO hm_arena;
GRANT SELECT ON hm_arena.steps,hm_arena.health TO hm_analytics_app;
CREATE TABLE IF NOT EXISTS hm_arena.referrals(
 guest uuid PRIMARY KEY, host uuid NOT NULL CHECK(guest<>host), coins int NOT NULL CHECK(coins BETWEEN 1 AND 10000),
 claimed timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS hm_arena.gift(
 singleton boolean PRIMARY KEY CHECK(singleton), coins int NOT NULL CHECK(coins BETWEEN 0 AND 10000)
);
INSERT INTO hm_arena.gift VALUES(true,10000) ON CONFLICT DO NOTHING;
GRANT SELECT ON hm_arena.gift TO hm_arena;
REVOKE ALL ON hm_arena.referrals FROM PUBLIC;
CREATE OR REPLACE FUNCTION hm_arena.claim(uid uuid, referral text)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER STRICT SET search_path=pg_catalog AS $$
DECLARE host_id uuid; amount integer; old_rev bigint; body jsonb;
BEGIN
 SELECT coins INTO amount FROM hm_arena.gift WHERE singleton;
 IF coalesce(amount,0)=0 THEN RETURN 0; END IF;
 SELECT account_id INTO host_id FROM hm_arena.contacts WHERE code=referral;
 IF host_id IS NULL OR host_id=uid THEN RETURN 0; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,0));
 SELECT revision,payload INTO old_rev,body FROM cloud_v1.saves WHERE account_id=uid ORDER BY revision DESC LIMIT 1;
 IF old_rev IS NULL OR body->>'coins' IS NULL OR body->>'coins' !~ '^[0-9]{1,14}$'
 THEN RETURN 0; END IF;
 -- NULL means busy. Do not consume the invitation or advance an active save.
 IF body->>'hm304' IS NOT NULL OR body->>'battle' IS NOT NULL
 OR body->>'activeBattle' IS NOT NULL OR body->>'pve' IS NOT NULL OR body->>'ticket' IS NOT NULL
 OR EXISTS(SELECT FROM hm_arena.members WHERE actor=uid::text)
 THEN RETURN NULL; END IF;
 INSERT INTO hm_arena.referrals(guest,host,coins) VALUES(uid,host_id,amount) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN 0; END IF;
 PERFORM cloud_v1.save(uid,old_rev,jsonb_set(body,'{coins}',to_jsonb((body->>'coins')::bigint+amount)));
 RETURN amount;
END $$;
REVOKE ALL ON FUNCTION hm_arena.claim(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hm_arena.claim(uuid,text) TO hm_arena;

-- Arena 3.2.1. No backfill: old results do not distinguish public challenges.
CREATE TABLE IF NOT EXISTS hm_arena.ratings (
 actor uuid PRIMARY KEY, elo integer NOT NULL DEFAULT 1000,
 played integer NOT NULL DEFAULT 0, wins integer NOT NULL DEFAULT 0,
 CHECK (played>=wins AND wins>=0)
);
CREATE TABLE IF NOT EXISTS hm_arena.rating_log (
 match_id text PRIMARY KEY REFERENCES hm_arena.results(match_id),
 a uuid NOT NULL,b uuid NOT NULL, at_time timestamptz NOT NULL DEFAULT clock_timestamp(),
 delta integer NOT NULL, after_a integer NOT NULL, after_b integer NOT NULL,
 CHECK (a<>b AND delta BETWEEN -32 AND 32)
);
CREATE INDEX IF NOT EXISTS rating_pair_time ON hm_arena.rating_log(least(a,b),greatest(a,b),at_time);
GRANT SELECT,INSERT,UPDATE ON hm_arena.ratings TO hm_arena;
GRANT SELECT,INSERT ON hm_arena.rating_log TO hm_arena;
-- Indexed personal records for the Arena hall.
CREATE INDEX IF NOT EXISTS rating_log_a_time ON hm_arena.rating_log(a,at_time);
CREATE INDEX IF NOT EXISTS rating_log_b_time ON hm_arena.rating_log(b,at_time);

-- 3.2.3: transient, disposable presence. No coordinates in the public profile.
CREATE UNLOGGED TABLE IF NOT EXISTS hm_arena.world_people(
 actor uuid PRIMARY KEY, token text UNIQUE NOT NULL DEFAULT substr(replace(gen_random_uuid()::text,'-',''),1,16),
 area text NOT NULL, pos integer NOT NULL, profile jsonb NOT NULL,
 seen timestamptz NOT NULL DEFAULT now(), challenged timestamptz
);
CREATE INDEX IF NOT EXISTS world_area_seen ON hm_arena.world_people(area,seen DESC);
GRANT SELECT,INSERT,UPDATE ON hm_arena.world_people TO hm_arena;

-- 3.2.4: replay reads run as the authenticated Arena service.
GRANT SELECT ON hm_arena.steps TO hm_arena;
CREATE UNIQUE INDEX IF NOT EXISTS arena_watch_token ON hm_arena.steps((detail->>'watch')) WHERE rev=0;

-- 3.2.5: ephemeral friends-only indicators, one row per actor, no message history.
CREATE UNLOGGED TABLE IF NOT EXISTS hm_arena.signals(
 actor uuid PRIMARY KEY REFERENCES hm_arena.contacts(account_id) ON DELETE CASCADE,
 phrase smallint NOT NULL DEFAULT 0 CHECK(phrase BETWEEN 0 AND 60),
 sent timestamptz, mood smallint NOT NULL DEFAULT 0 CHECK(mood BETWEEN 0 AND 4), changed timestamptz
);
GRANT SELECT,INSERT,UPDATE ON hm_arena.signals TO hm_arena;

-- Preserve existing codes and support the extended fixed phrase list.
ALTER TABLE hm_arena.signals DROP CONSTRAINT IF EXISTS signals_phrase_check;
ALTER TABLE hm_arena.signals ADD CONSTRAINT signals_phrase_check CHECK(phrase BETWEEN 0 AND 90);
ALTER TABLE hm_arena.health ADD COLUMN IF NOT EXISTS aborted bigint DEFAULT 0,
 ADD COLUMN IF NOT EXISTS p95 integer DEFAULT 0,
 ADD COLUMN IF NOT EXISTS active integer DEFAULT 0;
ALTER TABLE hm_arena.signals DROP CONSTRAINT IF EXISTS signals_mood_check;
ALTER TABLE hm_arena.signals ADD CONSTRAINT signals_mood_check CHECK(mood BETWEEN 0 AND 5);
CREATE TABLE IF NOT EXISTS hm_arena.salutes(
 battle bigint REFERENCES hm_arena.results(battle_no) ON DELETE CASCADE,
 sender uuid NOT NULL,recipient uuid NOT NULL,seal smallint NOT NULL CHECK(seal BETWEEN 1 AND 3),
 PRIMARY KEY(battle,sender));
CREATE INDEX IF NOT EXISTS salute_inbox ON hm_arena.salutes(recipient,battle DESC);
CREATE TABLE IF NOT EXISTS hm_arena.favorites(owner uuid,peer uuid,PRIMARY KEY(owner,peer));
CREATE UNLOGGED TABLE IF NOT EXISTS hm_arena.viewers(actor uuid PRIMARY KEY,token text NOT NULL,seen timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS viewers_recent ON hm_arena.viewers(token,seen);
CREATE UNLOGGED TABLE IF NOT EXISTS hm_arena.devices(actor uuid PRIMARY KEY,kind text NOT NULL,load_ms int,lag int,drops int,errors int,seen timestamptz);
GRANT SELECT,INSERT,UPDATE,DELETE ON hm_arena.viewers,hm_arena.devices,hm_arena.favorites TO hm_arena;
GRANT SELECT,INSERT ON hm_arena.salutes TO hm_arena;
GRANT SELECT ON hm_arena.devices TO hm_analytics_app;
CREATE TABLE IF NOT EXISTS hm_arena.banners(
 actor uuid PRIMARY KEY,style int NOT NULL CHECK(style BETWEEN 0 AND 1919));
CREATE TABLE IF NOT EXISTS hm_arena.silence(
 owner uuid,peer uuid,blocked boolean NOT NULL DEFAULT false,
 refusals int NOT NULL DEFAULT 0,until_time timestamptz,PRIMARY KEY(owner,peer),CHECK(owner<>peer));
GRANT SELECT,INSERT,UPDATE ON hm_arena.banners,hm_arena.silence TO hm_arena;
CREATE INDEX IF NOT EXISTS recent_public ON hm_arena.results(ended DESC) WHERE NOT friendly;
ALTER TABLE hm_arena.health ADD COLUMN IF NOT EXISTS online_count integer,
 ADD COLUMN IF NOT EXISTS searching integer, ADD COLUMN IF NOT EXISTS watching integer,
 ADD COLUMN IF NOT EXISTS slow_sql integer, ADD COLUMN IF NOT EXISTS longest_sql integer;

-- 3.4.7: temporary reactions. No private positions or account keys in analytics.
ALTER TABLE hm_arena.world_people ADD COLUMN IF NOT EXISTS reaction smallint CHECK(reaction BETWEEN 1 AND 24),
 ADD COLUMN IF NOT EXISTS reacted timestamptz;
CREATE OR REPLACE VIEW hm_arena.map_activity AS
 SELECT split_part(area,':',1) AS location, count(*)::int AS heroes,
 count(DISTINCT (area,pos))::int AS cells, count(*) FILTER(WHERE reacted>now()-interval '12 seconds')::int AS reactions
 FROM hm_arena.world_people WHERE seen>now()-interval '20 seconds' GROUP BY 1;
CREATE TABLE IF NOT EXISTS hm_arena.challenge_totals(day date PRIMARY KEY, sent bigint NOT NULL DEFAULT 0, from_map bigint NOT NULL DEFAULT 0);
GRANT SELECT,INSERT,UPDATE ON hm_arena.challenge_totals TO hm_arena;
GRANT SELECT ON hm_arena.challenge_totals,hm_arena.map_activity TO hm_analytics_app;
ALTER TABLE hm_arena.challenge_totals ADD COLUMN IF NOT EXISTS accepted bigint NOT NULL DEFAULT 0;
ALTER TABLE hm_arena.devices ADD COLUMN IF NOT EXISTS reconnects int DEFAULT 0,
 ADD COLUMN IF NOT EXISTS save_errors int DEFAULT 0;

-- Live diagnostic source. Restricted to the analytics service, no session tokens.
CREATE OR REPLACE VIEW hm_arena.map_diagnostics AS
 SELECT w.actor,w.profile->>'name' AS name,w.pos,w.area,
 w.seen>now()-interval '20 seconds' AS fresh,
 EXISTS(SELECT FROM hm_arena.members m JOIN hm_arena.rooms r ON r.id=m.room
        WHERE m.actor=w.actor::text AND r.record#>>'{state,result}' IS NULL) AS fighting
 FROM hm_arena.world_people w;
GRANT SELECT ON hm_arena.map_diagnostics TO hm_analytics_app;

-- One transient invitation per host. No edits to saved campaigns.
CREATE UNLOGGED TABLE IF NOT EXISTS hm_arena.rendezvous(
 host uuid PRIMARY KEY, guest uuid NOT NULL CHECK(guest<>host),
 code text UNIQUE NOT NULL, area text NOT NULL, pos integer NOT NULL,
 created timestamptz NOT NULL DEFAULT now(),
 answer text CHECK(answer IN ('coming','later'))
);
GRANT SELECT,INSERT,UPDATE ON hm_arena.rendezvous TO hm_arena;

-- Reveal only the equipped miniature. No access to invitation records for the arena role.
CREATE OR REPLACE FUNCTION hm_arena.winter_figure(uid uuid, hero jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $winter$
BEGIN
 IF hero->>'faction' IS DISTINCT FROM 'human'
    OR COALESCE(hero->>'gender','') NOT IN ('m','f')
    OR hero#>>'{cosmetics,portrait}'='classic'
    OR to_regclass('cloud_v1.winter27') IS NULL THEN
   RETURN false;
 END IF;
 RETURN EXISTS(SELECT FROM cloud_v1.winter27 w
               WHERE w.owner_id=uid::text AND w.gender=hero->>'gender');
END
$winter$;
REVOKE ALL ON FUNCTION hm_arena.winter_figure(uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hm_arena.winter_figure(uuid,jsonb) TO hm_arena;

-- Cosmetic inventory is independent of combat stats and cloud save revisions.
CREATE TABLE IF NOT EXISTS hm_arena.face_items(
 actor uuid NOT NULL, sku text NOT NULL, acquired timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor,sku));
CREATE TABLE IF NOT EXISTS hm_arena.face_settings(
 actor uuid PRIMARY KEY, chosen text, points integer NOT NULL DEFAULT 0 CHECK(points>=0));
CREATE TABLE IF NOT EXISTS hm_arena.face_gifts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), digest text UNIQUE NOT NULL,
 sku text NOT NULL, target uuid, expires timestamptz NOT NULL,
 remaining int NOT NULL CHECK(remaining>=0), stopped boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS hm_arena.face_log(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, stamp timestamptz NOT NULL DEFAULT now(),
 actor uuid, sku text, operation text NOT NULL, gift uuid, staff text, delta int NOT NULL DEFAULT 0);
REVOKE ALL ON hm_arena.face_items,hm_arena.face_settings,hm_arena.face_gifts,hm_arena.face_log FROM PUBLIC;
GRANT USAGE ON SCHEMA hm_arena TO hm_analytics_app;
GRANT SELECT,INSERT ON hm_arena.face_log TO hm_arena,hm_analytics_app;
GRANT USAGE ON SEQUENCE hm_arena.face_log_id_seq TO hm_arena,hm_analytics_app;
GRANT SELECT,INSERT,UPDATE ON hm_arena.face_settings,hm_arena.face_items,hm_arena.face_gifts TO hm_arena,hm_analytics_app;
GRANT DELETE ON hm_arena.face_items TO hm_analytics_app;
CREATE OR REPLACE VIEW hm_arena.face_people AS
 SELECT x.character_id,x.account_id::uuid AS actor,left(c.campaign->>'name',40) AS name
 FROM hm_analytics.characters x JOIN hm_arena.cards c ON c.account_id::text=x.account_id;
GRANT SELECT ON hm_arena.face_people TO hm_analytics_app;
CREATE OR REPLACE FUNCTION hm_arena.equipped_face(uid uuid)
RETURNS text LANGUAGE sql STABLE AS $$
 SELECT i.sku FROM hm_arena.face_settings s JOIN hm_arena.face_items i
 ON i.actor=s.actor AND i.sku=s.chosen WHERE s.actor=uid
$$;

CREATE OR REPLACE FUNCTION hm_arena.face(uid uuid,hero jsonb) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT coalesce(hm_arena.equipped_face(uid),
 CASE WHEN hm_arena.winter_figure(uid,hero) THEN 'winter-'||(hero->>'gender') END)
$$;

-- Public, short-lived preset speech. No free text or per-player history.
ALTER TABLE hm_arena.world_people ADD COLUMN IF NOT EXISTS saying smallint CHECK(saying BETWEEN 1 AND 120);
CREATE TABLE IF NOT EXISTS hm_arena.say_counts(
 saying smallint PRIMARY KEY CHECK(saying BETWEEN 1 AND 120), uses bigint NOT NULL DEFAULT 0);
GRANT SELECT,INSERT,UPDATE ON hm_arena.say_counts TO hm_arena;
GRANT SELECT ON hm_arena.say_counts TO hm_analytics_app;
ALTER TABLE hm_arena.world_people ADD COLUMN IF NOT EXISTS venue varchar(32);
CREATE OR REPLACE VIEW hm_arena.venue_counts AS
 SELECT venue,count(*)::int AS heroes FROM hm_arena.world_people WHERE venue IS NOT NULL
 AND seen>now()-interval '20 seconds' GROUP BY venue;
CREATE OR REPLACE VIEW hm_arena.repeat_pairs AS
 SELECT count(*)::int AS games,max(r.battle_no)::text AS latest
 FROM hm_arena.rating_log l JOIN hm_arena.results r USING(match_id)
 WHERE l.at_time>now()-interval '24 hours'
 GROUP BY least(l.a,l.b),greatest(l.a,l.b) HAVING count(*)>=3
 ORDER BY count(*) DESC LIMIT 30;
CREATE INDEX IF NOT EXISTS hm_rating_recent ON hm_arena.rating_log(at_time);
CREATE TABLE IF NOT EXISTS hm_arena.load_samples(
 slot integer PRIMARY KEY, seen timestamptz NOT NULL, online_count integer, active integer, p95 integer);
GRANT SELECT,INSERT,UPDATE ON hm_arena.load_samples TO hm_arena;
GRANT SELECT ON hm_arena.load_samples,hm_arena.venue_counts,hm_arena.repeat_pairs TO hm_analytics_app;
CREATE OR REPLACE VIEW hm_arena.map_density AS
 SELECT pos,count(*)::int AS heroes FROM hm_arena.world_people
 WHERE seen>now()-interval '20 seconds' AND area='map:shared:8:0' AND pos BETWEEN 0 AND 2790 GROUP BY pos;
GRANT SELECT ON hm_arena.map_density TO hm_analytics_app;

CREATE TABLE IF NOT EXISTS hm_arena.promo351(
 day date NOT NULL, event smallint NOT NULL CHECK(event BETWEEN 0 AND 24),
 hits bigint NOT NULL, PRIMARY KEY(day,event));
GRANT SELECT,INSERT,UPDATE ON hm_arena.promo351 TO hm_arena;
GRANT SELECT ON hm_arena.promo351 TO hm_analytics_app;
