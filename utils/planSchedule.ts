import type { AthletePlan, TrainingWeek } from '../types';
import { getLocalDateString, getWorkoutDateString, parseDateString } from './time';
import { safeDeepClone } from './helpers';

export const WEEK_DAYS = [
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
  'Domingo',
] as const;

const isValidIsoDate = (date?: string): date is string =>
  Boolean(
    date &&
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      getLocalDateString(parseDateString(date)) === date
  );

export function getWeekdayIndexFromIso(date: string): number {
  const day = parseDateString(date).getDay();
  return day === 0 ? 6 : day - 1;
}

export function getCalendarWeekStart(date: string): string {
  const d = parseDateString(date);
  d.setDate(d.getDate() - getWeekdayIndexFromIso(date));
  return getLocalDateString(d);
}

/**
 * Resolves the Monday YYYY-MM-DD start of a week slot, honoring explicit calendarStartDate
 * before falling back to plan.startDate or workout dates inside the week.
 */
export function resolveWeekCalendarStart(
  plan: Pick<AthletePlan, 'startDate' | 'weeks'> | null | undefined,
  weekIndex: number
): string | null {
  const week = plan?.weeks?.[weekIndex];
  if (!week) return null;
  if (isValidIsoDate(week.calendarStartDate)) {
    return getCalendarWeekStart(week.calendarStartDate);
  }
  const anchor = plan?.startDate || (week as any).planStartDate;
  if (isValidIsoDate(anchor)) {
    return getWorkoutDateString(anchor, weekIndex, 0);
  }
  const firstDated = (week.workouts || []).find((w) => isValidIsoDate(w?.date))?.date;
  if (firstDated) {
    return getCalendarWeekStart(firstDated);
  }
  return null;
}

/**
 * Resolves the authoritative ISO calendar date for a specific workout slot.
 * Prefers explicit workout.date when valid so rescheduled/imported dates stay intact.
 */
export function resolveWorkoutDate(
  plan: Pick<AthletePlan, 'startDate' | 'weeks'> | null | undefined,
  weekIndex: number,
  dayIndex: number
): string | null {
  const week = plan?.weeks?.[weekIndex];
  const workout = week?.workouts?.[dayIndex];
  if (isValidIsoDate(workout?.date)) {
    return workout.date;
  }
  const weekStartIso = resolveWeekCalendarStart(plan, weekIndex);
  if (weekStartIso) {
    if ((week?.workouts?.length ?? 0) === 7) {
      return getWorkoutDateString(weekStartIso, 0, dayIndex);
    }
    if (isValidIsoDate(week?.calendarStartDate)) {
      return getWorkoutDateString(week.calendarStartDate, 0, dayIndex);
    }
  }
  const anchor = plan?.startDate || (week as any)?.planStartDate;
  if (isValidIsoDate(anchor)) {
    return getWorkoutDateString(anchor, weekIndex, dayIndex);
  }
  return null;
}

/**
 * Finds the (weekIndex, dayIndex) slot corresponding to a calendar date,
 * checking explicit workout.date first, then week.calendarStartDate, then plan.startDate.
 */
export function findWorkoutSlotForDate(
  plan: Pick<AthletePlan, 'startDate' | 'weeks'> | null | undefined,
  targetDateStr: string
): { weekIndex: number; dayIndex: number } | null {
  if (!plan?.weeks?.length || !isValidIsoDate(targetDateStr)) return null;

  for (let wIdx = 0; wIdx < plan.weeks.length; wIdx++) {
    const workouts = plan.weeks[wIdx]?.workouts || [];
    const exactDayIdx = workouts.findIndex((w) => w?.date === targetDateStr);
    if (exactDayIdx >= 0) {
      return { weekIndex: wIdx, dayIndex: exactDayIdx };
    }
  }

  const targetWeekStart = getCalendarWeekStart(targetDateStr);
  const weekdayIdx = getWeekdayIndexFromIso(targetDateStr);

  for (let wIdx = 0; wIdx < plan.weeks.length; wIdx++) {
    const week = plan.weeks[wIdx];
    const isRegular7Day = !week?.id?.startsWith('import-') && (week?.workouts?.length ?? 0) === 7;
    if (!isRegular7Day) continue;
    const weekStartIso = resolveWeekCalendarStart(plan, wIdx);
    const candidate = week?.workouts?.[weekdayIdx];
    if (
      weekStartIso === targetWeekStart &&
      candidate &&
      (!isValidIsoDate(candidate.date) || candidate.date === targetDateStr)
    ) {
      return { weekIndex: wIdx, dayIndex: weekdayIdx };
    }
  }

  if (isValidIsoDate(plan.startDate)) {
    const anchorMonday = getCalendarWeekStart(plan.startDate);
    const diffMs = parseDateString(targetDateStr).getTime() - parseDateString(anchorMonday).getTime();
    const diffDays = Math.round(diffMs / 86400000);
    const weekIndex = Math.floor(diffDays / 7);
    const dayIndex = ((diffDays % 7) + 7) % 7;
    const week = plan.weeks[weekIndex];
    const isRegular7Day = !week?.id?.startsWith('import-') && (week?.workouts?.length ?? 0) === 7;
    const candidate = week?.workouts?.[dayIndex];
    if (
      isRegular7Day &&
      candidate &&
      (!isValidIsoDate(candidate.date) || candidate.date === targetDateStr)
    ) {
      return { weekIndex, dayIndex };
    }
  }

  return null;
}

export function recalculateWeekVolumes(week: TrainingWeek): TrainingWeek {
  const workouts = week.workouts || [];
  const plannedKm = workouts.reduce((acc, curr) => acc + (Number(curr.distance) || 0), 0);
  const realKm = workouts.reduce((acc, curr) => {
    if (curr.completed) {
      const d =
        curr.actualDistance !== undefined &&
        curr.actualDistance !== null &&
        String(curr.actualDistance) !== ''
          ? Number(String(curr.actualDistance).replace(',', '.'))
          : Number(curr.distance) || 0;
      return acc + (Number.isNaN(d) ? 0 : d);
    }
    return acc;
  }, 0);

  return {
    ...week,
    totalVolume: Math.round(plannedKm * 10) / 10,
    actualVolume: Math.round(realKm * 10) / 10,
  };
}

/**
 * Re-aligns workout `.day` and `.date` fields to match each week/day slot's real calendar date
 * when the plan (or week) defines a valid start date. Prevents calendar mismatch errors after
 * moving, swapping, inserting, deleting, or reordering weeks/workouts.
 */
export function syncPlanWorkoutDates(plan: AthletePlan): AthletePlan {
  if (!plan || !Array.isArray(plan.weeks)) return plan;

  const hasPlanStart = isValidIsoDate(plan.startDate);
  let changed = false;

  const nextWeeks = plan.weeks.map((week, weekIndex) => {
    const workouts = week.workouts || [];
    const hasWeekStart = isValidIsoDate(week.calendarStartDate);
    if (!hasPlanStart && !hasWeekStart) return week;
    if (week.id?.startsWith('import-') || workouts.length !== 7) return week;

    const weekHasAnyDate = workouts.some((w) => Boolean(w.date));
    let weekChanged = false;

    const nextWorkouts = workouts.map((workout, dayIndex) => {
      const expectedDay = WEEK_DAYS[dayIndex] || workout.day;
      const expectedDate = hasWeekStart
        ? getWorkoutDateString(week.calendarStartDate!, 0, dayIndex)
        : getWorkoutDateString(plan.startDate!, weekIndex, dayIndex);

      const shouldSetDate = weekHasAnyDate || Boolean(workout.date) || Boolean(plan.prescriptionReview);
      const nextDate = shouldSetDate ? expectedDate : workout.date;

      if (workout.day !== expectedDay || workout.date !== nextDate) {
        weekChanged = true;
        return {
          ...workout,
          day: expectedDay,
          ...(nextDate ? { date: nextDate } : {}),
        };
      }
      return workout;
    });

    if (!weekChanged) return week;
    changed = true;
    return { ...week, workouts: nextWorkouts };
  });

  if (!changed) return plan;
  return { ...plan, weeks: nextWeeks };
}

/**
 * Swaps two workout slots in a plan (within the same week or across weeks) while keeping
 * each slot's day label and calendar date strictly synchronized to its slot position.
 * Also supports moving a workout by explicitTargetDate inside imported/non-7-day weeks.
 */
export function swapWorkoutsInPlan(
  plan: AthletePlan,
  fromWeekIndex: number,
  fromDayIndex: number,
  toWeekIndex: number,
  toDayIndex: number,
  explicitTargetDate?: string
): AthletePlan {
  if (!plan || !Array.isArray(plan.weeks)) {
    throw new Error('Plano inexistente.');
  }
  const fromWeek = plan.weeks[fromWeekIndex];
  if (!fromWeek?.workouts?.[fromDayIndex]) {
    throw new Error('Posição de treino inválida.');
  }

  const nextPlan: AthletePlan = safeDeepClone(plan);
  const targetWeek = nextPlan.weeks[toWeekIndex];

  // Irregular/imported week fallback: when no matching slot exists at toDayIndex, or when moving
  // within/between irregular/imported weeks to a free explicitTargetDate, move the workout directly
  // and keep affected weeks sorted chronologically.
  const fromIsIrregular =
    Boolean(fromWeek.id?.startsWith('import-')) || fromWeek.workouts.length !== 7;
  const targetIsIrregular =
    Boolean(targetWeek?.id?.startsWith('import-')) || (targetWeek?.workouts?.length ?? 0) !== 7;
  const targetWorkoutAtSlot = targetWeek?.workouts?.[toDayIndex];
  const hasAnyWorkoutOnTargetDate = isValidIsoDate(explicitTargetDate)
    ? nextPlan.weeks.some((w) => (w.workouts || []).some((wk) => wk?.date === explicitTargetDate))
    : false;

  if (
    isValidIsoDate(explicitTargetDate) &&
    (!targetWorkoutAtSlot ||
      (fromIsIrregular &&
        targetIsIrregular &&
        !hasAnyWorkoutOnTargetDate &&
        targetWorkoutAtSlot.date !== explicitTargetDate))
  ) {
    const moved = {
      ...nextPlan.weeks[fromWeekIndex].workouts[fromDayIndex],
      date: explicitTargetDate,
      day: WEEK_DAYS[getWeekdayIndexFromIso(explicitTargetDate)],
    };
    const destWeekIdx = nextPlan.weeks.findIndex(
      (w, idx) => resolveWeekCalendarStart(nextPlan, idx) === getCalendarWeekStart(explicitTargetDate)
    );
    if (destWeekIdx >= 0 && destWeekIdx !== fromWeekIndex) {
      nextPlan.weeks[fromWeekIndex].workouts.splice(fromDayIndex, 1);
      nextPlan.weeks[destWeekIdx].workouts.push(moved);
      nextPlan.weeks[destWeekIdx].workouts.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      nextPlan.weeks[fromWeekIndex] = recalculateWeekVolumes(nextPlan.weeks[fromWeekIndex]);
      nextPlan.weeks[destWeekIdx] = recalculateWeekVolumes(nextPlan.weeks[destWeekIdx]);
    } else {
      nextPlan.weeks[fromWeekIndex].workouts[fromDayIndex] = moved;
      nextPlan.weeks[fromWeekIndex].workouts.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      nextPlan.weeks[fromWeekIndex] = recalculateWeekVolumes(nextPlan.weeks[fromWeekIndex]);
    }
    return syncPlanWorkoutDates(nextPlan);
  }

  const toWeek = nextPlan.weeks[toWeekIndex];
  if (!toWeek?.workouts?.[toDayIndex]) {
    throw new Error('Posição de treino inválida.');
  }

  const fromWorkout = { ...nextPlan.weeks[fromWeekIndex].workouts[fromDayIndex] };
  const toWorkout = { ...nextPlan.weeks[toWeekIndex].workouts[toDayIndex] };

  const resolveSlotDate = (
    wIdx: number,
    dIdx: number,
    existingWorkoutDate?: string
  ): string | undefined => {
    const w = nextPlan.weeks[wIdx];
    if (w?.id?.startsWith('import-') || (w?.workouts?.length ?? 0) !== 7) {
      if (isValidIsoDate(existingWorkoutDate)) return existingWorkoutDate;
    }
    if (isValidIsoDate(w?.calendarStartDate) && (w?.workouts?.length ?? 0) === 7) {
      return getWorkoutDateString(w.calendarStartDate!, 0, dIdx);
    }
    if (isValidIsoDate(nextPlan.startDate) && (w?.workouts?.length ?? 0) === 7) {
      return getWorkoutDateString(nextPlan.startDate!, wIdx, dIdx);
    }
    return isValidIsoDate(existingWorkoutDate) ? existingWorkoutDate : undefined;
  };

  const fromSlotDate = resolveSlotDate(fromWeekIndex, fromDayIndex, fromWorkout.date);
  const toSlotDate =
    resolveSlotDate(toWeekIndex, toDayIndex, toWorkout.date) ||
    (isValidIsoDate(explicitTargetDate) ? explicitTargetDate : undefined);

  const fromIsRegular = (nextPlan.weeks[fromWeekIndex]?.workouts?.length ?? 0) === 7 && !nextPlan.weeks[fromWeekIndex]?.id?.startsWith('import-');
  const toIsRegular = (nextPlan.weeks[toWeekIndex]?.workouts?.length ?? 0) === 7 && !nextPlan.weeks[toWeekIndex]?.id?.startsWith('import-');

  const fromDayName = fromIsRegular
    ? WEEK_DAYS[fromDayIndex] || fromWorkout.day
    : fromSlotDate
    ? WEEK_DAYS[getWeekdayIndexFromIso(fromSlotDate)]
    : fromWorkout.day;
  const toDayName = toIsRegular
    ? WEEK_DAYS[toDayIndex] || toWorkout.day
    : toSlotDate
    ? WEEK_DAYS[getWeekdayIndexFromIso(toSlotDate)]
    : toWorkout.day;

  const nextFromSlot = { ...toWorkout, day: fromDayName };
  if (fromSlotDate) nextFromSlot.date = fromSlotDate;
  else delete nextFromSlot.date;

  const nextToSlot = { ...fromWorkout, day: toDayName };
  if (toSlotDate) nextToSlot.date = toSlotDate;
  else delete nextToSlot.date;

  nextPlan.weeks[fromWeekIndex].workouts[fromDayIndex] = nextFromSlot;
  nextPlan.weeks[toWeekIndex].workouts[toDayIndex] = nextToSlot;

  const affectedWeeks = Array.from(new Set([fromWeekIndex, toWeekIndex]));
  for (const wIdx of affectedWeeks) {
    if (!nextPlan.weeks[wIdx].id?.startsWith('import-') && nextPlan.weeks[wIdx].workouts.length !== 7) {
      nextPlan.weeks[wIdx].workouts.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    } else if (nextPlan.weeks[wIdx].id?.startsWith('import-')) {
      nextPlan.weeks[wIdx].workouts.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    }
    nextPlan.weeks[wIdx] = recalculateWeekVolumes(nextPlan.weeks[wIdx]);
  }

  return syncPlanWorkoutDates(nextPlan);
}
