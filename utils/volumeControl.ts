import type { Athlete, AthletePlan } from '../types';
import { formatHoursMinutes, formatPaceMinPerKm, formatShortDateBr } from './athleteInsights';
import { isRunningShoeWorkout } from './shoeUtils';
import { parseWorkoutDurationToMinutes } from './stressModel';
import { getLocalDateString, parseDateString } from './time';
import { activityDistance, type TrainingActivity, weekStart } from './trainingActivities';
import { uniqueTrainingActivities } from './uniqueTrainingActivities';

export type VolumeGranularity = 'weekly' | 'monthly' | 'annual';

export interface VolumeWeeklyPoint {
  key: string;
  label: string;
  rangeLabel: string;
  plannedKm: number;
  executedKm: number;
  adherencePct: number;
  workouts: number;
  plannedWorkouts: number;
  minutes: number;
}

export interface VolumeMonthlyPoint {
  monthKey: string;
  monthIndex: number;
  shortLabel: string;
  fullLabel: string;
  plannedKm: number;
  executedKm: number;
  cumulativePlannedKm: number;
  cumulativeExecutedKm: number;
  adherencePct: number;
  workouts: number;
  plannedWorkouts: number;
  minutes: number;
  avgPaceStr: string | null;
}

export interface VolumeAnnualPoint {
  year: number;
  label: string;
  plannedKm: number;
  executedKm: number;
  adherencePct: number;
  workouts: number;
  plannedWorkouts: number;
  minutes: number;
  avgWeeklyKm: number;
  avgPaceStr: string | null;
}

export interface VolumePeriodSummary {
  executedKm: number;
  plannedKm: number;
  volumePct: number;
  adherencePct: number;
  workoutsCompleted: number;
  plannedWorkouts: number;
  completedPlanned: number;
  totalMinutes: number;
  avgPaceStr: string | null;
  avgWeeklyKm: number;
  peakWeekKm: number;
  peakWeekLabel: string | null;
  peakMonthKm: number;
  peakMonthLabel: string | null;
}

export interface AthleteVolumeSnapshot {
  years: number[];
  selectedYear: number | 'all';
  summary: VolumePeriodSummary;
  weeklySeries: VolumeWeeklyPoint[];
  monthlySeries: VolumeMonthlyPoint[];
  annualSeries: VolumeAnnualPoint[];
}

export interface AnnualVolumeReport {
  year: number;
  athleteName: string;
  experienceLevel: string;
  vdot: number;
  summary: VolumePeriodSummary;
  months: VolumeMonthlyPoint[];
  shareText: string;
  csvContent: string;
}

export interface TeamAthleteVolumeRow {
  athleteId: string;
  athleteName: string;
  experience: string;
  plannedKm: number;
  executedKm: number;
  adherencePct: number;
  workoutsCompleted: number;
  plannedWorkouts: number;
  completedPlanned: number;
  totalMinutes: number;
  avgPaceStr: string | null;
  statusBand: 'high' | 'medium' | 'low' | 'unplanned';
}

export interface TeamVolumeSummary {
  years: number[];
  selectedYear: number | 'all';
  totalExecutedKm: number;
  totalPlannedKm: number;
  avgAdherencePct: number;
  totalWorkouts: number;
  totalPlannedWorkouts: number;
  totalMinutes: number;
  activeAthletesCount: number;
  totalAthletesCount: number;
  avgKmPerAthlete: number;
  weeklySeries: VolumeWeeklyPoint[];
  monthlySeries: VolumeMonthlyPoint[];
  annualSeries: VolumeAnnualPoint[];
  athleteRows: TeamAthleteVolumeRow[];
  csvContent: string;
}

const MONTH_SHORT_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MONTH_FULL_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function roundOneDecimal(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 10) / 10;
}

function getActivityMinutes(act: TrainingActivity): number {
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

function formatPaceDisplay(pacedMinutes: number, pacedKm: number): string | null {
  if (!(pacedKm > 0 && pacedMinutes > 0)) return null;
  const paceMinPerKm = pacedMinutes / pacedKm;
  if (!Number.isFinite(paceMinPerKm) || paceMinPerKm < 2.0 || paceMinPerKm > 25.0) return null;
  return formatPaceMinPerKm(paceMinPerKm);
}

function getNormalizedArchivedPlans(athlete: Athlete | null | undefined): AthletePlan[] {
  return [...(athlete?.archivedPlans || [])]
    .sort((a, b) => (b.endDate || b.archivedAt || '').localeCompare(a.endDate || a.archivedAt || ''))
    .map((archived) => ({
      weeks: archived.weeks || [],
      startDate: archived.startDate,
      endDate: archived.endDate,
      specificGoal: archived.specificGoal,
    }));
}

export function getMergedAthleteActivities(
  athlete: Athlete | null | undefined,
  plan: AthletePlan | null | undefined
): TrainingActivity[] {
  const archivedAsPlans = getNormalizedArchivedPlans(athlete);
  return uniqueTrainingActivities(plan, archivedAsPlans);
}

function computeAdherencePct(
  executedKm: number,
  plannedKm: number,
  completedPlanned: number,
  plannedWorkouts: number,
  workoutsCompleted: number
): number {
  if (plannedWorkouts > 0) {
    return Math.min(100, Math.round((completedPlanned / plannedWorkouts) * 100));
  }
  if (plannedKm > 0) {
    return Math.min(100, Math.round((executedKm / plannedKm) * 100));
  }
  return workoutsCompleted > 0 ? 100 : 0;
}

function computeVolumePct(executedKm: number, plannedKm: number): number {
  if (plannedKm > 0) {
    return Math.round((executedKm / plannedKm) * 100);
  }
  return executedKm > 0 ? 100 : 0;
}

function csvCell(value: unknown): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildSafeCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))];
  return `\uFEFF${lines.join('\n')}`;
}

export function getAvailableVolumeYears(
  athletes: Athlete[],
  plans: Record<string, AthletePlan | undefined>,
  today: string
): number[] {
  const currentYear = Number(today.slice(0, 4)) || new Date().getFullYear();
  const years = new Set<number>([currentYear]);

  for (const athlete of athletes) {
    const merged = getMergedAthleteActivities(athlete, plans[athlete.id]);
    for (const act of merged) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(act.date)) continue;
      const isPlanned = !act.isFreeRun && act.visible && act.type !== 'Descanso';
      const isCompleted = act.completed && act.type !== 'Descanso' && act.date <= today;
      if (!isPlanned && !isCompleted) continue;
      const y = Number(act.date.slice(0, 4));
      if (Number.isFinite(y) && y >= 2000 && y <= 2100) {
        years.add(y);
      }
    }
  }

  return [...years].sort((a, b) => b - a);
}

function filterActivitiesByScope(
  activities: TrainingActivity[],
  today: string,
  year: number | 'all'
): {
  completed: TrainingActivity[];
  planned: TrainingActivity[];
} {
  const yearPrefix = year === 'all' ? null : `${year}-`;
  const completed: TrainingActivity[] = [];
  const planned: TrainingActivity[] = [];

  for (const act of activities) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(act.date)) continue;
    if (yearPrefix && !act.date.startsWith(yearPrefix)) continue;

    if (act.completed && act.type !== 'Descanso' && act.date <= today) {
      completed.push(act);
    }
    if (!act.isFreeRun && act.visible && act.type !== 'Descanso') {
      planned.push(act);
    }
  }

  return { completed, planned };
}

function buildWeeklySeriesFromLists(
  completed: TrainingActivity[],
  planned: TrainingActivity[]
): VolumeWeeklyPoint[] {
  const map = new Map<
    string,
    {
      plannedKm: number;
      executedKm: number;
      workouts: number;
      plannedWorkouts: number;
      completedPlanned: number;
      minutes: number;
    }
  >();

  const ensureBucket = (wk: string) => {
    let bucket = map.get(wk);
    if (!bucket) {
      bucket = {
        plannedKm: 0,
        executedKm: 0,
        workouts: 0,
        plannedWorkouts: 0,
        completedPlanned: 0,
        minutes: 0,
      };
      map.set(wk, bucket);
    }
    return bucket;
  };

  for (const act of planned) {
    const wk = weekStart(act.date);
    const b = ensureBucket(wk);
    b.plannedWorkouts += 1;
    if (act.completed) b.completedPlanned += 1;
    if (isRunningShoeWorkout(act.type)) {
      b.plannedKm += Number(act.distance) || 0;
    }
  }

  for (const act of completed) {
    const wk = weekStart(act.date);
    const b = ensureBucket(wk);
    b.workouts += 1;
    b.minutes += getActivityMinutes(act);
    if (isRunningShoeWorkout(act.type)) {
      b.executedKm += activityDistance(act);
    }
  }

  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([wk, b]) => {
      const endDate = parseDateString(wk);
      endDate.setDate(endDate.getDate() + 6);
      const endStr = getLocalDateString(endDate);
      const plannedKm = roundOneDecimal(b.plannedKm);
      const executedKm = roundOneDecimal(b.executedKm);
      return {
        key: wk,
        label: formatShortDateBr(wk) || wk,
        rangeLabel: `${formatShortDateBr(wk) || wk} – ${formatShortDateBr(endStr) || endStr}`,
        plannedKm,
        executedKm,
        adherencePct: computeAdherencePct(
          executedKm,
          plannedKm,
          b.completedPlanned,
          b.plannedWorkouts,
          b.workouts
        ),
        workouts: b.workouts,
        plannedWorkouts: b.plannedWorkouts,
        minutes: Math.round(b.minutes),
      };
    });
}

function buildMonthlySeriesFromLists(
  completed: TrainingActivity[],
  planned: TrainingActivity[],
  year: number | 'all',
  today: string
): VolumeMonthlyPoint[] {
  const map = new Map<
    string,
    {
      plannedKm: number;
      executedKm: number;
      workouts: number;
      plannedWorkouts: number;
      completedPlanned: number;
      minutes: number;
      pacedKm: number;
      pacedMinutes: number;
    }
  >();

  const ensureMonth = (monthKey: string) => {
    let bucket = map.get(monthKey);
    if (!bucket) {
      bucket = {
        plannedKm: 0,
        executedKm: 0,
        workouts: 0,
        plannedWorkouts: 0,
        completedPlanned: 0,
        minutes: 0,
        pacedKm: 0,
        pacedMinutes: 0,
      };
      map.set(monthKey, bucket);
    }
    return bucket;
  };

  if (year !== 'all') {
    for (let m = 1; m <= 12; m++) {
      ensureMonth(`${year}-${String(m).padStart(2, '0')}`);
    }
  }

  for (const act of planned) {
    const mKey = act.date.slice(0, 7);
    const b = ensureMonth(mKey);
    b.plannedWorkouts += 1;
    if (act.completed) b.completedPlanned += 1;
    if (isRunningShoeWorkout(act.type)) {
      b.plannedKm += Number(act.distance) || 0;
    }
  }

  for (const act of completed) {
    const mKey = act.date.slice(0, 7);
    const b = ensureMonth(mKey);
    b.workouts += 1;
    const mins = getActivityMinutes(act);
    if (mins > 0) b.minutes += mins;
    if (isRunningShoeWorkout(act.type)) {
      const dist = activityDistance(act);
      b.executedKm += dist;
      if (dist > 0 && mins > 0) {
        const pace = mins / dist;
        if (pace >= 2.0 && pace <= 25.0) {
          b.pacedKm += dist;
          b.pacedMinutes += mins;
        }
      }
    }
  }

  if (year === 'all' && map.size === 0) {
    ensureMonth(today.slice(0, 7));
  }

  let runningPlanned = 0;
  let runningExecuted = 0;

  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, b]) => {
      const [yNum, mNum] = monthKey.split('-').map(Number);
      const monthIdx = Math.max(0, Math.min(11, (mNum || 1) - 1));
      const plannedKm = roundOneDecimal(b.plannedKm);
      const executedKm = roundOneDecimal(b.executedKm);
      runningPlanned = roundOneDecimal(runningPlanned + plannedKm);
      runningExecuted = roundOneDecimal(runningExecuted + executedKm);
      return {
        monthKey,
        monthIndex: monthIdx,
        shortLabel:
          year === 'all'
            ? `${MONTH_SHORT_PT[monthIdx]}/${String(yNum).slice(-2)}`
            : MONTH_SHORT_PT[monthIdx],
        fullLabel:
          year === 'all'
            ? `${MONTH_FULL_PT[monthIdx]} ${yNum}`
            : MONTH_FULL_PT[monthIdx],
        plannedKm,
        executedKm,
        cumulativePlannedKm: runningPlanned,
        cumulativeExecutedKm: runningExecuted,
        adherencePct: computeAdherencePct(
          executedKm,
          plannedKm,
          b.completedPlanned,
          b.plannedWorkouts,
          b.workouts
        ),
        workouts: b.workouts,
        plannedWorkouts: b.plannedWorkouts,
        minutes: Math.round(b.minutes),
        avgPaceStr: formatPaceDisplay(b.pacedMinutes, b.pacedKm),
      };
    });
}

function buildAnnualSeriesFromActivities(
  activities: TrainingActivity[],
  years: number[],
  today: string
): VolumeAnnualPoint[] {
  const ascYears = [...years].sort((a, b) => a - b);
  return ascYears.map((y) => {
    const { completed, planned } = filterActivitiesByScope(activities, today, y);
    const weekly = buildWeeklySeriesFromLists(completed, planned);
    let plannedKm = 0;
    let executedKm = 0;
    let completedPlanned = 0;
    let minutes = 0;
    let pacedKm = 0;
    let pacedMinutes = 0;

    for (const act of planned) {
      if (act.completed) completedPlanned += 1;
      if (isRunningShoeWorkout(act.type)) {
        plannedKm += Number(act.distance) || 0;
      }
    }

    for (const act of completed) {
      const mins = getActivityMinutes(act);
      if (mins > 0) minutes += mins;
      if (isRunningShoeWorkout(act.type)) {
        const dist = activityDistance(act);
        executedKm += dist;
        if (dist > 0 && mins > 0) {
          const pace = mins / dist;
          if (pace >= 2.0 && pace <= 25.0) {
            pacedKm += dist;
            pacedMinutes += mins;
          }
        }
      }
    }

    const activeWeeks = weekly.filter((w) => w.executedKm > 0 || w.plannedKm > 0).length;
    const roundedPlanned = roundOneDecimal(plannedKm);
    const roundedExecuted = roundOneDecimal(executedKm);

    return {
      year: y,
      label: String(y),
      plannedKm: roundedPlanned,
      executedKm: roundedExecuted,
      adherencePct: computeAdherencePct(
        roundedExecuted,
        roundedPlanned,
        completedPlanned,
        planned.length,
        completed.length
      ),
      workouts: completed.length,
      plannedWorkouts: planned.length,
      minutes: Math.round(minutes),
      avgWeeklyKm:
        activeWeeks > 0 ? roundOneDecimal(roundedExecuted / activeWeeks) : roundedExecuted > 0 ? roundedExecuted : 0,
      avgPaceStr: formatPaceDisplay(pacedMinutes, pacedKm),
    };
  });
}

function summarizePeriod(
  completed: TrainingActivity[],
  planned: TrainingActivity[],
  weeklySeries: VolumeWeeklyPoint[],
  monthlySeries: VolumeMonthlyPoint[]
): VolumePeriodSummary {
  let plannedKm = 0;
  let executedKm = 0;
  let completedPlanned = 0;
  let totalMinutes = 0;
  let pacedKm = 0;
  let pacedMinutes = 0;

  for (const act of planned) {
    if (act.completed) completedPlanned += 1;
    if (isRunningShoeWorkout(act.type)) {
      plannedKm += Number(act.distance) || 0;
    }
  }

  for (const act of completed) {
    const mins = getActivityMinutes(act);
    if (mins > 0) totalMinutes += mins;
    if (isRunningShoeWorkout(act.type)) {
      const dist = activityDistance(act);
      executedKm += dist;
      if (dist > 0 && mins > 0) {
        const pace = mins / dist;
        if (pace >= 2.0 && pace <= 25.0) {
          pacedKm += dist;
          pacedMinutes += mins;
        }
      }
    }
  }

  const roundedPlanned = roundOneDecimal(plannedKm);
  const roundedExecuted = roundOneDecimal(executedKm);
  const activeWeeks = weeklySeries.filter((w) => w.executedKm > 0 || w.plannedKm > 0).length;

  let peakWeekKm = 0;
  let peakWeekLabel: string | null = null;
  for (const w of weeklySeries) {
    if (w.executedKm > peakWeekKm) {
      peakWeekKm = w.executedKm;
      peakWeekLabel = w.rangeLabel;
    }
  }

  let peakMonthKm = 0;
  let peakMonthLabel: string | null = null;
  for (const m of monthlySeries) {
    if (m.executedKm > peakMonthKm) {
      peakMonthKm = m.executedKm;
      peakMonthLabel = m.fullLabel;
    }
  }

  return {
    executedKm: roundedExecuted,
    plannedKm: roundedPlanned,
    volumePct: computeVolumePct(roundedExecuted, roundedPlanned),
    adherencePct: computeAdherencePct(
      roundedExecuted,
      roundedPlanned,
      completedPlanned,
      planned.length,
      completed.length
    ),
    workoutsCompleted: completed.length,
    plannedWorkouts: planned.length,
    completedPlanned,
    totalMinutes: Math.round(totalMinutes),
    avgPaceStr: formatPaceDisplay(pacedMinutes, pacedKm),
    avgWeeklyKm:
      activeWeeks > 0 ? roundOneDecimal(roundedExecuted / activeWeeks) : roundedExecuted > 0 ? roundedExecuted : 0,
    peakWeekKm: roundOneDecimal(peakWeekKm),
    peakWeekLabel,
    peakMonthKm: roundOneDecimal(peakMonthKm),
    peakMonthLabel,
  };
}

export function buildAthleteVolumeSnapshot(
  athlete: Athlete | null | undefined,
  plan: AthletePlan | null | undefined,
  today: string,
  options?: { year?: number | 'all' }
): AthleteVolumeSnapshot {
  const merged = getMergedAthleteActivities(athlete, plan);
  const years = athlete
    ? getAvailableVolumeYears([athlete], { [athlete.id]: plan || undefined }, today)
    : [Number(today.slice(0, 4)) || new Date().getFullYear()];
  const selectedYear = options?.year ?? years[0];
  const { completed, planned } = filterActivitiesByScope(merged, today, selectedYear);

  const weeklySeries = buildWeeklySeriesFromLists(completed, planned);
  const monthlySeries = buildMonthlySeriesFromLists(completed, planned, selectedYear, today);
  const annualSeries = buildAnnualSeriesFromActivities(merged, years, today);
  const summary = summarizePeriod(completed, planned, weeklySeries, monthlySeries);

  return {
    years,
    selectedYear,
    summary,
    weeklySeries,
    monthlySeries,
    annualSeries,
  };
}

export function buildAnnualVolumeReport(
  athlete: Athlete | null | undefined,
  plan: AthletePlan | null | undefined,
  today: string,
  year: number
): AnnualVolumeReport {
  const snapshot = buildAthleteVolumeSnapshot(athlete, plan, today, { year });
  const athleteName = athlete?.name || 'Atleta';
  const vdot = Math.round((athlete?.metrics?.vdot || 40) * 10) / 10;
  const experienceLevel = athlete?.experience || 'Corredor';
  const { summary, monthlySeries } = snapshot;

  const workoutsWord = summary.workoutsCompleted === 1 ? 'treino concluído' : 'treinos concluídos';
  const shareLines = [
    `📊 Relatório Anual de Volume ProRun LB — ${athleteName} (${year})`,
    `🏃 Volume executado: ${summary.executedKm.toFixed(1)} km${
      summary.plannedKm > 0 ? ` de ${summary.plannedKm.toFixed(1)} km previstos` : ''
    }`,
    `✅ ${summary.workoutsCompleted} ${workoutsWord} (${summary.adherencePct}% de adesão)`,
    `📅 Média semanal: ${summary.avgWeeklyKm.toFixed(1)} km/sem${
      summary.peakMonthLabel ? ` · Maior mês: ${summary.peakMonthLabel} (${summary.peakMonthKm.toFixed(1)} km)` : ''
    }`,
    summary.avgPaceStr
      ? `⏱️ Ritmo médio: ${summary.avgPaceStr}${
          summary.totalMinutes > 0 ? ` · Tempo total: ${formatHoursMinutes(summary.totalMinutes)}` : ''
        }`
      : summary.totalMinutes > 0
      ? `⏱️ Tempo total: ${formatHoursMinutes(summary.totalMinutes)}`
      : null,
  ].filter(Boolean);

  const csvHeaders = [
    'Ano',
    'Mês',
    'Previsto (km)',
    'Executado (km)',
    'Adesão (%)',
    'Treinos concluídos',
    'Treinos previstos',
    'Tempo total',
    'Ritmo médio',
  ];

  const csvRows = monthlySeries.map((m) => [
    year,
    m.fullLabel,
    m.plannedKm.toFixed(1),
    m.executedKm.toFixed(1),
    `${m.adherencePct}%`,
    m.workouts,
    m.plannedWorkouts,
    m.minutes > 0 ? formatHoursMinutes(m.minutes) : '0m',
    m.avgPaceStr || '--',
  ]);

  csvRows.push([
    year,
    'TOTAL ANUAL',
    summary.plannedKm.toFixed(1),
    summary.executedKm.toFixed(1),
    `${summary.adherencePct}%`,
    summary.workoutsCompleted,
    summary.plannedWorkouts,
    summary.totalMinutes > 0 ? formatHoursMinutes(summary.totalMinutes) : '0m',
    summary.avgPaceStr || '--',
  ]);

  return {
    year,
    athleteName,
    experienceLevel,
    vdot,
    summary,
    months: monthlySeries,
    shareText: shareLines.join('\n'),
    csvContent: buildSafeCsv(csvHeaders, csvRows),
  };
}

export function buildTeamVolumeSummary(
  athletes: Athlete[],
  plans: Record<string, AthletePlan | undefined>,
  today: string,
  options?: { year?: number | 'all'; monthFilter?: string | 'all' | 'current_week' }
): TeamVolumeSummary {
  const years = getAvailableVolumeYears(athletes, plans, today);
  const selectedYear = options?.year ?? years[0];
  const monthFilter = options?.monthFilter ?? 'all';
  const currentWeekKey = weekStart(today);

  const allCompletedAllAthletes: TrainingActivity[] = [];
  const allPlannedAllAthletes: TrainingActivity[] = [];
  const allMergedForAnnual: TrainingActivity[] = [];
  const athleteRows: TeamAthleteVolumeRow[] = [];

  for (const athlete of athletes) {
    const merged = getMergedAthleteActivities(athlete, plans[athlete.id]);
    const { completed, planned } = filterActivitiesByScope(merged, today, selectedYear);

    allCompletedAllAthletes.push(...completed);
    allPlannedAllAthletes.push(...planned);

    for (const act of merged) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(act.date)) continue;
      if ((act.completed && act.type !== 'Descanso' && act.date <= today) || (!act.isFreeRun && act.visible && act.type !== 'Descanso')) {
        allMergedForAnnual.push(act);
      }
    }

    const rowCompleted =
      monthFilter === 'current_week'
        ? merged.filter(
            (a) =>
              a.completed &&
              a.type !== 'Descanso' &&
              a.date <= today &&
              weekStart(a.date) === currentWeekKey
          )
        : monthFilter !== 'all'
        ? completed.filter((a) => a.date.startsWith(monthFilter))
        : completed;

    const rowPlanned =
      monthFilter === 'current_week'
        ? merged.filter(
            (a) =>
              !a.isFreeRun &&
              a.visible &&
              a.type !== 'Descanso' &&
              weekStart(a.date) === currentWeekKey
          )
        : monthFilter !== 'all'
        ? planned.filter((a) => a.date.startsWith(monthFilter))
        : planned;

    let rowPlannedKm = 0;
    let rowExecutedKm = 0;
    let rowCompletedPlanned = 0;
    let rowMinutes = 0;
    let rowPacedKm = 0;
    let rowPacedMinutes = 0;

    for (const act of rowPlanned) {
      if (act.completed) rowCompletedPlanned += 1;
      if (isRunningShoeWorkout(act.type)) {
        rowPlannedKm += Number(act.distance) || 0;
      }
    }

    for (const act of rowCompleted) {
      const mins = getActivityMinutes(act);
      if (mins > 0) rowMinutes += mins;
      if (isRunningShoeWorkout(act.type)) {
        const dist = activityDistance(act);
        rowExecutedKm += dist;
        if (dist > 0 && mins > 0) {
          const pace = mins / dist;
          if (pace >= 2.0 && pace <= 25.0) {
            rowPacedKm += dist;
            rowPacedMinutes += mins;
          }
        }
      }
    }

    const roundedPlanned = roundOneDecimal(rowPlannedKm);
    const roundedExecuted = roundOneDecimal(rowExecutedKm);
    const adherencePct = computeAdherencePct(
      roundedExecuted,
      roundedPlanned,
      rowCompletedPlanned,
      rowPlanned.length,
      rowCompleted.length
    );

    const statusBand: TeamAthleteVolumeRow['statusBand'] =
      roundedPlanned === 0 && rowPlanned.length === 0
        ? 'unplanned'
        : adherencePct >= 85
        ? 'high'
        : adherencePct >= 60
        ? 'medium'
        : 'low';

    athleteRows.push({
      athleteId: athlete.id,
      athleteName: athlete.name,
      experience: athlete.experience || 'Corredor',
      plannedKm: roundedPlanned,
      executedKm: roundedExecuted,
      adherencePct,
      workoutsCompleted: rowCompleted.length,
      plannedWorkouts: rowPlanned.length,
      completedPlanned: rowCompletedPlanned,
      totalMinutes: Math.round(rowMinutes),
      avgPaceStr: formatPaceDisplay(rowPacedMinutes, rowPacedKm),
      statusBand,
    });
  }

  const weeklySeries = buildWeeklySeriesFromLists(allCompletedAllAthletes, allPlannedAllAthletes);
  const monthlySeries = buildMonthlySeriesFromLists(
    allCompletedAllAthletes,
    allPlannedAllAthletes,
    selectedYear,
    today
  );
  const annualSeries = buildAnnualSeriesFromActivities(allMergedForAnnual, years, today);
  const summary = summarizePeriod(
    allCompletedAllAthletes,
    allPlannedAllAthletes,
    weeklySeries,
    monthlySeries
  );

  const activeAthletesCount = athleteRows.filter(
    (r) => r.executedKm > 0 || r.workoutsCompleted > 0
  ).length;
  const avgKmPerAthlete =
    athletes.length > 0 ? roundOneDecimal(summary.executedKm / athletes.length) : 0;

  const csvHeaders = [
    'Atleta',
    'Nível',
    'Previsto (km)',
    'Executado (km)',
    'Adesão (%)',
    'Treinos concluídos',
    'Treinos previstos',
    'Tempo total',
    'Ritmo médio',
  ];

  const sortedByName = [...athleteRows].sort((a, b) =>
    a.athleteName.localeCompare(b.athleteName, 'pt-BR')
  );

  const csvRows = sortedByName.map((r) => [
    r.athleteName,
    r.experience,
    r.plannedKm.toFixed(1),
    r.executedKm.toFixed(1),
    `${r.adherencePct}%`,
    r.workoutsCompleted,
    r.plannedWorkouts,
    r.totalMinutes > 0 ? formatHoursMinutes(r.totalMinutes) : '0m',
    r.avgPaceStr || '--',
  ]);

  return {
    years,
    selectedYear,
    totalExecutedKm: summary.executedKm,
    totalPlannedKm: summary.plannedKm,
    avgAdherencePct: summary.adherencePct,
    totalWorkouts: summary.workoutsCompleted,
    totalPlannedWorkouts: summary.plannedWorkouts,
    totalMinutes: summary.totalMinutes,
    activeAthletesCount,
    totalAthletesCount: athletes.length,
    avgKmPerAthlete,
    weeklySeries,
    monthlySeries,
    annualSeries,
    athleteRows,
    csvContent: buildSafeCsv(csvHeaders, csvRows),
  };
}
