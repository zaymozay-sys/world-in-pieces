-- Apply once as database owner with the arena stopped and no active matches.
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION hm_arena.consume_item(uid uuid, match_key text, turn_rev bigint, item_key text, save_rev bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER STRICT SET search_path=pg_catalog AS $$
DECLARE room_data jsonb; fighter jsonb; body jsonb; actual bigint; stock_path text[]; stock jsonb;
BEGIN
 SELECT record INTO room_data FROM hm_arena.rooms WHERE id=match_key FOR UPDATE;
 IF NOT FOUND OR room_data#>>'{state,result}' IS NOT NULL
    OR (room_data#>>'{state,revision}')::bigint IS DISTINCT FROM turn_rev
    OR room_data->'players'->>(room_data#>>'{state,turn}') IS DISTINCT FROM uid::text
    OR NOT EXISTS(SELECT FROM hm_arena.members WHERE actor=uid::text AND room=match_key)
 THEN RETURN NULL; END IF;
 fighter:=room_data#>'{state,fighters}'->(room_data#>>'{state,turn}');
 IF (fighter->>'saveRevision')::bigint IS DISTINCT FROM save_rev
    OR item_key !~ '^[a-z]{1,24}([@:](10|[1-9]))?$'
    OR coalesce((fighter->'bag'->>item_key)::bigint,0)<1 THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,0));
 SELECT revision,payload INTO actual,body FROM cloud_v1.saves WHERE account_id=uid ORDER BY revision DESC LIMIT 1;
 IF actual IS DISTINCT FROM save_rev THEN RETURN NULL; END IF;
 stock_path:=CASE WHEN strpos(item_key,':')>0 THEN ARRAY['elixirs','bag',item_key] ELSE ARRAY['backpack',item_key] END;
 stock:=body#>stock_path;
 IF jsonb_typeof(stock) IS DISTINCT FROM 'number' OR stock IS DISTINCT FROM fighter->'bag'->item_key THEN RETURN NULL; END IF;
 body:=jsonb_set(body,stock_path,to_jsonb((stock::text)::bigint-1),false);
 IF item_key LIKE 'road:%' THEN
  body:=jsonb_set(body,'{elixirs,road}',jsonb_build_object('tier',split_part(item_key,':',2)::int,'fights',2));
 END IF;
 RETURN cloud_v1.save(uid,actual,body);
END $$;
REVOKE ALL ON FUNCTION hm_arena.consume_item(uuid,text,bigint,text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION hm_arena.consume_item(uuid,text,bigint,text,bigint) TO hm_arena;
