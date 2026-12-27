import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AthleteDeleteError,
  DELETE_ATHLETE_RPC_SQL,
  performAthleteDeletion,
  type AthleteDeleteDeps,
} from '../utils/athleteDelete';

function createDeps(overrides: Partial<AthleteDeleteDeps> = {}): AthleteDeleteDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    deleteViaRpc: async (id) => {
      calls.push(`rpc:${id}`);
    },
    deletePlanByAthleteId: async (id) => {
      calls.push(`plan.athlete_id:${id}`);
      return { error: null };
    },
    deletePlanById: async (id) => {
      calls.push(`plan.id:${id}`);
      return { error: null };
    },
    deleteCycleReportsByAthleteId: async (id) => {
      calls.push(`cycle_reports:${id}`);
      return { error: null };
    },
    deleteSubscriptionsByAthleteId: async (id) => {
      calls.push(`subscriptions:${id}`);
      return { error: null };
    },
    deleteAthleteRow: async (id) => {
      calls.push(`athletes:${id}`);
      return { data: [{ id }], error: null };
    },
    deleteViaEdgeFunction: async (id) => {
      calls.push(`edge:${id}`);
    },
    ...overrides,
  };
}

test('prefers atomic prorun_delete_athlete RPC without touching other tables', async () => {
  const deps = createDeps();
  await performAthleteDeletion('qa-0', deps);
  assert.deepEqual(deps.calls, ['rpc:qa-0']);
});

test('falls back to edge function when RPC is not installed yet', async () => {
  const deps = createDeps({
    deleteViaRpc: async () => {
      const err: any = new Error('Could not find the function public.prorun_delete_athlete');
      err.code = 'PGRST202';
      throw err;
    },
  });

  await performAthleteDeletion('qa-0', deps);
  assert.deepEqual(deps.calls, ['edge:qa-0']);
});

test('falls back to safe direct delete without wiping plans when RPC and edge are unavailable and account FK blocks delete', async () => {
  const deps = createDeps({
    deleteViaRpc: async () => {
      const err: any = new Error('Could not find the function public.prorun_delete_athlete');
      err.code = 'PGRST202';
      throw err;
    },
    deleteViaEdgeFunction: async () => {
      throw new Error('Ação inválida.');
    },
    deleteAthleteRow: async (id) => {
      deps.calls.push(`athletes:${id}`);
      return {
        data: null,
        error: {
          code: '23503',
          message: 'update or delete on table "athletes" violates foreign key constraint "prorun_accounts_athlete_id_fkey" on table "prorun_accounts"',
        },
      };
    },
  });

  await assert.rejects(
    () => performAthleteDeletion('qa-0', deps),
    (err: unknown) => {
      assert.ok(err instanceof AthleteDeleteError);
      assert.equal(err.needsSetup, true);
      assert.equal(err.athleteId, 'qa-0');
      assert.match(err.message, /login vinculado/i);
      return true;
    }
  );
  // Crucial: never delete athlete_plans when a protected account FK blocks deletion
  assert.deepEqual(deps.calls, ['athletes:qa-0']);
});

test('cleans up accessible child records and retries when non-protected FK blocks direct delete', async () => {
  let attempts = 0;
  const deps = createDeps({
    deleteViaRpc: undefined,
    deleteViaEdgeFunction: async () => {
      throw new Error('Ação inválida.');
    },
    deleteAthleteRow: async (id) => {
      deps.calls.push(`athletes:${id}`);
      attempts += 1;
      if (attempts === 1) {
        return {
          data: null,
          error: { code: '23503', message: 'violates foreign key constraint on table "athlete_plans"' },
        };
      }
      return { data: [{ id }], error: null };
    },
  });

  await performAthleteDeletion('ath-1', deps);
  assert.deepEqual(deps.calls, [
    'athletes:ath-1',
    'plan.athlete_id:ath-1',
    'plan.id:ath-1',
    'cycle_reports:ath-1',
    'subscriptions:ath-1',
    'athletes:ath-1',
  ]);
});

test('propagates backend refusal message when paid invoices exist', async () => {
  const deps = createDeps({
    deleteViaRpc: async () => {
      throw new Error('Este atleta possui cobranças pagas registradas e não pode ser excluído automaticamente.');
    },
  });

  await assert.rejects(
    () => performAthleteDeletion('ath-paid', deps),
    /cobranças pagas registradas/i
  );
});

test('DELETE_ATHLETE_RPC_SQL defines prorun_delete_athlete safely', () => {
  assert.match(DELETE_ATHLETE_RPC_SQL, /create or replace function public\.prorun_delete_athlete/i);
  assert.match(DELETE_ATHLETE_RPC_SQL, /revoke all on function public\.prorun_delete_athlete/i);
  assert.match(DELETE_ATHLETE_RPC_SQL, /grant execute on function public\.prorun_delete_athlete\(text\) to authenticated/i);
  assert.doesNotMatch(DELETE_ATHLETE_RPC_SQL, /or id = v_target\.id/i);
  assert.match(DELETE_ATHLETE_RPC_SQL, /information_schema\.columns/i);
});

test('marks needsSetup true when outdated RPC fails with column "id" does not exist', async () => {
  const deps = createDeps({
    deleteViaRpc: async () => {
      throw new Error('column "id" does not exist');
    },
  });

  await assert.rejects(
    () => performAthleteDeletion('qa-0', deps),
    (err: unknown) => {
      assert.ok(err instanceof AthleteDeleteError);
      assert.equal(err.needsSetup, true);
      assert.match(err.message, /atualizada/i);
      return true;
    }
  );
});
