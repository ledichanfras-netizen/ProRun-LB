import type { Athlete, AthletePlan, ExperienceLevel } from '../types';
import { buildCoachOverview } from './coachOverview';
import { selectPortalSchedule } from './portalSchedule';
import { parseDateString } from './time';
import { getTrainingActivities } from './trainingActivities';

export type DirectoryFilterTab = 'all' | 'needs_plan' | 'risk' | 'feedback_pending';
export type DirectorySortBy = 'attention' | 'name' | 'recent_workout' | 'adherence_asc' | 'adherence_desc';
export type PlanCycleStatus = 'no_plan' | 'unpublished' | 'undated' | 'ended' | 'ending_soon' | 'active';

export interface AthleteDirectoryItem {
  athlete: Athlete;
  plan?: AthletePlan;
  planStatus: PlanCycleStatus;
  planStatusLabel: string;
  needsPlanAttention: boolean;
  adherenceRate: number | null;
  hasPlannedWorkouts: boolean;
  readinessScore: number | null;
  readinessDate: string | null;
  isUrgent: boolean;
  isAtRisk: boolean;
  alertReasons: string[];
  pendingFeedbackCount: number;
  latestCompleted: {
    date: string;
    type: string;
    rpe?: number;
    feedback?: string;
    coachFeedback?: string;
  } | null;
  goalLabel: string;
  attentionScore: number;
}

export function normalizeSearchText(value: string | undefined | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

export function formatShortBrDate(date?: string | null): string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const [, month, day] = date.split('-');
  return `${day}/${month}`;
}

export function buildAthleteDirectoryItem(
  athlete: Athlete,
  plan: AthletePlan | undefined,
  today: string
): AthleteDirectoryItem {
  const overview = buildCoachOverview(athlete, plan, today);
  const schedule = selectPortalSchedule(plan, today);
  const weeks = plan?.weeks || [];
  const visibleWeeks = weeks.filter((w) => w.isVisible === true);

  let totalPublishedWorkouts = 0;
  let completedPublishedWorkouts = 0;
  for (const week of visibleWeeks) {
    for (const workout of week.workouts || []) {
      if (workout && workout.type !== 'Descanso') {
        totalPublishedWorkouts++;
        if (workout.completed) completedPublishedWorkouts++;
      }
    }
  }

  const hasPlannedWorkouts = totalPublishedWorkouts > 0;
  const adherenceRate = hasPlannedWorkouts
    ? Math.round((completedPublishedWorkouts / totalPublishedWorkouts) * 100)
    : null;

  const hasAnyWorkouts = weeks.some((w) => (w.workouts || []).length > 0);
  const totalWeeksCount = weeks.length;
  const currentWeekNumber = schedule.currentWeek?.weekNumber;
  const lastVisibleWeek = visibleWeeks[visibleWeeks.length - 1];
  const daysUntilLastDate = schedule.lastDate
    ? Math.round((parseDateString(schedule.lastDate).getTime() - parseDateString(today).getTime()) / 86400000)
    : null;

  let planStatus: PlanCycleStatus = 'active';
  let planStatusLabel = 'Ciclo ativo';

  if (!hasAnyWorkouts) {
    planStatus = 'no_plan';
    planStatusLabel = 'Sem planilha';
  } else if (schedule.state === 'ended') {
    planStatus = 'ended';
    planStatusLabel = 'Ciclo encerrado';
  } else if (schedule.state === 'undated') {
    planStatus = 'undated';
    planStatusLabel = 'Definir datas';
  } else if (schedule.state === 'unpublished' || visibleWeeks.length === 0) {
    planStatus = 'unpublished';
    planStatusLabel = 'Aguardando publicação';
  } else {
    const isLastVisibleWeek =
      Boolean(schedule.currentWeek && lastVisibleWeek && schedule.currentWeek.weekNumber === lastVisibleWeek.weekNumber) ||
      (daysUntilLastDate !== null && daysUntilLastDate >= 0 && daysUntilLastDate <= 6 && visibleWeeks.length === weeks.length);

    if (isLastVisibleWeek) {
      planStatus = 'ending_soon';
      planStatusLabel = currentWeekNumber
        ? `Última semana (${currentWeekNumber}/${totalWeeksCount})`
        : 'Ciclo na reta final';
    } else {
      planStatus = 'active';
      planStatusLabel = currentWeekNumber
        ? `Sem ${currentWeekNumber}/${totalWeeksCount}`
        : `${visibleWeeks.length}/${totalWeeksCount} sem. ativas`;
    }
  }

  const needsPlanAttention =
    planStatus === 'no_plan' ||
    planStatus === 'ended' ||
    planStatus === 'unpublished' ||
    planStatus === 'undated' ||
    planStatus === 'ending_soon';

  const completedActivities = getTrainingActivities(plan).filter(
    (act) => act.completed && act.type !== 'Descanso' && act.date <= today
  );

  const pendingFeedbackCount = completedActivities.filter(
    (act) => Boolean(act.feedback?.trim()) && !act.coachFeedback?.trim()
  ).length;

  const latestCompleted = overview.latest
    ? {
        date: overview.latest.date,
        type: overview.latest.type,
        rpe: overview.latest.rpe,
        feedback: overview.latest.feedback,
        coachFeedback: overview.latest.coachFeedback,
      }
    : null;

  const hasLowAdherence = adherenceRate !== null && adherenceRate < 50;
  const alertReasons = overview.reasons.map((r) => r.text);
  if (hasLowAdherence) {
    alertReasons.push(`Adesão baixa (${adherenceRate}%)`);
  }

  const isUrgent = overview.reasons.some((r) => r.urgent);
  const isAtRisk = hasLowAdherence || overview.reasons.length > 0;

  const upcomingRace = (athlete.raceResults || [])
    .filter((race) => !race.officialTime && race.date && race.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  const goalLabel =
    plan?.specificGoal?.trim() ||
    (upcomingRace
      ? `${upcomingRace.name || (upcomingRace.distanceKm ? `${upcomingRace.distanceKm} km` : 'Prova')} · ${formatShortBrDate(upcomingRace.date)}`
      : '');

  let attentionScore = 0;
  if (isUrgent) attentionScore += 100;
  if (isAtRisk) attentionScore += 60;
  if (needsPlanAttention) attentionScore += 40;
  if (pendingFeedbackCount > 0) attentionScore += 25;

  return {
    athlete,
    plan,
    planStatus,
    planStatusLabel,
    needsPlanAttention,
    adherenceRate,
    hasPlannedWorkouts,
    readinessScore: overview.score ?? overview.lastReadiness?.readinessScore ?? null,
    readinessDate: overview.score !== null ? today : overview.lastReadiness?.date || null,
    isUrgent,
    isAtRisk,
    alertReasons,
    pendingFeedbackCount,
    latestCompleted,
    goalLabel,
    attentionScore,
  };
}

export function buildAthleteDirectory(
  athletes: Athlete[],
  plans: Record<string, AthletePlan>,
  today: string
): AthleteDirectoryItem[] {
  return athletes.map((athlete) => buildAthleteDirectoryItem(athlete, plans[athlete.id], today));
}

export function filterAthleteDirectory(
  items: AthleteDirectoryItem[],
  options: {
    search?: string;
    filterTab?: DirectoryFilterTab;
    experienceFilter?: 'all' | ExperienceLevel;
  }
): AthleteDirectoryItem[] {
  const query = normalizeSearchText(options.search);
  const filterTab = options.filterTab || 'all';
  const experienceFilter = options.experienceFilter || 'all';

  return items.filter((item) => {
    if (experienceFilter !== 'all' && item.athlete.experience !== experienceFilter) {
      return false;
    }

    if (filterTab === 'needs_plan' && !item.needsPlanAttention) return false;
    if (filterTab === 'risk' && !item.isAtRisk) return false;
    if (filterTab === 'feedback_pending' && item.pendingFeedbackCount === 0) return false;

    if (!query) return true;
    const haystack = [
      item.athlete.name,
      item.athlete.email,
      item.goalLabel,
      item.athlete.experience,
      item.planStatusLabel,
    ]
      .map(normalizeSearchText)
      .join(' ');
    return haystack.includes(query);
  });
}

export function sortAthleteDirectory(
  items: AthleteDirectoryItem[],
  sortBy: DirectorySortBy
): AthleteDirectoryItem[] {
  const copy = [...items];
  switch (sortBy) {
    case 'attention':
      return copy.sort(
        (a, b) =>
          b.attentionScore - a.attentionScore ||
          a.athlete.name.localeCompare(b.athlete.name, 'pt-BR')
      );
    case 'recent_workout':
      return copy.sort((a, b) => {
        const da = a.latestCompleted?.date || '';
        const db = b.latestCompleted?.date || '';
        return db.localeCompare(da) || a.athlete.name.localeCompare(b.athlete.name, 'pt-BR');
      });
    case 'adherence_asc':
      return copy.sort((a, b) => {
        const va = a.adherenceRate ?? 999;
        const vb = b.adherenceRate ?? 999;
        return va - vb || a.athlete.name.localeCompare(b.athlete.name, 'pt-BR');
      });
    case 'adherence_desc':
      return copy.sort((a, b) => {
        const va = a.adherenceRate ?? -1;
        const vb = b.adherenceRate ?? -1;
        return vb - va || a.athlete.name.localeCompare(b.athlete.name, 'pt-BR');
      });
    case 'name':
    default:
      return copy.sort((a, b) => a.athlete.name.localeCompare(b.athlete.name, 'pt-BR'));
  }
}
