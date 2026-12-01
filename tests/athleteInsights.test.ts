import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCoachTriageSummary,
  buildMonthlyEvolutionReport,
  computeConsistencyGoals,
  computeProgressTrackingSummary,
  computeRestingHrBaseline,
  computeRunnerPassportStats,
  computeUnifiedReadiness,
  computeZoneAdherence,
} from '../utils/athleteInsights';
import type { Athlete, AthletePlan } from '../types';

const today = '2026-11-30';

const makeAthlete = (patch: Partial<Athlete> = {}): Athlete =>
  ({
    id: 'ath-1',
    name: 'Mariana Silva',
    age: 32,
    weight: 60,
    height: 168,
    experience: 'Intermediário',
    email: 'mari@example.com',
    metrics: { vdot: 45 },
    assessmentHistory: [],
    readiness: 'ready',
    ...patch,
  } as Athlete);

test('computeRestingHrBaseline detects elevated morning HR against personal 14-day baseline', () => {
  const athlete = makeAthlete({
    readinessHistory: [
      { id: '1', date: '2026-11-25', sleepScore: 8, stressScore: 2, sorenessScore: 2, moodScore: 8, readinessScore: 85, restingHeartRate: 52 },
      { id: '2', date: '2026-11-26', sleepScore: 8, stressScore: 2, sorenessScore: 2, moodScore: 8, readinessScore: 85, restingHeartRate: 53 },
      { id: '3', date: '2026-11-28', sleepScore: 8, stressScore: 3, sorenessScore: 2, moodScore: 8, readinessScore: 80, restingHeartRate: 54 },
      { id: '4', date: today, sleepScore: 6, stressScore: 5, sorenessScore: 4, moodScore: 7, readinessScore: 65, restingHeartRate: 61 },
    ],
  });

  const baseline = computeRestingHrBaseline(athlete, today);
  assert.equal(baseline.latest, 61);
  assert.equal(baseline.baselineAvg, 53);
  assert.equal(baseline.delta, 8);
  assert.equal(baseline.status, 'elevated');
});

test('computeUnifiedReadiness combines subjective score, TSB freshness, and penalizes high resting HR spike', () => {
  const athlete = makeAthlete({
    lastReadiness: {
      date: today,
      sleepScore: 8,
      stressScore: 2,
      sorenessScore: 2,
      moodScore: 9,
      readinessScore: 88,
      restingHeartRate: 52,
    },
    readinessHistory: [
      { id: '1', date: '2026-11-24', sleepScore: 8, stressScore: 2, sorenessScore: 2, moodScore: 8, readinessScore: 85, restingHeartRate: 51 },
      { id: '2', date: '2026-11-27', sleepScore: 8, stressScore: 2, sorenessScore: 2, moodScore: 8, readinessScore: 85, restingHeartRate: 52 },
      { id: '3', date: today, sleepScore: 8, stressScore: 2, sorenessScore: 2, moodScore: 9, readinessScore: 88, restingHeartRate: 52 },
    ],
  });

  const summary = computeUnifiedReadiness(athlete, 5, today);
  assert.equal(summary.hasCheckinToday, true);
  assert.equal(summary.status, 'high');
  assert.equal(summary.score, 83);
  assert.equal(summary.restingHr.status, 'normal');

  const peakSummary = computeUnifiedReadiness(
    { ...athlete, lastReadiness: { ...athlete.lastReadiness!, readinessScore: 95 } },
    15,
    today
  );
  assert.equal(peakSummary.status, 'peak');

  const spikedSummary = computeUnifiedReadiness(
    {
      ...athlete,
      lastReadiness: { ...athlete.lastReadiness!, restingHeartRate: 60 },
      readinessHistory: athlete.readinessHistory!.map((e) =>
        e.date === today ? { ...e, restingHeartRate: 60 } : e
      ),
    },
    5,
    today
  );
  assert.equal(spikedSummary.restingHr.status, 'elevated');
  assert.ok(spikedSummary.score < summary.score);
});

test('computeZoneAdherence flags easy runs executed faster than Z1 target pace', () => {
  const athlete = makeAthlete({ metrics: { vdot: 45 } });
  // At VDOT 45, Z1 easy pace is ~5:43 - 6:43/km. Running 10km in 45:00 (4:30/km) is too_fast!
  const plan: AthletePlan = {
    startDate: '2026-11-23',
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 20,
        isVisible: true,
        workouts: [
          { day: 'Segunda', date: '2026-11-23', type: 'Regenerativo', distance: 10, actualDistance: 10, actualDuration: '45:00', completed: true },
          { day: 'Quarta', date: '2026-11-25', type: 'Rodagem', distance: 10, actualDistance: 10, actualDuration: '44:30', completed: true },
          { day: 'Sexta', date: '2026-11-27', type: 'Regenerativo', distance: 8, actualDistance: 8, actualDuration: '48:00', completed: true },
        ],
      },
    ],
  };

  const adherence = computeZoneAdherence(athlete, plan, today);
  assert.equal(adherence.evaluatedCount, 3);
  assert.equal(adherence.tooFastEasyCount, 2);
  assert.equal(adherence.onTargetCount, 1);
  assert.equal(adherence.adherencePct, 33);
  assert.ok(adherence.headline.includes('rápidas'));
});

test('computeRunnerPassportStats aggregates archived + current plans, race PRs, GPS best 1K, shoe and countdown', () => {
  const athlete = makeAthlete({
    raceResults: [
      {
        id: 'r1',
        name: '10K Cidade',
        date: '2026-10-12',
        location: 'SP',
        sport: 'run',
        format: 'Rua',
        status: 'finished',
        distanceKm: 10,
        officialTime: '46:20',
        category: '30-34',
        award: 'finish',
        stages: [],
        notes: '',
        coachNotes: '',
        conditions: '',
        targetTime: '',
        resultUrl: '',
        createdBy: 'ath-1',
        updatedBy: 'ath-1',
        updatedAt: '2026-10-12',
      },
    ],
    shoes: [
      {
        id: 'shoe-1',
        name: 'Corre 3',
        brand: 'Olympikus',
        category: 'daily',
        initialKm: 120,
        maxKm: 600,
        isDefault: true,
        createdAt: '2026-09-01',
      },
    ],
    archivedPlans: [
      {
        id: 'arch-1',
        name: 'Ciclo Outubro',
        startDate: '2026-10-05',
        endDate: '2026-11-01',
        specificGoal: '10K Sub 45',
        archivedAt: '2026-11-02',
        weeks: [
          {
            id: 'aw1',
            phase: 'Base',
            weekNumber: 1,
            totalVolume: 12,
            isVisible: true,
            workouts: [
              { day: 'Terça', date: '2026-10-06', type: 'Rodagem', distance: 12, actualDistance: 12, actualDuration: '01:06:00', completed: true },
            ],
          },
        ],
      },
    ],
  });

  const plan: AthletePlan = {
    startDate: '2026-11-16',
    endDate: '2026-12-20',
    specificGoal: 'Meia Maratona 2026',
    weeks: [
      {
        id: 'w1',
        phase: 'Construção',
        weekNumber: 1,
        totalVolume: 10,
        isVisible: true,
        workouts: [
          {
            day: 'Segunda',
            date: '2026-11-23',
            type: 'Rodagem',
            distance: 10,
            actualDistance: 10,
            actualDuration: '52:00',
            shoeId: 'shoe-1',
            completed: true,
            gpsRoute: {
              totalDistanceKm: 10,
              totalDurationSeconds: 3120,
              avgPace: '05:12',
              source: 'live_gps',
              recordedAt: '2026-11-23T07:00:00Z',
              kmSplits: [
                { km: 1, durationSeconds: 310, splitTimeSeconds: 310, pace: '05:10' },
                { km: 2, durationSeconds: 285, splitTimeSeconds: 285, pace: '04:45' },
              ],
            },
          },
        ],
      },
    ],
  };

  const stats = computeRunnerPassportStats(athlete, plan, today);
  assert.equal(stats.totalCompletedWorkouts, 2);
  assert.equal(stats.totalCompletedKm, 22);
  assert.equal(stats.gpsBest1k?.paceStr, '04:45');
  assert.equal(stats.officialRecords.find((r) => r.distanceKm === 10)?.time, '46:20');
  assert.equal(stats.primaryShoe?.label, 'Olympikus Corre 3');
  assert.equal(stats.goalCountdown.daysRemaining, 20);
});

test('buildMonthlyEvolutionReport summarizes month metrics and formats share text', () => {
  const athlete = makeAthlete({
    readinessHistory: [
      { id: '1', date: '2026-11-28', sleepScore: 8, stressScore: 2, sorenessScore: 2, moodScore: 8, readinessScore: 84 },
      { id: '2', date: today, sleepScore: 9, stressScore: 2, sorenessScore: 1, moodScore: 9, readinessScore: 90 },
    ],
  });
  const plan: AthletePlan = {
    startDate: '2026-11-23',
    specificGoal: '10K Sub 45',
    weeks: [
      {
        id: 'w1',
        phase: 'Construção',
        weekNumber: 1,
        totalVolume: 20,
        isVisible: true,
        workouts: [
          { day: 'Segunda', date: '2026-11-23', type: 'Rodagem', distance: 10, actualDistance: 10, actualDuration: '52:00', rpe: 6, completed: true },
          { day: 'Quarta', date: '2026-11-25', type: 'Intervalado', distance: 10, actualDistance: 10, actualDuration: '45:00', rpe: 8, completed: true },
        ],
      },
    ],
  };

  const report = buildMonthlyEvolutionReport(athlete, plan, today, '2026-11');
  assert.equal(report.totalKm, 20);
  assert.equal(report.workoutsCompleted, 2);
  assert.equal(report.adherencePct, 100);
  assert.equal(report.avgReadiness, 87);
  assert.equal(report.avgRpe, 7);
  assert.ok(report.shareText.includes('Mariana Silva'));
  assert.ok(report.shareText.includes('20.0 km'));
  assert.ok(report.shareText.includes('Índice de Corrida'));
  assert.ok(!report.shareText.includes('VDOT'));
});

test('buildCoachTriageSummary classifies athletes into urgent, pending, and ready buckets', () => {
  const urgentAth = makeAthlete({
    id: 'u1',
    name: 'Carlos Dor',
    lastReadiness: {
      date: today,
      sleepScore: 6,
      stressScore: 4,
      sorenessScore: 8,
      sorenessLocation: 'Panturrilha',
      moodScore: 6,
      readinessScore: 42,
    },
  });
  const pendingAth = makeAthlete({
    id: 'p1',
    name: 'Ana Sem Checkin',
    lastReadiness: undefined,
  });
  const readyAth = makeAthlete({
    id: 'r1',
    name: 'Lucas Pronto',
    lastReadiness: {
      date: today,
      sleepScore: 9,
      stressScore: 2,
      sorenessScore: 1,
      moodScore: 9,
      readinessScore: 92,
    },
  });
  const fastEasyAth = makeAthlete({
    id: 'f1',
    name: 'Pedro Apressado',
    metrics: { vdot: 45 },
    lastReadiness: {
      date: today,
      sleepScore: 8,
      stressScore: 3,
      sorenessScore: 2,
      moodScore: 8,
      readinessScore: 84,
    },
  });

  const makePublishedPlan = (date: string): AthletePlan => ({
    startDate: '2026-11-30',
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 8,
        isVisible: true,
        workouts: [{ day: 'Segunda', date, type: 'Rodagem', distance: 8, actualDistance: 8, actualDuration: '48:00', rpe: 5, completed: true }],
      },
    ],
  });

  const fastEasyPlan: AthletePlan = {
    startDate: '2026-11-23',
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 20,
        isVisible: true,
        workouts: [
          { day: 'Segunda', date: '2026-11-23', type: 'Regenerativo', distance: 10, actualDistance: 10, actualDuration: '45:00', rpe: 6, completed: true },
          { day: 'Quarta', date: '2026-11-25', type: 'Rodagem', distance: 10, actualDistance: 10, actualDuration: '44:30', rpe: 6, completed: true },
          { day: 'Segunda', date: today, type: 'Rodagem', distance: 8, actualDistance: 8, actualDuration: '48:00', rpe: 5, completed: true },
        ],
      },
    ],
  };

  const triage = buildCoachTriageSummary(
    [urgentAth, pendingAth, readyAth, fastEasyAth],
    {
      u1: makePublishedPlan(today),
      p1: makePublishedPlan(today),
      r1: makePublishedPlan(today),
      f1: fastEasyPlan,
    },
    today
  );

  assert.equal(triage.counts.urgent, 2);
  assert.equal(triage.counts.pending, 1);
  assert.equal(triage.counts.ready, 1);
  assert.equal(triage.items.find((i) => i.row.athlete.id === 'u1')?.bucket, 'urgent');
  assert.equal(triage.items.find((i) => i.row.athlete.id === 'p1')?.bucket, 'pending');
  const readyItem = triage.items.find((i) => i.row.athlete.id === 'r1');
  assert.equal(readyItem?.bucket, 'ready');
  assert.equal(readyItem?.readyForProgression, true);
  assert.ok(readyItem?.bucketReasons.some((r) => r.includes('Índice Aeróbico')));

  const fastEasyItem = triage.items.find((i) => i.row.athlete.id === 'f1');
  assert.equal(fastEasyItem?.bucket, 'urgent');
  assert.equal(fastEasyItem?.tooFastEasyCount, 2);
  assert.ok(fastEasyItem?.bucketReasons.some((r) => r.includes('Rodagens leves rápidas demais')));
});

test('computeConsistencyGoals computes weekly and monthly sessions and km targets accurately', () => {
  const athlete = makeAthlete({ gamification: { xp: 200, level: 2, streak: 4, longestStreak: 6, totalWorkouts: 10, achievements: [], goals: [] } });
  // today is Monday 2026-11-30
  const plan: AthletePlan = {
    startDate: '2026-11-23',
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 20,
        isVisible: true,
        workouts: [
          { day: 'Segunda', date: '2026-11-23', type: 'Rodagem', distance: 10, actualDistance: 10, completed: true },
          { day: 'Quarta', date: '2026-11-25', type: 'Intervalado', distance: 10, actualDistance: 10, completed: true },
        ],
      },
      {
        id: 'w2',
        phase: 'Base',
        weekNumber: 2,
        totalVolume: 18,
        isVisible: true,
        workouts: [
          { day: 'Segunda', date: '2026-11-30', type: 'Rodagem', distance: 8, actualDistance: 8, completed: true },
          { day: 'Quarta', date: '2026-12-02', type: 'Longão', distance: 10, completed: false },
        ],
      },
    ],
  };

  const goals = computeConsistencyGoals(athlete, plan, today);
  assert.equal(goals.weekly.completedSessions, 1);
  assert.equal(goals.weekly.plannedSessions, 2);
  assert.equal(goals.weekly.completedKm, 8);
  assert.equal(goals.weekly.plannedKm, 18);
  assert.equal(goals.weekly.remainingKm, 10);
  assert.equal(goals.monthly.completedKm, 28);
  assert.equal(goals.monthly.plannedKm, 28);
  assert.equal(goals.streak, 4);
});

test('computeProgressTrackingSummary builds real assessment evolution, 6-month volume, BMI, and strength exercises', () => {
  const athlete = makeAthlete({
    weight: 60,
    height: 168,
    assessmentHistory: [
      { id: 'a1', date: '2026-09-10', type: '3k', resultValue: '13:45', calculatedVdot: 42 },
      { id: 'a2', date: '2026-11-15', type: '3k', resultValue: '12:50', calculatedVdot: 46 },
    ],
  });
  const plan: AthletePlan = {
    startDate: '2026-11-23',
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 15,
        isVisible: true,
        workouts: [
          { day: 'Segunda', date: '2026-11-23', type: 'Rodagem', distance: 10, actualDistance: 10, actualDuration: '50:00', completed: true },
          {
            day: 'Terça',
            date: '2026-11-24',
            type: 'Fortalecimento',
            distance: 0,
            actualDuration: '40:00',
            completed: true,
            exercises: [{ id: 'e1', order: 1, name: 'Agachamento Búlgaro', sets: '3', reps: '10', load: '16 kg' }],
          },
        ],
      },
    ],
  };

  const summary = computeProgressTrackingSummary(athlete, plan, today);
  assert.equal(summary.currentVdot, 46);
  assert.equal(summary.vdotDelta, 4);
  assert.equal(summary.assessmentSeries.length, 2);
  assert.equal(summary.monthlyVolumeSeries.length, 6);
  assert.equal(summary.monthlyVolumeSeries[5].km, 10);
  assert.equal(summary.bmi, 21.3);
  assert.equal(summary.strengthExercises[0].name, 'Agachamento Búlgaro');
  assert.equal(summary.strengthExercises[0].latestLoad, '16 kg');
});
