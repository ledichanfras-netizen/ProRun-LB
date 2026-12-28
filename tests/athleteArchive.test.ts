import assert from 'node:assert/strict';
import test from 'node:test';
import type { Athlete } from '../types';
import {
  compactArchivedPlanForDatabase,
  mergeArchivedPlans,
  mergeAuthoritativeAthleteUpdate,
  type ArchivedPlanEntry,
} from '../utils/athleteArchive';

function makeArchived(id: string, name: string, withHeavyRoute = false): ArchivedPlanEntry {
  const points = withHeavyRoute
    ? Array.from({ length: 400 }, (_, i): [number, number] => [
        -23.5 + i * 0.0001,
        -46.6 + i * 0.0001,
      ])
    : undefined;

  return {
    id,
    name,
    startDate: '2026-08-01',
    endDate: '2026-10-01',
    specificGoal: name,
    archivedAt: '2026-10-02T12:00:00.000Z',
    weeks: [
      {
        id: `w-${id}`,
        weekNumber: 1,
        phase: 'Base',
        totalVolume: 30,
        actualVolume: 30,
        workouts: [
          {
            day: 'Segunda',
            type: 'Rodagem',
            distance: 10,
            completed: true,
            ...(withHeavyRoute
              ? {
                  gpsRoute: {
                    points,
                    distanceMeters: 10000,
                    durationSeconds: 3000,
                    avgPace: '5:00/km',
                  },
                }
              : {}),
          } as any,
        ],
      },
    ],
  };
}

const baseAthlete = (archivedPlans?: ArchivedPlanEntry[]): Athlete =>
  ({
    id: 'ath-leandro',
    name: 'Leandro',
    age: 35,
    weight: 72,
    height: 178,
    metrics: { vdot: 45, fcMax: 185, fcThreshold: 168 },
    readinessHistory: [],
    assessmentHistory: [],
    ...(archivedPlans !== undefined ? { archivedPlans } : {}),
  }) as unknown as Athlete;

test('preserves authoritative archivedPlans when patch does not touch archivedPlans (e.g. level-2 cached state)', () => {
  const valeVerde = makeArchived('vv-1', 'Vale Verde Run');
  const padrePio = makeArchived('pp-1', 'Padre Pio');
  const dbAthlete = baseAthlete([padrePio, valeVerde]);

  const merged = mergeAuthoritativeAthleteUpdate(dbAthlete, {
    gamification: { points: 100 } as any,
  });

  assert.deepEqual(
    merged.archivedPlans?.map((p) => p.id),
    ['pp-1', 'vv-1']
  );
  assert.equal((merged.gamification as any)?.points, 100);
});

test('merges archivedPlans by id when archiving a new cycle from stale client state', () => {
  const valeVerde = makeArchived('vv-1', 'Vale Verde Run');
  const padrePio = makeArchived('pp-1', 'Padre Pio');
  const dbAthlete = baseAthlete([valeVerde]);

  // Client had stale archivedPlans: [] and tried to save [padrePio]
  const merged = mergeAuthoritativeAthleteUpdate(dbAthlete, {
    archivedPlans: [padrePio],
  });

  assert.deepEqual(
    merged.archivedPlans?.map((p) => p.id),
    ['pp-1', 'vv-1']
  );
});

test('removes only the specified archived plan id when explicitly requested', () => {
  const valeVerde = makeArchived('vv-1', 'Vale Verde Run');
  const padrePio = makeArchived('pp-1', 'Padre Pio');
  const dbAthlete = baseAthlete([padrePio, valeVerde]);

  const merged = mergeAuthoritativeAthleteUpdate(
    dbAthlete,
    {},
    { removeArchivedPlanId: 'pp-1' }
  );

  assert.deepEqual(
    merged.archivedPlans?.map((p) => p.id),
    ['vv-1']
  );
});

test('never wipes archivedPlans when patch passes undefined', () => {
  const valeVerde = makeArchived('vv-1', 'Vale Verde Run');
  const dbAthlete = baseAthlete([valeVerde]);

  const merged = mergeAuthoritativeAthleteUpdate(dbAthlete, {
    archivedPlans: undefined,
  });

  assert.deepEqual(
    merged.archivedPlans?.map((p) => p.id),
    ['vv-1']
  );
});

test('compactArchivedPlanForDatabase strips raw points into polyline without losing route metadata', () => {
  const heavy = makeArchived('heavy-1', 'Ciclo GPS', true);
  const compacted = compactArchivedPlanForDatabase(heavy);
  const route = (compacted.weeks[0].workouts[0] as any).gpsRoute;

  assert.equal(route.points, undefined);
  assert.equal(typeof route.polyline, 'string');
  assert.ok(route.polyline.length > 0);
  assert.equal(route.distanceMeters, 10000);
});

test('mergeArchivedPlans deduplicates by id keeping incoming version first', () => {
  const oldVv = makeArchived('vv-1', 'Vale Verde Antigo');
  const newVv = makeArchived('vv-1', 'Vale Verde Run');
  const pp = makeArchived('pp-1', 'Padre Pio');

  const merged = mergeArchivedPlans([oldVv, pp], [newVv]);
  assert.deepEqual(
    merged.map((p) => [p.id, p.name]),
    [
      ['vv-1', 'Vale Verde Run'],
      ['pp-1', 'Padre Pio'],
    ]
  );
});
