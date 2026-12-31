import type {RouteData} from '../utils/gpsUtils';
import type {TrainingWeek} from '../types';
import {selectPortalSchedule} from '../utils/portalSchedule';
import {PortalScheduleStatus} from '../components/PortalScheduleStatus';
import { AthleteBirthdayBanner } from '../components/AthleteBirthdayBanner';
import { formatDistance, formatDistanceInput } from '../utils/formatDistance';
import { RunRouteDetails } from '../components/RunRouteDetails';
import { activityDistance, freeRunsInWeek, getActivityWeeks, getTrainingActivities, weekStart } from '../utils/trainingActivities';
import { ModalityVolumeStrip } from '../components/ModalityVolumeBreakdown';
import { computeCycleModalityVolumes, computeWeekModalityVolumes, getModalitySummaryItems } from '../utils/sportModality';
import { findWorkoutSlotForDate, resolveWeekCalendarStart, resolveWorkoutDate } from '../utils/planSchedule';
import {MenstrualReadinessFields,MenstrualReadinessSummary} from '../components/MenstrualReadiness';
import {normalizeMenstrualReadiness,type MenstrualReadiness,type MenstrualPhase} from '../utils/menstrualReadiness';
import { computeConsistencyGoals } from '../utils/athleteInsights';
import { AthleteRescheduleError, ATHLETE_RESCHEDULE_RPC_SQL } from '../utils/athleteReschedule';
import { ReadinessPainSelector } from '../components/ReadinessPainSelector';
import {
  formatPainSummary,
  formatPainTypeLabel,
  parseLegacySorenessLocation,
  type PainRegionId,
  type PainType,
} from '../utils/painBodyMap';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../contexts/AppContext';
import { calculatePaces } from '../utils/calculations';
import { exportToImage } from '../utils/exporter';
import { getAppNow, formatWeekDateRange, getWorkoutDate, formatWorkoutDateShort, getLocalDateString, getTodayDateString, parseDateString, getWorkoutDateString, getWorkoutIndicesFromDate } from '../utils/time';
import { 
  AlertCircle, 
  CheckCircle, 
  Circle, 
  Trophy, 
  X, 
  Activity,
  Archive,
  Image as ImageIcon,
  Download,
  MessageSquare,
  Loader2,
  Check,
  TrendingUp,
  Sparkles,
  Zap,
  Flag,
  Play,
  PlayCircle,
  Dumbbell,
  MapPin,
  Navigation,
  Compass,
  FileCode2,
  Timer,
  Camera,
  Share2,
  Plus,
  Trash,
  Upload,
  Shield,
  Moon,
  Brain,
  Flame,
  Smile,
  Calendar,
  HeartPulse,
  ChevronDown,
  BatteryCharging,
  Info,
  Footprints,
  ShieldCheck,
  RotateCcw,
  Watch,
  ArrowUpFromLine,
  ExternalLink,
  Unlink
} from 'lucide-react';
import { WorkoutType, UserAchievement, Exercise } from '../types';
import { PrintLayout } from '../components/PrintLayout';
import { AIPerformanceHub } from '../components/AIPerformanceHub';
import { FreeRunPanel } from '../components/FreeRunPanel';
import { GpsWorkoutTracker } from '../components/GpsWorkoutTracker';
import { ShoesManagerPanel } from '../components/ShoesManagerPanel';
import { ShoeSelectorField } from '../components/ShoeSelectorField';
import { calculateShoeStats, formatShoeLabel, getWorkoutShoeId, getWorkoutShoeName, isRunningShoeWorkout, suggestShoeForWorkout } from '../utils/shoeUtils';
import { formatWorkoutSaveErrorMessage } from '../utils/planWorkoutSave';
import { WorkoutMap } from '../components/WorkoutMap';
import { WorkoutTelemetryCharts } from '../components/WorkoutTelemetryCharts';
import { WorkoutWeatherField } from '../components/WorkoutWeatherField';
import { WorkoutWeatherBadge } from '../components/WorkoutWeatherBadge';
import { extractFirstCoordinate, hasWorkoutWeather, normalizeWorkoutWeather, type WorkoutWeather } from '../utils/workoutWeather';
import {
  decodePolyline,
  formatPace,
  encodePolyline,
  hasRecordedGpsRoute,
  ActiveWorkoutBackup,
  getActiveWorkoutBackup,
  clearActiveWorkoutBackup,
  convertBackupToRouteData,
  formatDuration,
  getUnsavedRouteBackup,
  clearUnsavedRouteBackup,
  saveUnsavedRouteBackup
} from '../utils/gpsUtils';
import { formatStructuredWorkoutSummary, parseWorkoutTextToStructure } from '../utils/workoutParser';
import { resolveIntervalMetricsForWorkout } from '../utils/intervalMetrics';
import { IntervalMetricsTriggerCard } from '../components/IntervalMetricsModal';
import { WorkoutShareModal, WorkoutShareData } from '../components/WorkoutShareModal';
import { StravaSyncModal } from '../components/StravaSyncModal';
import { GarminWeekExportModal } from '../components/GarminWeekExportModal';
import { exportWorkoutToStrava } from '../services/stravaService';
import { buildGpxDocument, buildTcxDocument, downloadWorkoutFile, parseDurationTextToSeconds } from '../utils/workoutExport';
import { normalizeGpsPoints, requestCurrentAthletePosition } from '../utils/socialCardUtils';
import { motion, AnimatePresence } from 'framer-motion';
import { getProgressToNextLevel } from '../services/gamificationService';
import { 
  BarChart, 
  Bar, 
  Cell,
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip,
  ResponsiveContainer,
  LabelList,
  AreaChart,
  Area,
  LineChart,
  Line
} from 'recharts';

const TimerComponent: React.FC = () => {
  const [seconds, setSeconds] = useState(0);
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    let interval: any = null;
    if (isActive) {
      interval = setInterval(() => {
        setSeconds(s => s + 1);
      }, 1000);
    } else if (!isActive && seconds !== 0) {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [isActive, seconds]);

  const formatTime = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="flex items-center gap-3 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-100">
      <span className="text-sm font-black text-emerald-700 font-mono tracking-tighter">{formatTime(seconds)}</span>
      <button 
        onClick={() => setIsActive(!isActive)}
        className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${isActive ? 'bg-amber-100 text-amber-600' : 'bg-emerald-600 text-white'}`}
      >
        {isActive ? <span className="text-[8px] font-black">PAUSA</span> : <Play className="w-3 h-3 fill-current" />}
      </button>
      {seconds > 0 && (
        <button onClick={() => {setSeconds(0); setIsActive(false);}} className="text-[8px] font-black text-slate-400 uppercase">Reset</button>
      )}
    </div>
  );
};

const formatSecondsToTimeString = (secs: number): string => {
  if (isNaN(secs) || secs <= 0) return '';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.round(secs % 60);
  if (h > 0) {
    return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  }
  return `${m}:${s < 10 ? '0' : ''}${s}`;
};

const calculatePace = (distanceStr: string, durationStr: string): string => {
  const distance = parseFloat(String(distanceStr).replace(',', '.'));
  if (isNaN(distance) || distance <= 0) return '--:--';
  
  let seconds = 0;
  const parts = String(durationStr).trim().split(':').map(Number);
  if (parts.some(isNaN) || parts.length === 0) return '--:--';
  
  if (parts.length === 1) {
    // just minutes
    seconds = parts[0] * 60;
  } else if (parts.length === 2) {
    // MM:SS
    seconds = parts[0] * 60 + parts[1];
  } else if (parts.length === 3) {
    // HH:MM:SS
    seconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
  } else {
    return '--:--';
  }
  
  if (seconds <= 0) return '--:--';
  
  return formatPace(seconds, distance);
};

const parseDurationStringToSeconds = (durationStr: string): number => {
  const parts = String(durationStr).trim().split(':').map(Number);
  if (parts.some(isNaN) || parts.length === 0) return 0;
  if (parts.length === 1) return parts[0] * 60;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
};

const shareScheduledRoute=(route?:TrainingWeek['workouts'][number]['gpsRoute']):RouteData|undefined=>hasRecordedGpsRoute(route)?{...route,polyline:route.polyline||'',points:route.points||[]} as RouteData:undefined;

const AthletePortal: React.FC = () => {
  const { athletes, selectedAthleteId, athletePlans, saveFreeRun, unlinkWorkoutExecution, rescheduleWorkout, updateWorkoutStatus, saveCoachWorkoutFeedback, addNotification, updateAthleteReadiness, updateAthlete, addUserGoal, theme, userRole, isLoading, planLoadError, refreshData } = useApp();
  const isLight = theme === 'light';
  const [calendarToday,setCalendarToday]=useState(getTodayDateString);
  useEffect(()=>{const update=()=>setCalendarToday(getTodayDateString());const timer=setInterval(update,60000);window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);return()=>{clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);};},[]);
  const navigate = useNavigate();
  const activeAthlete = athletes.find(a => a.id === selectedAthleteId);
  
  const portalRoot = document.getElementById('printable-portal');
  const diasSemanaFull = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"];
  
  const [selectedWorkout, setSelectedWorkout] = useState<{
    weekIndex: number;
    dayIndex: number;
    data: any;
  } | null>(null);

  const [shareWorkoutData, setShareWorkoutData] = useState<WorkoutShareData | null>(null);
  const [feedbackText, setFeedbackText] = useState('');
  const [rpeValue, setRpeValue] = useState<number>(0);
  const [actualDistanceValue, setActualDistanceValue] = useState<string>('');
  const [distanceEdited,setDistanceEdited]=useState(false);
  const [actualDurationValue, setActualDurationValue] = useState<string>('');
  const [actualHeartRateValue, setActualHeartRateValue] = useState<string>('');
  const [currentGpsRoute, setCurrentGpsRoute] = useState<any>(null);
  const [showGpsTracker, setShowGpsTracker] = useState(false);
  const [autoResumeGpsBackup, setAutoResumeGpsBackup] = useState(false);
  const loadEffectiveBackup = (): ActiveWorkoutBackup | null => {
    const active = getActiveWorkoutBackup();
    if (active && active.weekIndex !== -1) return active;
    const unsaved = getUnsavedRouteBackup();
    if (unsaved && unsaved.routeData && unsaved.workoutContext?.weekIndex !== -1) {
      const rd = unsaved.routeData;
      const pts = (rd.points && rd.points.length > 0)
        ? rd.points
        : (rd.polyline ? decodePolyline(rd.polyline) : []);
      return {
        distanceKm: rd.totalDistanceKm || 0,
        durationSeconds: rd.totalDurationSeconds || 0,
        currentPace: rd.avgPace || '00:00',
        gpsPoints: pts,
        savedAt: unsaved.savedAt,
        workoutType: 'Corrida Finalizada',
        weekIndex: unsaved.workoutContext?.weekIndex,
        dayIndex: unsaved.workoutContext?.dayIndex,
        elevationGainMeters: rd.elevationGainMeters,
        currentCalories: rd.calories,
        currentCadence: rd.avgCadence || 0,
        maxCadence: rd.maxCadence || 0,
        heartRateAverage: rd.avgHeartRate,
        kmSplits: rd.kmSplits,
        telemetrySamples: rd.telemetrySamples,
        completedSteps: rd.completedSteps
      } as ActiveWorkoutBackup;
    }
    return null;
  };

  const [activeBackup, setActiveBackup] = useState<ActiveWorkoutBackup | null>(() => loadEffectiveBackup());

  useEffect(() => {
    setActiveBackup(loadEffectiveBackup());
  }, [showGpsTracker, selectedWorkout]);

  useEffect(() => {
    // Sincroniza silenciosamente a localização GPS real do dispositivo do atleta
    void requestCurrentAthletePosition();
  }, []);
  const [localSteps, setLocalSteps] = useState<any[]>([]);
  const [editWorkoutType, setEditWorkoutType] = useState<string>('');
  const [editCustomDescription, setEditCustomDescription] = useState<string>('');
  const [selectedShoeId, setSelectedShoeId] = useState<string>('');
  const [workoutWeather, setWorkoutWeather] = useState<WorkoutWeather | undefined>(undefined);
  const [workoutSaveError, setWorkoutSaveError] = useState<string>('');
  const [coachReplyText, setCoachReplyText] = useState<string>('');
  const [coachReplyReaction, setCoachReplyReaction] = useState<string>('');
  const [isSavingCoachReply, setIsSavingCoachReply] = useState<boolean>(false);
  const [coachReplyError, setCoachReplyError] = useState<string>('');
  const [showStravaModal, setShowStravaModal] = useState<boolean>(false);
  const [showGarminWeekModal, setShowGarminWeekModal] = useState<boolean>(false);
  const [isExportingWorkoutToStrava, setIsExportingWorkoutToStrava] = useState<boolean>(false);
  const [confirmingStravaUnlink, setConfirmingStravaUnlink] = useState<boolean>(false);
  const [isUnlinkingStrava, setIsUnlinkingStrava] = useState<boolean>(false);
  const [workoutStravaError, setWorkoutStravaError] = useState<string>('');
  const [workoutStravaSuccess, setWorkoutStravaSuccess] = useState<string>('');

  // Reagendamento / Alteração de Data pelo Atleta
  const [athleteRescheduling, setAthleteRescheduling] = useState<{
    weekIndex: number;
    dayIndex: number;
    workout: any;
  } | null>(null);
  const [athleteRescheduleDate, setAthleteRescheduleDate] = useState<string>('');
  const [athleteRescheduleWeek, setAthleteRescheduleWeek] = useState<number>(0);
  const [athleteRescheduleDay, setAthleteRescheduleDay] = useState<number>(0);
  const [isReschedulingSaving, setIsReschedulingSaving] = useState(false);
  const [athleteRescheduleError, setAthleteRescheduleError] = useState<string>('');
  const [athleteRescheduleNeedsSetup, setAthleteRescheduleNeedsSetup] = useState(false);
  const [athleteRescheduleSqlCopied, setAthleteRescheduleSqlCopied] = useState(false);
  
  // Scientific Daily Readiness States
  const [sleepValue, setSleepValue] = useState<number>(4);
  const [stressValue, setStressValue] = useState<number>(2);
  const [sorenessValue, setSorenessValue] = useState<number>(2);
  const [moodValue, setMoodValue] = useState<number>(4);
  const [menstrualPhaseValue, setMenstrualPhaseValue] = useState<MenstrualPhase>('none');

  // Standalone Daily Readiness Panel States (Pre-Workout Evaluation)
  const [portalSleepHours, setPortalSleepHours] = useState<number>(7.5); // Horas de Sono
  const [portalBedTime, setPortalBedTime] = useState<string>('22:30'); // Horário que foi dormir
  const [portalWakeTime, setPortalWakeTime] = useState<string>('06:30'); // Horário que acordou
  const [portalSleep, setPortalSleep] = useState<number>(8); // Qualidade do Sono (0 a 10)
  const [portalStress, setPortalStress] = useState<number>(2); // Estresse Mental (0 a 10)
  const [portalSoreness, setPortalSoreness] = useState<number>(2); // Dor Muscular (0 a 10)
  const [portalSorenessType, setPortalSorenessType] = useState<PainType>('doms'); // DOMS vs Sintoma / Alerta
  const [portalSorenessRegions, setPortalSorenessRegions] = useState<PainRegionId[]>([]);
  const [portalSorenessLocation, setPortalSorenessLocation] = useState<string>('none'); // Localização legada/texto da dor
  const [portalHydration, setPortalHydration] = useState<number>(8); // Nível de Hidratação (0 a 10)
  const [portalRestingHR, setPortalRestingHR] = useState<string>(''); // FC Repouso matinal (bpm)
  const [portalMood, setPortalMood] = useState<number>(8); // Humor para Treino (0 a 10)
  const [portalIsSubmitting, setPortalIsSubmitting] = useState(false);
  const [portalSaveError,setPortalSaveError]=useState('');
  const [portalCycle,setPortalCycle]=useState<MenstrualReadiness>({});
  const [showPortalForm, setShowPortalForm] = useState(false);
  const [showHistoryInModal, setShowHistoryInModal] = useState(false);
  const [portalDate, setPortalDate] = useState<string>(getTodayDateString());
  const [readinessChartTab, setReadinessChartTab] = useState<'readiness' | 'multi'>('readiness');

  // Post-Workout Completion Prompt & Photo Capture States
  const [completedWorkoutPrompt, setCompletedWorkoutPrompt] = useState<{
    workout: any;
    distanceKm: number;
    durationSeconds: number;
    avgPace: string;
    route?: any;
    workoutType?: string;
    rpe?: number;
  } | null>(null);

  const completionCameraInputRef = useRef<HTMLInputElement>(null);
  const completionGalleryInputRef = useRef<HTMLInputElement>(null);

  const resolveStructuredWorkoutForShare = (workout: any) => {
    if (workout?.structuredWorkout && workout.structuredWorkout.steps && workout.structuredWorkout.steps.length > 0) {
      return workout.structuredWorkout;
    }
    if (workout?.customDescription) {
      const parsed = parseWorkoutTextToStructure(workout.customDescription, workout.type, paces);
      if (parsed && parsed.steps && parsed.steps.length > 0) {
        return parsed;
      }
    }
    return undefined;
  };

  const handleCompletionPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !completedWorkoutPrompt) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const photoUrl = event.target?.result as string;
      setShareWorkoutData({
        title: completedWorkoutPrompt.workout.customDescription?.slice(0, 45) || `${completedWorkoutPrompt.workout.type || 'Treino'}`,
        athleteName: activeAthlete?.name,
        date: completedWorkoutPrompt.workout.date || new Date().toLocaleDateString('pt-BR'),
        distanceKm: completedWorkoutPrompt.distanceKm,
        durationSeconds: completedWorkoutPrompt.durationSeconds,
        avgPace: completedWorkoutPrompt.avgPace,
        elevationGainMeters: completedWorkoutPrompt.route?.elevationGainMeters,
        avgHeartRate: completedWorkoutPrompt.route?.avgHeartRate,
        route: completedWorkoutPrompt.route,
        workoutType: completedWorkoutPrompt.workout.type,
        workoutDescription: completedWorkoutPrompt.workout.customDescription || completedWorkoutPrompt.workout.description,
        initialPhotoUrl: photoUrl,
        rpe: completedWorkoutPrompt.rpe,
        exercisesCount: completedWorkoutPrompt.workout.exercises?.length || 0,
        structuredWorkout: resolveStructuredWorkoutForShare(completedWorkoutPrompt.workout),
        completedSteps: completedWorkoutPrompt.route?.completedSteps || completedWorkoutPrompt.workout.gpsRoute?.completedSteps || completedWorkoutPrompt.workout.route?.completedSteps
      });
      setCompletedWorkoutPrompt(null);
    };
    reader.readAsDataURL(file);
  };

  const [isSaving, setIsSaving] = useState(false);
  const [activePortalTab, setActivePortalTab] = useState<'current' | 'history' | 'shoes'>('current');
  const [expandedArchivedId, setExpandedArchivedId] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [newGoal, setNewGoal] = useState({ title: '', type: 'distance' as const, targetValue: 5, deadline: getTodayDateString() });
  const [selectedAchievement, setSelectedAchievement] = useState<UserAchievement | null>(null);
  const [localExercises, setLocalExercises] = useState<Exercise[]>([]);
  const [selectedDayPerWeek, setSelectedDayPerWeek] = useState<Record<number, number>>({});

  const handleDownloadWorkoutImage = async () => {
    if (exportLoading || !activeAthlete) return;
    setExportLoading(true);
    try {
      await new Promise(resolve => setTimeout(resolve, 300));
      const filename = `Treino_${activeAthlete.name.replace(/\s+/g, '_')}`;
      await exportToImage('print-layout-root', filename);
    } catch (err: any) {
      console.error("Erro no download da imagem:", err);
    } finally {
      setExportLoading(false);
    }
  };

  const handleAddGoal = async () => {
    if (!activeAthlete || !newGoal.title || !newGoal.targetValue) return;
    await addUserGoal(activeAthlete.id, newGoal);
    setShowGoalModal(false);
    setNewGoal({ title: '', type: 'distance' as const, targetValue: 5, deadline: getTodayDateString() });
    addNotification({
      title: 'Meta Definida!',
      message: `Você definiu um novo desafio: ${newGoal.title}. Boa sorte!`,
      type: 'info',
      category: 'plan',
      link: '/athlete-portal'
    } as any);
  };

  const calculateHoursDiff = (bedTime: string, wakeTime: string): number => {
    if (!bedTime || !wakeTime) return 8;
    const [bedH, bedM] = bedTime.split(':').map(Number);
    const [wakeH, wakeM] = wakeTime.split(':').map(Number);
    if (isNaN(bedH) || isNaN(bedM) || isNaN(wakeH) || isNaN(wakeM)) return 8;

    let diffMins = (wakeH * 60 + wakeM) - (bedH * 60 + bedM);
    if (diffMins < 0) {
      // Slept before midnight, woke up after midnight
      diffMins += 24 * 60;
    }
    const hours = diffMins / 60;
    return Math.round(hours * 10) / 10;
  };

  const handleBedTimeChange = (bed: string) => {
    setPortalBedTime(bed);
    const hours = calculateHoursDiff(bed, portalWakeTime);
    setPortalSleepHours(hours);
  };

  const handleWakeTimeChange = (wake: string) => {
    setPortalWakeTime(wake);
    const hours = calculateHoursDiff(portalBedTime, wake);
    setPortalSleepHours(hours);
  };

  const handlePresetTimes = (bed: string, wake: string) => {
    setPortalBedTime(bed);
    setPortalWakeTime(wake);
    const hours = calculateHoursDiff(bed, wake);
    setPortalSleepHours(hours);
  };

  useEffect(() => {
    if (!activeAthlete) return;
    const history = activeAthlete.readinessHistory || [];
    const existing = history.find(entry => entry.date === portalDate);
    setPortalCycle(existing ? normalizeMenstrualReadiness(existing) : {});
    if (existing) {
      const bed = existing.bedTime || '22:30';
      const wake = existing.wakeTime || '06:30';
      setPortalBedTime(bed);
      setPortalWakeTime(wake);
      setPortalSleepHours(existing.sleepHours !== undefined ? existing.sleepHours : calculateHoursDiff(bed, wake));
      setPortalSleep(existing.sleepScore !== undefined ? existing.sleepScore : 8);
      setPortalStress(existing.stressScore !== undefined ? existing.stressScore : 2);
      setPortalSoreness(existing.sorenessScore !== undefined ? existing.sorenessScore : 2);
      setPortalSorenessType(existing.sorenessType === 'symptom' ? 'symptom' : 'doms');
      const parsedRegions = parseLegacySorenessLocation(existing.sorenessLocation, existing.sorenessRegions);
      setPortalSorenessRegions(parsedRegions);
      setPortalSorenessLocation(parsedRegions.length === 0 && existing.sorenessLocation ? existing.sorenessLocation : 'none');
      setPortalHydration(existing.hydrationScore !== undefined ? existing.hydrationScore : 8);
      setPortalRestingHR(existing.restingHeartRate ? String(existing.restingHeartRate) : '');
      setPortalMood(existing.moodScore !== undefined ? existing.moodScore : 8);
    } else {
      // If no entry exists for this specific date, use defaults or last registered readiness
      const isToday = portalDate === getTodayDateString();
      const lastR = isToday ? activeAthlete.lastReadiness : undefined;
      const bed = lastR?.bedTime || '22:30';
      const wake = lastR?.wakeTime || '06:30';
      setPortalBedTime(bed);
      setPortalWakeTime(wake);
      setPortalSleepHours(lastR?.sleepHours !== undefined ? lastR.sleepHours : 8);
      setPortalSleep(lastR?.sleepScore !== undefined ? lastR.sleepScore : 8);
      setPortalStress(lastR?.stressScore !== undefined ? lastR.stressScore : 2);
      setPortalSoreness(lastR?.sorenessScore !== undefined ? lastR.sorenessScore : 2);
      setPortalSorenessType(lastR?.sorenessType === 'symptom' ? 'symptom' : 'doms');
      const parsedLastRegions = parseLegacySorenessLocation(lastR?.sorenessLocation, lastR?.sorenessRegions);
      setPortalSorenessRegions(parsedLastRegions);
      setPortalSorenessLocation(parsedLastRegions.length === 0 && lastR?.sorenessLocation ? lastR.sorenessLocation : 'none');
      setPortalHydration(lastR?.hydrationScore !== undefined ? lastR.hydrationScore : 8);
      setPortalRestingHR(lastR?.restingHeartRate ? String(lastR.restingHeartRate) : '');
      setPortalMood(lastR?.moodScore !== undefined ? lastR.moodScore : 8);
    }
  }, [portalDate, activeAthlete?.id]);

  const handleSavePortalReadiness = async () => {
    if (!activeAthlete) return;
    setPortalSaveError('');
    setPortalIsSubmitting(true);
    try {
      // Calculate advanced readiness score across the 0-10 pillars + Sleep Duration
      const sleepHoursPct = Math.min(100, Math.max(0, Math.round((portalSleepHours / 8) * 100)));
      const sleepQualityPct = Math.min(100, Math.max(0, (portalSleep / 10) * 100));
      const stressPct = Math.min(100, Math.max(0, ((10 - portalStress) / 10) * 100));
      const sorenessPct = Math.min(100, Math.max(0, ((10 - portalSoreness) / 10) * 100));
      const moodPct = Math.min(100, Math.max(0, (portalMood / 10) * 100));

      const calculatedScore = Math.round(
        (sleepQualityPct * 0.25) + 
        (sleepHoursPct * 0.20) + 
        (sorenessPct * 0.20) + 
        (stressPct * 0.20) + 
        (moodPct * 0.15)
      );

      const rawRestingHR = portalRestingHR ? parseInt(portalRestingHR, 10) : undefined;
      const validRestingHR = !isNaN(rawRestingHR as number) && (rawRestingHR as number) > 30 && (rawRestingHR as number) < 220 ? rawRestingHR : undefined;

      const history = activeAthlete.readinessHistory ? [...activeAthlete.readinessHistory] : [];
      const existingIndex = history.findIndex(entry => entry.date === portalDate);
      const newEntry = {
        ...(existingIndex>=0?history[existingIndex]:{}),
        ...(activeAthlete.gender==='female'?normalizeMenstrualReadiness(portalCycle):{}),
        id: existingIndex >= 0 ? history[existingIndex].id : Math.random().toString(36).substring(2, 9),
        date: portalDate,
        sleepHours: portalSleepHours,
        bedTime: portalBedTime,
        wakeTime: portalWakeTime,
        sleepScore: portalSleep,
        stressScore: portalStress,
        sorenessScore: portalSoreness,
        sorenessType: portalSoreness > 0 ? portalSorenessType : undefined,
        sorenessRegions: portalSoreness > 0 && portalSorenessRegions.length > 0 ? portalSorenessRegions : undefined,
        sorenessLocation: portalSoreness > 0 ? (formatPainSummary(portalSorenessRegions, portalSorenessLocation) || undefined) : undefined,
        hydrationScore: portalHydration,
        restingHeartRate: validRestingHR,
        moodScore: portalMood,
        readinessScore: calculatedScore,
        energyLevel: calculatedScore
      };

      if (existingIndex >= 0) {
        history[existingIndex] = newEntry;
      } else {
        history.push(newEntry);
      }

      // Sort history by date descending
      history.sort((a, b) => b.date.localeCompare(a.date));

      // Most recent entry chronologically
      const latestEntry = history[0] || null;

      const updatePayload = {
        readinessHistory: history,
        lastReadiness: latestEntry ? {...latestEntry} : undefined,
        readiness: latestEntry ? (
          latestEntry.readinessScore >= 70 ? 'ready' as const :
          latestEntry.readinessScore >= 40 ? 'recovering' as const : 'fatigued' as const
        ) : undefined
      };

      await updateAthlete(activeAthlete.id, updatePayload);

      addNotification({
        title: 'Prontidão Atualizada!',
        message: `Sua prontidão para o dia ${portalDate.split('-').reverse().join('/')} foi registrada com sucesso! Seu score é de ${calculatedScore}%.`,
        type: 'success',
        category: 'workout',
        link: '/athlete-portal'
      } as any);

      setShowPortalForm(false);
    } catch (e) {
      console.error("Erro ao salvar prontidão no portal:", e);
      setPortalSaveError('Não foi possível confirmar o salvamento. Confira a conexão e tente novamente.');
    } finally {
      setPortalIsSubmitting(false);
    }
  };

  const handleDeleteReadiness = async (dateToDelete: string) => {
    if (!activeAthlete) return;
    if (!window.confirm(`Deseja realmente excluir a prontidão do dia ${dateToDelete.split('-').reverse().join('/')}?`)) return;

    setPortalIsSubmitting(true);
    try {
      const history = activeAthlete.readinessHistory ? [...activeAthlete.readinessHistory] : [];
      const updatedHistory = history.filter(entry => entry.date !== dateToDelete);

      // Most recent entry chronologically
      const latestEntry = updatedHistory[0] || null;

      const updatePayload = {
        readinessHistory: updatedHistory,
        lastReadiness: latestEntry ? {...latestEntry} : undefined,
        readiness: latestEntry ? (
          latestEntry.readinessScore >= 70 ? 'ready' as const :
          latestEntry.readinessScore >= 40 ? 'recovering' as const : 'fatigued' as const
        ) : undefined
      };

      await updateAthlete(activeAthlete.id, updatePayload);

      addNotification({
        title: 'Prontidão Excluída!',
        message: `O registro de prontidão para o dia ${dateToDelete.split('-').reverse().join('/')} foi removido.`,
        type: 'warning',
        category: 'workout',
        link: '/athlete-portal'
      } as any);

    } catch (e) {
      console.error("Erro ao excluir prontidão:", e);
    } finally {
      setPortalIsSubmitting(false);
    }
  };

  if (!activeAthlete) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-slate-500 animate-fade-in">
        <AlertCircle className="w-16 h-16 text-slate-200 mb-4" />
        <h2 className="text-xl font-black text-slate-700 uppercase italic tracking-tighter">{planLoadError?'Não foi possível carregar o perfil':userRole==='coach'?'Selecione um aluno':'Perfil não carregado'}</h2>
        <p className="max-w-md text-center mt-2 font-medium">{userRole==='coach'?'Escolha um aluno para consultar a programação.':'Atualize os dados ou entre novamente para carregar seu perfil.'}</p><button type="button" className="mt-4 rounded-xl bg-emerald-600 text-white font-bold px-4 py-3" onClick={()=>planLoadError?void refreshData():navigate(userRole==='coach'?'/athletes':'/login')}>{planLoadError?'Tentar novamente':userRole==='coach'?'Selecionar aluno':'Entrar novamente'}</button>
      </div>
    );
  }

  const athletePlan = athletePlans[activeAthlete.id];
  const allWeeks = athletePlan?.weeks || [];
  const activityWeeks = getActivityWeeks(athletePlan, true, true);
  const activities = getTrainingActivities(athletePlan);
  const visibleWeeks = allWeeks
    .filter(w => w.isVisible === true)
    .sort((a, b) => a.weekNumber - b.weekNumber);
  const paces = activeAthlete.customZones || calculatePaces(activeAthlete.metrics.vdot, activeAthlete.metrics.fcThreshold, activeAthlete.metrics.fcMax);

  const isFinalWorkout = useMemo(() => {
    if (!selectedWorkout || !allWeeks.length) return false;
    return selectedWorkout.data.type === 'Prova' || (selectedWorkout.weekIndex === (allWeeks.length - 1) && 
           (selectedWorkout.data.type === 'Longão' || selectedWorkout.data.customDescription?.toLowerCase().includes('prova')));
  }, [selectedWorkout, allWeeks]);

  const getRPEColor = (val: number) => {
    if (val === 0) return 'text-slate-300';
    if (val <= 3) return 'text-emerald-500';
    if (val <= 6) return 'text-blue-500';
    if (val <= 8) return 'text-orange-500';
    return 'text-red-600';
  };

  const getRPELabel = (val: number) => {
    const labels = ["Não avaliado", "Muito Leve", "Leve", "Leve/Moderado", "Moderado", "Moderado/Forte", "Muito Forte", "Exaustivo", "Quase Máximo", "Máximo", "Exaustão Total"];
    return labels[val] || "Selecione";
  };

  const {todayWorkout,tomorrowWorkout,yesterdayWorkout,currentWeek,latestCompleted,state:scheduleState}=useMemo(()=>selectPortalSchedule(athletePlan,calendarToday),[athletePlan,calendarToday]);

  const progressWeekDate = (currentWeek ? resolveWeekCalendarStart(athletePlan, allWeeks.indexOf(currentWeek)) : null) ||
    currentWeek?.calendarStartDate ||
    (currentWeek && athletePlan?.startDate
      ? getWorkoutDateString(athletePlan.startDate, allWeeks.indexOf(currentWeek), 0)
      : getTodayDateString());
  const progressWeekStart = weekStart(progressWeekDate);
  const weeklyFreeRuns = freeRunsInWeek(athletePlan, progressWeekDate);
  const progressWeekPlanned = activities.filter(
    (a) => !a.isFreeRun && a.visible && a.type !== 'Descanso' && weekStart(a.date) === progressWeekStart
  );
  const weeklyProgress = {
    completed: progressWeekPlanned.filter((a) => a.completed).length + weeklyFreeRuns.length,
    total: progressWeekPlanned.length + weeklyFreeRuns.length
  };
  const consistencyGoals = computeConsistencyGoals(activeAthlete, athletePlan, calendarToday);

  // Only a dated, published yesterday can produce a missing-record notice.
  useEffect(()=>{
    if(isLoading||planLoadError||!yesterdayWorkout||yesterdayWorkout.isDescanso||yesterdayWorkout.workout.completed)return;
    if(activities.some(run=>run.completed&&run.isFreeRun&&run.date===yesterdayWorkout.date))return;
    const key=`notif_missed_${activeAthlete.id}_${yesterdayWorkout.date}`;
    try{
      if(localStorage.getItem(key))return;
      localStorage.setItem(key,'true');
    }catch{}
    addNotification({title:'Treino de ontem sem conclusão registrada',message:`Não há conclusão registrada para ${activeAthlete.name} (${yesterdayWorkout.workout.type}, ${yesterdayWorkout.date.split('-').reverse().join('/')}). Confira o registro com o atleta.`,type:'warning',category:'workout',link:'/'});
  },[activeAthlete.id,yesterdayWorkout,calendarToday,isLoading,planLoadError,addNotification]);

  const readinessLevels = [
    { id: 'ready', label: 'Pronto', color: 'text-emerald-500', icon: '⚡' },
    { id: 'fatigued', label: 'Fadigado', color: 'text-amber-500', icon: '😴' },
    { id: 'recovering', label: 'Recuperação', color: 'text-blue-500', icon: '🧘' }
  ];

  const isStrengthWorkoutType = (type?: string) =>
    Boolean(type && (type.toLowerCase().includes('fortalecimento') || type.toLowerCase().includes('força') || type.toLowerCase().includes('mobilidade')));

  const getWorkoutTypeTheme = (type?: string) => {
    const t = (type || '').toLowerCase();
    
    if (t.includes('limiar') || t.includes('tempo') || t.includes('threshold') || t.includes('t-pace')) {
      return {
        name: 'Limiar',
        code: 'LIM',
        cardBg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-500/50 text-amber-800 dark:text-amber-300',
        badgeBg: 'bg-amber-500 text-white',
        dotColor: 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.6)]',
        icon: '⚡'
      };
    }
    
    if (t.includes('velocidade') || t.includes('tiro curto') || t.includes('r-pace') || t.includes('pista') || t.includes('speed')) {
      return {
        name: 'Velocidade',
        code: 'VEL',
        cardBg: 'bg-fuchsia-50 dark:bg-fuchsia-950/40 border-fuchsia-300 dark:border-fuchsia-500/50 text-fuchsia-800 dark:text-fuchsia-300',
        badgeBg: 'bg-fuchsia-500 text-white',
        dotColor: 'bg-fuchsia-500 shadow-[0_0_8px_rgba(217,70,239,0.6)]',
        icon: '🚀'
      };
    }
    
    if (t.includes('interval') || t.includes('vo2') || t.includes('tiro') || t.includes('i-pace')) {
      return {
        name: 'Intervalado',
        code: 'INT',
        cardBg: 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-500/50 text-red-800 dark:text-red-300',
        badgeBg: 'bg-red-500 text-white',
        dotColor: 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]',
        icon: '🔥'
      };
    }
    
    if (t.includes('longão') || t.includes('longao') || t.includes('long run')) {
      return {
        name: 'Longão',
        code: 'LON',
        cardBg: 'bg-teal-50 dark:bg-teal-950/40 border-teal-300 dark:border-teal-500/50 text-teal-800 dark:text-teal-300',
        badgeBg: 'bg-teal-600 text-white',
        dotColor: 'bg-teal-600 shadow-[0_0_8px_rgba(13,148,136,0.6)]',
        icon: '🏃‍♂️'
      };
    }
    
    if (t.includes('regenerativ') || t.includes('recovery') || t.includes('leve') || t.includes('rodagem') || t.includes('e-pace')) {
      return {
        name: 'Regenerativo',
        code: 'REG',
        cardBg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-500/50 text-emerald-800 dark:text-emerald-300',
        badgeBg: 'bg-emerald-500 text-white',
        dotColor: 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]',
        icon: '🌿'
      };
    }
    
    if (t.includes('maratona') || t.includes('m-pace') || t.includes('ritmo')) {
      return {
        name: 'Maratona',
        code: 'MAR',
        cardBg: 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-500/50 text-sky-800 dark:text-sky-300',
        badgeBg: 'bg-sky-500 text-white',
        dotColor: 'bg-sky-500 shadow-[0_0_8px_rgba(14,165,233,0.6)]',
        icon: '🎯'
      };
    }
    
    if (t.includes('fortalecimento') || t.includes('força') || t.includes('muscula') || t.includes('funcional') || t.includes('mobilidade')) {
      return {
        name: 'Fortalecimento',
        code: 'FOR',
        cardBg: 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-500/50 text-indigo-800 dark:text-indigo-300',
        badgeBg: 'bg-indigo-500 text-white',
        dotColor: 'bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.6)]',
        icon: '💪'
      };
    }
    
    if (t.includes('prova') || t.includes('race') || t.includes('competi')) {
      return {
        name: 'Prova',
        code: 'PRO',
        cardBg: 'bg-amber-100 dark:bg-amber-900/50 border-amber-400 dark:border-amber-400 text-amber-900 dark:text-amber-200 ring-2 ring-amber-400/30',
        badgeBg: 'bg-amber-500 text-white',
        dotColor: 'bg-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.8)]',
        icon: '🏁'
      };
    }
    
    if (t.includes('descanso') || t.includes('off') || t.includes('repouso')) {
      return {
        name: 'Descanso',
        code: 'OFF',
        cardBg: 'bg-slate-50 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/5 text-slate-400 dark:text-slate-500 opacity-60',
        badgeBg: 'bg-slate-200 dark:bg-slate-800 text-slate-500',
        dotColor: 'bg-slate-200 dark:bg-slate-700',
        icon: '💤'
      };
    }
    
    return {
      name: type || 'Treino',
      code: (type || 'TRN').slice(0, 3).toUpperCase(),
      cardBg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300',
      badgeBg: 'bg-emerald-500 text-white',
      dotColor: 'bg-emerald-500',
      icon: '🏃'
    };
  };

  const handleSaveAndShareWorkout = async (
    customDist?: number, 
    customDur?: string, 
    customRoute?: any, 
    customHr?: number,
    workoutOverride?: { weekIndex: number; dayIndex: number; data: any }
  ) => {
    const currentSelected = workoutOverride || selectedWorkout;
    if (!currentSelected || !activeAthlete || isSaving) return;

    setIsSaving(true);
    setSaveSuccess(false);
    setWorkoutSaveError('');

    try {
      const effectiveType = editWorkoutType || currentSelected.data.type || 'Corrida';
      const isStrength = isStrengthWorkoutType(effectiveType);

      const dist = isStrength
        ? 0
        : (customDist !== undefined 
            ? customDist 
            : (actualDistanceValue !== '' ? Number(String(actualDistanceValue).replace(',', '.')) : (currentSelected.data.actualDistance || currentSelected.data.distance || 0)));
      
      const dur = customDur !== undefined 
        ? customDur 
        : (actualDurationValue !== '' ? actualDurationValue : (currentSelected.data.actualDuration || (currentSelected.data.durationMinutes ? `${currentSelected.data.durationMinutes}:00` : (isStrength ? '45:00' : '30:00'))));
      
      const heartRate = customHr !== undefined 
        ? customHr 
        : (actualHeartRateValue !== '' ? Number(actualHeartRateValue) : (customRoute?.avgHeartRate || currentGpsRoute?.avgHeartRate || currentSelected.data.avgHeartRate || undefined));
      
      const durSeconds = parseDurationStringToSeconds(dur) || (isStrength ? 2700 : 1800);
      const avgPaceCalculated = isStrength ? '--' : calculatePace(String(dist), dur);
      const candidateRoute = isStrength ? undefined : (customRoute || currentGpsRoute || currentSelected.data.gpsRoute || currentSelected.data.route);
      const rawRoute = hasRecordedGpsRoute(candidateRoute) ? candidateRoute : undefined;
      
      const normalizedRoutePoints = rawRoute ? normalizeGpsPoints(rawRoute) : [];

      const effectiveWeather = normalizeWorkoutWeather(
        customRoute?.weather ?? workoutWeather ?? currentSelected.data.gpsRoute?.weather ?? currentSelected.data.route?.weather
      );

      // Garante que o percurso sempre tenha tanto a lista de pontos quanto a polyline codificada com dados reais
      const routeToSave = rawRoute ? {
        ...rawRoute,
        points: normalizedRoutePoints,
        polyline: rawRoute.polyline || (normalizedRoutePoints.length > 0 ? encodePolyline(normalizedRoutePoints) : ((rawRoute as any).encodedPolyline || '')),
        totalDistanceKm: dist,
        totalDurationSeconds: durSeconds,
        avgHeartRate: heartRate || rawRoute.avgHeartRate,
        ...(effectiveWeather ? { weather: effectiveWeather } : {})
      } : undefined;

      const effectiveRpe = customRoute?.completion?.rpe ?? rpeValue ?? currentSelected.data.rpe;

      // Calculate scientific readiness score
      const sleepPct = ((sleepValue - 1) / 4) * 100;
      const stressPct = ((5 - stressValue) / 4) * 100;
      const sorenessPct = ((5 - sorenessValue) / 4) * 100;
      const moodPct = ((moodValue - 1) / 4) * 100;
      const calculatedScore = Math.round((sleepPct * 0.30) + (stressPct * 0.20) + (sorenessPct * 0.30) + (moodPct * 0.20));

      const effectiveShoeId = !isRunningShoeWorkout(effectiveType)
        ? null
        : (customRoute?.shoeId !== undefined ? (customRoute.shoeId || null) : (selectedShoeId || null));

      await updateWorkoutStatus(
        activeAthlete.id,
        currentSelected.weekIndex,
        currentSelected.dayIndex,
        true, // always marked completed
        customRoute?.completion?.observations ?? feedbackText,
        effectiveRpe,
        localExercises,
        isStrength ? undefined : dist,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        routeToSave,
        localSteps,
        dur,
        heartRate,
        editWorkoutType,
        editCustomDescription,
        undefined,
        effectiveShoeId,
        effectiveWeather ?? null
      );

      // Gatilho de Notificação para Esforço Alto (PSE >= 8)
      if (effectiveRpe >= 8) {
        addNotification({
          title: 'Alerta de Esforço Alto!',
          message: `${activeAthlete.name} registrou PSE ${effectiveRpe} no treino "${effectiveType}". Verifique a fadiga!`,
          type: 'critical',
          link: '/dashboard',
          category: 'workout'
        });
      }

      setSaveSuccess(true);
      clearUnsavedRouteBackup();
      clearActiveWorkoutBackup();
      setActiveBackup(null);

      // Open WorkoutShareModal immediately
      setShareWorkoutData({
        title: editCustomDescription?.slice(0, 45) || currentSelected.data.customDescription?.slice(0, 45) || `${effectiveType}`,
        athleteName: activeAthlete.name,
        date: currentSelected.data.date || new Date().toLocaleDateString('pt-BR'),
        distanceKm: dist,
        durationSeconds: durSeconds,
        avgPace: avgPaceCalculated,
        elevationGainMeters: routeToSave?.elevationGainMeters,
        avgHeartRate: heartRate,
        route: routeToSave,
        workoutType: effectiveType,
        workoutDescription: editCustomDescription || currentSelected.data.customDescription || currentSelected.data.description,
        initialBackgroundType: 'transparent',
        initialPhotoUrl: (currentSelected.data as any).photoUrl || (currentSelected.data as any).imageUrl || undefined,
        rpe: effectiveRpe,
        exercisesCount: localExercises?.length || currentSelected.data.exercises?.length || 0,
        structuredWorkout: resolveStructuredWorkoutForShare(currentSelected.data),
        completedSteps: routeToSave?.completedSteps || currentSelected.data.gpsRoute?.completedSteps || currentSelected.data.route?.completedSteps,
        weather: effectiveWeather
      });

      setSelectedWorkout(null);
      setShowGpsTracker(false);
      setFeedbackText('');
      setRpeValue(0);
      setActualDistanceValue('');
      setActualDurationValue('');
      setActualHeartRateValue('');
      setCurrentGpsRoute(null);
      setSelectedShoeId('');
      setWorkoutWeather(undefined);
    } catch (err: any) {
      console.error("Erro ao salvar e compartilhar treino:", err?.message || err);
      if (customRoute?.completion) throw err;
      setWorkoutSaveError(formatWorkoutSaveErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleComplete = async (shouldCloseAfterSave: boolean = false) => {
    if (!selectedWorkout || !activeAthlete || isSaving) return;

    setIsSaving(true);
    setSaveSuccess(false);
    setWorkoutSaveError('');
    
    try {
      const wasCompletedBefore = Boolean(selectedWorkout.data.completed);
      const newStatus = shouldCloseAfterSave ? true : !selectedWorkout.data.completed;
      const effectiveType = editWorkoutType || selectedWorkout.data.type || 'Corrida';
      const isStrength = isStrengthWorkoutType(effectiveType);
      const parsedDistance = isStrength
        ? undefined
        : (actualDistanceValue !== '' ? Number(String(actualDistanceValue).replace(',', '.')) : (selectedWorkout.data.actualDistance || selectedWorkout.data.distance || undefined));
      const parsedHeartRate = actualHeartRateValue !== '' ? Number(actualHeartRateValue) : (currentGpsRoute?.avgHeartRate || selectedWorkout.data.avgHeartRate || undefined);
      const effectiveRpe = rpeValue || selectedWorkout.data.rpe || (isStrength ? 6 : 0);
      
      // Calculate scientific readiness score
      const sleepPct = ((sleepValue - 1) / 4) * 100;
      const stressPct = ((5 - stressValue) / 4) * 100;
      const sorenessPct = ((5 - sorenessValue) / 4) * 100;
      const moodPct = ((moodValue - 1) / 4) * 100;
      const calculatedScore = Math.round((sleepPct * 0.30) + (stressPct * 0.20) + (sorenessPct * 0.30) + (moodPct * 0.20));

      const durStr = actualDurationValue !== '' 
        ? actualDurationValue 
        : (selectedWorkout.data.actualDuration || (selectedWorkout.data.durationMinutes ? `${selectedWorkout.data.durationMinutes}:00` : (isStrength ? '45:00' : undefined)));

      const effectiveShoeId = !isRunningShoeWorkout(effectiveType) ? null : (selectedShoeId || null);
      const chosenShoe = effectiveShoeId ? (activeAthlete.shoes || []).find(s => s.id === effectiveShoeId) : undefined;
      const effectiveWeather = normalizeWorkoutWeather(workoutWeather);

      await updateWorkoutStatus(
        activeAthlete.id, 
        selectedWorkout.weekIndex, 
        selectedWorkout.dayIndex, 
        newStatus, 
        feedbackText,
        effectiveRpe,
        localExercises,
        parsedDistance,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined, // don't fabricate or overwrite readiness
        isStrength ? undefined : (currentGpsRoute ? {
          ...currentGpsRoute,
          totalDistanceKm: parsedDistance !== undefined ? parsedDistance : currentGpsRoute.totalDistanceKm,
          totalDurationSeconds: actualDurationValue !== '' ? parseDurationStringToSeconds(actualDurationValue) : (currentGpsRoute.totalDurationSeconds || currentGpsRoute.durationSeconds || 0),
          avgHeartRate: parsedHeartRate || currentGpsRoute.avgHeartRate,
          ...(effectiveWeather ? { weather: effectiveWeather } : {})
        } : (hasRecordedGpsRoute(selectedWorkout.data.gpsRoute) ? selectedWorkout.data.gpsRoute : undefined)),
        localSteps,
        durStr,
        parsedHeartRate,
        editWorkoutType,
        editCustomDescription,
        undefined,
        effectiveShoeId,
        effectiveWeather ?? null
      );

      // Gatilho de Notificação para Esforço Alto (PSE >= 8)
      if (newStatus && effectiveRpe >= 8) {
        addNotification({
          title: 'Alerta de Esforço Alto!',
          message: `${activeAthlete.name} registrou PSE ${effectiveRpe} no treino "${effectiveType}". Verifique a fadiga!`,
          type: 'critical',
          link: '/dashboard',
          category: 'workout'
        });
      }
      
      setSaveSuccess(true);
      
      // Update local state instantly so UI matches
      setSelectedWorkout(prev => prev ? {
        ...prev,
        data: {
          ...prev.data,
          completed: newStatus,
          type: editWorkoutType || prev.data.type,
          customDescription: editCustomDescription !== undefined ? editCustomDescription : prev.data.customDescription,
          feedback: feedbackText,
          rpe: effectiveRpe,
          actualDistance: parsedDistance,
          actualDuration: durStr,
          avgHeartRate: parsedHeartRate,
          shoeId: chosenShoe ? chosenShoe.id : undefined,
          shoeName: chosenShoe ? formatShoeLabel(chosenShoe) : undefined,
          gpsRoute: effectiveWeather
            ? { ...(prev.data.gpsRoute || {}), weather: effectiveWeather }
            : prev.data.gpsRoute
              ? (() => {
                  const next = { ...prev.data.gpsRoute };
                  delete next.weather;
                  return next;
                })()
              : undefined
        }
      } : null);

      // Snapshot for post-workout sharing prompt if completed
      const durSeconds = durStr 
        ? parseDurationStringToSeconds(durStr) 
        : (currentGpsRoute?.totalDurationSeconds || currentGpsRoute?.durationSeconds || (selectedWorkout.data.actualDuration ? parseDurationStringToSeconds(selectedWorkout.data.actualDuration) : (selectedWorkout.data.distance ? Math.round(selectedWorkout.data.distance * 300) : (isStrength ? 2700 : 1800))));
      const distKm = isStrength ? 0 : (parsedDistance || currentGpsRoute?.totalDistanceKm || selectedWorkout.data.actualDistance || selectedWorkout.data.distance || 0);
      const avgPaceCalculated = isStrength ? '--' : calculatePace(
        String(distKm),
        durStr || formatSecondsToTimeString(durSeconds)
      );

      const completedWorkoutSnapshot = (newStatus && selectedWorkout) ? {
        workout: {
          ...selectedWorkout.data,
          type: editWorkoutType || selectedWorkout.data.type,
          customDescription: editCustomDescription !== undefined ? editCustomDescription : selectedWorkout.data.customDescription
        },
        distanceKm: distKm,
        durationSeconds: durSeconds,
        avgPace: avgPaceCalculated,
        avgHeartRate: parsedHeartRate,
        route: isStrength ? undefined : (currentGpsRoute || selectedWorkout.data.gpsRoute),
        workoutType: editWorkoutType || selectedWorkout.data.type,
        rpe: effectiveRpe,
        weather: effectiveWeather
      } : null;

      setTimeout(() => {
        setIsSaving(false);
        setSaveSuccess(false);
        if (shouldCloseAfterSave) {
          setSelectedWorkout(null); 
          setFeedbackText('');
          setRpeValue(0);
          setActualDistanceValue('');
          setActualDurationValue('');
          setActualHeartRateValue('');
          setCurrentGpsRoute(null);
          setSelectedShoeId('');
          setWorkoutWeather(undefined);
          setShowGpsTracker(false);

          if (completedWorkoutSnapshot && (completedWorkoutSnapshot.workoutType !== 'Descanso' || completedWorkoutSnapshot.distanceKm > 0 || completedWorkoutSnapshot.route)) {
            setCompletedWorkoutPrompt(null);
            setShareWorkoutData({
              title: completedWorkoutSnapshot.workout.customDescription?.slice(0, 45) || `${completedWorkoutSnapshot.workout.type || 'Treino'}`,
              athleteName: activeAthlete?.name,
              date: completedWorkoutSnapshot.workout.date || new Date().toLocaleDateString('pt-BR'),
              distanceKm: completedWorkoutSnapshot.distanceKm,
              durationSeconds: completedWorkoutSnapshot.durationSeconds,
              avgPace: completedWorkoutSnapshot.avgPace,
              elevationGainMeters: completedWorkoutSnapshot.route?.elevationGainMeters,
              avgHeartRate: completedWorkoutSnapshot.avgHeartRate || completedWorkoutSnapshot.route?.avgHeartRate,
              route: completedWorkoutSnapshot.route,
              workoutType: completedWorkoutSnapshot.workout.type,
              workoutDescription: completedWorkoutSnapshot.workout.customDescription || completedWorkoutSnapshot.workout.description,
              initialBackgroundType: 'transparent',
              initialPhotoUrl: (completedWorkoutSnapshot.workout as any).photoUrl || (completedWorkoutSnapshot.workout as any).imageUrl || undefined,
              rpe: completedWorkoutSnapshot.rpe,
              exercisesCount: completedWorkoutSnapshot.workout.exercises?.length || 0,
              structuredWorkout: resolveStructuredWorkoutForShare(completedWorkoutSnapshot.workout),
              completedSteps: completedWorkoutSnapshot.route?.completedSteps || completedWorkoutSnapshot.workout.gpsRoute?.completedSteps || completedWorkoutSnapshot.workout.route?.completedSteps,
              weather: completedWorkoutSnapshot.weather
            });
          }
        }
      }, 800);

    } catch (err: any) {
      console.error("Erro ao salvar:", err?.message || "Erro desconhecido");
      setWorkoutSaveError(formatWorkoutSaveErrorMessage(err));
      setIsSaving(false);
    }
  };

  const handleOpenAthleteReschedule = (wIdx: number, dIdx: number, workout: any) => {
    setAthleteRescheduling({ weekIndex: wIdx, dayIndex: dIdx, workout });
    setAthleteRescheduleWeek(wIdx);
    setAthleteRescheduleDay(dIdx);
    const resolved = resolveWorkoutDate(athletePlan, wIdx, dIdx);
    setAthleteRescheduleDate(resolved || workout?.date || getTodayDateString());
    setAthleteRescheduleError('');
    setAthleteRescheduleNeedsSetup(false);
    setAthleteRescheduleSqlCopied(false);
  };

  const handleCopyAthleteRescheduleSql = async () => {
    try {
      await navigator.clipboard.writeText(ATHLETE_RESCHEDULE_RPC_SQL);
      setAthleteRescheduleSqlCopied(true);
      setTimeout(() => setAthleteRescheduleSqlCopied(false), 3000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = ATHLETE_RESCHEDULE_RPC_SQL;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setAthleteRescheduleSqlCopied(true);
        setTimeout(() => setAthleteRescheduleSqlCopied(false), 3000);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handleAthleteDateChange = (newDateStr: string) => {
    setAthleteRescheduleDate(newDateStr);
    const matchedSlot = findWorkoutSlotForDate(athletePlan, newDateStr);
    if (matchedSlot) {
      setAthleteRescheduleWeek(matchedSlot.weekIndex);
      setAthleteRescheduleDay(matchedSlot.dayIndex);
    } else if (athletePlan?.startDate && athletePlan.weeks?.length) {
      const { weekIndex, dayIndex } = getWorkoutIndicesFromDate(athletePlan.startDate, newDateStr, athletePlan.weeks.length);
      setAthleteRescheduleWeek(weekIndex);
      setAthleteRescheduleDay(dayIndex);
    }
  };

  const handleConfirmAthleteReschedule = async () => {
    if (!athleteRescheduling || !activeAthlete || !athletePlan) return;
    setIsReschedulingSaving(true);
    setAthleteRescheduleError('');
    setAthleteRescheduleNeedsSetup(false);
    try {
      await rescheduleWorkout(
        activeAthlete.id,
        athleteRescheduling.weekIndex,
        athleteRescheduling.dayIndex,
        athleteRescheduleWeek,
        athleteRescheduleDay,
        athleteRescheduleDate
      );
      addNotification({
        title: "Treino Reagendado",
        message: `Treino transferido com sucesso para ${diasSemanaFull[athleteRescheduleDay]}!`,
        type: "success",
        category: "system",
        link: "/athlete-portal"
      } as any);
      setAthleteRescheduling(null);
      setSelectedWorkout(null);
    } catch (err: any) {
      setAthleteRescheduleNeedsSetup(err instanceof AthleteRescheduleError && err.needsSetup);
      setAthleteRescheduleError(err?.message || 'Não foi possível reagendar o treino. Tente novamente.');
    } finally {
      setIsReschedulingSaving(false);
    }
  };

  const openWorkoutModal = (wIdx: number, dIdx: number, workout: any) => {
    const isStrength = isStrengthWorkoutType(workout.type);
    setSelectedWorkout({ weekIndex: wIdx, dayIndex: dIdx, data: workout });
    setEditWorkoutType(workout.type || 'Corrida');
    setEditCustomDescription(workout.customDescription || '');
    setFeedbackText(workout.feedback || '');
    setRpeValue(workout.rpe || (isStrength ? 6 : 0));
    setLocalExercises(workout.exercises || []);
    setDistanceEdited(false);
    setActualDistanceValue(isStrength ? '' : (workout.actualDistance !== undefined ? String(workout.actualDistance) : String(workout.distance || '')));
    let initialDuration = '';
    if (workout.actualDuration) {
      initialDuration = String(workout.actualDuration);
    } else if (workout.gpsRoute?.totalDurationSeconds) {
      initialDuration = formatSecondsToTimeString(workout.gpsRoute.totalDurationSeconds);
    } else if (workout.durationMinutes) {
      initialDuration = `${workout.durationMinutes}:00`;
    } else if (isStrength) {
      initialDuration = '45:00';
    }
    setActualDurationValue(initialDuration);
    const initialHeartRate = workout.avgHeartRate || workout.gpsRoute?.avgHeartRate || '';
    setActualHeartRateValue(initialHeartRate ? String(initialHeartRate) : '');
    setSleepValue(workout.sleepScore || activeAthlete?.lastReadiness?.sleepScore || 4);
    setStressValue(workout.stressScore || activeAthlete?.lastReadiness?.stressScore || 2);
    setSorenessValue(workout.sorenessScore || activeAthlete?.lastReadiness?.sorenessScore || 2);
    setMoodValue(workout.moodScore || activeAthlete?.lastReadiness?.moodScore || 4);
    setMenstrualPhaseValue(workout.menstrualPhase || (activeAthlete?.lastReadiness?.menstrualPhase as any) || 'none');
    setWorkoutSaveError('');
    setCoachReplyText(workout.coachFeedback || '');
    setCoachReplyReaction(workout.coachReaction || '');
    setCoachReplyError('');
    setWorkoutStravaError('');
    setWorkoutStravaSuccess('');
    setConfirmingStravaUnlink(false);
    setCurrentGpsRoute(hasRecordedGpsRoute(workout.gpsRoute) ? workout.gpsRoute : null);
    setWorkoutWeather(normalizeWorkoutWeather(workout.gpsRoute?.weather || workout.route?.weather));
    const savedShoeId = getWorkoutShoeId(workout);
    if (savedShoeId) {
      setSelectedShoeId(savedShoeId);
    } else if (!workout.completed && isRunningShoeWorkout(workout.type)) {
      setSelectedShoeId(suggestShoeForWorkout(activeAthlete?.shoes, workout.type).shoe?.id || '');
    } else {
      setSelectedShoeId('');
    }

    // Auto-parse structured workout steps from description
    const descText = workout.customDescription || workout.description || '';
    const freshParsed = parseWorkoutTextToStructure(descText, workout.type, paces);

    // Priorizar treino com aquecimento e detalhamento completo
    let parsedStructured = workout.structuredWorkout;
    if (!parsedStructured || !parsedStructured.steps || parsedStructured.steps.length === 0) {
      parsedStructured = freshParsed;
    } else if (freshParsed && freshParsed.steps && freshParsed.steps.length > 0) {
      const dbHasWarmup = parsedStructured.steps.some((s: any) => s.type === 'warmup');
      const freshHasWarmup = freshParsed.steps.some((s: any) => s.type === 'warmup');
      if (!dbHasWarmup && freshHasWarmup) {
        parsedStructured = freshParsed;
      }
    }

    setLocalSteps(parsedStructured?.steps ? JSON.parse(JSON.stringify(parsedStructured.steps)) : []);
    setShowGpsTracker(false);
    setSaveSuccess(false);
    setIsSaving(false);
  };

  const updateLocalExercise = (id: string, field: keyof Exercise, value: string) => {
    setLocalExercises(prev => prev.map(ex => 
      ex.id === id ? { ...ex, [field]: value } : ex
    ));
  };

  return (
    <div className="w-full max-w-6xl mx-auto space-y-6 pb-24 animate-fade-in no-print">
      {/* Header com Status Físico */}
      <div className="flex flex-col gap-4 px-2">
        {/* Banner Global de Recuperação de Corrida Interrompida (Botão Voltar / Queda de App) */}
        {activeBackup && !showGpsTracker && (
          <div className="p-4 rounded-3xl border-2 border-amber-500/60 bg-gradient-to-br from-amber-950/90 via-slate-900 to-emerald-950/90 text-white shadow-2xl space-y-3 animate-fade-in">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6 text-amber-400 animate-pulse" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded bg-amber-500 text-slate-950">
                  🛡️ Proteção Anti-Perda ProRun
                </span>
                <h3 className="text-sm font-black uppercase italic tracking-tight text-white mt-1">
                  Corrida em Andamento Recuperada!
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                  Seu treino <strong className="text-white">({activeBackup.workoutType})</strong> foi salvo automaticamente com{' '}
                  <strong className="text-emerald-400 font-mono">{activeBackup.distanceKm.toFixed(2)} km</strong> e{' '}
                  <strong className="text-amber-300 font-mono">{formatDuration(activeBackup.durationSeconds)}</strong>.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const wIdx = activeBackup.weekIndex ?? 0;
                  const dIdx = activeBackup.dayIndex ?? 0;
                  const target = athletePlan?.weeks?.[wIdx]?.workouts?.[dIdx];
                  if (!target) return;
                  const route = getUnsavedRouteBackup()?.routeData || convertBackupToRouteData(activeBackup);
                  saveUnsavedRouteBackup(route, { weekIndex: wIdx, dayIndex: dIdx });
                  openWorkoutModal(wIdx, dIdx, target);
                  setShowGpsTracker(true);
                }}
                className="w-full py-3 px-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-white font-black text-[11px] uppercase italic tracking-wider flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/25 cursor-pointer transition-all active:scale-98"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>Concluir e Salvar Percurso GPS</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const wIdx = activeBackup.weekIndex ?? 0;
                    const dIdx = activeBackup.dayIndex ?? 0;
                    const targetW = athletePlan?.weeks?.[wIdx]?.workouts?.[dIdx] || athletePlan?.weeks?.[0]?.workouts?.[0];
                    if (targetW) {
                      openWorkoutModal(wIdx, dIdx, targetW);
                      setAutoResumeGpsBackup(true);
                      setShowGpsTracker(true);
                    }
                  }}
                  className="py-2.5 px-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-[11px] uppercase italic tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retomar Corrida</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    clearActiveWorkoutBackup();
                    clearUnsavedRouteBackup();
                    setActiveBackup(null);
                  }}
                  className="py-2.5 px-3 rounded-2xl bg-white/10 hover:bg-red-500/20 text-slate-300 hover:text-red-300 font-bold text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Descartar</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <AthleteBirthdayBanner
          athlete={activeAthlete}
          today={calendarToday}
          isLight={isLight}
        />

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex justify-between items-end">
            <div>
              <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest mb-1">
                {getAppNow().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
              </p>
              <h1 className="text-2xl lg:text-3xl font-black text-white italic uppercase tracking-tighter">
                Olá, <span className="text-emerald-500">{activeAthlete.name.split(' ')[0]}</span>!
              </h1>
            </div>
          </div>
          
          {/* Gamification Dashboard */}
          <div className="grid grid-cols-2 gap-3 lg:w-[440px] shrink-0">
          <div className="bg-white rounded-3xl p-4 border border-slate-100 shadow-sm flex flex-col justify-between">
            <div className="flex justify-between items-start mb-3">
               <div>
                 <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest italic">Nível {activeAthlete.gamification?.level || 1}</p>
                 <h4 className="text-lg font-black text-slate-800 italic uppercase tracking-tighter">{activeAthlete.gamification?.xp || 0} XP</h4>
               </div>
               <div className="w-8 h-8 bg-emerald-50 rounded-lg flex items-center justify-center text-emerald-600">
                 <Trophy className="w-4 h-4" />
               </div>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${getProgressToNextLevel(activeAthlete.gamification?.xp || 0)}%` }}
                className="h-full bg-emerald-500 rounded-full"
              />
            </div>
          </div>

          <div className="bg-emerald-950 rounded-3xl p-4 shadow-lg flex flex-col justify-between overflow-hidden relative">
            <div className="absolute top-0 right-0 p-2 opacity-10">
              <Zap className="w-12 h-12 text-white" />
            </div>
            <div className="relative z-10">
              <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest italic">Sua Labareda</p>
              <h4 className="text-xl font-black text-white italic uppercase tracking-tighter flex items-center gap-2">
                {activeAthlete.gamification?.streak || 0} {activeAthlete.gamification?.streak === 1 ? 'Treino' : 'Treinos'} <Zap className="w-4 h-4 fill-emerald-500 text-emerald-500" />
              </h4>
              <p className="text-[8px] font-bold text-emerald-300 uppercase italic mt-1 leading-tight">
                {activeAthlete.gamification?.streak === 0 
                  ? 'Complete seu treino para acender a Labareda!' 
                  : `${activeAthlete.gamification?.streak} ${activeAthlete.gamification?.streak === 1 ? 'treino consecutivo' : 'treinos consecutivos'} • ${activeAthlete.gamification?.totalWorkouts || 0} concluídos`}
              </p>
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Abas do Portal do Atleta */}
      <div className="bg-slate-900 border border-slate-800 p-1.5 rounded-[1.8rem] flex gap-1 shadow-inner lg:max-w-xl">
        <button
          onClick={() => setActivePortalTab('current')}
          className={`flex-1 py-3 px-2 text-center rounded-2xl font-black text-[10px] sm:text-[11px] uppercase tracking-wider italic transition-all flex justify-center items-center gap-1.5 ${
            activePortalTab === 'current'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-500/10'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Activity className="w-4 h-4 shrink-0" /> <span>Ciclo Atual</span>
        </button>
        <button
          onClick={() => setActivePortalTab('shoes')}
          className={`flex-1 py-3 px-2 text-center rounded-2xl font-black text-[10px] sm:text-[11px] uppercase tracking-wider italic transition-all flex justify-center items-center gap-1.5 relative ${
            activePortalTab === 'shoes'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-500/10'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Footprints className="w-4 h-4 shrink-0" />
          <span>Meus Tênis</span>
          {(activeAthlete.shoes || []).some(s => !s.retired && calculateShoeStats(s, athletePlan, activeAthlete.archivedPlans).status !== 'ok') && (
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" title="Alerta de desgaste em um tênis ativo" />
          )}
        </button>
        <button
          onClick={() => setActivePortalTab('history')}
          className={`flex-1 py-3 px-2 text-center rounded-2xl font-black text-[10px] sm:text-[11px] uppercase tracking-wider italic transition-all flex justify-center items-center gap-1.5 ${
            activePortalTab === 'history'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-500/10'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Archive className="w-4 h-4 shrink-0" /> <span>Histórico</span>
        </button>
      </div>

      {activePortalTab === 'current' ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 lg:order-2">
          {/* CARD MENOR DE PRONTIDÃO DIÁRIA (CONFORME O ANEXO, SUPORTANDO LIGHT/DARK MODE) */}
          {(() => {
            const todayDateStr = getTodayDateString();
            const todayReadiness = (activeAthlete?.readinessHistory || []).find(e => e.date === todayDateStr);

            // Get configuration for rendering based on readiness score
            const getReadinessConfig = (readiness: any) => {
              if (!readiness) {
                return {
                  statusLabel: 'AVALIAÇÃO PENDENTE',
                  scoreText: '--',
                  subLabel: 'PREENCHA PARA ANALISAR',
                  advice: 'Por favor, preencha a sua prontidão diária para obtermos o cálculo preciso do seu estado físico e mental, gerando as orientações e o aconselhamento para o seu treino de hoje.',
                  colorClass: 'text-emerald-700 dark:text-emerald-300',
                  pillBgClass: isLight ? 'bg-white border-slate-200 text-slate-800 shadow-sm' : 'bg-slate-900 border-slate-800 text-white',
                };
              }

              const score = readiness.readinessScore;
              if (score >= 85) {
                return {
                  statusLabel: 'PRONTIDÃO EXCELENTE (MÁXIMA)',
                  scoreText: `${score}`,
                  subLabel: 'PLANILHA 100% LIBERADA',
                  advice: 'Condição física e cognitiva excelentes. O treino planejado pode ser seguido integralmente com intensidade máxima se desejar. Atleta pronto para treinar forte!',
                  colorClass: 'text-emerald-500 dark:text-emerald-400',
                  pillBgClass: isLight ? 'bg-white border-slate-200 text-slate-800 shadow-sm' : 'bg-slate-900 border-slate-800 text-white',
                };
              } else if (score >= 70) {
                return {
                  statusLabel: 'BOA PRONTIDÃO (REGULAR)',
                  scoreText: `${score}`,
                  subLabel: 'PLANILHA 100% LIBERADA',
                  advice: 'Condição física e tônus muscular adequados. O treino planejado pode ser seguido integralmente sem alterações estruturais. Monitorar apenas caso o atleta aponte desconforto muscular localizado durante o aquecimento.',
                  colorClass: 'text-[#0fa374] dark:text-emerald-400',
                  pillBgClass: isLight ? 'bg-white border-slate-200 text-slate-800 shadow-sm' : 'bg-slate-900 border-slate-800 text-white',
                };
              } else if (score >= 40) {
                return {
                  statusLabel: 'PRONTIDÃO MODERADA (ALERTA)',
                  scoreText: `${score}`,
                  subLabel: 'TREINAR COM CAUTELA',
                  advice: 'Sinais moderados de cansaço, sono parcial ou dores localizadas. O treino planejado pode ser realizado, mas evite desgastes extremos. Ajuste o ritmo se as pernas parecerem excessivamente pesadas.',
                  colorClass: 'text-emerald-700 dark:text-emerald-300',
                  pillBgClass: isLight ? 'bg-white border-slate-200 text-slate-800 shadow-sm' : 'bg-slate-900 border-slate-800 text-white',
                };
              } else {
                return {
                  statusLabel: 'PRONTIDÃO BAIXA (FADIGADO)',
                  scoreText: `${score}`,
                  subLabel: 'TREINO REGENERATIVO OU REPOUSO',
                  advice: 'Fadiga crítica detectada (sono insuficiente, dor muscular severa ou cansaço acumulado). Fortemente recomendado adaptar o treino para rodagem regenerativa muito leve ou descanso ativo/total, visando a prevenção de lesões.',
                  colorClass: 'text-rose-500 dark:text-rose-400',
                  pillBgClass: isLight ? 'bg-white border-slate-200 text-slate-800 shadow-sm' : 'bg-slate-900 border-slate-800 text-white',
                };
              }
            };

            const config = getReadinessConfig(todayReadiness);

            return (
              <div 
                onClick={() => {
                  setPortalDate(todayDateStr);
                  setShowPortalForm(true);
                }}
                data-prorun-readiness className={`prorun-portal-readiness relative overflow-hidden rounded-[2.5rem] p-6 sm:p-8 border flex flex-col items-center justify-center text-center transition-all space-y-6 shadow-md cursor-pointer group hover:scale-[1.01] ${
                  isLight 
                    ? 'bg-[#eefcf7] border-[#ccf2e5] text-slate-800' 
                    : 'bg-slate-950/40 border-emerald-500/20 text-white'
                }`}
              >
                {/* Ambient Glow */}
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-32 bg-emerald-500/10 dark:bg-emerald-500/5 blur-3xl pointer-events-none rounded-full" />

                {/* Checked Circle / Beacon */}
                <div className="relative z-10">
                  <div className={`w-14 h-14 rounded-full flex items-center justify-center shadow-sm border ${
                    isLight 
                      ? 'bg-[#ccf2e5] border-emerald-300/40 text-emerald-600' 
                      : 'bg-emerald-950/40 border-emerald-500/30 text-emerald-400'
                  }`}>
                    <HeartPulse className={`w-7 h-7 ${isLight ? 'text-emerald-700' : 'text-emerald-300'}`} aria-hidden="true" />
                  </div>
                </div>

                {/* Pill Status Badge */}
                <div className={`px-6 py-2 rounded-full font-black text-[10px] sm:text-xs uppercase tracking-wider shadow-sm border relative z-10 transition-colors ${config.pillBgClass}`}>
                  {config.statusLabel}
                </div>

                {/* Score Big Display */}
                <div className="space-y-1.5 relative z-10">
                  <span className={`text-[10px] font-black uppercase tracking-[0.25em] block ${
                    isLight ? 'text-slate-500' : 'text-slate-400'
                  }`}>
                    Score de Prontidão
                  </span>
                  <h2 className={`text-6xl sm:text-7xl font-black font-mono leading-none tracking-tight transition-colors ${config.colorClass}`}>
                    {config.scoreText}<span className="text-3xl font-bold ml-0.5">%</span>
                  </h2>
                </div>

                {/* Subtitle / Planilha Status */}
                <div className={`text-xs font-black uppercase tracking-[0.18em] relative z-10 transition-colors ${config.colorClass}`}>
                  {config.subLabel}
                </div>

                {/* Orientação ao Treinador Card */}
                <div className={`w-full p-4 sm:p-5 rounded-[1.8rem] border text-left space-y-2.5 transition-colors relative z-10 ${
                  isLight 
                    ? 'bg-[#dbf7ed] border-[#c0ebd9] text-emerald-900 shadow-sm' 
                    : 'bg-emerald-950/25 border-emerald-500/10 text-emerald-200'
                }`}>
                  <h4 className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-emerald-500 dark:text-emerald-400 fill-emerald-500/20" /> 
                    Orientação ao Treinador
                  </h4>
                  <div className={`h-px ${isLight ? 'bg-emerald-800/10' : 'bg-emerald-500/10'}`} />
                  <p className="text-[11px] sm:text-xs font-semibold leading-relaxed">
                    {config.advice}
                  </p>
                </div>

                {/* Action Button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPortalDate(todayDateStr);
                    setShowPortalForm(true);
                  }}
                  className={`w-full py-4 text-center rounded-[1.5rem] font-black uppercase italic tracking-widest text-[11px] border transition-all cursor-pointer relative z-10 ${
                    isLight 
                      ? 'bg-white hover:bg-[#e4f6f0] border-emerald-300 text-emerald-700 shadow-sm active:scale-[0.98]' 
                      : 'bg-slate-900/60 hover:bg-slate-900 border-emerald-500/20 text-emerald-400 active:scale-[0.98]'
                  }`}
                >
                  {todayReadiness ? 'Atualizar Prontidão' : 'Preencher Prontidão'}
                </button>
              </div>
            );
          })()}
          </div>

          {/* MODAL DO FORMULÁRIO DE PRONTIDÃO DIÁRIA */}
          {showPortalForm && createPortal(
            <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-md overflow-y-auto animate-fade-in">
              <div className={`border rounded-[2.2rem] p-5 sm:p-7 shadow-2xl space-y-5 max-w-xl w-full my-auto max-h-[92vh] overflow-y-auto custom-scrollbar relative ${
                isLight ? 'bg-white text-slate-800 border-slate-200' : 'bg-slate-900 border-slate-700/80 text-white'
              }`}>
                
                {/* Header */}
                <div className={`flex items-center justify-between border-b pb-4 sticky top-0 backdrop-blur-sm z-20 ${
                  isLight ? 'bg-white/95 border-slate-100 text-slate-800' : 'bg-slate-900/95 border-white/10 text-white'
                }`}>
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-500">
                      <Activity className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className={`text-sm sm:text-base font-black uppercase tracking-tight italic ${isLight ? 'text-slate-800' : 'text-white'}`}>
                        Avaliação de Prontidão Diária
                      </h3>
                      <p className={`text-[10px] font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Dados fisiológicos enviados em tempo real ao Treinador
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPortalForm(false)}
                    className={`p-1.5 rounded-xl transition-colors ${
                      isLight ? 'text-slate-400 hover:text-slate-800 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* 1. SELETOR DE DATA */}
                <div className={`space-y-1.5 p-3.5 rounded-2xl border ${
                  isLight ? 'bg-slate-50 border-slate-200/80' : 'bg-slate-950/70 border-white/5'
                }`}>
                  <div className="flex justify-between items-center">
                    <span className={`text-[10px] font-black uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      📅 Data da Avaliação
                    </span>
                    <button
                      type="button"
                      onClick={() => setPortalDate(getTodayDateString())}
                      className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-wider hover:underline"
                    >
                      Hoje
                    </button>
                  </div>
                  <input 
                    type="date"
                    value={portalDate}
                    onChange={(e) => setPortalDate(e.target.value)}
                    className={`w-full rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-emerald-500 ${
                      isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-slate-900 border-white/10 text-white'
                    }`}
                  />
                </div>

                {/* ATALHO DE 1 TOQUE (CHECK-IN RÁPIDO) */}
                <div className={`space-y-2 p-3.5 rounded-2xl border ${
                  isLight ? 'bg-emerald-50/70 border-emerald-200/80' : 'bg-slate-950/70 border-emerald-500/20'
                }`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-black uppercase tracking-widest ${isLight ? 'text-emerald-800' : 'text-emerald-300'}`}>
                      ⚡ Preenchimento Rápido (1 toque)
                    </span>
                    <span className={`text-[10px] font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Ajuste depois se quiser
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      {
                        label: '⚡ 100% Disposto',
                        sleepHours: 8,
                        bedTime: '22:30',
                        wakeTime: '06:30',
                        sleep: 9,
                        stress: 2,
                        soreness: 1,
                        mood: 9,
                        hydration: 9
                      },
                      {
                        label: '🙂 Dia Normal',
                        sleepHours: 7,
                        bedTime: '23:00',
                        wakeTime: '06:00',
                        sleep: 7,
                        stress: 4,
                        soreness: 3,
                        mood: 7,
                        hydration: 7
                      },
                      {
                        label: '😴 Cansado / Pesado',
                        sleepHours: 5.5,
                        bedTime: '00:30',
                        wakeTime: '06:00',
                        sleep: 4,
                        stress: 7,
                        soreness: 7,
                        mood: 4,
                        hydration: 5
                      }
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setPortalSleepHours(preset.sleepHours);
                          setPortalBedTime(preset.bedTime);
                          setPortalWakeTime(preset.wakeTime);
                          setPortalSleep(preset.sleep);
                          setPortalStress(preset.stress);
                          setPortalSoreness(preset.soreness);
                          if (preset.soreness <= 1) {
                            setPortalSorenessLocation('none');
                            setPortalSorenessRegions([]);
                            setPortalSorenessType('doms');
                          }
                          setPortalMood(preset.mood);
                          setPortalHydration(preset.hydration);
                        }}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-extrabold transition-all cursor-pointer active:scale-[0.98] ${
                          isLight
                            ? 'bg-white border-emerald-200 text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/50'
                            : 'bg-slate-900 border-white/10 text-slate-100 hover:border-emerald-500/40 hover:bg-emerald-950/40'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. QUESTIONÁRIO */}
                <div className="space-y-4">
                  {/* 1. TEMPO E HORÁRIOS DE SONO */}
                  <div className={`space-y-2 p-4 rounded-2xl border ${
                    isLight ? 'bg-blue-500/5 border-blue-200' : 'bg-slate-950/70 border-blue-500/20'
                  }`}>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-blue-600 dark:text-blue-300 uppercase tracking-wide flex items-center gap-1.5">
                        <Timer className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
                        1. Tempo & Horários de Sono
                      </label>
                      <span className="text-xs font-black px-2.5 py-0.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-300 font-mono border border-blue-500/20 dark:border-blue-500/30">
                        {portalSleepHours}h calculadas
                      </span>
                    </div>

                    <p className={`text-[10.5px] font-medium leading-normal ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Informe os horários aproximados que foi dormir e acordou. O sistema calculará automaticamente o tempo correto de sono fisiológico.
                    </p>

                    {/* Bedtime / Wake-up time inputs side-by-side */}
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1">
                        <span className={`text-[10px] font-black uppercase tracking-wider ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          🛌 Fui Dormir
                        </span>
                        <input
                          type="time"
                          value={portalBedTime}
                          onChange={(e) => handleBedTimeChange(e.target.value)}
                          className={`w-full rounded-xl px-3 py-2 text-sm font-black focus:outline-none focus:border-blue-500 text-center font-mono cursor-pointer ${
                            isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-slate-900 border-white/10 text-white'
                          }`}
                        />
                      </div>
                      <div className="space-y-1">
                        <span className={`text-[10px] font-black uppercase tracking-wider ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          🌅 Acordei às
                        </span>
                        <input
                          type="time"
                          value={portalWakeTime}
                          onChange={(e) => handleWakeTimeChange(e.target.value)}
                          className={`w-full rounded-xl px-3 py-2 text-sm font-black focus:outline-none focus:border-blue-500 text-center font-mono cursor-pointer ${
                            isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-slate-900 border-white/10 text-white'
                          }`}
                        />
                      </div>
                    </div>

                    {/* Preset Chips */}
                    <div className="space-y-1.5 pt-2">
                      <span className={`text-[9px] font-bold uppercase tracking-wider ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Atalhos Rápidos de Horário:
                      </span>
                      <div className="flex items-center gap-1 flex-wrap">
                        {[
                          { bed: '22:00', wake: '06:00', label: '22h às 6h (8h)' },
                          { bed: '22:30', wake: '06:30', label: '22:30 às 6:30 (8h)' },
                          { bed: '23:00', wake: '07:00', label: '23h às 7h (8h)' },
                          { bed: '23:30', wake: '07:00', label: '23h às 7h (7.5h)' },
                          { bed: '00:00', wake: '07:30', label: '00h às 7:30 (7.5h)' }
                        ].map((preset, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handlePresetTimes(preset.bed, preset.wake)}
                            className={`px-2 py-1 rounded-lg text-[9.5px] font-bold border transition-all cursor-pointer ${
                              portalBedTime === preset.bed && portalWakeTime === preset.wake
                                ? 'bg-blue-500 text-white border-blue-400 font-black'
                                : isLight
                                  ? 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                                  : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 2. QUALIDADE DO SONO: 0 a 10 */}
                  <div className={`space-y-2 p-4 rounded-2xl border ${
                    isLight ? 'bg-emerald-500/5 border-emerald-200' : 'bg-slate-950/70 border-emerald-500/20'
                  }`}>
                    <div className="flex items-center justify-between">
                      <label className={`text-xs font-black uppercase tracking-wide flex items-center gap-1.5 ${isLight ? 'text-emerald-700' : 'text-emerald-300'}`}>
                        <Moon className="w-3.5 h-3.5 text-emerald-500" />
                        2. Qualidade do Sono (0 a 10)
                      </label>
                      <span className={`text-xs font-black px-2.5 py-0.5 rounded-lg font-mono border ${
                        isLight ? 'bg-emerald-500/10 text-emerald-700 border-emerald-300/40' : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                      }`}>
                        {portalSleep}/10
                      </span>
                    </div>

                    <p className={`text-[10.5px] font-medium leading-normal ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Avalie a profundidade e o poder de restauração da noite dormida. 0 é insônia total ou sono péssimo; 10 é sono profundo, ininterrupto e revigorante.
                    </p>

                    <div className="grid grid-cols-6 sm:grid-cols-11 gap-1 pt-1">
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => {
                        const isSelected = portalSleep === val;
                        let activeColor = 'bg-emerald-500 text-slate-950 ring-2 ring-emerald-400 font-black';
                        if (val >= 7 && val <= 8) activeColor = 'bg-teal-500 text-slate-950 ring-2 ring-teal-400 font-black';
                        if (val >= 5 && val <= 6) activeColor = 'bg-amber-500 text-slate-950 ring-2 ring-amber-400 font-black';
                        if (val >= 3 && val <= 4) activeColor = 'bg-orange-500 text-white ring-2 ring-orange-400 font-black';
                        if (val >= 0 && val <= 2) activeColor = 'bg-rose-500 text-white ring-2 ring-rose-400 font-black';

                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setPortalSleep(val)}
                            className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              isSelected
                                ? activeColor
                                : isLight
                                  ? 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                                  : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>

                    <div className={`text-[10px] font-bold p-2.5 rounded-xl border flex items-center justify-between ${
                      isLight ? 'bg-slate-100 border-slate-200 text-slate-700' : 'bg-white/5 border-white/5 text-slate-300'
                    }`}>
                      <span>Percepção:</span>
                      <span className="font-black italic">
                        {portalSleep === 10 && '🌟 10 - Sono Perfeito & Profundamente Reparador'}
                        {portalSleep >= 8 && portalSleep <= 9 && '🛌 8 a 9 - Muito Bom / Acordou descansado e restaurado'}
                        {portalSleep >= 6 && portalSleep <= 7 && '💤 6 a 7 - Razoável / Poucas interrupções'}
                        {portalSleep >= 4 && portalSleep <= 5 && '🥱 4 a 5 - Ruim / Sono agitado ou fragmentado'}
                        {portalSleep >= 2 && portalSleep <= 3 && '😴 2 a 3 - Muito Ruim / Acordou cansado'}
                        {portalSleep >= 0 && portalSleep <= 1 && '🚨 0 a 1 - Péssimo / Insônia severa ou noite em claro'}
                      </span>
                    </div>

                    <div className={`flex justify-between text-[9px] font-bold px-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      <span>0 - Péssimo / Insônia</span>
                      <span>10 - Restaurador / Perfeito</span>
                    </div>
                  </div>

                  {/* 3. ESTRESSE MENTAL & ROTINA: 0 a 10 */}
                  <div className={`space-y-2 p-4 rounded-2xl border ${
                    isLight ? 'bg-amber-500/5 border-amber-200' : 'bg-slate-950/70 border-amber-500/20'
                  }`}>
                    <div className="flex items-center justify-between">
                      <label className={`text-xs font-black uppercase tracking-wide flex items-center gap-1.5 ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>
                        <Brain className="w-3.5 h-3.5 text-amber-500" />
                        3. Estresse Mental & Rotina (0 a 10)
                      </label>
                      <span className={`text-xs font-black px-2.5 py-0.5 rounded-lg font-mono border ${
                        isLight ? 'bg-amber-500/10 text-amber-700 border-amber-300/40' : 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                      }`}>
                        {portalStress}/10
                      </span>
                    </div>

                    <p className={`text-[10.5px] font-medium leading-normal ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Nível de sobrecarga mental, preocupações de trabalho ou vida pessoal. 0 é tranquilidade plena (Zen); 10 é estresse extremo e esgotamento mental.
                    </p>

                    <div className="grid grid-cols-6 sm:grid-cols-11 gap-1 pt-1">
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => {
                        const isSelected = portalStress === val;
                        let activeColor = 'bg-emerald-500 text-slate-950 ring-2 ring-emerald-400 font-black';
                        if (val >= 2 && val <= 3) activeColor = 'bg-teal-500 text-slate-950 ring-2 ring-teal-400 font-black';
                        if (val >= 4 && val <= 5) activeColor = 'bg-amber-500 text-slate-950 ring-2 ring-amber-400 font-black';
                        if (val >= 6 && val <= 7) activeColor = 'bg-orange-500 text-white ring-2 ring-orange-400 font-black';
                        if (val >= 8 && val <= 10) activeColor = 'bg-rose-500 text-white ring-2 ring-rose-400 font-black';

                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setPortalStress(val)}
                            className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              isSelected
                                ? activeColor
                                : isLight
                                  ? 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                                  : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>

                    <div className={`text-[10px] font-bold p-2.5 rounded-xl border flex items-center justify-between ${
                      isLight ? 'bg-slate-100 border-slate-200 text-slate-700' : 'bg-white/5 border-white/5 text-slate-300'
                    }`}>
                      <span>Percepção:</span>
                      <span className="font-black italic">
                        {portalStress <= 1 && '🧘 0 a 1 - Totalmente Zen & Relaxado'}
                        {portalStress >= 2 && portalStress <= 3 && '🌿 2 a 3 - Leve / Rotina tranquila sob controle'}
                        {portalStress >= 4 && portalStress <= 5 && '⚖️ 4 a 5 - Moderado / Demandas habituais do dia'}
                        {portalStress >= 6 && portalStress <= 7 && '⚡ 6 a 7 - Elevado / Cansaço mental e tensão'}
                        {portalStress >= 8 && portalStress <= 9 && '⚠️ 8 a 9 - Muito Alto / Sobrecarga e estresse acentuado'}
                        {portalStress === 10 && '🚨 10 - Extremo / Esgotamento mental / Burnout'}
                      </span>
                    </div>

                    <div className={`flex justify-between text-[9px] font-bold px-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      <span>0 - Totalmente Zen / Calmo</span>
                      <span>10 - Estresse Extremo / Esgotamento</span>
                    </div>
                  </div>

                  {/* 4. DOR MUSCULAR / DOMS: 0 a 10 */}
                  <div className={`space-y-2 p-4 rounded-2xl border ${
                    isLight ? 'bg-rose-500/5 border-rose-200' : 'bg-slate-950/70 border-rose-500/20'
                  }`}>
                    <div className="flex items-center justify-between">
                      <label className={`text-xs font-black uppercase tracking-wide flex items-center gap-1.5 ${isLight ? 'text-rose-700' : 'text-rose-300'}`}>
                        <Flame className="w-3.5 h-3.5 text-rose-500" />
                        4. Dor Muscular Tardia / DOMS (0 a 10)
                      </label>
                      <span className={`text-xs font-black px-2.5 py-0.5 rounded-lg font-mono border ${
                        isLight ? 'bg-rose-500/10 text-rose-700 border-rose-300/40' : 'bg-rose-500/10 text-rose-300 border-rose-500/20'
                      }`}>
                        {portalSoreness}/10
                      </span>
                    </div>

                    <p className={`text-[10.5px] font-medium leading-normal ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Dores musculares e peso acumulado nas pernas de treinos anteriores. 0 é pernas completamente leves e soltas; 10 é dor incapacitante com alto risco de lesão.
                    </p>

                    <div className="grid grid-cols-6 sm:grid-cols-11 gap-1 pt-1">
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => {
                        const isSelected = portalSoreness === val;
                        let activeColor = 'bg-emerald-500 text-slate-950 ring-2 ring-emerald-400 font-black';
                        if (val >= 2 && val <= 3) activeColor = 'bg-teal-500 text-slate-950 ring-2 ring-teal-400 font-black';
                        if (val >= 4 && val <= 5) activeColor = 'bg-amber-500 text-slate-950 ring-2 ring-amber-400 font-black';
                        if (val >= 6 && val <= 7) activeColor = 'bg-orange-500 text-white ring-2 ring-orange-400 font-black';
                        if (val >= 8 && val <= 10) activeColor = 'bg-rose-500 text-white ring-2 ring-rose-400 font-black';

                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setPortalSoreness(val)}
                            className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              isSelected
                                ? activeColor
                                : isLight
                                  ? 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                                  : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>

                    <div className={`text-[10px] font-bold p-2.5 rounded-xl border flex items-center justify-between ${
                      isLight ? 'bg-slate-100 border-slate-200 text-slate-700' : 'bg-white/5 border-white/5 text-slate-300'
                    }`}>
                      <span>Percepção:</span>
                      <span className="font-black italic">
                        {portalSoreness <= 1 && '🏃 0 a 1 - Sem dores / Pernas leves e 100% livres'}
                        {portalSoreness >= 2 && portalSoreness <= 3 && '🦵 2 a 3 - Leve / Fadiga residual comum de treino'}
                        {portalSoreness >= 4 && portalSoreness <= 5 && '🩹 4 a 5 - Moderada / Músculos rígidos ou pesados'}
                        {portalSoreness >= 6 && portalSoreness <= 7 && '⚡ 6 a 7 - Forte / Incômodo ao descer escadas ou correr'}
                        {portalSoreness >= 8 && portalSoreness <= 9 && '⚠️ 8 a 9 - Intensa / Limitação mecânica evidente'}
                        {portalSoreness === 10 && '🚨 10 - Incapacitante / Risco de lesão muscular'}
                      </span>
                    </div>

                    {/* Mapeamento Anatômico de Dor (quando houver dor relatada > 0) */}
                    {portalSoreness > 0 && (
                      <ReadinessPainSelector
                        isLight={isLight}
                        painType={portalSorenessType}
                        onPainTypeChange={setPortalSorenessType}
                        selectedRegions={portalSorenessRegions}
                        onSelectedRegionsChange={(nextRegions) => {
                          setPortalSorenessRegions(nextRegions);
                          if (nextRegions.length > 0 && portalSorenessLocation !== 'none') {
                            setPortalSorenessLocation('none');
                          }
                        }}
                        legacyTextFallback={portalSorenessLocation}
                        onClearLegacyFallback={() => setPortalSorenessLocation('none')}
                      />
                    )}

                    <div className={`flex justify-between text-[9px] font-bold px-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      <span>0 - Sem Dores / Pernas Livres</span>
                      <span>10 - Dor Incapacitante / Travado</span>
                    </div>
                  </div>

                  {/* 5. HUMOR PARA TREINO & MOTIVAÇÃO: 0 a 10 */}
                  <div className={`space-y-2 p-4 rounded-2xl border ${
                    isLight ? 'bg-[#eefcf7] border-[#ccf2e5]' : 'bg-slate-950/70 border-teal-500/20'
                  }`}>
                    <div className="flex items-center justify-between">
                      <label className={`text-xs font-black uppercase tracking-wide flex items-center gap-1.5 ${isLight ? 'text-teal-700' : 'text-teal-300'}`}>
                        <Smile className="w-3.5 h-3.5 text-teal-500" />
                        5. Humor para Treino & Motivação (0 a 10)
                      </label>
                      <span className={`text-xs font-black px-2.5 py-0.5 rounded-lg font-mono border ${
                        isLight ? 'bg-teal-500/10 text-teal-700 border-teal-300/40' : 'bg-teal-500/10 text-teal-300 border-teal-500/20'
                      }`}>
                        {portalMood}/10
                      </span>
                    </div>

                    <p className={`text-[10.5px] font-medium leading-normal ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Sua disposição psicológica e entusiasmo para calçar o tênis e treinar hoje. 0 é total apatia ou aversão; 10 é motivação máxima e foco absoluto na sessão.
                    </p>

                    <div className="grid grid-cols-6 sm:grid-cols-11 gap-1 pt-1">
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => {
                        const isSelected = portalMood === val;
                        let activeColor = 'bg-emerald-500 text-slate-950 ring-2 ring-emerald-400 font-black';
                        if (val >= 7 && val <= 8) activeColor = 'bg-teal-500 text-slate-950 ring-2 ring-teal-400 font-black';
                        if (val >= 5 && val <= 6) activeColor = 'bg-amber-500 text-slate-950 ring-2 ring-amber-400 font-black';
                        if (val >= 3 && val <= 4) activeColor = 'bg-orange-500 text-white ring-2 ring-orange-400 font-black';
                        if (val >= 0 && val <= 2) activeColor = 'bg-rose-500 text-white ring-2 ring-rose-400 font-black';

                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setPortalMood(val)}
                            className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              isSelected
                                ? activeColor
                                : isLight
                                  ? 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                                  : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                            }`}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>

                    <div className={`text-[10px] font-bold p-2.5 rounded-xl border flex items-center justify-between ${
                      isLight ? 'bg-slate-100 border-slate-200 text-slate-700' : 'bg-white/5 border-white/5 text-slate-300'
                    }`}>
                      <span>Percepção:</span>
                      <span className="font-black italic">
                        {portalMood === 10 && '🔥 10 - Foco Total / Motivação & Garra Máxima'}
                        {portalMood >= 8 && portalMood <= 9 && '⚡ 8 a 9 - Super Animado / Disposto e confiante'}
                        {portalMood >= 6 && portalMood <= 7 && '🏃 6 a 7 - Motivação Normal / Pronto para o treino'}
                        {portalMood >= 4 && portalMood <= 5 && '😐 4 a 5 - Desânimo Leve / Precisa de esforço para iniciar'}
                        {portalMood >= 2 && portalMood <= 3 && '🥱 2 a 3 - Muito Desanimado / Forçando para ir'}
                        {portalMood >= 0 && portalMood <= 1 && '🛑 0 a 1 - Sem Vontade Nenhuma / Bloqueio total'}
                      </span>
                    </div>

                    <div className={`flex justify-between text-[9px] font-bold px-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      <span>0 - Sem Vontade / Desanimado</span>
                      <span>10 - Motivação & Foco Máximo</span>
                    </div>
                  </div>

                  {/* 6. NÍVEL DE HIDRATAÇÃO & FC REPOUSO (Pilares Fisiológicos Complementares) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className={`space-y-2 p-4 rounded-2xl border ${
                      isLight ? 'bg-cyan-50/50 border-cyan-200/80' : 'bg-slate-950/70 border-cyan-500/20'
                    }`}>
                      <div className="flex items-center justify-between">
                        <label className={`text-xs font-black uppercase tracking-wide flex items-center gap-1.5 ${isLight ? 'text-cyan-800' : 'text-cyan-300'}`}>
                          💧 6. Hidratação Corporal (0 a 10)
                        </label>
                        <span className={`text-xs font-black px-2 py-0.5 rounded-lg font-mono border ${
                          isLight ? 'bg-cyan-500/10 text-cyan-800 border-cyan-300/40' : 'bg-cyan-500/10 text-cyan-300 border-cyan-500/20'
                        }`}>
                          {portalHydration}/10
                        </span>
                      </div>
                      <div className="grid grid-cols-6 gap-1.5 pt-1">
                        {[0, 2, 4, 6, 8, 10].map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setPortalHydration(val)}
                            className={`min-h-[44px] py-2 rounded-lg text-xs font-bold border text-center transition-all tabular-nums ${
                              portalHydration === val
                                ? 'bg-cyan-500 text-white font-black ring-2 ring-cyan-400'
                                : isLight ? 'bg-white text-slate-600 border-slate-200' : 'bg-slate-900 text-slate-300 border-white/10'
                            }`}
                          >
                            {val}
                          </button>
                        ))}
                      </div>
                      <p className={`text-[9.5px] font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        {portalHydration >= 8 ? '💧 Excelente hidratação (urina clara)' : portalHydration >= 5 ? '🥛 Hidratação moderada' : '⚠️ Desidratado / Beba água antes de correr'}
                      </p>
                    </div>

                    <div className={`space-y-2 p-4 rounded-2xl border ${
                      isLight ? 'bg-rose-50/40 border-rose-200/80' : 'bg-slate-950/70 border-rose-500/20'
                    }`}>
                      <label className={`text-xs font-black uppercase tracking-wide flex items-center gap-1.5 ${isLight ? 'text-rose-800' : 'text-rose-300'}`}>
                        ❤️ FC de Repouso ao Acordar
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          placeholder="Ex: 52"
                          min="35"
                          max="160"
                          value={portalRestingHR}
                          onChange={(e) => setPortalRestingHR(e.target.value)}
                          aria-label="Frequência Cardíaca de Repouso em bpm"
                          className={`w-full p-2 rounded-xl text-xs font-black border ${
                            isLight ? 'bg-white border-slate-300 text-slate-800' : 'bg-slate-900 border-white/10 text-white'
                          }`}
                        />
                        <span className={`text-xs font-bold uppercase ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>bpm</span>
                      </div>
                      <p className={`text-[9.5px] font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Elevações de +5 a +8 bpm acima da sua média indicam estresse ou fadiga acumulada.
                      </p>
                    </div>
                  </div>

                  {portalSaveError&&<p role="alert" className="text-sm text-red-700 dark:text-red-300">{portalSaveError}</p>}
                  {activeAthlete?.gender==='female' && <MenstrualReadinessFields value={portalCycle} onChange={setPortalCycle}/>}

                  {/* PREVIEW DO SCORE CALCULADO */}
                  {(() => {
                    const sleepHoursPct = Math.min(100, Math.max(0, Math.round((portalSleepHours / 8) * 100)));
                    const sleepQualityPct = Math.min(100, Math.max(0, (portalSleep / 10) * 100));
                    const stressPct = Math.min(100, Math.max(0, ((10 - portalStress) / 10) * 100));
                    const sorenessPct = Math.min(100, Math.max(0, ((10 - portalSoreness) / 10) * 100));
                    const moodPct = Math.min(100, Math.max(0, (portalMood / 10) * 100));

                    const previewScore = Math.round(
                      (sleepQualityPct * 0.25) + 
                      (sleepHoursPct * 0.20) + 
                      (sorenessPct * 0.20) + 
                      (stressPct * 0.20) + 
                      (moodPct * 0.15)
                    );

                    const status = previewScore >= 85 ? '🚀 Prontidão Excelente' : previewScore >= 70 ? '⚡ Boa Prontidão' : previewScore >= 40 ? '🧘 Prontidão Moderada' : '😴 Prontidão Baixa';
                    const statusColor = previewScore >= 85 ? 'text-emerald-600 dark:text-emerald-400' : previewScore >= 70 ? 'text-teal-600 dark:text-teal-400' : previewScore >= 40 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400';

                    return (
                      <div className={`p-4 rounded-2xl border flex items-center justify-between ${
                        isLight ? 'bg-slate-100 border-slate-200' : 'bg-gradient-to-r from-slate-950 to-slate-900 border-white/10'
                      }`}>
                        <div>
                          <span className={`text-[9px] font-black uppercase tracking-wider block ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            Score de Prontidão Estimado
                          </span>
                          <span className={`text-sm sm:text-base font-black uppercase italic ${statusColor}`}>
                            {status}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className={`text-2xl font-black font-mono ${isLight ? 'text-slate-800' : 'text-white'}`}>
                            {previewScore}%
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* BOTÕES DE AÇÃO DO FORMULÁRIO */}
                <div className={`flex gap-2 pt-4 border-t ${isLight ? 'border-slate-100' : 'border-white/10'}`}>
                  <button
                    type="button"
                    onClick={handleSavePortalReadiness}
                    disabled={portalIsSubmitting}
                    className="flex-1 py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs uppercase italic tracking-wider shadow-lg flex items-center justify-center gap-2 transition-all active:scale-98 disabled:opacity-50 cursor-pointer"
                  >
                    {portalIsSubmitting ? <Loader2 className="w-4 h-4 animate-spin text-slate-950" /> : <Check className="w-4 h-4" />}
                    <span>Gravar Prontidão</span>
                  </button>

                  {(() => {
                    const hasEntry = (activeAthlete?.readinessHistory || []).some(entry => entry.date === portalDate);
                    if (!hasEntry) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => handleDeleteReadiness(portalDate)}
                        disabled={portalIsSubmitting}
                        className="py-3.5 px-4 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/30 font-black text-xs uppercase italic tracking-wider transition-colors cursor-pointer"
                      >
                        Excluir
                      </button>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() => setShowPortalForm(false)}
                    className={`py-3.5 px-4 rounded-xl font-bold text-xs uppercase transition-colors cursor-pointer ${
                      isLight 
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-600' 
                        : 'bg-white/5 hover:bg-white/10 text-slate-300'
                    }`}
                  >
                    Fechar
                  </button>
                </div>

                {/* HISTÓRICO & GRÁFICOS (EXPANSÍVEL) */}
                <div className="pt-2 border-t border-white/5">
                  <button
                    type="button"
                    onClick={() => setShowHistoryInModal(!showHistoryInModal)}
                    className="w-full py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white text-[11px] font-bold uppercase italic flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                      {showHistoryInModal ? 'Ocultar Gráficos e Histórico' : 'Ver Gráficos de Evolução & Histórico de Prontidão'}
                    </span>
                    <span>{showHistoryInModal ? '▲' : '▼'}</span>
                  </button>

                  {showHistoryInModal && (
                    <div className="space-y-4 pt-3">
                      {/* Gráfico da Prontidão */}
                      {(() => {
                        const history = activeAthlete?.readinessHistory || [];
                        if (history.length === 0) {
                          return (
                            <p className="text-xs text-slate-400 text-center py-4 italic">
                              Nenhum histórico de prontidão registrado ainda.
                            </p>
                          );
                        }

                        const chartData = [...history]
                          .slice(0, 10)
                          .reverse()
                          .map(entry => {
                            const [y, m, d] = entry.date.split('-');
                            return {
                              label: `${d}/${m}`,
                              Score: entry.readinessScore,
                              Sono: (entry.sleepHours || 8) * 10,
                            };
                          });

                        return (
                          <div className={`p-4 rounded-2xl border space-y-2 ${
                            isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/70 border-slate-800'
                          }`}>
                            <p className={`text-[10px] font-black uppercase tracking-widest italic ${
                              isLight ? 'text-emerald-700' : 'text-emerald-400'
                            }`}>
                              📈 Evolução da Prontidão (Score %)
                            </p>
                            <div className="h-40 w-full font-mono text-[10px]">
                              <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={chartData} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                                  <defs>
                                    <linearGradient id="colorScoreModal" x1="0" y1="0" x2="0" y2="1">
                                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.4}/>
                                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0}/>
                                    </linearGradient>
                                  </defs>
                                  <CartesianGrid strokeDasharray="3 3" stroke={isLight ? '#cbd5e1' : '#334155'} vertical={false} />
                                  <XAxis 
                                    dataKey="label" 
                                    axisLine={false}
                                    tickLine={false} 
                                    tick={{ fill: isLight ? '#1e293b' : '#ffffff', fontSize: 10, fontWeight: 800 }} 
                                  />
                                  <YAxis 
                                    domain={[0, 100]} 
                                    axisLine={false}
                                    tickLine={false} 
                                    tick={{ fill: isLight ? '#334155' : '#e2e8f0', fontSize: 10, fontWeight: 700 }} 
                                  />
                                  <Tooltip 
                                    contentStyle={{ 
                                      backgroundColor: isLight ? '#ffffff' : '#0f172a', 
                                      borderColor: isLight ? '#cbd5e1' : '#334155', 
                                      borderRadius: '12px',
                                      color: isLight ? '#0f172a' : '#f8fafc'
                                    }}
                                    labelStyle={{ color: isLight ? '#0f172a' : '#ffffff', fontWeight: 'bold' }}
                                    itemStyle={{ color: isLight ? '#059669' : '#34d399', fontWeight: 'bold' }}
                                  />
                                  <Area type="monotone" dataKey="Score" stroke="#10b981" strokeWidth={2.5} fillOpacity={1} fill="url(#colorScoreModal)" />
                                </AreaChart>
                              </ResponsiveContainer>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Lista de Registros Anteriores */}
                      {(() => {
                        const history = activeAthlete?.readinessHistory || [];
                        if (history.length === 0) return null;

                        return (
                          <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                            {history.map((entry) => {
                              const [y, m, d] = entry.date.split('-');
                              const dateStr = `${d}/${m}/${y}`;
                              const scoreColor = entry.readinessScore >= 70 ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' : 
                                                 entry.readinessScore >= 40 ? 'text-amber-400 bg-amber-500/10 border-amber-500/20' : 
                                                 'text-rose-400 bg-red-500/10 border-red-500/20';

                              return (
                                <div 
                                  key={entry.id} 
                                  className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-950/70 border border-white/5 hover:border-emerald-500/30 transition-all"
                                >
                                  <div className="flex items-start gap-2 min-w-0 flex-1 basis-56">
                                    <div className={`text-[10px] font-black px-2 py-1 rounded-lg border flex items-center justify-center ${scoreColor}`}>
                                      {entry.readinessScore}%
                                    </div>
                                    <div>
                                      <p className="text-xs font-black text-white italic">{dateStr}</p>
                                      <p className="text-[9px] text-slate-400 font-medium">
                                        Sono: {entry.sleepHours !== undefined ? `${entry.sleepHours}h` : 'N/A'}{entry.bedTime && entry.wakeTime ? ` (${entry.bedTime}➔${entry.wakeTime})` : ''} • Qualidade: {entry.sleepScore ?? 'N/A'}/10 • Dor: {entry.sorenessScore ?? 'N/A'}/10{entry.sorenessScore > 0 && entry.sorenessType ? ` (${formatPainTypeLabel(entry.sorenessType, 'short')})` : ''}{entry.sorenessLocation && entry.sorenessLocation !== 'none' ? ` [${entry.sorenessLocation}]` : ''} • Estresse: {entry.stressScore ?? 'N/A'}/10 • Humor: {entry.moodScore ?? 'N/A'}/10
                                      </p>
                                      {activeAthlete?.gender==='female'&&<MenstrualReadinessSummary value={entry}/>}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setPortalDate(entry.date)}
                                      className="px-2 py-1 bg-white/5 hover:bg-emerald-500/10 text-slate-400 hover:text-emerald-400 rounded-lg text-[9px] font-black uppercase transition-colors"
                                    >
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteReadiness(entry.date)}
                                      className="p-1 text-slate-500 hover:text-red-400 transition-colors rounded-lg"
                                      title="Excluir"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>
            </div>,
            document.body
          )}

      <div className="lg:col-span-7 lg:order-1 space-y-6">
      {/* Card Destaque: Treino de Hoje */}
      <PortalScheduleStatus state={scheduleState} coach={userRole==='coach'} isLight={isLight} loading={isLoading} failed={planLoadError} onRefresh={()=>void refreshData()} onCalendar={()=>document.getElementById('portal-training-calendar')?.scrollIntoView({behavior:'smooth'})} onPrescription={()=>navigate('/periodization?publishWeek=current')} onFreeRun={()=>document.querySelector<HTMLButtonElement>('[data-start-free-run]')?.click()}/>
      {!todayWorkout&&latestCompleted&&<section className={`mx-2 p-5 rounded-3xl border space-y-3 ${isLight?'bg-white border-slate-200 text-slate-800':'bg-slate-900 border-slate-700 text-slate-100'}`}><h2 className="font-black uppercase italic text-sm">Último treino realizado · {latestCompleted.date.split('-').reverse().join('/')}</h2><p className="font-bold">{latestCompleted.workout.type}</p><p className="text-sm">{latestCompleted.workout.customDescription}</p><button type="button" className="px-4 py-3 rounded-xl border border-emerald-500/40 font-bold text-xs uppercase" onClick={()=>openWorkoutModal(latestCompleted.weekIndex,latestCompleted.dayIndex,latestCompleted.workout)}>Ver / editar detalhes</button></section>}
      {todayWorkout&&!isLoading&&(
      <div className="relative group prorun-today-wrap">
        {planLoadError&&<p className="relative z-10 p-3 text-xs font-bold text-emerald-600 dark:text-emerald-300">Programação salva no aparelho · atualização pendente</p>}
        <div className={`prorun-today-glow absolute -inset-1.5 rounded-[2.5rem] blur-md opacity-50 group-hover:opacity-75 transition duration-1000 animate-pulse ${
          todayWorkout?.workout.type === 'Prova' 
            ? 'bg-gradient-to-r from-amber-500 via-orange-600 to-red-600' 
            : 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-600'
        }`}></div>
        <div data-prorun-today className={`prorun-today-card relative rounded-[2.2rem] p-5 sm:p-8 shadow-2xl overflow-hidden border transition-all duration-500 ${
          isLight
            ? todayWorkout?.workout.type === 'Prova'
              ? 'bg-gradient-to-br from-amber-50 via-white to-amber-50 border-amber-300 shadow-[0_15px_30px_rgba(245,158,11,0.15)] text-slate-800'
              : 'bg-gradient-to-br from-emerald-50 via-white to-emerald-50 border-emerald-300 shadow-[0_15px_30px_rgba(16,185,129,0.15)] text-slate-800'
            : todayWorkout?.workout.type === 'Prova'
              ? 'bg-gradient-to-br from-slate-950 via-amber-950 to-slate-950 border-amber-500 shadow-[0_0_30px_rgba(245,158,11,0.4)] text-white'
              : 'bg-gradient-to-br from-emerald-950 via-slate-950 to-emerald-950 border-emerald-500 shadow-[0_0_30px_rgba(16,185,129,0.4)] text-white'
        }`}>
          <div className={`absolute top-0 right-0 p-4 transition-opacity ${isLight ? 'opacity-[0.03]' : 'opacity-5'}`}>
             <Trophy className="w-32 h-32 rotate-12 text-current" />
          </div>
          
          <div className="relative z-10">
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <div className={`px-3 py-1 text-[9px] font-black uppercase rounded-lg italic tracking-tighter flex items-center gap-1.5 flex-wrap ${
                todayWorkout?.workout.type === 'Prova'
                  ? isLight ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-amber-500 text-slate-950'
                  : isLight ? 'bg-emerald-100 text-emerald-950 border border-emerald-300 font-black' : 'bg-emerald-500 text-emerald-950 font-black'
              }`}>
                <span>{todayWorkout?.workout.type.toUpperCase().includes('PROVA') ? 'Dia de Prova 🏁' : (todayWorkout?.isDescanso ? 'Recuperação' : 'Treino de Hoje')}</span>
                {todayWorkout && (
                  <span className="opacity-70 font-black">
                    ({formatWorkoutDateShort(parseDateString(todayWorkout.date))})
                  </span>
                )}
              </div>
              {todayWorkout?.workout.completed && (
                <div className={`flex items-center gap-1 font-black text-[9px] uppercase italic ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                  <CheckCircle className="w-3 h-3" /> Concluído
                </div>
              )}
              {hasRecordedGpsRoute(todayWorkout?.workout.gpsRoute) && (
                <div className={`flex items-center gap-1 px-2 py-0.5 rounded-md font-black text-[8px] uppercase italic border ${
                  isLight 
                    ? 'text-emerald-800 bg-emerald-50 border-emerald-300/40' 
                    : 'text-emerald-300 bg-emerald-500/20 border-emerald-400/30'
                }`}>
                  <Navigation className="w-2.5 h-2.5" /> Rota GPS Gravada ({formatDistance(todayWorkout.workout.gpsRoute.totalDistanceKm)} km)
                </div>
              )}
              {todayWorkout?.workout.completed && (() => {
                const resolvedShoeId = getWorkoutShoeId(todayWorkout.workout);
                const resolvedShoeName = getWorkoutShoeName(todayWorkout.workout);
                if (!resolvedShoeId && !resolvedShoeName) return null;
                const matched = resolvedShoeId
                  ? (activeAthlete?.shoes || []).find(s => s.id === resolvedShoeId)
                  : undefined;
                const shoeLabel = matched ? formatShoeLabel(matched) : resolvedShoeName;
                return shoeLabel ? (
                  <div className={`flex items-center gap-1 px-2 py-0.5 rounded-md font-black text-[8px] uppercase italic border ${
                    isLight
                      ? 'text-slate-800 bg-white border-slate-300'
                      : 'text-slate-200 bg-white/10 border-white/15'
                  }`}>
                    <Footprints className="w-2.5 h-2.5 text-emerald-500" /> {shoeLabel}
                  </div>
                ) : null;
              })()}
            </div>
 
            <h2 className={`text-3xl font-black italic uppercase tracking-tighter mb-2 leading-tight ${
              todayWorkout?.workout.type === 'Prova' 
                ? isLight ? 'text-amber-800' : 'text-amber-400' 
                : isLight ? 'text-emerald-800' : 'text-emerald-400'
            }`}>
              {todayWorkout ? todayWorkout.workout.type : 'Sem treino programado'}
            </h2>
            
            <p className={`text-sm font-semibold mb-8 leading-relaxed line-clamp-3 ${
              isLight ? 'text-slate-700' : 'text-slate-100'
            }`}>
              {todayWorkout?.workout.type.toUpperCase().includes('PROVA') 
                ? 'Hoje é o grande dia! Coloque em prática tudo o que treinou. Boa prova!' 
                : (todayWorkout ? todayWorkout.workout.customDescription : 'Você pode registrar sua atividade na opção Corrida livre.')}
            </p>
 
            {todayWorkout?.workout.structuredWorkout && !todayWorkout.workout.completed && (
              <div className={`mb-6 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-[11px] font-black uppercase italic tracking-wider border shadow-xs ${
                isLight 
                  ? 'bg-emerald-50 text-emerald-850 border-emerald-200/60' 
                  : 'bg-white/10 backdrop-blur-md text-emerald-300 border-white/20'
              }`}>
                <Timer className={`w-3.5 h-3.5 shrink-0 ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`} />
                <span>DETALHADA: {formatStructuredWorkoutSummary(todayWorkout.workout.structuredWorkout)}</span>
              </div>
            )}

            {todayWorkout?.workout.completed && todayWorkout.workout.type !== 'Descanso' && (
              <div className={`mb-6 p-4 rounded-2xl border ${
                isLight ? 'bg-white/80 border-emerald-200/80 shadow-xs' : 'bg-white/5 border-white/10'
              }`}>
                {isStrengthWorkoutType(todayWorkout.workout.type) ? (
                  <div className="grid grid-cols-3 gap-2 text-center [&>div]:min-w-0 [&>div>span]:break-words">
                    <div>
                      <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Tempo</span>
                      <span className={`text-sm sm:text-base font-black italic ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                        {todayWorkout.workout.actualDuration || (todayWorkout.workout.durationMinutes ? `${todayWorkout.workout.durationMinutes}:00` : '45:00')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Intensidade</span>
                      <span className={`text-sm sm:text-base font-black italic ${isLight ? 'text-slate-800' : 'text-white'}`}>
                        PSE {todayWorkout.workout.rpe || 6}/10
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Carga (sRPE)</span>
                      <span className={`text-sm sm:text-base font-black italic ${isLight ? 'text-amber-700' : 'text-amber-400'}`}>
                        {(() => {
                          const durSec = todayWorkout.workout.actualDuration
                            ? parseDurationStringToSeconds(todayWorkout.workout.actualDuration)
                            : ((todayWorkout.workout.durationMinutes || 45) * 60);
                          const durMin = Math.max(1, Math.round(durSec / 60));
                          return `${durMin * (todayWorkout.workout.rpe || 6)} UA`;
                        })()}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 text-center [&>div]:min-w-0 [&>div>span]:break-words">
                    <div>
                      <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Distância</span>
                      <span className={`text-sm sm:text-base font-black italic ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                        {todayWorkout.workout.actualDistance !== undefined 
                          ? `${formatDistance(todayWorkout.workout.actualDistance)} km`
                          : (todayWorkout.workout.distance ? `${formatDistance(todayWorkout.workout.distance)} km` : '--')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Tempo</span>
                      <span className={`text-sm sm:text-base font-black italic ${isLight ? 'text-slate-800' : 'text-white'}`}>
                        {todayWorkout.workout.actualDuration || (todayWorkout.workout.durationMinutes ? `${todayWorkout.workout.durationMinutes} min` : '--')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Ritmo / FC</span>
                      <span className={`text-sm sm:text-base font-black italic ${isLight ? 'text-slate-800' : 'text-white'}`}>
                        {todayWorkout.workout.actualDistance && todayWorkout.workout.actualDuration
                          ? calculatePace(String(todayWorkout.workout.actualDistance), todayWorkout.workout.actualDuration)
                          : (todayWorkout.workout.avgHeartRate ? `${todayWorkout.workout.avgHeartRate} bpm` : 'Concluído')}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {todayWorkout && todayWorkout.workout.type !== 'Descanso' && (
              todayWorkout.workout.completed ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const isStrength = isStrengthWorkoutType(todayWorkout.workout.type);
                      const distKm = isStrength ? 0 : (todayWorkout.workout.actualDistance || todayWorkout.workout.distance || 0);
                      const durSec = todayWorkout.workout.actualDuration 
                        ? parseDurationStringToSeconds(todayWorkout.workout.actualDuration) 
                        : (todayWorkout.workout.gpsRoute?.totalDurationSeconds || todayWorkout.workout.gpsRoute?.durationSeconds || (isStrength ? 2700 : ((distKm * 300) || 1800)));
                      const pace = isStrength ? '--' : calculatePace(String(distKm), todayWorkout.workout.actualDuration || formatSecondsToTimeString(durSec));
                      setShareWorkoutData({
                        title: todayWorkout.workout.customDescription?.slice(0, 45) || `${todayWorkout.workout.type || 'Treino'}`,
                        athleteName: activeAthlete?.name,
                        date: todayWorkout.workout.date || new Date().toLocaleDateString('pt-BR'),
                        distanceKm: distKm,
                        durationSeconds: durSec,
                        avgPace: pace,
                        elevationGainMeters: todayWorkout.workout.gpsRoute?.elevationGainMeters || todayWorkout.workout.route?.elevationGainMeters,
                        avgHeartRate: todayWorkout.workout.avgHeartRate || todayWorkout.workout.gpsRoute?.avgHeartRate || todayWorkout.workout.route?.avgHeartRate,
                        route: isStrength ? undefined : shareScheduledRoute(todayWorkout.workout.gpsRoute || todayWorkout.workout.route),
                        workoutType: todayWorkout.workout.type,
                        workoutDescription: todayWorkout.workout.customDescription,
                        initialBackgroundType: 'transparent',
                        initialPhotoUrl: (todayWorkout.workout as any).photoUrl || (todayWorkout.workout as any).imageUrl || undefined,
                        rpe: todayWorkout.workout.rpe,
                        exercisesCount: todayWorkout.workout.exercises?.length || 0,
                        structuredWorkout: resolveStructuredWorkoutForShare(todayWorkout.workout),
                        completedSteps: todayWorkout.workout.gpsRoute?.completedSteps || todayWorkout.workout.route?.completedSteps,
                        weather: normalizeWorkoutWeather(todayWorkout.workout.gpsRoute?.weather || todayWorkout.workout.route?.weather)
                      });
                    }}
                    className="w-full font-black py-4 rounded-2xl flex items-center justify-center gap-2.5 bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-400 hover:to-teal-400 text-white shadow-lg shadow-emerald-500/25 transition-all active:scale-[0.98] uppercase italic tracking-wider text-xs sm:text-sm cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>POSTAR / COMPARTILHAR TREINO</span>
                  </button>
                  <button 
                    type="button"
                    onClick={() => openWorkoutModal(todayWorkout.weekIndex, todayWorkout.dayIndex, todayWorkout.workout)}
                    className={`w-full font-black py-4 rounded-2xl flex items-center justify-center gap-2 border transition-all active:scale-[0.98] uppercase italic tracking-wider text-xs sm:text-sm cursor-pointer ${
                      isLight
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                        : 'bg-slate-800 text-slate-200 border-white/10 hover:bg-slate-700'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    <span>VER / EDITAR DETALHES</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button 
                    type="button"
                    onClick={() => openWorkoutModal(todayWorkout.weekIndex, todayWorkout.dayIndex, todayWorkout.workout)}
                    className={`flex-1 font-black py-4 rounded-2xl flex items-center justify-center gap-3 shadow-2xl transition-all active:scale-[0.98] uppercase italic tracking-wider text-xs sm:text-sm cursor-pointer ${
                      isLight
                        ? 'bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-emerald-500/20'
                        : 'bg-gradient-to-r from-emerald-400 via-emerald-300 to-teal-400 hover:from-emerald-300 hover:to-teal-300 text-slate-950 scale-[1.01] shadow-emerald-500/30'
                    }`}
                  >
                    <Zap className={`w-5 h-5 animate-bounce ${isLight ? 'fill-white text-white' : 'fill-slate-950 text-slate-950'}`} />
                    <span>INICIAR TREINO DE HOJE</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenAthleteReschedule(todayWorkout.weekIndex, todayWorkout.dayIndex, todayWorkout.workout)}
                    className={`px-4 py-3.5 rounded-2xl border flex items-center justify-center gap-2 font-black text-xs uppercase tracking-wider transition-all cursor-pointer ${
                      isLight 
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300' 
                        : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                    }`}
                    title="Mudar data / Reagendar treino para outro dia"
                  >
                    <Calendar className="w-4 h-4 text-emerald-500" />
                    <span>Mudar Data</span>
                  </button>
                </div>
              )
            )}
          </div>
        </div>
      </div>

      )}
      </div>
      </div>

      <FreeRunPanel key={activeAthlete.id} athlete={activeAthlete} compact />

      {(yesterdayWorkout || tomorrowWorkout) && (
      <div className={`px-2 grid grid-cols-1 ${yesterdayWorkout && tomorrowWorkout ? 'lg:grid-cols-2' : ''} gap-6 items-start`}>
      {/* Treino de Ontem (Acesso Rápido para Visualizar, Editar e Postar) */}
      {yesterdayWorkout && (
        <div className={`p-5 rounded-[2rem] border transition-all ${
          isLight 
            ? 'bg-gradient-to-br from-slate-50 via-white to-blue-50/40 border-slate-200/90 shadow-sm' 
            : 'bg-gradient-to-br from-slate-900 via-slate-900/95 to-blue-950/40 border-white/10 shadow-lg'
        }`}>
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <span className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider ${
                isLight ? 'bg-blue-100 text-blue-900 border border-blue-200' : 'bg-blue-900/60 text-blue-300 border border-blue-700/40'
              }`}>
                Treino de Ontem
              </span>
              {athletePlan?.startDate && (
                <span className="text-[10px] font-extrabold text-slate-500">
                  ({formatWorkoutDateShort(parseDateString(yesterdayWorkout.date))})
                </span>
              )}
            </div>
            {yesterdayWorkout.workout.completed && (
              <span className={`inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md ${
                isLight ? 'text-emerald-700 bg-emerald-50 border border-emerald-200' : 'text-emerald-400 bg-emerald-950/60 border border-emerald-700/40'
              }`}>
                <CheckCircle className="w-3 h-3" /> Concluído
              </span>
            )}
          </div>

          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h4 className={`text-base font-black uppercase italic tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {yesterdayWorkout.workout.type}
              </h4>
              <p className={`text-xs font-medium line-clamp-1 mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                {yesterdayWorkout.workout.customDescription || (yesterdayWorkout.isDescanso ? 'Descanso programado' : 'Treino realizado')}
              </p>
            </div>
            {hasRecordedGpsRoute(yesterdayWorkout.workout.gpsRoute) && (
              <div className={`shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-xl text-[9px] font-black uppercase italic border ${
                isLight ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
              }`}>
                <Navigation className="w-3 h-3" /> Rota GPS ({formatDistance(yesterdayWorkout.workout.gpsRoute.totalDistanceKm)} km)
              </div>
            )}
          </div>

          {(yesterdayWorkout.workout.actualDistance || yesterdayWorkout.workout.distance || yesterdayWorkout.workout.completed) && (
            <div className={`mb-3 p-3 rounded-2xl border grid grid-cols-3 gap-2 text-center [&>div]:min-w-0 [&>div>span]:break-words ${
              isLight ? 'bg-white border-slate-200/70 shadow-xs' : 'bg-black/20 border-white/5'
            }`}>
              {isStrengthWorkoutType(yesterdayWorkout.workout.type) ? (
                <>
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Tempo</span>
                    <span className={`text-xs sm:text-sm font-black italic ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                      {yesterdayWorkout.workout.actualDuration || (yesterdayWorkout.workout.durationMinutes ? `${yesterdayWorkout.workout.durationMinutes}:00` : '45:00')}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Intensidade</span>
                    <span className={`text-xs sm:text-sm font-black italic ${isLight ? 'text-slate-800' : 'text-white'}`}>
                      PSE {yesterdayWorkout.workout.rpe || 6}/10
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Carga (sRPE)</span>
                    <span className={`text-xs sm:text-sm font-black italic ${isLight ? 'text-amber-700' : 'text-amber-400'}`}>
                      {(() => {
                        const durSec = yesterdayWorkout.workout.actualDuration
                          ? parseDurationStringToSeconds(yesterdayWorkout.workout.actualDuration)
                          : ((yesterdayWorkout.workout.durationMinutes || 45) * 60);
                        const durMin = Math.max(1, Math.round(durSec / 60));
                        return `${durMin * (yesterdayWorkout.workout.rpe || 6)} UA`;
                      })()}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Distância</span>
                    <span className={`text-xs sm:text-sm font-black italic ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                      {yesterdayWorkout.workout.actualDistance !== undefined 
                        ? `${formatDistance(yesterdayWorkout.workout.actualDistance)} km`
                        : (yesterdayWorkout.workout.distance ? `${formatDistance(yesterdayWorkout.workout.distance)} km` : '--')}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Tempo</span>
                    <span className={`text-xs sm:text-sm font-black italic ${isLight ? 'text-slate-800' : 'text-white'}`}>
                      {yesterdayWorkout.workout.actualDuration || (yesterdayWorkout.workout.durationMinutes ? `${yesterdayWorkout.workout.durationMinutes} min` : '--')}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-black uppercase text-slate-400 block mb-0.5">Ritmo / FC</span>
                    <span className={`text-xs sm:text-sm font-black italic ${isLight ? 'text-slate-800' : 'text-white'}`}>
                      {yesterdayWorkout.workout.actualDistance && yesterdayWorkout.workout.actualDuration
                        ? calculatePace(String(yesterdayWorkout.workout.actualDistance), yesterdayWorkout.workout.actualDuration)
                        : (yesterdayWorkout.workout.avgHeartRate ? `${yesterdayWorkout.workout.avgHeartRate} bpm` : 'OK')}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                const isStrength = isStrengthWorkoutType(yesterdayWorkout.workout.type);
                const distKm = isStrength ? 0 : (yesterdayWorkout.workout.actualDistance || yesterdayWorkout.workout.distance || 0);
                const durSec = yesterdayWorkout.workout.actualDuration 
                  ? parseDurationStringToSeconds(yesterdayWorkout.workout.actualDuration) 
                  : (yesterdayWorkout.workout.gpsRoute?.totalDurationSeconds || (isStrength ? 2700 : ((distKm * 300) || 1800)));
                const pace = isStrength ? '--' : calculatePace(String(distKm), yesterdayWorkout.workout.actualDuration || formatSecondsToTimeString(durSec));
                setShareWorkoutData({
                  title: yesterdayWorkout.workout.customDescription?.slice(0, 45) || `${yesterdayWorkout.workout.type || 'Treino'}`,
                  athleteName: activeAthlete?.name,
                  date: yesterdayWorkout.workout.date || new Date().toLocaleDateString('pt-BR'),
                  distanceKm: distKm,
                  durationSeconds: durSec,
                  avgPace: pace,
                  elevationGainMeters: yesterdayWorkout.workout.gpsRoute?.elevationGainMeters || yesterdayWorkout.workout.route?.elevationGainMeters,
                  avgHeartRate: yesterdayWorkout.workout.avgHeartRate || yesterdayWorkout.workout.gpsRoute?.avgHeartRate || yesterdayWorkout.workout.route?.avgHeartRate,
                  route: isStrength ? undefined : shareScheduledRoute(yesterdayWorkout.workout.gpsRoute || yesterdayWorkout.workout.route),
                  workoutType: yesterdayWorkout.workout.type,
                  workoutDescription: yesterdayWorkout.workout.customDescription,
                  initialBackgroundType: 'transparent',
                  initialPhotoUrl: (yesterdayWorkout.workout as any).photoUrl || (yesterdayWorkout.workout as any).imageUrl || undefined,
                  rpe: yesterdayWorkout.workout.rpe,
                  exercisesCount: yesterdayWorkout.workout.exercises?.length || 0,
                  structuredWorkout: resolveStructuredWorkoutForShare(yesterdayWorkout.workout),
                  completedSteps: yesterdayWorkout.workout.gpsRoute?.completedSteps || yesterdayWorkout.workout.route?.completedSteps,
                  weather: normalizeWorkoutWeather(yesterdayWorkout.workout.gpsRoute?.weather || yesterdayWorkout.workout.route?.weather)
                });
              }}
              className="w-full font-black py-3 rounded-xl flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-md shadow-emerald-500/20 uppercase italic tracking-wider text-xs cursor-pointer active:scale-95 transition-all"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>POSTAR / COMPARTILHAR</span>
            </button>
            <button
              type="button"
              onClick={() => openWorkoutModal(yesterdayWorkout.weekIndex, yesterdayWorkout.dayIndex, yesterdayWorkout.workout)}
              className={`w-full font-black py-3 rounded-xl flex items-center justify-center gap-2 border uppercase italic tracking-wider text-xs cursor-pointer active:scale-95 transition-all ${
                isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-white/10'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              <span>VER / EDITAR TREINO</span>
            </button>
          </div>
        </div>
      )}

      {/* Próximo Treino (Menos Ênfase) */}
      {tomorrowWorkout && (
        <div className="p-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl flex items-center justify-between group hover:bg-white dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
             onClick={() => openWorkoutModal(tomorrowWorkout.weekIndex, tomorrowWorkout.dayIndex, tomorrowWorkout.workout)}>
          <div className="flex items-center gap-4">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-xl shadow-sm ${tomorrowWorkout.isDescanso ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-500 dark:text-blue-400' : 'bg-emerald-100 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'}`}>
              {tomorrowWorkout.isDescanso ? '🧘' : '👟'}
            </div>
            <div>
              <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest italic flex items-center gap-1.5 flex-wrap">
                <span>Amanhã {tomorrowWorkout.weekIndex !== todayWorkout?.weekIndex ? `• Semana ${allWeeks[tomorrowWorkout.weekIndex]?.weekNumber}` : ''}</span>
                {athletePlan?.startDate && (
                  <span className="text-emerald-600 dark:text-emerald-400 bg-emerald-100/50 dark:bg-emerald-500/10 px-1.5 py-0.5 rounded text-[8px] font-extrabold whitespace-nowrap">
                    ({formatWorkoutDateShort(parseDateString(tomorrowWorkout.date))})
                  </span>
                )}
              </p>
              <h4 className="text-sm font-black text-slate-700 dark:text-slate-100 uppercase italic tracking-tighter">{tomorrowWorkout.workout.type}</h4>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold text-slate-400 italic">Ver detalhes</span>
            <PlayCircle className="w-5 h-5 text-slate-300 dark:text-slate-600 group-hover:text-emerald-500 transition-colors" />
          </div>
        </div>
      )}
      </div>
      )}

      {/* Metas Ativas */}
      <div className="bg-white dark:bg-slate-900 rounded-[2rem] p-6 border border-slate-100 dark:border-white/5 shadow-sm overflow-hidden">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-black text-slate-800 dark:text-white text-xs uppercase italic tracking-tighter flex items-center gap-2">
            <Flag className="w-4 h-4 text-emerald-500" /> Suas Metas
          </h3>
          <button 
            onClick={() => setShowGoalModal(true)}
            className="min-h-[36px] text-[9px] font-black text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-3 py-1.5 rounded-lg border border-emerald-100 dark:border-emerald-500/20 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-colors uppercase italic"
          >
            + Nova Meta
          </button>
        </div>
        <div className="flex gap-4 overflow-x-auto pb-4 no-scrollbar">
          {(!activeAthlete.gamification?.goals || activeAthlete.gamification.goals.filter(g => !g.completed).length === 0) ? (
            <div className="flex-shrink-0 w-full p-4 bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-dashed border-slate-200 dark:border-white/10 text-center">
              <p className="text-[10px] font-bold text-slate-400 italic">Nenhuma meta ativa. Defina novos desafios!</p>
            </div>
          ) : (
            activeAthlete.gamification.goals.filter(g => !g.completed).map(goal => (
              <div key={goal.id} className="flex-shrink-0 w-48 p-4 bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-100 dark:border-white/5 relative">
                <p className="text-[8px] font-black text-slate-400 uppercase italic mb-1">{goal.type}</p>
                <h4 className="text-xs font-black text-slate-800 dark:text-white italic uppercase mb-2 line-clamp-1">{goal.title}</h4>
                <div className="flex justify-between items-end mb-1 tabular-nums">
                  <span className="text-[9px] font-black text-emerald-600 dark:text-emerald-400 italic">{goal.currentValue} / {goal.targetValue}</span>
                  <span className="text-[7px] font-bold text-slate-400 italic">PV: {new Date(goal.deadline).toLocaleDateString()}</span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-emerald-500 rounded-full"
                    style={{ width: `${Math.min(100, (goal.currentValue / goal.targetValue) * 100)}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Conquistas Recentes */}
      {activeAthlete.gamification?.achievements && activeAthlete.gamification.achievements.length > 0 && (
        <div className="bg-slate-900/50 rounded-[2rem] p-6 border border-white/5 shadow-xl backdrop-blur-sm">
          <h3 className="font-black text-white text-xs uppercase italic tracking-tighter flex items-center gap-2 mb-4">
            <Trophy className="w-4 h-4 text-emerald-400" /> Conquistas Recentes
          </h3>
          <div className="flex gap-3 overflow-x-auto pb-2 no-scrollbar">
            {activeAthlete.gamification.achievements.slice(-5).reverse().map(achievement => (
              <button 
                key={achievement.id} 
                onClick={() => setSelectedAchievement(achievement)}
                className="flex-shrink-0 flex flex-col items-center gap-1 group transition-all"
              >
                <div className="w-14 h-14 bg-emerald-500/10 rounded-2xl flex items-center justify-center text-2xl shadow-sm group-hover:scale-110 group-hover:bg-emerald-500/20 border border-white/5 transition-all">
                  {achievement.icon}
                </div>
                <span className="text-[8px] font-black text-slate-300 italic text-center w-14 leading-tight truncate">{achievement.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Integração Bidirecional Strava & Garmin */}
      <div className={`rounded-[2rem] p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isLight ? 'bg-white border-slate-200 text-slate-900 shadow-sm' : 'bg-slate-900 border-white/10 text-white shadow-sm'
      }`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-orange-500/15 text-orange-500 flex items-center justify-center shrink-0">
            <Watch className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-black uppercase italic tracking-tight">
              Strava &amp; Garmin
            </h3>
            <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              Importe corridas do relógio e envie seus treinos do ProRun
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {athletePlan && athletePlan.weeks?.length > 0 && currentWeek && (
            <button
              type="button"
              onClick={() => setShowGarminWeekModal(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Semana .FIT / Garmin
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowStravaModal(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
          >
            Sincronizar / Exportar
          </button>
        </div>
      </div>

      {/* Resumo Semanal Mini - Constância da Semana */}
      <div className="bg-white dark:bg-slate-900 rounded-[2rem] p-6 border border-slate-100 dark:border-white/5 shadow-sm space-y-5">
        <div className="flex justify-between items-center flex-wrap gap-2">
          <div>
            <h3 className="font-black text-slate-800 dark:text-white text-xs uppercase italic tracking-tighter flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-500" /> Constância da Semana {currentWeek?.weekNumber ? `• Semana ${currentWeek.weekNumber}` : ''}
            </h3>
            {currentWeek?.weekNumber === 8 && (
              <p className="text-[8px] font-bold text-emerald-600 uppercase italic mt-1 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full w-fit">
                Semana da Prova
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1 rounded-full uppercase italic border border-emerald-100 dark:border-emerald-500/20 tabular-nums">
              {weeklyProgress.completed}/{weeklyProgress.total} Concluídos
            </span>
            <button
              type="button"
              onClick={() => navigate('/progress')}
              className="text-[10px] font-black text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 px-2.5 py-1 rounded-full border border-slate-200 dark:border-white/10 transition-colors"
            >
              Ver evolução
            </button>
          </div>
        </div>

        {/* Metas Semanal e Mensal em KM */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className={`p-3.5 rounded-2xl border space-y-2 ${isLight ? 'bg-slate-50 border-slate-200/80' : 'bg-slate-950/70 border-white/5'}`}>
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className={isLight ? 'text-slate-600' : 'text-slate-300'}>Meta semanal (km)</span>
              <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatDistance(consistencyGoals.weekly.completedKm)} / {formatDistance(consistencyGoals.weekly.plannedKm)} km
              </span>
            </div>
            <div className={`h-2 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${Math.min(100, consistencyGoals.weekly.kmPct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              <span>{consistencyGoals.weekly.kmPct}% concluído</span>
              <span>{consistencyGoals.weekly.remainingKm > 0 ? `Faltam ${formatDistance(consistencyGoals.weekly.remainingKm)} km` : 'Meta batida'}</span>
            </div>
          </div>

          <div className={`p-3.5 rounded-2xl border space-y-2 ${isLight ? 'bg-slate-50 border-slate-200/80' : 'bg-slate-950/70 border-white/5'}`}>
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className={isLight ? 'text-slate-600' : 'text-slate-300'}>Meta mensal ({consistencyGoals.monthly.monthLabel})</span>
              <span className="font-black text-sky-600 dark:text-sky-400 tabular-nums">
                {formatDistance(consistencyGoals.monthly.completedKm)} / {formatDistance(consistencyGoals.monthly.plannedKm)} km
              </span>
            </div>
            <div className={`h-2 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
              <div
                className="h-full rounded-full bg-sky-500 transition-all duration-500"
                style={{ width: `${Math.min(100, consistencyGoals.monthly.kmPct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              <span>{consistencyGoals.monthly.completedSessions}/{consistencyGoals.monthly.plannedSessions} sessões</span>
              <span>{consistencyGoals.monthly.kmPct}% do mês</span>
            </div>
          </div>
        </div>
        
        {/* Barra dos 7 Dias da Semana com Cores do Treino Proposto */}
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((dayInitial, i) => {
            const today = getAppNow();
            const currentDayIndex = today.getDay() === 0 ? 6 : today.getDay() - 1;
            const isToday = i === currentDayIndex;
            const dayDate = getWorkoutDateString(progressWeekDate, 0, i);
            const freeToday = weeklyFreeRuns.filter(run => run.date === dayDate);
            const dayPlanned = activities.filter(a => !a.isFreeRun && a.visible && a.date === dayDate);
            const prescribed =
              dayPlanned.find(a => a.type !== 'Descanso') ||
              dayPlanned[0] ||
              (currentWeek?.workouts.length === 7 && !currentWeek.workouts[i]?.date ? currentWeek.workouts[i] : undefined);
            const hasPrescribed = Boolean(prescribed && prescribed.type !== 'Descanso');
            const workout = freeToday.length && !hasPrescribed ? freeToday[0] : prescribed;
            const plannedDayKm = dayPlanned.reduce((sum, a) => sum + (Number(a.distance) || 0), 0);
            const completedDayKm = dayPlanned.filter(a => a.completed).reduce((sum, a) => sum + activityDistance(a), 0);
            const freeRunKm = freeToday.reduce((sum, run) => sum + activityDistance(run), 0);
            const prescribedDisplayKm =
              completedDayKm > 0 ? completedDayKm : (prescribed?.completed ? activityDistance(prescribed) : (plannedDayKm || prescribed?.distance || 0));
            const displayedKm = hasPrescribed ? prescribedDisplayKm : freeRunKm;
            const theme = getWorkoutTypeTheme(workout?.type);
            const hasCompletedPrescribed =
              dayPlanned.some(a => a.completed && a.type !== 'Descanso') || Boolean(hasPrescribed && prescribed?.completed);
            const isCompleted = hasPrescribed ? hasCompletedPrescribed : freeToday.length > 0;
            const hasPendingFreeRun = hasPrescribed && !hasCompletedPrescribed && freeToday.length > 0;
            const isRest = !hasPrescribed && !freeToday.length;
            const originalWeekIndex = allWeeks.findIndex(p => p.weekNumber === currentWeek?.weekNumber);
            const targetWeekIndex = prescribed && 'weekIndex' in prescribed && typeof (prescribed as any).weekIndex === 'number'
              ? (prescribed as any).weekIndex
              : originalWeekIndex;
            const targetDayIndex = prescribed && 'dayIndex' in prescribed && typeof (prescribed as any).dayIndex === 'number'
              ? (prescribed as any).dayIndex
              : i;
            const weekdaysFull = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
            const dayTooltip = hasPendingFreeRun
              ? `${weekdaysFull[i]}: ${workout?.type || 'Treino'} pendente${prescribedDisplayKm ? ` (${formatDistance(prescribedDisplayKm)} KM prescrito)` : ''} · ${freeToday.length} atividade${freeToday.length > 1 ? 's' : ''} livre${freeToday.length > 1 ? 's' : ''}${freeRunKm ? ` (${formatDistance(freeRunKm)} KM)` : ''}`
              : `${weekdaysFull[i]}: ${freeToday.length && !hasPrescribed ? 'Atividade livre concluída · ' : ''}${workout?.type || 'Descanso'} ${displayedKm ? `(${formatDistance(displayedKm)} KM)` : ''}`;

            return (
              <button
                key={i}
                type="button"
                onClick={() => {
                  if (prescribed && workout === prescribed && targetWeekIndex >= 0) {
                    if (currentWeek) {
                      setSelectedDayPerWeek(prev => ({ ...prev, [currentWeek.weekNumber]: i }));
                    }
                    openWorkoutModal(targetWeekIndex, targetDayIndex, workout);
                  }
                }}
                className={`flex flex-col items-center gap-2 p-1 rounded-2xl transition-all group relative cursor-pointer ${
                  isToday 
                    ? 'ring-2 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-900 scale-[1.03] z-10' 
                    : 'hover:scale-[1.02]'
                }`}
                title={dayTooltip}
              >
                {/* Caixinha do Dia estilizada com a cor do treino proposto */}
                <div 
                  className={`w-full aspect-square rounded-xl flex flex-col items-center justify-between p-1.5 transition-all border-2 relative overflow-hidden shadow-sm ${theme.cardBg}`}
                >
                  {/* Selo HOJE */}
                  {isToday && (
                    <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping z-10" />
                  )}

                  {/* Indicador discreto de atividade livre separada quando o treino prescrito ainda está pendente */}
                  {hasPendingFreeRun && (
                    <span className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-emerald-500 ring-1 ring-white/80 z-10" />
                  )}

                  {/* Letra do Dia */}
                  <span className="text-[10px] sm:text-xs font-black uppercase italic leading-none pt-0.5">
                    {dayInitial}
                  </span>

                  {/* Código / Ícone do Treino Proposto */}
                  <div className="flex flex-col items-center leading-none pb-0.5 w-full">
                    <span className="text-[7px] sm:text-[8px] font-black tracking-tighter uppercase italic opacity-95 truncate max-w-full">
                      {theme.code}
                    </span>
                    {displayedKm > 0 && !isRest ? (
                      <span className="text-[6px] font-extrabold opacity-80 hidden sm:inline">
                        {formatDistance(displayedKm)}k
                      </span>
                    ) : null}
                  </div>

                  {/* Badge de Concluído que Preserva a Cor do Treino Proposto */}
                  {isCompleted && (
                    <div className="absolute inset-0 bg-emerald-600/25 backdrop-blur-[0.5px] flex items-center justify-center">
                      <div className="bg-emerald-500 text-white p-0.5 rounded-full shadow-md shadow-emerald-500/40 ring-1 ring-white/50 animate-fade-in">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </div>
                    </div>
                  )}
                </div>

                {/* Marcador / Ponto de Status Inferior */}
                <div className="flex items-center justify-center gap-1 h-2">
                  {isCompleted ? (
                    <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)] scale-110" />
                  ) : hasPendingFreeRun ? (
                    <>
                      <div className={`w-2 h-2 rounded-full ${theme.dotColor} opacity-90`} />
                      <div className="w-1.5 h-1.5 rounded-full border border-emerald-500 bg-emerald-500/30" />
                    </>
                  ) : isRest ? (
                    <div className="w-1.5 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 opacity-50" />
                  ) : (
                    <div className={`w-2 h-2 rounded-full ${theme.dotColor} opacity-90`} />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Legenda Dinâmica dos Treinos Propostos da Semana */}
        {currentWeek?.workouts && (
          <div className="pt-3 border-t border-slate-100 dark:border-white/5 flex flex-wrap items-center gap-2 text-[10px]">
            <span className="text-slate-400 font-bold uppercase tracking-wider text-[9px] mr-1">
              Legenda da semana:
            </span>
            {Array.from(new Set(currentWeek.workouts.map((w: any) => w.type || 'Descanso'))).map((type: any) => {
              const theme = getWorkoutTypeTheme(type);
              return (
                <span 
                  key={type}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-[9px] font-black uppercase italic ${theme.cardBg}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${theme.dotColor}`} />
                  <span>{theme.name}</span>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Navegação de Semanas Moderna */}
      <div id="portal-training-calendar" className="pt-4 px-2 scroll-mt-4">
        <h3 className="font-black text-slate-400 text-[10px] uppercase tracking-[0.2em] mb-6 italic">Cronograma Completo</h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {visibleWeeks.slice().reverse().map((week, wIdx) => {
             const originalWeekIndex = allWeeks.findIndex(p => p.weekNumber === week.weekNumber);
             const isCurrentWeek = currentWeek?.weekNumber === week.weekNumber;
             const weekCalendarStart = resolveWeekCalendarStart(athletePlan, originalWeekIndex);
             const weekActivities = weekCalendarStart
               ? (activityWeeks.find(item => item.weekStart === weekStart(weekCalendarStart))?.workouts || [])
               : week.workouts;
             const plannedWeekActivities = weekCalendarStart
               ? weekActivities.filter((curr: any) => !curr.isFreeRun)
               : week.workouts;
             const weekPlannedKm = (plannedWeekActivities || []).reduce((acc: number, curr: any) => {
               const d = Number(curr.distance) || 0;
               return acc + (isNaN(d) ? 0 : d);
             }, 0);
             const weekRealKm = (weekActivities || []).reduce((acc: number, curr: any) => {
               if (curr.completed) {
                 const d = curr.actualDistance !== undefined && curr.actualDistance !== null && curr.actualDistance !== ''
                   ? Number(String(curr.actualDistance).replace(',', '.'))
                   : (Number(curr.distance) || 0);
                 return acc + (isNaN(d) ? 0 : d);
               }
               return acc;
             }, 0);
             const formattedRealKm = Math.round(weekRealKm * 10) / 10;
             const formattedPlannedKm = Math.round(weekPlannedKm * 10) / 10;
             const completionPct = formattedPlannedKm > 0 ? Math.min(100, Math.round((formattedRealKm / formattedPlannedKm) * 100)) : 0;

             const calendarSlots = weekCalendarStart
               ? [0, 1, 2, 3, 4, 5, 6].map((slotIdx) => {
                   const slotDate = getWorkoutDateString(weekCalendarStart, 0, slotIdx);
                   const slotPlanned = (plannedWeekActivities || []).filter((a: any) => a.date === slotDate);
                   const slotWorkout =
                     slotPlanned.find((a: any) => a.type !== 'Descanso') ||
                     slotPlanned[0] ||
                     (week.workouts.length === 7 && !week.workouts[slotIdx]?.date ? week.workouts[slotIdx] : { type: 'Descanso', distance: 0, date: slotDate });
                   const openWIdx = slotWorkout && typeof (slotWorkout as any).weekIndex === 'number' ? (slotWorkout as any).weekIndex : originalWeekIndex;
                   const openDIdx = slotWorkout && typeof (slotWorkout as any).dayIndex === 'number' ? (slotWorkout as any).dayIndex : slotIdx;
                   const canOpen = slotPlanned.length > 0 || (week.workouts.length === 7 && !week.workouts[slotIdx]?.date);
                   return { slotIdx, slotDate, workout: slotWorkout, openWIdx, openDIdx, canOpen };
                 })
               : week.workouts.map((workout: any, slotIdx: number) => ({
                   slotIdx,
                   slotDate: workout?.date || '',
                   workout,
                   openWIdx: originalWeekIndex,
                   openDIdx: slotIdx,
                   canOpen: true,
                 }));

             return (
               <div key={wIdx} className={`rounded-[2rem] p-6 border transition-all ${isCurrentWeek ? 'bg-white border-emerald-500 shadow-lg shadow-emerald-500/5 ring-4 ring-emerald-500/5' : 'bg-slate-50 border-slate-100'}`}>
                  <div className="flex justify-between items-center flex-wrap gap-2 mb-4">
                    <div className="flex flex-col gap-1 xs:flex-row xs:items-center xs:gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-black uppercase italic ${isCurrentWeek ? 'text-emerald-600' : 'text-slate-500'}`}>Semana {week.weekNumber}</span>
                        {isCurrentWeek && <span className="bg-emerald-500 text-white text-[7px] font-black px-2 py-0.5 rounded-full uppercase italic">Atual</span>}
                      </div>
                      {weekCalendarStart && (
                        <span className="text-[8px] text-slate-400 font-extrabold uppercase bg-slate-100 border border-slate-200/50 px-1.5 py-0.5 rounded-md italic">
                          📅 {formatWeekDateRange(weekCalendarStart, 0)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {formattedRealKm > 0 ? (
                        <>
                          <span className="text-[10px] font-black text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200/80 italic flex items-center gap-1 shadow-xs">
                            <CheckCircle className="w-3 h-3 text-emerald-600" />
                            <span>KM Real: {formattedRealKm} KM</span>
                          </span>
                          <span className="text-[9px] font-bold text-slate-400 bg-white px-2 py-0.5 rounded-lg border border-slate-100 italic">
                            Plano: {formattedPlannedKm} KM
                          </span>
                        </>
                      ) : (
                        <span className="text-[10px] font-black text-slate-600 bg-white px-2.5 py-0.5 rounded-lg border border-slate-200/60 italic">
                          Plano: {formattedPlannedKm} KM
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5 md:gap-2 mb-4">
                    {calendarSlots.map(({ slotIdx: dIdx, workout, openWIdx, openDIdx, canOpen }) => {
                      const theme = getWorkoutTypeTheme(workout.type);
                      const isCompleted = Boolean(workout.completed);
                      const isRest = workout.type === 'Descanso' || !workout.type;

                      return (
                        <button 
                          key={dIdx}
                          type="button"
                          onClick={() => {
                            setSelectedDayPerWeek(prev => ({ ...prev, [week.weekNumber]: dIdx }));
                            if (canOpen) {
                              openWorkoutModal(openWIdx, openDIdx, workout);
                            }
                          }}
                          className={`aspect-square rounded-xl flex flex-col items-center justify-center transition-all border-2 cursor-pointer ${
                            isCompleted 
                              ? 'bg-emerald-500 border-emerald-500 text-white shadow-md shadow-emerald-500/20' 
                              : isRest 
                                ? 'bg-slate-100 dark:bg-white/[0.03] border-slate-100 dark:border-white/5 text-slate-300 dark:text-slate-600' 
                                : `${theme.cardBg} hover:scale-105 shadow-xs`
                          }`}
                          title={`${workout.type || 'Descanso'} ${workout.distance ? `(${formatDistance(workout.distance)} KM)` : ''}`}
                        >
                          <span className={`text-[7px] font-black uppercase mb-0.5 ${
                            isCompleted ? 'text-white' : 'opacity-70'
                          }`}>
                            {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'][dIdx]}
                          </span>
                          {isCompleted ? (
                            <Check className="w-3 h-3 stroke-[3]" />
                          ) : workout.type === 'Prova' ? (
                            <span className="text-[10px] leading-none">🏁</span>
                          ) : isRest ? (
                            <div className="w-1 h-1 rounded-full bg-current opacity-20" />
                          ) : (
                            <span className="text-[7px] font-black uppercase tracking-tighter opacity-90 truncate max-w-full">
                              {theme.code}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* NOVO: Detalhe interativo do Dia Selecionado / Quilometragem & Descrição */}
                  {(() => {
                    const selDayIdx = selectedDayPerWeek[week.weekNumber] !== undefined ? selectedDayPerWeek[week.weekNumber] : 0;
                    const selectedSlot = calendarSlots[selDayIdx] || calendarSlots[0];
                    const wk = selectedSlot?.workout;
                    if (!wk) return null;
                    const weekdaysFull = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
                    const displayDate = selectedSlot?.slotDate || wk.date || '';
                    return (
                      <div className="mb-4 p-4 bg-white rounded-2xl border border-slate-100/80 space-y-2 shadow-sm animate-fade-in">
                        <div className="flex justify-between items-center flex-wrap gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[9px] font-black uppercase text-slate-400">{weekdaysFull[selectedSlot.slotIdx]}</span>
                            {displayDate && (
                              <span className="text-[8px] font-extrabold italic bg-emerald-50 text-emerald-600 border border-emerald-100/50 px-1.5 py-0.5 rounded-md">
                                {formatWorkoutDateShort(parseDateString(displayDate))}
                              </span>
                            )}
                          </div>
                          {wk.type !== 'Descanso' && (
                            <span className="text-[9px] font-black text-emerald-600 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-100/50 italic flex items-center justify-center gap-1">
                              {isStrengthWorkoutType(wk.type) ? (
                                <>
                                  💪{' '}
                                  <span>
                                    {wk.actualDuration || ((wk as any).durationMinutes ? `${(wk as any).durationMinutes} min` : 'Força')}
                                    {wk.completed && wk.rpe ? ` • PSE ${wk.rpe}/10` : ''}
                                  </span>
                                </>
                              ) : (
                                <>
                                  📏{' '}
                                  {wk.completed && wk.actualDistance !== undefined ? (
                                    <>
                                      <span className="line-through text-slate-400 font-medium mr-1">{wk.distance || 0} KM</span>
                                      <span>{formatDistance(wk.actualDistance)} KM Real</span>
                                    </>
                                  ) : (
                                    <span>{wk.distance || '--'} KM</span>
                                  )}
                                </>
                              )}
                            </span>
                          )}
                        </div>
                        <h4 className="text-xs font-black text-slate-700 uppercase italic tracking-tighter">{wk.type}</h4>
                        <p className="text-slate-500 text-[10px] font-medium leading-relaxed italic">
                          {wk.type === 'Descanso' 
                            ? 'Dia reservado para repouso absoluto, focado em recuperação muscular, mobilidade e hidratação.' 
                            : (wk.customDescription || 'Nenhuma descrição informada.')}
                        </p>
                      </div>
                    );
                  })()}

                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[9px] font-bold text-slate-400 italic px-1 flex-wrap gap-2">
                    <span>
                      Foco: <span className="text-emerald-600 uppercase font-black">{week.phase}</span>
                    </span>
                    <div className="flex items-center gap-2">
                      {formattedRealKm > 0 ? (
                        <span className="text-emerald-600 font-black flex items-center gap-1">
                          <CheckCircle className="w-3 h-3" />
                          <span>{formattedRealKm} KM concluídos ({completionPct}%)</span>
                        </span>
                      ) : (
                        <span className="text-slate-400 font-semibold">
                          Meta: {formattedPlannedKm} KM
                        </span>
                      )}
                    </div>
                  </div>
               </div>
             );
          })}
        </div>
      </div>

      {/* Seção de Evolução */}
      {(() => {
        const weeklyEvolutionData = activityWeeks.map(w => {
          const planned = (w.workouts || []).reduce((acc: number, curr: any) => acc + (Number(curr.distance) || 0), 0);
          const real = (w.workouts || []).reduce((acc: number, curr: any) => {
            if (curr.completed) {
              const d = curr.actualDistance !== undefined && curr.actualDistance !== null && curr.actualDistance !== ''
                ? Number(String(curr.actualDistance).replace(',', '.'))
                : (Number(curr.distance) || 0);
              return acc + (isNaN(d) ? 0 : d);
            }
            return acc;
          }, 0);
          const weekFreeRuns = athletePlan
            ? freeRunsInWeek(
                athletePlan,
                w.calendarStartDate || (athletePlan.startDate ? getWorkoutDateString(athletePlan.startDate, w.weekNumber - 1, 0) : '')
              )
            : [];
          const modalities = computeWeekModalityVolumes(w, weekFreeRuns);
          const kmReal = Math.round(real * 10) / 10;
          const kmPlanejado = Math.round(planned * 10) / 10;
          return {
            name: `S${w.weekNumber}`,
            kmReal,
            kmPlanejado,
            pct: kmPlanejado > 0 ? Math.round((kmReal / kmPlanejado) * 100) : null,
            modalities,
          };
        });
        const cycleModalities = computeCycleModalityVolumes(athletePlan, { visibleOnly: true });
        const evolutionBarSize = weeklyEvolutionData.length <= 3 ? 28 : weeklyEvolutionData.length <= 6 ? 20 : weeklyEvolutionData.length <= 10 ? 14 : 10;

        return (
          <div className={`rounded-[2rem] p-6 sm:p-8 border shadow-sm transition-all ${
            isLight ? 'bg-white border-slate-100' : 'bg-slate-900 border-slate-800'
          }`}>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-6">
              <h3 className={`font-black text-sm uppercase italic tracking-tighter flex items-center gap-2 ${
                isLight ? 'text-slate-800' : 'text-white'
              }`}>
                <TrendingUp className="text-emerald-500 w-5 h-5" /> Sua Evolução Semanal
              </h3>
              <ModalityVolumeStrip breakdown={cycleModalities} isLight={isLight} variant="compact" />
            </div>

            <div className="min-h-[260px] w-full" style={{ height: 260, width: '100%', minWidth: 0 }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={weeklyEvolutionData}
                  margin={{ top: 28, right: 12, left: 12, bottom: 5 }}
                  barGap={6}
                  barCategoryGap="24%"
                >
                  <defs>
                    <linearGradient id="weeklyRealGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" />
                      <stop offset="100%" stopColor="#059669" />
                    </linearGradient>
                    <linearGradient id="weeklyPlannedGradientLight" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#94a3b8" />
                      <stop offset="100%" stopColor="#cbd5e1" />
                    </linearGradient>
                    <linearGradient id="weeklyPlannedGradientDark" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#64748b" />
                      <stop offset="100%" stopColor="#475569" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isLight ? '#e2e8f0' : '#1e293b'} />
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isLight ? '#1e293b' : '#f8fafc', fontSize: 11, fontWeight: 900 }}
                  />
                  <YAxis hide domain={[0, (dataMax: number) => Math.max(5, Math.ceil(dataMax * 1.15))]} />
                  <Tooltip
                    cursor={{ fill: isLight ? 'rgba(241, 245, 249, 0.8)' : 'rgba(255, 255, 255, 0.05)', radius: 8 }}
                    content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0]?.payload;
                      return (
                        <div className={`rounded-2xl border px-3.5 py-2.5 shadow-lg text-[11px] font-bold space-y-1 ${
                          isLight
                            ? 'bg-white border-slate-200 text-slate-900'
                            : 'bg-slate-950 border-slate-700 text-slate-100'
                        }`}>
                          <p className="font-black text-xs mb-1">{label}</p>
                          <p className={`flex items-center justify-between gap-4 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                            <span className="inline-flex items-center gap-1.5">
                              <span className={`w-2.5 h-2.5 rounded-sm ${isLight ? 'bg-slate-400' : 'bg-slate-500'}`} />
                              Planejado
                            </span>
                            <span className="font-black tabular-nums">{row.kmPlanejado} KM</span>
                          </p>
                          <p className={`flex items-center justify-between gap-4 ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                            <span className="inline-flex items-center gap-1.5">
                              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                              Executado
                            </span>
                            <span className="font-black tabular-nums">{row.kmReal} KM</span>
                          </p>
                          {row.modalities?.hasMultisport && (
                            <div className={`pt-1 mt-1 border-t space-y-0.5 text-[10px] tabular-nums ${
                              isLight ? 'border-slate-100 text-slate-600' : 'border-slate-800 text-slate-300'
                            }`}>
                              {getModalitySummaryItems(row.modalities).map((item) => (
                                <p key={item.modality} className="flex items-center justify-between gap-4">
                                  <span>{item.label}</span>
                                  <span className="font-black">
                                    {formatDistance(item.actualKm)}/{formatDistance(item.plannedKm)} km
                                  </span>
                                </p>
                              ))}
                            </div>
                          )}
                          {row.pct !== null && (
                            <p className={`pt-1 mt-1 border-t flex items-center justify-between gap-4 text-[10px] ${
                              isLight ? 'border-slate-100 text-slate-500' : 'border-slate-800 text-slate-400'
                            }`}>
                              <span>Cumprimento</span>
                              <span className={`font-black tabular-nums ${isLight ? 'text-slate-800' : 'text-white'}`}>{row.pct}%</span>
                            </p>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="kmPlanejado"
                    name="Planejado"
                    fill={isLight ? 'url(#weeklyPlannedGradientLight)' : 'url(#weeklyPlannedGradientDark)'}
                    stroke={isLight ? '#64748b' : '#94a3b8'}
                    strokeOpacity={isLight ? 0.35 : 0.45}
                    strokeWidth={1}
                    radius={[8, 8, 0, 0]}
                    barSize={evolutionBarSize}
                  >
                    <LabelList
                      dataKey="kmPlanejado"
                      position="top"
                      formatter={(val: any) => (Number(val) > 0 ? String(val) : '')}
                      style={{ fill: isLight ? '#475569' : '#cbd5e1', fontSize: '11px', fontWeight: '900' }}
                      offset={8}
                    />
                  </Bar>
                  <Bar
                    dataKey="kmReal"
                    name="Executado"
                    fill="url(#weeklyRealGradient)"
                    radius={[8, 8, 0, 0]}
                    barSize={evolutionBarSize}
                  >
                    <LabelList
                      dataKey="kmReal"
                      position="top"
                      formatter={(val: any) => (Number(val) > 0 ? String(val) : '')}
                      style={{ fill: isLight ? '#047857' : '#34d399', fontSize: '11px', fontWeight: '900' }}
                      offset={8}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className={`flex flex-wrap items-center justify-center gap-5 text-[11px] font-bold mt-5 ${
              isLight ? 'text-slate-600' : 'text-slate-300'
            }`}>
              <span className="inline-flex items-center gap-1.5">
                <span className={`w-3 h-3 rounded-sm inline-block border ${
                  isLight ? 'bg-slate-400 border-slate-500/40' : 'bg-slate-500 border-slate-400/50'
                }`} aria-hidden="true" />
                Planejado (km previstos)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" aria-hidden="true" />
                Executado (km reais)
              </span>
            </div>
          </div>
        );
      })()}

      {activeAthlete?.gender==='female'&&<MenstrualReadinessSummary value={activeAthlete.lastReadiness||{}} date={activeAthlete.lastReadiness?.date} showEmpty/>}

      {/* SEÇÃO: CONTROLE DE PRONTIDÃO, QUALIDADE DE SONO, DOR E FADIGA (OPÇÃO 2) */}
      {(() => {
        const todayDateStr = getTodayDateString();
        const historyList = activeAthlete?.readinessHistory || [];
        const todayEntry = historyList.find(e => e.date === todayDateStr) || activeAthlete?.lastReadiness;
        const isTodayRegistered = historyList.some(e => e.date === todayDateStr);

        const currentScore = todayEntry?.readinessScore ?? null;
        const currentSleep = todayEntry?.sleepScore !== undefined ? todayEntry.sleepScore : null;
        const currentSleepHours = todayEntry?.sleepHours ?? null;
        const currentStress = todayEntry?.stressScore !== undefined ? todayEntry.stressScore : null;
        const currentSoreness = todayEntry?.sorenessScore !== undefined ? todayEntry.sorenessScore : null;
        const currentMood = todayEntry?.moodScore !== undefined ? todayEntry.moodScore : null;

        // Status esportivo da prontidão
        const getStatusData = (score: number | null) => {
          if (score === null) {
            return {
              label: 'Check-in Pendente',
              sublabel: 'AVALIAÇÃO DE HOJE PENDENTE',
              advice: 'Preencha o check-in de hoje para calcular sua prontidão e receber a recomendação ideal para o seu treino.',
              colorClass: 'text-amber-500',
              bgClass: isLight ? 'bg-amber-500/10 border-amber-500/20 text-amber-700' : 'bg-amber-500/10 border-amber-500/30 text-amber-400',
              gradient: 'from-amber-500/15 via-amber-500/5 to-transparent',
              badgeBorder: 'border-amber-500/30'
            };
          }
          if (score >= 85) {
            return {
              label: 'Excelente Prontidão',
              sublabel: 'PLANILHA 100% LIBERADA',
              advice: 'Recuperação neuromuscular excelente. Corpo e mente aptos para intensidade máxima, ritmo forte e tiros.',
              colorClass: 'text-emerald-500',
              bgClass: isLight ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400',
              gradient: 'from-emerald-500/15 via-emerald-500/5 to-transparent',
              badgeBorder: 'border-emerald-500/30'
            };
          }
          if (score >= 70) {
            return {
              label: 'Boa Prontidão',
              sublabel: 'LIBERADO PARA TREINAR',
              advice: 'Bom tônus muscular e descanso adequado. O treino planejado pode ser seguido normalmente com segurança.',
              colorClass: 'text-teal-500',
              bgClass: isLight ? 'bg-teal-500/10 border-teal-500/20 text-teal-700' : 'bg-teal-500/10 border-teal-500/30 text-teal-400',
              gradient: 'from-teal-500/15 via-teal-500/5 to-transparent',
              badgeBorder: 'border-teal-500/30'
            };
          }
          if (score >= 45) {
            return {
              label: 'Prontidão Moderada',
              sublabel: 'TREINAR COM CAUTELA',
              advice: 'Sinais leves de cansaço ou sono parcial. O treino pode ser executado, mas evite desgastes extremos se as pernas pesarem.',
              colorClass: 'text-amber-500',
              bgClass: isLight ? 'bg-amber-500/10 border-amber-500/20 text-amber-700' : 'bg-amber-500/10 border-amber-500/30 text-amber-400',
              gradient: 'from-amber-500/15 via-amber-500/5 to-transparent',
              badgeBorder: 'border-amber-500/30'
            };
          }
          return {
            label: 'Fadiga Elevada',
            sublabel: 'REGENERAÇÃO OU REPOUSO',
            advice: 'Fadiga acumulada detectada (sono insuficiente, dor muscular ou estresse). Recomendado treino regenerativo ou repouso ativo.',
            colorClass: 'text-rose-500',
            bgClass: isLight ? 'bg-rose-500/10 border-rose-500/20 text-rose-700' : 'bg-rose-500/10 border-rose-500/30 text-rose-400',
            gradient: 'from-rose-500/15 via-rose-500/5 to-transparent',
            badgeBorder: 'border-rose-500/30'
          };
        };

        const statusInfo = getStatusData(currentScore);

        // Gerar histórico dos últimos 7 dias
        const weekDays = [];
        const today = getAppNow();
        for (let i = 6; i >= 0; i--) {
          const d = new Date(today);
          d.setDate(today.getDate() - i);
          const dateString = getLocalDateString(d);
          const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
          const dayName = dayNames[d.getDay()];
          const dayFmt = `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}`;
          const isCurrent = i === 0;

          const entry = historyList.find(e => e.date === dateString);

          let dayKm = 0;
          activities.forEach((work: any) => {
              if (work.date === dateString && work.completed && work.type !== 'Descanso') {
                dayKm += activityDistance(work);
              }
          });

          const sleepN = entry?.sleepScore !== undefined ? entry.sleepScore : null;
          const stressN = entry?.stressScore !== undefined ? entry.stressScore : null;
          const sorenessN = entry?.sorenessScore !== undefined ? entry.sorenessScore : null;

          weekDays.push({
            dateString,
            name: isCurrent ? 'Hoje' : dayName,
            fullLabel: isCurrent ? `Hoje (${dayFmt})` : `${dayName} (${dayFmt})`,
            readiness: entry?.readinessScore !== undefined ? entry.readinessScore : (isCurrent && currentScore !== null ? currentScore : null),
            sleepPct: sleepN !== null ? sleepN * 10 : null,
            sleepScore: sleepN,
            sleepHours: entry?.sleepHours || null,
            fatiguePct: stressN !== null ? stressN * 10 : null,
            fatigueScore: stressN,
            sorenessPct: sorenessN !== null ? sorenessN * 10 : null,
            sorenessScore: sorenessN,
            km: Math.round(dayKm * 10) / 10,
            hasData: Boolean(entry)
          });
        }

        const registeredDays = weekDays.filter(d => d.readiness !== null);
        const avgReadiness = registeredDays.length > 0 
          ? Math.round(registeredDays.reduce((acc, cur) => acc + (cur.readiness || 0), 0) / registeredDays.length)
          : null;
        
        const daysWithSleep = weekDays.filter(d => d.sleepHours !== null && d.sleepHours > 0);
        const avgSleepHours = daysWithSleep.length > 0
          ? (daysWithSleep.reduce((acc, cur) => acc + (cur.sleepHours || 0), 0) / daysWithSleep.length).toFixed(1)
          : null;
        
        const totalKm7Days = Math.round(weekDays.reduce((acc, cur) => acc + cur.km, 0) * 10) / 10;

        return (
          <div className={`rounded-[2rem] p-6 sm:p-8 border shadow-sm space-y-6 transition-all ${
            isLight ? 'bg-white border-slate-100' : 'bg-slate-900 border-slate-800'
          }`}>
            {/* CABEÇALHO DO CONTROLE DE PRONTIDÃO */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                    <Activity className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className={`font-black text-sm uppercase italic tracking-tight ${isLight ? 'text-slate-800' : 'text-white'}`}>
                      Controle de Prontidão & Recuperação
                    </h3>
                    <p className={`text-[10px] font-bold uppercase tracking-wider ${isLight ? 'text-slate-500' : 'text-slate-300'}`}>
                      Qualidade de sono, dor muscular, fadiga e biomarcadores diários
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
                <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-bold ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-700' : 'bg-slate-800/80 border-slate-700 text-slate-200'
                }`}>
                  <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Hoje, {new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPortalDate(todayDateStr);
                    setShowPortalForm(true);
                  }}
                  className="py-2 px-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-[11px] uppercase italic tracking-wider shadow-md flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isTodayRegistered ? 'Atualizar Prontidão' : 'Registrar Prontidão'}</span>
                </button>
              </div>
            </div>

            {/* HERO BANNER: SCORE GERAL DE PRONTIDÃO */}
            <div className={`relative overflow-hidden rounded-[1.8rem] p-5 sm:p-6 border bg-gradient-to-br ${statusInfo.gradient} ${
              isLight ? 'border-slate-100 bg-slate-50/60' : 'border-white/10 bg-slate-950/50'
            }`}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 relative z-10">
                <div className="flex items-center gap-4">
                  <div className={`w-18 h-18 sm:w-20 sm:h-20 rounded-2xl flex flex-col items-center justify-center border shadow-inner ${
                    isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-white/15'
                  }`}>
                    <span className={`text-2xl sm:text-3xl font-black font-mono leading-none ${statusInfo.colorClass}`}>
                      {currentScore !== null ? `${currentScore}%` : '--'}
                    </span>
                    <span className={`text-[8px] font-black uppercase tracking-widest mt-1 ${isLight ? 'text-slate-500' : 'text-slate-300'}`}>
                      Score
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider border ${statusInfo.bgClass}`}>
                        {statusInfo.sublabel}
                      </span>
                      <span className={`text-[10px] font-bold italic ${
                        isTodayRegistered ? (isLight ? 'text-emerald-600' : 'text-emerald-400') : (isLight ? 'text-amber-600' : 'text-amber-400')
                      }`}>
                        {isTodayRegistered ? '• Check-in de hoje preenchido' : '• Check-in de hoje pendente'}
                      </span>
                    </div>
                    <h4 className={`text-base sm:text-lg font-black uppercase italic tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                      {statusInfo.label}
                    </h4>
                    <p className={`text-xs max-w-xl font-medium leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-200'}`}>
                      {statusInfo.advice}
                    </p>
                  </div>
                </div>

                <div className={`flex sm:flex-col items-end justify-between sm:justify-center border-t sm:border-t-0 sm:border-l pt-3 sm:pt-0 sm:pl-6 text-right ${
                  isLight ? 'border-slate-200/60' : 'border-white/10'
                }`}>
                  <span className={`text-[9px] font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-300'}`}>
                    Orientação de Carga
                  </span>
                  <span className={`text-xs font-black uppercase italic mt-0.5 ${statusInfo.colorClass}`}>
                    {currentScore === null ? 'Aguardando Avaliação' : currentScore >= 70 ? 'Carga Regular / Alta' : currentScore >= 45 ? 'Carga Moderada' : 'Regenerativo'}
                  </span>
                </div>
              </div>
            </div>

            {/* GRID DOS 4 PILARES: SONO, FADIGA, DOR, ESTRESSE */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {/* 1. QUALIDADE DO SONO */}
              <div className={`p-4 rounded-2xl border transition-all ${
                isLight ? 'bg-slate-50 border-slate-100 hover:border-indigo-200' : 'bg-slate-950/60 border-slate-800 hover:border-indigo-500/40'
              }`}>
                <div className="flex items-center justify-between mb-2.5">
                  <span className={`text-[10px] font-black uppercase italic tracking-wider flex items-center gap-1.5 ${
                    isLight ? 'text-indigo-600' : 'text-indigo-300'
                  }`}>
                    <Moon className="w-3.5 h-3.5" />
                    Sono
                  </span>
                  <span className={`text-[10px] font-mono font-black ${isLight ? 'text-indigo-600' : 'text-indigo-300'}`}>
                    {currentSleep !== null ? `${currentSleep}/10` : '--'}
                  </span>
                </div>
                
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className={`text-lg font-black font-mono leading-none ${isLight ? 'text-slate-800' : 'text-white'}`}>
                      {currentSleepHours ? `${currentSleepHours}h` : '--'}
                    </span>
                    <span className={`text-[9px] font-bold uppercase ${isLight ? 'text-slate-500' : 'text-slate-300'}`}>
                      {currentSleepHours && currentSleepHours >= 7 ? 'Tempo Ideal' : 'Horas de Repouso'}
                    </span>
                  </div>

                  <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
                    <div 
                      className="bg-indigo-500 h-full rounded-full transition-all"
                      style={{ width: `${currentSleep !== null ? Math.min(100, currentSleep * 10) : 0}%` }}
                    />
                  </div>

                  <p className={`text-[9.5px] font-medium leading-tight line-clamp-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                    {currentSleep !== null 
                      ? (currentSleep >= 8 ? 'Sono reparador profundo' : currentSleep >= 6 ? 'Descanso razoável' : 'Sono insuficiente / fragmentado')
                      : 'Não avaliado hoje'}
                  </p>
                </div>
              </div>

              {/* 2. NÍVEL DE FADIGA / CANSAÇO */}
              <div className={`p-4 rounded-2xl border transition-all ${
                isLight ? 'bg-slate-50 border-slate-100 hover:border-amber-200' : 'bg-slate-950/60 border-slate-800 hover:border-amber-500/40'
              }`}>
                <div className="flex items-center justify-between mb-2.5">
                  <span className={`text-[10px] font-black uppercase italic tracking-wider flex items-center gap-1.5 ${
                    isLight ? 'text-amber-600' : 'text-amber-300'
                  }`}>
                    <Zap className="w-3.5 h-3.5" />
                    Estresse / Fadiga
                  </span>
                  <span className={`text-[10px] font-mono font-black ${isLight ? 'text-amber-600' : 'text-amber-300'}`}>
                    {currentStress !== null ? `${currentStress}/10` : '--'}
                  </span>
                </div>
                
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className={`text-lg font-black font-mono leading-none ${isLight ? 'text-slate-800' : 'text-white'}`}>
                      {currentStress !== null 
                        ? (currentStress <= 3 ? 'Baixo' : currentStress <= 6 ? 'Moderado' : 'Alto')
                        : '--'}
                    </span>
                    <span className={`text-[9px] font-bold uppercase ${isLight ? 'text-slate-500' : 'text-slate-300'}`}>
                      Carga Mental & Física
                    </span>
                  </div>

                  <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
                    <div 
                      className={`h-full rounded-full transition-all ${
                        currentStress === null ? 'bg-slate-400' : currentStress <= 3 ? 'bg-emerald-500' : currentStress <= 6 ? 'bg-amber-500' : 'bg-rose-500'
                      }`}
                      style={{ width: `${currentStress !== null ? Math.min(100, currentStress * 10) : 0}%` }}
                    />
                  </div>

                  <p className={`text-[9.5px] font-medium leading-tight line-clamp-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                    {currentStress !== null 
                      ? (currentStress <= 3 ? 'Corpo leve e descansado' : currentStress <= 6 ? 'Cansaço físico tolerável' : 'Sobrecarga muscular acumulada')
                      : 'Não avaliado hoje'}
                  </p>
                </div>
              </div>

              {/* 3. NÍVEL DE DOR MUSCULAR */}
              <div className={`p-4 rounded-2xl border transition-all ${
                isLight ? 'bg-slate-50 border-slate-100 hover:border-rose-200' : 'bg-slate-950/60 border-slate-800 hover:border-rose-500/40'
              }`}>
                <div className="flex items-center justify-between mb-2.5">
                  <span className={`text-[10px] font-black uppercase italic tracking-wider flex items-center gap-1.5 ${
                    isLight ? 'text-rose-600' : 'text-rose-300'
                  }`}>
                    <Flame className="w-3.5 h-3.5" />
                    {currentSoreness && currentSoreness > 0 && todayEntry?.sorenessType
                      ? formatPainTypeLabel(todayEntry.sorenessType, 'short')
                      : 'Dor Muscular'}
                  </span>
                  <span className={`text-[10px] font-mono font-black ${isLight ? 'text-rose-600' : 'text-rose-300'}`}>
                    {currentSoreness !== null ? `${currentSoreness}/10` : '--'}
                  </span>
                </div>
                
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`text-lg font-black font-mono leading-none ${isLight ? 'text-slate-800' : 'text-white'}`}>
                      {currentSoreness !== null 
                        ? (currentSoreness <= 2 ? 'Nenhuma' : currentSoreness <= 5 ? 'Leve' : 'Intensa')
                        : '--'}
                    </span>
                    <span className={`text-[9px] font-bold uppercase truncate ${
                      todayEntry?.sorenessType === 'symptom' && currentSoreness && currentSoreness > 0
                        ? 'text-rose-500'
                        : isLight ? 'text-slate-500' : 'text-slate-300'
                    }`}>
                      {todayEntry?.sorenessType === 'symptom' && currentSoreness && currentSoreness > 0 ? 'Sintoma / Alerta' : 'Desconforto'}
                    </span>
                  </div>

                  <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
                    <div 
                      className={`h-full rounded-full transition-all ${
                        currentSoreness === null ? 'bg-slate-400' : currentSoreness <= 2 ? 'bg-emerald-500' : currentSoreness <= 5 ? 'bg-amber-500' : 'bg-rose-500'
                      }`}
                      style={{ width: `${currentSoreness !== null ? Math.min(100, currentSoreness * 10) : 0}%` }}
                    />
                  </div>

                  <p
                    className={`text-[9.5px] font-medium leading-tight line-clamp-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}
                    title={todayEntry?.sorenessLocation && todayEntry.sorenessLocation !== 'none' ? todayEntry.sorenessLocation : undefined}
                  >
                    {todayEntry?.sorenessLocation && todayEntry.sorenessLocation !== 'none' && currentSoreness && currentSoreness > 0
                      ? todayEntry.sorenessLocation
                      : currentSoreness !== null 
                      ? (currentSoreness <= 2 ? 'Músculos livres de dor' : currentSoreness <= 5 ? 'Dor pós-treino tolerável' : 'Dor aguda / requer atenção')
                      : 'Não avaliado hoje'}
                  </p>
                </div>
              </div>

              {/* 4. DISPOSIÇÃO & ESTRESSE */}
              <div className={`p-4 rounded-2xl border transition-all ${
                isLight ? 'bg-slate-50 border-slate-100 hover:border-teal-200' : 'bg-slate-950/60 border-slate-800 hover:border-teal-500/40'
              }`}>
                <div className="flex items-center justify-between mb-2.5">
                  <span className={`text-[10px] font-black uppercase italic tracking-wider flex items-center gap-1.5 ${
                    isLight ? 'text-teal-600' : 'text-teal-300'
                  }`}>
                    <Brain className="w-3.5 h-3.5" />
                    Disposição
                  </span>
                  <span className={`text-[10px] font-mono font-black ${isLight ? 'text-teal-600' : 'text-teal-300'}`}>
                    {currentMood !== null ? `${currentMood}/10` : '--'}
                  </span>
                </div>
                
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className={`text-lg font-black font-mono leading-none ${isLight ? 'text-slate-800' : 'text-white'}`}>
                      {currentMood !== null 
                        ? (currentMood >= 7 ? 'Alta' : currentMood >= 4 ? 'Normal' : 'Baixa')
                        : '--'}
                    </span>
                    <span className={`text-[9px] font-bold uppercase ${isLight ? 'text-slate-500' : 'text-slate-300'}`}>
                      Foco Mental
                    </span>
                  </div>

                  <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
                    <div 
                      className="bg-teal-500 h-full rounded-full transition-all"
                      style={{ width: `${currentMood !== null ? Math.min(100, currentMood * 10) : 0}%` }}
                    />
                  </div>

                  <p className={`text-[9.5px] font-medium leading-tight line-clamp-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                    {currentMood !== null 
                      ? (currentMood >= 7 ? 'Motivado para treinar forte' : currentMood >= 4 ? 'Foco estável' : 'Desmotivado / mentalmente cansado')
                      : 'Não avaliado hoje'}
                  </p>
                </div>
              </div>
            </div>

            {/* GRÁFICO SEMANAL ANALÍTICO DOS ÚLTIMOS 7 DIAS (OPÇÃO 2) */}
            <div className={`p-5 sm:p-6 rounded-[1.8rem] border space-y-4 ${
              isLight ? 'bg-slate-50/80 border-slate-200/80' : 'bg-slate-950/70 border-slate-800'
            }`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className={`text-xs font-black uppercase italic tracking-wider flex items-center gap-2 ${
                    isLight ? 'text-slate-800' : 'text-white'
                  }`}>
                    <TrendingUp className="w-4 h-4 text-emerald-500" />
                    Tendência dos Últimos 7 Dias (Prontidão vs Treinos)
                  </h4>
                  <p className={`text-[10px] font-semibold mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-200'}`}>
                    Correlação entre volume de corrida (KM), índice de prontidão, sono e fadiga
                  </p>
                </div>

                <div className={`flex items-center gap-1.5 p-1 rounded-xl border text-[10px] font-black uppercase italic self-start sm:self-auto ${
                  isLight ? 'bg-slate-200/80 border-slate-300' : 'bg-slate-800 border-slate-700'
                }`}>
                  <button
                    type="button"
                    onClick={() => setReadinessChartTab('readiness')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      readinessChartTab === 'readiness'
                        ? 'bg-emerald-500 text-slate-950 font-black shadow-sm'
                        : isLight
                          ? 'text-slate-700 hover:text-slate-950 font-extrabold'
                          : 'text-slate-200 hover:text-white font-extrabold'
                    }`}
                  >
                    Prontidão (%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setReadinessChartTab('multi')}
                    className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                      readinessChartTab === 'multi'
                        ? 'bg-emerald-500 text-slate-950 font-black shadow-sm'
                        : isLight
                          ? 'text-slate-700 hover:text-slate-950 font-extrabold'
                          : 'text-slate-200 hover:text-white font-extrabold'
                    }`}
                  >
                    Multimétricas
                  </button>
                </div>
              </div>

              {readinessChartTab === 'multi' && (
                <div className="flex flex-wrap items-center gap-4 pt-1 text-[10px] font-black uppercase tracking-wider">
                  <span className={`flex items-center gap-1.5 ${isLight ? 'text-emerald-700' : 'text-emerald-300'}`}>
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Prontidão
                  </span>
                  <span className={`flex items-center gap-1.5 ${isLight ? 'text-indigo-700' : 'text-indigo-300'}`}>
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-400 inline-block" /> Sono
                  </span>
                  <span className={`flex items-center gap-1.5 ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Fadiga
                  </span>
                  <span className={`flex items-center gap-1.5 ${isLight ? 'text-rose-700' : 'text-rose-300'}`}>
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> Dor Muscular
                  </span>
                </div>
              )}

              {/* ÁREA DO GRÁFICO RECHARTS */}
              <div className="h-[230px] w-full" style={{ width: '100%', minWidth: 0 }}>
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  {readinessChartTab === 'readiness' ? (
                    <AreaChart
                      data={weekDays}
                      margin={{ top: 24, right: 14, left: -18, bottom: 5 }}
                    >
                      <defs>
                        <linearGradient id="readinessGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isLight ? '#cbd5e1' : '#334155'} />
                      <XAxis 
                        dataKey="name" 
                        axisLine={false} 
                        tickLine={false} 
                        tick={{ fill: isLight ? '#1e293b' : '#ffffff', fontSize: 11, fontWeight: 900 }} 
                      />
                      <YAxis 
                        domain={[0, 100]} 
                        ticks={[0, 25, 50, 75, 100]}
                        axisLine={false} 
                        tickLine={false} 
                        tick={{ fill: isLight ? '#334155' : '#e2e8f0', fontSize: 10, fontWeight: 800 }}
                        unit="%"
                      />
                      <Tooltip 
                        cursor={{ stroke: '#10b981', strokeWidth: 1, strokeDasharray: '3 3' }}
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const d = payload[0].payload;
                          return (
                            <div className={`p-3.5 rounded-2xl shadow-xl border text-xs space-y-2 min-w-[180px] ${
                              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                            }`}>
                              <div className={`flex items-center justify-between border-b pb-1.5 ${
                                isLight ? 'border-slate-200' : 'border-white/15'
                              }`}>
                                <span className="font-black uppercase tracking-wider text-[11px]">{d.fullLabel}</span>
                                {d.km > 0 && (
                                  <span className={`font-black text-[11px] ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`}>{d.km} KM</span>
                                )}
                              </div>
                              <div className="space-y-1.5 pt-0.5 text-[10.5px]">
                                <div className="flex items-center justify-between">
                                  <span className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-slate-600' : 'text-slate-200'}`}>
                                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                                    Prontidão:
                                  </span>
                                  <span className={`font-black font-mono ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`}>
                                    {d.readiness !== null ? `${d.readiness}%` : 'Sem registro'}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-slate-600' : 'text-slate-200'}`}>
                                    <span className="w-2 h-2 rounded-full bg-indigo-400"></span>
                                    Sono:
                                  </span>
                                  <span className={`font-black font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                    {d.sleepScore !== null ? `${d.sleepScore}/10 (${d.sleepHours || 0}h)` : '--'}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-slate-600' : 'text-slate-200'}`}>
                                    <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                                    Fadiga:
                                  </span>
                                  <span className={`font-black font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                    {d.fatigueScore !== null ? `${d.fatigueScore}/10` : '--'}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-slate-600' : 'text-slate-200'}`}>
                                    <span className="w-2 h-2 rounded-full bg-rose-400"></span>
                                    Dor Muscular:
                                  </span>
                                  <span className={`font-black font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                    {d.sorenessScore !== null ? `${d.sorenessScore}/10` : '--'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Area 
                        type="monotone" 
                        dataKey="readiness" 
                        stroke="#10b981" 
                        strokeWidth={3} 
                        fill="url(#readinessGradient)" 
                        dot={{ r: 4, fill: '#10b981', strokeWidth: 2, stroke: isLight ? '#fff' : '#0f172a' }}
                        activeDot={{ r: 6, fill: '#10b981', stroke: '#fff', strokeWidth: 2 }}
                        connectNulls={true}
                      >
                        <LabelList 
                          dataKey="readiness" 
                          position="top" 
                          formatter={(val: any) => val !== null && val !== undefined ? `${val}%` : ''} 
                          style={{ fill: isLight ? '#047857' : '#34d399', fontSize: '10px', fontWeight: '900' }} 
                          offset={8} 
                        />
                      </Area>
                    </AreaChart>
                  ) : (
                    <LineChart
                      data={weekDays}
                      margin={{ top: 20, right: 14, left: -18, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isLight ? '#cbd5e1' : '#334155'} />
                      <XAxis 
                        dataKey="name" 
                        axisLine={false} 
                        tickLine={false} 
                        tick={{ fill: isLight ? '#1e293b' : '#ffffff', fontSize: 11, fontWeight: 900 }} 
                      />
                      <YAxis 
                        domain={[0, 100]} 
                        ticks={[0, 25, 50, 75, 100]}
                        axisLine={false} 
                        tickLine={false} 
                        tick={{ fill: isLight ? '#334155' : '#e2e8f0', fontSize: 10, fontWeight: 800 }}
                        unit="%"
                      />
                      <Tooltip 
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const d = payload[0].payload;
                          return (
                            <div className={`p-3.5 rounded-2xl shadow-xl border text-xs space-y-2 min-w-[180px] ${
                              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                            }`}>
                              <div className={`flex items-center justify-between border-b pb-1.5 ${
                                isLight ? 'border-slate-200' : 'border-white/15'
                              }`}>
                                <span className="font-black uppercase tracking-wider text-[11px]">{d.fullLabel}</span>
                                {d.km > 0 && <span className={`font-black text-[11px] ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`}>{d.km} KM</span>}
                              </div>
                              <div className="space-y-1.5 pt-0.5 text-[10.5px]">
                                <div className="flex items-center justify-between">
                                  <span className={`font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>Prontidão:</span>
                                  <span className={`font-black font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>{d.readiness !== null ? `${d.readiness}%` : '--'}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className={`font-bold ${isLight ? 'text-indigo-700' : 'text-indigo-300'}`}>Sono:</span>
                                  <span className={`font-black font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>{d.sleepScore !== null ? `${d.sleepScore}/10` : '--'}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className={`font-bold ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>Fadiga:</span>
                                  <span className={`font-black font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>{d.fatigueScore !== null ? `${d.fatigueScore}/10` : '--'}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className={`font-bold ${isLight ? 'text-rose-700' : 'text-rose-300'}`}>Dor Muscular:</span>
                                  <span className={`font-black font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>{d.sorenessScore !== null ? `${d.sorenessScore}/10` : '--'}</span>
                                </div>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Line 
                        type="monotone" 
                        name="Prontidão" 
                        dataKey="readiness" 
                        stroke="#10b981" 
                        strokeWidth={2.5} 
                        dot={{ r: 3.5, fill: '#10b981' }} 
                        connectNulls={true} 
                      />
                      <Line 
                        type="monotone" 
                        name="Sono" 
                        dataKey="sleepPct" 
                        stroke="#818cf8" 
                        strokeWidth={2} 
                        strokeDasharray="4 4" 
                        dot={{ r: 3.5, fill: '#818cf8' }} 
                        connectNulls={true} 
                      />
                      <Line 
                        type="monotone" 
                        name="Fadiga" 
                        dataKey="fatiguePct" 
                        stroke="#f59e0b" 
                        strokeWidth={2} 
                        dot={{ r: 3.5, fill: '#f59e0b' }} 
                        connectNulls={true} 
                      />
                      <Line 
                        type="monotone" 
                        name="Dor" 
                        dataKey="sorenessPct" 
                        stroke="#f43f5e" 
                        strokeWidth={2} 
                        dot={{ r: 3.5, fill: '#f43f5e' }} 
                        connectNulls={true} 
                      />
                    </LineChart>
                  )}
                </ResponsiveContainer>
              </div>

              {/* RODAPÉ COM INDICADORES SEMANAIS */}
              <div className={`grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t ${
                isLight ? 'border-slate-200/80' : 'border-slate-800'
              }`}>
                <div className={`text-center p-2.5 rounded-xl border ${
                  isLight ? 'bg-white border-slate-200/80 shadow-2xs' : 'bg-slate-900 border-slate-800'
                }`}>
                  <span className={`text-[9.5px] font-extrabold uppercase tracking-wider block mb-0.5 ${
                    isLight ? 'text-slate-600' : 'text-slate-200'
                  }`}>Média Prontidão</span>
                  <span className={`text-xs sm:text-sm font-black font-mono ${
                    isLight ? 'text-emerald-700' : 'text-emerald-400'
                  }`}>
                    {avgReadiness !== null ? `${avgReadiness}%` : '--'}
                  </span>
                </div>
                <div className={`text-center p-2.5 rounded-xl border ${
                  isLight ? 'bg-white border-slate-200/80 shadow-2xs' : 'bg-slate-900 border-slate-800'
                }`}>
                  <span className={`text-[9.5px] font-extrabold uppercase tracking-wider block mb-0.5 ${
                    isLight ? 'text-slate-600' : 'text-slate-200'
                  }`}>Média de Sono</span>
                  <span className={`text-xs sm:text-sm font-black font-mono ${
                    isLight ? 'text-indigo-700' : 'text-indigo-300'
                  }`}>
                    {avgSleepHours ? `${avgSleepHours}h / noite` : '--'}
                  </span>
                </div>
                <div className={`text-center p-2.5 rounded-xl border ${
                  isLight ? 'bg-white border-slate-200/80 shadow-2xs' : 'bg-slate-900 border-slate-800'
                }`}>
                  <span className={`text-[9.5px] font-extrabold uppercase tracking-wider block mb-0.5 ${
                    isLight ? 'text-slate-600' : 'text-slate-200'
                  }`}>Volume Semana</span>
                  <span className={`text-xs sm:text-sm font-black font-mono ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}>
                    {totalKm7Days} KM
                  </span>
                </div>
                <div className={`text-center p-2.5 rounded-xl border ${
                  isLight ? 'bg-white border-slate-200/80 shadow-2xs' : 'bg-slate-900 border-slate-800'
                }`}>
                  <span className={`text-[9.5px] font-extrabold uppercase tracking-wider block mb-0.5 ${
                    isLight ? 'text-slate-600' : 'text-slate-200'
                  }`}>Monitorados</span>
                  <span className={`text-xs sm:text-sm font-black font-mono ${
                    isLight ? 'text-teal-700' : 'text-teal-300'
                  }`}>
                    {registeredDays.length} / 7 dias
                  </span>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
        </>
      ) : activePortalTab === 'shoes' ? (
        <div className="px-2">
          <ShoesManagerPanel
            athlete={activeAthlete}
            plan={athletePlan}
            isLight={isLight}
            onUpdateShoes={async (nextShoes) => {
              await updateAthlete(activeAthlete.id, { shoes: nextShoes });
            }}
          />
        </div>
      ) : (
        <div className="space-y-6 animate-fade-in px-2">
          {/* Header of history section */}
          <div className="bg-slate-900 border border-slate-800 rounded-[2.2rem] p-6 text-white shadow-xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-2xl">
                <Archive className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black uppercase italic tracking-tighter text-white">Histórico de Ciclos</h3>
                <p className="text-slate-400 text-[10px] font-bold uppercase leading-tight mt-0.5">Seus períodos de periodização concluídos e arquivados.</p>
              </div>
            </div>
          </div>

          {/* List of completed/archived cycles */}
          {!activeAthlete.archivedPlans || activeAthlete.archivedPlans.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-[2.2rem] p-10 text-center flex flex-col items-center justify-center gap-4 text-slate-400">
              <div className="w-16 h-16 bg-slate-800/50 border border-white/5 rounded-full flex items-center justify-center text-slate-500 text-2xl">
                📁
              </div>
              <div>
                <h4 className="font-black text-white text-xs uppercase italic tracking-wider mb-1">Nenhum Ciclo Concluído</h4>
                <p className="text-[10px] leading-relaxed max-w-xs mx-auto">Seu treinador ainda não arquivou nenhum período ou ciclo. Continue treinando firme no seu ciclo atual!</p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {activeAthlete.archivedPlans.map((archived) => {
                const isExpanded = expandedArchivedId === archived.id;
                
                // Calculate completion metrics
                let totalWorkoutsPlanned = 0;
                let totalWorkoutsCompleted = 0;
                let totalArchivedVolume = 0;
                
                archived.weeks.forEach((w: any) => {
                  totalArchivedVolume += Number(w.totalVolume) || 0;
                  w.workouts.forEach((work: any) => {
                    if (work.type !== 'Descanso') {
                      totalWorkoutsPlanned++;
                      if (work.completed) totalWorkoutsCompleted++;
                    }
                  });
                });
                
                const completionRate = totalWorkoutsPlanned > 0 ? Math.round((totalWorkoutsCompleted / totalWorkoutsPlanned) * 100) : 0;
                
                return (
                  <div key={archived.id} className="bg-slate-900 border border-slate-800 rounded-[2.2rem] overflow-hidden transition-all shadow-md">
                    <div className="p-6 flex flex-col gap-3">
                      <div className="flex justify-between items-start">
                        <div>
                          <span className="text-[8px] font-black uppercase tracking-widest text-amber-400 italic">Ciclo Finalizado</span>
                          <h4 className="text-sm font-black text-white uppercase italic tracking-tight mt-0.5">{archived.name}</h4>
                        </div>
                        <div className="bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-xl">
                          <p className="text-[8px] text-emerald-400 uppercase font-black tracking-widest">Aproveitamento</p>
                          <p className="text-xs font-black text-white mt-0.5 text-center">{completionRate}%</p>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2 text-[10px] font-bold text-slate-400 bg-slate-950/30 p-3 rounded-2xl border border-white/5">
                        <div className="min-w-0">
                          <p className="text-[8px] text-slate-500 uppercase font-black">🏁 Objetivo</p>
                          <p className="text-white truncate">{archived.specificGoal || 'Não informado'}</p>
                        </div>
                        <div>
                          <p className="text-[8px] text-slate-500 uppercase font-black">📅 Período</p>
                          <p className="text-white">{archived.startDate.split('-').reverse().slice(0, 2).join('/')} - {archived.endDate.split('-').reverse().slice(0, 2).join('/')}</p>
                        </div>
                        <div className="mt-1">
                          <p className="text-[8px] text-slate-500 uppercase font-black">📈 Volume Total</p>
                          <p className="text-white">{totalArchivedVolume} KM</p>
                        </div>
                        <div className="mt-1">
                          <p className="text-[8px] text-slate-500 uppercase font-black">🏃 Treinos</p>
                          <p className="text-white">{totalWorkoutsCompleted}/{totalWorkoutsPlanned} feitos</p>
                        </div>
                      </div>

                      <button
                        onClick={() => setExpandedArchivedId(isExpanded ? null : archived.id)}
                        className="w-full py-2.5 bg-slate-800 hover:bg-slate-950 text-slate-300 hover:text-white rounded-xl font-bold text-[9px] uppercase tracking-wider transition-colors border border-white/5 text-center flex items-center justify-center gap-1.5"
                      >
                        {isExpanded ? 'Ocultar Cronograma' : 'Ver Cronograma Completo'}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-white/5 bg-slate-950/25 p-4 space-y-4 max-h-[400px] overflow-y-auto custom-scrollbar">
                        {archived.weeks.map((week: any) => (
                          <div key={week.id || week.weekNumber} className="bg-slate-900 border border-white/5 rounded-[2rem] overflow-hidden p-4 space-y-3">
                            <div className="flex justify-between items-center border-b border-white/5 pb-2">
                              <span className="font-black text-amber-400 text-[9px] uppercase tracking-widest">SEMANA {week.weekNumber}</span>
                              <span className="text-[9px] font-black text-slate-400 uppercase italic">{week.phase}</span>
                            </div>
                            <div className="space-y-2">
                              {week.workouts.map((workout: any, dIdx: number) => (
                                <div key={dIdx} className={`p-3 rounded-xl border text-[11px] flex flex-col gap-1 transition-all ${
                                  workout.completed 
                                    ? (isLight ? 'bg-emerald-50 border-emerald-300 text-slate-900' : 'bg-emerald-950/10 border-emerald-500/20 text-white') 
                                    : workout.type === 'Descanso' 
                                      ? (isLight ? 'bg-slate-100 border-slate-200 text-slate-500 opacity-70' : 'bg-slate-950/10 border-white/5 opacity-55 text-slate-400') 
                                      : (isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-slate-950/30 border-white/5 text-white')
                                }`}>
                                  <div className="flex justify-between items-center">
                                    <span className={`font-black uppercase tracking-wider text-[8px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{workout.day}</span>
                                    {workout.completed ? (
                                      <span className={`text-[7px] font-black px-1.5 py-0.5 rounded uppercase ${isLight ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-emerald-500/15 text-emerald-400'}`}>Feito</span>
                                    ) : workout.type !== 'Descanso' ? (
                                      <span className={`text-[7px] font-bold px-1.5 py-0.5 rounded uppercase ${isLight ? 'bg-slate-200 text-slate-600' : 'bg-slate-500/10 text-slate-400'}`}>Não Feito</span>
                                    ) : null}
                                  </div>
                                  <h5 className={`font-black text-xs uppercase italic tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>{workout.type}</h5>
                                  {workout.structuredWorkout && (
                                    <div className="flex items-center gap-1 my-1">
                                      <span className={`inline-flex items-center gap-1 text-[8px] font-black px-1.5 py-0.5 rounded uppercase italic border ${
                                        isLight ? 'bg-blue-100 text-blue-800 border-blue-300' : 'bg-blue-500/20 text-blue-300 border-blue-400/20'
                                      }`}>
                                        <Timer className="w-2.5 h-2.5" />
                                        <span>{formatStructuredWorkoutSummary(workout.structuredWorkout)}</span>
                                      </span>
                                    </div>
                                  )}
                                  {workout.customDescription && (
                                    <p className={`italic text-[10px] leading-relaxed ${isLight ? 'text-slate-700 font-medium' : 'text-slate-300'}`}>"{workout.customDescription}"</p>
                                  )}
                                  <div className={`flex items-center gap-3 text-[9px] font-bold pt-1 border-t ${isLight ? 'border-slate-200 text-slate-500' : 'border-white/5 text-slate-500'}`}>
                                    {workout.distance > 0 && <span>Meta: {formatDistance(workout.distance)} KM</span>}
                                    {workout.actualDistance > 0 && <span className={isLight ? 'text-emerald-700 font-extrabold' : 'text-emerald-400'}>Dist: {formatDistance(workout.actualDistance)} KM</span>}
                                    {workout.rpe && <span className={isLight ? 'text-amber-700 font-extrabold' : 'text-amber-400'}>RPE: {workout.rpe}/10</span>}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal de Detalhes do Treino (Renderizado via Portal para nunca ser encoberto pelo menu) */}
      {selectedWorkout && createPortal(
        <div role="dialog" aria-modal="true" aria-label="Ver e editar treino" data-workout-editor className={`fixed inset-0 z-[9998] no-print overflow-y-auto overscroll-contain custom-scrollbar sm:p-4 ${isLight ? 'bg-slate-100' : 'bg-slate-950'}`} onClick={() => !isSaving && setSelectedWorkout(null)}>
          <div className={`w-full max-w-5xl mx-auto min-h-[100dvh] sm:min-h-[calc(100dvh-2rem)] sm:rounded-3xl shadow-sm border relative transition-colors ${
            isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-white/10 text-white'
          }`} onClick={e => e.stopPropagation()}>
            <div className={`p-4 sm:p-6 border-b flex-shrink-0 space-y-3 ${
              isFinalWorkout 
                ? (isLight ? 'bg-emerald-50 text-emerald-950 border-emerald-200' : 'bg-gradient-to-r from-emerald-950 via-emerald-900 to-slate-900 text-white border-white/10') 
                : (isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-slate-950/60 border-white/10 text-white')
            }`}>
              {/* Top line with Day, Status and Close Button */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-[10px] font-black uppercase tracking-[0.2em] px-2.5 py-1 rounded-lg italic ${
                    isFinalWorkout 
                      ? 'bg-emerald-500 text-slate-950 font-black' 
                      : (isLight ? 'bg-slate-200 text-slate-800 font-extrabold border border-slate-300' : 'bg-white/10 text-emerald-400')
                  }`}>
                    {selectedWorkout.data.day}
                  </span>
                  {athletePlan?.startDate && (
                    <span className={`text-[10px] font-extrabold px-2 py-1 rounded-lg border flex items-center gap-1 ${
                      isLight ? 'bg-slate-100 text-slate-700 border-slate-200' : 'bg-white/5 text-slate-300 border-white/10'
                    }`}>
                      <Calendar className="w-3 h-3 text-emerald-500" />
                      {formatWorkoutDateShort(selectedWorkout.data.date?parseDateString(selectedWorkout.data.date):getWorkoutDate(athletePlan.startDate, selectedWorkout.weekIndex, selectedWorkout.dayIndex))}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenAthleteReschedule(selectedWorkout.weekIndex, selectedWorkout.dayIndex, selectedWorkout.data)}
                    className={`text-[9px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg border flex items-center gap-1 transition-all cursor-pointer ${
                      isLight 
                        ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border-emerald-300' 
                        : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/40'
                    }`}
                    title="Mudar data / Reagendar treino para outro dia"
                  >
                    <Calendar className="w-3 h-3" />
                    <span>Mudar Data</span>
                  </button>
                  {selectedWorkout.data.completed && (
                    <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md flex items-center gap-1 ${
                      isLight ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    }`}>
                      <Check className="w-3 h-3" /> Concluído
                    </span>
                  )}
                </div>
                <button 
                  disabled={isSaving} 
                  onClick={() => setSelectedWorkout(null)} 
                  className={`p-2.5 rounded-full transition-colors flex items-center justify-center cursor-pointer ${
                    isLight 
                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 border border-slate-200' 
                      : 'bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10'
                  }`}
                  title="Fechar"
                  aria-label="Fechar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Main Title & Type Selector */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className={`text-xl sm:text-2xl font-black uppercase italic tracking-tighter ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}>
                    {isFinalWorkout ? '🏁 PROVA ALVO' : (editWorkoutType || selectedWorkout.data.type || 'Treino')}
                  </h3>

                  <div className="relative inline-block">
                    <select
                      value={editWorkoutType || selectedWorkout.data.type || 'Rodagem'}
                      onChange={(e) => setEditWorkoutType(e.target.value)}
                      className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-xl border appearance-none pr-6 cursor-pointer tracking-wider ${
                        isLight 
                          ? 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700' 
                          : 'bg-white/10 hover:bg-white/15 border-white/20 text-slate-200'
                      }`}
                      title="Alterar tipo do treino"
                    >
                      <option value="Rodagem">Rodagem</option>
                      <option value="Regenerativo">Regenerativo</option>
                      <option value="Longo">Longo</option>
                      <option value="Intervalado">Intervalado</option>
                      <option value="Tempo Run">Tempo Run</option>
                      <option value="Fartlek">Fartlek</option>
                      <option value="Ritmo">Ritmo</option>
                      <option value="Subida">Subida</option>
                      <option value="Fortalecimento">Fortalecimento</option>
                      <option value="Mobilidade">Mobilidade</option>
                      <option value="Descanso">Descanso</option>
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-1.5 text-slate-400">
                      <ChevronDown className="w-3 h-3" />
                    </div>
                  </div>
                </div>

                {/* Card Destacado do Objetivo da Corrida / Fortalecimento */}
                <div className={`p-4 rounded-2xl border transition-all ${
                  isLight 
                    ? 'bg-gradient-to-br from-emerald-50 via-white to-teal-50 border-emerald-300 shadow-sm text-slate-900' 
                    : 'bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-950 border-emerald-500/30 text-white'
                }`}>
                  <div className="flex items-start gap-3">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isLight ? 'bg-emerald-600 text-white shadow-xs' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    }`}>
                      <Flag className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded bg-emerald-500 text-slate-950">
                          {isStrengthWorkoutType(editWorkoutType || selectedWorkout.data.type) ? '💪 Objetivo do Fortalecimento' : '🎯 Objetivo da Corrida'}
                        </span>
                        {(editWorkoutType || selectedWorkout.data.type) && (
                          <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded border ${
                            isLight ? 'bg-white border-slate-300 text-slate-700' : 'bg-white/10 border-white/10 text-slate-300'
                          }`}>
                            {editWorkoutType || selectedWorkout.data.type}
                          </span>
                        )}
                      </div>
                      <p className={`text-sm sm:text-base font-black uppercase italic tracking-tight ${
                        isLight ? 'text-slate-900' : 'text-white'
                      }`}>
                        {editCustomDescription || selectedWorkout.data.customDescription || selectedWorkout.data.description || (
                          isStrengthWorkoutType(editWorkoutType || selectedWorkout.data.type)
                            ? `${editWorkoutType || selectedWorkout.data.type || 'Fortalecimento'} Prescrito`
                            : selectedWorkout.data.distance
                              ? `${selectedWorkout.data.type || 'Treino'} ${formatDistance(selectedWorkout.data.distance)} km`
                              : `${selectedWorkout.data.type || 'Corrida'} Prescrita`
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-emerald-500/10">
                    <input
                      type="text"
                      value={editCustomDescription}
                      onChange={(e) => setEditCustomDescription(e.target.value)}
                      placeholder={isStrengthWorkoutType(editWorkoutType || selectedWorkout.data.type) ? "Editar objetivo ou foco (ex: Core, Glúteos e Estabilidade)" : "Editar objetivo ou notas (ex: Longão 12km em Z2)"}
                      className={`w-full text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all ${
                        isLight 
                          ? 'bg-white border-slate-200 text-slate-800 placeholder-slate-400 focus:border-emerald-500' 
                          : 'bg-white/5 border-white/10 text-white placeholder-slate-500 focus:bg-white/10 focus:border-emerald-400'
                      }`}
                    />
                  </div>
                </div>
              </div>
            </div>
            
            <div className={`p-4 sm:p-6 md:p-8 space-y-8 ${
              isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
            }`}>
              <div className="space-y-4">
                {((!isStrengthWorkoutType(editWorkoutType || selectedWorkout.data.type) && ((selectedWorkout.data.distance && selectedWorkout.data.distance > 0) || (selectedWorkout.data.distanceKm && selectedWorkout.data.distanceKm > 0))) || 
                  (selectedWorkout.data.durationMinutes && selectedWorkout.data.durationMinutes > 0)) && (
                  <div className="flex justify-center gap-3">
                    {!isStrengthWorkoutType(editWorkoutType || selectedWorkout.data.type) && ((selectedWorkout.data.distance && selectedWorkout.data.distance > 0) || (selectedWorkout.data.distanceKm && selectedWorkout.data.distanceKm > 0)) && (
                      <span className={`inline-flex items-center gap-2 text-xs font-black uppercase px-4 py-2 rounded-2xl border italic tracking-wider ${
                        isLight ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                      }`}>
                        📏 {formatDistance(selectedWorkout.data.distance || selectedWorkout.data.distanceKm)} KM Meta
                      </span>
                    )}
                    {(selectedWorkout.data.durationMinutes && selectedWorkout.data.durationMinutes > 0) && (
                      <span className={`inline-flex items-center gap-2 text-xs font-black uppercase px-4 py-2 rounded-2xl border italic tracking-wider ${
                        isLight ? 'bg-blue-100 text-blue-900 border-blue-300' : 'bg-blue-500/10 text-blue-400 border-blue-500/25'
                      }`}>
                        ⏱️ {selectedWorkout.data.durationMinutes} Minutos
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Opção de Reagendamento / Executar em Outro Dia */}
              <div className={`p-3 sm:p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/10'
              }`}>
                <div className="flex items-center gap-2.5">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isLight ? 'bg-emerald-100 text-emerald-700' : 'bg-emerald-500/20 text-emerald-400'
                  }`}>
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div>
                    <p className={`text-xs font-black uppercase italic tracking-tight ${isLight ? 'text-slate-800' : 'text-white'}`}>
                      Executar em Outro Dia?
                    </p>
                    <p className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Ex: Antecipar o treino de Quarta para Segunda-feira.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenAthleteReschedule(selectedWorkout.weekIndex, selectedWorkout.dayIndex, selectedWorkout.data)}
                  className={`px-3 py-1.5 rounded-xl font-black text-[10px] uppercase tracking-wider transition-all shrink-0 cursor-pointer ${
                    isLight 
                      ? 'bg-slate-900 hover:bg-slate-800 text-white shadow-sm' 
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md shadow-emerald-500/20'
                  }`}
                >
                  Mudar Data
                </button>
              </div>

              {/* Se for Descanso SEM atividade realizada nem GPS */}
              {(editWorkoutType === 'Descanso' && !selectedWorkout.data.completed && !hasRecordedGpsRoute(selectedWorkout.data.gpsRoute) && (!actualDistanceValue || Number(actualDistanceValue) === 0)) ? (
                <div className={`p-8 rounded-[2rem] border text-center space-y-4 ${
                  isLight ? 'bg-blue-50 border-blue-200 text-slate-900' : 'bg-blue-500/10 border-blue-500/20 text-white'
                }`}>
                  <div className="w-16 h-16 bg-blue-500/20 rounded-full flex items-center justify-center mx-auto text-3xl">
                    🧘
                  </div>
                  <h4 className={`text-xl font-black italic uppercase tracking-tighter ${isLight ? 'text-blue-950' : 'text-white'}`}>Recuperação Necessária</h4>
                  <p className={`text-sm font-medium italic ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    O descanso é parte fundamental do seu treino. Aproveite para focar na mobilidade, sono de qualidade e hidratação.
                  </p>
                  <p className="text-xs text-slate-500">
                    Realizou uma corrida ou atividade hoje? Você pode alternar o tipo no topo para <strong>Rodagem</strong> ou clicar abaixo.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditWorkoutType('Rodagem');
                      setSelectedShoeId(prev => prev || suggestShoeForWorkout(activeAthlete?.shoes, 'Rodagem').shoe?.id || '');
                    }}
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase rounded-xl transition-all cursor-pointer shadow-md inline-flex items-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    <span>Lançar Atividade Realizada</span>
                  </button>
                </div>
              ) : isStrengthWorkoutType(editWorkoutType || selectedWorkout.data.type) ? (
                /* =========================================================================
                 * OPÇÃO 1: CONCLUSÃO RÁPIDA DE FORÇA (SEM DADOS DE CORRIDA)
                 * ========================================================================= */
                <div className="space-y-6">
                  {/* Lista de Exercícios Detalhados Prescritos (se houver) */}
                  {localExercises && localExercises.length > 0 && (
                    <div className={`p-5 rounded-[2rem] border space-y-3.5 ${
                      isLight ? 'bg-emerald-50/50 border-emerald-200 text-slate-900' : 'bg-emerald-950/20 border-emerald-500/20 text-white'
                    }`}>
                      <div className="flex items-center justify-between border-b pb-2.5 border-emerald-500/15">
                        <div className="flex items-center gap-2">
                          <span className="text-base">🏋️</span>
                          <div>
                            <h4 className={`text-xs font-black uppercase italic tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                              Exercícios Prescritos
                            </h4>
                            <p className={`text-[9px] font-bold uppercase tracking-wider ${isLight ? 'text-emerald-800' : 'text-emerald-400'}`}>
                              {localExercises.length} {localExercises.length === 1 ? 'Exercício na Ficha' : 'Exercícios na Ficha'}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {localExercises.map((ex, idx) => (
                          <div
                            key={ex.id || idx}
                            className={`p-3.5 rounded-2xl border space-y-1.5 ${
                              isLight ? 'bg-white border-slate-200 shadow-2xs' : 'bg-slate-950/60 border-white/10'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className={`text-xs font-black uppercase italic ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                {idx + 1}. {ex.name}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {ex.sets && (
                                  <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md ${
                                    isLight ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-500/20 text-emerald-300'
                                  }`}>
                                    {ex.sets} Séries
                                  </span>
                                )}
                                {ex.reps && (
                                  <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md ${
                                    isLight ? 'bg-teal-100 text-teal-800' : 'bg-teal-500/20 text-teal-300'
                                  }`}>
                                    {ex.reps} Reps
                                  </span>
                                )}
                                {ex.load && (
                                  <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-md ${
                                    isLight ? 'bg-slate-100 text-slate-700' : 'bg-white/10 text-slate-300'
                                  }`}>
                                    {ex.load}
                                  </span>
                                )}
                              </div>
                            </div>
                            {ex.description && (
                              <p className={`text-[11px] leading-relaxed font-medium ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                                {ex.description}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Painel de Conclusão Rápida de Fortalecimento (Tempo + PSE = Carga Interna) */}
                  <div className={`p-6 rounded-[2rem] border space-y-6 transition-all ${
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-900 shadow-sm' : 'bg-white/5 border-white/10 text-white'
                  }`}>
                    <div className="flex items-center justify-between border-b pb-3 border-emerald-500/15">
                      <div className="flex items-center gap-2">
                        <Zap className="w-5 h-5 text-emerald-500" />
                        <div>
                          <h4 className={`text-sm font-black uppercase italic tracking-tighter ${isLight ? 'text-slate-900' : 'text-white'}`}>
                            Check-in de Força & Controle de Carga
                          </h4>
                          <p className={`text-[10px] font-bold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            Informe o tempo e esforço (PSE) para registrar sua carga sem dados de corrida
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 1. Tempo Total + Atalhos Rápidos + FC Média Opcional */}
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Tempo Total */}
                        <div className="space-y-1.5">
                          <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                            <Timer className="w-3.5 h-3.5 text-amber-500" /> Tempo Total de Treino
                          </label>
                          <div className="relative">
                            <input 
                              type="text"
                              disabled={isSaving}
                              className={`pro-input w-full py-3.5 px-3.5 text-sm font-black italic rounded-2xl outline-none transition-all pr-14 ${
                                isLight ? 'bg-white border-slate-300 text-emerald-800 focus:border-emerald-500' : 'bg-white/5 border-white/10 text-emerald-400 focus:border-emerald-500/50'
                              }`}
                              placeholder="Ex: 45:00"
                              value={actualDurationValue}
                              onChange={e => setActualDurationValue(e.target.value)}
                            />
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[8px] font-black italic text-slate-500">
                              MIN/SEG
                            </div>
                          </div>
                        </div>

                        {/* FC Média (Opcional) */}
                        <div className="space-y-1.5">
                          <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                            <HeartPulse className="w-3.5 h-3.5 text-rose-500" /> FC Média (Opcional)
                          </label>
                          <div className="relative">
                            <input 
                              type="text"
                              disabled={isSaving}
                              className={`pro-input w-full py-3.5 px-3.5 text-sm font-black italic rounded-2xl outline-none transition-all pr-10 ${
                                isLight ? 'bg-white border-slate-300 text-rose-600 focus:border-rose-500' : 'bg-white/5 border-white/10 text-rose-400 focus:border-rose-500/50'
                              }`}
                              placeholder="Ex: 125"
                              value={actualHeartRateValue}
                              onChange={e => setActualHeartRateValue(e.target.value.replace(/\D/g, ''))}
                            />
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[8px] font-black italic text-slate-500">
                              BPM
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Botões Rápidos de Tempo */}
                      <div className="space-y-1">
                        <span className={`text-[9px] font-black uppercase tracking-wider block ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          Seleção Rápida de Duração:
                        </span>
                        <div className="grid grid-cols-4 gap-2">
                          {[
                            { label: '30 min', value: '30:00' },
                            { label: '45 min', value: '45:00' },
                            { label: '60 min', value: '60:00' },
                            { label: '75 min', value: '75:00' }
                          ].map((preset) => {
                            const isSelected = actualDurationValue === preset.value;
                            return (
                              <button
                                key={preset.value}
                                type="button"
                                disabled={isSaving}
                                onClick={() => setActualDurationValue(preset.value)}
                                className={`py-2 rounded-xl font-black text-xs uppercase italic transition-all border cursor-pointer ${
                                  isSelected
                                    ? 'bg-emerald-500 text-slate-950 border-emerald-500 shadow-sm'
                                    : isLight
                                      ? 'bg-white hover:bg-emerald-50 text-slate-700 border-slate-200'
                                      : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* 2. Percepção de Esforço (PSE) + Carga Interna Calculada */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-2 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                          <Zap className="w-4 h-4 text-amber-500" /> Percepção de Esforço (PSE 1 a 10)
                        </label>
                        <span className={`text-[10px] font-black italic uppercase tracking-tighter ${getRPEColor(rpeValue || 6)}`}>
                          {getRPELabel(rpeValue || 6)}
                        </span>
                      </div>
                      
                      <div className="grid grid-cols-5 gap-1.5">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                          <button
                            key={num}
                            type="button"
                            disabled={isSaving}
                            onClick={() => setRpeValue(num)}
                            className={`h-10 rounded-xl font-black text-xs transition-all border flex items-center justify-center cursor-pointer
                              ${(rpeValue || 6) === num 
                                ? 'bg-emerald-500 text-white border-emerald-500 font-extrabold shadow-sm' 
                                : (isLight 
                                    ? 'bg-white text-slate-700 border-slate-200 hover:border-emerald-500 hover:text-emerald-700' 
                                    : 'bg-white/5 text-slate-400 border-white/5 hover:border-emerald-500/50 hover:text-emerald-400')}
                            `}
                          >
                            {num}
                          </button>
                        ))}
                      </div>

                      {/* Resumo da Carga Calculada em Tempo Real (sRPE) */}
                      {(() => {
                        const durSec = parseDurationStringToSeconds(actualDurationValue || '45:00') || 2700;
                        const durMin = Math.max(1, Math.round(durSec / 60));
                        const currentRpe = rpeValue || 6;
                        const loadUA = durMin * currentRpe;
                        return (
                          <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                            isLight ? 'bg-emerald-50/80 border-emerald-200 text-slate-900' : 'bg-emerald-950/30 border-emerald-500/30 text-white'
                          }`}>
                            <div className="flex items-center gap-2.5">
                              <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs ${
                                isLight ? 'bg-emerald-600 text-white' : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              }`}>
                                ⚡
                              </div>
                              <div>
                                <span className={`text-[10px] font-black uppercase tracking-wider block ${isLight ? 'text-emerald-900' : 'text-emerald-300'}`}>
                                  Carga Interna do Fortalecimento (sRPE)
                                </span>
                                <span className={`text-[10px] font-semibold ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                                  {durMin} min × PSE {currentRpe} • Computado no Controle de Carga
                                </span>
                              </div>
                            </div>
                            <span className={`text-base sm:text-lg font-black font-mono italic ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                              {loadUA} UA
                            </span>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Clima do Treino (Opcional) */}
                    <WorkoutWeatherField
                      value={workoutWeather}
                      onChange={setWorkoutWeather}
                      date={selectedWorkout.data.date}
                      collapsible={!hasWorkoutWeather(workoutWeather)}
                      isLight={isLight}
                      disabled={isSaving}
                    />

                    {/* 3. Feedback do Treino */}
                    <div className="space-y-2">
                      <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-2 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                        <MessageSquare className="w-4 h-4 text-emerald-500" /> Feedback para o Treinador
                      </label>
                      <textarea 
                        disabled={isSaving}
                        className="pro-input w-full h-24 focus:ring-4 focus:ring-emerald-500/20 text-xs py-3 px-4 rounded-2xl"
                        placeholder="Relate como se sentiu nos exercícios, cargas utilizadas ou alguma dor articular/muscular..."
                        value={feedbackText}
                        onChange={e => setFeedbackText(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* PRESCRIÇÃO ESTRUTURADA DETALHADA (GREEN THEME - APENAS CORRIDA) */}
                  {!selectedWorkout.data.completed && (
                    <div className={`space-y-4 p-5 sm:p-6 rounded-[2rem] border shadow-xl transition-all ${
                      isLight 
                        ? 'bg-gradient-to-br from-emerald-50/90 via-slate-50 to-teal-50/90 border-emerald-200 text-slate-900 shadow-md' 
                        : 'bg-gradient-to-br from-emerald-950/20 via-slate-900 to-teal-950/20 border-emerald-500/20 text-white'
                    }`}>
                      <div className="flex items-center justify-between border-b pb-3 border-emerald-500/10">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                            isLight ? 'bg-emerald-100 text-emerald-700 border border-emerald-300' : 'bg-emerald-500/20 text-emerald-400'
                          }`}>
                            <Timer className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className={`text-xs font-black uppercase italic tracking-tight ${
                              isLight ? 'text-slate-900' : 'text-white'
                            }`}>
                              Prescrição Estruturada Detalhada
                            </h4>
                            <p className={`text-[9px] font-bold uppercase tracking-wider ${
                              isLight ? 'text-emerald-800' : 'text-emerald-400'
                            }`}>
                              {localSteps.length} Etapas • Personalizável
                            </p>
                          </div>
                        </div>
                        <span className={`text-[8px] font-black px-2.5 py-1 rounded-lg uppercase tracking-wider border italic ${
                          isLight ? 'bg-emerald-100 text-emerald-900 border-emerald-300 font-extrabold' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        }`}>
                          Ajustável
                        </span>
                      </div>

                      {/* Steps List Editor */}
                      <div className="space-y-2">
                        {localSteps.map((step: any, sIdx: number) => (
                          <div key={step.id || sIdx} className={`p-3 rounded-2xl border space-y-2 relative transition-all ${
                            isLight ? 'bg-white border-slate-200 shadow-xs' : 'bg-black/30 border-white/5'
                          }`}>
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                <span className="text-[10px] font-black text-emerald-500 font-mono">#{sIdx + 1}</span>
                                <input
                                  type="text"
                                  className={`w-full bg-transparent font-black text-xs uppercase italic outline-none border-b border-transparent focus:border-emerald-500/30 ${
                                    isLight ? 'text-slate-800' : 'text-slate-100'
                                  }`}
                                  value={step.name || ''}
                                  onChange={(e) => {
                                    const updated = [...localSteps];
                                    updated[sIdx].name = e.target.value;
                                    setLocalSteps(updated);
                                  }}
                                  placeholder="Nome da Etapa"
                                />
                              </div>
                              
                              <button
                                type="button"
                                onClick={() => {
                                  const updated = localSteps.filter((_, i) => i !== sIdx);
                                  setLocalSteps(updated);
                                }}
                                className="text-red-500 hover:text-red-400 hover:bg-red-500/10 p-1.5 rounded-lg transition-colors"
                                title="Excluir Etapa"
                              >
                                <Trash className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              {/* Target Type */}
                              <div className="space-y-0.5">
                                <label className="text-[8px] font-black uppercase text-slate-500">Tipo</label>
                                <select
                                  className={`w-full p-1.5 rounded-lg text-[10px] font-bold bg-transparent border cursor-pointer ${
                                    isLight ? 'border-slate-200 text-slate-800' : 'border-white/10 text-slate-300'
                                  }`}
                                  value={step.targetType || 'distance'}
                                  onChange={(e) => {
                                    const updated = [...localSteps];
                                    updated[sIdx].targetType = e.target.value;
                                    if (e.target.value === 'distance') {
                                      updated[sIdx].targetValue = 1000;
                                    } else {
                                      updated[sIdx].targetValue = 300;
                                    }
                                    setLocalSteps(updated);
                                  }}
                                >
                                  <option value="distance" className={isLight ? 'text-slate-900 bg-white' : 'text-white bg-slate-900'}>Distância</option>
                                  <option value="time" className={isLight ? 'text-slate-900 bg-white' : 'text-white bg-slate-900'}>Tempo</option>
                                </select>
                              </div>

                              {/* Value Input */}
                              <div className="space-y-0.5">
                                <label className="text-[8px] font-black uppercase text-slate-500">
                                  {step.targetType === 'distance' ? 'Metros' : 'Minutos'}
                                </label>
                                <input
                                  type="number"
                                  className={`w-full p-1 rounded-lg text-[10px] font-mono font-bold bg-transparent border text-center ${
                                    isLight ? 'border-slate-200 text-slate-800' : 'border-white/10 text-slate-200'
                                  }`}
                                  value={step.targetType === 'distance' ? step.targetValue : Math.round(step.targetValue / 60)}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    const updated = [...localSteps];
                                    if (step.targetType === 'distance') {
                                      updated[sIdx].targetValue = val;
                                    } else {
                                      updated[sIdx].targetValue = val * 60;
                                    }
                                    setLocalSteps(updated);
                                  }}
                                />
                              </div>

                              {/* Pace Input */}
                              <div className="space-y-0.5">
                                <label className="text-[8px] font-black uppercase text-slate-500">Ritmo</label>
                                <input
                                  type="text"
                                  className={`w-full p-1 rounded-lg text-[10px] font-mono font-bold bg-transparent border text-center ${
                                    isLight ? 'border-slate-200 text-slate-800' : 'border-white/10 text-slate-200'
                                  }`}
                                  placeholder="Ex: 05:00"
                                  value={step.targetPaceMin || ''}
                                  onChange={(e) => {
                                    const updated = [...localSteps];
                                    updated[sIdx].targetPaceMin = e.target.value;
                                    setLocalSteps(updated);
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Add Step Action */}
                      <div className="pt-2 border-t border-emerald-500/10">
                        <button
                          type="button"
                          onClick={() => {
                            setLocalSteps([
                              ...localSteps,
                              {
                                id: Math.random().toString(36).substring(2, 11),
                                name: "Intervalo Novo",
                                targetType: "distance",
                                targetValue: 400,
                                targetPaceMin: "05:00"
                              }
                            ]);
                          }}
                          className={`w-full py-2.5 rounded-xl border-2 border-dashed font-black text-[10px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            isLight 
                              ? 'border-emerald-300 text-emerald-800 hover:bg-emerald-50' 
                              : 'border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/5'
                          }`}
                        >
                          <Plus className="w-4 h-4" /> Adicionar Nova Etapa
                        </button>
                      </div>
                    </div>
                  )}

                  {!selectedWorkout.data.completed && isRunningShoeWorkout(editWorkoutType || selectedWorkout.data.type) && (
                    <div className={`p-5 rounded-[2rem] border transition-all ${
                      isLight ? 'bg-slate-50 border-slate-200 text-slate-900 shadow-sm' : 'bg-white/5 border-white/10 text-white'
                    }`}>
                      <ShoeSelectorField
                        shoes={activeAthlete?.shoes}
                        plan={athletePlan}
                        archivedPlans={activeAthlete?.archivedPlans}
                        value={selectedShoeId}
                        onChange={setSelectedShoeId}
                        workoutType={editWorkoutType || selectedWorkout.data.type}
                        isLight={isLight}
                        disabled={isSaving}
                        onOpenGarage={() => {
                          setSelectedWorkout(null);
                          setActivePortalTab('shoes');
                        }}
                      />
                    </div>
                  )}

                  {!selectedWorkout.data.completed && !isStrengthWorkoutType(editWorkoutType || selectedWorkout.data.type) && (
                    <WorkoutWeatherField
                      value={workoutWeather}
                      onChange={setWorkoutWeather}
                      coords={extractFirstCoordinate(currentGpsRoute || selectedWorkout.data.gpsRoute)}
                      date={selectedWorkout.data.date}
                      recordedAt={currentGpsRoute?.recordedAt || selectedWorkout.data.gpsRoute?.recordedAt}
                      collapsible={!hasWorkoutWeather(workoutWeather)}
                      isLight={isLight}
                      disabled={isSaving}
                    />
                  )}

                  {/* RELATÓRIO DE EXECUÇÃO (ENVIAR AO TREINADOR) - Only visible after marking the workout as completed */}
                  {selectedWorkout.data.completed && (
                    <div className={`p-6 rounded-[2rem] border space-y-6 transition-all ${
                      isLight ? 'bg-slate-50 border-slate-200 text-slate-900 shadow-sm' : 'bg-white/5 border-white/5 text-white'
                    }`}>
                      <div className="flex items-center justify-between border-b pb-3 border-emerald-500/10">
                        <div className="flex items-center gap-2">
                          <Activity className="w-5 h-5 text-emerald-500" />
                          <h4 className={`text-sm font-black uppercase italic tracking-tighter ${isLight ? 'text-slate-900' : 'text-white'}`}>
                            Relatório de Execução do Treino
                          </h4>
                        </div>
                      </div>

                      {/* 1. Métricas Reais do Treino */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {/* Distância */}
                        <div className="space-y-1.5">
                          <div className="flex justify-between items-center">
                            <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                              <TrendingUp className="w-3.5 h-3.5 text-emerald-500" /> Distância
                            </label>
                          </div>
                          <div className="relative">
                            <input 
                              type="text"
                              disabled={isSaving}
                              className={`pro-input w-full py-3.5 px-3.5 text-sm font-black italic rounded-2xl outline-none transition-all pr-10 ${
                                isLight ? 'bg-white border-slate-300 text-emerald-800 focus:border-emerald-500' : 'bg-white/5 border-white/10 text-emerald-400 focus:border-emerald-500/50'
                              }`}
                              placeholder="Ex: 10.5"
                              value={distanceEdited?actualDistanceValue:formatDistanceInput(actualDistanceValue)}
                              onChange={e => {setDistanceEdited(true);setActualDistanceValue(e.target.value);}}
                            />
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[8px] font-black italic text-slate-500">
                              KM
                            </div>
                          </div>
                          <div className="text-[9px] font-black uppercase text-slate-500/80 italic pl-1">
                            Plano: {formatDistance(selectedWorkout.data.distance || 0)} KM
                          </div>
                        </div>

                        {/* Tempo */}
                        <div className="space-y-1.5">
                          <div className="flex justify-between items-center">
                            <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                              <Timer className="w-3.5 h-3.5 text-amber-500" /> Tempo Total
                            </label>
                          </div>
                          <div className="relative">
                            <input 
                              type="text"
                              disabled={isSaving}
                              className={`pro-input w-full py-3.5 px-3.5 text-sm font-black italic rounded-2xl outline-none transition-all pr-12 ${
                                isLight ? 'bg-white border-slate-300 text-emerald-800 focus:border-emerald-500' : 'bg-white/5 border-white/10 text-emerald-400 focus:border-emerald-500/50'
                              }`}
                              placeholder="Ex: 45:00"
                              value={actualDurationValue}
                              onChange={e => setActualDurationValue(e.target.value)}
                            />
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[8px] font-black italic text-slate-500">
                              MIN/SEG
                            </div>
                          </div>
                          <div className="text-[9px] font-black uppercase text-slate-500/80 italic pl-1">
                            Plano: {selectedWorkout.data.durationMinutes || '--'} min
                          </div>
                        </div>

                        {/* Frequência Cardíaca Média */}
                        <div className="space-y-1.5">
                          <div className="flex justify-between items-center">
                            <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                              <HeartPulse className="w-3.5 h-3.5 text-rose-500" /> FC Média
                            </label>
                          </div>
                          <div className="relative">
                            <input 
                              type="text"
                              disabled={isSaving}
                              className={`pro-input w-full py-3.5 px-3.5 text-sm font-black italic rounded-2xl outline-none transition-all pr-10 ${
                                isLight ? 'bg-white border-slate-300 text-rose-600 focus:border-rose-500' : 'bg-white/5 border-white/10 text-rose-400 focus:border-rose-500/50'
                              }`}
                              placeholder="Ex: 155"
                              value={actualHeartRateValue}
                              onChange={e => setActualHeartRateValue(e.target.value.replace(/\D/g, ''))}
                            />
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 text-[8px] font-black italic text-slate-500">
                              BPM
                            </div>
                          </div>
                          <div className="text-[9px] font-black uppercase text-slate-500/80 italic pl-1">
                            {actualHeartRateValue ? `${actualHeartRateValue} BPM Média` : 'Opcional'}
                          </div>
                        </div>
                      </div>

                      {/* Real-time Pace & Biometrics calculation badges */}
                      {(() => {
                        const activeRoute = currentGpsRoute || (hasRecordedGpsRoute(selectedWorkout.data.gpsRoute) ? selectedWorkout.data.gpsRoute : undefined);
                        const routeCadence = activeRoute?.avgCadence;
                        const routeCalories = activeRoute?.calories;

                        return (
                          <div className="space-y-4">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              {/* Pace Médio */}
                              <div className={`p-3 rounded-2xl border flex flex-col justify-between transition-all ${
                                isLight ? 'bg-emerald-50/50 border-emerald-100' : 'bg-emerald-500/5 border-emerald-500/10'
                              }`}>
                                <div className="flex items-center gap-1.5 mb-1">
                                  <Activity className="w-3.5 h-3.5 text-emerald-500" />
                                  <span className={`text-[9px] font-black uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                                    Pace Médio
                                  </span>
                                </div>
                                <span className="text-sm font-mono font-black italic text-emerald-500">
                                  {calculatePace(actualDistanceValue, actualDurationValue)} / KM
                                </span>
                              </div>

                              {/* Batimentos */}
                              <div className={`p-3 rounded-2xl border flex flex-col justify-between transition-all ${
                                isLight ? 'bg-rose-50/50 border-rose-100' : 'bg-rose-500/5 border-rose-500/10'
                              }`}>
                                <div className="flex items-center gap-1.5 mb-1">
                                  <HeartPulse className="w-3.5 h-3.5 text-rose-500" />
                                  <span className={`text-[9px] font-black uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                                    FC Média
                                  </span>
                                </div>
                                <span className="text-sm font-mono font-black italic text-rose-500">
                                  {actualHeartRateValue ? `${actualHeartRateValue} BPM` : (activeRoute?.avgHeartRate ? `${activeRoute.avgHeartRate} BPM` : '-- BPM')}
                                </span>
                              </div>

                              {/* Cadência Média */}
                              <div className={`p-3 rounded-2xl border flex flex-col justify-between transition-all ${
                                isLight ? 'bg-purple-50/50 border-purple-100' : 'bg-purple-500/5 border-purple-500/10'
                              }`}>
                                <div className="flex items-center gap-1.5 mb-1">
                                  <Footprints className="w-3.5 h-3.5 text-purple-500" />
                                  <span className={`text-[9px] font-black uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                                    Cadência
                                  </span>
                                </div>
                                <span className="text-sm font-mono font-black italic text-purple-500">
                                  {routeCadence ? `${routeCadence} SPM` : '-- SPM'}
                                </span>
                              </div>

                              {/* Calorias Gastas */}
                              <div className={`p-3 rounded-2xl border flex flex-col justify-between transition-all ${
                                isLight ? 'bg-orange-50/50 border-orange-100' : 'bg-orange-500/5 border-orange-500/10'
                              }`}>
                                <div className="flex items-center gap-1.5 mb-1">
                                  <Flame className="w-3.5 h-3.5 text-orange-500" />
                                  <span className={`text-[9px] font-black uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                                    Gasto Calórico
                                  </span>
                                </div>
                                <span className="text-sm font-mono font-black italic text-orange-500">
                                  {routeCalories ? `${routeCalories} kcal` : '-- kcal'}
                                </span>
                              </div>
                            </div>

                            {activeRoute ? (
                              <RunRouteDetails
                                route={activeRoute}
                                isLight={isLight}
                                structuredWorkout={resolveStructuredWorkoutForShare(selectedWorkout.data)}
                                workoutDescription={selectedWorkout.data.customDescription || selectedWorkout.data.description}
                                workoutType={selectedWorkout.data.type}
                                workoutTitle={selectedWorkout.data.customDescription || selectedWorkout.data.type}
                                workoutDate={selectedWorkout.data.date}
                                athleteName={activeAthlete?.name}
                              />
                            ) : (
                              <WorkoutWeatherBadge
                                weather={workoutWeather || selectedWorkout.data.gpsRoute?.weather}
                                isLight={isLight}
                              />
                            )}
                          </div>
                        );
                      })()}

                      {/* Seletor de Tênis usado no treino */}
                      {isRunningShoeWorkout(editWorkoutType || selectedWorkout.data.type) && (
                        <ShoeSelectorField
                          shoes={activeAthlete?.shoes}
                          plan={athletePlan}
                          archivedPlans={activeAthlete?.archivedPlans}
                          value={selectedShoeId}
                          onChange={setSelectedShoeId}
                          workoutType={editWorkoutType || selectedWorkout.data.type}
                          isLight={isLight}
                          disabled={isSaving}
                          onOpenGarage={() => {
                            setSelectedWorkout(null);
                            setActivePortalTab('shoes');
                          }}
                        />
                      )}

                      {/* Clima do treino (Opcional) */}
                      <WorkoutWeatherField
                        value={workoutWeather}
                        onChange={setWorkoutWeather}
                        coords={extractFirstCoordinate(currentGpsRoute || selectedWorkout.data.gpsRoute)}
                        date={selectedWorkout.data.date}
                        recordedAt={currentGpsRoute?.recordedAt || selectedWorkout.data.gpsRoute?.recordedAt}
                        collapsible={!hasWorkoutWeather(workoutWeather)}
                        isLight={isLight}
                        disabled={isSaving}
                      />

                      {/* 2. Percepção de Esforço (PSE) */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-2 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                            <Zap className="w-4 h-4 text-amber-500" /> Percepção de Esforço (PSE)
                          </label>
                          <span className={`text-[10px] font-black italic uppercase tracking-tighter ${getRPEColor(rpeValue)}`}>
                            {getRPELabel(rpeValue)}
                          </span>
                        </div>
                        
                        <div className="grid grid-cols-5 gap-1.5">
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                            <button
                              key={num}
                              type="button"
                              disabled={isSaving}
                              onClick={() => setRpeValue(num)}
                              className={`h-10 rounded-xl font-black text-xs transition-all border flex items-center justify-center
                                ${rpeValue === num 
                                  ? 'bg-emerald-500 text-white border-emerald-500 font-extrabold shadow-sm' 
                                  : (isLight 
                                      ? 'bg-white text-slate-700 border-slate-200 hover:border-emerald-500 hover:text-emerald-700' 
                                      : 'bg-white/5 text-slate-400 border-white/5 hover:border-emerald-500/50 hover:text-emerald-400')}
                              `}
                            >
                              {num}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* 3. Feedback do Treino */}
                      <div className="space-y-2">
                        <label className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-2 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                          <MessageSquare className="w-4 h-4 text-emerald-500" /> Feedback para o Treinador
                        </label>
                        <textarea 
                          disabled={isSaving}
                          className="pro-input w-full h-28 focus:ring-4 focus:ring-emerald-500/20 text-xs py-3 px-4 rounded-2xl"
                          placeholder="Relate suas sensações, ritmos mantidos, cansaço ou qualquer observação relevante para o Coach..."
                          value={feedbackText}
                          onChange={e => setFeedbackText(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
              {selectedWorkout.data.completed && (
                <div className={`mt-4 p-4 rounded-2xl border space-y-2.5 ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-slate-950/60 border-white/10 text-slate-100'
                }`}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${
                      isLight ? 'text-slate-700' : 'text-slate-300'
                    }`}>
                      <Watch className="w-3.5 h-3.5 text-orange-500" /> Strava &amp; Garmin
                    </span>
                    {(selectedWorkout.data.gpsRoute?.stravaExportedId || selectedWorkout.data.gpsRoute?.stravaActivityId) && (
                      <a
                        href={`https://www.strava.com/activities/${selectedWorkout.data.gpsRoute?.stravaExportedId || selectedWorkout.data.gpsRoute?.stravaActivityId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-orange-600 dark:text-orange-400 inline-flex items-center gap-1 hover:underline"
                      >
                        Ver no Strava <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isExportingWorkoutToStrava}
                      onClick={async () => {
                        if (!activeAthlete || isExportingWorkoutToStrava) return;
                        setIsExportingWorkoutToStrava(true);
                        setWorkoutStravaError('');
                        setWorkoutStravaSuccess('');
                        try {
                          const routeForExport = currentGpsRoute || (hasRecordedGpsRoute(selectedWorkout.data.gpsRoute) ? selectedWorkout.data.gpsRoute : undefined);
                          const distKm = Number(String(actualDistanceValue || selectedWorkout.data.actualDistance || selectedWorkout.data.distance || 0).replace(',', '.')) || 0;
                          const durSec =
                            parseDurationTextToSeconds(actualDurationValue || selectedWorkout.data.actualDuration) ||
                            routeForExport?.totalDurationSeconds ||
                            (selectedWorkout.data.durationMinutes ? selectedWorkout.data.durationMinutes * 60 : 1800);
                          const hr = actualHeartRateValue ? Number(actualHeartRateValue) : selectedWorkout.data.avgHeartRate;
                          const res = await exportWorkoutToStrava(activeAthlete.id, {
                            title: editCustomDescription || selectedWorkout.data.customDescription || selectedWorkout.data.type,
                            workoutType: editWorkoutType || selectedWorkout.data.type,
                            date: selectedWorkout.data.date,
                            distanceKm: distKm,
                            durationSeconds: durSec,
                            avgHeartRate: hr,
                            calories: routeForExport?.calories,
                            feedback: feedbackText || selectedWorkout.data.feedback,
                            route: routeForExport,
                          });
                          const exportedId = Number(res.stravaActivityId || res.uploadId || 0);
                          const exportedAt = new Date().toISOString();
                          if (exportedId > 0) {
                            const nextGps = {
                              ...(selectedWorkout.data.gpsRoute && typeof selectedWorkout.data.gpsRoute === 'object' ? selectedWorkout.data.gpsRoute : {}),
                              stravaExportedId: exportedId,
                              stravaExportedAt: exportedAt,
                            };
                            await updateWorkoutStatus(
                              activeAthlete.id,
                              selectedWorkout.weekIndex,
                              selectedWorkout.dayIndex,
                              true,
                              feedbackText || selectedWorkout.data.feedback || '',
                              rpeValue || selectedWorkout.data.rpe || 0,
                              selectedWorkout.data.exercises,
                              distKm,
                              undefined,
                              undefined,
                              undefined,
                              undefined,
                              undefined,
                              undefined,
                              nextGps,
                              selectedWorkout.data.structuredWorkout?.steps,
                              actualDurationValue || selectedWorkout.data.actualDuration,
                              hr
                            );
                            setSelectedWorkout((prev) =>
                              prev
                                ? { ...prev, data: { ...prev.data, gpsRoute: nextGps } }
                                : null
                            );
                          }
                          setWorkoutStravaSuccess('Treino enviado para o Strava!');
                        } catch (err: any) {
                          setWorkoutStravaError(err?.message || 'Não foi possível enviar ao Strava.');
                        } finally {
                          setIsExportingWorkoutToStrava(false);
                        }
                      }}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {isExportingWorkoutToStrava ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUpFromLine className="w-3.5 h-3.5" />}
                      {selectedWorkout.data.gpsRoute?.stravaExportedId ? 'Reenviar ao Strava' : 'Enviar ao Strava'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const routeForExport = currentGpsRoute || (hasRecordedGpsRoute(selectedWorkout.data.gpsRoute) ? selectedWorkout.data.gpsRoute : undefined);
                        const distKm = Number(String(actualDistanceValue || selectedWorkout.data.actualDistance || selectedWorkout.data.distance || 0).replace(',', '.')) || 0;
                        const durSec =
                          parseDurationTextToSeconds(actualDurationValue || selectedWorkout.data.actualDuration) ||
                          routeForExport?.totalDurationSeconds ||
                          (selectedWorkout.data.durationMinutes ? selectedWorkout.data.durationMinutes * 60 : 1800);
                        const hr = actualHeartRateValue ? Number(actualHeartRateValue) : selectedWorkout.data.avgHeartRate;
                        const tcx = buildTcxDocument({
                          title: editCustomDescription || selectedWorkout.data.customDescription || selectedWorkout.data.type,
                          workoutType: editWorkoutType || selectedWorkout.data.type,
                          date: selectedWorkout.data.date,
                          distanceKm: distKm,
                          durationSeconds: durSec,
                          avgHeartRate: hr,
                          calories: routeForExport?.calories,
                          feedback: feedbackText || selectedWorkout.data.feedback,
                          route: routeForExport,
                        });
                        downloadWorkoutFile(`prorun-${selectedWorkout.data.date || 'treino'}.tcx`, tcx);
                      }}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        isLight ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100' : 'bg-slate-900 border-white/10 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      <Download className="w-3.5 h-3.5" /> Baixar .TCX (Garmin)
                    </button>
                    {((currentGpsRoute?.points?.length || 0) >= 2 || (selectedWorkout.data.gpsRoute?.points?.length || 0) >= 2 || Boolean(currentGpsRoute?.polyline || selectedWorkout.data.gpsRoute?.polyline)) && (
                      <button
                        type="button"
                        onClick={() => {
                          const routeForExport = currentGpsRoute || selectedWorkout.data.gpsRoute;
                          const distKm = Number(String(actualDistanceValue || selectedWorkout.data.actualDistance || selectedWorkout.data.distance || 0).replace(',', '.')) || 0;
                          const durSec =
                            parseDurationTextToSeconds(actualDurationValue || selectedWorkout.data.actualDuration) ||
                            routeForExport?.totalDurationSeconds ||
                            1800;
                          const gpx = buildGpxDocument({
                            title: editCustomDescription || selectedWorkout.data.customDescription || selectedWorkout.data.type,
                            workoutType: editWorkoutType || selectedWorkout.data.type,
                            date: selectedWorkout.data.date,
                            distanceKm: distKm,
                            durationSeconds: durSec,
                            avgHeartRate: actualHeartRateValue ? Number(actualHeartRateValue) : selectedWorkout.data.avgHeartRate,
                            calories: routeForExport?.calories,
                            feedback: feedbackText || selectedWorkout.data.feedback,
                            route: routeForExport,
                          });
                          downloadWorkoutFile(`prorun-${selectedWorkout.data.date || 'treino'}.gpx`, gpx);
                        }}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                          isLight ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100' : 'bg-slate-900 border-white/10 text-slate-200 hover:bg-slate-800'
                        }`}
                      >
                        <Download className="w-3.5 h-3.5" /> .GPX
                      </button>
                    )}
                    {(selectedWorkout.data.gpsRoute?.stravaActivityId ||
                      selectedWorkout.data.gpsRoute?.stravaExportedId ||
                      selectedWorkout.data.gpsRoute?.source === 'strava_sync') && (
                      <button
                        type="button"
                        disabled={isUnlinkingStrava || isExportingWorkoutToStrava}
                        onClick={() => {
                          setWorkoutStravaError('');
                          setWorkoutStravaSuccess('');
                          setConfirmingStravaUnlink(true);
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <Unlink className="w-3.5 h-3.5" /> Desvincular do Strava
                      </button>
                    )}
                  </div>
                  {confirmingStravaUnlink && (
                    <div
                      role="alertdialog"
                      aria-label="Confirmar desvinculação do Strava"
                      className={`p-3.5 rounded-xl border space-y-2.5 ${
                        isLight ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-rose-950/50 border-rose-500/40 text-rose-100'
                      }`}
                    >
                      <p className="text-xs font-bold leading-relaxed">
                        Desvincular este treino do Strava? A execução e o GPS importado serão removidos, a prescrição será mantida e a atividade ficará liberada para importar novamente no treino correto.
                      </p>
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          disabled={isUnlinkingStrava}
                          onClick={() => setConfirmingStravaUnlink(false)}
                          className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-bold cursor-pointer disabled:opacity-50 ${
                            isLight ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100' : 'bg-slate-900 border-white/10 text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={isUnlinkingStrava}
                          onClick={async () => {
                            if (!activeAthlete || isUnlinkingStrava) return;
                            setIsUnlinkingStrava(true);
                            setWorkoutStravaError('');
                            try {
                              await unlinkWorkoutExecution(
                                activeAthlete.id,
                                selectedWorkout.weekIndex,
                                selectedWorkout.dayIndex
                              );
                              setConfirmingStravaUnlink(false);
                              setFeedbackText('');
                              setRpeValue(0);
                              setActualDistanceValue('');
                              setActualDurationValue('');
                              setActualHeartRateValue('');
                              setCurrentGpsRoute(null);
                              setSelectedWorkout((prev) => {
                                if (!prev) return null;
                                const cleaned = { ...prev.data, completed: false, feedback: '', rpe: 0 };
                                delete cleaned.actualDistance;
                                delete cleaned.actualDuration;
                                delete cleaned.avgHeartRate;
                                delete cleaned.gpsRoute;
                                return { ...prev, data: cleaned };
                              });
                              addNotification({
                                title: 'Treino desvinculado do Strava',
                                message: 'Prescrição preservada. A atividade já pode ser importada novamente no dia correto.',
                                type: 'success',
                                category: 'workout',
                              } as any);
                              setWorkoutStravaSuccess('Treino desvinculado do Strava!');
                            } catch (err: any) {
                              setWorkoutStravaError(err?.message || 'Não foi possível desvincular este treino do Strava.');
                            } finally {
                              setIsUnlinkingStrava(false);
                            }
                          }}
                          className="min-h-[40px] px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase italic inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isUnlinkingStrava ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Unlink className="w-3.5 h-3.5" />}
                          {isUnlinkingStrava ? 'Desvinculando...' : 'Confirmar desvinculação'}
                        </button>
                      </div>
                    </div>
                  )}
                  {workoutStravaError && (
                    <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-red-500 font-semibold">
                      <span>{workoutStravaError}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedWorkout(null);
                          setShowStravaModal(true);
                        }}
                        className="underline font-bold cursor-pointer"
                      >
                        Abrir conexões Strava
                      </button>
                    </div>
                  )}
                  {workoutStravaSuccess && (
                    <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{workoutStravaSuccess}</p>
                  )}
                </div>
              )}
              {(selectedWorkout.data.coachFeedback || selectedWorkout.data.coachReaction || (userRole === 'coach' && selectedWorkout.data.completed)) && (
                <div className={`mt-4 p-4 rounded-2xl border space-y-3 ${
                  isLight ? 'bg-emerald-50/80 border-emerald-200 text-slate-900' : 'bg-emerald-950/30 border-emerald-500/25 text-slate-100'
                }`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 ${
                      isLight ? 'text-emerald-800' : 'text-emerald-300'
                    }`}>
                      <MessageSquare className="w-3.5 h-3.5" /> Resposta do Treinador
                    </span>
                    {selectedWorkout.data.coachReaction && (
                      <span className="text-base leading-none">{selectedWorkout.data.coachReaction}</span>
                    )}
                  </div>

                  {selectedWorkout.data.coachFeedback && (
                    <p className={`text-xs leading-relaxed font-medium ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                      {selectedWorkout.data.coachFeedback}
                    </p>
                  )}

                  {userRole === 'coach' && selectedWorkout.data.completed && (
                    <div className="space-y-2.5 pt-2 border-t border-emerald-500/15">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {['👏', '🔥', '💪', '🎯'].map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => setCoachReplyReaction(prev => prev === emoji ? '' : emoji)}
                            className={`min-h-[44px] min-w-[44px] px-3 rounded-xl border text-base transition-all cursor-pointer ${
                              coachReplyReaction === emoji
                                ? 'bg-emerald-500 border-emerald-400 text-white shadow-sm'
                                : isLight
                                  ? 'bg-white border-emerald-200 hover:bg-emerald-100/60'
                                  : 'bg-slate-900 border-white/10 hover:bg-slate-800'
                            }`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={2}
                        value={coachReplyText}
                        onChange={(e) => setCoachReplyText(e.target.value)}
                        placeholder="Escreva um retorno curto para o aluno sobre este treino..."
                        className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          isLight ? 'bg-white border-emerald-200 text-slate-900' : 'bg-slate-900 border-white/10 text-white'
                        }`}
                      />
                      {coachReplyError && (
                        <p className="text-xs font-semibold text-red-500">{coachReplyError}</p>
                      )}
                      <button
                        type="button"
                        disabled={isSavingCoachReply}
                        onClick={async () => {
                          if (!activeAthlete || isSavingCoachReply) return;
                          setIsSavingCoachReply(true);
                          setCoachReplyError('');
                          try {
                            await saveCoachWorkoutFeedback({
                              athleteId: activeAthlete.id,
                              weekIndex: selectedWorkout.weekIndex,
                              dayIndex: selectedWorkout.dayIndex,
                              coachFeedback: coachReplyText,
                              coachReaction: coachReplyReaction || undefined
                            });
                            setSelectedWorkout(prev => prev ? {
                              ...prev,
                              data: {
                                ...prev.data,
                                coachFeedback: coachReplyText.trim() || undefined,
                                coachReaction: coachReplyReaction || undefined,
                                coachFeedbackAt: (coachReplyText.trim() || coachReplyReaction) ? new Date().toISOString() : undefined
                              }
                            } : null);
                          } catch (err: any) {
                            setCoachReplyError(err?.message || 'Não foi possível salvar o retorno.');
                          } finally {
                            setIsSavingCoachReply(false);
                          }
                        }}
                        className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-all disabled:opacity-50 cursor-pointer"
                      >
                        {isSavingCoachReply ? 'Salvando resposta...' : 'Salvar resposta do treinador'}
                      </button>
                    </div>
                  )}
                </div>
              )}
              {workoutSaveError && (
                <p role="alert" className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs font-semibold text-red-400">
                  {workoutSaveError}
                </p>
              )}
            </div>

            {!selectedWorkout.data.completed ? (
              <div className={`p-4 sm:p-6 border-t font-sans pb-[max(1.5rem,env(safe-area-inset-bottom))] ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900 border-white/5'
              }`}>
                {isStrengthWorkoutType(editWorkoutType || selectedWorkout.data.type) ? (
                  /* RODAPÉ EXCLUSIVO DE FORTALECIMENTO (SEM BOTÃO DE CORRIDA / ESTEIRA) */
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => {
                        if (!actualDurationValue) {
                          setActualDurationValue(selectedWorkout.data.durationMinutes ? `${selectedWorkout.data.durationMinutes}:00` : '45:00');
                        }
                        if (!rpeValue) {
                          setRpeValue(selectedWorkout.data.rpe || 6);
                        }
                        handleToggleComplete(false);
                      }}
                      className="py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                      <span>CONCLUIR FORTALECIMENTO</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => {
                        if (!actualDurationValue) {
                          setActualDurationValue(selectedWorkout.data.durationMinutes ? `${selectedWorkout.data.durationMinutes}:00` : '45:00');
                        }
                        if (!rpeValue) {
                          setRpeValue(selectedWorkout.data.rpe || 6);
                        }
                        handleSaveAndShareWorkout();
                      }}
                      className="py-3.5 bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-400 hover:to-teal-400 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                      <Camera className="w-4 h-4" />
                      <span>CONCLUIR E POSTAR</span>
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShowGpsTracker(true)}
                        className="py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                      >
                        <Play className="w-4 h-4 fill-white" />
                        <span>INICIAR CORRIDA</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!actualDistanceValue && selectedWorkout.data.distance) {
                            setDistanceEdited(false);
                            setActualDistanceValue(String(selectedWorkout.data.distance));
                          }
                          if (!actualDurationValue && selectedWorkout.data.durationMinutes) {
                            setActualDurationValue(`${selectedWorkout.data.durationMinutes}:00`);
                          }
                          if (!actualHeartRateValue && (selectedWorkout.data.avgHeartRate || selectedWorkout.data.gpsRoute?.avgHeartRate)) {
                            setActualHeartRateValue(String(selectedWorkout.data.avgHeartRate || selectedWorkout.data.gpsRoute?.avgHeartRate));
                          }
                          handleSaveAndShareWorkout();
                        }}
                        className="py-3.5 bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-400 hover:to-teal-400 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                      >
                        <Camera className="w-4 h-4" />
                        <span>CONCLUIR E POSTAR</span>
                      </button>
                    </div>
                    <div className="mt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (!actualDistanceValue && selectedWorkout.data.distance) {
                            setDistanceEdited(false);
                            setActualDistanceValue(String(selectedWorkout.data.distance));
                          }
                          if (!actualDurationValue && selectedWorkout.data.durationMinutes) {
                            setActualDurationValue(`${selectedWorkout.data.durationMinutes}:00`);
                          }
                          if (!actualHeartRateValue && (selectedWorkout.data.avgHeartRate || selectedWorkout.data.gpsRoute?.avgHeartRate)) {
                            setActualHeartRateValue(String(selectedWorkout.data.avgHeartRate || selectedWorkout.data.gpsRoute?.avgHeartRate));
                          }
                          setSelectedWorkout(prev => prev ? {
                            ...prev,
                            data: {
                              ...prev.data,
                              completed: true
                            }
                          } : null);
                        }}
                        className={`w-full py-2.5 rounded-xl font-bold text-[11px] uppercase tracking-wider transition-all border flex items-center justify-center gap-1.5 cursor-pointer ${
                          isLight 
                            ? 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200' 
                            : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Preencher Métricas Manuais / Esteira</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className={`p-6 md:p-8 border-t font-sans pb-[max(1.5rem,env(safe-area-inset-bottom))] ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900 border-white/5'
              }`}>
                <div className="space-y-3">
                  {(editWorkoutType !== 'Descanso' || selectedWorkout.data.completed || hasRecordedGpsRoute(selectedWorkout.data.gpsRoute) || (actualDistanceValue !== '' && Number(actualDistanceValue) > 0)) && (
                    <button
                      type="button"
                      onClick={() => {
                        const effectiveType = editWorkoutType || selectedWorkout.data.type || 'Treino';
                        const isStrength = isStrengthWorkoutType(effectiveType);
                        const parsedDist = actualDistanceValue !== '' ? Number(String(actualDistanceValue).replace(',', '.')) : undefined;
                        const distKm = isStrength ? 0 : (parsedDist || currentGpsRoute?.totalDistanceKm || selectedWorkout.data.actualDistance || selectedWorkout.data.distance || 0);
                        const durSec = actualDurationValue !== ''
                          ? parseDurationStringToSeconds(actualDurationValue)
                          : (currentGpsRoute?.totalDurationSeconds || currentGpsRoute?.durationSeconds || (selectedWorkout.data.actualDuration ? parseDurationStringToSeconds(selectedWorkout.data.actualDuration) : (isStrength ? 2700 : (selectedWorkout.data.distance ? Math.round(selectedWorkout.data.distance * 300) : 1800))));
                        const pace = isStrength
                          ? '--'
                          : calculatePace(
                              String(distKm),
                              actualDurationValue !== '' ? actualDurationValue : (selectedWorkout.data.actualDuration || formatSecondsToTimeString(currentGpsRoute?.totalDurationSeconds || currentGpsRoute?.durationSeconds || 1800))
                            );
                        const heartRate = actualHeartRateValue !== '' ? Number(actualHeartRateValue) : (currentGpsRoute?.avgHeartRate || selectedWorkout.data.avgHeartRate || selectedWorkout.data.gpsRoute?.avgHeartRate);

                        setShareWorkoutData({
                          title: editCustomDescription?.slice(0, 45) || selectedWorkout.data.customDescription?.slice(0, 45) || `${effectiveType}`,
                          athleteName: activeAthlete?.name,
                          date: selectedWorkout.data.date || new Date().toLocaleDateString('pt-BR'),
                          distanceKm: distKm,
                          durationSeconds: durSec,
                          avgPace: pace,
                          elevationGainMeters: isStrength ? undefined : (currentGpsRoute?.elevationGainMeters || selectedWorkout.data.gpsRoute?.elevationGainMeters || selectedWorkout.data.route?.elevationGainMeters),
                          avgHeartRate: heartRate,
                          route: isStrength ? undefined : (currentGpsRoute || shareScheduledRoute(selectedWorkout.data.gpsRoute || selectedWorkout.data.route)),
                          workoutType: effectiveType,
                          workoutDescription: editCustomDescription || selectedWorkout.data.customDescription || selectedWorkout.data.description,
                          initialBackgroundType: 'transparent',
                          initialPhotoUrl: (selectedWorkout.data as any).photoUrl || (selectedWorkout.data as any).imageUrl || undefined,
                          rpe: rpeValue || selectedWorkout.data.rpe || (isStrength ? 6 : undefined),
                          exercisesCount: localExercises?.length || selectedWorkout.data.exercises?.length || 0,
                          structuredWorkout: resolveStructuredWorkoutForShare(selectedWorkout.data),
                          completedSteps: currentGpsRoute?.completedSteps || selectedWorkout.data.gpsRoute?.completedSteps || selectedWorkout.data.route?.completedSteps,
                          weather: normalizeWorkoutWeather(workoutWeather || currentGpsRoute?.weather || selectedWorkout.data.gpsRoute?.weather || selectedWorkout.data.route?.weather)
                        });
                        setSelectedWorkout(null);
                      }}
                      className="w-full py-4 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-400 hover:to-teal-400 text-white font-black text-xs uppercase italic tracking-wider flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-500/25 cursor-pointer active:scale-[0.98]"
                    >
                      <Camera className="w-4 h-4" />
                      <span>POSTAR FOTO / COMPARTILHAR CARD</span>
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <button 
                      onClick={() => handleToggleComplete(false)} 
                      disabled={isSaving}
                      className={`py-3.5 rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer
                        ${isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-white/5 hover:bg-white/10 text-slate-300'}
                        disabled:opacity-50`}
                    >
                      {(editWorkoutType === 'Descanso' && !selectedWorkout.data.completed && !hasRecordedGpsRoute(selectedWorkout.data.gpsRoute)) ? 'DESMARCAR DESCANSO' : 'DESMARCAR CONCLUÍDO'}
                    </button>
                    <button 
                      onClick={() => handleToggleComplete(true)} 
                      disabled={isSaving}
                      className="py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {isSaving ? (
                        <div className="flex items-center gap-2">
                          {saveSuccess ? <Check className="w-5 h-5 animate-fade-in" /> : <Loader2 className="w-5 h-5 animate-spin" />}
                          <span>{saveSuccess ? 'SALVO!' : 'SALVANDO...'}</span>
                        </div>
                      ) : (
                        'SALVAR ALTERAÇÕES'
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* Modal de Nova Meta */}
      <AnimatePresence>
        {showGoalModal && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-md px-6">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-slate-900 rounded-[2.5rem] w-full max-w-sm overflow-hidden shadow-2xl p-8 border border-white/5"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-black italic uppercase tracking-tighter text-white">Nova Meta</h3>
                <button onClick={() => setShowGoalModal(false)} className="p-2 bg-white/5 rounded-full text-slate-400 hover:text-white transition-colors"><X className="w-4 h-4" /></button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="pro-label">Título da Meta</label>
                  <input 
                    type="text" 
                    className="pro-input w-full" 
                    placeholder="Ex: Correr 100km total"
                    value={newGoal.title}
                    onChange={e => setNewGoal(prev => ({ ...prev, title: e.target.value }))}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="pro-label">Tipo</label>
                    <select 
                      className="pro-input w-full cursor-pointer"
                      value={newGoal.type}
                      onChange={e => setNewGoal(prev => ({ ...prev, type: e.target.value as any }))}
                    >
                      <option value="distance" className="bg-slate-900">Distância (KM)</option>
                      <option value="frequency" className="bg-slate-900">Frequência</option>
                      <option value="consistency" className="bg-slate-900">Consistência</option>
                    </select>
                  </div>
                  <div>
                    <label className="pro-label">Alvo</label>
                    <input 
                      type="number" 
                      className="pro-input w-full"
                      value={newGoal.targetValue}
                      onChange={e => setNewGoal(prev => ({ ...prev, targetValue: Number(e.target.value) }))}
                    />
                  </div>
                </div>

                <div>
                  <label className="pro-label">Prazo</label>
                  <input 
                    type="date" 
                    className="pro-input w-full uppercase"
                    value={newGoal.deadline}
                    onChange={e => setNewGoal(prev => ({ ...prev, deadline: e.target.value }))}
                  />
                </div>

                <button 
                  onClick={handleAddGoal}
                  className="w-full bg-emerald-500 text-emerald-950 font-black py-4 rounded-2xl uppercase italic tracking-widest mt-4 shadow-[0_10px_20px_rgba(16,185,129,0.3)] hover:bg-emerald-400 transition-all"
                >
                  Confirmar Desafio
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de Detalhes da Conquista */}
      <AnimatePresence>
        {selectedAchievement && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md" onClick={() => setSelectedAchievement(null)}>
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-slate-900 rounded-[3rem] w-full max-w-sm overflow-hidden shadow-2xl p-8 border border-white/10 relative"
              onClick={e => e.stopPropagation()}
            >
              <button 
                onClick={() => setSelectedAchievement(null)} 
                className="absolute top-6 right-6 p-2 bg-white/5 rounded-full text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex flex-col items-center text-center">
                <div className="w-24 h-24 bg-emerald-500/20 rounded-[2.5rem] flex items-center justify-center text-5xl mb-6 shadow-[0_0_40px_rgba(16,185,129,0.2)] border border-emerald-500/20">
                  {selectedAchievement.icon}
                </div>
                
                <h3 className="text-2xl font-black italic uppercase tracking-tighter text-white mb-2 leading-none">
                  {selectedAchievement.name}
                </h3>
                
                <p className="text-[10px] font-black text-emerald-400 uppercase tracking-[0.2em] mb-6 italic">
                  Conquistado em {new Date(selectedAchievement.dateEarned).toLocaleDateString()}
                </p>

                <div className="bg-white/5 p-6 rounded-3xl border border-white/5 w-full">
                  <p className="text-slate-300 font-medium italic leading-relaxed">
                    {selectedAchievement.description}
                  </p>
                </div>

                <button 
                  onClick={() => setSelectedAchievement(null)}
                  className="w-full bg-emerald-500 text-emerald-950 font-black py-4 rounded-2xl uppercase italic tracking-widest mt-8 shadow-[0_10px_20px_rgba(16,185,129,0.3)] hover:bg-emerald-400 transition-all font-sans"
                >
                  Continuar Evoluindo
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Portal de Impressão e Exportação de Imagens */}
      {activeAthlete && portalRoot && createPortal(
        <PrintLayout 
          athlete={activeAthlete} 
          plan={athletePlan?.weeks || []} 
          paces={paces} 
          goal={athletePlan?.specificGoal || "Plano de Treinamento e Performance"} 
          totalWeeks={athletePlan?.weeks?.length || 0}
        />,
        portalRoot
      )}

      {/* Hidden file inputs for Camera and Gallery photo pick */}
      <input
        ref={completionCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleCompletionPhotoUpload}
      />
      <input
        ref={completionGalleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleCompletionPhotoUpload}
      />

      {/* Modal de Conclusão do Treino - Mensagem para Postar & Tirar Foto */}
      {completedWorkoutPrompt && createPortal(
        <div className="fixed inset-0 z-[10001] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in">
          <div 
            className="bg-slate-900 border border-emerald-500/40 rounded-[2.5rem] p-6 sm:p-8 text-white shadow-2xl max-w-md w-full relative overflow-hidden space-y-6"
            onClick={e => e.stopPropagation()}
          >
            {/* Ambient glow */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-64 h-32 bg-emerald-500/20 blur-3xl pointer-events-none rounded-full" />

            {/* Header with celebration badge */}
            <div className="text-center relative z-10 space-y-2">
              <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-400 p-0.5 mx-auto shadow-lg shadow-emerald-500/30 animate-bounce">
                <div className="w-full h-full bg-slate-900 rounded-full flex items-center justify-center text-3xl">
                  🎉
                </div>
              </div>
              <span className="text-[10px] font-black uppercase tracking-[0.25em] text-emerald-400 italic">
                Treino Finalizado
              </span>
              <h3 className="text-2xl font-black italic uppercase tracking-tight text-white leading-none">
                Parabéns, Treino Concluído!
              </h3>
              <p className="text-xs text-slate-300 font-medium">
                Seus dados foram sincronizados com seu treinador. Deseja postar seu treino com uma foto agora?
              </p>
            </div>

            {/* Resumo do Treino (Métricas Calculadas: Distância, Tempo, Pace) */}
            <div className="grid grid-cols-3 gap-2 bg-slate-950/80 p-4 rounded-2xl border border-white/5 relative z-10">
              <div className="text-center space-y-0.5">
                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Distância</span>
                <span className="text-base sm:text-lg font-black font-mono text-emerald-400">
                  {formatDistance(completedWorkoutPrompt.distanceKm)} <span className="text-[9px]">KM</span>
                </span>
              </div>
              <div className="text-center space-y-0.5 border-x border-white/5">
                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Tempo</span>
                <span className="text-base sm:text-lg font-black font-mono text-white">
                  {formatSecondsToTimeString(completedWorkoutPrompt.durationSeconds)}
                </span>
              </div>
              <div className="text-center space-y-0.5">
                <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Pace Médio</span>
                <span className="text-base sm:text-lg font-black font-mono text-teal-400">
                  {completedWorkoutPrompt.avgPace} <span className="text-[9px]">/km</span>
                </span>
              </div>
            </div>

            {(() => {
              const promptRoute =
                completedWorkoutPrompt.route ||
                completedWorkoutPrompt.workout.gpsRoute ||
                completedWorkoutPrompt.workout.route;
              const promptIntervalReport = resolveIntervalMetricsForWorkout(
                promptRoute,
                resolveStructuredWorkoutForShare(completedWorkoutPrompt.workout),
                completedWorkoutPrompt.workout.customDescription || completedWorkoutPrompt.workout.description,
                completedWorkoutPrompt.workout.type
              );
              return promptIntervalReport ? (
                <div className="relative z-10">
                  <IntervalMetricsTriggerCard
                    report={promptIntervalReport}
                    workoutTitle={
                      completedWorkoutPrompt.workout.customDescription ||
                      completedWorkoutPrompt.workout.type
                    }
                    workoutDate={completedWorkoutPrompt.workout.date}
                    athleteName={activeAthlete?.name}
                    workoutAvgHeartRate={promptRoute?.avgHeartRate ?? completedWorkoutPrompt.workout.avgHeartRate}
                    workoutMaxHeartRate={promptRoute?.maxHeartRate}
                    isLight={false}
                  />
                </div>
              ) : null;
            })()}

            {/* Ações de Compartilhamento / Tirar Foto */}
            <div className="space-y-2.5 relative z-10 pt-1">
              {/* Botão Principal: Tirar Foto para o Treino */}
              <button
                type="button"
                onClick={() => {
                  if (completionCameraInputRef.current) {
                    completionCameraInputRef.current.click();
                  }
                }}
                className="w-full py-4 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs uppercase italic tracking-wider shadow-xl shadow-emerald-950/50 flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] cursor-pointer"
              >
                <Camera className="w-5 h-5 text-slate-950 fill-current" />
                <span>Tirar Foto & Postar Treino</span>
              </button>

              {/* Botão Secundário: Galeria / Card sem foto de câmera */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (completionGalleryInputRef.current) {
                      completionGalleryInputRef.current.click();
                    }
                  }}
                  className="py-3 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Foto da Galeria</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShareWorkoutData({
                      title: completedWorkoutPrompt.workout.customDescription?.slice(0, 45) || `${completedWorkoutPrompt.workout.type || 'Treino'}`,
                      athleteName: activeAthlete?.name,
                      date: completedWorkoutPrompt.workout.date || new Date().toLocaleDateString('pt-BR'),
                      distanceKm: completedWorkoutPrompt.distanceKm,
                      durationSeconds: completedWorkoutPrompt.durationSeconds,
                      avgPace: completedWorkoutPrompt.avgPace,
                      elevationGainMeters: completedWorkoutPrompt.route?.elevationGainMeters || completedWorkoutPrompt.workout.gpsRoute?.elevationGainMeters || completedWorkoutPrompt.workout.route?.elevationGainMeters,
                      avgHeartRate: completedWorkoutPrompt.route?.avgHeartRate || completedWorkoutPrompt.workout.avgHeartRate || completedWorkoutPrompt.workout.gpsRoute?.avgHeartRate,
                      route: completedWorkoutPrompt.route || completedWorkoutPrompt.workout.gpsRoute || completedWorkoutPrompt.workout.route,
                      workoutType: completedWorkoutPrompt.workout.type,
                      workoutDescription: completedWorkoutPrompt.workout.customDescription || completedWorkoutPrompt.workout.description,
                      rpe: completedWorkoutPrompt.rpe,
                      structuredWorkout: resolveStructuredWorkoutForShare(completedWorkoutPrompt.workout),
                      completedSteps: completedWorkoutPrompt.route?.completedSteps || completedWorkoutPrompt.workout.gpsRoute?.completedSteps || completedWorkoutPrompt.workout.route?.completedSteps,
                      weather: normalizeWorkoutWeather(completedWorkoutPrompt.route?.weather || completedWorkoutPrompt.workout.gpsRoute?.weather || completedWorkoutPrompt.workout.route?.weather)
                    });
                    setCompletedWorkoutPrompt(null);
                  }}
                  className="py-3 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-teal-400" />
                  <span>Card Oficial</span>
                </button>
              </div>

              {/* Dispensar */}
              <button
                type="button"
                onClick={() => setCompletedWorkoutPrompt(null)}
                className="w-full py-2.5 text-center text-slate-400 hover:text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Agora Não / Concluir
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal de Compartilhamento Social de Treino (Card / Story) */}
      {shareWorkoutData && (
        <WorkoutShareModal
          data={shareWorkoutData}
          onClose={() => setShareWorkoutData(null)}
        />
      )}

      {/* Modal de Reagendamento / Alteração de Data pelo Atleta */}
      {athleteRescheduling && athletePlan && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-slate-950/85 backdrop-blur-md no-print overflow-y-auto">
          <div className={`rounded-[2.5rem] w-full max-w-lg overflow-hidden shadow-2xl animate-fade-in-up flex flex-col max-h-[90vh] border relative my-auto transition-colors ${
            isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-white/10 text-white'
          }`}>
            {/* Topo do Modal */}
            <div className={`p-4 sm:p-6 border-b flex items-center justify-between gap-3 ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/60 border-white/10'
            }`}>
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                  isLight ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
                }`}>
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`text-lg font-black uppercase italic tracking-tight ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}>
                    Alterar Data / Reagendar
                  </h3>
                  <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Mova este treino para outro dia da semana
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAthleteRescheduling(null)}
                className={`p-2 rounded-xl transition-colors ${
                  isLight ? 'hover:bg-slate-200 text-slate-500 hover:text-slate-800' : 'hover:bg-white/10 text-slate-400 hover:text-white'
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conteúdo */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
              {/* Treino Selecionado */}
              <div className={`p-4 rounded-2xl border ${
                isLight ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-emerald-500/10 border-emerald-500/20 text-white'
              }`}>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className={`text-[10px] font-black uppercase tracking-wider ${
                    isLight ? 'text-emerald-700' : 'text-emerald-400'
                  }`}>
                    Treino a Mover
                  </span>
                  <span className={`text-xs font-bold ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                    Semana {athleteRescheduling.weekIndex + 1} • {diasSemanaFull[athleteRescheduling.dayIndex]}
                  </span>
                </div>
                <p className="text-base font-black uppercase italic flex items-center gap-2">
                  <span>{athleteRescheduling.workout?.type || 'Treino'}</span>
                  {(athleteRescheduling.workout?.distance || 0) > 0 && (
                    <span className="text-xs font-bold bg-emerald-500/20 text-emerald-600 px-2 py-0.5 rounded-full">
                      {formatDistance(athleteRescheduling.workout.distance)} km
                    </span>
                  )}
                </p>
                {athleteRescheduling.workout?.customDescription && (
                  <p className={`text-xs italic mt-1.5 p-2 rounded-xl border ${
                    isLight ? 'bg-white/80 border-emerald-100 text-slate-700' : 'bg-black/20 border-white/5 text-slate-300'
                  }`}>
                    "{athleteRescheduling.workout.customDescription}"
                  </p>
                )}
              </div>

              {/* Seletor por Data Específica */}
              <div className="space-y-2">
                <label className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${
                  isLight ? 'text-slate-700' : 'text-slate-300'
                }`}>
                  <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Escolha a Nova Data do Treino:</span>
                </label>
                <input
                  type="date"
                  value={athleteRescheduleDate}
                  onChange={(e) => handleAthleteDateChange(e.target.value)}
                  className={`w-full border rounded-xl px-4 py-2.5 text-sm font-bold outline-none transition-colors cursor-pointer ${
                    isLight 
                      ? 'bg-slate-50 border-slate-300 text-slate-900 focus:border-emerald-500' 
                      : 'bg-slate-800 border-white/10 text-white focus:border-emerald-500'
                  }`}
                />
              </div>

              {/* Seletor de Dia da Semana (Atalho Rápido) */}
              <div className="space-y-2.5">
                <label className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${
                  isLight ? 'text-slate-700' : 'text-slate-300'
                }`}>
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                  <span>Ou escolha o Dia da Semana desejado:</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {diasSemanaFull.map((dayName, dIdx) => {
                    const targetWeekData = athletePlan.weeks[athleteRescheduleWeek];
                    const targetWeekStart = resolveWeekCalendarStart(athletePlan, athleteRescheduleWeek);
                    const slotDateIso = targetWeekStart ? getWorkoutDateString(targetWeekStart, 0, dIdx) : '';
                    const matchedByDate = slotDateIso
                      ? targetWeekData?.workouts?.find((w: any) => w?.date === slotDateIso)
                      : undefined;
                    const targetDayWorkout = matchedByDate || (targetWeekData?.workouts?.length === 7 ? targetWeekData.workouts[dIdx] : undefined);
                    const originDateIso = resolveWorkoutDate(athletePlan, athleteRescheduling.weekIndex, athleteRescheduling.dayIndex);
                    const isSelected = athleteRescheduleDay === dIdx;
                    const isOrigin = slotDateIso && originDateIso
                      ? slotDateIso === originDateIso
                      : athleteRescheduling.weekIndex === athleteRescheduleWeek && athleteRescheduling.dayIndex === dIdx;
                    const dayFormatted = slotDateIso ? formatWorkoutDateShort(parseDateString(slotDateIso)) : '';

                    return (
                      <button
                        key={dIdx}
                        type="button"
                        onClick={() => {
                          setAthleteRescheduleDay(dIdx);
                          if (slotDateIso) {
                            setAthleteRescheduleDate(slotDateIso);
                          }
                        }}
                        className={`p-3 rounded-2xl border text-left transition-all flex flex-col gap-1 cursor-pointer ${
                          isSelected
                            ? (isLight 
                                ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/30' 
                                : 'bg-emerald-500/20 border-emerald-500 ring-2 ring-emerald-500/40')
                            : (isLight 
                                ? 'bg-slate-50 hover:bg-slate-100 border-slate-200' 
                                : 'bg-slate-800/60 hover:bg-slate-800 border-white/5')
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-xs font-black uppercase tracking-tight flex items-center gap-1.5 ${
                            isLight ? 'text-slate-900' : 'text-white'
                          }`}>
                            <span>{dayName}</span>
                            {dayFormatted && (
                              <span className={`text-[10px] font-bold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                ({dayFormatted})
                              </span>
                            )}
                          </span>
                          {isOrigin ? (
                            <span className="text-[9px] font-bold uppercase bg-amber-500/20 text-amber-500 border border-amber-500/30 px-1.5 py-0.5 rounded">
                              Origem
                            </span>
                          ) : isSelected ? (
                            <span className="text-[9px] font-black uppercase bg-emerald-500 text-slate-950 px-1.5 py-0.5 rounded">
                              Destino
                            </span>
                          ) : null}
                        </div>
                        <div className={`text-[11px] font-bold truncate ${
                          isLight ? 'text-slate-600' : 'text-slate-300'
                        }`}>
                          {targetDayWorkout?.type || 'Descanso'}
                          {(targetDayWorkout?.distance || 0) > 0 && ` • ${formatDistance(targetDayWorkout?.distance)} km`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Explicação clara */}
              <div className={`p-3.5 rounded-2xl border text-xs space-y-1 ${
                isLight ? 'bg-slate-50 border-slate-200 text-slate-600' : 'bg-slate-800/80 border-white/10 text-slate-400'
              }`}>
                <p className={`font-bold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                  💡 <strong className="text-emerald-500">Exemplo prático:</strong>
                </p>
                <p>
                  Se você vai fazer o treino de <strong>{diasSemanaFull[athleteRescheduling.dayIndex]}</strong> na <strong>{diasSemanaFull[athleteRescheduleDay]}</strong>, os dois dias trocarão de lugar automaticamente para que sua planilha continue sincronizada e o treinador veja seu progresso correto.
                </p>
              </div>

              {athleteRescheduleError && (
                <div
                  role="alert"
                  className={`p-3.5 rounded-2xl border text-xs space-y-2 ${
                    isLight
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  }`}
                >
                  <p className="font-bold">{athleteRescheduleError}</p>
                  {athleteRescheduleNeedsSetup && userRole === 'coach' && (
                    <button
                      type="button"
                      onClick={handleCopyAthleteRescheduleSql}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] cursor-pointer"
                    >
                      {athleteRescheduleSqlCopied ? 'SQL copiado!' : 'Copiar SQL de ativação (Supabase)'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Rodapé com Ações */}
            <div className={`p-4 sm:p-6 border-t flex items-center justify-end gap-3 ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/60 border-white/10'
            }`}>
              <button
                type="button"
                disabled={isReschedulingSaving}
                onClick={() => setAthleteRescheduling(null)}
                className={`px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors ${
                  isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isReschedulingSaving || (athleteRescheduling.weekIndex === athleteRescheduleWeek && athleteRescheduling.dayIndex === athleteRescheduleDay && athleteRescheduleDate === (resolveWorkoutDate(athletePlan, athleteRescheduling.weekIndex, athleteRescheduling.dayIndex) || athleteRescheduleDate))}
                onClick={handleConfirmAthleteReschedule}
                className="px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:pointer-events-none text-slate-950 font-black text-xs uppercase italic tracking-wider rounded-xl transition-all shadow-lg shadow-emerald-500/20 flex items-center gap-2 cursor-pointer"
              >
                {isReschedulingSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <span>Confirmar Mudança</span>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Standalone Fullscreen GPS Running Portal */}
      {showGpsTracker && selectedWorkout && createPortal(
        <div className="fixed inset-0 z-[10000] bg-slate-950 overflow-y-auto select-none custom-scrollbar">
          <div className="min-h-full w-full max-w-2xl mx-auto p-2 sm:p-4">
            <GpsWorkoutTracker
              workoutType={selectedWorkout.data.type}
              plannedDistanceKm={selectedWorkout.data.distance}
              athleteWeight={activeAthlete.weight || 70}
              existingRoute={currentGpsRoute}
              workoutContext={{
                weekIndex: selectedWorkout.weekIndex,
                dayIndex: selectedWorkout.dayIndex
              }}
              autoResumeBackup={autoResumeGpsBackup}
              structuredWorkout={
                (() => {
                  const desc = selectedWorkout.data.customDescription || selectedWorkout.data.description || '';
                  const parsed = parseWorkoutTextToStructure(desc, selectedWorkout.data.type, paces);
                  if (localSteps.length > 0) {
                    const localHasWarmup = localSteps.some((s: any) => s.type === 'warmup');
                    const parsedHasWarmup = parsed?.steps?.some(s => s.type === 'warmup');
                    if (!localHasWarmup && parsedHasWarmup) {
                      return parsed || undefined;
                    }
                    return {
                      ...selectedWorkout.data.structuredWorkout,
                      steps: localSteps
                    };
                  }
                  return parsed || selectedWorkout.data.structuredWorkout || undefined;
                })()
              }
              workoutDescription={selectedWorkout.data.customDescription || selectedWorkout.data.description}
              athletePaces={paces}
              shoes={activeAthlete?.shoes}
              athletePlan={athletePlan}
              archivedPlans={activeAthlete?.archivedPlans}
              initialShoeId={selectedShoeId}
              onRouteCaptured={async (route) => {
                setAutoResumeGpsBackup(false);
                setActiveBackup(null);
                setCurrentGpsRoute(route);
                if (route.shoeId !== undefined) {
                  setSelectedShoeId(route.shoeId || '');
                }
                setDistanceEdited(false);
                setActualDistanceValue(String(route.totalDistanceKm));
                const durSec = route.totalDurationSeconds || (route as any).durationSeconds || 0;
                const formattedDuration = formatSecondsToTimeString(durSec);
                setActualDurationValue(formattedDuration);
                if (route.avgHeartRate) {
                  setActualHeartRateValue(String(route.avgHeartRate));
                }
                await handleSaveAndShareWorkout(route.totalDistanceKm, formattedDuration, route, route.avgHeartRate);
              }}
              onCancel={() => {
                setAutoResumeGpsBackup(false);
                setShowGpsTracker(false);
              }}
            />
          </div>
        </div>,
        document.body
      )}
      {showGarminWeekModal && athletePlan && currentWeek && (
        <GarminWeekExportModal
          plan={athletePlan}
          weekIndex={Math.max(
            0,
            allWeeks.indexOf(currentWeek) >= 0
              ? allWeeks.indexOf(currentWeek)
              : allWeeks.findIndex((w) => w.weekNumber === currentWeek.weekNumber)
          )}
          athleteName={activeAthlete?.name}
          athletePaces={paces}
          isLight={isLight}
          onClose={() => setShowGarminWeekModal(false)}
        />
      )}
      {activeAthlete && (
        <StravaSyncModal
          isOpen={showStravaModal}
          onClose={() => setShowStravaModal(false)}
          athlete={activeAthlete}
          plan={athletePlan}
          isLight={isLight}
          onImportAsFreeRun={(run) => saveFreeRun(activeAthlete.id, run)}
          onImportIntoScheduledWorkout={({ weekIndex, dayIndex, distanceKm, durationStr, avgHeartRate, feedback, gpsRoute }) =>
            updateWorkoutStatus(
              activeAthlete.id,
              weekIndex,
              dayIndex,
              true,
              feedback,
              undefined,
              undefined,
              distanceKm,
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              gpsRoute,
              undefined,
              durationStr,
              avgHeartRate
            )
          }
          onMarkExportedFreeRun={(run) => saveFreeRun(activeAthlete.id, run)}
          onMarkExportedPlannedWorkout={({ weekIndex, dayIndex, workout, stravaExportedId, stravaExportedAt }) => {
            const nextGps = {
              ...(workout?.gpsRoute && typeof workout.gpsRoute === 'object' ? workout.gpsRoute : {}),
              stravaExportedId,
              stravaExportedAt,
            };
            return updateWorkoutStatus(
              activeAthlete.id,
              weekIndex,
              dayIndex,
              true,
              workout?.feedback || '',
              workout?.rpe,
              workout?.exercises,
              workout?.actualDistance ?? workout?.distance,
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              nextGps,
              workout?.structuredWorkout?.steps,
              workout?.actualDuration,
              workout?.avgHeartRate
            );
          }}
          onNotify={(title, message, type = 'success') =>
            addNotification({
              title,
              message,
              type,
              category: 'workout',
              link: '/athlete-portal',
            } as any)
          }
        />
      )}
    </div>
  );
};

export default AthletePortal;
