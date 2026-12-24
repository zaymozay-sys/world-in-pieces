-- Additive refresh migration for an existing HM 004+005 installation.
-- Safe to run repeatedly: only creates missing meta/columns and replaces functions/views.
SET lock_timeout='5s';
DO $$ BEGIN
 IF current_database()<>'wip_hm' OR to_regclass('hm_analytics.latest') IS NULL
 OR to_regclass('hm_analytics.characters') IS NULL OR to_regclass('hm_arena.presence') IS NULL
 THEN RAISE EXCEPTION 'Install HM 004 and HM 005 before refresh'; END IF;
END $$;

CREATE TABLE IF NOT EXISTS hm_arena.online_peak(
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 peak integer NOT NULL DEFAULT 0 CHECK(peak>=0),
 at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE hm_analytics.characters ADD COLUMN IF NOT EXISTS favorite boolean NOT NULL DEFAULT false;
ALTER TABLE hm_analytics.characters ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE hm_analytics.characters ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE VIEW hm_arena.online AS
 SELECT p.account_id,p.zone,p.started,p.seen FROM hm_arena.presence p
 WHERE p.seen>now()-interval '60 seconds';
CREATE OR REPLACE VIEW hm_arena.cards AS
 SELECT account_id,revision,campaign FROM hm_analytics.latest;

CREATE OR REPLACE FUNCTION hm_arena.link_player(uid uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog AS $$
DECLARE cid uuid;
BEGIN
 INSERT INTO hm_analytics.players(account_id) VALUES(uid) ON CONFLICT DO NOTHING;
 SELECT character_id INTO cid FROM hm_analytics.characters WHERE account_id=uid::text;
 IF cid IS NULL AND EXISTS(SELECT 1 FROM hm_arena.cards WHERE account_id=uid) THEN
  INSERT INTO hm_analytics.live_accounts VALUES(uid::text) ON CONFLICT DO NOTHING;
  INSERT INTO hm_analytics.characters(account_id) VALUES(uid::text) ON CONFLICT DO NOTHING;
  SELECT character_id INTO cid FROM hm_analytics.characters WHERE account_id=uid::text;
 END IF;
 RETURN cid;
END $$;

CREATE OR REPLACE FUNCTION hm_arena.touch(uid uuid,place text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog AS $$
DECLARE cid uuid; s uuid;
BEGIN
 cid:=hm_arena.link_player(uid);
 INSERT INTO hm_arena.presence AS p(account_id,zone) VALUES(uid,place)
 ON CONFLICT(account_id) DO UPDATE SET seen=now(),zone=excluded.zone,
 started=CASE WHEN p.seen<=now()-interval '60 seconds' THEN now() ELSE p.started END,
 sid=CASE WHEN p.seen<=now()-interval '60 seconds' THEN excluded.sid ELSE p.sid END
 RETURNING sid INTO s;
 INSERT INTO hm_arena.online_peak(id,peak,at)
 SELECT true,count(*),now() FROM hm_arena.presence WHERE seen>now()-interval '60 seconds'
 ON CONFLICT(id) DO UPDATE SET peak=excluded.peak,at=excluded.at WHERE excluded.peak>online_peak.peak;
 IF cid IS NOT NULL THEN
  INSERT INTO hm_analytics.events(event_id,character_id,kind,source,game_version,data)
  VALUES(s,cid,'session_start','server','hm005',jsonb_build_object('sessionId',s)) ON CONFLICT DO NOTHING;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION hm_arena.close_idle() RETURNS void LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog AS $$
BEGIN
 WITH gone AS (DELETE FROM hm_arena.presence WHERE seen<=now()-interval '60 seconds' RETURNING *)
 INSERT INTO hm_analytics.events(event_id,character_id,kind,source,game_version,data)
 SELECT gen_random_uuid(),c.character_id,'session_end','server','hm005',
 jsonb_build_object('sessionId',g.sid,'seconds',greatest(0,extract(epoch FROM (g.seen-g.started))::int))
 FROM gone g JOIN hm_analytics.characters c ON c.account_id=g.account_id::text
 WHERE EXISTS(SELECT 1 FROM hm_analytics.events e WHERE e.event_id=g.sid);
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hm_arena FROM PUBLIC;
GRANT USAGE ON SCHEMA hm_arena TO hm_arena,hm_analytics_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA hm_arena TO hm_arena;
GRANT SELECT ON hm_arena.cards TO hm_arena;
GRANT SELECT,INSERT,UPDATE,DELETE ON hm_arena.rooms,hm_arena.members,hm_arena.lobby TO hm_arena;
GRANT SELECT,INSERT ON hm_arena.results TO hm_arena;
GRANT USAGE ON SCHEMA hm_analytics TO hm_arena;
GRANT INSERT ON hm_analytics.events TO hm_arena;
GRANT SELECT ON hm_arena.online,hm_arena.results,hm_arena.online_peak TO hm_analytics_app;
