import { BillingExpiryCard } from '../components/BillingExpiryCard';
import { BirthdayReminderCard } from '../components/BirthdayReminderCard';
import { AthleteBirthdayBanner } from '../components/AthleteBirthdayBanner';
import { CoachOverview } from '../components/CoachOverview';
import { MonthlyReportModal } from '../components/MonthlyReportModal';
import { AnnualReportModal } from '../components/AnnualReportModal';
import { VolumeControlPanel } from '../components/VolumeControlPanel';
import { activityDistance, getTrainingActivities, weekStart } from '../utils/trainingActivities';
import { ModalityVolumeStrip } from '../components/ModalityVolumeBreakdown';
import { computeCycleModalityVolumes } from '../utils/sportModality';
import { getTodayDateString } from '../utils/time';
import { MenstrualReadinessSummary } from '../components/MenstrualReadiness';
import { selectPortalSchedule } from '../utils/portalSchedule';
import { formatPainTypeLabel } from '../utils/painBodyMap';
import {
  computeConsistencyGoals,
  computeRunnerPassportStats,
  computeUnifiedReadiness,
  computeZoneAdherence,
  formatGoalRemainingLabel,
  formatHoursMinutes,
  formatPaceMinPerKm,
  formatShortDateBr,
} from '../utils/athleteInsights';

import React, { useState, useMemo } from 'react';
import { useApp } from '../contexts/AppContext';
import {
  Trophy,
  Activity,
  Calendar,
  TrendingUp,
  Clock,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Target,
  MessageSquare,
  CheckCircle,
  Zap,
  AlertTriangle,
  Info,
  BatteryCharging,
  Droplets,
  Heart,
  ShieldCheck,
  Flame,
  Moon,
  Brain,
  Smile,
  FileBarChart2,
  Gauge,
  Play,
  ClipboardCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AIPerformanceHub } from '../components/AIPerformanceHub';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  ComposedChart,
  Area,
  Line,
  Legend,
  ReferenceLine,
} from 'recharts';
import {
  buildSimplifiedLoadTimeline,
  calculateATL_CTL_TSB,
  getLoadThermometerInfo,
  parseWorkoutDurationToMinutes,
  type SimplifiedLoadPoint,
} from '../utils/stressModel';

export default function Dashboard() {
  const {
    userRole,
    athletes,
    selectedAthleteId,
    setSelectedAthleteId,
    athletePlans,
    getAthleteMetrics,
    runAIAnalysis,
    saveCoachWorkoutFeedback,
    theme,
    planLoadError,
  } = useApp();
  const isLight = theme === 'light';
  const today = getTodayDateString();

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeEvolutionChartTab, setActiveEvolutionChartTab] = useState<'stress' | 'readiness'>('stress');
  const [stressChartMode, setStressChartMode] = useState<'simple' | 'technical'>('simple');
  const [showAdvancedPhysiology, setShowAdvancedPhysiology] = useState(userRole === 'coach');
  const [showReportModal, setShowReportModal] = useState(false);
  const [showAnnualReportModal, setShowAnnualReportModal] = useState(false);
  const [annualReportYear, setAnnualReportYear] = useState<number>(() => Number(today.slice(0, 4)) || 2026);
  const [replyTargetKey, setReplyTargetKey] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyReaction, setReplyReaction] = useState('');
  const [isSavingReply, setIsSavingReply] = useState(false);
  const [replyError, setReplyError] = useState('');

  const currentAthleteId = userRole === 'athlete' ? selectedAthleteId : selectedAthleteId || athletes[0]?.id;
  const activeAthlete = useMemo(() => athletes.find((a) => a.id === currentAthleteId), [athletes, currentAthleteId]);

  const handleAIAnalysis = async () => {
    if (!currentAthleteId) return;
    setIsAnalyzing(true);
    try {
      await runAIAnalysis(currentAthleteId);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const metrics = useMemo(
    () =>
      currentAthleteId
        ? getAthleteMetrics(currentAthleteId)
        : {
            history: [],
            completionRate: 0,
            totalVolumeCompleted: 0,
            totalVolumePlanned: 0,
          },
    [currentAthleteId, getAthleteMetrics]
  );

  const athletePlan = useMemo(
    () => (currentAthleteId ? athletePlans[currentAthleteId] : null),
    [currentAthleteId, athletePlans]
  );

  const cycleModalities = useMemo(
    () => computeCycleModalityVolumes(athletePlan, { visibleOnly: true }),
    [athletePlan]
  );

  const portalSchedule = useMemo(
    () => selectPortalSchedule(athletePlan, today),
    [athletePlan, today]
  );

  const visibleWeeks = useMemo(
    () => athletePlan?.weeks?.filter((w) => w.isVisible === true) || [],
    [athletePlan]
  );

  const nextWorkout = useMemo(
    () =>
      portalSchedule.todayWorkout?.workout ||
      visibleWeeks.flatMap((w) => w.workouts || []).find((work) => work && !work.completed && work.type !== 'Descanso'),
    [portalSchedule.todayWorkout, visibleWeeks]
  );

  const currentWeekProgress = useMemo(() => {
    const start = weekStart(today);
    const activities = getTrainingActivities(athletePlan);
    const plannedWeek = activities.filter((a) => !a.isFreeRun && a.visible && weekStart(a.date) === start);
    const completedWeek = activities.filter((a) => a.completed && a.type !== 'Descanso' && weekStart(a.date) === start);
    const plannedKm = plannedWeek.reduce((s, a) => s + (Number(a.distance) || 0), 0);
    const completedKm = completedWeek.reduce((s, a) => s + activityDistance(a), 0);
    const pct = plannedKm > 0 ? Math.min(100, Math.round((completedKm / plannedKm) * 100)) : completedKm > 0 ? 100 : 0;
    return {
      plannedKm: Math.round(plannedKm * 10) / 10,
      completedKm: Math.round(completedKm * 10) / 10,
      sessionsDone: completedWeek.length,
      pct,
    };
  }, [athletePlan, today]);

  const allActivities = useMemo(() => {
    const filteredAthletes = selectedAthleteId ? athletes.filter((a) => a.id === selectedAthleteId) : athletes;

    return filteredAthletes.flatMap((athlete) => {
      const aPlan = athletePlans[athlete.id];
      if (!aPlan || !aPlan.weeks) return [];

      return getTrainingActivities(aPlan)
        .filter((w) => w.completed && w.type !== 'Descanso')
        .map((w) => {
          const dist = activityDistance(w);
          const mins =
            parseWorkoutDurationToMinutes(w.actualDuration) ||
            (w.gpsRoute?.totalDurationSeconds ? w.gpsRoute.totalDurationSeconds / 60 : 0);
          const paceStr =
            w.gpsRoute?.avgPace || (dist > 0 && mins > 0 ? formatPaceMinPerKm(mins / dist).replace('/km', '') : null);
          return {
            activityId: w.activityId,
            athleteId: athlete.id,
            athleteName: athlete.name,
            date: w.date,
            day: w.day,
            type: w.isFreeRun ? 'Corrida livre' : w.type,
            isFreeRun: w.isFreeRun,
            freeRunId: w.isFreeRun ? w.activityId.replace(/^free:/, '') : undefined,
            weekIndex: w.weekIndex,
            dayIndex: w.dayIndex,
            distanceKm: dist,
            durationLabel: w.actualDuration || (mins > 0 ? formatHoursMinutes(mins) : null),
            paceStr,
            feedback: w.feedback,
            coachFeedback: w.coachFeedback,
            coachReaction: w.coachReaction,
            coachFeedbackAt: w.coachFeedbackAt,
            rpe: w.rpe ?? null,
          };
        })
        .sort((a, b) => a.date.localeCompare(b.date));
    });
  }, [athletes, athletePlans, selectedAthleteId]);

  const stressTimeline = useMemo(() => {
    if (!activeAthlete || !athletePlan || !athletePlan.weeks) return [];
    const vdot = activeAthlete.metrics.vdot || 45;
    return calculateATL_CTL_TSB(athletePlan.weeks, vdot, athletePlan.startDate, athletePlan.freeRuns);
  }, [activeAthlete, athletePlan]);

  const currentStress = useMemo(() => {
    if (stressTimeline.length === 0) return { ctl: 0, atl: 0, tsb: 0 };

    const todayMetrics = stressTimeline.find((day) => day.date === today);
    if (todayMetrics) return todayMetrics;

    const lastCompletedIdx = [...stressTimeline].reverse().findIndex((d) => d.trimp > 0);
    if (lastCompletedIdx !== -1) {
      const realIdx = stressTimeline.length - 1 - lastCompletedIdx;
      return stressTimeline[realIdx];
    }

    return stressTimeline[0] || { ctl: 0, atl: 0, tsb: 0 };
  }, [stressTimeline, today]);

  const simplifiedLoadTimeline = useMemo(
    () => buildSimplifiedLoadTimeline(stressTimeline, today),
    [stressTimeline, today]
  );

  const thermometerInfo = useMemo(
    () => getLoadThermometerInfo(currentStress?.tsb ?? 0),
    [currentStress?.tsb]
  );

  const unifiedReadiness = useMemo(
    () => computeUnifiedReadiness(activeAthlete, currentStress?.tsb ?? 0, today),
    [activeAthlete, currentStress?.tsb, today]
  );

  const passportStats = useMemo(
    () => computeRunnerPassportStats(activeAthlete, athletePlan, today),
    [activeAthlete, athletePlan, today]
  );

  const zoneAdherence = useMemo(
    () => computeZoneAdherence(activeAthlete, athletePlan, today),
    [activeAthlete, athletePlan, today]
  );

  const consistencyGoals = useMemo(
    () => computeConsistencyGoals(activeAthlete, athletePlan, today),
    [activeAthlete, athletePlan, today]
  );

  const readinessConfrontation = useMemo(() => {
    if (!activeAthlete || !currentStress) return null;

    const isAthleteView = userRole === 'athlete';
    const sub = activeAthlete.readiness || 'ready';
    const objTsb = currentStress.tsb;

    let title = '';
    let status: 'success' | 'warning' | 'alert' | 'neutral' = 'neutral';
    let analysis = '';
    let recommendation = '';

    if (sub === 'fatigued') {
      if (objTsb < -10) {
        title = 'Coerência Fisiológica: Sobrecarga Esperada';
        status = 'success';
        analysis = isAthleteView
          ? 'Você reportou cansaço e o modelo de carga confirma acúmulo de treinos recente. É uma resposta esperada do bloco atual.'
          : 'O atleta se percebe cansado e a carga matemática confirma cansaço acumulado. O plano está gerando o estresse previsto.';
        recommendation = isAthleteView
          ? 'Mantenha o foco na recuperação: caprichar no sono, hidratação e respeitar os treinos leves faz parte da evolução.'
          : 'Boa autopercepção do atleta. Manter estratégia de recuperação (sono, hidratação e liberação) antes do próximo estímulo forte.';
      } else {
        title = 'Alerta de Recuperação Inadequada (Fatores Externos)';
        status = 'warning';
        analysis = isAthleteView
          ? 'Pela carga de treinos você deveria estar mais descansado, mas você relatou cansaço considerável hoje.'
          : 'O modelo indica frescor físico, mas o atleta relata cansaço considerável.';
        recommendation = isAthleteView
          ? 'Observe qualidade do sono, estresse da rotina e alimentação. Se o cansaço persistir, converse com seu treinador para aliviar o ritmo.'
          : 'Investigar sono, estresse externo ou nutrição. Se persistir, reduzir intensidade das rodagens.';
      }
    } else if (sub === 'recovering') {
      if (objTsb >= -30 && objTsb < -10) {
        title = 'Recuperação Ativa em Curso';
        status = 'success';
        analysis = isAthleteView
          ? 'Você está focado em recuperar durante um bloco de carga produtiva. Excelente sintonia com seu corpo.'
          : 'O atleta se percebe em recuperação durante bloco ativo de carga. Alinhamento adequado.';
        recommendation = isAthleteView
          ? 'Evite forçar o ritmo hoje e priorize rodagens regenerativas confortáveis em Z1/Z2.'
          : 'Evitar treinos de máxima intensidade hoje e priorizar rodagens regenerativas em Z1/Z2.';
      } else if (objTsb >= -10) {
        title = 'Fase de Recuperação Concluída';
        status = 'neutral';
        analysis = isAthleteView
          ? 'Você buscou recuperação e sua carga mostra que o organismo já está recuperando o frescor muscular.'
          : 'O atleta focou em recuperação e o modelo já aponta boa disponibilidade física.';
        recommendation = isAthleteView
          ? 'Você está em ótima condição para retomar gradualmente os treinos principais da semana.'
          : 'Atleta em boas condições para retomar estímulos de qualidade ou volume moderado.';
      } else {
        title = 'Alerta: Necessidade de Repouso';
        status = 'alert';
        analysis = isAthleteView
          ? 'Sua carga recente está bem alta e você já sinalizou necessidade de recuperar.'
          : 'Carga acumulada muito elevada e atleta sinalizou necessidade de recuperação.';
        recommendation = isAthleteView
          ? 'Evite tiros fortes hoje. Alinhe com seu treinador um dia de descanso ou trote bem leve e curto.'
          : 'Evitar estímulos máximos; priorizar descanso ou regenerativo curto e muito leve.';
      }
    } else {
      if (objTsb < -30) {
        title = 'Atenção: Risco Oculto de Sobrecarga';
        status = 'alert';
        analysis = isAthleteView
          ? 'Você se sente muito disposto hoje, mas sua carga acumulada nos últimos 7 dias está bastante alta.'
          : 'O atleta se sente excelente, mas o modelo indica fadiga acumulada alta nos últimos 7 dias.';
        recommendation = isAthleteView
          ? 'Cuidado com a empolgação para não exagerar além da planilha. Respeite exatamente a distância e o pace prescritos.'
          : 'Risco clássico de lesão por excesso de confiança. Segurar o ímpeto e não extrapolar distâncias ou ritmos.';
      } else if (objTsb >= -30 && objTsb < -10) {
        title = 'Aproveitamento Ótimo (Consistência)';
        status = 'success';
        analysis = isAthleteView
          ? 'Você está em um bloco produtivo de treino e se sente forte e disposto para cumprir a rotina.'
          : 'O atleta está em bloco produtivo e se sente forte, confiante e pronto.';
        recommendation = isAthleteView
          ? 'Excelente momento de evolução! Siga a planilha com disciplina e capricho nos treinos-chave.'
          : 'Momento ótimo de evolução; manter progressão planejada e foco na sessão-chave.';
      } else {
        title = 'Prontidão Total Confirmada';
        status = 'success';
        analysis = isAthleteView
          ? 'Seu corpo está leve, sem fadiga acumulada excessiva, e você se sente com ótima energia hoje.'
          : 'Fadiga baixa e atleta se percebe pronto e enérgico para desempenho máximo.';
        recommendation = isAthleteView
          ? 'Ótimo cenário para encarar treinos de ritmo forte, testes de esforço ou dia de prova!'
          : 'Momento propício para testes de avaliação aeróbica, treinos de alta qualidade ou competição.';
      }
    }

    return { title, status, analysis, recommendation, subjective: sub };
  }, [activeAthlete, currentStress, userRole]);

  const acwrData = useMemo(() => {
    if (!currentStress) {
      return {
        value: 1.0,
        formatted: '1.00',
        status: 'optimal',
        label: 'Zona Doce (0.80 - 1.30)',
        badgeColor: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
        desc: 'Equilíbrio ótimo entre carga recente e base crônica.',
      };
    }
    const ctl = currentStress.ctl || 0;
    const atl = currentStress.atl || 0;
    if (stressTimeline.length < 14 || ctl < 10) {
      return {
        value: 1.0,
        formatted: '--',
        status: 'optimal',
        label: 'Construindo base (< 14 dias)',
        badgeColor: 'text-sky-700 dark:text-sky-300 bg-sky-500/10 border-sky-500/20',
        desc: 'A razão aguda:crônica se estabiliza após 14 dias de treinos registrados.',
      };
    }
    const value = atl / ctl;
    const formatted = value.toFixed(2);

    if (value < 0.8) {
      return {
        value,
        formatted,
        status: 'under',
        label: 'Carga Baixa (< 0.80)',
        badgeColor: 'text-sky-700 dark:text-sky-300 bg-sky-500/10 border-sky-500/20',
        desc: 'Carga recente menor que seu histórico. Baixo risco, ideal em polimento ou retorno.',
      };
    }
    if (value <= 1.3) {
      return {
        value,
        formatted,
        status: 'optimal',
        label: 'Zona Doce (0.80 - 1.30)',
        badgeColor: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
        desc: 'Zona ideal de evolução com risco reduzido de sobrecarga.',
      };
    }
    if (value <= 1.5) {
      return {
        value,
        formatted,
        status: 'warning',
        label: 'Atenção (1.31 - 1.50)',
        badgeColor: 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/20',
        desc: 'Aumento rápido de carga nesta semana. Monitore dores musculares e sono.',
      };
    }
    return {
      value,
      formatted,
      status: 'danger',
      label: 'Risco Elevado (> 1.50)',
      badgeColor: 'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/20',
      desc: 'Pico agudo de carga. Vale atenção redobrada para prevenir lesões.',
    };
  }, [currentStress]);

  const readinessHistoryTimeline = useMemo(() => {
    if (!activeAthlete?.readinessHistory || activeAthlete.readinessHistory.length === 0) return [];
    return [...activeAthlete.readinessHistory]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14)
      .map((entry) => ({
        dateStr: entry.date.split('-').slice(1).reverse().join('/'),
        fullDate: entry.date,
        readinessScore: entry.readinessScore,
        energyLevel: entry.energyLevel || entry.readinessScore,
        sleepHours: entry.sleepHours || 7.5,
        sleepQuality: entry.sleepScore,
        stress: entry.stressScore,
        soreness: entry.sorenessScore,
        mood: entry.moodScore,
      }));
  }, [activeAthlete]);

  const surface = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-slate-900 border-slate-800 text-slate-100';
  const subtleCard = isLight
    ? 'bg-slate-50 border-slate-200/80 text-slate-900'
    : 'bg-slate-950/60 border-slate-800 text-slate-100';
  const muted = isLight ? 'text-slate-600' : 'text-slate-400';

  if (userRole === 'coach' && !selectedAthleteId) {
    return (
      <div className="space-y-6 pb-10 min-w-0">
        <header>
          <h1 className={`text-2xl sm:text-3xl font-black tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
            Painel Geral ProRun LB
          </h1>
          <p className={`text-sm mt-1.5 ${muted}`}>
            Triagem rápida por prontidão, risco de carga e execução do elenco.
          </p>
        </header>
        <BillingExpiryCard />
        <BirthdayReminderCard
          onOpenAthlete={(id) => {
            setSelectedAthleteId(id);
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
        <CoachOverview
          syncFailed={planLoadError}
          athletes={athletes}
          plans={athletePlans}
          today={today}
          isLight={isLight}
          onOpen={(id) => {
            setSelectedAthleteId(id);
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      </div>
    );
  }

  const tenKPrediction = passportStats.predictions.find((p) => p.distanceName === '10K');
  const batteryTone =
    unifiedReadiness.status === 'peak' || unifiedReadiness.status === 'high'
      ? isLight
        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
        : 'bg-emerald-950/30 border-emerald-800/50 text-emerald-100'
      : unifiedReadiness.status === 'moderate'
      ? isLight
        ? 'bg-amber-50 border-amber-200 text-amber-950'
        : 'bg-amber-950/30 border-amber-800/50 text-amber-100'
      : isLight
      ? 'bg-rose-50 border-rose-200 text-rose-950'
      : 'bg-rose-950/30 border-rose-800/50 text-rose-100';

  return (
    <div data-athlete-dashboard className="space-y-6 animate-fade-in pb-12 min-w-0 [&>*]:min-w-0">
      <BillingExpiryCard />
      {userRole === 'coach' ? (
        <BirthdayReminderCard
          onOpenAthlete={(id) => {
            setSelectedAthleteId(id);
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      ) : (
        <AthleteBirthdayBanner athlete={activeAthlete} today={today} isLight={isLight} />
      )}

      {/* Cabeçalho Limpo */}
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className={`text-2xl sm:text-3xl font-black tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
            Olá, {userRole === 'coach' ? 'Coach Leandro' : activeAthlete?.name.split(' ')[0] || 'Atleta'}
          </h1>
          <p className={`mt-1 text-sm ${muted}`}>
            {userRole === 'coach'
              ? `Acompanhamento individual de ${activeAthlete?.name || 'Atleta'}`
              : 'Seu resumo diário de treino, energia e evolução na corrida.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeAthlete && (
            <>
              <button
                type="button"
                onClick={() => setShowReportModal(true)}
                className={`min-h-[44px] px-4 py-2.5 rounded-xl border font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isLight
                    ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <FileBarChart2 className="w-4 h-4 text-emerald-500" /> Relatório Mensal
              </button>
              <button
                type="button"
                onClick={() => {
                  setAnnualReportYear(Number(today.slice(0, 4)) || 2026);
                  setShowAnnualReportModal(true);
                }}
                className={`min-h-[44px] px-4 py-2.5 rounded-xl border font-bold text-xs flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isLight
                    ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <TrendingUp className="w-4 h-4 text-emerald-500" /> Relatório Anual
              </button>
            </>
          )}
          {userRole === 'coach' && selectedAthleteId && (
            <button
              type="button"
              onClick={() => setSelectedAthleteId(null)}
              className={`min-h-[44px] px-4 py-2.5 rounded-xl border font-bold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isLight
                  ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
            >
              Visão do Time
            </button>
          )}
          {userRole === 'coach' && currentAthleteId && (
            <button
              type="button"
              onClick={handleAIAnalysis}
              disabled={isAnalyzing}
              className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Zap className={`w-4 h-4 ${isAnalyzing ? 'animate-pulse' : ''}`} />
              {isAnalyzing ? 'Analisando...' : 'Atualizar IA'}
            </button>
          )}
        </div>
      </header>

      {/* Bloco Hero: Comece pelo Hoje (Treino de Hoje + Bateria Unificada) */}
      {activeAthlete && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Card Principal: Treino de Hoje & Semana Atual */}
          <div className={`lg:col-span-7 rounded-3xl border p-6 shadow-sm flex flex-col justify-between ${surface}`}>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" />
                  {portalSchedule.todayWorkout ? 'Treino de Hoje' : 'Próximo Foco na Planilha'}
                </span>
                <div className={`flex items-center gap-2 text-xs font-semibold tabular-nums ${muted}`}>
                  {(activeAthlete.gamification?.streak || 0) > 0 && (
                    <span className="text-amber-600 dark:text-amber-400 font-bold">
                      {activeAthlete.gamification?.streak} seguido(s)
                    </span>
                  )}
                  {(activeAthlete.gamification?.streak || 0) > 0 && <span aria-hidden="true">·</span>}
                  <span>Nível {activeAthlete.gamification?.level || 1}</span>
                </div>
              </div>

              {portalSchedule.todayWorkout ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-2xl font-black tracking-tight">
                      {portalSchedule.todayWorkout.workout.type}
                      {portalSchedule.todayWorkout.workout.distance
                        ? ` · ${portalSchedule.todayWorkout.workout.distance} km`
                        : ''}
                    </h2>
                    <span className={`text-xs font-bold ${
                      portalSchedule.todayWorkout.workout.completed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : muted
                    }`}>
                      {portalSchedule.todayWorkout.workout.completed ? 'Concluído hoje' : 'Programado para hoje'}
                    </span>
                  </div>
                  <p className={`text-sm leading-relaxed ${muted}`}>
                    {portalSchedule.todayWorkout.workout.customDescription ||
                      'Sessão publicada na sua planilha do dia. Abra o treino para ver zonas e registrar.'}
                  </p>
                </div>
              ) : nextWorkout ? (
                <div className="space-y-2">
                  <h2 className="text-xl font-black tracking-tight">
                    {nextWorkout.type}
                    {nextWorkout.distance ? ` · ${nextWorkout.distance} km` : ''}
                  </h2>
                  <p className={`text-sm leading-relaxed line-clamp-2 ${muted}`}>
                    {nextWorkout.customDescription || 'Sem treino publicado especificamente para hoje. Veja sua programação completa.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <h2 className="text-xl font-black tracking-tight">Dia livre ou aguardando publicação</h2>
                  <p className={`text-sm ${muted}`}>
                    Você pode registrar uma corrida livre ou acompanhar suas zonas enquanto a próxima semana é publicada.
                  </p>
                </div>
              )}

              {/* Progresso da Semana Atual */}
              <div className={`mt-5 p-4 rounded-2xl border ${subtleCard}`}>
                <div className="flex items-center justify-between text-xs font-semibold mb-2">
                  <span>Semana atual (segunda a domingo)</span>
                  <span className="tabular-nums font-black">
                    {currentWeekProgress.completedKm.toFixed(1)} km
                    {currentWeekProgress.plannedKm > 0 ? ` / ${currentWeekProgress.plannedKm.toFixed(1)} km` : ''}
                  </span>
                </div>
                <div className={`h-2 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all"
                    style={{ width: `${currentWeekProgress.pct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 mt-5 pt-4 border-t border-slate-200/70 dark:border-slate-800">
              <Link
                to="/athlete-portal"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                {portalSchedule.todayWorkout?.workout.completed ? 'Ver Treino & Histórico' : 'Abrir Meu Treino'}
              </Link>
              <Link
                to="/profile"
                className={`min-h-[44px] px-4 py-2.5 rounded-xl border font-bold text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  isLight
                    ? 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    : 'border-slate-700 text-slate-200 hover:bg-slate-800'
                }`}
              >
                Passaporte & RPs <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Card Unificado de Bateria Corporal & Prontidão Hoje */}
          <div className={`lg:col-span-5 rounded-3xl border p-6 shadow-sm flex flex-col justify-between ${surface}`}>
            <div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <BatteryCharging className="w-4 h-4" /> Sua Bateria & Prontidão
                </span>
                <span className={`text-xs font-semibold tabular-nums ${muted}`}>
                  {unifiedReadiness.hasCheckinToday
                    ? 'Check-in de hoje'
                    : unifiedReadiness.latestCheckinDate
                    ? `Último check-in ${formatShortDateBr(unifiedReadiness.latestCheckinDate)}`
                    : 'Baseado na carga'}
                </span>
              </div>

              <div className={`p-4 rounded-2xl border flex items-center justify-between gap-4 ${batteryTone}`}>
                <div>
                  <p className="text-xs font-bold opacity-80">Índice Unificado</p>
                  <p className="text-lg font-black mt-0.5">{unifiedReadiness.label}</p>
                </div>
                <div className="text-right tabular-nums">
                  <span className="text-4xl font-black">{unifiedReadiness.score}%</span>
                </div>
              </div>

              <p className={`text-sm leading-relaxed mt-4 ${muted}`}>
                {userRole === 'coach' ? unifiedReadiness.coachAdvice : unifiedReadiness.athleteAdvice}
              </p>

              {/* Linha de base de FC de Repouso */}
              <div className={`mt-4 p-3.5 rounded-2xl border text-xs ${subtleCard}`}>
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span className="flex items-center gap-1.5">
                    <Heart className="w-3.5 h-3.5 text-rose-500" /> FC de Repouso
                  </span>
                  <span className="tabular-nums">
                    {unifiedReadiness.restingHr.latest ? `${unifiedReadiness.restingHr.latest} bpm` : 'Sem registro'}
                  </span>
                </div>
                <p className={`text-[11px] mt-1 ${muted}`}>{unifiedReadiness.restingHr.summary}</p>
              </div>
            </div>

            {userRole === 'athlete' && !unifiedReadiness.hasCheckinToday && (
              <Link
                to="/athlete-portal"
                className="mt-4 min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-black dark:hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <ClipboardCheck className="w-4 h-4" /> Preencher Check-in de Hoje
              </Link>
            )}
          </div>
        </section>
      )}

      {/* 4 KPIs de Ciclo com Contexto Real */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`p-5 rounded-3xl border shadow-sm flex items-center justify-between gap-3 ${surface}`}>
          <div className="min-w-0">
            <p className={`text-xs font-bold ${muted}`}>Adesão ao ciclo</p>
            <p className="text-3xl font-black tabular-nums mt-1">{metrics.completionRate}%</p>
            <p className={`text-[11px] mt-1 ${muted}`}>Treinos concluídos vs prescritos</p>
          </div>
          <div className="bg-emerald-500/10 p-3 rounded-2xl text-emerald-600 dark:text-emerald-400 shrink-0">
            <CheckCircle className="w-6 h-6" />
          </div>
        </div>

        <div className={`p-5 rounded-3xl border shadow-sm flex flex-col justify-between gap-2 ${surface}`}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className={`text-xs font-bold ${muted}`}>Volume no ciclo</p>
              <p className="text-3xl font-black tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {metrics.totalVolumeCompleted.toFixed(1)} <span className="text-sm font-bold">km</span>
              </p>
              <p className={`text-[11px] tabular-nums mt-1 ${muted}`}>
                {metrics.totalVolumePlanned > 0
                  ? `de ${metrics.totalVolumePlanned.toFixed(1)} km previstos`
                  : 'Total acumulado no ciclo'}
              </p>
            </div>
            <div className="bg-emerald-500/10 p-3 rounded-2xl text-emerald-600 dark:text-emerald-400 shrink-0">
              <Clock className="w-6 h-6" />
            </div>
          </div>
          <ModalityVolumeStrip breakdown={cycleModalities} isLight={isLight} variant="summary" />
        </div>

        <div className={`p-5 rounded-3xl border shadow-sm flex items-center justify-between gap-3 ${surface}`}>
          <div className="min-w-0">
            <p className={`text-xs font-bold ${muted}`}>Índice de Corrida</p>
            <p className="text-3xl font-black tabular-nums mt-1">{activeAthlete?.metrics.vdot || '--'}</p>
            <p className={`text-[11px] tabular-nums mt-1 ${muted}`}>
              {tenKPrediction ? `10K estimado: ${tenKPrediction.estimatedTime}` : 'Defina seu índice em Minhas Zonas'}
            </p>
          </div>
          <div className="bg-purple-500/10 p-3 rounded-2xl text-purple-600 dark:text-purple-400 shrink-0">
            <Activity className="w-6 h-6" />
          </div>
        </div>

        <div className={`p-5 rounded-3xl border shadow-sm flex items-center justify-between gap-3 ${surface}`}>
          <div className="min-w-0">
            <p className={`text-xs font-bold ${muted}`}>Meta do ciclo</p>
            <p className="text-sm font-black text-emerald-700 dark:text-emerald-400 line-clamp-2 mt-1">
              {passportStats.goalCountdown.goalTitle}
            </p>
            <p className={`text-[11px] tabular-nums mt-1 ${muted}`}>
              {passportStats.goalCountdown.daysRemaining !== null
                ? `${formatGoalRemainingLabel(passportStats.goalCountdown.daysRemaining)} (${formatShortDateBr(passportStats.goalCountdown.targetDate)})`
                : 'Objetivo contínuo'}
            </p>
          </div>
          <div className="bg-amber-500/10 p-3 rounded-2xl text-amber-600 dark:text-amber-400 shrink-0">
            <Trophy className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Metas de Consistência (Semana & Mês) */}
      {activeAthlete && (
        <section className={`p-5 sm:p-6 rounded-3xl border shadow-sm space-y-4 ${surface}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-tight flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-500" /> Metas de Consistência
              </h2>
              <p className={`text-xs mt-0.5 ${muted}`}>{consistencyGoals.statusLabel}</p>
            </div>
            <Link
              to="/progress"
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              Ver Meu Progresso <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className={`p-4 rounded-2xl border space-y-2 ${subtleCard}`}>
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Semana Atual</span>
                <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                  {consistencyGoals.weekly.completedKm.toFixed(1)}
                  {consistencyGoals.weekly.plannedKm > 0 ? ` / ${consistencyGoals.weekly.plannedKm.toFixed(1)} km` : ' km'}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{
                    width: `${
                      consistencyGoals.weekly.plannedKm > 0
                        ? consistencyGoals.weekly.kmPct
                        : consistencyGoals.weekly.sessionsPct
                    }%`,
                  }}
                />
              </div>
              <p className={`text-[11px] tabular-nums ${muted}`}>
                {consistencyGoals.weekly.completedSessions}
                {consistencyGoals.weekly.plannedSessions > 0
                  ? ` de ${consistencyGoals.weekly.plannedSessions} sessões`
                  : ' sessões concluídas'}
                {consistencyGoals.weekly.plannedKm > 0 ? ` · ${consistencyGoals.weekly.kmPct}% concluído` : ''}
              </p>
            </div>

            <div className={`p-4 rounded-2xl border space-y-2 ${subtleCard}`}>
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="capitalize">Mês de {consistencyGoals.monthly.monthLabel}</span>
                <span className="tabular-nums text-sky-600 dark:text-sky-400">
                  {consistencyGoals.monthly.completedKm.toFixed(1)}
                  {consistencyGoals.monthly.plannedKm > 0 ? ` / ${consistencyGoals.monthly.plannedKm.toFixed(1)} km` : ' km'}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-sky-500 rounded-full transition-all"
                  style={{
                    width: `${
                      consistencyGoals.monthly.plannedKm > 0
                        ? consistencyGoals.monthly.kmPct
                        : consistencyGoals.monthly.sessionsPct
                    }%`,
                  }}
                />
              </div>
              <p className={`text-[11px] tabular-nums ${muted}`}>
                {consistencyGoals.monthly.completedSessions}
                {consistencyGoals.monthly.plannedSessions > 0
                  ? ` de ${consistencyGoals.monthly.plannedSessions} sessões`
                  : ' sessões concluídas'}
                {consistencyGoals.monthly.plannedKm > 0 ? ` · ${consistencyGoals.monthly.kmPct}% concluído` : ''}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Fidelidade de Zona / Ritmo + Diagnóstico IA */}
      {activeAthlete && (
        <div className={`p-5 sm:p-6 rounded-3xl border shadow-sm space-y-4 ${surface}`}>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="bg-teal-500/10 p-3 rounded-2xl text-teal-600 dark:text-teal-400 shrink-0">
                <Gauge className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-black">Fidelidade às Zonas de Ritmo</h2>
                  {zoneAdherence.adherencePct !== null && (
                    <span className={`text-xs font-black tabular-nums ${
                      zoneAdherence.adherencePct >= 75
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : zoneAdherence.adherencePct >= 50
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}>
                      · {zoneAdherence.adherencePct}% no alvo
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold mt-1">{zoneAdherence.headline}</p>
                <p className={`text-xs mt-0.5 ${muted}`}>{zoneAdherence.detail}</p>
              </div>
            </div>

            <Link
              to="/assessments"
              className={`min-h-[44px] px-4 py-2.5 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                isLight
                  ? 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  : 'border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
            >
              Ver Minhas Zonas <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {zoneAdherence.recentSessions.length > 0 && (
            <details className={`pt-3 border-t ${isLight ? 'border-slate-200/80' : 'border-slate-800'}`}>
              <summary className={`cursor-pointer text-xs font-bold py-1 ${muted} hover:text-emerald-600 dark:hover:text-emerald-400`}>
                Ver últimos {zoneAdherence.recentSessions.length} treinos avaliados
              </summary>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[460px]">
                  <thead>
                    <tr className={`border-b ${isLight ? 'border-slate-200 text-slate-500' : 'border-slate-800 text-slate-400'}`}>
                      <th scope="col" className="text-left py-2 pr-3 font-bold">Data</th>
                      <th scope="col" className="text-left py-2 px-2 font-bold">Treino</th>
                      <th scope="col" className="text-right py-2 px-2 font-bold">Realizado</th>
                      <th scope="col" className="text-right py-2 px-2 font-bold">Faixa alvo</th>
                      <th scope="col" className="text-right py-2 pl-2 font-bold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {zoneAdherence.recentSessions.map((s, idx) => (
                      <tr
                        key={`${s.date}-${s.type}-${idx}`}
                        className={`border-b last:border-b-0 ${isLight ? 'border-slate-100' : 'border-slate-800/70'}`}
                      >
                        <td className="py-2 pr-3 tabular-nums whitespace-nowrap">{formatShortDateBr(s.date)}</td>
                        <td className="py-2 px-2">
                          <span className="font-bold">{s.type}</span>
                          {s.targetLabel && (
                            <span className={`block text-[10px] ${muted}`}>{s.targetLabel}</span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right font-black tabular-nums whitespace-nowrap">{s.actualPaceStr}</td>
                        <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                          {s.targetMinPaceStr}–{s.targetMaxPaceStr}/km
                        </td>
                        <td className="py-2 pl-2 text-right font-bold whitespace-nowrap">
                          {s.status === 'on_target' ? (
                            <span className="text-emerald-600 dark:text-emerald-400">No alvo</span>
                          ) : s.status === 'too_fast' ? (
                            <span className="text-amber-600 dark:text-amber-400">Mais rápido</span>
                          ) : (
                            <span className={muted}>Mais lento</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </div>
      )}

      {activeAthlete && (
        <AIPerformanceHub
          athlete={activeAthlete}
          isAnalyzing={isAnalyzing}
          onAnalyze={handleAIAnalysis}
          canAnalyze={userRole === 'coach'}
          unifiedReadinessScore={unifiedReadiness.score}
        />
      )}

      {/* Pilares de Prontidão & Check-in Diário (limpo e honesto) */}
      {activeAthlete?.lastReadiness && (
        <section className={`p-6 rounded-3xl border shadow-sm space-y-4 ${surface}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black tracking-tight">
                Último Check-in de Bem-Estar ({formatShortDateBr(activeAthlete.lastReadiness.date)})
              </h2>
              <p className={`text-xs mt-0.5 ${muted}`}>
                Autopercepção diária usada para ajustar sua prontidão e proteger sua recuperação
              </p>
            </div>
            <div className="text-xs font-bold tabular-nums">
              Nota do check-in:{' '}
              <span className="text-emerald-600 dark:text-emerald-400 font-black">
                {activeAthlete.lastReadiness.readinessScore}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className={`p-3.5 rounded-2xl border ${subtleCard}`}>
              <span className={`text-[11px] font-bold flex items-center gap-1 ${muted}`}>
                <Moon className="w-3.5 h-3.5 text-indigo-500" /> Sono
              </span>
              <p className="text-lg font-black tabular-nums mt-1">
                {activeAthlete.lastReadiness.sleepScore}/10
              </p>
              <span className={`text-[11px] tabular-nums ${muted}`}>
                {activeAthlete.lastReadiness.sleepHours
                  ? `${activeAthlete.lastReadiness.sleepHours}h dormidas`
                  : 'Qualidade'}
              </span>
            </div>

            <div className={`p-3.5 rounded-2xl border ${subtleCard}`}>
              <span className={`text-[11px] font-bold flex items-center gap-1 ${muted}`}>
                <AlertTriangle className={`w-3.5 h-3.5 ${activeAthlete.lastReadiness.sorenessType === 'symptom' && activeAthlete.lastReadiness.sorenessScore > 0 ? 'text-rose-500' : 'text-amber-500'}`} />
                {activeAthlete.lastReadiness.sorenessScore > 0 && activeAthlete.lastReadiness.sorenessType
                  ? formatPainTypeLabel(activeAthlete.lastReadiness.sorenessType, 'short')
                  : 'Dor Muscular'}
              </span>
              <p className="text-lg font-black tabular-nums mt-1">
                {activeAthlete.lastReadiness.sorenessScore}/10
              </p>
              <span
                className={`text-[11px] font-semibold truncate block ${
                  activeAthlete.lastReadiness.sorenessType === 'symptom' && activeAthlete.lastReadiness.sorenessScore > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
                title={activeAthlete.lastReadiness.sorenessLocation && activeAthlete.lastReadiness.sorenessLocation !== 'none' ? activeAthlete.lastReadiness.sorenessLocation : undefined}
              >
                {activeAthlete.lastReadiness.sorenessLocation &&
                activeAthlete.lastReadiness.sorenessLocation !== 'none'
                  ? activeAthlete.lastReadiness.sorenessLocation
                  : activeAthlete.lastReadiness.sorenessScore > 3
                  ? 'Desconforto geral'
                  : activeAthlete.lastReadiness.sorenessScore > 0
                  ? 'Desconforto leve'
                  : 'Sem dores'}
              </span>
            </div>

            <div className={`p-3.5 rounded-2xl border ${subtleCard}`}>
              <span className={`text-[11px] font-bold flex items-center gap-1 ${muted}`}>
                <Brain className="w-3.5 h-3.5 text-purple-500" /> Estresse / Fadiga
              </span>
              <p className="text-lg font-black tabular-nums mt-1">
                {activeAthlete.lastReadiness.stressScore}/10
              </p>
              <span className={`text-[11px] ${muted}`}>
                {activeAthlete.lastReadiness.stressScore <= 3
                  ? 'Leve / Tranquilo'
                  : activeAthlete.lastReadiness.stressScore <= 6
                  ? 'Moderado'
                  : 'Elevado'}
              </span>
            </div>

            <div className={`p-3.5 rounded-2xl border ${subtleCard}`}>
              <span className={`text-[11px] font-bold flex items-center gap-1 ${muted}`}>
                <Smile className="w-3.5 h-3.5 text-teal-500" /> Motivação
              </span>
              <p className="text-lg font-black tabular-nums mt-1">
                {activeAthlete.lastReadiness.moodScore}/10
              </p>
              <span className="text-[11px] font-semibold text-teal-600 dark:text-teal-400">
                {activeAthlete.lastReadiness.moodScore >= 8
                  ? 'Foco alto'
                  : activeAthlete.lastReadiness.moodScore >= 5
                  ? 'Disposto'
                  : 'Desanimado'}
              </span>
            </div>

            <div className={`p-3.5 rounded-2xl border ${subtleCard}`}>
              <span className={`text-[11px] font-bold flex items-center gap-1 ${muted}`}>
                <Droplets className="w-3.5 h-3.5 text-cyan-500" /> Hidratação
              </span>
              <p className="text-lg font-black tabular-nums mt-1">
                {activeAthlete.lastReadiness.hydrationScore !== undefined
                  ? `${activeAthlete.lastReadiness.hydrationScore}/10`
                  : '--'}
              </p>
              <span className={`text-[11px] ${muted}`}>
                {activeAthlete.lastReadiness.hydrationScore === undefined
                  ? 'Não informado'
                  : activeAthlete.lastReadiness.hydrationScore >= 8
                  ? 'Bem hidratado'
                  : 'Atenção hídrica'}
              </span>
            </div>

            <div className={`p-3.5 rounded-2xl border ${subtleCard}`}>
              <span className={`text-[11px] font-bold flex items-center gap-1 ${muted}`}>
                <Heart className="w-3.5 h-3.5 text-rose-500" /> FC Repouso
              </span>
              <p className="text-lg font-black tabular-nums mt-1">
                {activeAthlete.lastReadiness.restingHeartRate
                  ? `${activeAthlete.lastReadiness.restingHeartRate} bpm`
                  : '--'}
              </p>
              <span className={`text-[11px] tabular-nums ${muted}`}>
                {unifiedReadiness.restingHr.baselineAvg
                  ? `Média: ${unifiedReadiness.restingHr.baselineAvg} bpm`
                  : 'Não informado'}
              </span>
            </div>
          </div>

          {activeAthlete.gender === 'female' && (
            <MenstrualReadinessSummary
              value={activeAthlete.lastReadiness || {}}
              date={activeAthlete.lastReadiness?.date}
              showEmpty
            />
          )}
        </section>
      )}

      {/* Seção de Evolução de Carga e Prontidão */}
      {activeAthlete && (
        <section className={`p-6 rounded-3xl border shadow-sm space-y-5 ${surface}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black tracking-tight flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-500" /> Evolução de Carga e Prontidão
              </h2>
              <p className={`text-xs mt-0.5 ${muted}`}>
                Estado atual: <strong className={isLight ? 'text-slate-900' : 'text-white'}>{thermometerInfo.title}</strong> · {acwrData.formatted !== '--' ? `Equilíbrio ${acwrData.formatted} (${acwrData.label.split(' (')[0]})` : 'Construindo base inicial'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAdvancedPhysiology((prev) => !prev)}
              className={`min-h-[44px] px-4 py-2 rounded-xl border font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isLight
                  ? 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  : 'border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {showAdvancedPhysiology ? (
                <>
                  Ocultar detalhes <ChevronUp className="w-4 h-4" />
                </>
              ) : (
                <>
                  Ver evolução de carga <ChevronDown className="w-4 h-4" />
                </>
              )}
            </button>
          </div>

          {showAdvancedPhysiology && (
            <div className="space-y-6 pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className={`p-4 rounded-2xl border ${subtleCard}`}>
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-xs font-bold text-sky-600 dark:text-sky-400">Condicionamento (Base)</span>
                      <h3 className="text-2xl font-black tabular-nums mt-1">
                        {currentStress ? Math.round(currentStress.ctl) : '0'} <span className="text-xs font-semibold">pts</span>
                      </h3>
                    </div>
                    <TrendingUp className="w-4 h-4 text-sky-500" />
                  </div>
                  <p className={`text-xs mt-2 leading-snug ${muted}`}>
                    Base aeróbia acumulada nos últimos 42 dias (CTL).
                  </p>
                </div>

                <div className={`p-4 rounded-2xl border ${subtleCard}`}>
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-xs font-bold text-orange-600 dark:text-orange-400">Esforço da Semana</span>
                      <h3 className="text-2xl font-black tabular-nums mt-1">
                        {currentStress ? Math.round(currentStress.atl) : '0'} <span className="text-xs font-semibold">pts</span>
                      </h3>
                    </div>
                    <Flame className="w-4 h-4 text-orange-500" />
                  </div>
                  <p className={`text-xs mt-2 leading-snug ${muted}`}>
                    Peso dos treinos dos últimos 7 dias (ATL).
                  </p>
                </div>

                <div className={`p-4 rounded-2xl border ${subtleCard}`}>
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">Estado do Corpo</span>
                      <h3 className="text-lg font-black mt-1 leading-tight">
                        {thermometerInfo.shortLabel}
                      </h3>
                    </div>
                    <Zap className="w-4 h-4 text-emerald-500" />
                  </div>
                  <p className={`text-xs mt-2 leading-snug ${muted}`}>
                    {thermometerInfo.desc}
                  </p>
                </div>

                <div className={`p-4 rounded-2xl border ${subtleCard}`}>
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-xs font-bold text-amber-600 dark:text-amber-400">Ritmo de Evolução</span>
                      <h3 className="text-2xl font-black tabular-nums mt-1">
                        {acwrData.formatted} <span className="text-xs font-semibold">×</span>
                      </h3>
                    </div>
                    <ShieldCheck className="w-4 h-4 text-amber-500" />
                  </div>
                  <p className={`text-xs mt-2 leading-snug ${muted}`}>
                    <strong>{acwrData.label}:</strong> {acwrData.desc}
                  </p>
                </div>
              </div>

              {/* Confronto de Coerência */}
              {readinessConfrontation && (
                <div className={`p-5 rounded-2xl border space-y-2 ${subtleCard}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black flex items-center gap-2">
                      {readinessConfrontation.status === 'success' ? (
                        <CheckCircle className="w-4 h-4 text-emerald-500" />
                      ) : readinessConfrontation.status === 'alert' ? (
                        <AlertTriangle className="w-4 h-4 text-rose-500" />
                      ) : (
                        <Info className="w-4 h-4 text-amber-500" />
                      )}
                      {readinessConfrontation.title}
                    </h3>
                    <span className={`text-xs font-semibold ${muted}`}>Fisiologia vs Percepção</span>
                  </div>
                  <p className={`text-xs leading-relaxed ${muted}`}>{readinessConfrontation.analysis}</p>
                  <p className="text-xs font-bold leading-relaxed pt-1">{readinessConfrontation.recommendation}</p>
                </div>
              )}

              {/* Gráfico de Evolução Simplificado (Base vs Esforço + Faixa Segura) */}
              <div className={`border rounded-2xl p-4 sm:p-5 space-y-4 ${subtleCard}`}>
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                  <div>
                    <h3 className="text-sm font-black">Evolução Gráfica de Carga e Prontidão</h3>
                    <p className={`text-xs mt-0.5 ${muted}`}>
                      {activeEvolutionChartTab === 'stress'
                        ? stressChartMode === 'simple'
                          ? 'Compare o Condicionamento (azul) com o Esforço da Semana (laranja) dentro da Zona Segura (verde)'
                          : 'Modo Técnico: Condicionamento (CTL), Fadiga (ATL) e Frescor (TSB)'
                        : 'Histórico diário de Prontidão (0–100%) e Motivação'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className={`flex items-center gap-1 p-1 rounded-xl border ${
                      isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-700'
                    }`}>
                      <button
                        type="button"
                        onClick={() => setActiveEvolutionChartTab('stress')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          activeEvolutionChartTab === 'stress'
                            ? 'bg-emerald-600 text-white'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Evolução da Carga
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveEvolutionChartTab('readiness')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          activeEvolutionChartTab === 'readiness'
                            ? 'bg-emerald-600 text-white'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Histórico de Prontidão
                      </button>
                    </div>

                    {activeEvolutionChartTab === 'stress' && (
                      <button
                        type="button"
                        onClick={() => setStressChartMode((prev) => (prev === 'simple' ? 'technical' : 'simple'))}
                        className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                          stressChartMode === 'technical'
                            ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : isLight
                            ? 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                        }`}
                      >
                        {stressChartMode === 'simple' ? 'Modo Técnico (CTL/ATL/TSB)' : 'Voltar para Visão Simples'}
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ height: 290, width: '100%', minWidth: 0 }}>
                  {activeEvolutionChartTab === 'stress' ? (
                    stressChartMode === 'simple' ? (
                      simplifiedLoadTimeline.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                          <ComposedChart data={simplifiedLoadTimeline} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isLight ? '#cbd5e1' : '#334155'} />
                            <XAxis
                              dataKey="dateStr"
                              axisLine={false}
                              tickLine={false}
                              minTickGap={22}
                              tick={{ fill: isLight ? '#334155' : '#e2e8f0', fontSize: 10, fontWeight: 700 }}
                            />
                            <YAxis
                              domain={[0, 'auto']}
                              axisLine={false}
                              tickLine={false}
                              tick={{ fill: isLight ? '#475569' : '#cbd5e1', fontSize: 10, fontWeight: 700 }}
                            />
                            <Tooltip
                              content={({ active, payload }) => {
                                if (!active || !payload?.length) return null;
                                const point = payload[0]?.payload as SimplifiedLoadPoint | undefined;
                                if (!point) return null;
                                const statusLabel =
                                  point.loadStatus === 'overload'
                                    ? 'Acima da zona segura (atenção)'
                                    : point.loadStatus === 'optimal'
                                    ? 'Dentro da zona segura'
                                    : point.loadStatus === 'recovery'
                                    ? 'Semana leve / recuperação'
                                    : 'Construindo base inicial';
                                const statusTone =
                                  point.loadStatus === 'overload'
                                    ? 'text-rose-500'
                                    : point.loadStatus === 'optimal'
                                    ? 'text-emerald-500'
                                    : point.loadStatus === 'recovery'
                                    ? 'text-sky-500'
                                    : 'text-slate-400';

                                return (
                                  <div
                                    className={`rounded-2xl border px-3.5 py-2.5 text-xs shadow-lg space-y-1 ${
                                      isLight
                                        ? 'bg-white border-slate-200 text-slate-900'
                                        : 'bg-slate-900 border-slate-700 text-slate-100'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-3">
                                      <span className="font-black">{point.dateStr}</span>
                                      {point.workoutType && (
                                        <span className={`text-[11px] font-bold ${muted}`}>{point.workoutType}</span>
                                      )}
                                    </div>
                                    <div className="font-bold text-blue-500">
                                      Condicionamento (Base): {Math.round(point.ctl)} pts
                                    </div>
                                    <div className="font-bold text-orange-500">
                                      Esforço da Semana: {Math.round(point.atl)} pts
                                    </div>
                                    <div className="font-semibold text-emerald-500">
                                      Zona Segura: {Math.round(point.safeRange[0])}–{Math.round(point.safeRange[1])} pts
                                    </div>
                                    <div className={`pt-0.5 text-[11px] font-black ${statusTone}`}>{statusLabel}</div>
                                  </div>
                                );
                              }}
                            />
                            <Area
                              type="monotone"
                              dataKey="safeRange"
                              name="Zona Segura de Evolução"
                              stroke="none"
                              fill="#10b981"
                              fillOpacity={isLight ? 0.16 : 0.2}
                              activeDot={false}
                              isAnimationActive={false}
                            />
                            <Line
                              type="monotone"
                              dataKey="ctl"
                              name="Condicionamento (Base)"
                              stroke="#3b82f6"
                              strokeWidth={3}
                              dot={false}
                            />
                            <Line
                              type="monotone"
                              dataKey="atl"
                              name="Esforço da Semana"
                              stroke="#f97316"
                              strokeWidth={2.5}
                              dot={false}
                            />
                          </ComposedChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className={`h-full flex items-center justify-center text-xs ${muted}`}>
                          Registre treinos concluídos com PSE para mapear a evolução de carga.
                        </div>
                      )
                    ) : stressTimeline.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <AreaChart data={stressTimeline} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                          <defs>
                            <linearGradient id="colorCtl" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.22} />
                              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                            </linearGradient>
                            <linearGradient id="colorAtl" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#ef4444" stopOpacity={0.22} />
                              <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                            </linearGradient>
                            <linearGradient id="colorTsb" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#10b981" stopOpacity={0.22} />
                              <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isLight ? '#cbd5e1' : '#334155'} />
                          <XAxis
                            dataKey="dateStr"
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: isLight ? '#334155' : '#e2e8f0', fontSize: 10, fontWeight: 700 }}
                          />
                          <YAxis
                            axisLine={false}
                            tickLine={false}
                            tick={{ fill: isLight ? '#475569' : '#cbd5e1', fontSize: 10, fontWeight: 700 }}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: isLight ? '#ffffff' : '#0f172a',
                              borderRadius: '14px',
                              border: isLight ? '1px solid #e2e8f0' : '1px solid #334155',
                              color: isLight ? '#0f172a' : '#f8fafc',
                              fontWeight: 700,
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: '11px', fontWeight: 700, marginTop: '8px' }} />
                          <ReferenceLine y={0} stroke={isLight ? '#94a3b8' : '#475569'} strokeWidth={1.5} />
                          <Area type="monotone" dataKey="ctl" name="Condicionamento (CTL)" stroke="#3b82f6" strokeWidth={2.5} fillOpacity={1} fill="url(#colorCtl)" />
                          <Area type="monotone" dataKey="atl" name="Fadiga (ATL)" stroke="#ef4444" strokeWidth={2} fillOpacity={1} fill="url(#colorAtl)" />
                          <Area type="monotone" dataKey="tsb" name="Frescor (TSB)" stroke="#10b981" strokeWidth={2} fillOpacity={0.15} fill="url(#colorTsb)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className={`h-full flex items-center justify-center text-xs ${muted}`}>
                        Registre treinos concluídos com PSE para mapear a curva de carga.
                      </div>
                    )
                  ) : readinessHistoryTimeline.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <AreaChart data={readinessHistoryTimeline} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                        <defs>
                          <linearGradient id="colorReadiness" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isLight ? '#cbd5e1' : '#334155'} />
                        <XAxis
                          dataKey="dateStr"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: isLight ? '#334155' : '#e2e8f0', fontSize: 10, fontWeight: 700 }}
                        />
                        <YAxis
                          domain={[0, 100]}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: isLight ? '#475569' : '#cbd5e1', fontSize: 10, fontWeight: 700 }}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: isLight ? '#ffffff' : '#0f172a',
                            borderRadius: '14px',
                            border: isLight ? '1px solid #e2e8f0' : '1px solid #334155',
                            color: isLight ? '#0f172a' : '#f8fafc',
                            fontWeight: 700,
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px', fontWeight: 700, marginTop: '8px' }} />
                        <ReferenceLine y={70} stroke="#10b981" strokeDasharray="3 3" />
                        <ReferenceLine y={40} stroke="#f59e0b" strokeDasharray="3 3" />
                        <Area type="monotone" dataKey="readinessScore" name="Prontidão (%)" stroke="#10b981" strokeWidth={2.5} fillOpacity={1} fill="url(#colorReadiness)" />
                        <Line type="monotone" dataKey="mood" name="Motivação (0-10)" stroke="#06b6d4" strokeWidth={2} dot={false} />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className={`h-full flex items-center justify-center text-xs ${muted}`}>
                      Nenhum check-in diário de prontidão preenchido ainda.
                    </div>
                  )}
                </div>

                {/* Legenda Intuitiva + Termômetro de Estado Atual (4 níveis) */}
                {activeEvolutionChartTab === 'stress' && (
                  <div className="space-y-4 pt-1">
                    {stressChartMode === 'simple' && simplifiedLoadTimeline.length > 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] font-bold">
                        <span className="flex items-center gap-1.5">
                          <span className="w-4 h-1 rounded-full bg-blue-500 inline-block" />
                          Condicionamento (Base)
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="w-4 h-1 rounded-full bg-orange-500 inline-block" />
                          Esforço da Semana
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="w-4 h-2.5 rounded-sm bg-emerald-500/25 border border-emerald-500/40 inline-block" />
                          Zona Segura de Evolução
                        </span>
                      </div>
                    )}

                    <div className={`p-3.5 sm:p-4 rounded-2xl border space-y-3 ${
                      isLight ? 'bg-white border-slate-200' : 'bg-slate-900/70 border-slate-800'
                    }`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-black">Termômetro de Carga Atual</span>
                        <span className={`text-[11px] font-bold ${muted}`}>{thermometerInfo.desc}</span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {[
                          {
                            key: 'rested' as const,
                            label: 'Descansado',
                            hint: 'Pronto p/ prova',
                            activeClass: isLight
                              ? 'bg-sky-50 border-sky-400 text-sky-900 ring-1 ring-sky-400/40'
                              : 'bg-sky-500/15 border-sky-400 text-sky-200 ring-1 ring-sky-400/30',
                            dotClass: 'bg-sky-500',
                          },
                          {
                            key: 'balanced' as const,
                            label: 'Equilibrado',
                            hint: 'Ritmo estável',
                            activeClass: isLight
                              ? 'bg-teal-50 border-teal-400 text-teal-900 ring-1 ring-teal-400/40'
                              : 'bg-teal-500/15 border-teal-400 text-teal-200 ring-1 ring-teal-400/30',
                            dotClass: 'bg-teal-500',
                          },
                          {
                            key: 'productive' as const,
                            label: 'Zona Produtiva',
                            hint: 'Evoluindo bem',
                            activeClass: isLight
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-1 ring-emerald-500/40'
                              : 'bg-emerald-500/15 border-emerald-400 text-emerald-200 ring-1 ring-emerald-400/30',
                            dotClass: 'bg-emerald-500',
                          },
                          {
                            key: 'overloaded' as const,
                            label: 'Carga Alta',
                            hint: 'Atenção / recuperar',
                            activeClass: isLight
                              ? 'bg-rose-50 border-rose-400 text-rose-900 ring-1 ring-rose-400/40'
                              : 'bg-rose-500/15 border-rose-400 text-rose-200 ring-1 ring-rose-400/30',
                            dotClass: 'bg-rose-500',
                          },
                        ].map((stage) => {
                          const isActive = thermometerInfo.key === stage.key;
                          return (
                            <div
                              key={stage.key}
                              className={`p-2.5 rounded-xl border transition-all ${
                                isActive
                                  ? stage.activeClass
                                  : isLight
                                  ? 'bg-slate-50 border-slate-200/80 text-slate-400 opacity-70'
                                  : 'bg-slate-950/50 border-slate-800 text-slate-500 opacity-70'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="flex items-center gap-1.5 text-[11px] font-black">
                                  <span className={`w-2 h-2 rounded-full ${isActive ? stage.dotClass : 'bg-slate-400/50'}`} />
                                  {stage.label}
                                </span>
                                {isActive && (
                                  <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/10 dark:bg-white/10">
                                    Atual
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] font-semibold mt-1">{stage.hint}</p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Controle de Volume (Semanal, Mensal, Anual) + Feed Enriquecido */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 min-w-0">
          {activeAthlete && (
            <VolumeControlPanel
              athlete={activeAthlete}
              plan={athletePlan}
              today={today}
              isLight={isLight}
              onOpenAnnualReport={(year) => {
                setAnnualReportYear(year);
                setShowAnnualReportModal(true);
              }}
            />
          )}
        </div>

        <div>
          <div className={`rounded-3xl p-6 border shadow-sm flex flex-col h-full ${surface}`}>
            <div className="flex justify-between items-center mb-5">
              <h3 className="font-black flex items-center gap-2 tracking-tight text-base">
                <MessageSquare className="text-emerald-500 w-5 h-5" /> Treinos Recentes
              </h3>
              {userRole === 'coach' && selectedAthleteId && (
                <button
                  type="button"
                  onClick={() => setSelectedAthleteId(null)}
                  className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Ver todos
                </button>
              )}
            </div>

            <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1 custom-scrollbar">
              {allActivities.length > 0 ? (
                allActivities
                  .slice(-8)
                  .reverse()
                  .map((f, i) => {
                    const itemKey = `${f.athleteId}:${f.activityId}:${f.date}:${i}`;
                    const isReplying = replyTargetKey === itemKey;
                    const reactions = ['👏', '🔥', '💪', '🎯'];

                    return (
                      <div key={itemKey} className={`p-4 rounded-2xl border space-y-2 ${subtleCard}`}>
                        <div className="flex justify-between items-start gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-black truncate">
                              {f.type}
                              {userRole === 'coach' && !selectedAthleteId ? ` · ${f.athleteName}` : ''}
                            </p>
                            <p className={`text-[11px] mt-0.5 tabular-nums ${muted}`}>
                              {formatShortDateBr(f.date)}
                              {f.distanceKm > 0 ? ` · ${f.distanceKm.toFixed(1)} km` : ''}
                              {f.durationLabel ? ` · ${f.durationLabel}` : ''}
                              {f.paceStr ? ` · ${f.paceStr}/km` : ''}
                            </p>
                          </div>
                          {f.rpe !== null && (
                            <span className="text-[11px] font-black tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                              PSE {f.rpe}
                            </span>
                          )}
                        </div>

                        {f.feedback && (
                          <p className={`text-xs pt-2 border-t border-slate-200/70 dark:border-slate-800 leading-snug ${muted}`}>
                            “{f.feedback}”
                          </p>
                        )}

                        {(f.coachFeedback || f.coachReaction) && !isReplying && (
                          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs space-y-0.5">
                            <div className="flex items-center justify-between gap-2 font-bold text-emerald-700 dark:text-emerald-300">
                              <span>Treinador</span>
                              {f.coachReaction && <span>{f.coachReaction}</span>}
                            </div>
                            {f.coachFeedback && (
                              <p className={isLight ? 'text-slate-800' : 'text-slate-100'}>{f.coachFeedback}</p>
                            )}
                          </div>
                        )}

                        {userRole === 'coach' && (
                          isReplying ? (
                            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
                              <div className="flex items-center gap-1.5">
                                {reactions.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => setReplyReaction((prev) => (prev === emoji ? '' : emoji))}
                                    className={`min-h-[44px] min-w-[44px] rounded-xl border text-base transition-colors cursor-pointer ${
                                      replyReaction === emoji
                                        ? 'bg-emerald-500/20 border-emerald-500'
                                        : isLight
                                        ? 'bg-white border-slate-200 hover:bg-slate-100'
                                        : 'bg-slate-900 border-slate-700 hover:bg-slate-800'
                                    }`}
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                              <textarea
                                value={replyText}
                                onChange={(e) => setReplyText(e.target.value)}
                                placeholder="Comentário curto para o aluno..."
                                maxLength={600}
                                className="pro-input w-full min-h-[70px] text-xs"
                              />
                              {replyError && <p className="text-[11px] text-red-500 font-semibold">{replyError}</p>}
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={isSavingReply}
                                  onClick={() => {
                                    setReplyTargetKey(null);
                                    setReplyError('');
                                  }}
                                  className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${muted}`}
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingReply}
                                  onClick={async () => {
                                    setIsSavingReply(true);
                                    setReplyError('');
                                    try {
                                      await saveCoachWorkoutFeedback({
                                        athleteId: f.athleteId,
                                        isFreeRun: f.isFreeRun,
                                        freeRunId: f.freeRunId,
                                        weekIndex: f.weekIndex,
                                        dayIndex: f.dayIndex,
                                        coachFeedback: replyText,
                                        coachReaction: replyReaction,
                                      });
                                      setReplyTargetKey(null);
                                    } catch (err: any) {
                                      setReplyError(err?.message || 'Erro ao enviar comentário.');
                                    } finally {
                                      setIsSavingReply(false);
                                    }
                                  }}
                                  className="min-h-[44px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                                >
                                  {isSavingReply ? 'Enviando...' : 'Enviar'}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTargetKey(itemKey);
                                setReplyText(f.coachFeedback || '');
                                setReplyReaction(f.coachReaction || '');
                                setReplyError('');
                              }}
                              className="min-h-[44px] px-3 py-1.5 rounded-xl border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-500/10 transition-colors cursor-pointer"
                            >
                              {f.coachFeedback || f.coachReaction ? 'Editar resposta' : 'Responder aluno'}
                            </button>
                          )
                        )}
                      </div>
                    );
                  })
              ) : (
                <p className={`text-xs text-center py-10 ${muted}`}>
                  Nenhuma sessão concluída registrada ainda.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {activeAthlete && (
        <MonthlyReportModal
          isOpen={showReportModal}
          onClose={() => setShowReportModal(false)}
          athlete={activeAthlete}
          plan={athletePlan}
          today={today}
          isLight={isLight}
        />
      )}

      {activeAthlete && (
        <AnnualReportModal
          isOpen={showAnnualReportModal}
          onClose={() => setShowAnnualReportModal(false)}
          athlete={activeAthlete}
          plan={athletePlan}
          today={today}
          isLight={isLight}
          initialYear={annualReportYear}
        />
      )}
    </div>
  );
}
