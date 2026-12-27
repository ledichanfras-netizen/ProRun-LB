-- One-time database setup enabling 1-click athlete deletion from the app
-- without needing to redeploy the prorun-access Edge Function.
-- Preserves paid invoices and never deletes coach/admin accounts.

create or replace function public.prorun_delete_athlete(p_athlete_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_actor record;
  v_target record;
  v_membership_ids uuid[];
  v_invoice_ids uuid[];
  v_acc record;
begin
  if v_uid is null then
    raise exception 'Sessão inválida. Entre novamente.';
  end if;

  if p_athlete_id is null or btrim(p_athlete_id) = '' or length(btrim(p_athlete_id)) > 200 then
    raise exception 'Identificador de atleta inválido.';
  end if;

  select * into v_actor
  from public.prorun_accounts
  where user_id = v_uid
    and active = true
    and not must_change_password;

  if v_actor.user_id is null or v_actor.role <> 'coach' then
    raise exception 'Acesso exclusivo do treinador.';
  end if;

  if to_regprocedure('prorun_private.billing_allowed(uuid)') is not null then
    if not prorun_private.billing_allowed(v_uid) then
      raise exception 'Renove sua mensalidade para gerenciar os alunos.';
    end if;
  end if;

  select id, organization_id into v_target
  from public.athletes
  where id = btrim(p_athlete_id);

  if v_target.id is null then
    return jsonb_build_object('success', true, 'id', btrim(p_athlete_id), 'alreadyRemoved', true);
  end if;

  if not v_actor.platform_admin and v_target.organization_id is distinct from v_actor.organization_id then
    raise exception 'Atleta fora da sua organização.';
  end if;

  -- Protect paid invoices and clean up unpaid billing history when billing tables exist.
  if to_regclass('public.prorun_memberships') is not null then
    select array_agg(id) into v_membership_ids
    from public.prorun_memberships
    where athlete_id = v_target.id;

    if coalesce(array_length(v_membership_ids, 1), 0) > 0 then
      if to_regclass('public.prorun_billing_invoices') is not null then
        if exists (
          select 1
          from public.prorun_billing_invoices
          where membership_id = any(v_membership_ids)
            and status = 'paid'
        ) then
          raise exception 'Este atleta possui cobranças pagas registradas e não pode ser excluído automaticamente.';
        end if;

        select array_agg(id) into v_invoice_ids
        from public.prorun_billing_invoices
        where membership_id = any(v_membership_ids);

        if coalesce(array_length(v_invoice_ids, 1), 0) > 0 then
          if to_regclass('public.prorun_billing_events') is not null then
            delete from public.prorun_billing_events where invoice_id = any(v_invoice_ids);
          end if;
          if to_regclass('public.prorun_billing_payments') is not null then
            delete from public.prorun_billing_payments where invoice_id = any(v_invoice_ids);
          end if;
        end if;

        if to_regclass('public.prorun_billing_events') is not null then
          delete from public.prorun_billing_events where membership_id = any(v_membership_ids);
        end if;
        delete from public.prorun_billing_invoices where membership_id = any(v_membership_ids);
      end if;

      if to_regclass('public.prorun_billing_notices') is not null then
        delete from public.prorun_billing_notices where membership_id = any(v_membership_ids);
      end if;

      delete from public.prorun_memberships where id = any(v_membership_ids);
    end if;
  end if;

  -- Remove invitations referencing the athlete directly.
  if to_regclass('public.prorun_invitations') is not null then
    delete from public.prorun_invitations where athlete_id = v_target.id;
  end if;

  -- Protect coach/admin accounts and delete linked athlete login accounts (including auth.users).
  for v_acc in
    select user_id, role, platform_admin
    from public.prorun_accounts
    where athlete_id = v_target.id
  loop
    if v_acc.role <> 'athlete' or v_acc.platform_admin or v_acc.user_id = v_uid then
      raise exception 'Não é permitido excluir uma conta de treinador ou administrador vinculada a este registro.';
    end if;

    if to_regclass('public.prorun_invitations') is not null then
      delete from public.prorun_invitations where account_id = v_acc.user_id;
    end if;

    delete from public.prorun_accounts
    where user_id = v_acc.user_id
      and role = 'athlete';

    begin
      delete from auth.users where id = v_acc.user_id;
    exception when others then
      null;
    end;
  end loop;

  if to_regclass('prorun_private.legacy_accounts') is not null then
    delete from prorun_private.legacy_accounts where athlete_id = v_target.id;
  end if;

  if to_regclass('public.cycle_reports') is not null and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'cycle_reports' and column_name = 'athlete_id'
  ) then
    execute 'delete from public.cycle_reports where athlete_id = $1' using v_target.id;
  end if;

  if to_regclass('public.athlete_plans') is not null then
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'athlete_plans' and column_name = 'athlete_id'
    ) then
      execute 'delete from public.athlete_plans where athlete_id = $1' using v_target.id;
    elsif exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'athlete_plans' and column_name = 'id'
    ) then
      execute 'delete from public.athlete_plans where id = $1' using v_target.id;
    end if;
  end if;

  if to_regclass('public.subscriptions') is not null and exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'subscriptions' and column_name = 'athlete_id'
  ) then
    execute 'delete from public.subscriptions where athlete_id = $1' using v_target.id;
  end if;

  delete from public.athletes where id = v_target.id;

  return jsonb_build_object('success', true, 'id', v_target.id);
end;
$$;

revoke all on function public.prorun_delete_athlete(text) from public, anon;
grant execute on function public.prorun_delete_athlete(text) to authenticated;

notify pgrst, 'reload schema';
