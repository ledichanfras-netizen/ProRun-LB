import type { AthletePlan, FreeRun, TrainingWeek } from '../types';
import { activityDistance, type TrainingActivity } from './trainingActivities';

export type SportModality = 'run' | 'bike' | 'swim' | 'other';

export interface ModalityTotals {
  run: number;
  bike: number;
  swim: number;
  other: number;
  hasMultisport: boolean;
}

export interface ModalityBreakdown {
  planned: ModalityTotals;
  actual: ModalityTotals;
  hasMultisport: boolean;
}

const RUN_TYPES = new Set([
  'rodagem',
  'regenerativo',
  'longão',
  'longao',
  'limiar',
  'intervalado',
  'maratona',
  'velocidade',
  'prova',
  'corrida',
  'corrida livre',
]);

const SWIM_KEYWORDS = [
  'natação',
  'natacao',
  'swim',
  'openwater',
  'open water',
  'piscina',
  'águas abertas',
  'aguas abertas',
];

const BIKE_KEYWORDS = [
  'ciclismo',
  'bike',
  'ride',
  'cycling',
  'pedal',
  'velomobile',
  'handcycle',
  'gravel',
  'mtb',
  'rolo',
  'spinning',
];

const OTHER_KEYWORDS = [
  'fortalecimento',
  'força',
  'forca',
  'strength',
  'weight',
  'mobilidade',
  'alongamento',
  'core',
  'funcional',
  'transição',
  'transicao',
  'brick',
  'descanso',
  'rest',
  'yoga',
  'pilates',
  'walk',
  'caminhada',
  'hike',
  'crossfit',
];

const RUN_KEYWORDS = [
  'run',
  'corrida',
  'rodagem',
  'longão',
  'longao',
  'tiro',
  'interval',
  'limiar',
  'tempo',
  'regener',
  'maratona',
  'meia',
  'trilha',
  'trail',
  'velocidade',
  'prova',
];

function includesAny(text: string, words: string[]): boolean {
  return words.some((word) => text.includes(word));
}

/**
 * Classifies a ProRun WorkoutType, Strava sport_type, or imported GPX/TCX sport label
 * into a canonical modality for matching and separated volume tracking.
 */
export function resolveSportModality(typeOrSport?: string, title?: string): SportModality {
  const sport = String(typeOrSport || '').trim().toLowerCase();
  const extra = String(title || '').trim().toLowerCase();

  if (sport) {
    if (includesAny(sport, SWIM_KEYWORDS)) return 'swim';
    if (includesAny(sport, BIKE_KEYWORDS)) return 'bike';
    if (RUN_TYPES.has(sport) || includesAny(sport, RUN_KEYWORDS)) return 'run';
    if (includesAny(sport, OTHER_KEYWORDS)) {
      if (sport === 'other' || sport === 'workout') {
        if (includesAny(extra, SWIM_KEYWORDS)) return 'swim';
        if (includesAny(extra, BIKE_KEYWORDS)) return 'bike';
        if (includesAny(extra, RUN_KEYWORDS)) return 'run';
      }
      return 'other';
    }
  }

  if (extra) {
    if (includesAny(extra, SWIM_KEYWORDS)) return 'swim';
    if (includesAny(extra, BIKE_KEYWORDS)) return 'bike';
    if (includesAny(extra, RUN_KEYWORDS)) return 'run';
  }

  return sport ? 'other' : 'run';
}

export function getModalityLabel(modality: SportModality): string {
  switch (modality) {
    case 'bike':
      return 'Ciclismo';
    case 'swim':
      return 'Natação';
    case 'other':
      return 'Outro';
    default:
      return 'Corrida';
  }
}

export function getFreeWorkoutButtonLabel(modality: SportModality): string {
  switch (modality) {
    case 'bike':
      return 'Como ciclismo livre';
    case 'swim':
      return 'Como natação livre';
    case 'other':
      return 'Como treino livre';
    default:
      return 'Como corrida livre';
  }
}

/**
 * Strict modality compatibility check so bike/swim/run sessions never overwrite each other
 * on double-session (duathlon/triathlon) days.
 */
export function areModalitiesCompatible(
  activityModality: SportModality,
  scheduledModality: SportModality
): boolean {
  return activityModality === scheduledModality;
}

/**
 * Formats speed/pace in the natural unit of each modality:
 * - bike: km/h
 * - swim: mm:ss/100m
 * - run / other: mm:ss/km
 */
export function formatModalityPace(
  durationSeconds: number,
  distanceKm: number,
  modality: SportModality,
  fallbackPace?: string
): string {
  if (!(distanceKm > 0) || !(durationSeconds > 0)) return '';

  if (modality === 'bike') {
    const kmh = distanceKm / (durationSeconds / 3600);
    return `${kmh.toFixed(1).replace('.', ',')} km/h`;
  }

  if (modality === 'swim') {
    const secPer100m = Math.round(durationSeconds / (distanceKm * 10));
    const min = Math.floor(secPer100m / 60);
    const sec = secPer100m % 60;
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}/100m`;
  }

  if (fallbackPace) return `${fallbackPace}/km`;
  const secPerKm = Math.round(durationSeconds / distanceKm);
  const min = Math.floor(secPerKm / 60);
  const sec = secPerKm % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}/km`;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function emptyModalityTotals(): ModalityTotals {
  return { run: 0, bike: 0, swim: 0, other: 0, hasMultisport: false };
}

function finalizeTotals(raw: { run: number; bike: number; swim: number; other: number }): ModalityTotals {
  const run = round1(raw.run);
  const bike = round1(raw.bike);
  const swim = round1(raw.swim);
  const other = round1(raw.other);
  return {
    run,
    bike,
    swim,
    other,
    hasMultisport: bike > 0 || swim > 0,
  };
}

function workoutActualDistance(workout: any): number {
  if (!workout?.completed) return 0;
  const raw = workout.actualDistance;
  if (raw !== undefined && raw !== null && raw !== '') {
    const parsed = Number(String(raw).replace(',', '.'));
    if (Number.isFinite(parsed)) return Math.max(0, parsed);
  }
  const planned = Number(workout.distance);
  return Number.isFinite(planned) ? Math.max(0, planned) : 0;
}

export function computeWeekModalityVolumes(
  week?: Partial<TrainingWeek> | null,
  extraFreeRuns: Array<FreeRun | TrainingActivity> = []
): ModalityBreakdown {
  const planned = { run: 0, bike: 0, swim: 0, other: 0 };
  const actual = { run: 0, bike: 0, swim: 0, other: 0 };
  let sawBikeOrSwimType = false;

  for (const workout of week?.workouts || []) {
    if (!workout || workout.type === 'Descanso') continue;
    const modality = resolveSportModality(workout.type, workout.customDescription);
    if (modality === 'bike' || modality === 'swim') sawBikeOrSwimType = true;

    const plannedKm = Number(workout.distance) || 0;
    if (plannedKm > 0) planned[modality] += plannedKm;

    if (workout.completed) {
      const doneKm = workoutActualDistance(workout);
      if (doneKm > 0) actual[modality] += doneKm;
    }
  }

  for (const run of extraFreeRuns) {
    if (!run) continue;
    const modality = resolveSportModality(run.type, run.customDescription);
    if (modality === 'bike' || modality === 'swim') sawBikeOrSwimType = true;
    const doneKm = activityDistance(run);
    if (doneKm > 0) actual[modality] += doneKm;
  }

  const finalPlanned = finalizeTotals(planned);
  const finalActual = finalizeTotals(actual);
  return {
    planned: finalPlanned,
    actual: finalActual,
    hasMultisport: finalPlanned.hasMultisport || finalActual.hasMultisport || sawBikeOrSwimType,
  };
}

export function computeCycleModalityVolumes(
  plan?: Partial<AthletePlan> | null,
  options?: { visibleOnly?: boolean }
): ModalityBreakdown {
  const visibleOnly = options?.visibleOnly ?? true;
  const weeks = (plan?.weeks || []).filter((w) => (visibleOnly ? w?.isVisible === true : Boolean(w)));
  const planned = { run: 0, bike: 0, swim: 0, other: 0 };
  const actual = { run: 0, bike: 0, swim: 0, other: 0 };
  let sawBikeOrSwimType = false;

  for (const week of weeks) {
    const breakdown = computeWeekModalityVolumes(week);
    if (breakdown.hasMultisport) sawBikeOrSwimType = true;
    planned.run += breakdown.planned.run;
    planned.bike += breakdown.planned.bike;
    planned.swim += breakdown.planned.swim;
    planned.other += breakdown.planned.other;
    actual.run += breakdown.actual.run;
    actual.bike += breakdown.actual.bike;
    actual.swim += breakdown.actual.swim;
    actual.other += breakdown.actual.other;
  }

  for (const run of plan?.freeRuns || []) {
    if (!run) continue;
    const modality = resolveSportModality(run.type, run.customDescription);
    if (modality === 'bike' || modality === 'swim') sawBikeOrSwimType = true;
    const doneKm = activityDistance(run);
    if (doneKm > 0) actual[modality] += doneKm;
  }

  const finalPlanned = finalizeTotals(planned);
  const finalActual = finalizeTotals(actual);
  return {
    planned: finalPlanned,
    actual: finalActual,
    hasMultisport: finalPlanned.hasMultisport || finalActual.hasMultisport || sawBikeOrSwimType,
  };
}

export interface ModalitySummaryItem {
  modality: 'run' | 'bike' | 'swim';
  label: string;
  plannedKm: number;
  actualKm: number;
}

export function getModalitySummaryItems(breakdown: ModalityBreakdown): ModalitySummaryItem[] {
  const entries: Array<{ modality: 'run' | 'bike' | 'swim'; label: string }> = [
    { modality: 'run', label: 'Corrida' },
    { modality: 'bike', label: 'Ciclismo' },
    { modality: 'swim', label: 'Natação' },
  ];
  return entries
    .map(({ modality, label }) => ({
      modality,
      label,
      plannedKm: breakdown.planned[modality],
      actualKm: breakdown.actual[modality],
    }))
    .filter((item) => item.plannedKm > 0 || item.actualKm > 0);
}
