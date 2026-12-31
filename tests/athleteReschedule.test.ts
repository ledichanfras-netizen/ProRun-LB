import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ATHLETE_RESCHEDULE_RPC_SQL,
  AthleteRescheduleError,
  isMissingRescheduleRpcError,
  rescheduleWorkoutAsAthlete,
} from '../utils/athleteReschedule';

describe('isMissingRescheduleRpcError', () => {
  it('detects missing PostgREST/Postgres RPC errors', () => {
    assert.equal(
      isMissingRescheduleRpcError({
        code: 'PGRST202',
        message: 'Could not find the function public.prorun_athlete_reschedule_workout',
      }),
      true
    );
    assert.equal(isMissingRescheduleRpcError({ code: '42883', message: 'does not exist' }), true);
    assert.equal(
      isMissingRescheduleRpcError({ code: 'P0001', message: 'Posição de treino inválida.' }),
      false
    );
  });
});

describe('rescheduleWorkoutAsAthlete', () => {
  it('calls prorun_athlete_reschedule_workout without passing athlete_id and returns updated plan', async () => {
    let capturedFn = '';
    let capturedArgs: Record<string, unknown> = {};
    const mockPlan = { weeks: [{ workouts: [] }] };

    const result = await rescheduleWorkoutAsAthlete({
      rpc: async (fn, args) => {
        capturedFn = fn;
        capturedArgs = args;
        return { data: mockPlan, error: null };
      },
      fromWeekIndex: 1,
      fromDayIndex: 2,
      toWeekIndex: 1,
      toDayIndex: 4,
      newDateStr: '2027-01-08',
    });

    assert.equal(capturedFn, 'prorun_athlete_reschedule_workout');
    assert.deepEqual(capturedArgs, {
      p_from_week: 1,
      p_from_day: 2,
      p_to_week: 1,
      p_to_day: 4,
      p_target_date: '2027-01-08',
    });
    assert.equal('p_athlete_id' in capturedArgs, false);
    assert.deepEqual(result, mockPlan);
  });

  it('throws AthleteRescheduleError with needsSetup=true when RPC is not installed', async () => {
    await assert.rejects(
      () =>
        rescheduleWorkoutAsAthlete({
          rpc: async () => ({
            data: null,
            error: {
              code: 'PGRST202',
              message: 'Could not find the function public.prorun_athlete_reschedule_workout',
            },
          }),
          fromWeekIndex: 0,
          fromDayIndex: 0,
          toWeekIndex: 0,
          toDayIndex: 1,
        }),
      (err: unknown) => {
        assert.ok(err instanceof AthleteRescheduleError);
        assert.equal(err.needsSetup, true);
        return true;
      }
    );
  });
});

describe('ATHLETE_RESCHEDULE_RPC_SQL security invariants', () => {
  it('enforces auth.uid, athlete role, row locking, safe search_path, and strict grants', () => {
    assert.match(
      ATHLETE_RESCHEDULE_RPC_SQL,
      /create or replace function public\.prorun_athlete_reschedule_workout/i
    );
    assert.match(ATHLETE_RESCHEDULE_RPC_SQL, /security definer/i);
    assert.match(ATHLETE_RESCHEDULE_RPC_SQL, /set search_path = ''/i);
    assert.match(ATHLETE_RESCHEDULE_RPC_SQL, /auth\.uid\(\)/i);
    assert.match(ATHLETE_RESCHEDULE_RPC_SQL, /v_actor\.role <> 'athlete'/i);
    assert.match(ATHLETE_RESCHEDULE_RPC_SQL, /for update/i);
    assert.match(
      ATHLETE_RESCHEDULE_RPC_SQL,
      /revoke all on function public\.prorun_athlete_reschedule_workout/i
    );
    assert.match(
      ATHLETE_RESCHEDULE_RPC_SQL,
      /grant execute on function public\.prorun_athlete_reschedule_workout\(integer, integer, integer, integer, text\) to authenticated/i
    );
    assert.doesNotMatch(ATHLETE_RESCHEDULE_RPC_SQL, /p_athlete_id/i);
  });
});
