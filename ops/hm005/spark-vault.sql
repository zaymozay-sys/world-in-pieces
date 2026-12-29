-- Simulation only. Never join this schema to a player or payment account.
CREATE SCHEMA IF NOT EXISTS hm_spark_lab;
REVOKE ALL ON SCHEMA hm_spark_lab FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hm_spark_lab.ledger (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner uuid NOT NULL,
 ref uuid NOT NULL,
 sku text NOT NULL CHECK(length(sku) BETWEEN 1 AND 48),
 delta bigint NOT NULL,
 balance bigint NOT NULL CHECK(balance BETWEEN 0 AND 1000000000000),
 created timestamptz NOT NULL DEFAULT clock_timestamp(),
 entitlement text,
 valid_until timestamptz,
 UNIQUE(owner,ref)
);
CREATE INDEX IF NOT EXISTS spark_owner_idx ON hm_spark_lab.ledger(owner,id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS spark_owned_idx ON hm_spark_lab.ledger(owner,entitlement)
 WHERE entitlement IS NOT NULL AND valid_until IS NULL;
REVOKE ALL ON hm_spark_lab.ledger FROM PUBLIC;
GRANT USAGE ON SCHEMA hm_spark_lab TO hm_analytics_app;
GRANT SELECT,INSERT ON hm_spark_lab.ledger TO hm_analytics_app;
GRANT USAGE ON SEQUENCE hm_spark_lab.ledger_id_seq TO hm_analytics_app;
