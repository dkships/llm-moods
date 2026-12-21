-- Remove table privileges the public API roles do not use.
--
-- Public reads go through SECURITY DEFINER get_public_* RPCs, and RLS with no
-- policies already returns zero rows for direct table access. The broad
-- anon/authenticated grants came from Supabase's default privileges. Dropping
-- them means one later policy or RLS mistake cannot expose a table by itself.
--
-- Effect: a direct anon read now gets "permission denied" instead of [].
-- service_role, postgres and the RPCs (which run as their owner) are unchanged.
-- Idempotent.
--
-- Verify (expect zero rows):
--   select table_name, grantee, privilege_type
--   from information_schema.role_table_grants
--   where table_schema = 'public' and grantee in ('anon', 'authenticated');
-- The verification query lists what is left; get_landing_vibes() must still
-- return four rows when called with the anon key.

revoke all privileges on all tables in schema public from anon, authenticated;
revoke all privileges on all sequences in schema public from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke all privileges on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all privileges on sequences from anon, authenticated;
