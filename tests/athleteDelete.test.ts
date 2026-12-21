import assert from 'node:assert/strict';
import test from 'node:test';
import { performAthleteDeletion, type AthleteDeleteDeps } from '../utils/athleteDelete';

function createDeps(overrides: Partial<AthleteDeleteDeps> = {}): AthleteDeleteDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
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

test('deletes child records before athlete row and succeeds without edge fallback', async () => {
  const deps = createDeps();
  await performAthleteDeletion('ath-1', deps);
  assert.deepEqual(deps.calls, [
    'plan.athlete_id:ath-1',
    'plan.id:ath-1',
    'cycle_reports:ath-1',
    'subscriptions:ath-1',
    'athletes:ath-1',
  ]);
});

test('falls back to edge function when foreign key constraint blocks direct delete', async () => {
  let edgeCalled = false;
  const deps = createDeps({
    deleteAthleteRow: async () => ({
      data: null,
      error: {
        code: '23503',
        message: 'update or delete on table "athletes" violates foreign key constraint "prorun_accounts_athlete_id_fkey" on table "prorun_accounts"',
      },
    }),
    deleteViaEdgeFunction: async (id) => {
      edgeCalled = true;
      assert.equal(id, 'qa-0');
    },
  });

  await performAthleteDeletion('qa-0', deps);
  assert.equal(edgeCalled, true);
});

test('throws actionable Portuguese error when FK blocks delete and edge function is outdated', async () => {
  const deps = createDeps({
    deleteAthleteRow: async () => ({
      data: null,
      error: {
        code: '23503',
        message: 'violates foreign key constraint on table "prorun_accounts"',
      },
    }),
    deleteViaEdgeFunction: async () => {
      throw new Error('Ação inválida.');
    },
  });

  await assert.rejects(
    () => performAthleteDeletion('qa-0', deps),
    /prorun_accounts.*Atualize a função prorun-access/i
  );
});

test('treats 0 affected rows as RLS/scope blocker and triggers edge fallback', async () => {
  const deps = createDeps({
    deleteAthleteRow: async () => ({ data: [], error: null }),
    deleteViaEdgeFunction: async () => {
      throw new Error('Ação inválida.');
    },
  });

  await assert.rejects(
    () => performAthleteDeletion('qa-0', deps),
    /não removeu o atleta/i
  );
});

test('propagates backend refusal message when paid invoices exist', async () => {
  const deps = createDeps({
    deleteAthleteRow: async () => ({
      data: null,
      error: { code: '23503', message: 'violates foreign key constraint on table "prorun_memberships"' },
    }),
    deleteViaEdgeFunction: async () => {
      throw new Error('Este atleta possui cobranças pagas registradas e não pode ser excluído automaticamente.');
    },
  });

  await assert.rejects(
    () => performAthleteDeletion('ath-paid', deps),
    /cobranças pagas registradas/i
  );
});
