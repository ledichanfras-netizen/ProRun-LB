import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAuthoritativeCoachFeedbackUpdate,
  buildAuthoritativeFreeRunDeletion,
  buildAuthoritativeFreeRunPlan,
  buildAuthoritativeWorkoutPlanUpdate,
  buildAuthoritativeWorkoutUnlinkExecution,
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

test('buildAuthoritativeCoachFeedbackUpdate persists reply on planned workout and freeRun without breaking athlete guard_plan_write', () => {
  const dbPlan = {
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 8,
        actualVolume: 8,
        isVisible: true,
        workouts: [
          {
            day: 'Quarta-feira',
            type: 'Rodagem',
            distance: 8,
            actualDistance: 8,
            actualDuration: '44:00',
            completed: true,
            feedback: 'Ritmo confortável',
            rpe: 5,
          },
        ],
      },
    ],
    freeRuns: [
      {
        id: 'fr-coach-1',
        day: 'sábado',
        date: '2026-11-28',
        type: 'Rodagem',
        customDescription: 'Corrida no parque',
        completed: true,
        actualDistance: 5,
        actualDuration: '28:00',
      },
    ],
  };

  const plannedReply = buildAuthoritativeCoachFeedbackUpdate({
    dbPlan,
    weekIndex: 0,
    dayIndex: 0,
    coachFeedback: 'Excelente controle de ritmo nessa rodagem!',
    coachReaction: '🔥',
    coachFeedbackAt: '2026-11-30T10:00:00Z',
  });

  assert.equal(plannedReply.planForUi.weeks[0].workouts[0].coachFeedback, 'Excelente controle de ritmo nessa rodagem!');
  assert.equal(plannedReply.planForUi.weeks[0].workouts[0].coachReaction, '🔥');

  // If the athlete later edits their RPE/feedback on that workout, coach fields stay intact and guard_plan_write passes
  const athleteLaterEdit = buildAuthoritativeWorkoutPlanUpdate({
    dbPlan: plannedReply.planForDb,
    fallbackPlan: plannedReply.planForUi,
    weekIndex: 0,
    dayIndex: 0,
    isCoach: false,
    patch: {
      completed: true,
      feedback: 'Ritmo confortável e solto',
      rpe: 4,
    },
  });
  assertPassesLiveGuardPlanWrite(plannedReply.planForDb, athleteLaterEdit.planForDb);
  assert.equal(athleteLaterEdit.planForUi.weeks[0].workouts[0].coachFeedback, 'Excelente controle de ritmo nessa rodagem!');

  const freeReply = buildAuthoritativeCoachFeedbackUpdate({
    dbPlan: plannedReply.planForDb,
    isFreeRun: true,
    freeRunId: 'fr-coach-1',
    coachFeedback: 'Ótimo giro leve!',
    coachReaction: '👏',
    coachFeedbackAt: '2026-11-30T11:00:00Z',
  });
  assert.equal(freeReply.planForUi.freeRuns?.[0].coachFeedback, 'Ótimo giro leve!');
  assert.equal(freeReply.planForUi.freeRuns?.[0].coachReaction, '👏');
});

test('Strava export metadata inside gpsRoute passes guard_plan_write and is preserved across athlete edits', () => {
  const dbPlan = {
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 6,
        actualVolume: 6,
        isVisible: true,
        workouts: [
          {
            day: 'Terça-feira',
            type: 'Rodagem',
            distance: 6,
            actualDistance: 6,
            actualDuration: '32:00',
            completed: true,
            feedback: 'Esteira',
          },
        ],
      },
    ],
  };

  const exportedUpdate = buildAuthoritativeWorkoutPlanUpdate({
    dbPlan,
    fallbackPlan: { ...(dbPlan as any), freeRuns: [] },
    weekIndex: 0,
    dayIndex: 0,
    isCoach: false,
    patch: {
      completed: true,
      feedback: 'Esteira',
      actualDistance: 6,
      actualDuration: '32:00',
      gpsRoute: {
        stravaExportedId: 12345678,
        stravaExportedAt: '2026-11-30T12:00:00Z',
      },
    },
  });

  assertPassesLiveGuardPlanWrite(dbPlan, exportedUpdate.planForDb);
  assert.equal(hasRecordedGpsRoute(exportedUpdate.updatedWorkout.gpsRoute), false);
  assert.equal(exportedUpdate.updatedWorkout.gpsRoute.stravaExportedId, 12345678);

  const afterClearingShoe = buildAuthoritativeWorkoutPlanUpdate({
    dbPlan: exportedUpdate.planForDb,
    fallbackPlan: exportedUpdate.planForUi,
    weekIndex: 0,
    dayIndex: 0,
    isCoach: false,
    shoes: [sampleShoe],
    patch: {
      completed: true,
      feedback: 'Esteira ajustada',
      shoeId: null,
    },
  });

  assertPassesLiveGuardPlanWrite(exportedUpdate.planForDb, afterClearingShoe.planForDb);
  assert.equal(afterClearingShoe.updatedWorkout.gpsRoute.stravaExportedId, 12345678);
});

test('compacts oversized GPS points and telemetrySamples across new and existing routes before DB upsert', () => {
  const bigPoints: [number, number][] = Array.from({ length: 800 }, (_, i) => [
    -23.5 - i * 0.0001,
    -46.6 - i * 0.0001,
  ]);
  const bigTelemetry = Array.from({ length: 1200 }, (_, i) => ({
    distanceKm: Number((i * 0.006).toFixed(3)),
    durationSeconds: i,
    paceSeconds: 300,
    paceFormatted: '05:00',
    heartRate: 145 + (i % 35),
    altitudeMeters: 750 + (i % 10),
  }));

  const legacyDbPlan = {
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 10,
        actualVolume: 8,
        isVisible: true,
        workouts: [
          {
            day: 'Terça-feira',
            type: 'Rodagem',
            distance: 10,
            completed: true,
            actualDistance: 8,
            gpsRoute: {
              points: bigPoints,
              telemetrySamples: bigTelemetry,
              totalDistanceKm: 8,
              totalDurationSeconds: 1200,
              avgPace: '05:00',
              source: 'strava_sync',
            },
          },
        ],
      },
    ],
    freeRuns: [],
  };

  const { planForDb } = buildAuthoritativeFreeRunPlan({
    dbPlan: legacyDbPlan,
    fallbackPlan: legacyDbPlan as unknown as AthletePlan,
    run: {
      id: 'strava_999',
      day: '',
      date: '2026-12-24',
      type: 'Intervalado',
      customDescription: '2km aq + 4x800m',
      completed: true,
      actualDistance: 7.96,
      actualDuration: '16:41',
      gpsRoute: {
        polyline: 'mockpoly',
        points: bigPoints,
        telemetrySamples: bigTelemetry,
        totalDistanceKm: 7.96,
        totalDurationSeconds: 1001,
        avgPace: '02:06',
        source: 'strava_sync',
      },
    } as FreeRun,
  });

  assertPassesLiveGuardPlanWrite(legacyDbPlan, planForDb);

  const existingRoute = planForDb.weeks[0].workouts[0].gpsRoute;
  assert.equal(existingRoute.points, undefined);
  assert.ok(typeof existingRoute.polyline === 'string' && existingRoute.polyline.length > 0);
  assert.ok(existingRoute.telemetrySamples.length <= 150);

  const newRunRoute = planForDb.freeRuns[0].gpsRoute;
  assert.equal(newRunRoute.points, undefined);
  assert.equal(newRunRoute.polyline, 'mockpoly');
  assert.ok(newRunRoute.telemetrySamples.length <= 150);
  assert.equal(hasRecordedGpsRoute(newRunRoute), true);
});

test('buildAuthoritativeFreeRunDeletion removes only targeted free run and passes guard_plan_write', () => {
  const dbPlan = {
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 10,
        actualVolume: 0,
        isVisible: true,
        workouts: [{ day: 'Terça-feira', type: 'Rodagem', distance: 10, completed: false }],
      },
    ],
    freeRuns: [
      {
        id: 'strava_wrong',
        day: 'Quarta',
        date: '2026-12-24',
        type: 'Ciclismo',
        customDescription: 'Pedal por engano',
        completed: true,
        actualDistance: 40,
      },
      {
        id: 'strava_keep',
        day: 'Quinta',
        date: '2026-12-25',
        type: 'Rodagem',
        customDescription: 'Rodagem solta',
        completed: true,
        actualDistance: 6,
      },
    ],
  };

  const deletion = buildAuthoritativeFreeRunDeletion({
    dbPlan,
    fallbackPlan: dbPlan as unknown as AthletePlan,
    freeRunId: 'strava_wrong',
  });

  assert.equal(deletion.removed, true);
  assertPassesLiveGuardPlanWrite(dbPlan, deletion.planForDb);
  assert.equal(deletion.planForDb.freeRuns.length, 1);
  assert.equal(deletion.planForDb.freeRuns[0].id, 'strava_keep');
  assert.equal(deletion.planForDb.weeks[0].workouts[0].distance, 10);

  const idempotent = buildAuthoritativeFreeRunDeletion({
    dbPlan: deletion.planForDb,
    fallbackPlan: deletion.planForUi,
    freeRunId: 'strava_wrong',
  });
  assert.equal(idempotent.removed, false);
  assert.equal(idempotent.planForDb.freeRuns.length, 1);
});

test('buildAuthoritativeWorkoutUnlinkExecution clears Strava data while preserving prescription and passing guard_plan_write', () => {
  const dbPlan = {
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 10,
        actualVolume: 40,
        isVisible: true,
        workouts: [
          {
            day: 'Quarta-feira',
            date: '2026-12-23',
            type: 'Rodagem',
            distance: 10,
            customDescription: 'Rodagem leve 10km',
            completed: true,
            feedback: 'Importado do Strava',
            rpe: 5,
            actualDistance: 40,
            actualDuration: '01:20:00',
            avgHeartRate: 142,
            gpsRoute: {
              polyline: 'bike_poly',
              stravaActivityId: 123456789,
              source: 'strava_sync',
              totalDistanceKm: 40,
            },
          },
        ],
      },
    ],
    freeRuns: [],
  };

  const result = buildAuthoritativeWorkoutUnlinkExecution({
    dbPlan,
    fallbackPlan: dbPlan as unknown as AthletePlan,
    weekIndex: 0,
    dayIndex: 0,
  });

  assertPassesLiveGuardPlanWrite(dbPlan, result.planForDb);
  const cleaned = result.planForDb.weeks[0].workouts[0];
  assert.equal(cleaned.completed, false);
  assert.equal(cleaned.feedback, '');
  assert.equal(cleaned.rpe, 0);
  assert.equal(cleaned.actualDistance, undefined);
  assert.equal(cleaned.actualDuration, undefined);
  assert.equal(cleaned.avgHeartRate, undefined);
  assert.equal(cleaned.gpsRoute, undefined);
  // Prescription stays untouched
  assert.equal(cleaned.type, 'Rodagem');
  assert.equal(cleaned.distance, 10);
  assert.equal(cleaned.customDescription, 'Rodagem leve 10km');
  assert.equal(result.planForDb.weeks[0].actualVolume, 0);
});
