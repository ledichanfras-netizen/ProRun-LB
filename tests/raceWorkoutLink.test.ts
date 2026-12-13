import test from 'node:test';
import assert from 'node:assert/strict';
import type { Athlete, AthletePlan } from '../types';
import { encodePolyline } from '../utils/gpsUtils';
import {
  buildLinkableWorkouts,
  findLinkedWorkout,
  formatLinkableWorkoutOptionLabel,
} from '../utils/raceWorkoutLink';

test('buildLinkableWorkouts includes current, free-run, and archived completed workouts', () => {
  const polyline = encodePolyline([
    [-23.5505, -46.6333],
    [-23.5515, -46.6343],
  ]);

  const athlete: Athlete = {
    id: 'ath-1',
    name: 'Atleta Teste',
    age: 34,
    weight: 70,
    height: 175,
    experience: 'Intermediário',
    email: 'atleta@teste.com',
    metrics: { vdot: 48 },
    assessmentHistory: [],
    archivedPlans: [
      {
        id: 'arch-1',
        name: 'Ciclo 10km Outubro',
        startDate: '2026-10-05',
        endDate: '2026-10-25',
        specificGoal: '10km Sub 48',
        archivedAt: '2026-11-01T10:00:00Z',
        weeks: [
          {
            id: 'w-arch-1',
            phase: 'Pico',
            weekNumber: 1,
            totalVolume: 20,
            isVisible: true,
            workouts: [
              {
                day: 'Segunda-feira',
                type: 'Rodagem',
                distance: 6,
                completed: false,
              },
              { day: 'Terça-feira', type: 'Descanso', completed: false },
              { day: 'Quarta-feira', type: 'Descanso', completed: false },
              { day: 'Quinta-feira', type: 'Descanso', completed: false },
              { day: 'Sexta-feira', type: 'Descanso', completed: false },
              { day: 'Sábado', type: 'Descanso', completed: false },
              {
                day: 'Domingo',
                type: 'Prova',
                distance: 10,
                actualDistance: 10.1,
                actualDuration: '00:47:40',
                completed: true,
                gpsRoute: {
                  polyline,
                  totalDistanceKm: 10.1,
                  totalDurationSeconds: 2860,
                  avgPace: '04:43',
                  source: 'live_gps',
                  recordedAt: '2026-10-11T08:00:00Z',
                },
              },
            ],
          },
        ],
      },
    ],
  };

  const plan: AthletePlan = {
    startDate: '2026-12-07',
    weeks: [
      {
        id: 'w-curr-1',
        phase: 'Base',
        weekNumber: 1,
        totalVolume: 10,
        isVisible: true,
        workouts: [
          {
            day: 'Terça-feira',
            date: '2026-12-08',
            type: 'Rodagem',
            distance: 8,
            actualDistance: 8,
            actualDuration: '00:42:00',
            completed: true,
          },
        ],
      },
    ],
    freeRuns: [
      {
        id: 'free-1',
        day: 'Sábado',
        date: '2026-12-12',
        type: 'Longão',
        actualDistance: 14,
        actualDuration: '01:15:00',
        completed: true,
      },
    ],
  };

  const list = buildLinkableWorkouts(athlete, plan);
  assert.equal(list.length, 3);
  assert.deepEqual(
    list.map((w) => w.source),
    ['free_run', 'current', 'archived']
  );

  const archivedItem = list.find((w) => w.source === 'archived')!;
  // Date resolved from archived startDate (2026-10-05 + 6 days for Domingo = 2026-10-11)
  assert.equal(archivedItem.date, '2026-10-11');
  // Polyline decoded into valid map points even without raw points array
  assert.equal(archivedItem.points.length, 2);
  assert.ok(
    formatLinkableWorkoutOptionLabel(archivedItem).includes('Arquivado (Ciclo 10km Outubro)')
  );

  // Direct archived ID lookup works
  assert.equal(findLinkedWorkout(list, archivedItem.id)?.id, archivedItem.id);

  // Legacy pre-archive ID still matches after the cycle was archived
  const preArchiveId = 'programmed:2026-10-11:Domingo:Prova:2026-10-11T08:00:00Z';
  assert.equal(findLinkedWorkout(list, preArchiveId)?.id, archivedItem.id);
});
