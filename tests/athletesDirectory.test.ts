import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAthleteDirectory,
  filterAthleteDirectory,
  sortAthleteDirectory,
} from '../utils/athletesDirectory';
import type { Athlete, AthletePlan } from '../types';

const makeAthlete = (overrides: Partial<Athlete>): Athlete => ({
  id: 'ath-1',
  name: 'João Silva',
  age: 32,
  weight: 70,
  height: 175,
  experience: 'Intermediário',
  email: 'joao@example.com',
  metrics: { vdot: 45 },
  assessmentHistory: [],
  ...overrides,
});

test('athletesDirectory separates missing plans from low-adherence risk and detects pending coach feedback', () => {
  const today = '2026-12-02';
  const aNew = makeAthlete({ id: 'new', name: 'Ana Beatriz', experience: 'Iniciante' });
  const aRisk = makeAthlete({
    id: 'risk',
    name: 'Carlos Souza',
    experience: 'Avançado',
    lastReadiness: {
      date: today,
      sleepScore: 4,
      stressScore: 8,
      sorenessScore: 7,
      sorenessLocation: 'panturrilha',
      moodScore: 5,
      readinessScore: 42,
    },
  });
  const aFeedback = makeAthlete({ id: 'fb', name: 'Mariana Costa', experience: 'Elite' });

  const plans: Record<string, AthletePlan> = {
    risk: {
      startDate: '2026-11-30',
      specificGoal: 'Meia Maratona SP',
      weeks: [
        {
          id: 'w1',
          weekNumber: 1,
          phase: 'Base',
          totalVolume: 20,
          actualVolume: 5,
          isVisible: true,
          workouts: [
            { day: 'Segunda', date: '2026-11-30', type: 'Rodagem', distance: 5, completed: true, rpe: 6 },
            { day: 'Quarta', date: '2026-12-02', type: 'Limiar', distance: 8, completed: false },
            { day: 'Sexta', date: '2026-12-04', type: 'Rodagem', distance: 7, completed: false },
          ],
        },
      ],
    },
    fb: {
      startDate: '2026-11-23',
      specificGoal: '10K Sub-40',
      weeks: [
        {
          id: 'w1',
          weekNumber: 1,
          phase: 'Base',
          totalVolume: 15,
          actualVolume: 15,
          isVisible: true,
          workouts: [
            {
              day: 'Segunda',
              date: '2026-11-23',
              type: 'Rodagem',
              distance: 7,
              completed: true,
              feedback: 'Treino muito solto',
              coachFeedback: 'Ótimo!',
            },
            {
              day: 'Quarta',
              date: '2026-11-25',
              type: 'Intervalado',
              distance: 8,
              completed: true,
              feedback: 'Senti cansaço no último tiro',
            },
          ],
        },
        {
          id: 'w2',
          weekNumber: 2,
          phase: 'Construção',
          totalVolume: 16,
          actualVolume: 0,
          isVisible: true,
          workouts: [
            { day: 'Segunda', date: '2026-11-30', type: 'Rodagem', distance: 8, completed: true, rpe: 5 },
            { day: 'Quarta', date: '2026-12-02', type: 'Limiar', distance: 8, completed: false },
          ],
        },
      ],
    },
  };

  const items = buildAthleteDirectory([aNew, aRisk, aFeedback], plans, today);
  const newItem = items.find((i) => i.athlete.id === 'new')!;
  const riskItem = items.find((i) => i.athlete.id === 'risk')!;
  const fbItem = items.find((i) => i.athlete.id === 'fb')!;

  // Brand-new athlete without workouts needs a plan, NOT a false "risk" alert
  assert.equal(newItem.planStatus, 'no_plan');
  assert.equal(newItem.needsPlanAttention, true);
  assert.equal(newItem.adherenceRate, null);
  assert.equal(newItem.isAtRisk, false);

  // Risk athlete has low adherence + low readiness + soreness
  assert.equal(riskItem.isAtRisk, true);
  assert.equal(riskItem.adherenceRate, 33);
  assert.ok(riskItem.alertReasons.length >= 2);

  // Feedback athlete is in last week (ending_soon) and has 1 feedback awaiting coach reply
  assert.equal(fbItem.pendingFeedbackCount, 1);
  assert.equal(fbItem.planStatus, 'ending_soon');
  assert.equal(fbItem.goalLabel, '10K Sub-40');

  // Attention sort puts risk athlete first
  const sortedByAttention = sortAthleteDirectory(items, 'attention');
  assert.equal(sortedByAttention[0].athlete.id, 'risk');

  // Search ignores accents and matches goals
  assert.equal(filterAthleteDirectory(items, { search: 'maratona' })[0].athlete.id, 'risk');
  assert.equal(
    filterAthleteDirectory(buildAthleteDirectory([makeAthlete({ id: 'joao', name: 'João Pedro' })], {}, today), { search: 'joao' }).length,
    1
  );
  assert.equal(filterAthleteDirectory(items, { filterTab: 'feedback_pending' }).length, 1);
  assert.equal(filterAthleteDirectory(items, { filterTab: 'risk' }).length, 1);
  assert.equal(filterAthleteDirectory(items, { filterTab: 'needs_plan' }).length, 3);
});
