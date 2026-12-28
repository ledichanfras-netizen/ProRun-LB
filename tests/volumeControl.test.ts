import test from 'node:test';
import assert from 'node:assert/strict';
import type { Athlete, AthletePlan, TrainingWeek } from '../types';
import {
  buildAnnualVolumeReport,
  buildAthleteVolumeSnapshot,
  buildTeamVolumeSummary,
  getAvailableVolumeYears,
} from '../utils/volumeControl';

function makeEmptyWeek(id: string, weekNumber: number, workouts: TrainingWeek['workouts']): TrainingWeek {
  return {
    id,
    weekNumber,
    phase: 'Base',
    totalVolume: workouts.reduce((s, w) => s + (w.distance || 0), 0),
    isVisible: true,
    workouts,
  };
}

const athleteA: Athlete = {
  id: 'ath-1',
  name: 'Leandro Barbosa',
  age: 34,
  weight: 70,
  height: 175,
  experience: 'Intermediário',
  email: 'leandro@test.com',
  metrics: { vdot: 48.4 },
  assessmentHistory: [],
  archivedPlans: [
    {
      id: 'arch-2025',
      name: 'Base 2025',
      startDate: '2025-11-03',
      endDate: '2025-11-09',
      specificGoal: '10K Sub 45',
      archivedAt: '2025-11-15T10:00:00.000Z',
      weeks: [
        makeEmptyWeek('w-2025-1', 1, [
          {
            day: 'Segunda',
            date: '2025-11-03',
            type: 'Rodagem',
            distance: 10,
            actualDistance: 10,
            actualDuration: '50:00',
            completed: true,
          },
        ]),
      ],
    },
    {
      id: 'arch-2026-jan',
      name: 'Base Jan 2026',
      startDate: '2026-01-05',
      endDate: '2026-01-11',
      specificGoal: 'Meia Maratona',
      archivedAt: '2026-02-01T10:00:00.000Z',
      weeks: [
        makeEmptyWeek('w-2026-jan', 1, [
          {
            day: 'Segunda',
            date: '2026-01-05',
            type: 'Rodagem',
            distance: 12,
            actualDistance: 12,
            actualDuration: '60:00',
            completed: true,
          },
          {
            day: 'Terça',
            date: '2026-01-06',
            type: 'Fortalecimento',
            distance: 0,
            actualDuration: '40:00',
            completed: true,
          },
          {
            day: 'Quarta',
            date: '2026-01-07',
            type: 'Descanso',
            distance: 0,
            completed: false,
          },
        ]),
      ],
    },
  ],
};

const planA: AthletePlan = {
  startDate: '2026-12-14',
  endDate: '2026-12-20',
  specificGoal: '10K Final',
  weeks: [
    makeEmptyWeek('w-cur-1', 1, [
      {
        day: 'Segunda',
        date: '2026-12-14',
        type: 'Intervalado',
        distance: 10,
        actualDistance: 10.5,
        actualDuration: '45:00',
        completed: true,
      },
      {
        day: 'Quarta',
        date: '2026-12-16',
        type: 'Longão',
        distance: 18,
        completed: false,
      },
    ]),
  ],
  freeRuns: [
    {
      id: 'fr-1',
      day: 'Terça',
      date: '2026-12-15',
      type: 'Regenerativo',
      distance: 0,
      actualDistance: 5.5,
      actualDuration: '33:00',
      completed: true,
    },
  ],
};

const athleteB: Athlete = {
  id: 'ath-2',
  name: '=HYPERLINK("evil") Maria',
  age: 29,
  weight: 58,
  height: 165,
  experience: 'Avançado',
  email: 'maria@test.com',
  metrics: { vdot: 52 },
  assessmentHistory: [],
};

const planB: AthletePlan = {
  startDate: '2026-12-14',
  endDate: '2026-12-20',
  weeks: [
    makeEmptyWeek('w-b-1', 1, [
      {
        day: 'Segunda',
        date: '2026-12-14',
        type: 'Rodagem',
        distance: 20,
        actualDistance: 20,
        actualDuration: '1:40:00',
        completed: true,
      },
    ]),
  ],
};

test('combines archived plans, active cycle, and free runs across years consistently', () => {
  const today = '2026-12-17';
  const years = getAvailableVolumeYears([athleteA], { [athleteA.id]: planA }, today);
  assert.deepEqual(years, [2026, 2025]);

  const snap2026 = buildAthleteVolumeSnapshot(athleteA, planA, today, { year: 2026 });
  // Planned 2026 km = 12 (Jan) + 10 (Dec 14) + 18 (Dec 16) = 40.0 km
  // Executed 2026 km = 12 (Jan) + 10.5 (Dec 14) + 5.5 (free Dec 15) = 28.0 km
  assert.equal(snap2026.summary.plannedKm, 40);
  assert.equal(snap2026.summary.executedKm, 28);
  assert.equal(snap2026.summary.workoutsCompleted, 4); // Jan Rodagem + Jan Fortalecimento + Dec Intervalado + Dec FreeRun
  assert.equal(snap2026.summary.plannedWorkouts, 4); // Jan Rodagem + Jan Fortalecimento + Dec Intervalado + Dec Longão
  assert.equal(snap2026.summary.completedPlanned, 3); // Jan Rodagem + Jan Fortalecimento + Dec Intervalado
  assert.equal(snap2026.summary.volumePct, 70); // 28 / 40 = 70%
  assert.equal(snap2026.summary.adherencePct, 75); // 3 / 4 = 75%

  const weeklySum = snap2026.weeklySeries.reduce((s, w) => s + w.executedKm, 0);
  const monthlySum = snap2026.monthlySeries.reduce((s, m) => s + m.executedKm, 0);
  assert.equal(weeklySum, 28);
  assert.equal(monthlySum, 28);
  assert.equal(snap2026.monthlySeries.length, 12);
  assert.equal(snap2026.monthlySeries[0].executedKm, 12);
  assert.equal(snap2026.monthlySeries[11].executedKm, 16);
  assert.equal(snap2026.monthlySeries[11].cumulativeExecutedKm, 28);

  // Annual series includes both 2025 and 2026
  assert.equal(snap2026.annualSeries.length, 2);
  assert.equal(snap2026.annualSeries[0].year, 2025);
  assert.equal(snap2026.annualSeries[0].executedKm, 10);
  assert.equal(snap2026.annualSeries[1].year, 2026);
  assert.equal(snap2026.annualSeries[1].executedKm, 28);
});

test('builds annual report with 12 months, shareText, and safe CSV export', () => {
  const report = buildAnnualVolumeReport(athleteA, planA, '2026-12-17', 2026);
  assert.equal(report.year, 2026);
  assert.equal(report.vdot, 48.4);
  assert.equal(report.months.length, 12);
  assert.equal(report.summary.peakMonthLabel, 'Dezembro');
  assert.equal(report.summary.peakMonthKm, 16);
  assert.match(report.shareText, /28\.0 km/);
  assert.ok(report.csvContent.startsWith('\uFEFF'));
  assert.match(report.csvContent, /"TOTAL ANUAL"/);
});

test('builds team consolidated volume summary with period filter and CSV injection neutralization', () => {
  const today = '2026-12-17';
  const plans = { [athleteA.id]: planA, [athleteB.id]: planB };

  const team2026 = buildTeamVolumeSummary([athleteA, athleteB], plans, today, { year: 2026 });
  assert.equal(team2026.totalExecutedKm, 48); // 28 + 20
  assert.equal(team2026.totalPlannedKm, 60); // 40 + 20
  assert.equal(team2026.avgAdherencePct, 80); // 48 / 60
  assert.equal(team2026.activeAthletesCount, 2);
  assert.equal(team2026.athleteRows.length, 2);
  assert.match(team2026.csvContent, /'=HYPERLINK\(""evil""\) Maria/);

  const teamDec = buildTeamVolumeSummary([athleteA, athleteB], plans, today, {
    year: 2026,
    monthFilter: '2026-12',
  });
  const rowA = teamDec.athleteRows.find((r) => r.athleteId === athleteA.id)!;
  assert.equal(rowA.plannedKm, 28); // 10 + 18 in Dec
  assert.equal(rowA.executedKm, 16); // 10.5 + 5.5 in Dec
});

test('caps adherencePct at 100% based on prescribed workouts even when volumePct exceeds 100%', () => {
  const overVolumePlan: AthletePlan = {
    startDate: '2026-12-01',
    endDate: '2026-12-14',
    weeks: [
      makeEmptyWeek('w-over-1', 1, [
        {
          day: 'Segunda',
          date: '2026-12-01',
          type: 'Rodagem',
          distance: 10,
          actualDistance: 12,
          actualDuration: '1:00:00',
          completed: true,
        },
        {
          day: 'Quarta',
          date: '2026-12-03',
          type: 'Longão',
          distance: 10,
          completed: false,
        },
      ]),
    ],
    freeRuns: [
      {
        id: 'fr-over-1',
        day: 'Sexta',
        date: '2026-12-05',
        type: 'Rodagem',
        distance: 0,
        actualDistance: 15,
        actualDuration: '1:20:00',
        completed: true,
      },
    ],
  };

  const snap = buildAthleteVolumeSnapshot(
    { ...athleteB, archivedPlans: [] },
    overVolumePlan,
    '2026-12-27',
    { year: 2026 }
  );
  // Volume: 27 / 20 = 135%, Prescribed adherence: 1 / 2 = 50%
  assert.equal(snap.summary.volumePct, 135);
  assert.equal(snap.summary.completedPlanned, 1);
  assert.equal(snap.summary.plannedWorkouts, 2);
  assert.equal(snap.summary.workoutsCompleted, 2);
  assert.equal(snap.summary.adherencePct, 50);
});
