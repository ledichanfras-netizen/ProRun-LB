-- Allow deleting test/removed athletes even when stale athlete invitations exist.
-- Accounts (prorun_accounts) and billing memberships (prorun_memberships) intentionally keep strict FKs
-- so deletion goes through the authorized prorun-access delete_athlete action, preserving paid invoices.
do $$
declare
  fk record;
begin
  for fk in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    join pg_attribute a on a.attrelid = t.oid and a.attnum = any(c.conkey)
    where n.nspname = 'public'
      and t.relname = 'prorun_invitations'
      and c.contype = 'f'
      and a.attname = 'athlete_id'
  loop
    execute format('alter table public.prorun_invitations drop constraint %I', fk.conname);
  end loop;
end $$;

alter table public.prorun_invitations
  add constraint prorun_invitations_athlete_id_fkey
  foreign key (athlete_id) references public.athletes(id) on delete cascade;

notify pgrst, 'reload schema';
