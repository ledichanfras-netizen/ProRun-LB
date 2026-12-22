import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthletePlan, TrainingWeek } from '../types';
import { buildCycleOrganizationSnapshot } from '../utils/cyclePeriodizationChart';

type WorkoutSession = TrainingWeek['workouts'][number];

const makeWorkout = (overrides: Partial<WorkoutSession> = {}): WorkoutSession => ({
  day: 'Segunda-feira',
  type: 'Rodagem',
  customDescription: 'Rodagem leve Z2',
  distance: 8,
  ...overrides,
});

const makeWeek = (
  weekNumber: number,
  phase: TrainingWeek['phase'],
  workouts: WorkoutSession[],
  overrides: Partial<TrainingWeek> = {}
): TrainingWeek => ({
  id: `w-${weekNumber}`,
  weekNumber,
  phase,
  totalVolume: workouts.reduce((s, w) => s + (w.distance || 0), 0),
  isVisible: true,
  workouts,
  ...overrides,
});

test('buildCycleOrganizationSnapshot groups Base, Construção, Pico/Polimento, and post-race Transition periods', () => {
  const plan: AthletePlan = {
    startDate: '2026-09-07',
    raceDistance: '21km',
    weeks: [
      makeWeek(1, 'Base', [
        makeWorkout({ type: 'Regenerativo', customDescription: 'Z1 leve', distance: 6, completed: true, actualDistance: 6.2 }),
        makeWorkout({ type: 'Rodagem', customDescription: 'Z2 aeróbio', distance: 10, completed: true, actualDistance: 10 }),
      ]),
      makeWeek(2, 'Base', [
        makeWorkout({ type: 'Rodagem', customDescription: 'Z2', distance: 12 }),
        makeWorkout({ type: 'Longão', customDescription: 'Z2 longo', distance: 16 }),
      ]),
      makeWeek(3, 'Construção', [
        makeWorkout({ type: 'Limiar', customDescription: '3x10min Z4', distance: 12 }),
        makeWorkout({ type: 'Longão', customDescription: 'Progressivo Z3', distance: 18 }),
      ]),
      makeWeek(4, 'Pico', [
        makeWorkout({ type: 'Intervalado', customDescription: '6x1000m Z5', distance: 10 }),
        makeWorkout({ type: 'Limiar', customDescription: 'Z4 contínuo', distance: 12 }),
      ]),
      makeWeek(5, 'Polimento', [
        makeWorkout({ type: 'Rodagem', customDescription: 'Soltura Z2', distance: 6 }),
        makeWorkout({ type: 'Prova', customDescription: 'Meia Maratona', distance: 21.1 }),
      ]),
      makeWeek(6, 'Base', [
        makeWorkout({ type: 'Regenerativo', customDescription: 'Recuperação pós-prova Z1', distance: 5 }),
      ]),
    ],
  };

  const snapshot = buildCycleOrganizationSnapshot(plan);

  assert.equal(snapshot.weeks.length, 6);
  assert.deepEqual(
    snapshot.weeks.map((w) => w.periodKey),
    ['prep_general', 'prep_general', 'prep_specific', 'competitive', 'competitive', 'transition']
  );

  // Intensity should climb from Prep Geral -> Prep Específica -> Competitivo, then drop in Transição
  assert.ok(snapshot.weeks[0].intensityPct < snapshot.weeks[2].intensityPct);
  assert.ok(snapshot.weeks[2].intensityPct < snapshot.weeks[3].intensityPct);
  assert.ok(snapshot.weeks[5].intensityPct < snapshot.weeks[4].intensityPct);

  // Banner segments merge contiguous weeks properly
  assert.equal(snapshot.segments.length, 4);
  assert.equal(snapshot.segments[0].weekRangeLabel, 'S1–S2');
  assert.equal(snapshot.segments[1].weekRangeLabel, 'S3');
  assert.equal(snapshot.segments[2].weekRangeLabel, 'S4–S5');
  assert.equal(snapshot.segments[3].weekRangeLabel, 'S6');

  // Race week detection
  assert.equal(snapshot.weeks[4].hasRace, true);
  assert.equal(snapshot.weeks[4].raceLabel, '21km');

  // Executed km respects actualDistance
  assert.equal(snapshot.weeks[0].executedKm, 16.2);
  assert.equal(snapshot.totalPlannedKm, 128.1);
  assert.equal(snapshot.totalExecutedKm, 16.2);
});
