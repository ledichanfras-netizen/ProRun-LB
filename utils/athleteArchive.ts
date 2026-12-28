import type { Athlete } from '../types';
import { compactRouteForDatabase } from './planWorkoutSave';

export type ArchivedPlanEntry = NonNullable<Athlete['archivedPlans']>[number];

export interface AthleteUpdateOptions {
  /** Explicitly replace archivedPlans instead of merging with remote history. */
  replaceArchivedPlans?: boolean;
  /** Safely remove a single archived plan by ID from the authoritative remote array. */
  removeArchivedPlanId?: string;
}

export function compactArchivedPlanForDatabase<T extends ArchivedPlanEntry>(entry: T): T {
  if (!entry || typeof entry !== 'object') return entry;
  if (!Array.isArray(entry.weeks)) return entry;

  let changed = false;
  const weeks = entry.weeks.map((week) => {
    if (!week || !Array.isArray(week.workouts)) return week;
    let weekChanged = false;
    const workouts = week.workouts.map((workout) => {
      if (workout && workout.gpsRoute) {
        const compacted = compactRouteForDatabase(workout.gpsRoute);
        if (compacted !== workout.gpsRoute) {
          weekChanged = true;
          return { ...workout, gpsRoute: compacted };
        }
      }
      return workout;
    });
    if (weekChanged) {
      changed = true;
      return { ...week, workouts };
    }
    return week;
  });

  return changed ? { ...entry, weeks } : entry;
}

export function mergeArchivedPlans(
  existing: ArchivedPlanEntry[] | undefined,
  incoming: ArchivedPlanEntry[] | undefined
): ArchivedPlanEntry[] {
  const safeExisting = Array.isArray(existing) ? existing : [];
  const safeIncoming = Array.isArray(incoming) ? incoming : [];

  const result: ArchivedPlanEntry[] = [];
  const seenIds = new Set<string>();

  for (const item of safeIncoming) {
    if (!item || typeof item !== 'object') continue;
    const compacted = compactArchivedPlanForDatabase(item);
    if (compacted.id) {
      if (seenIds.has(compacted.id)) continue;
      seenIds.add(compacted.id);
    }
    result.push(compacted);
  }

  for (const item of safeExisting) {
    if (!item || typeof item !== 'object') continue;
    if (item.id && seenIds.has(item.id)) continue;
    if (item.id) seenIds.add(item.id);
    result.push(item);
  }

  return result;
}

export function mergeAuthoritativeAthleteUpdate(
  base: Athlete,
  patch: Partial<Athlete>,
  options?: AthleteUpdateOptions
): Athlete {
  const next: Athlete = {
    ...base,
    ...patch,
  };

  if (options?.removeArchivedPlanId) {
    next.archivedPlans = (Array.isArray(base.archivedPlans) ? base.archivedPlans : []).filter(
      (p) => p?.id !== options.removeArchivedPlanId
    );
    return next;
  }

  const patchTouchesArchived = Object.prototype.hasOwnProperty.call(patch, 'archivedPlans');
  if (patchTouchesArchived) {
    if (options?.replaceArchivedPlans) {
      next.archivedPlans = Array.isArray(patch.archivedPlans)
        ? patch.archivedPlans.map((entry) => compactArchivedPlanForDatabase(entry))
        : [];
    } else if (Array.isArray(patch.archivedPlans)) {
      next.archivedPlans = mergeArchivedPlans(base.archivedPlans, patch.archivedPlans);
    } else if (Array.isArray(base.archivedPlans)) {
      // Never wipe archivedPlans if a patch passes undefined/non-array unintentionally.
      next.archivedPlans = base.archivedPlans;
    }
  } else if (Array.isArray(base.archivedPlans)) {
    next.archivedPlans = base.archivedPlans;
  }

  return next;
}
