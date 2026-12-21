export interface DeleteQueryResult {
  data?: unknown;
  error?: {
    code?: string;
    message?: string;
    details?: string;
  } | null;
}

export interface AthleteDeleteDeps {
  deletePlanByAthleteId: (id: string) => Promise<DeleteQueryResult>;
  deletePlanById: (id: string) => Promise<DeleteQueryResult>;
  deleteCycleReportsByAthleteId: (id: string) => Promise<DeleteQueryResult>;
  deleteSubscriptionsByAthleteId: (id: string) => Promise<DeleteQueryResult>;
  deleteAthleteRow: (id: string) => Promise<{ data?: Array<{ id?: string }> | null; error?: DeleteQueryResult['error'] }>;
  deleteViaEdgeFunction: (id: string) => Promise<void>;
}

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

const isForeignKeyError = (error?: DeleteQueryResult['error']): boolean => {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || '');
  return code === '23503' || /foreign key constraint|violates foreign key/i.test(message);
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
    return 'Este atleta possui uma conta de acesso vinculada no banco de dados (prorun_accounts).';
  }
  if (raw.includes('prorun_invitations')) {
    return 'Este atleta possui convites de acesso vinculados no banco de dados (prorun_invitations).';
  }
  if (raw.includes('prorun_memberships') || raw.includes('prorun_billing')) {
    return 'Este atleta possui um registro de mensalidade/cobrança vinculado no banco de dados.';
  }
  if (raw.includes('athlete_plans')) {
    return 'Este atleta ainda possui uma planilha vinculada que não pôde ser removida.';
  }
  return 'Este atleta possui registros vinculados no banco de dados (conta, convite ou cobrança) que impedem a exclusão direta.';
};

export async function performAthleteDeletion(id: string, deps: AthleteDeleteDeps): Promise<void> {
  if (!id || !id.trim()) {
    throw new Error('Identificador do atleta inválido.');
  }

  // Clean up dependent rows in tables accessible to the coach before deleting the athlete row.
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
        // Keep going to let the primary delete report any authoritative FK/RLS blocker.
        console.warn('[DeleteAthlete] Child cleanup warning:', res.error.message || res.error.code);
      }
    } catch {
      // Ignore optional child table failures and validate deletion on the athletes row below.
    }
  }

  const primary = await deps.deleteAthleteRow(id);
  const deletedRows = Array.isArray(primary?.data) ? primary.data : [];

  if (!primary?.error && deletedRows.length > 0) {
    return;
  }

  const needsBackendFallback =
    isForeignKeyError(primary?.error) ||
    isPermissionError(primary?.error) ||
    (!primary?.error && deletedRows.length === 0);

  if (!needsBackendFallback) {
    throw new Error(primary?.error?.message || 'Não foi possível excluir o atleta no banco de dados.');
  }

  // Try privileged cleanup via prorun-access Edge Function when FK/RLS blocks direct deletion.
  try {
    await deps.deleteViaEdgeFunction(id);
    return;
  } catch (edgeErr: any) {
    const edgeMessage = String(edgeErr?.message || '');
    const isLegacyEdgeFunction = /ação inválida|acao invalida|unknown action/i.test(edgeMessage);

    if (isForeignKeyError(primary?.error)) {
      const reason = describeForeignKeyBlocker(primary?.error);
      if (isLegacyEdgeFunction) {
        throw new Error(
          `${reason} Atualize a função prorun-access / migração do Supabase ou remova os vínculos no SQL Editor para concluir a exclusão.`
        );
      }
      throw new Error(edgeMessage ? `${reason} ${edgeMessage}` : reason);
    }

    if (isPermissionError(primary?.error)) {
      throw new Error(
        isLegacyEdgeFunction
          ? 'Sem permissão para excluir este atleta diretamente. Verifique se sua conta é treinadora da organização ou administrador.'
          : edgeMessage || 'Sem permissão para excluir este atleta.'
      );
    }

    if (!primary?.error && deletedRows.length === 0) {
      throw new Error(
        isLegacyEdgeFunction
          ? 'O banco de dados não removeu o atleta (pode estar em outra organização ou bloqueado por política de acesso). Atualize a função prorun-access ou remova no SQL Editor.'
          : edgeMessage || 'O atleta não pôde ser removido no banco de dados.'
      );
    }

    throw new Error(edgeMessage || primary?.error?.message || 'Não foi possível excluir o atleta.');
  }
}
