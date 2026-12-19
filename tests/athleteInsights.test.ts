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

test('computeZoneAdherence respects explicit description zone/pace, swapped customZones, and structured work steps', () => {
  const athlete = makeAthlete({
    metrics: { vdot: 45 },
    customZones: [
      { zone: 'Z1', name: 'Leve', description: '', minPace: '6:30', maxPace: '5:30', speedKmh: '' }, // intentionally swapped
      { zone: 'Z2', name: 'Aeróbico', description: '', minPace: '4:40', maxPace: '5:05', speedKmh: '' },
      { zone: 'Z3', name: 'Limiar', description: '', minPace: '4:20', maxPace: '4:35', speedKmh: '' },
      { zone: 'Z4', name: 'Intervalado', description: '', minPace: '4:00', maxPace: '4:15', speedKmh: '' },
      { zone: 'Z5', name: 'Velocidade', description: '', minPace: '3:40', maxPace: '3:55', speedKmh: '' },
    ],
  });

  const plan: AthletePlan = {
    startDate: '2026-11-23',
    weeks: [
      {
        id: 'w1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 30,
        isVisible: true,
        workouts: [
          // Rodagem explicitly prescribed in Z2 run at 4:50/km -> MUST be on_target
          {
            day: 'Segunda',
            date: '2026-11-23',
            type: 'Rodagem',
            customDescription: 'Rodagem Z2 contínua confortável',
            distance: 9,
            actualDistance: 9,
            actualDuration: '43:30',
            completed: true,
          },
          // Longão with explicit pace range in description -> MUST use 05:53-06:47
          {
            day: 'Terça',
            date: '2026-11-24',
            type: 'Longão',
            customDescription: 'Longão 8km ritmo 05:53 a 06:47 (Z2 construção)',
            distance: 8,
            actualDistance: 8,
            actualDuration: '49:36', // 6:12/km
            completed: true,
          },
          // Mixed interval WITHOUT completedSteps -> MUST be skipped instead of penalizing warmup/jogs
          {
            day: 'Quarta',
            date: '2026-11-25',
            type: 'Intervalado',
            customDescription: 'Aquecimento 1.5km • 4x (200m @ 4:18-4:28) • Desaquecimento 1km',
            distance: 5.4,
            actualDistance: 5.44,
            actualDuration: '31:57', // 5:52/km overall
            completed: true,
          },
          // Structured interval WITH completedSteps -> evaluate work steps only
          {
            day: 'Quinta',
            date: '2026-11-26',
            type: 'Intervalado',
            distance: 6,
            actualDistance: 6,
            actualDuration: '32:00',
            completed: true,
            structuredWorkout: {
              steps: [
                { id: 'wu', name: 'Aquecimento', type: 'warmup', targetType: 'distance', targetValue: 1500 },
                { id: 'i1', name: 'Tiro 1', type: 'interval', targetType: 'distance', targetValue: 1000, targetPaceMin: '4:05', targetPaceMax: '4:15' },
              ],
            },
            gpsRoute: {
              totalDistanceKm: 6,
              totalDurationSeconds: 1920,
              avgPace: '5:20 min/km',
              source: 'live_gps',
              recordedAt: '2026-11-26T10:00:00Z',
              completedSteps: [
                { stepId: 'wu', name: 'Aquecimento', type: 'warmup', targetType: 'distance', targetValue: 1500, completedDistanceMeters: 1500, completedDurationSeconds: 570, avgPace: '6:20' },
                { stepId: 'i1', name: 'Tiro 1', type: 'interval', targetType: 'distance', targetValue: 1000, completedDistanceMeters: 1000, completedDurationSeconds: 250, avgPace: '4:10' },
              ],
            },
          },
        ],
      },
    ],
  };

  const adherence = computeZoneAdherence(athlete, plan, today);
  assert.equal(adherence.evaluatedCount, 3); // mixed interval without splits skipped
  assert.equal(adherence.onTargetCount, 3);
  assert.equal(adherence.tooFastEasyCount, 0);
  assert.equal(adherence.adherencePct, 100);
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
  assert.equal(report.completedPlanned, 2);
  assert.equal(report.adherencePct, 100);
  assert.equal(report.avgReadiness, 87);
  assert.equal(report.avgRpe, 7);
  assert.equal(report.experienceLevel, 'Intermediário');
  assert.ok(!report.monthLabel.includes(' De '));
  assert.ok(report.shareText.includes('Mariana Silva'));
  assert.ok(report.shareText.includes('20.0 km'));
  assert.ok(report.shareText.includes('2 treinos concluídos'));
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

test('computeRunnerPassportStats rejects 00:08 GPS spike/partial splits and finds true fastest cumulative 1K', async () => {
  const { formatHoursMinutes } = await import('../utils/athleteInsights');
  const { formatTime } = await import('../utils/calculations');

  assert.equal(formatHoursMinutes(119.8), '2h 00m');
  assert.equal(formatTime(4.995), '5:00');

  const athlete = makeAthlete({
    archivedPlans: [
      {
        id: 'arch-old',
        name: 'Ciclo Antigo',
        startDate: '2026-10-01',
        endDate: '2026-10-31',
        specificGoal: '10K',
        archivedAt: '2026-11-01',
        weeks: [
          {
            id: 'w-old',
            phase: 'Base',
            weekNumber: 1,
            totalVolume: 6,
            isVisible: true,
            workouts: [
              // Cycling GPS split should never count toward runner 1K PR
              {
                day: 'Domingo',
                date: '2026-10-11',
                type: 'Ciclismo',
                distance: 20,
                actualDistance: 20,
                actualDuration: '40:00',
                completed: true,
                gpsRoute: {
                  totalDistanceKm: 20,
                  totalDurationSeconds: 2400,
                  avgPace: '02:00',
                  source: 'live_gps',
                  recordedAt: '2026-10-11T08:00:00Z',
                  kmSplits: [{ km: 1, durationSeconds: 120, splitTimeSeconds: 120, pace: '02:00', paceSeconds: 120 }],
                },
              },
              // Reproduces the 00:08 bug: partial/glitch split with cumulative splitTimeSeconds > 120
              {
                day: 'Segunda',
                date: '2026-10-12',
                type: 'Rodagem',
                distance: 2,
                actualDistance: 2.13,
                actualDuration: '11:01',
                completed: true,
                gpsRoute: {
                  totalDistanceKm: 2.13,
                  totalDurationSeconds: 661,
                  avgPace: '05:10',
                  source: 'live_gps',
                  recordedAt: '2026-10-12T08:00:00Z',
                  kmSplits: [
                    { km: 1, durationSeconds: 330, splitTimeSeconds: 330, pace: '05:30', paceSeconds: 330 },
                    { km: 2, durationSeconds: 8, splitTimeSeconds: 210, pace: '00:08', paceSeconds: 8 },
                    { km: 2.1, durationSeconds: 1, splitTimeSeconds: 661, pace: '00:08', paceSeconds: 8 },
                  ],
                },
              },
            ],
          },
        ],
      },
    ],
  });

  const plan: AthletePlan = {
    startDate: '2026-11-23',
    weeks: [
      {
        id: 'w1',
        phase: 'Construção',
        weekNumber: 1,
        totalVolume: 5,
        isVisible: true,
        workouts: [
          {
            day: 'Quarta',
            date: '2026-11-25',
            type: 'Limiar',
            distance: 5,
            actualDistance: 5.25,
            actualDuration: '26:10',
            completed: true,
            gpsRoute: {
              totalDistanceKm: 5.25,
              totalDurationSeconds: 1570,
              avgPace: '04:59',
              source: 'live_gps',
              recordedAt: '2026-11-25T07:00:00Z',
              // Cumulative splitTimeSeconds on KM 2 (605s) and KM 3 (875s); fastest split is KM 3 (270s = 04:30)
              // Plus a legacy mislabeled trailing partial split (km: 6 on 5.25 km run, 160s for 0.25km = 10:40/km)
              kmSplits: [
                { km: 1, durationSeconds: 335, splitTimeSeconds: 335, pace: '05:35', paceSeconds: 335 },
                { km: 2, durationSeconds: 290, splitTimeSeconds: 625, pace: '04:50', paceSeconds: 290 },
                { km: 3, durationSeconds: 270, splitTimeSeconds: 895, pace: '04:30', paceSeconds: 270 },
                { km: 4, durationSeconds: 300, splitTimeSeconds: 1195, pace: '05:00', paceSeconds: 300 },
                { km: 5, durationSeconds: 215, splitTimeSeconds: 1410, pace: '03:35', paceSeconds: 215 }, //Wait: 3:35 -> faster! Let's make KM 5 slower so KM 3 wins, or expect 03:35? Let's make KM 5 = 315s so KM 3 (04:30) is unambiguously best
              ],
            },
          },
        ],
      },
    ],
  };
  // Adjust KM 5 to 315s and add trailing partial split km: 6 (160s for 0.25 km -> pace 10:40)
  plan.weeks[0].workouts[0].gpsRoute!.kmSplits![4] = { km: 5, durationSeconds: 315, splitTimeSeconds: 1510, pace: '05:15', paceSeconds: 315 };
  plan.weeks[0].workouts[0].gpsRoute!.kmSplits!.push({ km: 6, durationSeconds: 160, splitTimeSeconds: 1670, pace: '10:40', paceSeconds: 640 });

  const stats = computeRunnerPassportStats(athlete, plan, today);
  assert.equal(stats.gpsBest1k?.paceStr, '04:30');
  assert.equal(stats.gpsBest1k?.date, '2026-11-25');
});

test('computeRunnerPassportStats finds best continuous 1K across KM boundary from telemetrySamples while ignoring GPS spikes', () => {
  const athlete = makeAthlete();
  const plan: AthletePlan = {
    startDate: '2026-11-23',
    weeks: [
      {
        id: 'w1',
        phase: 'Construção',
        weekNumber: 1,
        totalVolume: 3,
        isVisible: true,
        workouts: [
          {
            day: 'Sexta',
            date: '2026-11-27',
            type: 'Intervalado',
            distance: 3,
            actualDistance: 3,
            actualDuration: '14:30',
            completed: true,
            gpsRoute: {
              totalDistanceKm: 3,
              totalDurationSeconds: 870,
              avgPace: '04:50',
              source: 'live_gps',
              recordedAt: '2026-11-27T07:00:00Z',
              // KM 1 = 5:30, KM 2 = 4:50, KM 3 = 4:10? Wait: 0.5..1.5 km is fast 4:00 (240s) even if KM 1 is 5:00 & KM 2 is 4:40
              kmSplits: [
                { km: 1, durationSeconds: 300, splitTimeSeconds: 300, pace: '05:00', paceSeconds: 300 },
                { km: 2, durationSeconds: 280, splitTimeSeconds: 580, pace: '04:40', paceSeconds: 280 },
                { km: 3, durationSeconds: 290, splitTimeSeconds: 870, pace: '04:50', paceSeconds: 290 },
              ],
              telemetrySamples: [
                { distanceKm: 0.0, durationSeconds: 0, paceSeconds: 360, paceFormatted: '06:00', cadenceSpm: 168, calories: 0 },
                { distanceKm: 0.5, durationSeconds: 180, paceSeconds: 360, paceFormatted: '06:00', cadenceSpm: 168, calories: 30 },
                { distanceKm: 1.0, durationSeconds: 300, paceSeconds: 300, paceFormatted: '05:00', cadenceSpm: 175, calories: 60 },
                { distanceKm: 1.5, durationSeconds: 420, paceSeconds: 280, paceFormatted: '04:40', cadenceSpm: 180, calories: 90 },
                // Continuous 0.5km -> 1.5km is 1.0 km in 240s (04:00)!
                // Inject a GPS teleport spike at 1.8km in +2s (must be ignored by anti-spike filter)
                { distanceKm: 1.8, durationSeconds: 422, paceSeconds: 234, paceFormatted: '03:54', cadenceSpm: 180, calories: 110 },
                { distanceKm: 2.0, durationSeconds: 580, paceSeconds: 290, paceFormatted: '04:50', cadenceSpm: 174, calories: 120 },
              ],
            },
          },
        ],
      },
    ],
  };

  const stats = computeRunnerPassportStats(athlete, plan, today);
  assert.equal(stats.gpsBest1k?.paceStr, '04:00');
  assert.equal(stats.gpsBest1k?.date, '2026-11-27');
});

