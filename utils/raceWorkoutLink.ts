import type { Athlete, AthletePlan, TrainingWeek } from '../types';
import { decodePolyline } from './gpsUtils';
import { validMapPoint, type MapPoint } from './mapRoute';
import { duration } from './raceResults';
import { getWorkoutDateString, parseDateString } from './time';
import { activityDistance } from './trainingActivities';

export type WorkoutLinkSource = 'current' | 'free_run' | 'archived';

export interface LinkableWorkout {
  id: string;
  legacyIds: string[];
  source: WorkoutLinkSource;
  sourceLabel: string;
  date: string;
  type: TrainingWeek['workouts'][number]['type'];
  distanceKm: number;
  durationText: string;
  workout: TrainingWeek['workouts'][number];
  points: MapPoint[];
}

const isValidDateStr = (value?: string): value is string =>
  !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(parseDateString(value).getTime());

function extractWorkoutPoints(workout: TrainingWeek['workouts'][number]): MapPoint[] {
  const route = workout.gpsRoute || workout.route;
  if (!route) return [];

  if (Array.isArray(route.points) && route.points.length > 0) {
    const valid = route.points.filter((p): p is MapPoint => validMapPoint(p as MapPoint));
    if (valid.length > 0) return valid;
  }

  if (typeof route.polyline === 'string' && route.polyline.trim().length > 0) {
    try {
      const decoded = decodePolyline(route.polyline.trim());
      return decoded.filter((p): p is MapPoint => validMapPoint(p));
    } catch {
      return [];
    }
  }

  return [];
}

function resolveWorkoutDuration(workout: TrainingWeek['workouts'][number]): string {
  if (workout.actualDuration && String(workout.actualDuration).trim() !== '') {
    return String(workout.actualDuration).trim();
  }
  const route = workout.gpsRoute || workout.route;
  const totalSec = route?.totalDurationSeconds ?? route?.durationSeconds ?? 0;
  if (Number.isFinite(totalSec) && totalSec > 0) {
    return duration(totalSec);
  }
  if (typeof workout.durationMinutes === 'number' && workout.durationMinutes > 0) {
    return duration(workout.durationMinutes * 60);
  }
  return 'Sem tempo registrado';
}

function buildProgrammedBaseKey(
  dateOrIdx: string | number,
  workout: TrainingWeek['workouts'][number],
  dayIndex: number
): string {
  const route = workout.gpsRoute || workout.route;
  return `programmed:${dateOrIdx}:${workout.day || dayIndex}:${workout.workoutId || workout.type}:${
    route?.recordedAt || workout.actualDuration || ''
  }`;
}

function buildDedupeFingerprint(entry: LinkableWorkout): string {
  const route = entry.workout.gpsRoute || entry.workout.route;
  return [
    entry.date,
    entry.type,
    entry.distanceKm.toFixed(2),
    route?.recordedAt || entry.workout.actualDuration || entry.workout.workoutId || '',
  ].join('|');
}

export function buildLinkableWorkouts(
  athlete: Athlete | null | undefined,
  plan: AthletePlan | null | undefined
): LinkableWorkout[] {
  if (!athlete) return [];

  const collected: LinkableWorkout[] = [];
  const seenFingerprints = new Map<string, LinkableWorkout>();
  const usedIds = new Set<string>();

  const register = (candidate: LinkableWorkout) => {
    const fingerprint = buildDedupeFingerprint(candidate);
    const existing = seenFingerprints.get(fingerprint);
    if (existing) {
      // Preserve IDs from archived/duplicate copies so existing links still match
      const merged = new Set([
        existing.id,
        ...existing.legacyIds,
        candidate.id,
        ...candidate.legacyIds,
      ]);
      merged.delete(existing.id);
      existing.legacyIds = Array.from(merged);
      if (existing.points.length === 0 && candidate.points.length > 0) {
        existing.points = candidate.points;
      }
      return;
    }

    let finalId = candidate.id;
    if (usedIds.has(finalId)) {
      let suffix = 2;
      while (usedIds.has(`${finalId}#${suffix}`)) suffix++;
      finalId = `${finalId}#${suffix}`;
    }
    usedIds.add(finalId);
    candidate.id = finalId;

    seenFingerprints.set(fingerprint, candidate);
    collected.push(candidate);
  };

  // 1. Treinos do ciclo atual
  const currentWeeks = plan?.weeks || [];
  currentWeeks.forEach((week, wi) => {
    (week.workouts || []).forEach((w, di) => {
      if (!w.completed) return;
      const resolvedDate = isValidDateStr(w.date)
        ? w.date
        : isValidDateStr(plan?.startDate)
        ? getWorkoutDateString(plan!.startDate!, wi, di)
        : '';
      const rawLegacyKey = buildProgrammedBaseKey(w.date || wi, w, di);
      const datedKey = resolvedDate
        ? buildProgrammedBaseKey(resolvedDate, w, di)
        : rawLegacyKey;
      const legacyIds = Array.from(
        new Set([rawLegacyKey, datedKey, w.workoutId || ''].filter(Boolean))
      );

      register({
        id: rawLegacyKey,
        legacyIds,
        source: 'current',
        sourceLabel: 'Ciclo atual',
        date: resolvedDate || w.date || '',
        type: w.type,
        distanceKm: activityDistance(w),
        durationText: resolveWorkoutDuration(w),
        workout: w,
        points: extractWorkoutPoints(w),
      });
    });
  });

  // 2. Corridas livres (persistem entre ciclos)
  const uniqueFreeRuns = new Map(
    (plan?.freeRuns || [])
      .filter((run) => run.completed && isValidDateStr(run.date))
      .map((run) => [run.id, run])
  );
  for (const run of uniqueFreeRuns.values()) {
    register({
      id: run.id,
      legacyIds: [run.id],
      source: 'free_run',
      sourceLabel: 'Corrida livre',
      date: run.date || '',
      type: run.type,
      distanceKm: activityDistance(run),
      durationText: resolveWorkoutDuration(run),
      workout: run,
      points: extractWorkoutPoints(run),
    });
  }

  // 3. Treinos de ciclos arquivados
  (athlete.archivedPlans || []).forEach((archived, archivedIdx) => {
    const cycleTitle = archived.name?.trim() || archived.specificGoal?.trim() || `Ciclo #${archivedIdx + 1}`;
    const archivedKeyPrefix = archived.id || `idx-${archivedIdx}`;

    (archived.weeks || []).forEach((week, wi) => {
      (week.workouts || []).forEach((w, di) => {
        if (!w.completed) return;
        const resolvedDate = isValidDateStr(w.date)
          ? w.date
          : isValidDateStr(archived.startDate)
          ? getWorkoutDateString(archived.startDate, wi, di)
          : '';
        const preArchiveWithDate = buildProgrammedBaseKey(resolvedDate || wi, w, di);
        const preArchiveRaw = buildProgrammedBaseKey(w.date || wi, w, di);
        const archivedCanonicalId = `archived:${archivedKeyPrefix}:${resolvedDate || wi}:${w.day || di}:${
          w.workoutId || w.type
        }:${(w.gpsRoute || w.route)?.recordedAt || w.actualDuration || ''}`;

        const legacyIds = Array.from(
          new Set([preArchiveWithDate, preArchiveRaw, w.workoutId || ''].filter(Boolean))
        );

        register({
          id: archivedCanonicalId,
          legacyIds,
          source: 'archived',
          sourceLabel: cycleTitle,
          date: resolvedDate || w.date || '',
          type: w.type,
          distanceKm: activityDistance(w),
          durationText: resolveWorkoutDuration(w),
          workout: w,
          points: extractWorkoutPoints(w),
        });
      });
    });
  });

  // Ordenar do mais recente para o mais antigo
  return collected.sort((a, b) => b.date.localeCompare(a.date));
}

export function findLinkedWorkout(
  workouts: LinkableWorkout[],
  workoutId?: string
): LinkableWorkout | undefined {
  if (!workoutId) return undefined;
  return (
    workouts.find((w) => w.id === workoutId) ||
    workouts.find((w) => w.legacyIds.includes(workoutId))
  );
}

export function formatLinkableWorkoutOptionLabel(w: LinkableWorkout): string {
  const dateDisplay = isValidDateStr(w.date) ? w.date.split('-').reverse().join('/') : w.date || 'Sem data';
  const distPart =
    w.distanceKm > 0
      ? ` · ${w.distanceKm.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km`
      : '';
  const durationPart =
    w.durationText && w.durationText !== 'Sem tempo registrado' ? ` · ${w.durationText}` : '';
  const sourcePart = w.source === 'archived' ? ` · Arquivado (${w.sourceLabel})` : '';
  return `${dateDisplay} · ${w.type}${distPart}${durationPart}${sourcePart}`;
}
