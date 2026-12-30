-- Run as an owner against the authorized database. All fixture writes roll back.
-- This checks database behavior only; Identity and mail delivery require hosted proof.
DO $test$
DECLARE
  gid uuid := gen_random_uuid();
  sid uuid := gen_random_uuid();
  n integer;
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace
    WHERE ns.nspname='access_control' AND c.relname IN ('access_grants','access_sessions')
      AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity
        OR has_table_privilege('anon',c.oid,'SELECT')
        OR has_table_privilege('authenticated',c.oid,'SELECT')
        OR NOT has_table_privilege('access_runtime',c.oid,'SELECT')
        OR NOT has_table_privilege('access_runtime',c.oid,'INSERT'))
  ) OR (SELECT count(*) FROM pg_tables WHERE schemaname='access_control'
        AND tablename IN ('access_grants','access_sessions')) <> 2 THEN
    RAISE EXCEPTION 'access table privilege boundary failed';
  END IF;
  BEGIN
    INSERT INTO access_control.access_grants
      (id,recipient_email,scope,token_hash,issued_by_identity_id,expires_at)
    VALUES (gid,'md006-synthetic@example.test','config',
      replace(gid::text,'-','') || repeat('a',32),'md006-synthetic',now()+interval '1 hour');
    UPDATE access_control.access_grants SET redeemed_at=clock_timestamp()
      WHERE id=gid AND redeemed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp();
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n <> 1 THEN RAISE EXCEPTION 'redemption failed'; END IF;
    UPDATE access_control.access_grants SET redeemed_at=clock_timestamp()
      WHERE id=gid AND redeemed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp();
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n <> 0 THEN RAISE EXCEPTION 'replay accepted'; END IF;
    INSERT INTO access_control.access_sessions(id,grant_id,token_hash,expires_at)
      VALUES(sid,gid,replace(sid::text,'-','') || repeat('b',32),now()+interval '1 hour');
    SELECT count(*) INTO n FROM access_control.access_sessions s
      JOIN access_control.access_grants g ON g.id=s.grant_id
      WHERE s.id=sid AND s.revoked_at IS NULL AND s.expires_at>now()
        AND g.revoked_at IS NULL AND g.scope='config';
    IF n <> 1 THEN RAISE EXCEPTION 'active session missing'; END IF;
    UPDATE access_control.access_grants SET revoked_at=now(),revoked_by_identity_id='md006-synthetic'
      WHERE id=gid AND revoked_at IS NULL;
    UPDATE access_control.access_sessions SET revoked_at=now() WHERE grant_id=gid AND revoked_at IS NULL;
    SELECT count(*) INTO n FROM access_control.access_sessions s
      JOIN access_control.access_grants g ON g.id=s.grant_id
      WHERE s.id=sid AND s.revoked_at IS NULL AND s.expires_at>now() AND g.revoked_at IS NULL;
    IF n <> 0 THEN RAISE EXCEPTION 'revocation failed'; END IF;
    RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback synthetic test';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
  END;
END $test$;
