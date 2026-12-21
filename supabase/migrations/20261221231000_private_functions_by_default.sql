-- New functions in public start private; a public RPC opts in with a GRANT.
--
-- By default Postgres grants EXECUTE to PUBLIC and Supabase adds direct anon
-- and authenticated grants, so every internal helper needed a REVOKE naming
-- all three. This reverses the default for functions postgres creates later.
-- Existing functions and their grants are not touched.
--
-- From now on, a migration that creates a public RPC, or drops and recreates
-- one, must end with:
--   grant execute on function public.<name>(<args>) to anon, authenticated;
-- CREATE OR REPLACE keeps existing grants and needs nothing extra.
--
-- The PUBLIC default is global, not per schema, so it can only be revoked
-- without an IN SCHEMA clause. Idempotent.
--
-- Verify (the global row has no "=X/" entry; the public row has no anon or
-- authenticated entry):
--   select defaclnamespace::regnamespace, defaclacl
--   from pg_default_acl
--   where defaclrole = 'postgres'::regrole and defaclobjtype = 'f'
--     and defaclnamespace in (0, 'public'::regnamespace);

alter default privileges for role postgres
  revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;
