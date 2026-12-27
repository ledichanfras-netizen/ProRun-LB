import type { Athlete, AthletePlan, RunningShoe } from '../types';
import { calculatePaces, calculateRacePredictions, formatTime, parsePaceToMinPerKm, type RacePrediction } from './calculations';
import { runningRecords } from './raceResults';
import { calculateShoeStats, formatShoeLabel, isRunningShoeWorkout } from './shoeUtils';
import { calculateATL_CTL_TSB, parseWorkoutDurationToMinutes } from './stressModel';
import { buildCoachOverview, type CoachOverviewRow } from './coachOverview';
import { getLocalDateString, parseDateString } from './time';
import { activityDistance, getTrainingActivities, type TrainingActivity } from './trainingActivities';
import { uniqueTrainingActivities } from './uniqueTrainingActivities';

export interface RestingHrBaseline {
  latest: number | null;
  latestDate: string | null;
  baselineAvg: number | null;
  sampleCount: number;
  delta: number | null;
  status: 'normal' | 'elevated' | 'low' | 'insufficient';
  summary: string;
}

export interface UnifiedReadinessSummary {
  score: number;
  hasCheckinToday: boolean;
  latestCheckinDate: string | null;
  latestCheckinScore: number | null;
  tsb: number;
  tsbFreshnessPct: number;
  status: 'peak' | 'high' | 'moderate' | 'low';
  label: string;
  athleteAdvice: string;
  coachAdvice: string;
  restingHr: RestingHrBaseline;
}

export interface ZoneAdherenceSession {
  date: string;
  type: string;
  distanceKm: number;
  actualPaceMinKm: number;
  actualPaceStr: string;
  targetMinPaceStr: string;
  targetMaxPaceStr: string;
  targetSource?: 'step' | 'description_pace' | 'description_zone' | 'default_zone';
  targetLabel?: string;
  status: 'on_target' | 'too_fast' | 'too_slow';
}

export interface ZoneAdherenceSummary {
  evaluatedCount: number;
  onTargetCount: number;
  tooFastEasyCount: number;
  adherencePct: number | null;
  headline: string;
  detail: string;
  recentSessions: ZoneAdherenceSession[];
}

export interface GpsBestSplit {
  label: string;
  distanceKm: number;
  timeFormatted: string;
  paceStr: string;
  date: string;
}

export interface RunnerPassportStats {
  totalCompletedWorkouts: number;
  totalCompletedKm: number;
  totalRunningMinutes: number;
  averagePaceStr: string | null;
  currentVdot: number;
  levelLabel: string;
  predictions: RacePrediction[];
  officialRecords: {
    distanceLabel: string;
    distanceKm: number;
    time: string | null;
    paceStr: string | null;
    raceName: string | null;
    date: string | null;
  }[];
  gpsBest1k: GpsBestSplit | null;
  primaryShoe: {
    shoe: RunningShoe;
    label: string;
    totalKm: number;
    usagePercent: number;
  } | null;
  goalCountdown: {
    goalTitle: string;
    targetDate: string | null;
    daysRemaining: number | null;
    progressPct: number;
  };
}

export interface MonthlyEvolutionReport {
  monthKey: string;
  monthLabel: string;
  athleteName: string;
  workoutsCompleted: number;
  plannedWorkouts: number;
  completedPlanned: number;
  adherencePct: number;
  totalKm: number;
  plannedKm: number;
  totalMinutes: number;
  avgPaceStr: string | null;
  avgRpe: number | null;
  avgReadiness: number | null;
  vdot: number;
  experienceLevel: string;
  zoneAdherencePct: number | null;
  bestSessionLabel: string | null;
  goalLabel: string | null;
  shareText: string;
}

export type CoachTriageBucket = 'urgent' | 'pending' | 'ready';

export interface CoachTriageItem {
  row: CoachOverviewRow;
  bucket: CoachTriageBucket;
  acwr: number | null;
  ctl: number;
  tsb: number;
  adherencePct: number;
  zoneAdherencePct: number | null;
  tooFastEasyCount: number;
  readyForProgression: boolean;
  bucketReasons: string[];
}

const MIN_VALID_1K_SECONDS = 150; // 02:30/km (world-class ceiling, rejects GPS spikes like 00:08)
const MAX_VALID_1K_SECONDS = 1200; // 20:00/km

function getActivityDurationMinutes(act: TrainingActivity): number {
  const manual = parseWorkoutDurationToMinutes(act.actualDuration);
  if (manual > 0) return manual;
  const routeSec =
    act.gpsRoute?.totalDurationSeconds ??
    act.gpsRoute?.durationSeconds ??
    act.route?.totalDurationSeconds ??
    act.route?.durationSeconds ??
    0;
  return Number.isFinite(routeSec) && routeSec > 0 ? routeSec / 60 : 0;
}

function getDeduplicatedCompletedActivities(
  athlete: Athlete | null | undefined,
  plan: AthletePlan | null | undefined,
  today: string
): TrainingActivity[] {
  const archivedAsPlans: AthletePlan[] = (athlete?.archivedPlans || []).map((archived) => ({
    weeks: archived.weeks || [],
    startDate: archived.startDate,
    endDate: archived.endDate,
    specificGoal: archived.specificGoal,
  }));
  return uniqueTrainingActivities(plan, archivedAsPlans).filter(
    (a) => a.completed && a.type !== 'Descanso' && a.date <= today
  );
}

function formatTwoDigitPace(seconds: number): string {
  const rounded = Math.max(1, Math.round(seconds));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function findBestSliding1kFromSamples(
  samples: NonNullable<NonNullable<TrainingActivity['gpsRoute']>['telemetrySamples']>
): number | null {
  if (!Array.isArray(samples) || samples.length < 2) return null;

  const cleanPoints = samples
    .filter(
      (s) =>
        s &&
        typeof s.distanceKm === 'number' &&
        Number.isFinite(s.distanceKm) &&
        typeof s.durationSeconds === 'number' &&
        Number.isFinite(s.durationSeconds)
    )
    .map((s) => ({ distanceKm: s.distanceKm, durationSeconds: s.durationSeconds }));

  if (cleanPoints.length < 2) return null;

  const ordered =
    cleanPoints[0].distanceKm > 0.005 && cleanPoints[0].durationSeconds > 0
      ? [{ distanceKm: 0, durationSeconds: 0 }, ...cleanPoints]
      : cleanPoints;

  let bestSec = Infinity;
  let segmentStart = 0;

  for (let right = 1; right < ordered.length; right++) {
    const prev = ordered[right - 1];
    const curr = ordered[right];
    const dKm = curr.distanceKm - prev.distanceKm;
    const dSec = curr.durationSeconds - prev.durationSeconds;

    // Reset continuity on backward/duplicate jumps, large GPS gaps (>600m), or GPS speed spikes (<2:15/km)
    if (dKm <= 0 || dSec <= 0 || dKm > 0.6 || (dKm >= 0.03 && dSec / dKm < 135)) {
      segmentStart = right;
      continue;
    }

    if (curr.distanceKm - ordered[segmentStart].distanceKm < 1.0) continue;

    let left = segmentStart;
    while (left + 1 < right && ordered[left + 1].distanceKm <= curr.distanceKm - 1.0) {
      left++;
    }

    const targetStartKm = curr.distanceKm - 1.0;
    const spanKm = ordered[left + 1].distanceKm - ordered[left].distanceKm;
    const frac =
      spanKm > 0
        ? Math.min(1, Math.max(0, (targetStartKm - ordered[left].distanceKm) / spanKm))
        : 0;
    const startSec =
      ordered[left].durationSeconds +
      (ordered[left + 1].durationSeconds - ordered[left].durationSeconds) * frac;
    const split1kSec = curr.durationSeconds - startSec;

    if (split1kSec >= MIN_VALID_1K_SECONDS && split1kSec <= MAX_VALID_1K_SECONDS && split1kSec < bestSec) {
      bestSec = split1kSec;
    }
  }

  return Number.isFinite(bestSec) ? bestSec : null;
}

export function extractBest1kFromActivity(
  act: TrainingActivity
): { seconds: number; paceStr: string } | null {
  if (!isRunningShoeWorkout(act.type) || act.type === 'Transição') return null;

  const route = act.gpsRoute || act.route;
  if (!route || route.source === 'manual_or_indoor') return null;

  const distKm = Math.max(activityDistance(act), Number(route.totalDistanceKm) || 0);
  const totalSec =
    Number(route.totalDurationSeconds || route.durationSeconds || 0) ||
    getActivityDurationMinutes(act) * 60;

  if (distKm < 0.98) return null;
  if (totalSec > 0 && totalSec < MIN_VALID_1K_SECONDS) return null;

  let bestSec = Infinity;
  let bestPaceStr: string | null = null;

  const splits = Array.isArray(route.kmSplits) ? route.kmSplits : [];
  let prevSplitTimeSec = 0;
  const seenIntegerKms = new Set<number>();

  for (let idx = 0; idx < splits.length; idx++) {
    const split = splits[idx];
    if (!split || typeof split.km !== 'number' || !Number.isFinite(split.km) || split.km < 1) {
      continue;
    }

    // Only integer 1 km splits can count (partial trailing splits like 5.3 km are excluded).
    if (Math.abs(split.km - Math.round(split.km)) > 0.001) {
      continue;
    }

    const kmNum = Math.round(split.km);
    if (seenIntegerKms.has(kmNum)) {
      continue;
    }

    // Legacy GPX parser labeled trailing partial split with next integer km (e.g. km: 6 on 5.2 km run).
    const isTrailingPartial =
      idx === splits.length - 1 &&
      distKm > 0 &&
      kmNum > Math.floor(distKm + 0.05) &&
      distKm - (kmNum - 1) < 0.95;
    if (isTrailingPartial) {
      continue;
    }

    let splitDurSec = 0;
    if (
      typeof split.durationSeconds === 'number' &&
      Number.isFinite(split.durationSeconds) &&
      split.durationSeconds > 0
    ) {
      splitDurSec = split.durationSeconds;
    } else if (
      typeof split.splitTimeSeconds === 'number' &&
      Number.isFinite(split.splitTimeSeconds) &&
      split.splitTimeSeconds > prevSplitTimeSec
    ) {
      splitDurSec = split.splitTimeSeconds - prevSplitTimeSec;
    } else if (
      typeof split.paceSeconds === 'number' &&
      Number.isFinite(split.paceSeconds) &&
      split.paceSeconds > 0
    ) {
      splitDurSec = split.paceSeconds;
    }

    if (
      typeof split.splitTimeSeconds === 'number' &&
      Number.isFinite(split.splitTimeSeconds) &&
      split.splitTimeSeconds > prevSplitTimeSec
    ) {
      prevSplitTimeSec = split.splitTimeSeconds;
    } else if (splitDurSec > 0) {
      prevSplitTimeSec += splitDurSec;
    }
    seenIntegerKms.add(kmNum);

    if (splitDurSec < MIN_VALID_1K_SECONDS || splitDurSec > MAX_VALID_1K_SECONDS) {
      continue;
    }

    const parsedPaceSec =
      typeof split.paceSeconds === 'number' && Number.isFinite(split.paceSeconds) && split.paceSeconds > 0
        ? split.paceSeconds
        : split.pace
        ? parsePaceToMinPerKm(split.pace) * 60
        : 0;

    if (parsedPaceSec > 0) {
      if (parsedPaceSec < MIN_VALID_1K_SECONDS || parsedPaceSec > MAX_VALID_1K_SECONDS) {
        continue;
      }
      // Reject partial splits where reported pace disagrees strongly with raw duration.
      if (Math.abs(parsedPaceSec - splitDurSec) > 25) {
        continue;
      }
    }

    if (splitDurSec < bestSec) {
      bestSec = splitDurSec;
      const validRawPace =
        split.pace &&
        parsedPaceSec > 0 &&
        Math.abs(parsedPaceSec - splitDurSec) <= 2
          ? split.pace
          : null;
      bestPaceStr = validRawPace || formatTwoDigitPace(splitDurSec);
    }
  }

  const slidingBestSec = route.telemetrySamples?.length
    ? findBestSliding1kFromSamples(route.telemetrySamples)
    : null;
  if (slidingBestSec !== null && slidingBestSec < bestSec) {
    bestSec = slidingBestSec;
    bestPaceStr = formatTwoDigitPace(slidingBestSec);
  }

  // Fallback for ~1 km GPS runs saved without kmSplits or telemetrySamples.
  if (
    !Number.isFinite(bestSec) &&
    distKm >= 0.98 &&
    distKm <= 1.35 &&
    totalSec > 0 &&
    ((Array.isArray(route.points) && route.points.length >= 2) ||
      (typeof route.polyline === 'string' && route.polyline.trim().length > 0))
  ) {
    const estimated1kSec = totalSec / distKm;
    if (estimated1kSec >= MIN_VALID_1K_SECONDS && estimated1kSec <= MAX_VALID_1K_SECONDS) {
      bestSec = estimated1kSec;
      bestPaceStr = formatTwoDigitPace(estimated1kSec);
    }
  }

  if (!Number.isFinite(bestSec) || !bestPaceStr) return null;
  return { seconds: bestSec, paceStr: bestPaceStr };
}

const getSortedReadinessEntries = (athlete?: Athlete | null, today?: string) => {
  if (!athlete) return [];
  const map = new Map<string, NonNullable<Athlete['lastReadiness']>>();
  if (athlete.lastReadiness?.date) map.set(athlete.lastReadiness.date, athlete.lastReadiness);
  for (const entry of athlete.readinessHistory || []) {
    if (entry?.date) map.set(entry.date, entry);
  }
  return [...map.values()]
    .filter((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && (!today || entry.date <= today))
    .sort((a, b) => b.date.localeCompare(a.date));
};

export function computeRestingHrBaseline(
  athlete: Athlete | null | undefined,
  today: string
): RestingHrBaseline {
  const entries = getSortedReadinessEntries(athlete, today).filter(
    (entry) => typeof entry.restingHeartRate === 'number' && Number.isFinite(entry.restingHeartRate) && entry.restingHeartRate > 25 && entry.restingHeartRate < 220
  );

  if (entries.length === 0) {
    return {
      latest: null,
      latestDate: null,
      baselineAvg: null,
      sampleCount: 0,
      delta: null,
      status: 'insufficient',
      summary: 'Registre sua FC matinal ao acordar para acompanhar sua linha de base.',
    };
  }

  const latestEntry = entries[0];
  const latest = Math.round(latestEntry.restingHeartRate!);
  const recentWindow = entries.slice(0, 14);
  const baselinePool = recentWindow.length > 1 ? recentWindow.slice(1) : recentWindow;
  const baselineAvg = Math.round(
    baselinePool.reduce((sum, entry) => sum + Number(entry.restingHeartRate || 0), 0) / baselinePool.length
  );

  if (entries.length < 3) {
    return {
      latest,
      latestDate: latestEntry.date,
      baselineAvg,
      sampleCount: entries.length,
      delta: null,
      status: 'insufficient',
      summary: `${latest} bpm · faltam ${3 - entries.length} registro(s) para firmar sua média pessoal.`,
    };
  }

  const delta = latest - baselineAvg;
  if (delta >= 5) {
    return {
      latest,
      latestDate: latestEntry.date,
      baselineAvg,
      sampleCount: entries.length,
      delta,
      status: 'elevated',
      summary: `+${delta} bpm acima da sua média (${baselineAvg} bpm) — sinal de fadiga ou estresse.`,
    };
  }
  if (delta <= -5) {
    return {
      latest,
      latestDate: latestEntry.date,
      baselineAvg,
      sampleCount: entries.length,
      delta,
      status: 'low',
      summary: `${delta} bpm abaixo da sua média (${baselineAvg} bpm) — ótima recuperação cardiovascular.`,
    };
  }
  return {
    latest,
    latestDate: latestEntry.date,
    baselineAvg,
    sampleCount: entries.length,
    delta,
    status: 'normal',
    summary: `Dentro da sua média pessoal (${baselineAvg} bpm · ${delta >= 0 ? `+${delta}` : delta} bpm).`,
  };
}

export function computeUnifiedReadiness(
  athlete: Athlete | null | undefined,
  tsb: number,
  today: string
): UnifiedReadinessSummary {
  const entries = getSortedReadinessEntries(athlete, today);
  const latestEntry = entries[0] || null;
  const todayEntry = entries.find((entry) => entry.date === today) || null;
  const hasCheckinToday = Boolean(todayEntry);
  const restingHr = computeRestingHrBaseline(athlete, today);

  const tsbFreshnessPct = Math.min(100, Math.max(15, Math.round(((tsb + 35) / 55) * 100)));
  const activeEntry = todayEntry || latestEntry;
  const latestCheckinScore =
    activeEntry && Number.isFinite(activeEntry.readinessScore)
      ? Math.round(activeEntry.readinessScore)
      : null;

  let score = tsbFreshnessPct;
  if (latestCheckinScore !== null) {
    // Today's check-in gets 65% weight; older check-in decays gracefully to 45%
    const subjectiveWeight = hasCheckinToday ? 0.65 : 0.45;
    score = Math.round(latestCheckinScore * subjectiveWeight + tsbFreshnessPct * (1 - subjectiveWeight));
  }
  if (restingHr.status === 'elevated' && restingHr.delta !== null && restingHr.delta >= 6) {
    score = Math.max(5, score - 6);
  }
  score = Math.min(100, Math.max(5, score));

  if (score >= 85) {
    return {
      score,
      hasCheckinToday,
      latestCheckinDate: activeEntry?.date || null,
      latestCheckinScore,
      tsb,
      tsbFreshnessPct,
      status: 'peak',
      label: 'Prontidão Alta',
      athleteAdvice:
        'Você está bem recuperado para aproveitar treinos-chave, ritmo forte ou tiros conforme a planilha.',
      coachAdvice:
        'Atleta com ótima disponibilidade física e neuromuscular para estímulos de alta qualidade.',
      restingHr,
    };
  }
  if (score >= 65) {
    return {
      score,
      hasCheckinToday,
      latestCheckinDate: activeEntry?.date || null,
      latestCheckinScore,
      tsb,
      tsbFreshnessPct,
      status: 'high',
      label: 'Boa Disposição',
      athleteAdvice:
        'Seu corpo responde bem hoje. Siga os ritmos prescritos sem tentar antecipar ou forçar além do plano.',
      coachAdvice:
        'Condição saudável para executar a sessão prevista mantendo consistência nas zonas prescritas.',
      restingHr,
    };
  }
  if (score >= 45) {
    return {
      score,
      hasCheckinToday,
      latestCheckinDate: activeEntry?.date || null,
      latestCheckinScore,
      tsb,
      tsbFreshnessPct,
      status: 'moderate',
      label: 'Em Adaptação',
      athleteAdvice:
        'Há cansaço normal do bloco de treinos. Respeite as zonas leves e capriche na hidratação e no sono hoje.',
      coachAdvice:
        'Fadiga moderada compatível com bloco produtivo; monitorar sono e evitar acelerações fora da zona.',
      restingHr,
    };
  }
  return {
    score,
    hasCheckinToday,
    latestCheckinDate: activeEntry?.date || null,
    latestCheckinScore,
    tsb,
    tsbFreshnessPct,
    status: 'low',
    label: 'Fadiga Acumulada',
    athleteAdvice:
      'Sua bateria está baixa hoje. Priorize descanso, hidratação e converse com seu treinador antes de treinos intensos.',
    coachAdvice:
      'Sinal de bateria baixa; avaliar redução de volume/intensidade ou sessão regenerativa leve.',
    restingHr,
  };
}

export function formatPaceMinPerKm(minPerKm: number): string {
  if (!Number.isFinite(minPerKm) || minPerKm <= 0) return '--:--/km';
  const totalSec = Math.round(minPerKm * 60);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}/km`;
}

const ZONE_KEYS: readonly ('Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5')[] = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'];

const mapWorkoutTypeToZones = (type: string): ('Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5')[] => {
  const normalized = (type || '').trim().toLowerCase();
  if (normalized === 'regenerativo' || normalized === 'rodagem') return ['Z1'];
  if (normalized === 'longão' || normalized === 'longao') return ['Z1', 'Z2'];
  if (normalized === 'maratona') return ['Z2'];
  if (normalized === 'limiar') return ['Z3'];
  if (normalized === 'intervalado') return ['Z4'];
  if (normalized === 'velocidade') return ['Z5'];
  return [];
};

const extractExplicitZoneKeys = (text: string): ('Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5')[] => {
  if (!text) return [];
  const found = new Set<'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5'>();
  const rangeRegex = /\bZ([1-5])\s*(?:-|–|—|\/|a|ate|até|e)\s*Z?([1-5])\b/gi;
  let rangeMatch: RegExpExecArray | null;
  while ((rangeMatch = rangeRegex.exec(text)) !== null) {
    const start = Math.min(Number(rangeMatch[1]), Number(rangeMatch[2]));
    const end = Math.max(Number(rangeMatch[1]), Number(rangeMatch[2]));
    for (let z = start; z <= end; z++) {
      found.add(`Z${z}` as 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5');
    }
  }
  const singleRegex = /\bZ([1-5])\b/gi;
  let singleMatch: RegExpExecArray | null;
  while ((singleMatch = singleRegex.exec(text)) !== null) {
    found.add(`Z${singleMatch[1]}` as 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5');
  }
  return ZONE_KEYS.filter((k) => found.has(k));
};

const extractExplicitPaceRange = (text: string): { min: number; max: number; minStr: string; maxStr: string } | null => {
  if (!text) return null;
  // Prefer explicit pace ranges paired with "ritmo", "pace", "@", or "/km"
  const rangePatterns = [
    /(?:ritmo|pace|@)\s*(?:de\s*)?(\d{1,2}:[0-5]\d)\s*(?:a|até|ate|-|–|—)\s*(\d{1,2}:[0-5]\d)(?:\s*\/?\s*km)?/i,
    /(\d{1,2}:[0-5]\d)\s*(?:a|até|ate|-|–|—)\s*(\d{1,2}:[0-5]\d)\s*(?:min)?\s*\/\s*km/i,
  ];
  for (const regex of rangePatterns) {
    const match = text.match(regex);
    if (!match) continue;
    const p1 = parsePaceToMinPerKm(match[1]);
    const p2 = parsePaceToMinPerKm(match[2]);
    if (p1 >= 2.5 && p1 <= 15 && p2 >= 2.5 && p2 <= 15) {
      const min = Math.min(p1, p2);
      const max = Math.max(p1, p2);
      return {
        min,
        max,
        minStr: formatPaceMinPerKm(min).replace('/km', ''),
        maxStr: formatPaceMinPerKm(max).replace('/km', ''),
      };
    }
  }
  return null;
};

const unionZonePaceBounds = (
  zoneKeys: ('Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5')[],
  paces: ReturnType<typeof calculatePaces>
): { min: number; max: number; minStr: string; maxStr: string; label: string } | null => {
  let minVal = Infinity;
  let maxVal = 0;
  const matchedLabels: string[] = [];

  for (const key of zoneKeys) {
    const zone = paces.find((p) => p.zone === key);
    if (!zone) continue;
    const a = parsePaceToMinPerKm(zone.minPace);
    const b = parsePaceToMinPerKm(zone.maxPace);
    if (!a || !b) continue;
    const zMin = Math.min(a, b);
    const zMax = Math.max(a, b);
    minVal = Math.min(minVal, zMin);
    maxVal = Math.max(maxVal, zMax);
    matchedLabels.push(key);
  }

  if (!Number.isFinite(minVal) || maxVal <= 0 || matchedLabels.length === 0) return null;
  const label =
    matchedLabels.length === 1
      ? matchedLabels[0]
      : `${matchedLabels[0]}–${matchedLabels[matchedLabels.length - 1]}`;
  return {
    min: minVal,
    max: maxVal,
    minStr: formatPaceMinPerKm(minVal).replace('/km', ''),
    maxStr: formatPaceMinPerKm(maxVal).replace('/km', ''),
    label,
  };
};

const hasMixedIntervalStructure = (act: TrainingActivity): boolean => {
  const steps = act.structuredWorkout?.steps || [];
  if (steps.length >= 2) {
    const hasWork = steps.some((s) => s.type === 'interval');
    const hasEasy = steps.some((s) => s.type === 'warmup' || s.type === 'recovery' || s.type === 'cooldown');
    if (hasWork && hasEasy) return true;
  }
  const desc = (act.customDescription || '').toLowerCase();
  if (/\b\d+\s*x\s*\(?/i.test(desc) && /(aquec|desaq|recup|trote|pausa)/i.test(desc)) {
    return true;
  }
  return false;
};

const computeCompletedWorkStepPace = (
  act: TrainingActivity
): { actualPace: number; minTarget: number; maxTarget: number; label: string } | null => {
  const steps = act.structuredWorkout?.steps || [];
  const completedSteps = act.gpsRoute?.completedSteps || act.route?.completedSteps || [];
  if (steps.length === 0 || completedSteps.length === 0) return null;

  const workSteps = completedSteps.filter((cs) => cs.type === 'interval' || cs.type === 'steady');
  if (workSteps.length === 0) return null;

  let weightedActual = 0;
  let weightedMin = 0;
  let weightedMax = 0;
  let totalWeight = 0;

  for (const cs of workSteps) {
    const prescribed = steps.find((s) => s.id === cs.stepId);
    if (!prescribed?.targetPaceMin) continue;
    const pMin = parsePaceToMinPerKm(prescribed.targetPaceMin);
    const pMax = prescribed.targetPaceMax ? parsePaceToMinPerKm(prescribed.targetPaceMax) : pMin;
    const actual = parsePaceToMinPerKm(cs.avgPace);
    if (!pMin || !pMax || actual < 2 || actual > 15) continue;
    const weight = cs.completedDistanceMeters > 0 ? cs.completedDistanceMeters : Math.max(1, cs.completedDurationSeconds || 1);
    weightedActual += actual * weight;
    weightedMin += Math.min(pMin, pMax) * weight;
    weightedMax += Math.max(pMin, pMax) * weight;
    totalWeight += weight;
  }

  if (totalWeight <= 0) return null;
  return {
    actualPace: weightedActual / totalWeight,
    minTarget: weightedMin / totalWeight,
    maxTarget: weightedMax / totalWeight,
    label: 'Bloco principal (GPS)',
  };
};

export function computeZoneAdherence(
  athlete: Athlete | null | undefined,
  plan: AthletePlan | null | undefined,
  today: string
): ZoneAdherenceSummary {
  const vdot = athlete?.metrics?.vdot || 40;
  const paces = athlete?.customZones?.length
    ? athlete.customZones
    : calculatePaces(vdot, athlete?.metrics?.fcThreshold, athlete?.metrics?.fcMax);
  const activities = getTrainingActivities(plan).filter(
    (a) => a.completed && a.date <= today && isRunningShoeWorkout(a.type) && a.type !== 'Descanso' && a.type !== 'Prova'
  );

  const evaluated: ZoneAdherenceSession[] = [];
  for (const act of activities) {
    const dist = activityDistance(act);
    const descText = `${act.customDescription || ''} ${act.objective || ''}`.trim();

    let actualPace = 0;
    let minTarget = 0;
    let maxTarget = 0;
    let targetSource: ZoneAdherenceSession['targetSource'] = 'default_zone';
    let targetLabel = '';

    // 1. If structured workout has recorded work steps, evaluate work blocks directly (excludes warmup/recovery/cooldown)
    const stepWork = computeCompletedWorkStepPace(act);
    if (stepWork) {
      actualPace = stepWork.actualPace;
      minTarget = stepWork.minTarget;
      maxTarget = stepWork.maxTarget;
      targetSource = 'step';
      targetLabel = stepWork.label;
    } else {
      const isMixedInterval = hasMixedIntervalStructure(act);
      const normalizedType = (act.type || '').trim().toLowerCase();
      // Do not falsely compare a whole-session average pace (with warmup/recovery/cooldown) against interval/sprint zones
      if (isMixedInterval || normalizedType === 'intervalado' || normalizedType === 'velocidade') {
        continue;
      }

      const gpsAvgPace = act.gpsRoute?.avgPace ? parsePaceToMinPerKm(act.gpsRoute.avgPace) : 0;
      actualPace = gpsAvgPace >= 2 && gpsAvgPace <= 18 ? gpsAvgPace : 0;
      if (!actualPace && dist > 0) {
        const mins = getActivityDurationMinutes(act);
        if (mins > 0) actualPace = mins / dist;
      }
      if (!actualPace || actualPace < 2 || actualPace > 15) continue;

      // 2. Main steady structured step target pace
      const mainSteadyStep = (act.structuredWorkout?.steps || []).find(
        (s) => s.type === 'steady' && s.targetPaceMin
      );
      if (mainSteadyStep?.targetPaceMin) {
        const p1 = parsePaceToMinPerKm(mainSteadyStep.targetPaceMin);
        const p2 = mainSteadyStep.targetPaceMax ? parsePaceToMinPerKm(mainSteadyStep.targetPaceMax) : p1;
        if (p1 >= 2.5 && p1 <= 15 && p2 >= 2.5 && p2 <= 15) {
          minTarget = Math.min(p1, p2);
          maxTarget = Math.max(p1, p2);
          targetSource = 'step';
          targetLabel = 'Meta da prescrição';
        }
      }

      // 3. Explicit pace range written in workout description (e.g. "ritmo 05:53 a 06:47")
      if (!minTarget || !maxTarget) {
        const descPace = extractExplicitPaceRange(descText);
        if (descPace) {
          minTarget = descPace.min;
          maxTarget = descPace.max;
          targetSource = 'description_pace';
          targetLabel = 'Ritmo prescrito';
        }
      }

      // 4. Explicit zone mention(s) in workout description (e.g. "Z2", "Z1-Z2", "Z1/Z2")
      if (!minTarget || !maxTarget) {
        const explicitZones = extractExplicitZoneKeys(descText);
        if (explicitZones.length > 0) {
          const union = unionZonePaceBounds(explicitZones, paces);
          if (union) {
            minTarget = union.min;
            maxTarget = union.max;
            targetSource = 'description_zone';
            targetLabel = `Zona ${union.label}`;
          }
        }
      }

      // 5. Fallback to default zone mapping for the workout type
      if (!minTarget || !maxTarget) {
        const defaultZones = mapWorkoutTypeToZones(act.type);
        const union = unionZonePaceBounds(defaultZones, paces);
        if (!union) continue;
        minTarget = union.min;
        maxTarget = union.max;
        targetSource = 'default_zone';
        targetLabel = `Zona ${union.label}`;
      }
    }

    if (!actualPace || !minTarget || !maxTarget) continue;

    // Give a practical tolerance band (-5% faster / +6% slower) for real-world terrain, GPS & wind
    const fastLimit = minTarget * 0.95;
    const slowLimit = maxTarget * 1.06;
    const status: ZoneAdherenceSession['status'] =
      actualPace < fastLimit ? 'too_fast' : actualPace > slowLimit ? 'too_slow' : 'on_target';

    evaluated.push({
      date: act.date,
      type: act.type,
      distanceKm: dist,
      actualPaceMinKm: actualPace,
      actualPaceStr: formatPaceMinPerKm(actualPace),
      targetMinPaceStr: formatPaceMinPerKm(minTarget).replace('/km', ''),
      targetMaxPaceStr: formatPaceMinPerKm(maxTarget).replace('/km', ''),
      targetSource,
      targetLabel,
      status,
    });
  }

  const recent = evaluated.slice(-12);
  if (recent.length === 0) {
    return {
      evaluatedCount: 0,
      onTargetCount: 0,
      tooFastEasyCount: 0,
      adherencePct: null,
      headline: 'Aguardando ritmo registrado',
      detail: 'Registre duração real ou GPS nos treinos contínuos para medir sua precisão nas zonas alvo.',
      recentSessions: [],
    };
  }

  const onTargetCount = recent.filter((s) => s.status === 'on_target').length;
  const tooFastEasyCount = recent.filter(
    (s) => s.status === 'too_fast' && (s.type === 'Regenerativo' || s.type === 'Rodagem' || s.type === 'Longão')
  ).length;
  const adherencePct = Math.round((onTargetCount / recent.length) * 100);

  let headline = 'Boa disciplina nas zonas';
  let detail = `${onTargetCount} de ${recent.length} treinos avaliados ficaram dentro da faixa de ritmo prescrita.`;
  if (tooFastEasyCount >= 2) {
    headline = 'Atenção: rodagens leves rápidas demais';
    detail = `${tooFastEasyCount} rodagens/longões recentes saíram mais rápidos que o alvo, aumentando fadiga desnecessária.`;
  } else if (adherencePct >= 80) {
    headline = 'Precisão de ritmo excelente';
    detail = `${adherencePct}% dos treinos recentes respeitaram a zona prescrita para o seu Índice de Corrida.`;
  }

  return {
    evaluatedCount: recent.length,
    onTargetCount,
    tooFastEasyCount,
    adherencePct,
    headline,
    detail,
    recentSessions: recent.slice(-8).reverse(),
  };
}

export function computeRunnerPassportStats(
  athlete: Athlete | null | undefined,
  plan: AthletePlan | null | undefined,
  today: string
): RunnerPassportStats {
  const latestAssessment = [...(athlete?.assessmentHistory || [])]
    .filter((item) => item && typeof item.calculatedVdot === 'number' && Number.isFinite(item.calculatedVdot))
    .sort((a, b) => a.date.localeCompare(b.date))
    .pop();
  const currentVdot = athlete?.metrics?.vdot || latestAssessment?.calculatedVdot || 40;
  const predictions = calculateRacePredictions(currentVdot);
  const levelLabel = predictions[0]?.level || athlete?.experience || 'Intermediário';

  const allCompleted = getDeduplicatedCompletedActivities(athlete, plan, today);

  let totalCompletedKm = 0;
  let totalRunningMinutes = 0;
  let pacedKm = 0;
  let pacedMinutes = 0;
  let gpsBest1k: GpsBestSplit | null = null;
  let best1kSec = Infinity;

  for (const act of allCompleted) {
    const dist = activityDistance(act);
    if (isRunningShoeWorkout(act.type)) {
      totalCompletedKm += dist;
    }
    const mins = getActivityDurationMinutes(act);
    if (isRunningShoeWorkout(act.type) && mins > 0) {
      totalRunningMinutes += mins;
      if (dist > 0) {
        const sessionPace = mins / dist;
        if (sessionPace >= 2.0 && sessionPace <= 25.0) {
          pacedKm += dist;
          pacedMinutes += mins;
        }
      }
    }

    const bestInWorkout = extractBest1kFromActivity(act);
    if (bestInWorkout && bestInWorkout.seconds < best1kSec) {
      best1kSec = bestInWorkout.seconds;
      gpsBest1k = {
        label: 'Melhor 1 km (GPS)',
        distanceKm: 1,
        timeFormatted: formatTime(bestInWorkout.seconds / 60),
        paceStr: bestInWorkout.paceStr,
        date: act.date,
      };
    }
  }

  const official = runningRecords(athlete?.raceResults || []);
  const distanceNames: Record<number, string> = {
    5: '5K',
    10: '10K',
    21.0975: 'Meia Maratona (21K)',
    42.195: 'Maratona (42K)',
  };

  const officialRecords = official.map((rec) => {
    let paceStr: string | null = null;
    if (rec.best?.officialTime) {
      const parts = rec.best.officialTime.split(':').map(Number);
      const totalMinutes =
        parts.length === 3
          ? parts[0] * 60 + parts[1] + parts[2] / 60
          : parts.length === 2
          ? parts[0] + parts[1] / 60
          : 0;
      if (totalMinutes > 0) paceStr = formatPaceMinPerKm(totalMinutes / rec.distance);
    }
    return {
      distanceLabel: distanceNames[rec.distance] || `${rec.distance}K`,
      distanceKm: rec.distance,
      time: rec.best?.officialTime || null,
      paceStr,
      raceName: rec.best?.name || null,
      date: rec.best?.date || null,
    };
  });

  const activeShoes = (athlete?.shoes || []).filter((s) => !s.retired);
  const defaultShoe = activeShoes.find((s) => s.isDefault) || activeShoes[0] || null;
  let primaryShoe: RunnerPassportStats['primaryShoe'] = null;
  if (defaultShoe) {
    const stats = calculateShoeStats(defaultShoe, plan || undefined, athlete?.archivedPlans);
    primaryShoe = {
      shoe: defaultShoe,
      label: formatShoeLabel(defaultShoe),
      totalKm: stats.totalKm,
      usagePercent: stats.usagePercent,
    };
  }

  const goalTitle = plan?.specificGoal || 'Evolução Contínua na Corrida';
  const targetDate = plan?.endDate && /^\d{4}-\d{2}-\d{2}$/.test(plan.endDate) ? plan.endDate : null;
  const startDate = plan?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(plan.startDate) ? plan.startDate : null;

  let daysRemaining: number | null = null;
  let progressPct = 0;
  if (targetDate) {
    const msDiff = parseDateString(targetDate).getTime() - parseDateString(today).getTime();
    daysRemaining = Math.ceil(msDiff / 86400000);
    if (startDate && targetDate > startDate) {
      const totalSpan = parseDateString(targetDate).getTime() - parseDateString(startDate).getTime();
      const elapsed = parseDateString(today).getTime() - parseDateString(startDate).getTime();
      progressPct = Math.min(100, Math.max(0, Math.round((elapsed / totalSpan) * 100)));
    }
  }

  return {
    totalCompletedWorkouts: allCompleted.length,
    totalCompletedKm: Math.round(totalCompletedKm * 10) / 10,
    totalRunningMinutes: Math.round(totalRunningMinutes),
    averagePaceStr: pacedKm > 0 && pacedMinutes > 0 ? formatPaceMinPerKm(pacedMinutes / pacedKm) : null,
    currentVdot,
    levelLabel,
    predictions,
    officialRecords,
    gpsBest1k,
    primaryShoe,
    goalCountdown: {
      goalTitle,
      targetDate,
      daysRemaining,
      progressPct,
    },
  };
}

export function buildMonthlyEvolutionReport(
  athlete: Athlete | null | undefined,
  plan: AthletePlan | null | undefined,
  today: string,
  monthKey = today.slice(0, 7)
): MonthlyEvolutionReport {
  const activities = getTrainingActivities(plan);
  const monthActivities = activities.filter((a) => a.date.startsWith(monthKey) && a.date <= today);
  const plannedWorkoutsList = monthActivities.filter((a) => !a.isFreeRun && a.visible && a.type !== 'Descanso');
  const completedList = monthActivities.filter((a) => a.completed && a.type !== 'Descanso');

  const plannedKm = Math.round(plannedWorkoutsList.reduce((sum, a) => sum + (Number(a.distance) || 0), 0) * 10) / 10;
  const totalKm = Math.round(
    completedList.reduce((sum, a) => sum + (isRunningShoeWorkout(a.type) ? activityDistance(a) : 0), 0) * 10
  ) / 10;

  let totalMinutes = 0;
  let pacedKm = 0;
  let pacedMinutes = 0;
  const rpes: number[] = [];
  let bestSessionLabel: string | null = null;
  let bestPaceVal = Infinity;

  for (const act of completedList) {
    const dist = activityDistance(act);
    const mins = getActivityDurationMinutes(act);
    if (mins > 0) totalMinutes += mins;
    if (isRunningShoeWorkout(act.type) && dist > 0 && mins > 0) {
      const pace = mins / dist;
      if (pace >= 2.0 && pace <= 25.0) {
        pacedKm += dist;
        pacedMinutes += mins;
      }
      if (dist >= 3 && pace >= 2.0 && pace <= 20.0 && pace < bestPaceVal) {
        bestPaceVal = pace;
        bestSessionLabel = `${act.type} ${dist.toFixed(1)} km · ${formatPaceMinPerKm(pace)}`;
      }
    }
    if (typeof act.rpe === 'number' && Number.isFinite(act.rpe)) {
      rpes.push(act.rpe);
    }
  }

  const completedPlanned = plannedWorkoutsList.filter((a) => a.completed).length;
  const adherencePct = plannedWorkoutsList.length > 0 ? Math.round((completedPlanned / plannedWorkoutsList.length) * 100) : completedList.length > 0 ? 100 : 0;

  const monthReadiness = getSortedReadinessEntries(athlete, today).filter((r) => r.date.startsWith(monthKey) && Number.isFinite(r.readinessScore));
  const avgReadiness = monthReadiness.length > 0 ? Math.round(monthReadiness.reduce((s, r) => s + r.readinessScore, 0) / monthReadiness.length) : null;

  const avgRpe = rpes.length > 0 ? Math.round((rpes.reduce((s, v) => s + v, 0) / rpes.length) * 10) / 10 : null;
  const avgPaceStr = pacedKm > 0 && pacedMinutes > 0 ? formatPaceMinPerKm(pacedMinutes / pacedKm) : null;
  const rawVdot = athlete?.metrics?.vdot || 40;
  const vdot = Math.round(rawVdot * 10) / 10;
  const zoneSummary = computeZoneAdherence(athlete, plan, today);

  const [y, m] = monthKey.split('-').map(Number);
  const monthDate = new Date(y, (m || 1) - 1, 1);
  const rawMonthLabel = monthDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const monthLabel = rawMonthLabel ? rawMonthLabel.charAt(0).toUpperCase() + rawMonthLabel.slice(1) : monthKey;
  const athleteName = athlete?.name || 'Atleta';
  const workoutsWord = completedList.length === 1 ? 'treino concluído' : 'treinos concluídos';

  const shareLines = [
    `📊 Relatório Mensal ProRun LB — ${athleteName} (${monthLabel})`,
    `🏃 Volume executado: ${totalKm.toFixed(1)} km${plannedKm > 0 ? ` de ${plannedKm.toFixed(1)} km previstos` : ''}`,
    `✅ ${completedList.length} ${workoutsWord} (${adherencePct}% de adesão ao plano)`,
    avgPaceStr ? `⏱️ Ritmo médio: ${avgPaceStr}${totalMinutes > 0 ? ` · Tempo total: ${formatHoursMinutes(Math.round(totalMinutes))}` : ''}` : null,
    `⚡ Índice de Corrida: ${vdot}${zoneSummary.adherencePct !== null ? ` · Fidelidade de zona: ${zoneSummary.adherencePct}%` : ''}`,
    avgReadiness !== null ? `💚 Prontidão média: ${avgReadiness}%${avgRpe !== null ? ` · PSE médio: ${avgRpe}/10` : ''}` : null,
    bestSessionLabel ? `🔥 Destaque do mês: ${bestSessionLabel}` : null,
    plan?.specificGoal ? `🎯 Meta do ciclo: ${plan.specificGoal}` : null,
  ].filter(Boolean);

  return {
    monthKey,
    monthLabel,
    athleteName,
    workoutsCompleted: completedList.length,
    plannedWorkouts: plannedWorkoutsList.length,
    completedPlanned,
    adherencePct,
    totalKm,
    plannedKm,
    totalMinutes: Math.round(totalMinutes),
    avgPaceStr,
    avgRpe,
    avgReadiness,
    vdot,
    experienceLevel: athlete?.experience || 'Corredor',
    zoneAdherencePct: zoneSummary.adherencePct,
    bestSessionLabel,
    goalLabel: plan?.specificGoal || null,
    shareText: shareLines.join('\n'),
  };
}

export function buildCoachTriageSummary(
  athletes: Athlete[],
  plans: Record<string, AthletePlan>,
  today: string
): {
  items: CoachTriageItem[];
  counts: { urgent: number; pending: number; ready: number };
} {
  const items: CoachTriageItem[] = athletes.map((athlete) => {
    const plan = plans[athlete.id];
    const row = buildCoachOverview(athlete, plan, today);
    const vdot = athlete.metrics?.vdot || 40;
    const timeline = plan
      ? calculateATL_CTL_TSB(plan.weeks || [], vdot, plan.startDate, plan.freeRuns || [], parseDateString(today)).filter(
          (d) => d.date <= today
        )
      : [];
    const latestStress = timeline[timeline.length - 1];
    const ctl = latestStress?.ctl || 0;
    const atl = latestStress?.atl || 0;
    const tsb = latestStress?.tsb || 0;
    const acwr = timeline.length >= 14 && ctl >= 10 ? Math.round((atl / ctl) * 100) / 100 : null;

    const allActivities = getTrainingActivities(plan);
    const visiblePlanned = allActivities.filter((a) => !a.isFreeRun && a.visible && a.type !== 'Descanso' && a.date <= today);
    const completedPlanned = visiblePlanned.filter((a) => a.completed).length;
    const adherencePct = visiblePlanned.length > 0 ? Math.round((completedPlanned / visiblePlanned.length) * 100) : 100;

    const zoneSummary = computeZoneAdherence(athlete, plan, today);
    const recentCompletedRpes = allActivities
      .filter((a) => a.completed && a.date <= today && typeof a.rpe === 'number' && Number.isFinite(a.rpe))
      .slice(-6)
      .map((a) => Number(a.rpe));
    const recentAvgRpe =
      recentCompletedRpes.length > 0
        ? recentCompletedRpes.reduce((sum, val) => sum + val, 0) / recentCompletedRpes.length
        : null;

    const bucketReasons: string[] = row.reasons.map((r) => r.text);
    if (acwr !== null && acwr > 1.5 && row.sessionsToday.length + (row.latest ? 1 : 0) > 0) {
      bucketReasons.push(`ACWR elevado (${acwr.toFixed(2)}) — risco de sobrecarga`);
    }
    if (zoneSummary.tooFastEasyCount >= 2) {
      bucketReasons.push(
        `Rodagens leves rápidas demais (${zoneSummary.tooFastEasyCount} sessões) — risco de fadiga`
      );
    }

    let bucket: CoachTriageBucket = 'ready';
    const hasUrgentSignal =
      row.reasons.some((r) => r.urgent) ||
      row.reasons.length > 0 ||
      (acwr !== null && acwr > 1.5) ||
      zoneSummary.tooFastEasyCount >= 2;

    const daysSinceLastWorkout = row.latest
      ? Math.round((parseDateString(today).getTime() - parseDateString(row.latest.date).getTime()) / 86400000)
      : null;

    const isPending =
      row.score === null ||
      row.missingRpe > 0 ||
      row.unpublished ||
      !row.hasPublishedWeek ||
      (daysSinceLastWorkout !== null && daysSinceLastWorkout >= 4);

    const readyForProgression =
      !hasUrgentSignal &&
      !isPending &&
      adherencePct >= 85 &&
      (row.score ?? 0) >= 70 &&
      (recentAvgRpe === null || recentAvgRpe <= 6.5) &&
      !(acwr !== null && acwr > 1.35);

    if (hasUrgentSignal) {
      bucket = 'urgent';
    } else if (isPending) {
      bucket = 'pending';
      if (row.score === null) bucketReasons.push('Sem check-in de prontidão hoje');
      if (daysSinceLastWorkout !== null && daysSinceLastWorkout >= 4) {
        bucketReasons.push(`Sem treino registrado há ${daysSinceLastWorkout} dias`);
      }
      if (row.missingRpe > 0) bucketReasons.push(`${row.missingRpe} treino(s) sem PSE`);
      if (row.unpublished) bucketReasons.push('Semana aguardando publicação');
      else if (!row.hasPublishedWeek) bucketReasons.push('Sem treinos publicados nesta semana');
    } else {
      bucket = 'ready';
      bucketReasons.push(
        `Prontidão ${row.score}/100 · Adesão ${adherencePct}%`
      );
      if (readyForProgression) {
        bucketReasons.push('Pronto para reavaliar Índice Aeróbico / progredir ritmos');
      }
    }

    return {
      row,
      bucket,
      acwr,
      ctl,
      tsb,
      adherencePct,
      zoneAdherencePct: zoneSummary.adherencePct,
      tooFastEasyCount: zoneSummary.tooFastEasyCount,
      readyForProgression,
      bucketReasons,
    };
  });

  const counts = {
    urgent: items.filter((i) => i.bucket === 'urgent').length,
    pending: items.filter((i) => i.bucket === 'pending').length,
    ready: items.filter((i) => i.bucket === 'ready').length,
  };

  return { items, counts };
}

export function formatGoalRemainingLabel(daysRemaining: number | null): string {
  if (daysRemaining === null) return '';
  if (daysRemaining > 1) return `Faltam ${daysRemaining} dias`;
  if (daysRemaining === 1) return 'Falta 1 dia';
  if (daysRemaining === 0) return 'Dia da meta / prova!';
  return 'Ciclo concluído';
}

export function formatShortDateBr(date?: string | null): string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const [, month, day] = date.split('-');
  return `${day}/${month}`;
}

export function formatHoursMinutes(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return '0m';
  const rounded = Math.round(totalMinutes);
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export interface ConsistencyGoalsSummary {
  weekly: {
    plannedSessions: number;
    completedSessions: number;
    sessionsPct: number;
    plannedKm: number;
    completedKm: number;
    kmPct: number;
    remainingKm: number;
  };
  monthly: {
    monthKey: string;
    monthLabel: string;
    plannedSessions: number;
    completedSessions: number;
    sessionsPct: number;
    plannedKm: number;
    completedKm: number;
    kmPct: number;
    remainingKm: number;
  };
  streak: number;
  statusLabel: string;
}

export interface ProgressTrackingSummary {
  currentVdot: number | null;
  vdotDelta: number | null;
  assessmentSeries: {
    id: string;
    date: string;
    dateLabel: string;
    type: string;
    resultValue: string;
    indexValue: number;
    fcMax?: number;
    fcThreshold?: number;
  }[];
  monthlyVolumeSeries: {
    monthKey: string;
    label: string;
    km: number;
    sessions: number;
    minutes: number;
  }[];
  totalDistanceKm: number;
  totalSessions: number;
  totalHoursLabel: string;
  avgPaceStr: string | null;
  weightKg: number | null;
  heightCm: number | null;
  bmi: number | null;
  strengthExercises: {
    name: string;
    latestLoad: string;
    latestSetsReps: string;
    lastDate: string;
    count: number;
  }[];
}

function monthStartKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

function calendarWeekStart(dateStr: string): string {
  const d = parseDateString(dateStr);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return getLocalDateString(d);
}

export function computeConsistencyGoals(
  athlete: Athlete | null | undefined,
  plan: AthletePlan | null | undefined,
  today: string
): ConsistencyGoalsSummary {
  const activities = getTrainingActivities(plan);
  const currentWeekKey = calendarWeekStart(today);
  const currentMonthKey = monthStartKey(today);

  const weeklyPlanned = activities.filter(
    (a) => !a.isFreeRun && a.visible && a.type !== 'Descanso' && calendarWeekStart(a.date) === currentWeekKey
  );
  const weeklyCompleted = activities.filter(
    (a) => a.completed && a.type !== 'Descanso' && calendarWeekStart(a.date) === currentWeekKey && a.date <= today
  );

  const weeklyPlannedKm = Math.round(weeklyPlanned.reduce((s, a) => s + (Number(a.distance) || 0), 0) * 10) / 10;
  const weeklyCompletedKm =
    Math.round(
      weeklyCompleted.reduce((s, a) => s + (isRunningShoeWorkout(a.type) ? activityDistance(a) : 0), 0) * 10
    ) / 10;

  const weeklyPlannedSessions = weeklyPlanned.length;
  const weeklyCompletedSessions = weeklyCompleted.length;
  const weeklySessionsPct =
    weeklyPlannedSessions > 0
      ? Math.min(100, Math.round((weeklyCompletedSessions / weeklyPlannedSessions) * 100))
      : weeklyCompletedSessions > 0
      ? 100
      : 0;
  const weeklyKmPct =
    weeklyPlannedKm > 0
      ? Math.min(100, Math.round((weeklyCompletedKm / weeklyPlannedKm) * 100))
      : weeklyCompletedKm > 0
      ? 100
      : 0;

  const monthlyPlanned = activities.filter(
    (a) => !a.isFreeRun && a.visible && a.type !== 'Descanso' && a.date.startsWith(currentMonthKey)
  );
  const monthlyCompleted = activities.filter(
    (a) => a.completed && a.type !== 'Descanso' && a.date.startsWith(currentMonthKey) && a.date <= today
  );

  const monthlyPlannedKm = Math.round(monthlyPlanned.reduce((s, a) => s + (Number(a.distance) || 0), 0) * 10) / 10;
  const monthlyCompletedKm =
    Math.round(
      monthlyCompleted.reduce((s, a) => s + (isRunningShoeWorkout(a.type) ? activityDistance(a) : 0), 0) * 10
    ) / 10;

  const monthlyPlannedSessions = monthlyPlanned.length;
  const monthlyCompletedSessions = monthlyCompleted.length;
  const monthlySessionsPct =
    monthlyPlannedSessions > 0
      ? Math.min(100, Math.round((monthlyCompletedSessions / monthlyPlannedSessions) * 100))
      : monthlyCompletedSessions > 0
      ? 100
      : 0;
  const monthlyKmPct =
    monthlyPlannedKm > 0
      ? Math.min(100, Math.round((monthlyCompletedKm / monthlyPlannedKm) * 100))
      : monthlyCompletedKm > 0
      ? 100
      : 0;

  const [y, m] = currentMonthKey.split('-').map(Number);
  const monthLabel = new Date(y, (m || 1) - 1, 1).toLocaleDateString('pt-BR', { month: 'long' });
  const remainingWeeklyKm = Math.max(0, Math.round((weeklyPlannedKm - weeklyCompletedKm) * 10) / 10);
  const remainingMonthlyKm = Math.max(0, Math.round((monthlyPlannedKm - monthlyCompletedKm) * 10) / 10);

  let statusLabel = 'Registre seu próximo treino para avançar na meta.';
  if (weeklyPlannedKm > 0 && remainingWeeklyKm === 0) {
    statusLabel = 'Meta de volume da semana concluída!';
  } else if (weeklyPlannedKm > 0) {
    statusLabel = `Faltam ${remainingWeeklyKm.toFixed(1)} km para fechar o volume da semana.`;
  } else if (weeklyCompletedKm > 0) {
    statusLabel = `${weeklyCompletedKm.toFixed(1)} km acumulados nesta semana.`;
  }

  return {
    weekly: {
      plannedSessions: weeklyPlannedSessions,
      completedSessions: weeklyCompletedSessions,
      sessionsPct: weeklySessionsPct,
      plannedKm: weeklyPlannedKm,
      completedKm: weeklyCompletedKm,
      kmPct: weeklyKmPct,
      remainingKm: remainingWeeklyKm,
    },
    monthly: {
      monthKey: currentMonthKey,
      monthLabel,
      plannedSessions: monthlyPlannedSessions,
      completedSessions: monthlyCompletedSessions,
      sessionsPct: monthlySessionsPct,
      plannedKm: monthlyPlannedKm,
      completedKm: monthlyCompletedKm,
      kmPct: monthlyKmPct,
      remainingKm: remainingMonthlyKm,
    },
    streak: athlete?.gamification?.streak || 0,
    statusLabel,
  };
}

export function computeProgressTrackingSummary(
  athlete: Athlete | null | undefined,
  plan: AthletePlan | null | undefined,
  today: string
): ProgressTrackingSummary {
  const assessments = [...(athlete?.assessmentHistory || [])]
    .filter((item) => item && typeof item.calculatedVdot === 'number' && Number.isFinite(item.calculatedVdot))
    .sort((a, b) => a.date.localeCompare(b.date));

  const assessmentSeries = assessments.map((item) => ({
    id: item.id,
    date: item.date,
    dateLabel: formatShortDateBr(item.date) || item.date,
    type: item.type === '3k' ? 'Teste 3 km' : item.type === 'TRF' ? 'TRF Campo' : 'VO2 Lab',
    resultValue: item.resultValue,
    indexValue: item.calculatedVdot,
    fcMax: item.fcMax,
    fcThreshold: item.fcThreshold,
  }));

  const currentVdot =
    assessmentSeries.length > 0
      ? assessmentSeries[assessmentSeries.length - 1].indexValue
      : athlete?.metrics?.vdot || null;

  const vdotDelta =
    assessmentSeries.length >= 2
      ? Math.round((assessmentSeries[assessmentSeries.length - 1].indexValue - assessmentSeries[0].indexValue) * 10) / 10
      : null;

  const allCompleted = getDeduplicatedCompletedActivities(athlete, plan, today);

  // Build last 6 months series ending at today's month
  const [todayYear, todayMonth] = today.split('-').map(Number);
  const monthBuckets = new Map<string, { monthKey: string; label: string; km: number; sessions: number; minutes: number }>();
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(todayYear, (todayMonth || 1) - 1 - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const rawLabel = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    monthBuckets.set(key, { monthKey: key, label, km: 0, sessions: 0, minutes: 0 });
  }

  let totalDistanceKm = 0;
  let totalMinutes = 0;
  let pacedKm = 0;
  let pacedMinutes = 0;

  const exerciseMap = new Map<
    string,
    { name: string; latestLoad: string; latestSetsReps: string; lastDate: string; count: number }
  >();

  for (const act of allCompleted) {
    const dist = isRunningShoeWorkout(act.type) ? activityDistance(act) : 0;
    const mins = getActivityDurationMinutes(act);

    totalDistanceKm += dist;
    if (mins > 0) totalMinutes += mins;
    if (isRunningShoeWorkout(act.type) && dist > 0 && mins > 0) {
      const sessionPace = mins / dist;
      if (sessionPace >= 2.0 && sessionPace <= 25.0) {
        pacedKm += dist;
        pacedMinutes += mins;
      }
    }

    const mKey = act.date.slice(0, 7);
    const bucket = monthBuckets.get(mKey);
    if (bucket) {
      bucket.km = Math.round((bucket.km + dist) * 10) / 10;
      bucket.sessions += 1;
      bucket.minutes += Math.round(mins);
    }

    for (const ex of act.exercises || []) {
      const name = (ex.name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const load = (ex.load || '').trim() || 'Peso corporal';
      const setsReps = [ex.sets ? `${ex.sets}x` : '', ex.reps ? `${ex.reps}` : ''].filter(Boolean).join('') || '--';
      const prev = exerciseMap.get(key);
      if (!prev || act.date >= prev.lastDate) {
        exerciseMap.set(key, {
          name,
          latestLoad: load,
          latestSetsReps: setsReps,
          lastDate: act.date,
          count: (prev?.count || 0) + 1,
        });
      } else {
        prev.count += 1;
      }
    }
  }

  const weightKg = typeof athlete?.weight === 'number' && athlete.weight > 0 ? athlete.weight : null;
  const heightCm = typeof athlete?.height === 'number' && athlete.height > 0 ? athlete.height : null;
  const bmi =
    weightKg && heightCm ? Math.round((weightKg / ((heightCm / 100) * (heightCm / 100))) * 10) / 10 : null;

  return {
    currentVdot,
    vdotDelta,
    assessmentSeries,
    monthlyVolumeSeries: [...monthBuckets.values()],
    totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
    totalSessions: allCompleted.length,
    totalHoursLabel: formatHoursMinutes(totalMinutes),
    avgPaceStr: pacedKm > 0 && pacedMinutes > 0 ? formatPaceMinPerKm(pacedMinutes / pacedKm) : null,
    weightKg,
    heightCm,
    bmi,
    strengthExercises: [...exerciseMap.values()]
      .sort((a, b) => b.lastDate.localeCompare(a.lastDate))
      .slice(0, 8),
  };
}

export { getLocalDateString };
