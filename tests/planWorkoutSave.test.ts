import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAuthoritativeFreeRunPlan,
  buildAuthoritativeWorkoutPlanUpdate,
  formatWorkoutSaveErrorMessage,
} from '../utils/planWorkoutSave';
import { hasRecordedGpsRoute } from '../utils/gpsUtils';
import { calculateShoeStats, getWorkoutShoeId, getWorkoutShoeName } from '../utils/shoeUtils';
import type { AthletePlan, FreeRun, RunningShoe } from '../types';

const GUARD_PLAN_WRITE_WORKOUT_FIELDS = new Set([
  'completed',
  'actualDistance',
  'actualDuration',
  'actualPace',
  'actualHeartRate',
  'actualCadence',
  'rpe',
  'notes',
  'gpsRoute',
  'completedAt',
  'feedback',
  'durationMinutes',
  'avgHeartRate',
  'sleepScore',
  'stressScore',
  'sorenessScore',
  'moodScore',
  'menstrualPhase',
  'readinessScore',
]);

function omitKeys(obj: Record<string, any>, excluded: Set<string>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!excluded.has(k)) out[k] = v;
  }
  return out;
}

/**
 * Mirrors prorun_private.guard_plan_write() from 20261108020400_prorun_cutover.sql
 */
function assertPassesLiveGuardPlanWrite(beforePlan: any | null, afterPlan: any) {
  const before = structuredClone(beforePlan ?? { weeks: [] });
  const after = structuredClone(afterPlan);
  delete before.freeRuns;
  delete after.freeRuns;

  const beforeWeeks = Array.isArray(before.weeks) ? before.weeks : [];
  const afterWeeks = Array.isArray(after.weeks) ? after.weeks : [];
  assert.equal(afterWeeks.length, beforeWeeks.length, 'weeks count must stay identical');

  for (let wi = 0; wi < beforeWeeks.length; wi++) {
    const bw = beforeWeeks[wi];
    const aw = afterWeeks[wi];
    const bWorkouts = bw.workouts || [];
    const aWorkouts = aw.workouts || [];
    assert.equal(aWorkouts.length, bWorkouts.length, `week ${wi} workouts count must stay identical`);

    for (let di = 0; di < bWorkouts.length; di++) {
      assert.deepEqual(
        omitKeys(aWorkouts[di], GUARD_PLAN_WRITE_WORKOUT_FIELDS),
        omitKeys(bWorkouts[di], GUARD_PLAN_WRITE_WORKOUT_FIELDS),
        `week ${wi} workout ${di} prescription fields must stay read-only`
      );
    }

    before.weeks[wi] = omitKeys(bw, new Set(['workouts', 'actualVolume']));
    after.weeks[wi] = omitKeys(aw, new Set(['workouts', 'actualVolume']));
  }

  assert.deepEqual(after, before, 'top-level and week-level prescription keys must stay read-only');
}

const sampleShoe: RunningShoe = {
  id: 'shoe-1',
  brand: 'Olympikus',
  name: 'Corre 4',
  category: 'daily',
  initialKm: 50,
  maxKm: 600,
  createdAt: '2026-11-01T00:00:00Z',
};

test('athlete workout completion passes live guard_plan_write even with hydrated UI plan and shoe selection', () => {
  const dbPlan = {
    startDate: '2026-11-23',
    trainingDays: [0, 2, 4],
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 10,
        actualVolume: 0,
        isVisible: true,
        workouts: [
          {
            day: 'Segunda-feira',
            type: 'Rodagem',
            distance: 5,
            customDescription: 'Rodagem leve 5km',
          },
          {
            day: 'Quarta-feira',
            type: 'Intervalado',
            distance: 5,
            customDescription: '8x200m',
          },
        ],
      },
    ],
  };

  // Simulated React state plan hydrated by fetchData() with extra null keys & stale fields
  const uiHydratedPlan: AthletePlan = {
    ...(structuredClone(dbPlan) as any),
    freeRuns: [],
    raceStrategy: null as any,
    motivationalMessage: null as any,
    specificGoal: null as any,
  };

  const { planForDb, planForUi, updatedWorkout } = buildAuthoritativeWorkoutPlanUpdate({
    dbPlan,
    fallbackPlan: uiHydratedPlan,
    weekIndex: 0,
    dayIndex: 1,
    isCoach: false,
    shoes: [sampleShoe],
    patch: {
      completed: true,
      feedback: 'Bom treino',
      rpe: 6,
      actualDistance: 5.2,
      actualDuration: '28:30',
      avgHeartRate: 162,
      gpsRoute: {
        polyline: 'abc',
        points: [[-23.5, -46.6], [-23.51, -46.61]],
        totalDistanceKm: 5.2,
        totalDurationSeconds: 1710,
        avgPace: '05:29',
        source: 'live_gps',
        recordedAt: '2026-11-29T18:00:00Z',
        completion: { rpe: 6, observations: 'Bom treino' },
        shoeId: 'shoe-1',
        shoeName: 'Olympikus Corre 4',
      },
      shoeId: 'shoe-1',
    },
  });

  // Must pass the exact Postgres trigger checks for non-coach athletes
  assertPassesLiveGuardPlanWrite(dbPlan, planForDb);

  // Shoe attribution must still be readable and counted in shoe stats
  assert.equal(getWorkoutShoeId(updatedWorkout), 'shoe-1');
  assert.equal(getWorkoutShoeName(updatedWorkout), 'Olympikus Corre 4');
  assert.equal(hasRecordedGpsRoute(updatedWorkout.gpsRoute), true);

  const shoeStats = calculateShoeStats(sampleShoe, planForUi);
  assert.equal(shoeStats.appKm, 5.2);
  assert.equal(shoeStats.totalKm, 55.2);
  assert.equal(shoeStats.workoutsCount, 1);
});

test('athlete manual workout completion with shoe stores shoe inside gpsRoute without faking recorded GPS route', () => {
  const dbPlan = {
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 8,
        actualVolume: 0,
        isVisible: true,
        workouts: [
          {
            day: 'Sexta-feira',
            type: 'Rodagem',
            distance: 8,
          },
        ],
      },
    ],
  };

  const { planForDb, planForUi, updatedWorkout } = buildAuthoritativeWorkoutPlanUpdate({
    dbPlan,
    fallbackPlan: { ...(dbPlan as any), freeRuns: [], raceStrategy: null },
    weekIndex: 0,
    dayIndex: 0,
    isCoach: false,
    shoes: [sampleShoe],
    patch: {
      completed: true,
      feedback: 'Esteira',
      rpe: 5,
      actualDistance: 8,
      actualDuration: '42:00',
      shoeId: 'shoe-1',
    },
  });

  assertPassesLiveGuardPlanWrite(dbPlan, planForDb);
  assert.equal(getWorkoutShoeId(updatedWorkout), 'shoe-1');
  assert.equal(hasRecordedGpsRoute(updatedWorkout.gpsRoute), false);
  assert.equal(calculateShoeStats(sampleShoe, planForUi).appKm, 8);
});

test('athlete free run save against missing dbPlan creates minimal plan passing guard_plan_write INSERT check', () => {
  const hydratedFallback: AthletePlan = {
    weeks: [],
    freeRuns: [],
    raceStrategy: null as any,
    motivationalMessage: null as any,
    specificGoal: null as any,
    startDate: null as any,
    trainingDays: null as any,
  };

  const run: FreeRun = {
    id: 'fr-1',
    day: 'domingo',
    date: '2026-11-29',
    type: 'Rodagem',
    customDescription: 'Corrida livre',
    completed: true,
    actualDistance: 6.4,
    actualDuration: '35:10',
    rpe: 6,
    feedback: 'Leve',
    shoeId: 'shoe-1',
    shoeName: 'Olympikus Corre 4',
  };

  const { planForDb, planForUi } = buildAuthoritativeFreeRunPlan({
    dbPlan: null,
    fallbackPlan: hydratedFallback,
    run,
  });

  assertPassesLiveGuardPlanWrite(null, planForDb);
  assert.equal(planForUi.freeRuns?.length, 1);
  assert.equal(calculateShoeStats(sampleShoe, planForUi).appKm, 6.4);
});

test('formatWorkoutSaveErrorMessage distinguishes expired auth session from generic connection failure', () => {
  assert.match(
    formatWorkoutSaveErrorMessage({ message: 'JWT expired', status: 401 }),
    /sessão expirou/i
  );
  assert.match(
    formatWorkoutSaveErrorMessage(new Error('Invalid Refresh Token: Refresh Token Not Found')),
    /sessão expirou/i
  );
  assert.match(
    formatWorkoutSaveErrorMessage(new Error('Failed to fetch')),
    /Não foi possível salvar/i
  );
});
