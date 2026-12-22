import type { AthletePlan, TrainingWeek } from '../types';
import { resolveWeekCalendarStart } from './planSchedule';
import { activityDistance, freeRunsInWeek } from './trainingActivities';

type WorkoutSession = TrainingWeek['workouts'][number];

export type CyclePeriodKey = 'prep_general' | 'prep_specific' | 'competitive' | 'transition';

export interface CyclePeriodMeta {
  key: CyclePeriodKey;
  label: string;
  shortLabel: string;
  sublabel: string;
  focus: string;
}

export const CYCLE_PERIOD_ORDER: CyclePeriodKey[] = [
  'prep_general',
  'prep_specific',
  'competitive',
  'transition',
];

export const CYCLE_PERIOD_META: Record<CyclePeriodKey, CyclePeriodMeta> = {
  prep_general: {
    key: 'prep_general',
    label: 'Preparação Geral',
    shortLabel: 'Prep. Geral',
    sublabel: 'Base',
    focus: 'Base aeróbia',
  },
  prep_specific: {
    key: 'prep_specific',
    label: 'Preparação Específica',
    shortLabel: 'Prep. Específica',
    sublabel: 'Construção',
    focus: 'Limiar & ritmo',
  },
  competitive: {
    key: 'competitive',
    label: 'Competitivo',
    shortLabel: 'Competitivo',
    sublabel: 'Pico & Polimento',
    focus: 'Peak & polimento',
  },
  transition: {
    key: 'transition',
    label: 'Transição',
    shortLabel: 'Transição',
    sublabel: 'Recuperação',
    focus: 'Recuperação',
  },
};

export interface CycleWeekPoint {
  index: number;
  weekNumber: number;
  label: string;
  phase: string;
  periodKey: CyclePeriodKey;
  periodLabel: string;
  plannedKm: number;
  executedKm: number;
  intensityPct: number;
  completionPct: number | null;
  hasRace: boolean;
  raceLabel?: string;
}

export interface CyclePeriodSegment {
  key: CyclePeriodKey;
  label: string;
  shortLabel: string;
  sublabel: string;
  startIndex: number;
  endIndex: number;
  weekCount: number;
  weekRangeLabel: string;
  plannedKm: number;
  executedKm: number;
}

export interface CyclePeriodSummary {
  key: CyclePeriodKey;
  label: string;
  shortLabel: string;
  focus: string;
  weekCount: number;
  plannedKm: number;
  executedKm: number;
  avgIntensityPct: number;
}

export interface CycleOrganizationSnapshot {
  weeks: CycleWeekPoint[];
  segments: CyclePeriodSegment[];
  summaries: CyclePeriodSummary[];
  totalPlannedKm: number;
  totalExecutedKm: number;
  maxKm: number;
}

const normalize = (value?: string): string =>
  (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const parseActualDistance = (workout: WorkoutSession): number => {
  if (!workout.completed) return 0;
  if (
    workout.actualDistance !== undefined &&
    workout.actualDistance !== null &&
    String(workout.actualDistance).trim() !== ''
  ) {
    const parsed = Number(String(workout.actualDistance).replace(',', '.'));
    return Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
  }
  return Math.max(0, Number(workout.distance) || 0);
};

const isRunningWorkout = (workout: WorkoutSession): boolean => {
  const type = normalize(workout.type);
  return (
    type !== 'descanso' &&
    type !== 'fortalecimento' &&
    type !== 'natacao' &&
    type !== 'ciclismo'
  );
};

const estimateWorkoutIntensity = (workout: WorkoutSession): number | null => {
  if (!isRunningWorkout(workout)) return null;

  const type = normalize(workout.type);
  const desc = normalize(workout.customDescription);

  let base = 48;
  if (type.includes('regenerativ')) base = 30;
  else if (type.includes('rodagem')) base = 46;
  else if (type.includes('longao')) base = /progressiv|ritmo|z3|limiar|maraton/.test(desc) ? 62 : 54;
  else if (type.includes('maraton')) base = 70;
  else if (type.includes('limiar') || type.includes('tempo')) base = 80;
  else if (type.includes('interval')) base = 90;
  else if (type.includes('velocidade') || type.includes('tiro')) base = 95;
  else if (type.includes('prova')) base = 98;
  else if (type.includes('transicao')) base = 58;

  // Blend in explicit zone cues from the workout description when present.
  if (/\bz5\b/.test(desc)) return Math.max(base, 92);
  if (/\bz4\b/.test(desc)) return Math.max(Math.min(base, 88), 80);
  if (/\bz3\b/.test(desc)) return Math.round((base + 65) / 2);
  if (/\bz1\b/.test(desc) && !/\bz[2-5]\b/.test(desc)) return Math.min(base, 34);
  if (/\bz2\b/.test(desc) && !/\bz[3-5]\b/.test(desc)) return Math.min(base, 50);

  return base;
};

const hasRaceWorkout = (week: TrainingWeek): boolean =>
  (week.workouts || []).some((w) => normalize(w.type) === 'prova');

const classifyWeekPeriod = (
  week: TrainingWeek,
  index: number,
  allWeeks: TrainingWeek[],
  plannedKm: number,
  peakPlannedKm: number,
  raceIndices: number[]
): CyclePeriodKey => {
  const phase = normalize(week.phase);
  const notes = normalize(week.coachNotes);

  if (/transic|pos[- ]?prova|regenera|off[- ]?season|descanso/.test(phase)) {
    return 'transition';
  }
  if (hasRaceWorkout(week) || /pico|peak|poliment|taper|competit/.test(phase)) {
    return 'competitive';
  }
  if (/construc|especif|limiar|desenvolv/.test(phase)) {
    return 'prep_specific';
  }
  if (/base|geral|adapt|intro|fundament/.test(phase)) {
    // Detect post-race transition weeks automatically even if phase still says "Base".
    const afterRace = raceIndices.some((raceIdx) => raceIdx < index);
    if (
      afterRace &&
      (plannedKm === 0 || (peakPlannedKm > 0 && plannedKm <= peakPlannedKm * 0.45))
    ) {
      return 'transition';
    }
    return 'prep_general';
  }

  // Fallback heuristics for custom phase labels.
  const afterRace = raceIndices.some((raceIdx) => raceIdx < index);
  if (
    (afterRace && (plannedKm === 0 || (peakPlannedKm > 0 && plannedKm <= peakPlannedKm * 0.45))) ||
    /transic|pos[- ]?prova|recuperacao fisica e mental/.test(notes)
  ) {
    return 'transition';
  }
  if (raceIndices.some((raceIdx) => raceIdx === index + 1)) {
    return 'competitive';
  }
  const progress = allWeeks.length > 1 ? index / (allWeeks.length - 1) : 0;
  if (progress >= 0.75) return 'competitive';
  if (progress >= 0.4) return 'prep_specific';
  return 'prep_general';
};

export function buildCycleOrganizationSnapshot(
  plan: AthletePlan | null | undefined
): CycleOrganizationSnapshot {
  const rawWeeks = plan?.weeks || [];
  if (!rawWeeks.length) {
    return {
      weeks: [],
      segments: [],
      summaries: CYCLE_PERIOD_ORDER.map((key) => ({
        key,
        label: CYCLE_PERIOD_META[key].label,
        shortLabel: CYCLE_PERIOD_META[key].shortLabel,
        focus: CYCLE_PERIOD_META[key].focus,
        weekCount: 0,
        plannedKm: 0,
        executedKm: 0,
        avgIntensityPct: 0,
      })),
      totalPlannedKm: 0,
      totalExecutedKm: 0,
      maxKm: 0,
    };
  }

  const rawPlanned = rawWeeks.map((week) =>
    Math.round(
      (week.workouts || []).reduce((sum, w) => sum + (Number(w.distance) || 0), 0) * 10
    ) / 10
  );
  const peakPlannedKm = Math.max(0, ...rawPlanned);
  const raceIndices = rawWeeks
    .map((w, idx) => (hasRaceWorkout(w) ? idx : -1))
    .filter((idx) => idx >= 0);

  const weeks: CycleWeekPoint[] = rawWeeks.map((week, idx) => {
    const workouts = week.workouts || [];
    const plannedKm = rawPlanned[idx];
    const prescribedRealKm = workouts.reduce((sum, w) => sum + parseActualDistance(w), 0);
    const weekStartIso = resolveWeekCalendarStart(plan, idx);
    const freeKm =
      plan && weekStartIso
        ? freeRunsInWeek(plan, weekStartIso).reduce((sum, run) => sum + activityDistance(run), 0)
        : 0;
    const executedKm = Math.round((prescribedRealKm + freeKm) * 10) / 10;

    // Distance-weighted running intensity (falls back to equal session weight if no distances set).
    let weightedSum = 0;
    let totalWeight = 0;
    let fallbackSum = 0;
    let fallbackCount = 0;

    for (const workout of workouts) {
      const intensity = estimateWorkoutIntensity(workout);
      if (intensity === null) continue;
      const dist = Number(workout.distance) || 0;
      if (dist > 0) {
        weightedSum += intensity * dist;
        totalWeight += dist;
      }
      fallbackSum += intensity;
      fallbackCount += 1;
    }

    const intensityPct =
      totalWeight > 0
        ? Math.round(weightedSum / totalWeight)
        : fallbackCount > 0
        ? Math.round(fallbackSum / fallbackCount)
        : 0;

    const periodKey = classifyWeekPeriod(
      week,
      idx,
      rawWeeks,
      plannedKm,
      peakPlannedKm,
      raceIndices
    );
    const hasRace = hasRaceWorkout(week);
    const weekNumber = Number(week.weekNumber) || idx + 1;

    return {
      index: idx,
      weekNumber,
      label: `S${weekNumber}`,
      phase: week.phase || CYCLE_PERIOD_META[periodKey].sublabel,
      periodKey,
      periodLabel: CYCLE_PERIOD_META[periodKey].label,
      plannedKm,
      executedKm,
      intensityPct,
      completionPct: plannedKm > 0 ? Math.round((executedKm / plannedKm) * 100) : null,
      hasRace,
      raceLabel: hasRace ? plan?.raceDistance || 'Prova' : undefined,
    };
  });

  // Group contiguous weeks sharing the same period into timeline banner segments.
  const segments: CyclePeriodSegment[] = [];
  for (const w of weeks) {
    const prev = segments[segments.length - 1];
    if (prev && prev.key === w.periodKey) {
      prev.endIndex = w.index;
      prev.weekCount += 1;
      prev.plannedKm = Math.round((prev.plannedKm + w.plannedKm) * 10) / 10;
      prev.executedKm = Math.round((prev.executedKm + w.executedKm) * 10) / 10;
      prev.weekRangeLabel = `${weeks[prev.startIndex].label}–${w.label}`;
    } else {
      const meta = CYCLE_PERIOD_META[w.periodKey];
      segments.push({
        key: w.periodKey,
        label: meta.label,
        shortLabel: meta.shortLabel,
        sublabel: meta.sublabel,
        startIndex: w.index,
        endIndex: w.index,
        weekCount: 1,
        weekRangeLabel: w.label,
        plannedKm: w.plannedKm,
        executedKm: w.executedKm,
      });
    }
  }

  const summaries: CyclePeriodSummary[] = CYCLE_PERIOD_ORDER.map((key) => {
    const items = weeks.filter((w) => w.periodKey === key);
    const activeIntensity = items.filter((w) => w.intensityPct > 0);
    return {
      key,
      label: CYCLE_PERIOD_META[key].label,
      shortLabel: CYCLE_PERIOD_META[key].shortLabel,
      focus: CYCLE_PERIOD_META[key].focus,
      weekCount: items.length,
      plannedKm: Math.round(items.reduce((sum, w) => sum + w.plannedKm, 0) * 10) / 10,
      executedKm: Math.round(items.reduce((sum, w) => sum + w.executedKm, 0) * 10) / 10,
      avgIntensityPct:
        activeIntensity.length > 0
          ? Math.round(
              activeIntensity.reduce((sum, w) => sum + w.intensityPct, 0) / activeIntensity.length
            )
          : 0,
    };
  });

  const totalPlannedKm = Math.round(weeks.reduce((sum, w) => sum + w.plannedKm, 0) * 10) / 10;
  const totalExecutedKm = Math.round(weeks.reduce((sum, w) => sum + w.executedKm, 0) * 10) / 10;
  const maxKm = Math.max(0, ...weeks.map((w) => Math.max(w.plannedKm, w.executedKm)));

  return { weeks, segments, summaries, totalPlannedKm, totalExecutedKm, maxKm };
}
