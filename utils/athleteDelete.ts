export interface DeleteQueryResult {
  data?: unknown;
  error?: {
    code?: string;
    message?: string;
    details?: string;
  } | null;
}

export interface AthleteDeleteDeps {
  deleteViaRpc?: (id: string) => Promise<void>;
  deletePlanByAthleteId: (id: string) => Promise<DeleteQueryResult>;
  deletePlanById: (id: string) => Promise<DeleteQueryResult>;
  deleteCycleReportsByAthleteId: (id: string) => Promise<DeleteQueryResult>;
  deleteSubscriptionsByAthleteId: (id: string) => Promise<DeleteQueryResult>;
  deleteAthleteRow: (id: string) => Promise<{ data?: Array<{ id?: string }> | null; error?: DeleteQueryResult['error'] }>;
  deleteViaEdgeFunction: (id: string) => Promise<void>;
}

export class AthleteDeleteError extends Error {
  readonly needsSetup: boolean;
  readonly athleteId?: string;

  constructor(message: string, options?: { needsSetup?: boolean; athleteId?: string }) {
    super(message);
    this.name = 'AthleteDeleteError';
    this.needsSetup = Boolean(options?.needsSetup);
    this.athleteId = options?.athleteId;
  }
}

export const DELETE_ATHLETE_RPC_SQL = `create or replace function public.prorun_delete_athlete(p_athlete_id text)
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
  where user_id = v_uid and active = true and not must_change_password;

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

  if to_regclass('public.prorun_memberships') is not null then
    select array_agg(id) into v_membership_ids
    from public.prorun_memberships
    where athlete_id = v_target.id;

    if coalesce(array_length(v_membership_ids, 1), 0) > 0 then
      if to_regclass('public.prorun_billing_invoices') is not null then
        if exists (
          select 1 from public.prorun_billing_invoices
          where membership_id = any(v_membership_ids) and status = 'paid'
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

  if to_regclass('public.prorun_invitations') is not null then
    delete from public.prorun_invitations where athlete_id = v_target.id;
  end if;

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

    delete from public.prorun_accounts where user_id = v_acc.user_id and role = 'athlete';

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

notify pgrst, 'reload schema';`;

const isIgnorableSchemaError = (error?: DeleteQueryResult['error']): boolean => {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || '');
  return (
    code === '42P01' || // undefined_table
    code === '42703' || // undefined_column
    code === 'PGRST204' || // column not found in schema cache
    code === 'PGRST205' || // table not found in schema cache
    /does not exist|schema cache/i.test(message)
  );
};

const isMissingRpcError = (err: unknown): boolean => {
  const code = String((err as any)?.code || '');
  const message = String((err as any)?.message || err || '');
  return (
    code === '42883' || // undefined_function
    code === 'PGRST202' || // function not found in schema cache
    /could not find the function|function .*prorun_delete_athlete.* does not exist/i.test(message)
  );
};

const isForeignKeyError = (error?: DeleteQueryResult['error']): boolean => {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || '');
  return code === '23503' || /foreign key constraint|violates foreign key/i.test(message);
};

const isProtectedAccountOrBillingError = (error?: DeleteQueryResult['error']): boolean => {
  const raw = `${error?.message || ''} ${error?.details || ''}`.toLowerCase();
  return (
    raw.includes('prorun_accounts') ||
    raw.includes('prorun_invitations') ||
    raw.includes('prorun_memberships') ||
    raw.includes('prorun_billing')
  );
};

const isPermissionError = (error?: DeleteQueryResult['error']): boolean => {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || '');
  return code === '42501' || /permission denied|row-level security/i.test(message);
};

const describeForeignKeyBlocker = (error?: DeleteQueryResult['error']): string => {
  const raw = `${error?.message || ''} ${error?.details || ''}`.toLowerCase();
  if (raw.includes('prorun_accounts')) {
    return 'Este atleta tem um login vinculado e o banco ainda não está configurado para exclusão direta.';
  }
  if (raw.includes('prorun_invitations')) {
    return 'Este atleta tem um convite de acesso vinculado e o banco ainda não está configurado para exclusão direta.';
  }
  if (raw.includes('prorun_memberships') || raw.includes('prorun_billing')) {
    return 'Este atleta tem registros de mensalidade vinculados e o banco ainda não está configurado para exclusão direta.';
  }
  if (raw.includes('athlete_plans')) {
    return 'Este atleta ainda possui uma planilha vinculada que não pôde ser removida.';
  }
  return 'Este atleta possui vínculos no banco de dados que impedem a exclusão direta.';
};

export async function performAthleteDeletion(id: string, deps: AthleteDeleteDeps): Promise<void> {
  if (!id || !id.trim()) {
    throw new AthleteDeleteError('Identificador do atleta inválido.');
  }

  // 1. Prefer the atomic SECURITY DEFINER RPC when installed in Supabase.
  //    It cleans up athlete login, invitations, unpaid billing, plans, and row in one transaction.
  let rpcMissing = !deps.deleteViaRpc;
  if (deps.deleteViaRpc) {
    try {
      await deps.deleteViaRpc(id);
      return;
    } catch (rpcErr: any) {
      if (!isMissingRpcError(rpcErr)) {
        const rpcMessage = String(rpcErr?.message || 'Não foi possível excluir o atleta.');
        const isOutdatedRpcSchema = /column "id" does not exist/i.test(rpcMessage);
        throw new AthleteDeleteError(
          isOutdatedRpcSchema
            ? 'A função de exclusão no Supabase precisa ser atualizada (copie e execute o SQL abaixo uma vez).'
            : rpcMessage,
          { needsSetup: isOutdatedRpcSchema, athleteId: id }
        );
      }
      rpcMissing = true;
    }
  }

  // 2. Fall back to the prorun-access Edge Function (handles linked accounts without SQL setup).
  let edgeIsLegacy = false;
  let edgeErrorMessage = '';
  try {
    await deps.deleteViaEdgeFunction(id);
    return;
  } catch (edgeErr: any) {
    edgeErrorMessage = String(edgeErr?.message || '');
    edgeIsLegacy = /ação inválida|acao invalida|unknown action/i.test(edgeErrorMessage);
    // Only fall through to direct client deletion when the backend action isn't deployed yet.
    if (!edgeIsLegacy && !rpcMissing) {
      throw new AthleteDeleteError(edgeErrorMessage || 'Não foi possível excluir o atleta.');
    }
    if (!edgeIsLegacy && /cobranças pagas|treinador ou administrador|fora da sua organização|sem permissão|acesso exclusivo/i.test(edgeErrorMessage)) {
      throw new AthleteDeleteError(edgeErrorMessage);
    }
  }

  // 3. Direct client delete attempt (succeeds cleanly for athletes without linked accounts/billing).
  //    Try deleting the athlete row FIRST so we never wipe athlete_plans if a FK blocks deletion.
  let primary = await deps.deleteAthleteRow(id);
  let deletedRows = Array.isArray(primary?.data) ? primary.data : [];
  if (!primary?.error && deletedRows.length > 0) {
    return;
  }

  // If the only blocker is a non-protected child row (e.g., athlete_plans, cycle_reports, subscriptions),
  // clean up accessible child records and retry deleting the athlete row.
  if (isForeignKeyError(primary?.error) && !isProtectedAccountOrBillingError(primary?.error)) {
    const childCleanups = [
      () => deps.deletePlanByAthleteId(id),
      () => deps.deletePlanById(id),
      () => deps.deleteCycleReportsByAthleteId(id),
      () => deps.deleteSubscriptionsByAthleteId(id),
    ];

    for (const run of childCleanups) {
      try {
        const res = await run();
        if (res?.error && !isIgnorableSchemaError(res.error) && !isPermissionError(res.error)) {
          console.warn('[DeleteAthlete] Child cleanup warning:', res.error.message || res.error.code);
        }
      } catch {
        // Ignore optional child table failures and validate deletion on the athletes row below.
      }
    }

    primary = await deps.deleteAthleteRow(id);
    deletedRows = Array.isArray(primary?.data) ? primary.data : [];
    if (!primary?.error && deletedRows.length > 0) {
      return;
    }
  }

  if (isForeignKeyError(primary?.error)) {
    throw new AthleteDeleteError(describeForeignKeyBlocker(primary?.error), {
      needsSetup: edgeIsLegacy || rpcMissing,
      athleteId: id,
    });
  }

  if (isPermissionError(primary?.error)) {
    throw new AthleteDeleteError(
      'Sem permissão para excluir este atleta diretamente. Verifique se sua conta é treinadora da organização ou administrador.'
    );
  }

  if (!primary?.error && deletedRows.length === 0) {
    throw new AthleteDeleteError(
      'O banco de dados não removeu o atleta (pode estar em outra organização ou bloqueado por política de acesso).',
      { needsSetup: edgeIsLegacy || rpcMissing, athleteId: id }
    );
  }

  throw new AthleteDeleteError(
    edgeErrorMessage || primary?.error?.message || 'Não foi possível excluir o atleta.'
  );
}
