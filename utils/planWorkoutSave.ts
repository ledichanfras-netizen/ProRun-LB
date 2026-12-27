import type { AthletePlan, Exercise, FreeRun, RunningShoe } from '../types';
import type { MenstrualPhase } from './menstrualReadiness';
import { safeDeepClone } from './helpers';
import { encodePolyline, hasRecordedGpsRoute } from './gpsUtils';
import { compactWorkoutTelemetry } from './runningMetrics';
import { formatShoeLabel } from './shoeUtils';
import { isInvalidRefreshTokenError } from './authStorage';
import { hasWorkoutWeather, normalizeWorkoutWeather, type WorkoutWeather } from './workoutWeather';
import {
  findWorkoutSlotForDate,
  getWeekdayIndexFromIso,
  swapWorkoutsInPlan,
  WEEK_DAYS,
} from './planSchedule';

const MAX_DB_TELEMETRY_SAMPLES = 150;
const MAX_DB_POLYLINE_POINTS = 250;

export function compactRouteForDatabase<T>(route: T): T {
  if (!route || typeof route !== 'object') return route;
  const record = route as Record<string, any>;
  let next: Record<string, any> | null = null;

  const ensureNext = () => {
    if (!next) next = { ...record };
    return next;
  };

  const hasPolyline = typeof record.polyline === 'string' && record.polyline.trim().length > 0;
  const points = Array.isArray(record.points) ? record.points : null;

  if (points && points.length > 0) {
    if (hasPolyline) {
      delete ensureNext().points;
    } else if (points.length >= 2) {
      const validPoints = points.filter(
        (pt: any): pt is [number, number] =>
          Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])
      );
      if (validPoints.length >= 2) {
        const sampled: [number, number][] = [];
        const step = Math.max(1, Math.floor(validPoints.length / MAX_DB_POLYLINE_POINTS));
        for (let i = 0; i < validPoints.length; i += step) {
          sampled.push(validPoints[i]);
        }
        const last = validPoints[validPoints.length - 1];
        const tail = sampled[sampled.length - 1];
        if (!tail || tail[0] !== last[0] || tail[1] !== last[1]) {
          sampled.push(last);
        }
        const draft = ensureNext();
        draft.polyline = encodePolyline(sampled);
        delete draft.points;
      }
    }
  }

  if (Array.isArray(record.telemetrySamples) && record.telemetrySamples.length > MAX_DB_TELEMETRY_SAMPLES) {
    ensureNext().telemetrySamples = compactWorkoutTelemetry(record.telemetrySamples, MAX_DB_TELEMETRY_SAMPLES);
  }

  return (next ?? route) as T;
}

export function compactPlanRoutesForDatabase<T>(plan: T): T {
  if (!plan || typeof plan !== 'object') return plan;
  const record = plan as Record<string, any>;
  const weeks = Array.isArray(record.weeks)
    ? record.weeks.map((week: any) => {
        if (!week || !Array.isArray(week.workouts)) return week;
        let changed = false;
        const workouts = week.workouts.map((workout: any) => {
          if (!workout?.gpsRoute) return workout;
          const compacted = compactRouteForDatabase(workout.gpsRoute);
          if (compacted !== workout.gpsRoute) {
            changed = true;
            return { ...workout, gpsRoute: compacted };
          }
          return workout;
        });
        return changed ? { ...week, workouts } : week;
      })
    : record.weeks;

  const freeRuns = Array.isArray(record.freeRuns)
    ? record.freeRuns.map((run: any) => {
        if (!run?.gpsRoute) return run;
        const compacted = compactRouteForDatabase(run.gpsRoute);
        return compacted !== run.gpsRoute ? { ...run, gpsRoute: compacted } : run;
      })
    : record.freeRuns;

  return {
    ...record,
    ...(weeks !== record.weeks ? { weeks } : {}),
    ...(freeRuns !== record.freeRuns ? { freeRuns } : {}),
  } as T;
}

export interface WorkoutExecutionPatch {
  completed: boolean;
  feedback: string;
  rpe?: number;
  exercises?: Exercise[];
  actualDistance?: number;
  sleepScore?: number;
  stressScore?: number;
  sorenessScore?: number;
  moodScore?: number;
  menstrualPhase?: MenstrualPhase;
  readinessScore?: number;
  gpsRoute?: any;
  structuredSteps?: any[];
  actualDuration?: string;
  avgHeartRate?: number;
  workoutType?: string;
  customDescription?: string;
  workoutDate?: string;
  shoeId?: string | null;
  weather?: WorkoutWeather | null;
}

export function sanitizeJsonPayload<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : undefined) as unknown as T;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeJsonPayload(item))
      .filter((item) => item !== undefined) as unknown as T;
  }
  const result: Record<string, any> = {};
  for (const [key, entry] of Object.entries(value as Record<string, any>)) {
    if (entry === undefined) continue;
    const cleaned = sanitizeJsonPayload(entry);
    if (cleaned !== undefined) {
      result[key] = cleaned;
    }
  }
  return result as T;
}

export function hydratePlanForUi(plan: any, fallbackPlan?: Partial<AthletePlan> | null): AthletePlan {
  const weeks = Array.isArray(plan?.weeks) ? plan.weeks : [];
  const firstWeek = weeks[0];
  let startDate = plan?.startDate || plan?.start_date || fallbackPlan?.startDate || null;
  let trainingDays = plan?.trainingDays || plan?.training_days || fallbackPlan?.trainingDays || null;

  if (!startDate && firstWeek) {
    startDate = firstWeek.planStartDate || firstWeek.startDate || null;
  }
  if (!trainingDays && firstWeek) {
    trainingDays = firstWeek.planTrainingDays || firstWeek.trainingDays || null;
  }

  return {
    ...(plan || {}),
    freeRuns: Array.isArray(plan?.freeRuns) ? plan.freeRuns : (fallbackPlan?.freeRuns || []),
    weeks,
    raceStrategy: plan?.raceStrategy || plan?.race_strategy || fallbackPlan?.raceStrategy || null,
    motivationalMessage: plan?.motivationalMessage || plan?.motivational_message || fallbackPlan?.motivationalMessage || null,
    specificGoal: plan?.specificGoal || plan?.specific_goal || fallbackPlan?.specificGoal || null,
    startDate,
    trainingDays,
  };
}

function computeWeekActualVolume(workouts: any[]): number {
  const realTotal = (workouts || []).reduce((acc: number, curr: any) => {
    if (!curr?.completed) return acc;
    const raw =
      curr.actualDistance !== undefined && curr.actualDistance !== null && curr.actualDistance !== ''
        ? Number(String(curr.actualDistance).replace(',', '.'))
        : Number(curr.distance) || 0;
    return acc + (Number.isFinite(raw) ? raw : 0);
  }, 0);
  return Math.round(realTotal * 10) / 10;
}

function computeWeekPlannedVolume(workouts: any[]): number {
  const plannedTotal = (workouts || []).reduce((acc: number, curr: any) => {
    const val = Number(curr?.distance) || 0;
    return acc + (Number.isFinite(val) ? val : 0);
  }, 0);
  return Math.round(plannedTotal * 10) / 10;
}

export function buildAuthoritativeWorkoutPlanUpdate(params: {
  dbPlan?: any | null;
  fallbackPlan?: AthletePlan | null;
  weekIndex: number;
  dayIndex: number;
  isCoach: boolean;
  shoes?: RunningShoe[];
  patch: WorkoutExecutionPatch;
}): {
  planForDb: any;
  planForUi: AthletePlan;
  updatedWorkout: any;
} {
  const { dbPlan, fallbackPlan, weekIndex, dayIndex, isCoach, shoes, patch } = params;
  const sourcePlan = dbPlan || fallbackPlan;
  if (!sourcePlan || !Array.isArray(sourcePlan.weeks) || sourcePlan.weeks.length === 0) {
    throw new Error('Plano inexistente.');
  }

  const planForDb = safeDeepClone(sourcePlan);
  const validWeekIndex = Math.max(0, Math.min(weekIndex, planForDb.weeks.length - 1));
  const validWeek = planForDb.weeks?.[validWeekIndex];
  if (!validWeek || !Array.isArray(validWeek.workouts) || validWeek.workouts.length === 0) {
    throw new Error('Semana inexistente no plano.');
  }

  const validDayIndex = Math.max(0, Math.min(dayIndex, validWeek.workouts.length - 1));
  const workout = validWeek.workouts[validDayIndex];
  if (!workout) {
    throw new Error('Treino inexistente no plano.');
  }

  // Always-allowed execution fields (whitelisted by prorun_private.guard_plan_write)
  workout.completed = patch.completed;
  workout.feedback = patch.feedback || '';
  if (patch.rpe !== undefined && Number.isFinite(patch.rpe)) {
    workout.rpe = patch.rpe;
  } else if (workout.rpe === undefined) {
    workout.rpe = 0;
  }
  if (patch.actualDistance !== undefined && Number.isFinite(patch.actualDistance)) {
    workout.actualDistance = patch.actualDistance;
  }
  if (patch.actualDuration !== undefined) {
    workout.actualDuration = patch.actualDuration;
  }
  if (patch.avgHeartRate !== undefined && Number.isFinite(patch.avgHeartRate)) {
    workout.avgHeartRate = patch.avgHeartRate;
  }
  if (patch.sleepScore !== undefined && Number.isFinite(patch.sleepScore)) workout.sleepScore = patch.sleepScore;
  if (patch.stressScore !== undefined && Number.isFinite(patch.stressScore)) workout.stressScore = patch.stressScore;
  if (patch.sorenessScore !== undefined && Number.isFinite(patch.sorenessScore)) workout.sorenessScore = patch.sorenessScore;
  if (patch.moodScore !== undefined && Number.isFinite(patch.moodScore)) workout.moodScore = patch.moodScore;
  if (patch.menstrualPhase !== undefined) workout.menstrualPhase = patch.menstrualPhase;
  if (patch.readinessScore !== undefined && Number.isFinite(patch.readinessScore)) {
    workout.readinessScore = patch.readinessScore;
  }

  if (patch.gpsRoute !== undefined) {
    const existingStrava = workout.gpsRoute && typeof workout.gpsRoute === 'object'
      ? {
          ...(workout.gpsRoute.stravaActivityId ? { stravaActivityId: workout.gpsRoute.stravaActivityId } : {}),
          ...(workout.gpsRoute.stravaExportedId ? { stravaExportedId: workout.gpsRoute.stravaExportedId } : {}),
          ...(workout.gpsRoute.stravaExportedAt ? { stravaExportedAt: workout.gpsRoute.stravaExportedAt } : {}),
          ...(workout.gpsRoute.weather ? { weather: normalizeWorkoutWeather(workout.gpsRoute.weather) } : {}),
        }
      : {};
    const clonedPatchRoute = safeDeepClone(patch.gpsRoute);
    if (clonedPatchRoute && typeof clonedPatchRoute === 'object' && 'weather' in clonedPatchRoute) {
      const normalized = normalizeWorkoutWeather(clonedPatchRoute.weather);
      if (normalized) clonedPatchRoute.weather = normalized;
      else delete clonedPatchRoute.weather;
    }
    workout.gpsRoute = sanitizeJsonPayload({ ...existingStrava, ...clonedPatchRoute });
  }

  // Shoe attribution:
  // - Coaches may write top-level workout.shoeId / workout.shoeName AND mirror into gpsRoute.
  // - Athletes must NOT mutate top-level workout.shoeId / workout.shoeName because live DB
  //   guard_plan_write() only whitelists `gpsRoute` (not `shoeId`/`shoeName`), so athletes
  //   persist shoe attribution inside `workout.gpsRoute`.
  if (patch.shoeId !== undefined) {
    const matchedShoe = patch.shoeId ? (shoes || []).find((s) => s.id === patch.shoeId) : undefined;
    const shoeLabel = matchedShoe ? formatShoeLabel(matchedShoe) : (workout.gpsRoute?.shoeName || undefined);

    if (isCoach) {
      if (patch.shoeId) {
        workout.shoeId = patch.shoeId;
        if (shoeLabel) workout.shoeName = shoeLabel;
      } else {
        delete workout.shoeId;
        delete workout.shoeName;
      }
    }

    if (patch.shoeId) {
      const existingRoute = workout.gpsRoute && typeof workout.gpsRoute === 'object' ? { ...workout.gpsRoute } : {};
      existingRoute.shoeId = patch.shoeId;
      if (shoeLabel) existingRoute.shoeName = shoeLabel;
      workout.gpsRoute = sanitizeJsonPayload(existingRoute);
    } else if (workout.gpsRoute && typeof workout.gpsRoute === 'object') {
      const cleanedRoute = { ...workout.gpsRoute };
      delete cleanedRoute.shoeId;
      delete cleanedRoute.shoeName;
      if (
        hasRecordedGpsRoute(cleanedRoute) ||
        cleanedRoute.stravaExportedId ||
        cleanedRoute.stravaActivityId ||
        hasWorkoutWeather(cleanedRoute.weather)
      ) {
        workout.gpsRoute = sanitizeJsonPayload(cleanedRoute);
      } else {
        delete workout.gpsRoute;
      }
    }
  }

  // Weather attribution: always stored inside `workout.gpsRoute.weather`
  // so athletes can save weather on both GPS and manual/non-GPS workouts
  // while remaining compatible with prorun_private.guard_plan_write().
  if (patch.weather !== undefined) {
    const normalizedWeather = normalizeWorkoutWeather(patch.weather);
    if (normalizedWeather) {
      const existingRoute = workout.gpsRoute && typeof workout.gpsRoute === 'object' ? { ...workout.gpsRoute } : {};
      existingRoute.weather = normalizedWeather;
      workout.gpsRoute = sanitizeJsonPayload(existingRoute);
    } else if (workout.gpsRoute && typeof workout.gpsRoute === 'object') {
      const cleanedRoute = { ...workout.gpsRoute };
      delete cleanedRoute.weather;
      if (
        hasRecordedGpsRoute(cleanedRoute) ||
        cleanedRoute.stravaExportedId ||
        cleanedRoute.stravaActivityId ||
        cleanedRoute.shoeId
      ) {
        workout.gpsRoute = sanitizeJsonPayload(cleanedRoute);
      } else {
        delete workout.gpsRoute;
      }
    }
  }

  // Coach-only prescription fields
  if (isCoach) {
    if (patch.exercises !== undefined) workout.exercises = patch.exercises;
    if (patch.workoutType !== undefined && patch.workoutType.trim() !== '') {
      workout.type = patch.workoutType;
      if (workout.structuredWorkout) {
        workout.structuredWorkout.name = patch.workoutType;
      }
    }
    if (patch.customDescription !== undefined) {
      workout.customDescription = patch.customDescription;
    }
    if (patch.workoutDate !== undefined) {
      const nextDate = patch.workoutDate;
      const isIsoDate = /^\d{4}-\d{2}-\d{2}$/.test(nextDate);
      if (isIsoDate && nextDate !== workout.date) {
        const targetSlot = findWorkoutSlotForDate(planForDb, nextDate);
        if (targetSlot && (targetSlot.weekIndex !== validWeekIndex || targetSlot.dayIndex !== validDayIndex)) {
          const swapped = swapWorkoutsInPlan(
            planForDb,
            validWeekIndex,
            validDayIndex,
            targetSlot.weekIndex,
            targetSlot.dayIndex,
            nextDate
          );
          planForDb.weeks = swapped.weeks;
        } else {
          workout.date = nextDate;
          workout.day = WEEK_DAYS[getWeekdayIndexFromIso(nextDate)];
        }
      } else {
        workout.date = nextDate;
      }
    }
    if (patch.structuredSteps !== undefined) {
      if (!workout.structuredWorkout) {
        workout.structuredWorkout = {
          id: Math.random().toString(36).substring(2, 11),
          name: workout.type || 'Treino',
          steps: [],
        };
      }
      workout.structuredWorkout.steps = patch.structuredSteps;
    }
  }

  // Update week volumes WITHOUT mutating prescription fields for athletes.
  planForDb.weeks = planForDb.weeks.map((week: any, index: number) => {
    const updatedWeek: any = {
      ...week,
      actualVolume: computeWeekActualVolume(week.workouts),
    };
    if (isCoach) {
      updatedWeek.totalVolume = computeWeekPlannedVolume(week.workouts);
      if (index === 0) {
        if (fallbackPlan?.startDate !== undefined) {
          updatedWeek.planStartDate = fallbackPlan.startDate;
        }
        if (fallbackPlan?.trainingDays !== undefined) {
          updatedWeek.planTrainingDays = fallbackPlan.trainingDays;
        }
      }
    }
    return updatedWeek;
  });

  const cleanPlanForDb = sanitizeJsonPayload(compactPlanRoutesForDatabase(planForDb));
  const planForUi = hydratePlanForUi(cleanPlanForDb, fallbackPlan);

  return {
    planForDb: cleanPlanForDb,
    planForUi,
    updatedWorkout: workout,
  };
}

export function buildAuthoritativeFreeRunPlan(params: {
  dbPlan?: any | null;
  fallbackPlan?: AthletePlan | null;
  run: FreeRun;
}): {
  planForDb: any;
  planForUi: AthletePlan;
} {
  const { dbPlan, fallbackPlan, run } = params;
  // Important: if no row exists in DB yet, never inherit synthetic UI keys from fallbackPlan
  // (like raceStrategy: null) because guard_plan_write() compares top-level keys on INSERT.
  const basePlan = dbPlan ? safeDeepClone(dbPlan) : { weeks: [] };
  const freeRuns = Array.isArray(basePlan.freeRuns) ? [...basePlan.freeRuns] : [];
  const cleanRun = sanitizeJsonPayload(safeDeepClone(run));
  const index = freeRuns.findIndex((item: FreeRun) => item.id === cleanRun.id);
  if (index >= 0) freeRuns[index] = cleanRun;
  else freeRuns.push(cleanRun);

  const planForDb = sanitizeJsonPayload(compactPlanRoutesForDatabase({ ...basePlan, freeRuns }));
  const planForUi = hydratePlanForUi(planForDb, fallbackPlan);

  return { planForDb, planForUi };
}

export function buildAuthoritativeFreeRunDeletion(params: {
  dbPlan?: any | null;
  fallbackPlan?: AthletePlan | null;
  freeRunId: string;
}): {
  planForDb: any;
  planForUi: AthletePlan;
  removed: boolean;
} {
  const { dbPlan, fallbackPlan, freeRunId } = params;
  const basePlan = dbPlan ? safeDeepClone(dbPlan) : { weeks: [] };
  const existingFreeRuns = Array.isArray(basePlan.freeRuns) ? basePlan.freeRuns : [];
  const nextFreeRuns = existingFreeRuns.filter((item: FreeRun) => item?.id !== freeRunId);
  const removed = nextFreeRuns.length !== existingFreeRuns.length;

  const planForDb = sanitizeJsonPayload(
    compactPlanRoutesForDatabase({ ...basePlan, freeRuns: nextFreeRuns })
  );
  const planForUi = hydratePlanForUi(planForDb, fallbackPlan);

  return { planForDb, planForUi, removed };
}

export function buildAuthoritativeWorkoutUnlinkExecution(params: {
  dbPlan?: any | null;
  fallbackPlan?: AthletePlan | null;
  weekIndex: number;
  dayIndex: number;
}): {
  planForDb: any;
  planForUi: AthletePlan;
  updatedWorkout: any;
} {
  const { dbPlan, fallbackPlan, weekIndex, dayIndex } = params;
  const sourcePlan = dbPlan || fallbackPlan;
  if (!sourcePlan || !Array.isArray(sourcePlan.weeks) || sourcePlan.weeks.length === 0) {
    throw new Error('Plano inexistente.');
  }

  const planForDb = safeDeepClone(sourcePlan);
  const validWeekIndex = Math.max(0, Math.min(weekIndex, planForDb.weeks.length - 1));
  const validWeek = planForDb.weeks[validWeekIndex];
  if (!validWeek || !Array.isArray(validWeek.workouts) || validWeek.workouts.length === 0) {
    throw new Error('Semana inexistente no plano.');
  }

  const validDayIndex = Math.max(0, Math.min(dayIndex, validWeek.workouts.length - 1));
  const workout = validWeek.workouts[validDayIndex];
  if (!workout) {
    throw new Error('Treino inexistente no plano.');
  }

  // Only reset execution fields whitelisted by prorun_private.guard_plan_write()
  workout.completed = false;
  workout.feedback = '';
  workout.rpe = 0;
  delete workout.actualDistance;
  delete workout.actualDuration;
  delete workout.avgHeartRate;
  delete workout.gpsRoute;

  planForDb.weeks = planForDb.weeks.map((week: any) => ({
    ...week,
    actualVolume: computeWeekActualVolume(week.workouts),
  }));

  const cleanPlanForDb = sanitizeJsonPayload(compactPlanRoutesForDatabase(planForDb));
  const planForUi = hydratePlanForUi(cleanPlanForDb, fallbackPlan);

  return {
    planForDb: cleanPlanForDb,
    planForUi,
    updatedWorkout: workout,
  };
}

export function buildAuthoritativeCoachFeedbackUpdate(params: {
  dbPlan?: any | null;
  fallbackPlan?: AthletePlan | null;
  isFreeRun?: boolean;
  freeRunId?: string;
  weekIndex?: number;
  dayIndex?: number;
  coachFeedback: string;
  coachReaction?: string;
  coachFeedbackAt: string;
}): {
  planForDb: any;
  planForUi: AthletePlan;
} {
  const {
    dbPlan,
    fallbackPlan,
    isFreeRun,
    freeRunId,
    weekIndex = 0,
    dayIndex = 0,
    coachFeedback,
    coachReaction,
    coachFeedbackAt,
  } = params;

  const sourcePlan = dbPlan || fallbackPlan;
  if (!sourcePlan) {
    throw new Error('Plano inexistente.');
  }

  const planForDb = safeDeepClone(sourcePlan);
  const trimmedFeedback = coachFeedback.trim();
  const trimmedReaction = (coachReaction || '').trim();

  const applyCoachFields = (target: Record<string, any>) => {
    if (!trimmedFeedback && !trimmedReaction) {
      delete target.coachFeedback;
      delete target.coachReaction;
      delete target.coachFeedbackAt;
      return;
    }
    if (trimmedFeedback) target.coachFeedback = trimmedFeedback;
    else delete target.coachFeedback;

    if (trimmedReaction) target.coachReaction = trimmedReaction;
    else delete target.coachReaction;

    target.coachFeedbackAt = coachFeedbackAt;
  };

  if (isFreeRun && freeRunId) {
    if (!Array.isArray(planForDb.freeRuns)) {
      throw new Error('Corrida livre não encontrada no plano.');
    }
    const idx = planForDb.freeRuns.findIndex((item: any) => item?.id === freeRunId);
    if (idx < 0) {
      throw new Error('Corrida livre não encontrada no plano.');
    }
    applyCoachFields(planForDb.freeRuns[idx]);
  } else {
    if (!Array.isArray(planForDb.weeks) || !planForDb.weeks[weekIndex]) {
      throw new Error('Semana inexistente no plano.');
    }
    const workouts = planForDb.weeks[weekIndex].workouts;
    if (!Array.isArray(workouts) || !workouts[dayIndex]) {
      throw new Error('Treino inexistente no plano.');
    }
    applyCoachFields(workouts[dayIndex]);
  }

  const cleanPlanForDb = sanitizeJsonPayload(planForDb);
  const planForUi = hydratePlanForUi(cleanPlanForDb, fallbackPlan);
  return { planForDb: cleanPlanForDb, planForUi };
}

export function isExpiredAuthSessionError(err: unknown): boolean {
  if (!err) return false;
  if (isInvalidRefreshTokenError(err)) return true;
  const message =
    typeof err === 'string'
      ? err
      : typeof err === 'object' && 'message' in err
        ? String((err as any).message || '')
        : '';
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as any).code || '')
      : '';
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as any).status)
      : 0;
  const normalized = message.toLowerCase();
  return (
    status === 401 ||
    code === 'PGRST301' ||
    normalized.includes('jwt expired') ||
    normalized.includes('sessão expirou') ||
    normalized.includes('session expired') ||
    normalized.includes('not authenticated') ||
    normalized.includes('refresh token')
  );
}

export function formatWorkoutSaveErrorMessage(err: unknown): string {
  if (isExpiredAuthSessionError(err)) {
    return 'Sua sessão expirou. Entre novamente para salvar seu treino.';
  }
  return 'Não foi possível salvar. Seus dados foram mantidos. Verifique a conexão e tente novamente.';
}
