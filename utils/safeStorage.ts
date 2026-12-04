import type { Athlete, AthletePlan, TrainingWeek } from '../types';

type StoredGpsRoute = NonNullable<TrainingWeek['workouts'][number]['gpsRoute']>;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const EVICTABLE_CACHE_KEYS = [
  'proRun_cached_athletePlans',
  'proRun_cached_athletes',
  'proRun_cached_workouts',
  'proRun_notifications',
  'proRun_templates',
] as const;

const DEFAULT_MAX_CACHE_CHARS = 800_000;

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return null;
}

export function safeGetLocalStorage(key: string, storage?: StorageLike): string | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    return target.getItem(key);
  } catch {
    return null;
  }
}

export function safeRemoveLocalStorage(key: string, storage?: StorageLike): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(key);
  } catch {
    // Ignore storage access failures.
  }
}

export function safeSetLocalStorage(
  key: string,
  value: string,
  options?: { evictCacheOnQuota?: boolean; storage?: StorageLike }
): boolean {
  const target = resolveStorage(options?.storage);
  if (!target) return false;
  try {
    target.setItem(key, value);
    return true;
  } catch {
    if (options?.evictCacheOnQuota === false) {
      return false;
    }
    for (const cacheKey of EVICTABLE_CACHE_KEYS) {
      if (cacheKey === key) continue;
      safeRemoveLocalStorage(cacheKey, target);
      try {
        target.setItem(key, value);
        return true;
      } catch {
        // Continue freeing space from remaining optional cache keys.
      }
    }
    return false;
  }
}

function compactRouteData(route: StoredGpsRoute | undefined, level: 1 | 2): StoredGpsRoute | undefined {
  if (!route || typeof route !== 'object') return route;
  const {
    points: _points,
    telemetrySamples: _telemetrySamples,
    polyline,
    kmSplits,
    completedSteps,
    ...summary
  } = route;

  if (level === 2) {
    return summary as StoredGpsRoute;
  }

  return {
    ...summary,
    ...(polyline ? { polyline } : {}),
    ...(kmSplits ? { kmSplits } : {}),
    ...(completedSteps ? { completedSteps } : {}),
  } as StoredGpsRoute;
}

function compactWeeks(weeks: TrainingWeek[] | undefined, level: 1 | 2): TrainingWeek[] {
  return Array.isArray(weeks)
    ? weeks.map((week) => ({
        ...week,
        workouts: Array.isArray(week?.workouts)
          ? week.workouts.map((workout: any) =>
              workout?.gpsRoute
                ? { ...workout, gpsRoute: compactRouteData(workout.gpsRoute, level) }
                : workout
            )
          : [],
      }))
    : [];
}

function compactSinglePlan(plan: AthletePlan, level: 1 | 2): AthletePlan {
  if (!plan || typeof plan !== 'object') return plan;
  const weeks = compactWeeks(plan.weeks, level);

  const freeRuns = Array.isArray(plan.freeRuns)
    ? plan.freeRuns.map((run) =>
        run?.gpsRoute
          ? { ...run, gpsRoute: compactRouteData(run.gpsRoute, level) }
          : run
      )
    : plan.freeRuns;

  const { importDrafts: _importDrafts, ...rest } = plan;
  return {
    ...rest,
    weeks,
    ...(freeRuns !== undefined ? { freeRuns } : {}),
  };
}

export function compactAthletePlansForCache(
  plans: Record<string, AthletePlan>,
  level: 1 | 2
): Record<string, AthletePlan> {
  if (!plans || typeof plans !== 'object') return plans;
  const compacted: Record<string, AthletePlan> = {};
  for (const [athleteId, plan] of Object.entries(plans)) {
    compacted[athleteId] = compactSinglePlan(plan, level);
  }
  return compacted;
}

export function compactAthletesForCache(athletes: Athlete[], level: 1 | 2): Athlete[] {
  if (!Array.isArray(athletes)) return athletes;
  return athletes.map((athlete) => {
    if (!athlete || typeof athlete !== 'object') return athlete;
    const next: Athlete = { ...athlete };

    if (typeof next.profilePhoto === 'string' && next.profilePhoto.startsWith('data:') && next.profilePhoto.length > 50_000) {
      delete next.profilePhoto;
    }

    if (Array.isArray(next.archivedPlans)) {
      if (level === 2) {
        delete next.archivedPlans;
      } else {
        next.archivedPlans = next.archivedPlans.map((archived) => ({
          ...archived,
          weeks: compactWeeks(archived?.weeks, level),
        }));
      }
    }

    return next;
  });
}

export function safeSetCacheJson<T>(
  key: string,
  data: T,
  compactor?: (value: T, level: 1 | 2) => T,
  options?: { maxRawChars?: number; storage?: StorageLike }
): boolean {
  const target = resolveStorage(options?.storage);
  if (!target) return false;
  const maxRawChars = options?.maxRawChars ?? DEFAULT_MAX_CACHE_CHARS;

  const tryWrite = (serialized: string): boolean => {
    try {
      target.setItem(key, serialized);
      return true;
    } catch {
      safeRemoveLocalStorage(key, target);
      try {
        target.setItem(key, serialized);
        return true;
      } catch {
        return false;
      }
    }
  };

  try {
    const raw = JSON.stringify(data);
    if (raw.length <= maxRawChars && tryWrite(raw)) {
      return true;
    }

    if (compactor) {
      const level1 = JSON.stringify(compactor(data, 1));
      if (level1.length <= maxRawChars * 1.5 && tryWrite(level1)) {
        return true;
      }

      const level2 = JSON.stringify(compactor(data, 2));
      if (tryWrite(level2)) {
        return true;
      }
    } else if (raw.length > maxRawChars && tryWrite(raw)) {
      return true;
    }
  } catch {
    // Ignore serialization or storage errors; optional cache must never crash the app.
  }

  safeRemoveLocalStorage(key, target);
  return false;
}
