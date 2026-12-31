CREATE TABLE IF NOT EXISTS cloud_v1.winter27 (
 owner_id text PRIMARY KEY,
 gender text UNIQUE NOT NULL CHECK(gender IN ('m','f')),
 nickname text NOT NULL
);
GRANT SELECT,INSERT ON cloud_v1.winter27 TO wip_hm;
