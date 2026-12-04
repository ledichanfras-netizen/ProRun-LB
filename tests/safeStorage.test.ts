import test from 'node:test';
import assert from 'node:assert/strict';
import type { Athlete, AthletePlan } from '../types';
import {
  compactAthletePlansForCache,
  compactAthletesForCache,
  safeSetCacheJson,
  safeSetLocalStorage,
  type StorageLike,
} from '../utils/safeStorage';

function createQuotaStorage(maxChars: number, initial: Record<string, string> = {}): StorageLike & { dump(): Record<string, string> } {
  const map = new Map<string, string>(Object.entries(initial));
  const totalChars = () => Array.from(map.entries()).reduce((sum, [k, v]) => sum + k.length + v.length, 0);

  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      const prevLen = map.has(key) ? key.length + map.get(key)!.length : 0;
      const nextTotal = totalChars() - prevLen + key.length + value.length;
      if (nextTotal > maxChars) {
        const err = new Error(`Setting the value of '${key}' exceeded the quota.`);
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

test('compactAthletePlansForCache strips heavy GPS telemetry without mutating source plans', () => {
  const points: [number, number][] = Array.from({ length: 500 }, (_, i) => [-23.3 - i * 0.0001, -51.1]);
  const telemetrySamples = Array.from({ length: 300 }, (_, i) => ({
    durationSeconds: i * 5,
    distanceKm: i * 0.02,
    paceSeconds: 300,
    paceFormatted: '5:00',
    cadenceSpm: 172,
    calories: i * 2,
    heartRate: 150,
  }));

  const sourcePlans: Record<string, AthletePlan> = {
    'ath-1': {
      weeks: [
        {
          id: 'w-1',
          weekNumber: 1,
          phase: 'Base',
          totalVolume: 10,
          workouts: [
            {
              day: 'Segunda',
              type: 'Rodagem',
              distance: 10,
              completed: true,
              gpsRoute: {
                polyline: 'abcd1234',
                points,
                telemetrySamples,
                totalDistanceKm: 10,
                totalDurationSeconds: 3000,
                avgPace: '5:00',
                kmSplits: [{ km: 1, durationSeconds: 300, splitTimeSeconds: 300, pace: '5:00' }],
                source: 'live_gps',
                recordedAt: '2026-12-01T10:00:00Z',
              },
            },
          ],
        },
      ],
      freeRuns: [
        {
          id: 'fr-1',
          day: 'Terça',
          type: 'Rodagem',
          date: '2026-12-02',
          distance: 5,
          actualDuration: '25:00',
          gpsRoute: {
            polyline: 'efgh5678',
            points,
            telemetrySamples,
            totalDistanceKm: 5,
            totalDurationSeconds: 1500,
            avgPace: '5:00',
            source: 'live_gps',
            recordedAt: '2026-12-02T10:00:00Z',
          },
        },
      ],
      importDrafts: [{ id: 'draft-1' } as any],
    },
  };

  const level1 = compactAthletePlansForCache(sourcePlans, 1);
  const level1WorkoutRoute = level1['ath-1'].weeks[0].workouts[0].gpsRoute!;
  assert.equal(level1WorkoutRoute.points, undefined);
  assert.equal(level1WorkoutRoute.telemetrySamples, undefined);
  assert.equal(level1WorkoutRoute.polyline, 'abcd1234');
  assert.equal(level1WorkoutRoute.totalDistanceKm, 10);
  assert.equal(level1['ath-1'].freeRuns?.[0].gpsRoute?.points, undefined);
  assert.equal(level1['ath-1'].importDrafts, undefined);

  const level2 = compactAthletePlansForCache(sourcePlans, 2);
  assert.equal(level2['ath-1'].weeks[0].workouts[0].gpsRoute?.polyline, undefined);
  assert.equal(level2['ath-1'].weeks[0].workouts[0].gpsRoute?.kmSplits, undefined);
  assert.equal(level2['ath-1'].weeks[0].workouts[0].gpsRoute?.totalDistanceKm, 10);

  // Original in-memory state must remain untouched.
  assert.equal(sourcePlans['ath-1'].weeks[0].workouts[0].gpsRoute?.points?.length, 500);
  assert.equal(sourcePlans['ath-1'].weeks[0].workouts[0].gpsRoute?.telemetrySamples?.length, 300);
  assert.equal(sourcePlans['ath-1'].importDrafts?.length, 1);
});

test('compactAthletesForCache strips large base64 photos and compacts archivedPlans without mutation', () => {
  const hugeDataPhoto = `data:image/png;base64,${'A'.repeat(60_000)}`;
  const athletes = [
    {
      id: 'ath-1',
      name: 'Maria',
      profilePhoto: hugeDataPhoto,
      archivedPlans: [
        {
          id: 'arch-1',
          name: 'Ciclo 10k',
          startDate: '2026-08-01',
          endDate: '2026-10-01',
          archivedAt: '2026-10-01',
          specificGoal: '10k',
          weeks: [
            {
              id: 'w-arch-1',
              weekNumber: 1,
              phase: 'Base',
              totalVolume: 8,
              workouts: [
                {
                  day: 'Terça',
                  type: 'Rodagem',
                  gpsRoute: {
                    polyline: 'xyz',
                    points: [[-23.3, -51.1], [-23.31, -51.11]],
                    telemetrySamples: [{
                      durationSeconds: 10,
                      distanceKm: 0.1,
                      paceSeconds: 300,
                      paceFormatted: '5:00',
                      cadenceSpm: null,
                      calories: 5,
                    }],
                    totalDistanceKm: 8,
                    totalDurationSeconds: 2400,
                    avgPace: '5:00',
                    source: 'live_gps',
                    recordedAt: '2026-09-01T10:00:00Z',
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  ] as unknown as Athlete[];

  const l1 = compactAthletesForCache(athletes, 1);
  assert.equal(l1[0].profilePhoto, undefined);
  assert.equal(l1[0].archivedPlans?.[0].weeks[0].workouts[0].gpsRoute?.points, undefined);
  assert.equal(l1[0].archivedPlans?.[0].weeks[0].workouts[0].gpsRoute?.polyline, 'xyz');

  const l2 = compactAthletesForCache(athletes, 2);
  assert.equal(l2[0].archivedPlans, undefined);

  assert.equal(athletes[0].profilePhoto, hugeDataPhoto);
  assert.equal(athletes[0].archivedPlans?.[0].weeks[0].workouts[0].gpsRoute?.points?.length, 2);
});

test('safeSetCacheJson compacts oversized plans on quota exceeded and never throws when full', () => {
  const points: [number, number][] = Array.from({ length: 400 }, (_, i) => [-23.3 - i * 0.0001, -51.1]);
  const plans: Record<string, AthletePlan> = {
    'ath-1': {
      weeks: [
        {
          id: 'w-1',
          weekNumber: 1,
          phase: 'Base',
          totalVolume: 12,
          workouts: [
            {
              day: 'Quarta',
              type: 'Longão',
              distance: 12,
              completed: true,
              gpsRoute: {
                polyline: 'shortPoly',
                points,
                totalDistanceKm: 12,
                totalDurationSeconds: 3600,
                avgPace: '5:00',
                source: 'live_gps',
                recordedAt: '2026-12-03T10:00:00Z',
              },
            },
          ],
        },
      ],
    },
  };

  // Quota fits compacted cache (~350 chars) but rejects full raw GPS points (~12,000 chars).
  const tightStorage = createQuotaStorage(1000, {
    proRun_cached_athletePlans: 'X'.repeat(900),
  });

  const saved = safeSetCacheJson('proRun_cached_athletePlans', plans, compactAthletePlansForCache, {
    storage: tightStorage,
  });
  assert.equal(saved, true);
  const stored = JSON.parse(tightStorage.getItem('proRun_cached_athletePlans')!);
  assert.equal(stored['ath-1'].weeks[0].workouts[0].gpsRoute.points, undefined);
  assert.equal(stored['ath-1'].weeks[0].workouts[0].gpsRoute.totalDistanceKm, 12);

  // When even minimal cache exceeds quota, it drops the cache cleanly and returns false instead of throwing.
  const tinyStorage = createQuotaStorage(50, {
    proRun_cached_athletePlans: 'old',
  });
  const savedTiny = safeSetCacheJson('proRun_cached_athletePlans', plans, compactAthletePlansForCache, {
    storage: tinyStorage,
  });
  assert.equal(savedTiny, false);
  assert.equal(tinyStorage.getItem('proRun_cached_athletePlans'), null);
});

test('safeSetLocalStorage evicts optional bloated cache keys so critical keys succeed', () => {
  const storage = createQuotaStorage(100, {
    proRun_cached_athletePlans: 'B'.repeat(80),
  });

  const ok = safeSetLocalStorage('proRun_cache_owner', 'coach-user-123456', { storage });
  assert.equal(ok, true);
  assert.equal(storage.getItem('proRun_cache_owner'), 'coach-user-123456');
  assert.equal(storage.getItem('proRun_cached_athletePlans'), null);
});
