import {formatDistance} from '../utils/formatDistance';
import { formatShoeLabel, getWorkoutShoeId, getWorkoutShoeName } from '../utils/shoeUtils';
import { hasRecordedGpsRoute } from '../utils/gpsUtils';
import { WorkoutWeatherBadge } from '../components/WorkoutWeatherBadge';
import { formatWorkoutWeatherCompact, hasWorkoutWeather, normalizeWorkoutWeather } from '../utils/workoutWeather';
import PeriodizationSetup,{type PrescriptionMode} from '../components/PeriodizationSetup';
import {CyclePlanningPanel} from '../components/CyclePlanningPanel';
import {emptyCyclePlanning,createManualCycle,validateCyclePlanning,type CyclePlanning} from '../utils/cyclePlanning';
import PlanImportModal from '../components/PlanImportModal';
import {useLocation} from 'react-router-dom';
import {currentPublicationWeeks,publishTrainingWeek} from '../utils/weekPublication';
import {savePrescriptionDraft,readPrescriptionDraft,clearPrescriptionDraft} from '../utils/prescriptionDraft';
import {PrescriptionReview} from '../components/PrescriptionReview';
import {acceptPrescriptionReview,isPrescriptionReviewAccepted} from '../utils/prescriptionReviewAcceptance';
import {inspectPrescription} from '../utils/prescriptionIntelligence';
import {syncPlanWorkoutDates,swapWorkoutsInPlan,findWorkoutSlotForDate,resolveWeekCalendarStart,resolveWorkoutDate} from '../utils/planSchedule';
import {AthletePhoto} from '../components/AthletePhoto';
import { activityDistance, freeRunsInWeek } from '../utils/trainingActivities';
import { ModalityVolumeStrip } from '../components/ModalityVolumeBreakdown';
import { computeWeekModalityVolumes } from '../utils/sportModality';
import { compactArchivedPlanForDatabase } from '../utils/athleteArchive';
import { buildDefaultRaceStrategy, inferRaceDistanceFromGoal } from '../utils/raceStrategy';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../contexts/AppContext';
import { generateTrainingPlan, generateRaceStrategyOnly } from '../services/geminiService';
import { TrainingWeek, Athlete, WorkoutType, AthletePlan, Exercise } from '../types';
import { PrintLayout } from '../components/PrintLayout';
import { getAppNow, getLocalDateString, parseDateString, formatWeekDateRange, getWorkoutDate, formatWorkoutDateShort, getTodayDateString, getWorkoutDateString, getWorkoutIndicesFromDate } from '../utils/time';
import { 
  Sparkles, 
  Loader2, 
  Save, 
  Lock,
  Unlock,
  Target,
  Eye,
  EyeOff,
  Activity,
  CalendarDays,
  Calendar,
  Flag,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Dumbbell,
  Zap,
  Flame,
  Download,
  TrendingUp,
  BookOpen,
  X,
  Plus,
  Trash2,
  ListOrdered,
  Archive,
  CheckCircle,
  Navigation,
  MapPin,
  FileCode2,
  Timer,
  Camera,
  Users,
  UserCheck,
  ArrowRight,
  Search,
  Footprints,
  Watch,
  Pencil
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { calculatePaces } from '../utils/calculations';
import { exportToImage } from '../utils/exporter';
import { safeDeepClone } from '../utils/helpers';
import { WorkoutMap } from '../components/WorkoutMap';
import { decodePolyline } from '../utils/gpsUtils';
import { StructuredWorkoutModal } from '../components/StructuredWorkoutModal';
import { formatStructuredWorkoutSummary, parseWorkoutTextToStructure, formatStructuredWorkoutFullDescription } from '../utils/workoutParser';
import { resolveIntervalMetricsForWorkout, type IntervalWorkoutMetricsReport } from '../utils/intervalMetrics';
import { IntervalMetricsModal, IntervalMetricsTriggerCard } from '../components/IntervalMetricsModal';
import { WorkoutTelemetryCharts } from '../components/WorkoutTelemetryCharts';
import { WorkoutShareModal, WorkoutShareData } from '../components/WorkoutShareModal';
import { AthleteSelectorModal } from '../components/AthleteSelectorModal';
import { LibraryWorkoutPickerModal } from '../components/LibraryWorkoutPickerModal';
import { CycleOrganizationChart } from '../components/CycleOrganizationChart';
import { GarminWeekExportModal } from '../components/GarminWeekExportModal';

const Periodization: React.FC = () => {
  const location=useLocation();
  const [prescriptionMode,setPrescriptionMode]=useState<PrescriptionMode>('ai');
  const [advancedCycle,setAdvancedCycle]=useState(false);
  const [importOpen,setImportOpen]=useState(false);
  const [cyclePlanning,setCyclePlanning]=useState<CyclePlanning>(emptyCyclePlanning);
  const [planningDirty,setPlanningDirty]=useState(false);
  const planningOwner=useRef<string|null>(null);
  const { theme, canPeriodizeAI, refreshData, athletes, selectedAthleteId, setSelectedAthleteId, athletePlans, saveAthletePlan: persistAthletePlan, clearAthletePlan, rescheduleWorkout, updateAthlete, workouts: libraryWorkouts, templates, saveTemplate, addNotification } = useApp();
  
  const effectiveMode:PrescriptionMode=canPeriodizeAI?prescriptionMode:'cycle';
  const [showAthleteSelector, setShowAthleteSelector] = useState(false);
  const [raceDate, setRaceDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [raceDistance, setRaceDistance] = useState('10km');
  const [raceGoal, setRaceGoal] = useState('');
  const [selectedArchivedPlan, setSelectedArchivedPlan] = useState<any | null>(null);
  const [showCycleMetaModal, setShowCycleMetaModal] = useState(false);
  const [draftSpecificGoal, setDraftSpecificGoal] = useState('');
  const [draftRaceDistance, setDraftRaceDistance] = useState('');
  const [draftRaceStrategy, setDraftRaceStrategy] = useState('');
  const [strategyUndoSnapshot, setStrategyUndoSnapshot] = useState<string | null>(null);
  const [strategyAutoNotice, setStrategyAutoNotice] = useState('');
  const [generatingStrategyAi, setGeneratingStrategyAi] = useState(false);
  const [cycleMetaSaving, setCycleMetaSaving] = useState(false);
  const [cycleMetaError, setCycleMetaError] = useState('');
  const [goalDescription, setGoalDescription] = useState('');
  const [weeks, setWeeks] = useState(8);
  const [runningDaysOfWeek, setRunningDaysOfWeek] = useState<number[]>([0, 1, 3, 6]); // Segunda, Terça, Quinta, Domingo (exemplo padrão)
  const [gymDaysOfWeek, setGymDaysOfWeek] = useState<number[]>([]); // Fortalecimento opcional, escolhido pelo treinador.
  const [longRunDayOfWeek, setLongRunDayOfWeek] = useState<number>(6); // Domingo (padrão)
  const [runningDays, setRunningDays] = useState(4);
  const [gymDays, setGymDays] = useState(0);
  const [trainingDays, setTrainingDays] = useState<number[]>([0, 1, 3, 6]); // All selected days
  const [loading, setLoading] = useState(false);
  const [fullPlan, setFullPlan] = useState<AthletePlan | null>(null);
  const aiProposalAthlete=useRef<string|null>(null);
  const [draftSaveFailed,setDraftSaveFailed]=useState(false);
  const [publishing,setPublishing]=useState(false);
  const prescriptionAccepted=useMemo(()=>isPrescriptionReviewAccepted(fullPlan,selectedAthleteId),[fullPlan,selectedAthleteId]);
  const [reviewExpanded,setReviewExpanded]=useState(false);
  useEffect(()=>setReviewExpanded(false),[fullPlan,selectedAthleteId]);
  const acceptReview=()=>{
    if(!fullPlan||!selectedAthleteId)return;
    const accepted=acceptPrescriptionReview(fullPlan,selectedAthleteId);
    setFullPlan(accepted);setReviewExpanded(false);
    if(aiProposalAthlete.current===selectedAthleteId)setDraftSaveFailed(!savePrescriptionDraft(selectedAthleteId,accepted));
  };
  const [isEditing, setIsEditing] = useState(false);
  const [showLibraryModal, setShowLibraryModal] = useState(false);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [garminExportWeekIndex, setGarminExportWeekIndex] = useState<number | null>(null);
  const [targetDay, setTargetDay] = useState<{ weekIndex: number; dayIndex: number } | null>(null);
  const [targetWeekForTemplate, setTargetWeekForTemplate] = useState<number | null>(null);
  const [viewingWorkoutRoute, setViewingWorkoutRoute] = useState<any | null>(null);
  const [viewingIntervalMetrics, setViewingIntervalMetrics] = useState<{
    report: IntervalWorkoutMetricsReport;
    workoutTitle?: string;
    workoutDate?: string;
    workoutAvgHeartRate?: number;
    workoutMaxHeartRate?: number;
  } | null>(null);
  const [editingStructuredWorkout, setEditingStructuredWorkout] = useState<{ wIdx: number; dIdx: number } | null>(null);
  const [shareModalData, setShareModalData] = useState<WorkoutShareData | null>(null);

  // Reagendamento / Mudança de Data do Treino (Treinador)
  const [reschedulingWorkout, setReschedulingWorkout] = useState<{ weekIndex: number; dayIndex: number } | null>(null);
  const [rescheduleTargetDate, setRescheduleTargetDate] = useState<string>('');
  const [rescheduleTargetWeek, setRescheduleTargetWeek] = useState<number>(0);
  const [rescheduleTargetDay, setRescheduleTargetDay] = useState<number>(0);

  useEffect(()=>{
    if(aiProposalAthlete.current&&fullPlan){
      setDraftSaveFailed(!savePrescriptionDraft(aiProposalAthlete.current,fullPlan));
    }
  },[fullPlan]);

  // AI proposals use an explicit review/publish path; edits are checkpointed locally.
  const saveAthletePlan = async (id:string,plan:AthletePlan) => {
    if(aiProposalAthlete.current===id||plan.prescriptionReview){setIsEditing(true);setDraftSaveFailed(!savePrescriptionDraft(id,plan));return;}
    await persistAthletePlan(id,plan);
  };

  const handleOpenRescheduleModal = (wIdx: number, dIdx: number) => {
    setReschedulingWorkout({ weekIndex: wIdx, dayIndex: dIdx });
    setRescheduleTargetWeek(wIdx);
    setRescheduleTargetDay(dIdx);
    const resolvedOriginDate = resolveWorkoutDate(fullPlan, wIdx, dIdx);
    if (resolvedOriginDate) {
      setRescheduleTargetDate(resolvedOriginDate);
    } else if (fullPlan?.startDate) {
      setRescheduleTargetDate(fullPlan.weeks[wIdx].workouts[dIdx].date||getWorkoutDateString(fullPlan.startDate, wIdx, dIdx));
    } else {
      setRescheduleTargetDate(getTodayDateString());
    }
  };

  const handleRescheduleDateInput = (newDateStr: string) => {
    setRescheduleTargetDate(newDateStr);
    const matchedSlot = findWorkoutSlotForDate(fullPlan, newDateStr);
    if (matchedSlot) {
      setRescheduleTargetWeek(matchedSlot.weekIndex);
      setRescheduleTargetDay(matchedSlot.dayIndex);
    } else if (fullPlan?.startDate && fullPlan.weeks?.length) {
      const { weekIndex, dayIndex } = getWorkoutIndicesFromDate(fullPlan.startDate, newDateStr, fullPlan.weeks.length);
      setRescheduleTargetWeek(weekIndex);
      setRescheduleTargetDay(dayIndex);
    }
  };

  const handleConfirmReschedule = async () => {
    if (!reschedulingWorkout || !activeAthlete || !fullPlan) return;
    try {
      const isLocalEditingFlow =
        isEditing ||
        aiProposalAthlete.current === activeAthlete.id ||
        Boolean(fullPlan.editorDraft) ||
        !athletePlans[activeAthlete.id];

      if (isLocalEditingFlow) {
        const updated = swapWorkoutsInPlan(
          fullPlan,
          reschedulingWorkout.weekIndex,
          reschedulingWorkout.dayIndex,
          rescheduleTargetWeek,
          rescheduleTargetDay,
          rescheduleTargetDate
        );
        setFullPlan(updated);
        setReschedulingWorkout(null);
        return;
      }

      const updated = await rescheduleWorkout(
        activeAthlete.id,
        reschedulingWorkout.weekIndex,
        reschedulingWorkout.dayIndex,
        rescheduleTargetWeek,
        rescheduleTargetDay,
        rescheduleTargetDate
      );
      setFullPlan(updated);
      setReschedulingWorkout(null);
    } catch (err: any) {
      alert("Erro ao reagendar treino: " + err.message);
    }
  };

  const activeAthlete = athletes.find(a => a.id === selectedAthleteId);
  const portalRoot = document.getElementById('printable-portal');

  const diasSemanaAbbr = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const diasSemanaFull = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"];

  const toggleRunningDay = (idx: number) => {
    let next: number[];
    if (runningDaysOfWeek.includes(idx)) {
      next = runningDaysOfWeek.filter(d => d !== idx);
      // Se removeu o dia que estava marcado como Longão, reatribui
      if (idx === longRunDayOfWeek) {
        if (next.includes(6)) {
          setLongRunDayOfWeek(6); // Domingo se disponível
        } else if (next.includes(5)) {
          setLongRunDayOfWeek(5); // Sábado se disponível
        } else if (next.length > 0) {
          setLongRunDayOfWeek(next[next.length - 1]);
        }
      }
    } else {
      next = [...runningDaysOfWeek, idx].sort((a, b) => a - b);
      // Se for o primeiro dia selecionado ou se o dia atual não for mais válido
      if (next.length === 1) {
        setLongRunDayOfWeek(idx);
      } else if (!next.includes(longRunDayOfWeek)) {
        setLongRunDayOfWeek(next.includes(6) ? 6 : next[next.length - 1]);
      }
    }
    setRunningDaysOfWeek(next);
    setRunningDays(next.length);
    setTrainingDays(Array.from(new Set([...next, ...gymDaysOfWeek])).sort((a, b) => a - b));
  };

  const toggleGymDay = (idx: number) => {
    let next: number[];
    if (gymDaysOfWeek.includes(idx)) {
      next = gymDaysOfWeek.filter(d => d !== idx);
    } else {
      next = [...gymDaysOfWeek, idx].sort((a, b) => a - b);
    }
    setGymDaysOfWeek(next);
    setGymDays(next.length);
    setTrainingDays(Array.from(new Set([...runningDaysOfWeek, ...next])).sort((a, b) => a - b));
  };

  const handleSaveWeekAsTemplate = (week: TrainingWeek) => {
    const name = prompt("Nome do template de semana:", `Semana de ${week.phase}`);
    if (name) {
      const cleanedWorkouts = week.workouts.map((w: any) => ({
        ...w,
        completed: false,
        feedback: undefined,
        rpe: undefined,
        workoutId: crypto.randomUUID()
      }));

      saveTemplate({
        name,
        description: `Template criado a partir da semana ${week.weekNumber}`,
        workouts: cleanedWorkouts,
        category: week.phase
      });
      alert("Template salvo com sucesso!");
    }
  };

  const handleImportTemplate = (template: any) => {
    if (targetWeekForTemplate === null || !fullPlan) return;
    
    const newPlan = safeDeepClone(fullPlan);
    const cleanedWorkouts = template.workouts.map((w: any) => ({
      ...w,
      completed: false,
      feedback: undefined,
      rpe: undefined,
      workoutId: crypto.randomUUID()
    }));

    newPlan.weeks[targetWeekForTemplate].workouts = cleanedWorkouts;
    newPlan.weeks[targetWeekForTemplate].phase = template.category;
    
    // Recalcular volume
    const total = cleanedWorkouts.reduce((acc: number, curr: any) => acc + (Number(curr.distance) || 0), 0);
    newPlan.weeks[targetWeekForTemplate].totalVolume = total;
    
    setFullPlan(syncPlanWorkoutDates(newPlan));
    setShowTemplatesModal(false);
    setTargetWeekForTemplate(null);
  };
  
  const distancias = [
    { value: '5km', label: '5 km' },
    { value: '10km', label: '10 km' },
    { value: '15km', label: '15 km' },
    { value: '18km', label: '18 km' },
    { value: '21km', label: 'Meia Maratona (21k)' },
    { value: '30km', label: '30 km' },
    { value: '42km', label: 'Maratona (42k)' },
    { value: '50km', label: 'Ultra 50k' },
    { value: '80km', label: 'Ultra 80k' },
    { value: '100km', label: 'Ultra 100k' },
    { value: 'Triathlon_Short', label: 'Triathlon Short (750m/20k/5k)' },
    { value: 'Triathlon_Olimpico', label: 'Triathlon Olímpico (1.5k/40k/10k)' },
    { value: '70.3', label: 'Ironman 70.3 (1.9k/90k/21k)' },
    { value: 'Ironman', label: 'Ironman (3.8k/180k/42k)' },
    { value: 'Duathlon_Sprint', label: 'Duathlon Sprint (5k/20k/2.5k)' },
    { value: 'Duathlon_Olimpico', label: 'Duathlon Olímpico (10k/40k/5k)' },
  ];

  useEffect(() => {
    const switching=planningOwner.current!==(activeAthlete?.id||null);
    if(switching){const saved=activeAthlete?readPrescriptionDraft(activeAthlete.id)||athletePlans[activeAthlete.id]:null;setPrescriptionMode(saved?.prescriptionMode||(saved?.prescriptionReview?'ai':saved?.cyclePlanning?.model?'cycle':'ai'));setAdvancedCycle(false);setStartDate('');setRaceDate('');setRaceGoal('');setRaceDistance('10km');setRunningDaysOfWeek([0,1,3,6]);setRunningDays(4);setLongRunDayOfWeek(6);setTrainingDays([0,1,3,6]);setGymDaysOfWeek([]);setGymDays(0);setGoalDescription('');planningOwner.current=activeAthlete?.id||null;setPlanningDirty(false);setIsEditing(false);}
    if(!switching&&(isEditing||planningDirty))return;
    if(aiProposalAthlete.current===activeAthlete?.id&&fullPlan)return;
    aiProposalAthlete.current=null;
    const draft=activeAthlete?readPrescriptionDraft(activeAthlete.id):null;
    if(draft&&activeAthlete){
      aiProposalAthlete.current=activeAthlete.id;
      const syncedDraft=syncPlanWorkoutDates(draft);
      setFullPlan(syncedDraft);setWeeks(syncedDraft.weeks.length);setCyclePlanning(syncedDraft.cyclePlanning||emptyCyclePlanning());setIsEditing(true);setStartDate(syncedDraft.startDate||'');setRaceDate(syncedDraft.endDate||'');setRaceGoal(syncedDraft.specificGoal||'');setRaceDistance(syncedDraft.raceDistance||'10km');
      if(Array.isArray(syncedDraft.runningDaysOfWeek)){setRunningDaysOfWeek(syncedDraft.runningDaysOfWeek);setRunningDays(syncedDraft.runningDaysOfWeek.length);}
      if(Array.isArray(syncedDraft.gymDaysOfWeek)){setGymDaysOfWeek(syncedDraft.gymDaysOfWeek);setGymDays(syncedDraft.gymDaysOfWeek.length);}
      if(typeof syncedDraft.longRunDayOfWeek==='number')setLongRunDayOfWeek(syncedDraft.longRunDayOfWeek);
      if(Array.isArray(syncedDraft.trainingDays))setTrainingDays(syncedDraft.trainingDays);
      return;
    }
    if (activeAthlete && athletePlans[activeAthlete.id]) {
      const plan = syncPlanWorkoutDates(athletePlans[activeAthlete.id]);
      setFullPlan(plan);setWeeks(plan.weeks.length||8);setRaceDate(plan.endDate||'');setRaceDistance(plan.raceDistance||'10km');
      setCyclePlanning(plan.cyclePlanning||emptyCyclePlanning());
      setRaceGoal(plan.specificGoal || '');
      if (plan.startDate) setStartDate(plan.startDate);
      if (Array.isArray(plan.runningDaysOfWeek)) {
        setRunningDaysOfWeek(plan.runningDaysOfWeek);
        setRunningDays(plan.runningDaysOfWeek.length);
      }
      if (plan.longRunDayOfWeek !== undefined) {
        setLongRunDayOfWeek(plan.longRunDayOfWeek);
      } else if (plan.runningDaysOfWeek && plan.runningDaysOfWeek.includes(6)) {
        setLongRunDayOfWeek(6);
      } else if (plan.runningDaysOfWeek && plan.runningDaysOfWeek.length > 0) {
        setLongRunDayOfWeek(plan.runningDaysOfWeek[plan.runningDaysOfWeek.length - 1]);
      }
      if (Array.isArray(plan.gymDaysOfWeek)) {
        setGymDaysOfWeek(plan.gymDaysOfWeek);
        setGymDays(plan.gymDaysOfWeek.length);
      }
      if (plan.trainingDays && plan.trainingDays.length > 0) {
        setTrainingDays(plan.trainingDays);
      }
    } else {
      setFullPlan(null);setRaceDate('');setWeeks(8);
      setCyclePlanning(emptyCyclePlanning());
      setRaceGoal('');
      setStartDate('');
      setRunningDaysOfWeek([0, 1, 3, 6]); // Segunda, Terça, Quinta, Domingo
      setLongRunDayOfWeek(6); // Domingo
      setRunningDays(4);
      setGymDaysOfWeek([]);
      setGymDays(0);
      setTrainingDays([0, 1, 3, 6]);
    }
  }, [activeAthlete, athletePlans]);

  useEffect(()=>{
    if(new URLSearchParams(location.search).get('publishWeek')!=='current'||!fullPlan)return;
    const indexes=currentPublicationWeeks(fullPlan,getTodayDateString());
    const target=indexes.find(index=>fullPlan.weeks[index].isVisible!==true)??indexes[0];
    if(target===undefined)return;
    const timer=setTimeout(()=>document.querySelector(`[data-training-week="${target}"]`)?.scrollIntoView({behavior:'smooth',block:'start'}),100);
    return()=>clearTimeout(timer);
  },[location.search,activeAthlete?.id,fullPlan?.weeks.length]);

  // Cálculo automático de semanas a partir das datas
  useEffect(() => {
    if (raceDate && startDate) {
      const start = new Date(startDate + 'T00:00:00');
      const race = new Date(raceDate + 'T00:00:00');
      start.setHours(0, 0, 0, 0);
      race.setHours(0, 0, 0, 0);
      
      if (race >= start) {
        const monday=getWorkoutDateString(startDate,0,0);
        const diffMs=Date.parse(`${raceDate}T00:00:00Z`)-Date.parse(`${monday}T00:00:00Z`);
        const diffWeeks=Math.floor(diffMs/(1000*60*60*24*7))+1;
        // A duração acompanha o calendário; cada modo valida seu limite antes de criar.
        setWeeks(Math.max(1, diffWeeks));
      }
    }
  }, [raceDate, startDate, effectiveMode]);

  const updatePlanning=(next:CyclePlanning)=>{setCyclePlanning(next);setPlanningDirty(true);setFullPlan(prev=>prev?{...prev,cyclePlanning:next}:prev);};
  const savePlanning=async()=>{
    if(!activeAthlete||publishing||isEditing||aiProposalAthlete.current)return;
    const current=athletePlans[activeAthlete.id];if(!current?.weeks.length)return;
    const errors=validateCyclePlanning(cyclePlanning,current.weeks.length,true);if(errors.length){alert(errors.join(' '));return;}
    setPublishing(true);try{const updated={...current,cyclePlanning};await persistAthletePlan(activeAthlete.id,updated);setFullPlan(updated);setPlanningDirty(false);alert('Organização do ciclo salva.');}catch{alert('Não foi possível confirmar o salvamento da organização. Tente novamente.');}finally{setPublishing(false);}
  };

  const getDistanceLabel = (code: string) =>
    distancias.find((d) => d.value === code)?.label || code;

  const regenerateStrategyForDistance = (
    nextDistance: string,
    nextGoal: string,
    previousText: string,
    autoLabel?: string
  ) => {
    const generated = buildDefaultRaceStrategy({
      specificGoal: nextGoal || getDistanceLabel(nextDistance),
      raceDistance: nextDistance,
      paces: athletePaces,
    });
    if (previousText && previousText !== generated) {
      setStrategyUndoSnapshot(previousText);
    }
    setDraftRaceStrategy(generated);
    setStrategyAutoNotice(
      autoLabel || `Estratégia atualizada para ${getDistanceLabel(nextDistance)}.`
    );
  };

  const openCycleMetaModal = () => {
    if (!fullPlan) return;
    const initialGoal = fullPlan.specificGoal || raceGoal || raceDistance || '';
    const initialDistance =
      fullPlan.raceDistance ||
      inferRaceDistanceFromGoal(initialGoal) ||
      raceDistance ||
      '10km';
    setDraftSpecificGoal(initialGoal);
    setDraftRaceDistance(initialDistance);
    setDraftRaceStrategy(fullPlan.raceStrategy || '');
    setStrategyUndoSnapshot(null);
    setStrategyAutoNotice('');
    setCycleMetaError('');
    setShowCycleMetaModal(true);
  };

  const handleDraftGoalChange = (nextGoal: string) => {
    setDraftSpecificGoal(nextGoal);
    if (cycleMetaError) setCycleMetaError('');
    const inferred = inferRaceDistanceFromGoal(nextGoal);
    if (inferred && inferred !== draftRaceDistance) {
      setDraftRaceDistance(inferred);
      regenerateStrategyForDistance(
        inferred,
        nextGoal,
        draftRaceStrategy,
        `Estratégia atualizada automaticamente para ${getDistanceLabel(inferred)}.`
      );
    }
  };

  const handleDraftDistanceChange = (nextDistance: string) => {
    const changed = nextDistance !== draftRaceDistance;
    setDraftRaceDistance(nextDistance);
    if (changed) {
      regenerateStrategyForDistance(
        nextDistance,
        draftSpecificGoal,
        draftRaceStrategy,
        `Estratégia atualizada automaticamente para ${getDistanceLabel(nextDistance)}.`
      );
    }
  };

  const handleGenerateStrategyWithAi = async () => {
    if (!activeAthlete || generatingStrategyAi) return;
    const goalText = draftSpecificGoal.trim() || getDistanceLabel(draftRaceDistance);
    setGeneratingStrategyAi(true);
    setCycleMetaError('');
    try {
      const nextStrategy = await generateRaceStrategyOnly(
        activeAthlete,
        goalText,
        getDistanceLabel(draftRaceDistance)
      );
      if (draftRaceStrategy && draftRaceStrategy !== nextStrategy) {
        setStrategyUndoSnapshot(draftRaceStrategy);
      }
      setDraftRaceStrategy(nextStrategy);
      setStrategyAutoNotice(`Estratégia gerada com IA para ${getDistanceLabel(draftRaceDistance)}.`);
    } catch (err: any) {
      setCycleMetaError(err?.message || 'Não foi possível gerar a estratégia com IA.');
    } finally {
      setGeneratingStrategyAi(false);
    }
  };

  const handleSaveCycleMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAthlete || !fullPlan || cycleMetaSaving) return;

    const trimmedGoal = draftSpecificGoal.trim();
    if (!trimmedGoal) {
      setCycleMetaError('Informe o nome / objetivo do ciclo.');
      return;
    }

    const trimmedStrategy = draftRaceStrategy.trim();
    const isPersistedCycle =
      Boolean(athletePlans[activeAthlete.id]?.weeks?.length) &&
      aiProposalAthlete.current !== activeAthlete.id;

    const basePlan: AthletePlan = isPersistedCycle && !isEditing
      ? athletePlans[activeAthlete.id]
      : {
          ...fullPlan,
          freeRuns: fullPlan.freeRuns || athletePlans[activeAthlete.id]?.freeRuns || [],
          importDrafts: fullPlan.importDrafts ?? athletePlans[activeAthlete.id]?.importDrafts ?? [],
        };

    let nextPlan: AthletePlan = {
      ...basePlan,
      specificGoal: trimmedGoal,
      ...(draftRaceDistance ? { raceDistance: draftRaceDistance } : {}),
      raceStrategy: trimmedStrategy || undefined,
    };

    if (nextPlan.prescriptionReview && nextPlan.prescriptionReviewAcceptance) {
      nextPlan = acceptPrescriptionReview(nextPlan, activeAthlete.id);
    }

    setCycleMetaSaving(true);
    setCycleMetaError('');
    try {
      if (isPersistedCycle) {
        await persistAthletePlan(activeAthlete.id, nextPlan);
      } else if (aiProposalAthlete.current === activeAthlete.id) {
        setDraftSaveFailed(!savePrescriptionDraft(activeAthlete.id, nextPlan));
      } else {
        setIsEditing(true);
      }

      setFullPlan(nextPlan);
      setRaceGoal(trimmedGoal);
      if (draftRaceDistance) {
        setRaceDistance(draftRaceDistance);
      }
      setShowCycleMetaModal(false);
    } catch (err: any) {
      setCycleMetaError(err?.message || 'Não foi possível salvar as alterações. Tente novamente.');
    } finally {
      setCycleMetaSaving(false);
    }
  };

  const handleGenerate = async () => {
    if(!canPeriodizeAI){alert('Periodização por IA exclusiva do administrador.');return;}
    if(!startDate||!raceDate||getLocalDateString(parseDateString(startDate))!==startDate||getLocalDateString(parseDateString(raceDate))!==raceDate||raceDate<startDate){alert('Confira as datas de início e final da prescrição.');return;}
    if (!activeAthlete || !raceDate) {
      alert("Defina a data da prova para calcular o ciclo.");
      return;
    }
    if (runningDaysOfWeek.length === 0 && gymDaysOfWeek.length === 0) {
      alert("Selecione pelo menos um dia de corrida ou academia para a prescrição.");
      return;
    }
    if(weeks>24){alert('A geração por IA aceita até 24 semanas por vez. Ajuste a data final.');return;}
    setLoading(true);
    try {
      const combinedDays = Array.from(new Set([...runningDaysOfWeek, ...gymDaysOfWeek])).sort((a, b) => a - b);
      const generated = await generateTrainingPlan(
        activeAthlete, 
        goalDescription, 
        weeks, 
        runningDaysOfWeek.length || runningDays,
        gymDaysOfWeek.length || gymDays,
        raceDistance,
        raceDate,
        raceGoal,
        startDate,
        combinedDays,
        runningDaysOfWeek,
        gymDaysOfWeek,
        longRunDayOfWeek,
        athletePlans[activeAthlete.id],
        undefined
      );
      
      const normalizedWeeks = (generated.weeks || []).map(w => {
        const workoutsWithDescanso = diasSemanaFull.map(dayName => {
           const found = w.workouts.find(work => 
             work.day && work.day.toLowerCase().includes(dayName.split('-')[0].toLowerCase())
           );
           if (found) {
             let structured = found.structuredWorkout;
             if (found.customDescription && found.type !== 'Descanso' && found.type !== 'Fortalecimento') {
               const parsed = parseWorkoutTextToStructure(found.customDescription, found.type, athletePaces) || undefined;
               if (!structured || !structured.steps || structured.steps.length === 0) {
                 structured = parsed;
               } else if (parsed && parsed.steps) {
                 const dbHasWarmup = structured.steps.some(s => s.type === 'warmup');
                 const parsedHasWarmup = parsed.steps.some(s => s.type === 'warmup');
                 if (!dbHasWarmup && parsedHasWarmup) {
                   structured = parsed;
                 }
               }
             }
             return { ...found, day: dayName, structuredWorkout: structured };
           }
           return { day: dayName, type: 'Descanso' as WorkoutType, customDescription: 'Descanso total.', distance: 0 };
        });
        return { ...w, isVisible: false, workouts: workoutsWithDescanso } as TrainingWeek;
      });

      const newPlan: AthletePlan = { 
        ...generated,prescriptionMode:'ai',raceDistance,
        weeks: normalizedWeeks, 
        specificGoal: raceGoal ? `${raceDistance} (${raceGoal})` : raceDistance,
        startDate: startDate || getTodayDateString(),
        trainingDays: combinedDays,
        runningDaysOfWeek,
        gymDaysOfWeek,
        longRunDayOfWeek,
        runningDaysCount: runningDaysOfWeek.length,
        gymDaysCount: gymDaysOfWeek.length
      };
      setCyclePlanning(emptyCyclePlanning());setPlanningDirty(false);
      aiProposalAthlete.current=activeAthlete.id;
      setDraftSaveFailed(!savePrescriptionDraft(activeAthlete.id,newPlan));
      setFullPlan(newPlan);
      // Generated proposals remain in the editor until the coach reviews and publishes.
      setIsEditing(true);
    } catch (e: any) {
      alert("Erro na IA: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteWeek = (weekIndex: number) => {
    if (!fullPlan) return;
    if (confirm("Tem certeza que deseja excluir esta semana inteira? Esta ação não pode ser desfeita.")) {
      const newPlan = safeDeepClone(fullPlan);
      newPlan.weeks.splice(weekIndex, 1);
      
      // Atualizar números das semanas subsequentes
      newPlan.weeks.forEach((w: TrainingWeek, i: number) => {
        w.weekNumber = i + 1;
      });
      
      setFullPlan(syncPlanWorkoutDates(newPlan));
    }
  };

  const handleSave = async (weekToPublish?:number) => {
    if(publishing)return;
    if (activeAthlete && fullPlan) {
      const syncedFullPlan=syncPlanWorkoutDates(fullPlan);
      const selectedPlan=weekToPublish===undefined?syncedFullPlan:publishTrainingWeek(syncedFullPlan,weekToPublish);
      let toPublish:AthletePlan={
        ...selectedPlan,
        cyclePlanning,
        editorDraft:undefined,
        weeks:selectedPlan.weeks.map(w=>({
          ...w,
          workouts:(w.workouts||[]).map(s=>s.type==='Descanso'?{...s,distance:0}:s)
        }))
      };
      const planningErrors=validateCyclePlanning(cyclePlanning,toPublish.weeks.length);if(planningErrors.length){alert(planningErrors.join(' '));return;}
      if(syncedFullPlan.prescriptionReview){
        const meta=syncedFullPlan.prescriptionReview;
        const report=inspectPrescription(toPublish,{...meta.constraints,startDate:toPublish.startDate||meta.constraints.startDate},meta.context,{allowCoachOverrides:true});
        if(report.errors.length){alert('Corrija a revisão da periodização antes de publicar: '+report.errors.slice(0,3).join(' '));return;}
        const savedPlan=athletePlans[activeAthlete.id];
        const previouslyPublishedAndAccepted=Boolean(
          savedPlan?.weeks?.length &&
          savedPlan?.prescriptionReview &&
          savedPlan?.prescriptionReviewAcceptance &&
          aiProposalAthlete.current!==activeAthlete.id
        );
        if(!prescriptionAccepted&&!previouslyPublishedAndAccepted){
          setReviewExpanded(true);
          document.getElementById('prescription-review-panel')?.scrollIntoView({behavior:'smooth',block:'center'});
          alert('Confira a revisão da periodização e marque a confirmação antes de publicar.');
          return;
        }
        toPublish=acceptPrescriptionReview(toPublish,activeAthlete.id);
      }
      if(!toPublish.weeks.some(w=>w.isVisible)){alert('Selecione pelo menos uma semana para liberar antes de publicar.');return;}
      if(toPublish.weeks.filter(w=>w.isVisible).some(w=>w.workouts.some(s=>s.type!=='Descanso'&&!s.customDescription?.trim()&&!s.exercises?.length&&!s.structuredWorkout?.steps.length&&!(Number(s.distance)>0)&&!(Number(s.plannedDurationMinutes)>0)))){alert('Preencha os treinos das semanas selecionadas antes de publicar.');return;}
      setPublishing(true);
      try {
        const previous=athletePlans[activeAthlete.id];
        if(previous&&previous.weeks.length&&((fullPlan.editorDraft&&previous.weeks[0]?.id!==fullPlan.weeks[0]?.id)||(fullPlan.prescriptionReview&&previous.prescriptionReview?.generatedAt!==fullPlan.prescriptionReview.generatedAt&&previous.weeks.some(w=>w.workouts.some(s=>s.completed))))){
          const archiveId=fullPlan.editorDraft?`before-manual-${fullPlan.weeks[0]?.id}`:`before-ai-${fullPlan.prescriptionReview!.generatedAt}`;
          if(!activeAthlete.archivedPlans?.some(p=>p.id===archiveId))await updateAthlete(activeAthlete.id,{archivedPlans:[compactArchivedPlanForDatabase({id:archiveId,name:`Ciclo anterior · ${previous.specificGoal||'Treinos realizados'}`,startDate:previous.startDate||'',endDate:previous.endDate||'',specificGoal:previous.specificGoal||'',weeks:previous.weeks,cyclePlanning:previous.cyclePlanning,archivedAt:new Date().toISOString()}),...(activeAthlete.archivedPlans||[])]});
        }
        await persistAthletePlan(activeAthlete.id,toPublish);
        clearPrescriptionDraft(activeAthlete.id);
        aiProposalAthlete.current=null;
        setFullPlan(toPublish);setPlanningDirty(false);
      }catch{alert('Não foi possível confirmar o salvamento. Seu rascunho foi mantido. Tente publicar novamente.');return;}finally{setPublishing(false);}
      
      // Notificar Atleta sobre nova planilha
      addNotification({
        title: 'Sua planilha foi atualizada!',
        message: 'Seu treinador publicou novos treinos no seu ciclo. Toque para ver.',
        type: 'success',
        link: '/athlete-portal',
        category: 'plan'
      });

      setIsEditing(false);
      const currentHidden=currentPublicationWeeks(toPublish,getTodayDateString()).some(index=>!toPublish.weeks[index].isVisible);
      alert(weekToPublish!==undefined?`Semana ${toPublish.weeks[weekToPublish].weekNumber} publicada com sucesso!`:currentHidden?'Alterações salvas. A semana atual continua oculta. Use Publicar semana na semana que deseja liberar.':'Planilha publicada com sucesso!');
    }
  };

  const handleArchiveCycle = async () => {
    if (!activeAthlete || !fullPlan) return;
    
    const cycleName = prompt(
      "Digite um nome para identificar este ciclo finalizado:", 
      `Ciclo ${fullPlan.specificGoal || 'Personalizado'} - ${new Date().toLocaleDateString('pt-BR')}`
    );
    
    if (!cycleName) return; // User cancelled
    
    const archivedEntry = compactArchivedPlanForDatabase({
      id: crypto.randomUUID(),
      name: cycleName,
      startDate: fullPlan.startDate || '',
      endDate: fullPlan.endDate || '',
      specificGoal: fullPlan.specificGoal || '',
      weeks: fullPlan.weeks,
      cyclePlanning: fullPlan.cyclePlanning,
      archivedAt: new Date().toISOString()
    });
    
    const existingArchived = activeAthlete.archivedPlans || [];
    
    try {
      await updateAthlete(activeAthlete.id, {
        archivedPlans: [archivedEntry, ...existingArchived]
      });
      
      await clearAthletePlan(activeAthlete.id);
      
      addNotification({
        title: 'Ciclo de Treino Concluído! 🎉',
        message: `Seu ciclo "${cycleName}" foi finalizado com sucesso. O histórico completo está salvo no seu portal!`,
        type: 'success',
        link: '/athlete-portal',
        category: 'plan'
      });
      
      alert(`Ciclo "${cycleName}" finalizado e arquivado com sucesso! Você já pode iniciar uma nova periodização para o atleta.`);
    } catch (err) {
      console.error("Error archiving cycle:", err);
      alert("Ocorreu um erro ao arquivar o ciclo.");
    }
  };

  const handleManualCreate = () => {
    if (!activeAthlete) return;
    
    const combinedDays = Array.from(new Set([...runningDaysOfWeek, ...gymDaysOfWeek])).sort((a, b) => a - b);

    let newPlan:AthletePlan;try{newPlan=createManualCycle({weeks,startDate:startDate||getTodayDateString(),endDate:raceDate,planning:cyclePlanning,runningDays:runningDaysOfWeek,gymDays:gymDaysOfWeek,goal:raceGoal||raceDistance});}catch(e:any){alert(e.message);return;}
    newPlan={...newPlan,prescriptionMode:'cycle',raceDistance,trainingDays:combinedDays,runningDaysOfWeek,gymDaysOfWeek,longRunDayOfWeek,runningDaysCount:runningDaysOfWeek.length,gymDaysCount:gymDaysOfWeek.length};
    aiProposalAthlete.current=activeAthlete.id;
    setDraftSaveFailed(!savePrescriptionDraft(activeAthlete.id,newPlan));
    setFullPlan(newPlan);
    setIsEditing(true);
  };

  const addWeek = () => {
    if (!fullPlan) return;
    const newPlan = safeDeepClone(fullPlan);
    const newWeekIdx = newPlan.weeks.length;
    const nextNum = newWeekIdx + 1;
    newPlan.weeks.push({
      id: crypto.randomUUID(),
      weekNumber: nextNum,
      phase: 'Base',
      totalVolume: 0,
      isVisible: true,
      workouts: diasSemanaFull.map((day, dIdx) => ({
        day,
        ...(newPlan.startDate ? { date: getWorkoutDateString(newPlan.startDate, newWeekIdx, dIdx) } : {}),
        type: 'Descanso' as WorkoutType,
        customDescription: 'Descanso total.',
        distance: 0
      }))
    });
    setFullPlan(syncPlanWorkoutDates(newPlan));
  };

  const updateWorkout = (wIdx: number, dIdx: number, field: string, value: any) => {
    if (!fullPlan) return;
    const newPlan = safeDeepClone(fullPlan);
    newPlan.weeks[wIdx].workouts[dIdx][field] = value;
    if (field === 'type' && value === 'Descanso') {
      newPlan.weeks[wIdx].workouts[dIdx].distance = 0;
    }
    
    // Recalcular volumes da semana se qualquer campo de distância, tipo ou status mudou
    if (field === 'distance' || field === 'actualDistance' || field === 'completed' || (field === 'type' && value === 'Descanso')) {
      const plannedTotal = newPlan.weeks[wIdx].workouts.reduce((acc: number, curr: any) => acc + (Number(curr.distance) || 0), 0);
      const realTotal = newPlan.weeks[wIdx].workouts.reduce((acc: number, curr: any) => {
        if (curr.completed) {
          const d = curr.actualDistance !== undefined && curr.actualDistance !== null && curr.actualDistance !== ''
            ? Number(String(curr.actualDistance).replace(',', '.'))
            : (Number(curr.distance) || 0);
          return acc + (isNaN(d) ? 0 : d);
        }
        return acc;
      }, 0);
      newPlan.weeks[wIdx].totalVolume = Math.round(plannedTotal * 10) / 10;
      newPlan.weeks[wIdx].actualVolume = Math.round(realTotal * 10) / 10;
    }
    
    setFullPlan(newPlan);
  };

  const handleMoveWeek = (index: number, direction: 'up' | 'down') => {
    if (!fullPlan) return;
    const newPlan = safeDeepClone(fullPlan);
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    
    if (targetIndex < 0 || targetIndex >= newPlan.weeks.length) return;
    
    const [movedWeek] = newPlan.weeks.splice(index, 1);
    newPlan.weeks.splice(targetIndex, 0, movedWeek);
    
    // Re-normalizar números das semanas
    newPlan.weeks.forEach((w: TrainingWeek, i: number) => {
      w.weekNumber = i + 1;
    });
    
    setFullPlan(syncPlanWorkoutDates(newPlan));
  };

  const handleMoveWorkout = (weekIdx: number, dayIdx: number, direction: 'up' | 'down') => {
    if (!fullPlan) return;
    const targetIdx = direction === 'up' ? dayIdx - 1 : dayIdx + 1;
    
    if (targetIdx < 0 || targetIdx >= (fullPlan.weeks[weekIdx]?.workouts?.length || 0)) return;
    
    const updated = swapWorkoutsInPlan(fullPlan, weekIdx, dayIdx, weekIdx, targetIdx);
    setFullPlan(updated);
  };

  const updateWeekPhase = (weekIdx: number, value: string) => {
    if (!fullPlan) return;
    const newPlan = safeDeepClone(fullPlan);
    newPlan.weeks[weekIdx].phase = value;
    setFullPlan(newPlan);
  };

  const [exportLoading, setExportLoading] = useState(false);
  const [exportingWeekIdx, setExportingWeekIdx] = useState<number | null>(null);

  const handleDownloadImage = async () => {
    if (exportLoading || !activeAthlete) return;
    
    setExportLoading(true);
    try {
      await new Promise(resolve => setTimeout(resolve, 800));
      const success = await exportToImage('print-layout-root', `Periodizacao_${activeAthlete.name.replace(/\s+/g, '_')}`);
      if (success) console.log("Imagem exportada");
    } catch (err: any) {
      console.error("Erro no download:", err?.message || "Erro desconhecido");
      alert("Erro ao gerar imagem.");
    } finally {
      setExportLoading(false);
    }
  };

  const handleDownloadSingleWeek = async (weekIdx: number) => {
    if (exportLoading || !activeAthlete || !fullPlan) return;
    
    setExportLoading(true);
    setExportingWeekIdx(weekIdx);
    
    try {
      // Aguarda a renderização do portal com apenas a semana selecionada
      await new Promise(resolve => setTimeout(resolve, 800));
      
      const weekNum = fullPlan.weeks[weekIdx].weekNumber;
      const filename = `Semana_${weekNum}_${activeAthlete.name.replace(/\s+/g, '_')}`;
      
      const success = await exportToImage('print-layout-root', filename);
      if (success) console.log(`Semana ${weekNum} exportada`);
    } catch (err: any) {
      console.error("Erro no download da semana:", err?.message || "Erro desconhecido");
      alert("Erro ao gerar imagem da semana de treino.");
    } finally {
      setExportingWeekIdx(null);
      setExportLoading(false);
    }
  };

  const handleImportFromLibrary = (libWorkout: any) => {
    if (!targetDay || !fullPlan) return;
    const { weekIndex, dayIndex } = targetDay;
    const newPlan = safeDeepClone(fullPlan);
    
    // Mapear tipo da biblioteca para tipo da periodização
    const typeMap: Record<string, WorkoutType> = {
      'Recovery': 'Regenerativo',
      'Regenerativo': 'Regenerativo',
      'Long Run': 'Longão',
      'Longão': 'Longão',
      'Tempo': 'Limiar',
      'Limiar': 'Limiar',
      'Interval': 'Intervalado',
      'Intervalado': 'Intervalado',
      'Marathon': 'Maratona',
      'Maratona': 'Maratona',
      'Speed': 'Velocidade',
      'Velocidade': 'Velocidade',
      'Strength': 'Fortalecimento',
      'Fortalecimento': 'Fortalecimento',
      'Prova': 'Prova'
    };

    const workout = newPlan.weeks[weekIndex].workouts[dayIndex];
    workout.type = typeMap[libWorkout.type] || 'Regenerativo';
    
    // Formatar descrição completa incluindo exercícios se houver
    let desc = libWorkout.description || '';
    if (libWorkout.exercises && libWorkout.exercises.length > 0) {
      const exNames = libWorkout.exercises
        .filter((e: any) => e.name && e.name.trim().length > 0)
        .map((e: any) => `${e.name} (${e.sets || '3'}x${e.reps || '12'}${e.load ? ` ${e.load}` : ''})`)
        .join(' • ');
      if (exNames && !desc.toLowerCase().includes(libWorkout.exercises[0].name.toLowerCase())) {
        desc = desc ? `${desc} | Exercícios: ${exNames}` : `Fortalecimento: ${exNames}`;
      }
    }

    // Tentar estruturar se for treino intervalado / tiros
    if (desc) {
      const parsedStruct = parseWorkoutTextToStructure(desc, workout.type, athletePaces);
      if (parsedStruct) {
        workout.structuredWorkout = parsedStruct;
        if (!desc || desc.trim() === '') {
          desc = formatStructuredWorkoutFullDescription(parsedStruct);
        }
      }
    }

    workout.customDescription = desc;
    workout.distance = libWorkout.distanceKm || (workout.structuredWorkout?.totalDistanceEstimatedKm) || 0;
    workout.exercises = libWorkout.exercises || [];
    
    // Atualizar volume da semana
    const total = newPlan.weeks[weekIndex].workouts.reduce((acc: number, curr: any) => acc + (Number(curr.distance) || 0), 0);
    newPlan.weeks[weekIndex].totalVolume = total;

    setFullPlan(newPlan);
    setShowLibraryModal(false);
    setTargetDay(null);
  };

  const syncWorkoutDescriptionWithExercises = (workout: any) => {
    const validExercises = (workout.exercises || []).filter((ex: Exercise) => ex && ex.name && ex.name.trim().length > 0);
    const exFormatted = validExercises.map((ex: Exercise) => {
      const setsReps = ex.sets && ex.reps ? `${ex.sets}x${ex.reps}` : (ex.sets ? `${ex.sets} séries` : (ex.reps ? `${ex.reps} reps` : ''));
      const loadStr = ex.load && ex.load.trim() ? ` (${ex.load.trim()})` : '';
      const descStr = ex.description && ex.description.trim() ? ` - ${ex.description.trim()}` : '';
      return `${ex.name.trim()}${setsReps ? ` ${setsReps}` : ''}${loadStr}${descStr}`;
    }).join(' • ');

    const currentDesc = workout.customDescription || '';
    if (currentDesc.includes(' | Exercícios:')) {
      const basePart = currentDesc.split(' | Exercícios:')[0].trim();
      workout.customDescription = validExercises.length > 0 ? `${basePart} | Exercícios: ${exFormatted}` : basePart;
      return;
    }

    const isGenericOrAuto =
      !currentDesc ||
      currentDesc.toLowerCase().includes('descanso') ||
      currentDesc.toLowerCase().includes('treino de fortalecimento') ||
      currentDesc.toLowerCase() === 'fortalecimento' ||
      currentDesc.toLowerCase().startsWith('fortalecimento:') ||
      currentDesc.trim() === '';

    if (isGenericOrAuto) {
      workout.customDescription = validExercises.length > 0
        ? `Fortalecimento: ${exFormatted}`
        : (workout.type === 'Fortalecimento' ? 'Treino de fortalecimento.' : '');
    }
  };

  const handleFinishExercises = (wIdx: number, dIdx: number) => {
    if (!fullPlan) return;
    const newPlan = safeDeepClone(fullPlan);
    const workout = newPlan.weeks[wIdx]?.workouts[dIdx];
    if (workout) {
      syncWorkoutDescriptionWithExercises(workout);
      setFullPlan(newPlan);
      if (activeAthlete) {
        saveAthletePlan(activeAthlete.id, newPlan);
      }
    }
    setConfirmingDeleteExercise(null);
    setEditingExercises(null);
  };

  const handleResetWorkout = (wIdx: number, dIdx: number) => {
    if (confirm("Deseja realmente remover este treino? Ele será resetado para Descanso.")) {
      const newPlan = safeDeepClone(fullPlan);
      const target = newPlan.weeks[wIdx].workouts[dIdx];

      newPlan.weeks[wIdx].workouts[dIdx] = {
        day: target.day,
        ...(target.date ? { date: target.date } : {}),
        type: 'Descanso' as WorkoutType,
        customDescription: 'Descanso total.',
        distance: 0,
        completed: false,
        actualDistance: undefined,
        actualDuration: undefined,
        avgHeartRate: undefined,
        feedback: undefined,
        exercises: []
      };

      // Recalcular volumes planejados e reais da semana
      const plannedTotal = newPlan.weeks[wIdx].workouts.reduce((acc: number, curr: any) => acc + (Number(curr.distance) || 0), 0);
      const realTotal = newPlan.weeks[wIdx].workouts.reduce((acc: number, curr: any) => {
        if (curr.completed) {
          const d = curr.actualDistance !== undefined && curr.actualDistance !== null && curr.actualDistance !== ''
            ? Number(String(curr.actualDistance).replace(',', '.'))
            : (Number(curr.distance) || 0);
          return acc + (isNaN(d) ? 0 : d);
        }
        return acc;
      }, 0);

      newPlan.weeks[wIdx].totalVolume = Math.round(plannedTotal * 10) / 10;
      newPlan.weeks[wIdx].actualVolume = Math.round(realTotal * 10) / 10;
      setFullPlan(newPlan);

      if (activeAthlete) {
        saveAthletePlan(activeAthlete.id, newPlan);
      }
    }
  };

  const [editingExercises, setEditingExercises] = useState<{ wIdx: number, dIdx: number } | null>(null);
  const [confirmingDeleteExercise, setConfirmingDeleteExercise] = useState<{
    wIdx: number;
    dIdx: number;
    exId: string;
    exName: string;
  } | null>(null);

  const addWorkoutExercise = (wIdx: number, dIdx: number) => {
    if (!fullPlan) return;
    const newPlan = safeDeepClone(fullPlan);
    const workout = newPlan.weeks[wIdx].workouts[dIdx];
    const newEx: Exercise = {
      id: crypto.randomUUID(),
      name: '',
      sets: '',
      reps: '',
      load: '',
      description: '',
      order: (workout.exercises?.length || 0) + 1
    };
    workout.exercises = [...(workout.exercises || []), newEx];
    setFullPlan(newPlan);
  };

  const updateWorkoutExercise = (wIdx: number, dIdx: number, exId: string, field: keyof Exercise, value: any) => {
    if (!fullPlan) return;
    const newPlan = safeDeepClone(fullPlan);
    const workout = newPlan.weeks[wIdx].workouts[dIdx];
    workout.exercises = (workout.exercises || []).map((ex: Exercise) => 
      ex.id === exId ? { ...ex, [field]: value } : ex
    );
    syncWorkoutDescriptionWithExercises(workout);
    setFullPlan(newPlan);
  };

  const removeWorkoutExercise = (wIdx: number, dIdx: number, exId: string) => {
    if (!fullPlan) return;
    const newPlan = safeDeepClone(fullPlan);
    const workout = newPlan.weeks[wIdx].workouts[dIdx];
    workout.exercises = (workout.exercises || []).filter((ex: Exercise) => ex.id !== exId);
    syncWorkoutDescriptionWithExercises(workout);
    setFullPlan(newPlan);
    if (activeAthlete) {
      saveAthletePlan(activeAthlete.id, newPlan);
    }
    setConfirmingDeleteExercise(null);
  };

  const athletePaces = activeAthlete ? (activeAthlete.customZones || calculatePaces(activeAthlete.metrics.vdot, activeAthlete.metrics.fcThreshold, activeAthlete.metrics.fcMax)) : [];
  const printableWeeks = (fullPlan?.weeks || []).filter(w => w.isVisible === true);

  return (
    <div className="space-y-6 pb-20 no-print animate-fade-in">
      {showTemplatesModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/80 backdrop-blur-md p-4">
          <div className="bg-white rounded-[2.5rem] w-full max-w-2xl max-h-[80vh] overflow-hidden shadow-2xl flex flex-col">
            <div className="p-6 border-b flex justify-between items-center bg-slate-50">
              <h3 className="text-xl font-black uppercase italic tracking-tighter text-slate-900 flex items-center gap-2">
                <CalendarDays className="text-emerald-500 w-5 h-5" /> Templates de Semana
              </h3>
              <button 
                onClick={() => {setShowTemplatesModal(false); setTargetWeekForTemplate(null);}} 
                className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-950 rounded-full transition-all flex items-center justify-center border border-slate-200/60 shadow-sm"
                aria-label="Fechar Templates"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto custom-scrollbar space-y-4">
              {templates.length > 0 ? templates.map(t => (
                <div 
                  key={t.id} 
                  onClick={() => handleImportTemplate(t)}
                  className="p-5 border-2 border-slate-100 rounded-[2rem] hover:border-emerald-500 hover:bg-emerald-50 transition-all cursor-pointer group flex justify-between items-center"
                >
                  <div>
                    <span className="text-[10px] font-black uppercase px-3 py-1 bg-emerald-100 text-emerald-700 rounded-full mb-2 inline-block">{t.category}</span>
                    <h4 className="font-black text-slate-800 uppercase italic tracking-tight text-lg">{t.name}</h4>
                    <p className="text-xs text-slate-400 italic mt-1">{t.description}</p>
                  </div>
                  <ChevronDown className="w-6 h-6 text-slate-200 group-hover:text-emerald-500 -rotate-90" />
                </div>
              )) : (
                <div className="text-center py-20">
                  <CalendarDays className="w-16 h-16 text-slate-100 mx-auto mb-4" />
                  <p className="text-slate-400 font-black uppercase italic text-xs tracking-widest">Nenhum template de semana salvo.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showLibraryModal && (
        <LibraryWorkoutPickerModal
          workouts={libraryWorkouts}
          targetLabel={
            targetDay && fullPlan
              ? `${diasSemanaFull[targetDay.dayIndex] || ''} • Semana ${(fullPlan.weeks[targetDay.weekIndex]?.weekNumber ?? targetDay.weekIndex + 1)} • Atual: ${fullPlan.weeks[targetDay.weekIndex]?.workouts?.[targetDay.dayIndex]?.type || 'Descanso'}`
              : undefined
          }
          currentWorkoutType={
            targetDay && fullPlan
              ? fullPlan.weeks[targetDay.weekIndex]?.workouts?.[targetDay.dayIndex]?.type
              : undefined
          }
          onSelect={handleImportFromLibrary}
          onClose={() => setShowLibraryModal(false)}
        />
      )}

      {selectedArchivedPlan && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/90 backdrop-blur-md p-4">
          <div className="bg-slate-900 border border-white/10 rounded-[2.5rem] w-full max-w-4xl max-h-[90vh] overflow-hidden shadow-2xl flex flex-col text-white">
            <div className="p-6 border-b border-white/5 flex justify-between items-center bg-slate-950/50">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-2xl">
                  <Archive className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[9px] font-black uppercase tracking-widest text-amber-400 italic">Ciclo Histórico Concluído</span>
                  <h3 className="text-lg font-black uppercase italic tracking-tighter text-white">
                    {selectedArchivedPlan.name}
                  </h3>
                </div>
              </div>
              <button 
                onClick={() => setSelectedArchivedPlan(null)} 
                className="p-2.5 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white rounded-full transition-colors border border-white/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            {/* Meta Summary */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-6 bg-slate-950/25 border-b border-white/5">
              <div className="bg-white/5 p-3.5 rounded-2xl border border-white/5">
                <p className="text-[8px] text-slate-400 uppercase font-black tracking-widest">🏁 Objetivo do Ciclo</p>
                <p className="text-sm font-black text-white mt-1 italic">{selectedArchivedPlan.specificGoal || 'Não informado'}</p>
              </div>
              <div className="bg-white/5 p-3.5 rounded-2xl border border-white/5">
                <p className="text-[8px] text-slate-400 uppercase font-black tracking-widest">📅 Duração</p>
                <p className="text-sm font-black text-white mt-1 italic">{selectedArchivedPlan.startDate.split('-').reverse().join('/')} - {selectedArchivedPlan.endDate.split('-').reverse().join('/')}</p>
              </div>
              <div className="bg-white/5 p-3.5 rounded-2xl border border-white/5">
                <p className="text-[8px] text-slate-400 uppercase font-black tracking-widest">📈 Total de Semanas</p>
                <p className="text-sm font-black text-white mt-1 italic">{selectedArchivedPlan.weeks.length} semanas</p>
              </div>
              <div className="bg-white/5 p-3.5 rounded-2xl border border-white/5">
                <p className="text-[8px] text-slate-400 uppercase font-black tracking-widest">🏆 Aproveitamento</p>
                {(() => {
                  let totalPlanned = 0;
                  let totalCompleted = 0;
                  selectedArchivedPlan.weeks.forEach((w: any) => {
                    w.workouts.forEach((work: any) => {
                      if (work.type !== 'Descanso') {
                        totalPlanned++;
                        if (work.completed) totalCompleted++;
                      }
                    });
                  });
                  const rate = totalPlanned > 0 ? Math.round((totalCompleted / totalPlanned) * 100) : 0;
                  return (
                    <p className="text-sm font-black text-emerald-400 mt-1 italic">{rate}% ({totalCompleted}/{totalPlanned} treinos)</p>
                  );
                })()}
              </div>
            </div>

            {/* Weeks list inside archived plan */}
            <div className="p-6 overflow-y-auto custom-scrollbar space-y-6 flex-1 bg-slate-950/10">
              {selectedArchivedPlan.weeks.map((week: any) => (
                <div key={week.id || week.weekNumber} className="bg-slate-900/50 border border-white/5 rounded-3xl overflow-hidden">
                  <div className="bg-white/5 px-5 py-3 border-b border-white/5 flex justify-between items-center">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-amber-400 text-[10px] uppercase tracking-widest border border-amber-500/20 px-2 py-0.5 rounded-lg italic">SEMANA {week.weekNumber}</span>
                      <span className="text-slate-400 text-[10px] font-black uppercase tracking-tighter italic">{week.phase}</span>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-xs font-bold text-slate-300">Volume Planejado: {week.totalVolume || 0} KM</span>
                      <ModalityVolumeStrip breakdown={computeWeekModalityVolumes(week)} variant="compact" />
                    </div>
                  </div>
                  <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {week.workouts.map((workout: any, dIdx: number) => (
                      <div key={dIdx} className={`p-4 rounded-2xl border flex flex-col gap-2 ${
                        workout.completed 
                          ? 'bg-emerald-950/15 border-emerald-500/20' 
                          : workout.type === 'Descanso' 
                            ? 'bg-slate-950/20 border-white/5 opacity-50' 
                            : 'bg-slate-950/40 border-white/5'
                      }`}>
                        <div className="flex justify-between items-start">
                          <div>
                            <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest italic">{workout.day}</span>
                            <h4 className="font-black text-white text-xs uppercase italic tracking-tight mt-0.5">{workout.type}</h4>
                          </div>
                          {workout.completed ? (
                            <span className="text-[8px] bg-emerald-500/15 text-emerald-400 font-black px-2 py-0.5 rounded-md border border-emerald-500/20 uppercase tracking-wider">Concluído</span>
                          ) : workout.type !== 'Descanso' ? (
                            <span className="text-[8px] bg-slate-500/10 text-slate-400 font-bold px-2 py-0.5 rounded-md border border-white/5 uppercase tracking-wider">Não Realizado</span>
                          ) : null}
                        </div>
                        {workout.customDescription && (
                          <p className="text-[11px] text-slate-300 italic leading-relaxed">{workout.customDescription}</p>
                        )}
                        <div className="flex items-center gap-3 text-[10px] font-bold text-slate-400 mt-1 border-t border-white/5 pt-1.5">
                          {workout.distance > 0 && <span>Planejado: {formatDistance(workout.distance)} KM</span>}
                          {workout.actualDistance > 0 && <span className="text-emerald-400">Executado: {formatDistance(workout.actualDistance)} KM</span>}
                          {workout.rpe && <span className="text-amber-400">Esforço (RPE): {workout.rpe}/10</span>}
                        </div>
                        {workout.feedback && (
                          <div className="bg-white/5 p-2 rounded-xl border border-white/5 text-[10px] text-slate-300 leading-normal mt-1 italic">
                            <span className="text-emerald-400 font-black uppercase">Feedback: </span>"{workout.feedback}"
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            
            <div className="p-6 border-t border-white/5 bg-slate-950/50 flex justify-end">
              <button 
                onClick={() => setSelectedArchivedPlan(null)}
                className="bg-slate-800 hover:bg-black text-white font-bold py-2.5 px-6 rounded-xl transition-all uppercase text-xs tracking-wider"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {activeAthlete && fullPlan && portalRoot && createPortal(
        <PrintLayout 
          athlete={activeAthlete} 
          plan={exportingWeekIdx !== null ? [fullPlan.weeks[exportingWeekIdx]] : printableWeeks} 
          paces={athletePaces} 
          goal={fullPlan.specificGoal || raceGoal || ''} 
          totalWeeks={fullPlan.weeks.length}
          startDate={fullPlan.startDate}
        />,
        portalRoot
      )}

      {showCycleMetaModal && activeAthlete && fullPlan && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          onClick={() => !cycleMetaSaving && setShowCycleMetaModal(false)}
        >
          <form
            onSubmit={handleSaveCycleMeta}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-emerald-500/30 bg-slate-900 p-6 shadow-2xl space-y-5 animate-fade-in"
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-400">
                  Editar Ciclo Ativo
                </span>
                <h3 className="text-lg font-black uppercase italic tracking-tight text-white mt-0.5">
                  Objetivo &amp; Estratégia de Prova
                </h3>
                <p className="text-[11px] text-slate-400 mt-1">
                  Atualiza automaticamente no ciclo, na Estratégia de Prova, nos relatórios, na impressão/PDF, no seletor e no portal do atleta.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCycleMetaModal(false)}
                disabled={cycleMetaSaving}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-300 mb-1.5">
                  Nome / Objetivo do Ciclo
                </label>
                <input
                  type="text"
                  value={draftSpecificGoal}
                  onChange={(e) => handleDraftGoalChange(e.target.value)}
                  placeholder="Ex.: 42k (Vale Verde Run)"
                  className="w-full rounded-xl bg-slate-950 border border-white/10 focus:border-emerald-500 focus:outline-none px-3.5 py-2.5 text-sm font-bold text-white"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-slate-300 mb-1.5">
                  Distância / Foco Principal
                </label>
                <select
                  value={draftRaceDistance}
                  onChange={(e) => handleDraftDistanceChange(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-white/10 focus:border-emerald-500 focus:outline-none px-3.5 py-2.5 text-sm font-bold text-white"
                >
                  {distancias.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                  {draftRaceDistance && !distancias.some((d) => d.value === draftRaceDistance) && (
                    <option value={draftRaceDistance}>{draftRaceDistance}</option>
                  )}
                </select>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-300">
                    Estratégia de Prova
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        regenerateStrategyForDistance(
                          draftRaceDistance,
                          draftSpecificGoal,
                          draftRaceStrategy
                        )
                      }
                      disabled={generatingStrategyAi || cycleMetaSaving}
                      className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Atualizar p/ {getDistanceLabel(draftRaceDistance)}
                    </button>
                    {canPeriodizeAI && (
                      <button
                        type="button"
                        onClick={() => void handleGenerateStrategyWithAi()}
                        disabled={generatingStrategyAi || cycleMetaSaving}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-300 hover:text-white bg-sky-500/15 hover:bg-sky-500/30 border border-sky-500/30 px-2 py-0.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {generatingStrategyAi ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3" />
                        )}
                        <span>{generatingStrategyAi ? 'Gerando...' : 'Gerar com IA'}</span>
                      </button>
                    )}
                  </div>
                </div>
                {strategyAutoNotice && (
                  <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[10px] text-emerald-300">
                    <span className="font-semibold">{strategyAutoNotice}</span>
                    {strategyUndoSnapshot !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftRaceStrategy(strategyUndoSnapshot);
                          setStrategyUndoSnapshot(null);
                          setStrategyAutoNotice('');
                        }}
                        className="font-black uppercase tracking-wider text-emerald-200 hover:text-white underline underline-offset-2 shrink-0 cursor-pointer"
                      >
                        Desfazer
                      </button>
                    )}
                  </div>
                )}
                <textarea
                  value={draftRaceStrategy}
                  onChange={(e) => {
                    setDraftRaceStrategy(e.target.value);
                    if (strategyAutoNotice) setStrategyAutoNotice('');
                  }}
                  rows={5}
                  placeholder="Descreva a estratégia de prova para o atleta..."
                  className="w-full rounded-xl bg-slate-950 border border-white/10 focus:border-emerald-500 focus:outline-none px-3.5 py-2.5 text-xs leading-relaxed text-white resize-y"
                />
              </div>

              {cycleMetaError && (
                <p className="text-xs font-bold text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
                  {cycleMetaError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowCycleMetaModal(false)}
                disabled={cycleMetaSaving}
                className="px-4 py-2.5 rounded-xl border border-white/10 text-slate-300 hover:text-white hover:bg-white/5 text-xs font-bold uppercase tracking-wider transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={cycleMetaSaving}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-black uppercase italic tracking-wider flex items-center gap-2 transition-colors shadow-lg shadow-emerald-600/20"
              >
                {cycleMetaSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{cycleMetaSaving ? 'Salvando...' : 'Salvar alterações'}</span>
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-white uppercase italic tracking-tighter flex items-center gap-2">
            <Sparkles className="text-emerald-400 w-6 h-6" /> Ciclo de Performance
          </h1>
          <p className="text-slate-300 font-medium italic text-sm">{canPeriodizeAI?'Escolha gerar com IA ou organizar o ciclo do seu jeito.':'Organize o ciclo e prescreva os treinos dos seus atletas.'}</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
           {/* Botão Seletor / Troca Rápida de Atleta no Header */}
           <button 
             onClick={() => setShowAthleteSelector(true)} 
             className="bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-white border border-emerald-500/30 hover:border-transparent px-4 py-2.5 rounded-xl font-black flex items-center gap-2 transition shadow-lg uppercase text-[10px] italic tracking-widest group"
             title="Clique para trocar de aluno rapidamente"
           >
             <Users className="w-4 h-4 transition-transform group-hover:scale-110" />
             <span>{activeAthlete ? `Atleta: ${activeAthlete.name}` : 'Selecionar Atleta'}</span>
             <ChevronDown className="w-3.5 h-3.5 opacity-70 group-hover:translate-y-0.5 transition-transform" />
           </button>

           <button type="button" disabled={!activeAthlete||publishing||isEditing||!!aiProposalAthlete.current} onClick={()=>setImportOpen(true)} className="bg-emerald-600 text-white px-4 py-3 rounded-xl font-black text-xs uppercase disabled:opacity-40" title="Conclua suas edições antes de importar uma planilha">Importar planilha com IA</button>
           {fullPlan && (
             <>
               <button 
                 onClick={handleArchiveCycle} disabled={publishing||aiProposalAthlete.current===activeAthlete?.id}
                 className="bg-amber-600/20 hover:bg-amber-600 text-amber-400 hover:text-white border border-amber-500/30 hover:border-transparent px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 transition shadow-lg uppercase text-[10px] italic tracking-widest"
                 title={aiProposalAthlete.current===activeAthlete?.id?"Publique a nova proposta para preservar automaticamente o ciclo anterior":"Arquivar o ciclo atual de treinos no histórico do atleta"}
               >
                 <Archive className="w-4 h-4" /> Arquivar Ciclo
               </button>
               <button 
                 onClick={handleDownloadImage} 
                 disabled={exportLoading}
                 className="bg-slate-800 text-white px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 hover:bg-black transition shadow-lg uppercase text-[10px] italic tracking-widest disabled:opacity-50"
               >
                 {exportLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} 
                 {exportLoading ? 'GERANDO...' : 'Baixar'}
               </button>
               <button onClick={() => setIsEditing(!isEditing)} className={`px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 transition border-2 ${isEditing ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200'}`}>
                 {isEditing ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />} {isEditing ? 'Travar' : 'Editar'}
               </button>
               <button onClick={()=>void handleSave()} disabled={publishing} className="bg-emerald-600 text-white px-6 py-2.5 rounded-xl font-bold flex items-center gap-2 hover:bg-emerald-700 shadow-lg uppercase text-xs italic tracking-widest"><Save className="w-4 h-4" /> Publicar</button>
             </>
           )}
        </div>
      </header>
      {importOpen&&activeAthlete&&<PlanImportModal athleteId={activeAthlete.id} athleteName={activeAthlete.name} plan={athletePlans[activeAthlete.id]||{weeks:[]}} onClose={()=>setImportOpen(false)} onChanged={refreshData}/>}
      {activeAthlete&&fullPlan?.prescriptionReview&&(!prescriptionAccepted||reviewExpanded)&&<PrescriptionReview plan={fullPlan} accepted={prescriptionAccepted} onAccept={value=>{if(value)acceptReview();else setReviewExpanded(false);}} onClose={prescriptionAccepted?()=>setReviewExpanded(false):undefined}/>}
      {activeAthlete&&fullPlan?.prescriptionReview&&prescriptionAccepted&&!reviewExpanded&&<button type="button" onClick={()=>setReviewExpanded(true)} className="text-xs font-bold text-emerald-700 dark:text-emerald-300 underline underline-offset-4">Reabrir revisão da periodização</button>}
      {activeAthlete&&aiProposalAthlete.current===activeAthlete.id&&<button type="button" className="text-sm text-emerald-500 font-bold p-3 rounded-xl border border-emerald-500/30" onClick={()=>{clearPrescriptionDraft(activeAthlete.id);aiProposalAthlete.current=null;setFullPlan(athletePlans[activeAthlete.id]||null);setCyclePlanning(athletePlans[activeAthlete.id]?.cyclePlanning||emptyCyclePlanning());setPlanningDirty(false);setIsEditing(false);}}>Descartar rascunho e voltar ao ciclo atual</button>}

      {activeAthlete&&aiProposalAthlete.current===activeAthlete.id&&<div role="status" className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 p-4 text-sm font-bold">{draftSaveFailed?'Não foi possível salvar o rascunho neste dispositivo. Mantenha esta tela aberta até publicar.':(fullPlan?.prescriptionReview?'Rascunho salvo neste dispositivo. Selecione as semanas, confirme a revisão e toque em Publicar para salvar e liberar ao atleta.':'Rascunho manual salvo neste dispositivo. Preencha os treinos, selecione as semanas e publique após conferir.')}</div>}
      {/* CARD DO ATLETA EM FOCO */}
      {activeAthlete && (
        <div className="bg-slate-900/60 border border-white/10 rounded-3xl p-5 md:p-6 backdrop-blur-md shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 via-teal-600 to-emerald-800 flex items-center justify-center font-black text-white text-xl shadow-lg shadow-emerald-500/20 italic">
                <AthletePhoto name={activeAthlete.name} src={activeAthlete.profilePhoto}/>
              </div>
              <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-500 border-2 border-slate-900 flex items-center justify-center text-white shadow" title="Atleta Ativo">
                <CheckCircle className="w-3 h-3" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[9px] font-black uppercase tracking-[0.2em] text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 rounded-full italic flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Atleta em Foco
                </span>
                <span className="text-xs text-slate-400 font-bold">
                  {activeAthlete.experience} • Índice {activeAthlete.metrics?.vdot || '--'}
                </span>
              </div>
              <h2 className="text-xl md:text-2xl font-black text-white uppercase italic tracking-tight mt-1 flex items-center gap-2">
                {activeAthlete.name}
              </h2>
              <p className="text-xs text-slate-400 italic mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                {fullPlan ? (
                  <>
                    <span>
                      Ciclo em edição: <strong className="text-emerald-300 font-bold">{fullPlan.specificGoal || raceDistance}</strong> • {fullPlan.weeks?.length || 0} semanas cadastradas
                    </span>
                    <button
                      type="button"
                      onClick={openCycleMetaModal}
                      className="inline-flex items-center gap-1 text-[10px] font-black uppercase not-italic tracking-wider text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 rounded-lg transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Editar objetivo</span>
                    </button>
                  </>
                ) : (
                  <>Nenhum ciclo ativo cadastrado para este atleta. Defina os parâmetros abaixo para gerar.</>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 w-full md:w-auto">
            <button
              type="button"
              onClick={() => setShowAthleteSelector(true)}
              className="w-full md:w-auto px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-black uppercase text-xs tracking-wider italic flex items-center justify-center gap-2.5 transition-all shadow-xl shadow-emerald-600/25 active:scale-95 group"
            >
              <Users className="w-4 h-4 transition-transform group-hover:scale-110" />
              <span>Trocar de Aluno</span>
              <ChevronDown className="w-4 h-4 opacity-75 group-hover:translate-y-0.5 transition-transform" />
            </button>
          </div>
        </div>
      )}

      {!activeAthlete ? (
        <div className="bg-slate-900/60 border border-white/10 rounded-[2.5rem] p-8 md:p-12 text-center shadow-2xl backdrop-blur-md">
          <div className="max-w-xl mx-auto space-y-6">
            <div className="w-16 h-16 rounded-3xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 mx-auto flex items-center justify-center shadow-lg shadow-emerald-500/10">
              <UserCheck className="w-8 h-8" />
            </div>
            
            <div>
              <span className="text-[10px] font-black uppercase tracking-[0.25em] text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20 italic">
                Nenhum Atleta em Foco
              </span>
              <h2 className="text-2xl md:text-3xl font-black uppercase italic tracking-tight text-white mt-3">
                Selecione o Aluno para Periodizar
              </h2>
              <p className="text-sm text-slate-400 italic mt-2 leading-relaxed">
                Escolha o atleta abaixo para visualizar a planilha existente, prescrever novos treinos ou criar um ciclo completo com IA — sem precisar voltar à tela de alunos.
              </p>
            </div>

            <button
              onClick={() => setShowAthleteSelector(true)}
              className="inline-flex items-center gap-2 px-6 py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-black uppercase text-xs tracking-widest italic shadow-xl shadow-emerald-600/25 transition-all active:scale-95"
            >
              <Users className="w-4 h-4" />
              <span>Abrir Seletor Completo ({athletes.length} Alunos)</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {/* Grid Rápido de Alunos Disponíveis */}
            {athletes.length > 0 && (
              <div className="pt-6 border-t border-white/5">
                <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-4 text-left">
                  Escolha rápida de atleta:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-left">
                  {athletes.slice(0, 6).map((athlete) => {
                    const hasPlan = Boolean(athletePlans[athlete.id]?.weeks?.length);
                    return (
                      <div
                        key={athlete.id}
                        onClick={() => setSelectedAthleteId(athlete.id)}
                        className="p-3.5 bg-white/5 hover:bg-emerald-500/10 border border-white/5 hover:border-emerald-500/30 rounded-2xl cursor-pointer transition-all flex items-center justify-between gap-3 group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-white/10 group-hover:bg-emerald-500 group-hover:text-white flex items-center justify-center font-black italic text-xs transition-colors shrink-0">
                            <AthletePhoto name={athlete.name} src={athlete.profilePhoto} className="w-full h-full"/>
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-black text-xs uppercase italic tracking-tight text-white group-hover:text-emerald-300 truncate">
                              {athlete.name}
                            </h4>
                            <span className="text-[10px] text-slate-400 block truncate">
                              {athlete.experience} {hasPlan ? '• Com ciclo' : ''}
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] font-black text-emerald-400 group-hover:translate-x-0.5 transition-transform shrink-0">
                          Focar →
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">
          <div className="space-y-6">
            <PeriodizationSetup mode={effectiveMode} canAI={canPeriodizeAI} onMode={setPrescriptionMode} busy={loading||publishing}
              goal={raceGoal} onGoal={setRaceGoal} distance={raceDistance} onDistance={setRaceDistance} distances={distancias}
              start={startDate} onStart={setStartDate} end={raceDate} onEnd={setRaceDate} weeks={weeks}
              description={goalDescription} onDescription={setGoalDescription} runningDays={runningDaysOfWeek} onRunningDay={toggleRunningDay} gymDays={gymDaysOfWeek} onGymDay={toggleGymDay} longRunDay={longRunDayOfWeek} onLongRunDay={setLongRunDayOfWeek}
              planning={cyclePlanning} onPlanning={updatePlanning} onGenerate={()=>void handleGenerate()} onCreate={handleManualCreate}/>
            {effectiveMode==='cycle'&&<details className="rounded-2xl border border-emerald-500/30 p-3" onToggle={event=>setAdvancedCycle(event.currentTarget.open)}><summary className="text-sm font-bold text-emerald-600 dark:text-emerald-300 cursor-pointer">Mais opções e conferência do ciclo</summary>{advancedCycle&&<div className="pt-3"><CyclePlanningPanel key={activeAthlete.id} value={cyclePlanning} onChange={updatePlanning} weeks={fullPlan?.weeks.length||weeks} plan={fullPlan} onPlanChange={next=>{setFullPlan(next);setIsEditing(true);}} onSave={()=>void savePlanning()} saveDisabled={!planningDirty||isEditing||!!aiProposalAthlete.current||!athletePlans[activeAthlete.id]?.weeks.length} busy={loading||publishing}/></div>}</details>}

            {fullPlan?.raceStrategy && (
              <div className="bg-emerald-950 p-6 rounded-3xl shadow-xl text-white border border-emerald-800 animate-fade-in">
                 <div className="flex items-center justify-between gap-2 mb-4 border-b border-emerald-800 pb-2">
                   <div className="flex items-center gap-2">
                     <Flag className="w-4 h-4 text-emerald-400" />
                     <h3 className="font-black text-[10px] uppercase tracking-widest text-emerald-400">Estratégia de Prova</h3>
                   </div>
                   <button
                     type="button"
                     onClick={openCycleMetaModal}
                     className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-emerald-300 hover:text-white bg-emerald-900/70 hover:bg-emerald-800 border border-emerald-700/60 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                     title="Editar objetivo e estratégia de prova"
                   >
                     <Pencil className="w-3 h-3" />
                     <span>Editar</span>
                   </button>
                 </div>
                 <p className="text-[11px] leading-relaxed italic opacity-90">{fullPlan.raceStrategy}</p>
              </div>
            )}

            {activeAthlete?.archivedPlans && activeAthlete.archivedPlans.length > 0 && (
              <div className="bg-slate-900/50 p-6 rounded-3xl shadow-xl border border-white/5 space-y-4 animate-fade-in">
                <div className="flex items-center gap-2 border-b border-white/5 pb-2">
                  <Archive className="w-4 h-4 text-amber-400" />
                  <h3 className="font-black text-[10px] uppercase tracking-widest text-slate-300">Ciclos Arquivados ({activeAthlete.archivedPlans.length})</h3>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
                  {activeAthlete.archivedPlans.map((archived) => (
                    <div key={archived.id} className="bg-slate-950/40 p-3 rounded-2xl border border-white/5 flex flex-col gap-1.5 hover:border-amber-500/20 transition-all">
                      <div className="flex justify-between items-start">
                        <span className="font-black text-white text-xs italic leading-tight">{archived.name}</span>
                        <button 
                          onClick={() => {
                            if (confirm("Tem certeza que deseja remover este ciclo arquivado do histórico? Esta ação é irreversível.")) {
                              updateAthlete(activeAthlete.id, {}, { removeArchivedPlanId: archived.id });
                            }
                          }}
                          className="text-slate-500 hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[9px] text-slate-400">
                        <span className="font-bold text-amber-400">🏁 {archived.specificGoal}</span>
                        <span>•</span>
                        <span>📅 {archived.startDate.split('-').reverse().slice(0,2).join('/')} - {archived.endDate.split('-').reverse().slice(0,2).join('/')}</span>
                      </div>
                      <button 
                        onClick={() => setSelectedArchivedPlan(archived)}
                        className="w-full mt-1 py-1.5 bg-white/5 hover:bg-amber-500/10 text-slate-300 hover:text-amber-400 border border-transparent hover:border-amber-500/20 rounded-xl font-bold text-[9px] uppercase tracking-wider transition-colors text-center"
                      >
                        Visualizar Detalhes
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="xl:col-span-3 space-y-8">
            {fullPlan?.weeks && fullPlan.weeks.length > 0 && (
              <CycleOrganizationChart plan={fullPlan} isLight={theme === 'light'} />
            )}
            {fullPlan?.weeks && fullPlan.weeks.length > 0 ? (
              fullPlan.weeks.map((week, weekIndex) => (
                <div key={weekIndex} data-training-week={weekIndex} className={`bg-slate-900/50 rounded-3xl shadow-sm border-2 ${week.isVisible === false ? 'border-dashed border-slate-500' : 'border-white/10'} overflow-hidden transition-all`}>
                  <div className="bg-white/5 px-4 md:px-6 py-4 border-b border-white/5 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-1">
                        <span className="font-black text-emerald-400 text-[9px] md:text-[10px] uppercase tracking-widest border border-emerald-500/20 px-2 md:px-3 py-1 rounded-lg italic whitespace-nowrap">SEMANA {week.weekNumber}</span>
                        {isEditing && (
                          <div className="flex flex-col gap-0.5 ml-1">
                            <button onClick={() => handleMoveWeek(weekIndex, 'up')} disabled={weekIndex === 0} className="p-0.5 hover:bg-white/10 disabled:opacity-20 rounded transition-colors"><ChevronUp className="w-3 h-3 text-white" /></button>
                            <button onClick={() => handleMoveWeek(weekIndex, 'down')} disabled={weekIndex === fullPlan.weeks.length - 1} className="p-0.5 hover:bg-white/10 disabled:opacity-20 rounded transition-colors"><ChevronDown className="w-3 h-3 text-white" /></button>
                          </div>
                        )}
                      </div>
                      
                      {isEditing ? (
                        <input 
                          type="text"
                          className="text-white text-[9px] md:text-[10px] font-black uppercase tracking-tighter italic bg-white/5 border border-white/10 rounded px-2 py-0.5 w-24 outline-none focus:ring-1 focus:ring-emerald-500"
                          value={week.phase}
                          onChange={(e) => updateWeekPhase(weekIndex, e.target.value)}
                        />
                      ) : (
                        <span className="text-slate-400 text-[9px] md:text-[10px] font-black uppercase tracking-tighter italic">{week.phase}</span>
                      )}
                      
                      {(() => {
                        const plannedKm = (week.workouts || []).reduce((acc: number, curr: any) => acc + (Number(curr.distance) || 0), 0);
                        const realKm = (week.workouts || []).reduce((acc: number, curr: any) => {
                          if (curr.completed) {
                            const d = curr.actualDistance !== undefined && curr.actualDistance !== null && curr.actualDistance !== ''
                              ? Number(String(curr.actualDistance).replace(',', '.'))
                              : (Number(curr.distance) || 0);
                            return acc + (isNaN(d) ? 0 : d);
                          }
                          return acc;
                        }, 0);
                        const fPlanned = Math.round(plannedKm * 10) / 10;
                        const weekFreeRuns = freeRunsInWeek(fullPlan, week.calendarStartDate||getWorkoutDateString(fullPlan.startDate || getTodayDateString(), weekIndex, 0));
                        const freeKm = weekFreeRuns.reduce((sum, run) => sum + activityDistance(run), 0);
                        const fReal = Math.round((realKm + freeKm) * 10) / 10;
                        const weekModalities = computeWeekModalityVolumes(week, weekFreeRuns);
                        return (
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-slate-400 text-[9px] md:text-[10px] font-black uppercase tracking-tighter italic flex items-center gap-1" title="Volume Planejado">
                              <TrendingUp className="w-3 h-3 text-emerald-400" /> Plano: {fPlanned} KM
                            </span>
                            {fReal > 0 && (
                              <span className="text-emerald-400 text-[9px] md:text-[10px] font-black uppercase tracking-tighter italic flex items-center gap-1 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md" title="Volume Real Executado">
                                <CheckCircle className="w-3 h-3 text-emerald-400" /> Real: {fReal} KM
                              </span>
                            )}
                            <ModalityVolumeStrip breakdown={weekModalities} variant="compact" className="w-full" />
                          </div>
                        );
                      })()}
                      
                      {fullPlan.startDate && (
                        <span className="text-slate-400 text-[9px] md:text-[10px] font-black uppercase tracking-tighter italic flex items-center gap-1.5 bg-white/5 border border-white/5 px-2.5 py-1 rounded-lg whitespace-nowrap">
                          📅 {formatWeekDateRange(week.calendarStartDate||fullPlan.startDate, week.calendarStartDate?0:weekIndex)}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
                      {isEditing ? (
                        <>
                          <button 
                             onClick={() => setIsEditing(false)}
                             className="flex-shrink-0 px-2 md:px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[8px] md:text-[9px] font-black uppercase tracking-wider text-slate-400 hover:text-slate-200 transition-all italic flex items-center gap-1.5"
                             title="Concluir edição sem salvar/publicar imediatamente"
                          >
                             <Lock className="w-3.5 h-3.5" /> <span>Concluir</span>
                          </button>
                        </>
                      ) : (
                        <button 
                           onClick={() => setIsEditing(true)}
                           className="flex-shrink-0 px-2.5 md:px-3.5 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-emerald-400 hover:text-white text-[8px] md:text-[9px] font-black uppercase tracking-wider transition-all italic flex items-center gap-1.5 shadow-sm"
                           title="Editar os Treinos da Planilha"
                        >
                           <Unlock className="w-3.5 h-3.5" /> <span>Editar</span>
                        </button>
                      )}
                      <button 
                         onClick={() => {setTargetWeekForTemplate(weekIndex); setShowTemplatesModal(true);}}
                         className="flex-shrink-0 px-2 md:px-3 py-1.5 rounded-xl border border-white/10 text-[8px] md:text-[9px] font-black uppercase text-slate-400 hover:text-emerald-400 hover:border-emerald-500/30 transition-all italic flex items-center gap-1.5"
                         title="Aplicar Template"
                      >
                         <CalendarDays className="w-3.5 h-3.5" /> <span className="hidden xs:inline">Aplicar</span>
                      </button>
                      <button 
                         onClick={() => handleSaveWeekAsTemplate(week)}
                         className="flex-shrink-0 px-2 md:px-3 py-1.5 rounded-xl border border-white/10 text-[8px] md:text-[9px] font-black uppercase text-slate-400 hover:text-emerald-400 hover:border-emerald-500/30 transition-all italic flex items-center gap-1.5"
                         title="Salvar Template"
                      >
                         <Save className="w-3.5 h-3.5" /> <span className="hidden xs:inline">Salvar</span>
                      </button>
                      <button
                         type="button"
                         onClick={() => setGarminExportWeekIndex(weekIndex)}
                         className="flex-shrink-0 px-2 md:px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-[8px] md:text-[9px] font-black uppercase text-emerald-400 hover:bg-emerald-500/20 transition-all italic flex items-center gap-1.5 cursor-pointer"
                         title="Exportar semana para Garmin (.FIT) ou Intervals.icu"
                      >
                         <Watch className="w-3.5 h-3.5" /> <span className="hidden xs:inline">Garmin / .FIT</span>
                      </button>
                      <button onClick={() => {
                          const newPlan = safeDeepClone(fullPlan);
                          newPlan.weeks[weekIndex].isVisible = !newPlan.weeks[weekIndex].isVisible;
                          setIsEditing(true);
                          setFullPlan(newPlan);
                      }} className={`flex-shrink-0 px-2 md:px-3 py-1.5 rounded-xl border transition-all flex items-center gap-1.5 ${week.isVisible === true ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10' : 'border-white/10 text-slate-400 bg-white/5'}`}>
                        {week.isVisible === true ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span className="text-[8px] md:text-[9px] font-black uppercase italic hidden xs:inline">{aiProposalAthlete.current===activeAthlete?.id||isEditing?'Liberar ao publicar':'Publicado'}</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span className="text-[8px] md:text-[9px] font-black uppercase italic hidden xs:inline">Oculto</span>
                          </>
                        )}
                      </button>
                      <button 
                         onClick={() => handleDeleteWeek(weekIndex)}
                         className="flex-shrink-0 p-1.5 rounded-xl border border-red-500/20 text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                         title="Excluir Semana"
                      >
                         <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {fullPlan.cyclePlanning?.blocks.find(block=>block.fromWeek<=week.weekNumber&&block.toWeek>=week.weekNumber)?.priority&&<p className="px-4 md:px-6 py-2 text-sm text-emerald-300 border-b border-white/10">Foco: {fullPlan.cyclePlanning.blocks.find(block=>block.fromWeek<=week.weekNumber&&block.toWeek>=week.weekNumber)!.priority}</p>}
                  <div className="divide-y divide-white/5">
                    {week.workouts.map((workout, dayIndex) => (
                      <div key={dayIndex} className={`p-4 min-w-0 flex flex-col xl:flex-row gap-4 items-start xl:items-center border-l-8 hover:bg-white/5 transition-colors ${
                        workout.type === 'Prova' 
                          ? 'border-amber-500 bg-amber-500/10' 
                          : 'border-white/5'
                      }`}>
                        <div className="w-full xl:w-40 flex flex-row xl:flex-col justify-between items-center xl:items-start gap-2">
                           <div className="flex items-center gap-2">
                             {isEditing && (
                               <div className="flex items-center gap-0.5">
                                 <div className="flex flex-col gap-0.5">
                                   <button onClick={() => handleMoveWorkout(weekIndex, dayIndex, 'up')} disabled={dayIndex === 0} className="p-0.5 hover:bg-white/10 disabled:opacity-20 rounded transition-colors" title="Mover para cima"><ChevronUp className="w-3 h-3 text-white" /></button>
                                   <button onClick={() => handleMoveWorkout(weekIndex, dayIndex, 'down')} disabled={dayIndex === week.workouts.length - 1} className="p-0.5 hover:bg-white/10 disabled:opacity-20 rounded transition-colors" title="Mover para baixo"><ChevronDown className="w-3 h-3 text-white" /></button>
                                 </div>
                                 <button
                                   type="button"
                                   onClick={() => handleOpenRescheduleModal(weekIndex, dayIndex)}
                                   className="p-1 hover:bg-emerald-500/20 text-emerald-400 rounded transition-colors"
                                   title="Mudar data / Reagendar treino"
                                 >
                                   <Calendar className="w-3.5 h-3.5" />
                                 </button>
                               </div>
                             )}
                             <div className="text-[10px] font-black text-slate-400 uppercase tracking-tighter flex items-center gap-1.5 flex-wrap">
                               <span>{workout.day}</span>
                               {fullPlan?.startDate && (
                                 <button
                                   type="button"
                                   onClick={() => handleOpenRescheduleModal(weekIndex, dayIndex)}
                                   className="text-emerald-400 font-extrabold italic bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 px-1.5 py-0.5 rounded text-[8px] tracking-tight whitespace-nowrap cursor-pointer transition-all flex items-center gap-1"
                                   title="Clique para alterar a data ou mover este treino"
                                 >
                                   <Calendar className="w-2.5 h-2.5 inline" />
                                   <span>{formatWorkoutDateShort(workout.date?parseDateString(workout.date):getWorkoutDate(fullPlan.startDate, weekIndex, dayIndex))}</span>
                                 </button>
                               )}
                             </div>
                           </div>
                           {isEditing ? (
                              <div className="relative w-32 xl:w-full">
                                <select 
                                  className="w-full bg-white/5 border border-white/10 text-white rounded-lg p-1 text-[9px] font-black uppercase italic outline-none appearance-none pr-6"
                                  value={workout.type}
                                  onChange={e => updateWorkout(weekIndex, dayIndex, 'type', e.target.value)}
                                >
                                  {["Regenerativo", "Longão", "Limiar", "Intervalado", "Maratona", "Velocidade", "Descanso", "Fortalecimento", "Natação", "Ciclismo", "Transição", "Prova"].map(t => (
                                    <option key={t} value={t} className="bg-slate-900">{t}</option>
                                  ))}
                                </select>
                                <ChevronDown className="absolute right-1 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400 pointer-events-none" />
                              </div>
                           ) : (
                              <p className={`text-[10px] font-black uppercase italic ${
                                workout.type === 'Descanso' 
                                  ? 'text-slate-500' 
                                  : workout.type === 'Prova' 
                                    ? 'text-amber-400 font-extrabold tracking-widest' 
                                    : workout.type === 'Maratona'
                                      ? 'text-sky-400 font-extrabold'
                                      : 'text-emerald-400'
                              }`}>{workout.type}</p>
                           )}
                        </div>
                        <div className="flex-1 min-w-0 w-full relative group">
                           {isEditing ? (
                              <div className="flex flex-col gap-2">
                                <div className="relative">
                                  <textarea 
                                    className="w-full p-2 bg-white/5 border border-white/10 text-white rounded-xl text-sm font-bold italic outline-none focus:ring-2 focus:ring-emerald-500"
                                    value={workout.customDescription || ''}
                                    rows={2}
                                    onChange={e => updateWorkout(weekIndex, dayIndex, 'customDescription', e.target.value)}
                                  />
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  <button 
                                    onClick={() => setEditingStructuredWorkout({ wIdx: weekIndex, dIdx: dayIndex })}
                                    className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl shadow-lg shadow-emerald-500/20 hover:bg-emerald-700 transition-all flex items-center gap-1.5"
                                    title="Estruturar Tiros / Intervalos (Prescrição Detalhada)"
                                  >
                                    <Timer className="w-3.5 h-3.5" />
                                    <span className="text-[10px] font-black uppercase italic tracking-tight">
                                      {workout.structuredWorkout ? `${workout.structuredWorkout.steps.length} Etapas` : 'Estruturar'}
                                    </span>
                                  </button>
                                  <button 
                                    onClick={() => {
                                      setTargetDay({ weekIndex, dayIndex });
                                      setShowLibraryModal(true);
                                    }}
                                    className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl shadow-lg shadow-emerald-500/20 hover:bg-emerald-700 transition-all flex items-center gap-2"
                                    title="Importar da Biblioteca"
                                  >
                                    <BookOpen className="w-3.5 h-3.5" />
                                    <span className="text-[10px] font-black uppercase italic tracking-tight">Biblioteca</span>
                                  </button>
                                  <button 
                                    onClick={() => setEditingExercises({ wIdx: weekIndex, dIdx: dayIndex })}
                                    className="px-3 py-1.5 bg-purple-600 text-white rounded-xl shadow-lg shadow-purple-500/20 hover:bg-purple-700 transition-all flex items-center gap-2 cursor-pointer"
                                    title="Editar Exercícios Detalhados"
                                  >
                                    <ListOrdered className="w-3.5 h-3.5" />
                                    <span className="text-[10px] font-black uppercase italic tracking-tight">
                                      Exercícios Detalhados{workout.exercises && workout.exercises.length > 0 ? ` (${workout.exercises.length})` : ''}
                                    </span>
                                  </button>
                                  <button 
                                    onClick={() => handleOpenRescheduleModal(weekIndex, dayIndex)}
                                    className="px-3 py-1.5 bg-slate-800 text-slate-200 border border-white/10 rounded-xl hover:bg-white/10 hover:border-emerald-500/40 transition-all flex items-center gap-1.5"
                                    title="Mudar Data / Reagendar para outro dia"
                                  >
                                    <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                                    <span className="text-[10px] font-black uppercase italic tracking-tight">Mudar Data</span>
                                  </button>
                                  <button 
                                    onClick={() => handleResetWorkout(weekIndex, dayIndex)}
                                    className="px-2 py-1.5 bg-red-500/10 text-red-500 rounded-xl hover:bg-red-500/20 transition-all"
                                    title="Excluir Treino"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                {/* Lista de Exercícios Detalhados Visível na Edição com Botão X e Confirmação */}
                                {workout.exercises && workout.exercises.length > 0 && (
                                  <div className="mt-1.5 p-3 rounded-2xl bg-purple-500/10 border border-purple-500/25 space-y-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[9px] font-black uppercase tracking-wider text-purple-300 flex items-center gap-1.5">
                                        <Dumbbell className="w-3 h-3 text-purple-400" />
                                        Exercícios Detalhados ({workout.exercises.length})
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setEditingExercises({ wIdx: weekIndex, dIdx: dayIndex })}
                                        className="text-[9px] font-black uppercase italic text-purple-300 hover:text-white underline cursor-pointer"
                                      >
                                        Editar Lista
                                      </button>
                                    </div>
                                    <div className="space-y-1.5">
                                      {workout.exercises.map((ex: Exercise, exIdx: number) => {
                                        const isConfirmingThis =
                                          confirmingDeleteExercise?.wIdx === weekIndex &&
                                          confirmingDeleteExercise?.dIdx === dayIndex &&
                                          confirmingDeleteExercise?.exId === ex.id;
                                        const setsReps = ex.sets && ex.reps ? `${ex.sets}x${ex.reps}` : (ex.sets ? `${ex.sets} séries` : (ex.reps ? `${ex.reps} reps` : ''));
                                        return (
                                          <div key={ex.id || exIdx} className="bg-slate-900/80 border border-white/10 rounded-xl p-2 flex flex-col gap-1.5">
                                            <div className="flex items-center justify-between gap-2">
                                              <div className="text-[11px] font-bold text-slate-100 leading-snug break-words flex-1">
                                                <span className="text-purple-400 font-black mr-1.5">#{exIdx + 1}</span>
                                                <span className="font-black">{ex.name || 'Exercício sem nome'}</span>
                                                {setsReps && <span className="text-emerald-400 font-mono text-[10px] ml-1.5">({setsReps})</span>}
                                                {ex.load && <span className="text-amber-300 text-[10px] ml-1.5">• Carga: {ex.load}</span>}
                                                {ex.description && <p className="text-[10px] text-slate-400 italic mt-0.5">{ex.description}</p>}
                                              </div>
                                              <button
                                                type="button"
                                                onClick={() => setConfirmingDeleteExercise({
                                                  wIdx: weekIndex,
                                                  dIdx: dayIndex,
                                                  exId: ex.id,
                                                  exName: ex.name || `Exercício #${exIdx + 1}`
                                                })}
                                                className="shrink-0 w-6 h-6 rounded-lg bg-red-500/20 hover:bg-red-600 text-red-400 hover:text-white border border-red-500/30 flex items-center justify-center transition-all cursor-pointer"
                                                title="Excluir Exercício"
                                                aria-label="Excluir Exercício"
                                              >
                                                <X className="w-3.5 h-3.5" />
                                              </button>
                                            </div>
                                            {isConfirmingThis && (
                                              <div className="flex items-center justify-between gap-2 bg-red-950/80 border border-red-500/40 rounded-lg px-2.5 py-1.5 animate-fade-in">
                                                <span className="text-[10px] font-black text-red-200 uppercase italic">
                                                  Excluir "{confirmingDeleteExercise.exName}"?
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                  <button
                                                    type="button"
                                                    onClick={() => removeWorkoutExercise(weekIndex, dayIndex, ex.id)}
                                                    className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white rounded-md text-[9px] font-black uppercase tracking-wider cursor-pointer"
                                                  >
                                                    Sim, Excluir
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => setConfirmingDeleteExercise(null)}
                                                    className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-md text-[9px] font-bold uppercase cursor-pointer"
                                                  >
                                                    Cancelar
                                                  </button>
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                           ) : (
                              <div className="space-y-1">
                                <p className={`text-sm font-bold italic ${
                                  workout.type === 'Descanso' 
                                    ? 'text-slate-500' 
                                    : workout.type === 'Prova' 
                                      ? 'text-amber-300 font-black tracking-tight border-b border-amber-500/20 pb-1 mb-1' 
                                      : 'text-slate-100'
                                }`}>
                                  {workout.type === 'Prova' && <span className="inline-block mr-1">🏁 PROVA ALVO:</span>}
                                  {workout.customDescription}
                                </p>
                                {workout.exercises && workout.exercises.length > 0 && (
                                  <div className="mt-2 p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 space-y-1.5">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[9px] font-black uppercase tracking-wider text-purple-300 flex items-center gap-1">
                                        <ListOrdered className="w-3 h-3 text-purple-400" />
                                        <span>Exercícios Detalhados ({workout.exercises.length})</span>
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setEditingExercises({ wIdx: weekIndex, dIdx: dayIndex })}
                                        className="text-[9px] font-black uppercase italic text-purple-300 hover:text-white cursor-pointer"
                                      >
                                        Gerenciar
                                      </button>
                                    </div>
                                    <div className="space-y-1">
                                      {workout.exercises.map((ex: Exercise, exIdx: number) => {
                                        const isConfirmingThis =
                                          confirmingDeleteExercise?.wIdx === weekIndex &&
                                          confirmingDeleteExercise?.dIdx === dayIndex &&
                                          confirmingDeleteExercise?.exId === ex.id;
                                        const setsReps = ex.sets && ex.reps ? `${ex.sets}x${ex.reps}` : (ex.sets ? `${ex.sets} séries` : (ex.reps ? `${ex.reps} reps` : ''));
                                        return (
                                          <div key={ex.id || exIdx} className="bg-slate-900/60 border border-white/5 rounded-lg px-2.5 py-1.5 flex flex-col gap-1">
                                            <div className="flex items-center justify-between gap-2">
                                              <div className="text-[11px] text-slate-200 font-semibold leading-snug break-words flex-1">
                                                <span className="text-purple-400 font-black mr-1">{exIdx + 1}.</span>
                                                <span className="font-bold text-white">{ex.name || 'Exercício'}</span>
                                                {setsReps && <span className="text-emerald-400 font-mono text-[10px] ml-1.5">({setsReps})</span>}
                                                {ex.load && <span className="text-amber-300 text-[10px] ml-1.5">• {ex.load}</span>}
                                                {ex.description && <span className="text-slate-400 italic text-[10px] ml-1.5">— {ex.description}</span>}
                                              </div>
                                              <button
                                                type="button"
                                                onClick={() => setConfirmingDeleteExercise({
                                                  wIdx: weekIndex,
                                                  dIdx: dayIndex,
                                                  exId: ex.id,
                                                  exName: ex.name || `Exercício #${exIdx + 1}`
                                                })}
                                                className="shrink-0 w-5 h-5 rounded-md bg-red-500/20 hover:bg-red-600 text-red-400 hover:text-white border border-red-500/30 flex items-center justify-center transition-all cursor-pointer"
                                                title="Excluir Exercício"
                                                aria-label="Excluir Exercício"
                                              >
                                                <X className="w-3 h-3" />
                                              </button>
                                            </div>
                                            {isConfirmingThis && (
                                              <div className="flex items-center justify-between gap-2 bg-red-950/80 border border-red-500/40 rounded-lg px-2.5 py-1.5 animate-fade-in">
                                                <span className="text-[10px] font-black text-red-200 uppercase italic">
                                                  Confirmar exclusão de "{confirmingDeleteExercise.exName}"?
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                  <button
                                                    type="button"
                                                    onClick={() => removeWorkoutExercise(weekIndex, dayIndex, ex.id)}
                                                    className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white rounded-md text-[9px] font-black uppercase tracking-wider cursor-pointer"
                                                  >
                                                    Sim, Excluir
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => setConfirmingDeleteExercise(null)}
                                                    className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-md text-[9px] font-bold uppercase cursor-pointer"
                                                  >
                                                    Cancelar
                                                  </button>
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                                {workout.structuredWorkout && (
                                  <button
                                    type="button"
                                    onClick={() => setEditingStructuredWorkout({ wIdx: weekIndex, dIdx: dayIndex })}
                                    className="flex items-center gap-1.5 mt-1.5 hover:opacity-80 transition-opacity cursor-pointer text-left"
                                    title="Clique para ver ou editar a prescrição detalhada deste treino"
                                  >
                                    <span className="text-[9px] font-black px-2.5 py-0.5 bg-emerald-500/20 text-emerald-300 rounded-md uppercase italic border border-emerald-400/20 flex items-center gap-1">
                                      <Timer className="w-2.5 h-2.5" />
                                      <span>{formatStructuredWorkoutSummary(workout.structuredWorkout)}</span>
                                    </span>
                                  </button>
                                )}
                                {workout.completed && (
                                  <div className="flex flex-wrap gap-2 mt-2">
                                    {(workout.rpe || 0) > 0 && (
                                      <span className="text-[9px] font-black px-2 py-0.5 bg-amber-500/20 text-amber-400 rounded-md uppercase italic border border-amber-500/20">Percepção: {workout.rpe}/10</span>
                                    )}
                                    {(() => {
                                      const r = hasRecordedGpsRoute(workout.gpsRoute)
                                        ? workout.gpsRoute
                                        : (hasRecordedGpsRoute(workout.route) ? workout.route : undefined);
                                      if (!r) return null;
                                      const formattedDateStr = fullPlan?.startDate
                                        ? formatWorkoutDateShort(workout.date ? parseDateString(workout.date) : getWorkoutDate(fullPlan.startDate, weekIndex, dayIndex))
                                        : undefined;
                                      const coachIntervalReport = resolveIntervalMetricsForWorkout(
                                        r,
                                        workout.structuredWorkout,
                                        workout.customDescription,
                                        workout.type
                                      );
                                      return (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setViewingWorkoutRoute({
                                                ...r,
                                                workoutType: workout.type,
                                                workoutTitle: workout.customDescription || workout.type,
                                                workoutDescription: workout.customDescription,
                                                structuredWorkout: workout.structuredWorkout,
                                                workoutDate: formattedDateStr,
                                                shoeId: getWorkoutShoeId(workout),
                                                shoeName: getWorkoutShoeName(workout)
                                              });
                                            }}
                                            className="text-[9px] font-black px-2.5 py-0.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 rounded-md uppercase italic border border-emerald-500/30 flex items-center gap-1 transition-all cursor-pointer"
                                          >
                                            <Navigation className="w-2.5 h-2.5" />
                                            <span>Rota GPS ({formatDistance(r?.totalDistanceKm || workout.actualDistance || workout.distance)} km)</span>
                                          </button>
                                          {coachIntervalReport && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setViewingIntervalMetrics({
                                                  report: coachIntervalReport,
                                                  workoutTitle: workout.customDescription || workout.type,
                                                  workoutDate: formattedDateStr,
                                                  workoutAvgHeartRate: r?.avgHeartRate ?? workout.avgHeartRate,
                                                  workoutMaxHeartRate: r?.maxHeartRate,
                                                })
                                              }
                                              className="text-[9px] font-black px-2.5 py-0.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 rounded-md uppercase italic border border-amber-500/30 flex items-center gap-1 transition-all cursor-pointer"
                                            >
                                              <Timer className="w-2.5 h-2.5" />
                                              <span>Métricas dos Tiros ({coachIntervalReport.intervals.length}x)</span>
                                            </button>
                                          )}
                                        </>
                                      );
                                    })()}
                                    {(() => {
                                      const wWeather = normalizeWorkoutWeather(workout.gpsRoute?.weather || workout.route?.weather);
                                      if (!hasWorkoutWeather(wWeather)) return null;
                                      return (
                                        <span className="text-[9px] font-black px-2 py-0.5 bg-amber-500/15 text-amber-300 rounded-md uppercase italic border border-amber-500/25 flex items-center gap-1" title="Clima registrado no treino">
                                          {formatWorkoutWeatherCompact(wWeather)}
                                        </span>
                                      );
                                    })()}
                                    {(() => {
                                      const resolvedShoeId = getWorkoutShoeId(workout);
                                      const resolvedShoeName = getWorkoutShoeName(workout);
                                      if (!resolvedShoeId && !resolvedShoeName) return null;
                                      const matched = resolvedShoeId
                                        ? (activeAthlete?.shoes || []).find(s => s.id === resolvedShoeId)
                                        : undefined;
                                      const shoeLabel = matched ? formatShoeLabel(matched) : resolvedShoeName;
                                      return shoeLabel ? (
                                        <span className="text-[9px] font-black px-2 py-0.5 bg-white/10 text-slate-200 rounded-md uppercase italic border border-white/15 flex items-center gap-1" title="Tênis utilizado neste treino">
                                          <Footprints className="w-2.5 h-2.5 text-emerald-400" />
                                          <span>{shoeLabel}</span>
                                        </span>
                                      ) : null;
                                    })()}
                                    {workout.feedback && (
                                      <div className="w-full flex items-start gap-1.5 bg-white/5 p-2 rounded-xl border border-white/5">
                                        <MessageSquare className="w-3 h-3 text-slate-400 mt-0.5" />
                                        <p className="text-[10px] text-slate-400 font-medium italic leading-tight">{workout.feedback}</p>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                           )}
                        </div>
                        <div className="w-full xl:w-auto flex justify-end items-center border-t xl:border-none border-white/5 pt-2 xl:pt-0 mt-1 xl:mt-0">
                           {isEditing ? (
                              <div className="flex items-center gap-2">
                                <span className="text-[8px] font-black text-slate-500 uppercase xl:hidden">KM:</span>
                                <input 
                                  type="number" 
                                  className="w-16 bg-white/5 border border-white/10 text-white rounded-lg p-1 text-center font-black text-sm outline-none focus:ring-1 focus:ring-emerald-500" 
                                  value={workout.distance === 0 || workout.distance === undefined ? '' : workout.distance} 
                                  onFocus={e => e.target.select()}
                                  onChange={e => updateWorkout(weekIndex, dayIndex, 'distance', Number(e.target.value))}
                                />
                              </div>
                           ) : (
                               workout.distance && workout.distance > 0 ? (
                                 <div className="flex flex-col items-end gap-1">
                                   <span className="font-black text-white text-xs whitespace-nowrap bg-white/5 px-3 py-1 rounded-full border border-white/5" title="Distância Planejada">{formatDistance(workout.distance)} KM</span>
                                   {workout.completed && workout.actualDistance !== undefined && (
                                     <span className="text-[9px] font-black px-2 py-0.5 rounded-md uppercase italic whitespace-nowrap bg-emerald-500/15 text-emerald-400 border border-emerald-500/20" title="Distância Real Concluída">
                                       Real: {formatDistance(workout.actualDistance)} KM
                                     </span>
                                   )}
                                 </div>
                                ) : <span className="text-[9px] font-black text-slate-600 uppercase italic">--</span>
                           )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div data-week-actions className="px-4 md:px-6 py-4 border-t border-white/10 bg-white/5 flex flex-wrap items-center justify-end gap-3">
                    <button type="button" aria-label={`Publicar semana ${week.weekNumber}`} onClick={()=>void handleSave(weekIndex)} disabled={publishing} className="flex-1 sm:flex-none min-w-0 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase italic tracking-wider flex items-center justify-center gap-2">
                      <CheckCircle className="w-4 h-4 shrink-0" /> Publicar semana
                    </button>
                    <button type="button" onClick={() => handleDownloadSingleWeek(weekIndex)} disabled={exportLoading} className="flex-1 sm:flex-none min-w-0 px-5 py-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 text-xs font-black uppercase italic tracking-wider flex items-center justify-center gap-2 disabled:opacity-50">
                      {exportLoading && exportingWeekIdx === weekIndex ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" /> : <Download className="w-4 h-4 shrink-0" />} {exportLoading && exportingWeekIdx === weekIndex ? 'Gerando...' : 'Baixar'}
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div className="bg-white/5 p-20 rounded-[3rem] border-2 border-dashed border-white/10 flex flex-col items-center text-center">
                <CalendarDays className="w-16 h-16 text-white/10 mb-4" />
                <p className="text-slate-400 font-black uppercase italic tracking-widest text-sm">Defina o objetivo, o calendário e a forma de prescrição para começar.</p>
              </div>
            )}

            {isEditing && fullPlan && (
              <button 
                onClick={addWeek}
                className="w-full py-6 border-4 border-dashed border-white/5 rounded-[2.5rem] text-slate-500 hover:text-emerald-500 hover:border-emerald-500/20 transition-all flex flex-col items-center gap-2 group mt-8"
              >
                <Plus className="w-8 h-8 group-hover:scale-110 transition-transform" />
                <span className="font-black uppercase italic tracking-widest text-xs">Adicionar Semana ao Ciclo</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* MODAL DE EDIÇÃO DE EXERCÍCIOS (MODO ELITE TORNEIO) */}
      <AnimatePresence>
        {editingExercises && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-xl">
             <motion.div 
               initial={{ opacity: 0, scale: 0.9, y: 20 }}
               animate={{ opacity: 1, scale: 1, y: 0 }}
               exit={{ opacity: 0, scale: 0.9, y: 20 }}
               className="bg-slate-900 border border-white/10 rounded-[2.5rem] shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]"
             >
                <div className="p-8 border-b border-white/5 flex justify-between items-center bg-white/5">
                  <div className="flex items-center gap-4">
                    <div className="bg-purple-500/20 p-3 rounded-2xl border border-purple-500/20 text-purple-400">
                      <ListOrdered className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-xl font-black text-white uppercase italic tracking-tighter">Exercícios Detalhados</h3>
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest italic">{fullPlan?.weeks[editingExercises.wIdx].workouts[editingExercises.dIdx].day} • Semana {fullPlan?.weeks[editingExercises.wIdx].weekNumber}</p>
                    </div>
                  </div>
                  <button onClick={() => setEditingExercises(null)} className="p-3 hover:bg-white/5 rounded-full transition-colors text-slate-400 hover:text-white">
                    <X className="w-6 h-6" />
                  </button>
                </div>

                <div className="p-6 sm:p-8 overflow-y-auto custom-scrollbar flex-1 space-y-4">
                  {(fullPlan?.weeks[editingExercises.wIdx].workouts[editingExercises.dIdx].exercises || []).map((ex, idx) => {
                    const isConfirmingDelete =
                      confirmingDeleteExercise?.wIdx === editingExercises.wIdx &&
                      confirmingDeleteExercise?.dIdx === editingExercises.dIdx &&
                      confirmingDeleteExercise?.exId === ex.id;

                    return (
                      <div key={ex.id} className="bg-white/5 p-4 rounded-2xl border border-white/10 space-y-3 relative transition-all">
                        <div className="flex items-center justify-between gap-2 border-b border-white/5 pb-2.5">
                          <span className="text-xs font-black text-purple-400 uppercase italic tracking-wider">
                            Exercício #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => setConfirmingDeleteExercise({
                              wIdx: editingExercises.wIdx,
                              dIdx: editingExercises.dIdx,
                              exId: ex.id,
                              exName: ex.name || `Exercício #${idx + 1}`
                            })}
                            className="bg-red-500/20 hover:bg-red-600 text-red-400 hover:text-white border border-red-500/40 px-2.5 py-1 rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                            title="Excluir Exercício"
                            aria-label="Excluir Exercício"
                          >
                            <X className="w-3.5 h-3.5 stroke-[2.5]" />
                            <span className="text-[10px] font-black uppercase">Excluir</span>
                          </button>
                        </div>

                        {isConfirmingDelete && (
                          <div className="p-3 rounded-xl bg-red-950/90 border border-red-500/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-fade-in">
                            <p className="text-xs font-black text-red-200 italic">
                              Tem certeza que deseja excluir "{confirmingDeleteExercise.exName}"?
                            </p>
                            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                              <button
                                type="button"
                                onClick={() => removeWorkoutExercise(editingExercises.wIdx, editingExercises.dIdx, ex.id)}
                                className="px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-xl text-[10px] font-black uppercase tracking-wider shadow-lg cursor-pointer transition-all"
                              >
                                Sim, Excluir
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmingDeleteExercise(null)}
                                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-[10px] font-bold uppercase cursor-pointer transition-all"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-12 gap-3">
                          <div className="col-span-12 md:col-span-6">
                            <label className="text-[9px] font-black uppercase text-slate-400 block mb-1">Nome do Exercício</label>
                            <input 
                              placeholder="Ex: Agachamento Búlgaro, Prancha..."
                              className="pro-input w-full text-xs"
                              value={ex.name}
                              onChange={(e) => updateWorkoutExercise(editingExercises.wIdx, editingExercises.dIdx, ex.id, 'name', e.target.value)}
                            />
                          </div>
                          <div className="col-span-4 md:col-span-2">
                            <label className="text-[9px] font-black uppercase text-slate-400 block mb-1 text-center">Séries</label>
                            <input 
                              placeholder="Ex: 3"
                              className="pro-input w-full text-xs text-center"
                              value={ex.sets}
                              onChange={(e) => updateWorkoutExercise(editingExercises.wIdx, editingExercises.dIdx, ex.id, 'sets', e.target.value)}
                            />
                          </div>
                          <div className="col-span-4 md:col-span-2">
                            <label className="text-[9px] font-black uppercase text-slate-400 block mb-1 text-center">Repetições</label>
                            <input 
                              placeholder="Ex: 12"
                              className="pro-input w-full text-xs text-center"
                              value={ex.reps}
                              onChange={(e) => updateWorkoutExercise(editingExercises.wIdx, editingExercises.dIdx, ex.id, 'reps', e.target.value)}
                            />
                          </div>
                          <div className="col-span-4 md:col-span-2">
                            <label className="text-[9px] font-black uppercase text-slate-400 block mb-1 text-center">Carga / Peso</label>
                            <input 
                              placeholder="Ex: 20kg"
                              className="pro-input w-full text-xs text-center"
                              value={ex.load}
                              onChange={(e) => updateWorkoutExercise(editingExercises.wIdx, editingExercises.dIdx, ex.id, 'load', e.target.value)}
                            />
                          </div>
                          <div className="col-span-12">
                            <label className="text-[9px] font-black uppercase text-slate-400 block mb-1">Descrição Completa / Observações de Execução (Aparece no Download)</label>
                            <input
                              placeholder="Ex: Cadência controlada, pausa de 60s entre séries, manter coluna neutra..."
                              className="pro-input w-full text-xs"
                              value={ex.description || ''}
                              onChange={(e) => updateWorkoutExercise(editingExercises.wIdx, editingExercises.dIdx, ex.id, 'description', e.target.value)}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <button 
                    onClick={() => addWorkoutExercise(editingExercises.wIdx, editingExercises.dIdx)}
                    className="w-full py-4 border-2 border-dashed border-white/10 rounded-2xl text-slate-400 hover:text-emerald-400 hover:border-emerald-500/30 transition-all flex items-center justify-center gap-2 group cursor-pointer"
                  >
                    <Plus className="w-4 h-4 group-hover:scale-110" />
                    <span className="text-[10px] font-black uppercase italic tracking-widest">Adicionar Exercício Detalhado</span>
                  </button>
                </div>

                <div className="p-8 border-t border-white/5 flex justify-end">
                  <button 
                    onClick={() => handleFinishExercises(editingExercises.wIdx, editingExercises.dIdx)}
                    className="px-10 py-4 bg-emerald-600 text-white rounded-2xl font-black text-xs uppercase italic tracking-widest shadow-xl hover:bg-emerald-700 transition-all cursor-pointer"
                  >
                    OK, CONCLUÍDO
                  </button>
                </div>
             </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL DE VISUALIZAÇÃO DE ROTA GPS (COACH VIEW) */}
      <AnimatePresence>
        {viewingWorkoutRoute && (
          <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-xl">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-slate-900 border border-white/10 rounded-[2.5rem] shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto flex flex-col"
            >
              <div className="p-6 border-b border-white/5 flex justify-between items-center bg-white/5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                    <Navigation className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-white uppercase italic tracking-tight">
                      Traçado da Rota GPS • {viewingWorkoutRoute.workoutType || 'Corrida'}
                    </h3>
                    <p className="text-[10px] text-slate-400 font-medium">
                      Atleta: <strong className="text-emerald-400">{activeAthlete?.name}</strong> {viewingWorkoutRoute.workoutDate ? `• Data: ${viewingWorkoutRoute.workoutDate}` : ''}
                    </p>
                    {(viewingWorkoutRoute.shoeId || viewingWorkoutRoute.shoeName) && (() => {
                      const matched = viewingWorkoutRoute.shoeId
                        ? (activeAthlete?.shoes || []).find(s => s.id === viewingWorkoutRoute.shoeId)
                        : undefined;
                      const shoeLabel = matched ? formatShoeLabel(matched) : viewingWorkoutRoute.shoeName;
                      return shoeLabel ? (
                        <p className="inline-flex items-center gap-1 mt-1 text-[10px] font-black uppercase text-emerald-300">
                          <Footprints className="w-3 h-3" /> {shoeLabel}
                        </p>
                      ) : null;
                    })()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingWorkoutRoute(null)}
                  className="p-2 text-slate-400 hover:text-white rounded-xl bg-white/5"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="grid grid-cols-4 gap-2 bg-white/5 p-3 rounded-2xl border border-white/5 text-center">
                  <div>
                    <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Distância</span>
                    <span className="text-base font-black text-emerald-400 font-mono">
                      {formatDistance(viewingWorkoutRoute.totalDistanceKm)} KM
                    </span>
                  </div>
                  <div>
                    <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Pace Médio</span>
                    <span className="text-base font-black text-amber-400 font-mono">
                      {viewingWorkoutRoute.avgPace}
                    </span>
                  </div>
                  <div>
                    <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Fonte</span>
                    <span className="text-[10px] font-black text-white uppercase italic block mt-1">
                      {viewingWorkoutRoute.source === 'gpx_file' ? 'GPX Relógio' : 'GPS Celular'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[8px] font-black text-slate-400 uppercase tracking-widest block">Altimetria</span>
                    <span className="text-base font-black text-emerald-400 font-mono">
                      +{viewingWorkoutRoute.elevationGainMeters || 0}m
                    </span>
                  </div>
                </div>

                {(() => {
                  const modalIntervalReport = resolveIntervalMetricsForWorkout(
                    viewingWorkoutRoute,
                    viewingWorkoutRoute.structuredWorkout,
                    viewingWorkoutRoute.workoutDescription,
                    viewingWorkoutRoute.workoutType
                  );
                  const hasChartsData =
                    !!modalIntervalReport ||
                    !!viewingWorkoutRoute.kmSplits?.length ||
                    !!viewingWorkoutRoute.telemetrySamples?.length ||
                    !!viewingWorkoutRoute.telemetry?.length;
                  return (
                    <>
                      {modalIntervalReport && (
                        <IntervalMetricsTriggerCard
                          report={modalIntervalReport}
                          workoutTitle={viewingWorkoutRoute.workoutTitle}
                          workoutDate={viewingWorkoutRoute.workoutDate}
                          athleteName={activeAthlete?.name}
                          workoutAvgHeartRate={viewingWorkoutRoute.avgHeartRate}
                          workoutMaxHeartRate={viewingWorkoutRoute.maxHeartRate}
                          isLight={false}
                        />
                      )}

                      <WorkoutWeatherBadge weather={viewingWorkoutRoute.weather} isLight={false} />

                      <WorkoutMap
                        points={
                          viewingWorkoutRoute.points && viewingWorkoutRoute.points.length > 0
                            ? viewingWorkoutRoute.points
                            : viewingWorkoutRoute.polyline
                            ? decodePolyline(viewingWorkoutRoute.polyline)
                            : []
                        }
                        height="300px"
                        interactive={true}
                      />

                      {hasChartsData && (
                        <WorkoutTelemetryCharts
                          kmSplits={viewingWorkoutRoute.kmSplits}
                          telemetrySamples={viewingWorkoutRoute.telemetrySamples || viewingWorkoutRoute.telemetry}
                          intervalReport={modalIntervalReport}
                          avgHeartRate={viewingWorkoutRoute.avgHeartRate}
                          maxHeartRate={viewingWorkoutRoute.maxHeartRate}
                          avgPace={viewingWorkoutRoute.avgPace}
                          avgCadence={viewingWorkoutRoute.avgCadence}
                          maxCadence={viewingWorkoutRoute.maxCadence}
                          calories={viewingWorkoutRoute.calories}
                          elevationGainMeters={viewingWorkoutRoute.elevationGainMeters}
                          totalDistanceKm={viewingWorkoutRoute.totalDistanceKm}
                          totalDurationSeconds={viewingWorkoutRoute.totalDurationSeconds ?? viewingWorkoutRoute.durationSeconds}
                          isLight={false}
                        />
                      )}
                    </>
                  );
                })()}
              </div>

              <div className="p-6 border-t border-white/5 flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => {
                    setShareModalData({
                      title: viewingWorkoutRoute.workoutDescription?.slice(0, 45) || viewingWorkoutRoute.workoutTitle || 'Treino com GPS',
                      athleteName: activeAthlete?.name,
                      date: viewingWorkoutRoute.workoutDate,
                      distanceKm: viewingWorkoutRoute.totalDistanceKm,
                      durationSeconds: viewingWorkoutRoute.durationSeconds,
                      avgPace: viewingWorkoutRoute.avgPace,
                      elevationGainMeters: viewingWorkoutRoute.elevationGainMeters,
                      avgHeartRate: viewingWorkoutRoute.avgHeartRate,
                      route: viewingWorkoutRoute,
                      workoutType: viewingWorkoutRoute.workoutType,
                      workoutDescription: viewingWorkoutRoute.workoutDescription,
                      structuredWorkout: viewingWorkoutRoute.structuredWorkout,
                      completedSteps: viewingWorkoutRoute.completedSteps,
                      weather: normalizeWorkoutWeather(viewingWorkoutRoute.weather),
                    });
                  }}
                  className="px-5 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl font-black text-xs uppercase italic tracking-wider transition-all cursor-pointer flex items-center gap-2 shadow-lg shadow-emerald-950/40"
                >
                  <Camera className="w-4 h-4" /> 📸 Gerar Card Social
                </button>

                <button
                  type="button"
                  onClick={() => setViewingWorkoutRoute(null)}
                  className="px-6 py-3 bg-white/10 hover:bg-white/20 text-white rounded-xl font-black text-xs uppercase italic tracking-wider transition-all cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {viewingIntervalMetrics && (
          <IntervalMetricsModal
            report={viewingIntervalMetrics.report}
            workoutTitle={viewingIntervalMetrics.workoutTitle}
            workoutDate={viewingIntervalMetrics.workoutDate}
            athleteName={activeAthlete?.name}
            workoutAvgHeartRate={viewingIntervalMetrics.workoutAvgHeartRate}
            workoutMaxHeartRate={viewingIntervalMetrics.workoutMaxHeartRate}
            isLight={false}
            onClose={() => setViewingIntervalMetrics(null)}
          />
        )}

        {/* Modal de Compartilhamento Social de Treino */}
        {shareModalData && (
          <WorkoutShareModal
            data={shareModalData}
            onClose={() => setShareModalData(null)}
          />
        )}

        {/* Modal de Reagendamento / Alteração de Data de Treino */}
        {reschedulingWorkout && fullPlan && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-slate-900 border border-white/10 rounded-3xl max-w-2xl w-full p-6 text-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Cabeçalho */}
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black uppercase italic tracking-tight">Alterar Data / Reagendar Treino</h3>
                    <p className="text-xs text-slate-400">Mova o treino para outro dia ou selecione uma data específica</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReschedulingWorkout(null)}
                  className="p-2 hover:bg-white/10 rounded-xl text-slate-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="overflow-y-auto flex-1 py-4 space-y-5 pr-1">
                {/* Treino Selecionado */}
                {(() => {
                  const sourceWorkout = fullPlan.weeks[reschedulingWorkout.weekIndex]?.workouts[reschedulingWorkout.dayIndex];
                  if (!sourceWorkout) return null;
                  return (
                    <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">Treino Atual</span>
                        <span className="text-xs font-bold text-slate-300">
                          Semana {reschedulingWorkout.weekIndex + 1} • {diasSemanaFull[reschedulingWorkout.dayIndex]}
                        </span>
                      </div>
                      <p className="text-base font-black uppercase italic text-white flex items-center gap-2">
                        <span>{sourceWorkout.type}</span>
                        {(sourceWorkout.distance || 0) > 0 && (
                          <span className="text-xs font-bold text-emerald-400 bg-emerald-500/20 px-2 py-0.5 rounded-full">
                            {formatDistance(sourceWorkout.distance)} km
                          </span>
                        )}
                      </p>
                      {sourceWorkout.customDescription && (
                        <p className="text-xs text-slate-300 italic mt-1 bg-black/20 p-2 rounded-xl border border-white/5">
                          "{sourceWorkout.customDescription}"
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* Seletor por Data Direta */}
                <div className="space-y-2">
                  <label className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Escolher Nova Data Específica:</span>
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="date"
                      value={rescheduleTargetDate}
                      onChange={(e) => handleRescheduleDateInput(e.target.value)}
                      className="flex-1 bg-slate-800 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white font-bold outline-none focus:border-emerald-500 transition-colors cursor-pointer"
                    />
                    <span className="text-xs text-slate-400">
                      (Sincroniza automaticamente a semana e o dia)
                    </span>
                  </div>
                </div>

                {/* Seletor por Semana e Dia */}
                <div className="space-y-3">
                  <label className="text-xs font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                    <ListOrdered className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Ou selecione a Semana e o Dia de Destino:</span>
                  </label>

                  {/* Seletor de Semana */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-thin">
                    {fullPlan.weeks.map((w, wIdx) => {
                      const isSelected = rescheduleTargetWeek === wIdx;
                      return (
                        <button
                          key={wIdx}
                          type="button"
                          onClick={() => {
                            setRescheduleTargetWeek(wIdx);
                            if (fullPlan.startDate) {
                              const wStart = resolveWeekCalendarStart(fullPlan, wIdx);
                              setRescheduleTargetDate(wStart ? getWorkoutDateString(wStart, 0, rescheduleTargetDay) : getWorkoutDateString(fullPlan.startDate, wIdx, rescheduleTargetDay));
                            }
                          }}
                          className={`px-3 py-2 rounded-xl text-xs font-black uppercase tracking-tight whitespace-nowrap transition-all ${
                            isSelected
                              ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-white/5'
                          }`}
                        >
                          Semana {wIdx + 1}
                        </button>
                      );
                    })}
                  </div>

                  {/* Grid de 7 Dias da Semana Selecionada */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {diasSemanaFull.map((dayName, dIdx) => {
                      const targetWeekData = fullPlan.weeks[rescheduleTargetWeek];
                      const targetWeekStart = resolveWeekCalendarStart(fullPlan, rescheduleTargetWeek);
                      const slotDateIso = targetWeekStart
                        ? getWorkoutDateString(targetWeekStart, 0, dIdx)
                        : fullPlan.startDate
                        ? getWorkoutDateString(fullPlan.startDate, rescheduleTargetWeek, dIdx)
                        : '';
                      const targetIsIrregular =
                        Boolean(targetWeekData?.id?.startsWith('import-')) ||
                        (targetWeekData?.workouts?.length ?? 0) !== 7;
                      const targetDayWorkout =
                        targetIsIrregular && slotDateIso
                          ? targetWeekData?.workouts.find((w) => w?.date === slotDateIso)
                          : targetWeekData?.workouts[dIdx];
                      const originDateIso = resolveWorkoutDate(
                        fullPlan,
                        reschedulingWorkout.weekIndex,
                        reschedulingWorkout.dayIndex
                      );
                      const isSelected = slotDateIso
                        ? rescheduleTargetDate === slotDateIso
                        : rescheduleTargetDay === dIdx;
                      const isSourceDay = slotDateIso && originDateIso
                        ? originDateIso === slotDateIso
                        : reschedulingWorkout.weekIndex === rescheduleTargetWeek &&
                          reschedulingWorkout.dayIndex === dIdx;
                      const dayDateFormatted = slotDateIso
                        ? formatWorkoutDateShort(parseDateString(slotDateIso))
                        : '';

                      return (
                        <button
                          key={dIdx}
                          type="button"
                          onClick={() => {
                            if (slotDateIso) {
                              handleRescheduleDateInput(slotDateIso);
                            } else {
                              setRescheduleTargetDay(dIdx);
                            }
                          }}
                          className={`p-3 rounded-2xl border text-left transition-all flex flex-col gap-1.5 ${
                            isSelected
                              ? 'bg-emerald-500/20 border-emerald-500 ring-2 ring-emerald-500/40'
                              : 'bg-slate-800/60 hover:bg-slate-800 border-white/5'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-black uppercase tracking-tight text-white flex items-center gap-1.5">
                              <span>{dayName}</span>
                              {dayDateFormatted && (
                                <span className="text-[10px] text-slate-400 font-bold">({dayDateFormatted})</span>
                              )}
                            </span>
                            {isSourceDay ? (
                              <span className="text-[9px] font-bold uppercase bg-amber-500/20 text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded">
                                Dia Atual
                              </span>
                            ) : isSelected ? (
                              <span className="text-[9px] font-black uppercase bg-emerald-500 text-slate-950 px-1.5 py-0.5 rounded">
                                Selecionado
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] font-bold text-slate-300 truncate">
                            {targetDayWorkout?.type || 'Descanso'}
                            {(targetDayWorkout?.distance || 0) > 0 && ` • ${formatDistance(targetDayWorkout?.distance)} km`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Resumo da Ação */}
                <div className="p-3.5 bg-slate-800/80 border border-white/10 rounded-2xl text-xs space-y-1">
                  <p className="font-bold text-slate-200">
                    ℹ️ <strong className="text-emerald-400">Como funciona o reagendamento:</strong>
                  </p>
                  <p className="text-slate-400">
                    O treino será transferido para{' '}
                    <strong className="text-white">
                      {diasSemanaFull[rescheduleTargetDay]} (Semana {rescheduleTargetWeek + 1})
                    </strong>
                    {rescheduleTargetDate && ` no dia ${rescheduleTargetDate.split('-').reverse().join('/')}`}.
                    O treino que hoje ocupa essa vaga fará a troca para manter o equilíbrio da planilha.
                  </p>
                </div>
              </div>

              {/* Ações */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setReschedulingWorkout(null)}
                  className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReschedule}
                  disabled={
                    reschedulingWorkout.weekIndex === rescheduleTargetWeek &&
                    reschedulingWorkout.dayIndex === rescheduleTargetDay &&
                    (!rescheduleTargetDate ||
                      rescheduleTargetDate ===
                        resolveWorkoutDate(
                          fullPlan,
                          reschedulingWorkout.weekIndex,
                          reschedulingWorkout.dayIndex
                        ))
                  }
                  className="px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:pointer-events-none text-slate-950 font-black text-xs uppercase italic tracking-wider rounded-xl transition-all shadow-lg shadow-emerald-500/20"
                >
                  Confirmar Reagendamento
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {garminExportWeekIndex !== null && fullPlan && (
          <GarminWeekExportModal
            plan={fullPlan}
            weekIndex={garminExportWeekIndex}
            athleteName={activeAthlete?.name}
            athletePaces={athletePaces}
            isLight={theme === 'light'}
            onClose={() => setGarminExportWeekIndex(null)}
          />
        )}

        {/* Modal de Estruturação Detalhada de Treino */}
        {editingStructuredWorkout && fullPlan && (
          <StructuredWorkoutModal
            initialWorkout={fullPlan.weeks[editingStructuredWorkout.wIdx]?.workouts[editingStructuredWorkout.dIdx]?.structuredWorkout}
            workoutDescription={fullPlan.weeks[editingStructuredWorkout.wIdx]?.workouts[editingStructuredWorkout.dIdx]?.customDescription}
            workoutType={fullPlan.weeks[editingStructuredWorkout.wIdx]?.workouts[editingStructuredWorkout.dIdx]?.type}
            athletePaces={athletePaces}
            onSave={(newStructured) => {
              const fullDesc = newStructured.description || formatStructuredWorkoutFullDescription(newStructured);
              const wIdx = editingStructuredWorkout.wIdx;
              const dIdx = editingStructuredWorkout.dIdx;

              const newPlan = safeDeepClone(fullPlan);
              if (newPlan.weeks[wIdx] && newPlan.weeks[wIdx].workouts[dIdx]) {
                newPlan.weeks[wIdx].workouts[dIdx].structuredWorkout = newStructured;
                newPlan.weeks[wIdx].workouts[dIdx].customDescription = fullDesc;
                if (newStructured.totalDistanceEstimatedKm) {
                  newPlan.weeks[wIdx].workouts[dIdx].distance = newStructured.totalDistanceEstimatedKm;
                }
                
                // Recalcular volume total da semana
                const total = newPlan.weeks[wIdx].workouts.reduce((acc: number, curr: any) => acc + (Number(curr.distance) || 0), 0);
                newPlan.weeks[wIdx].totalVolume = total;

                setFullPlan(newPlan);
                if (activeAthlete) {
                  saveAthletePlan(activeAthlete.id, newPlan);
                }
              }
              setEditingStructuredWorkout(null);
            }}
            onClose={() => setEditingStructuredWorkout(null)}
          />
        )}
      </AnimatePresence>

      {/* Modal de Seleção e Troca Rápida de Atleta em Foco */}
      <AthleteSelectorModal 
        isOpen={showAthleteSelector} 
        onClose={() => setShowAthleteSelector(false)} 
        title="Trocar Atleta em Foco"
        subtitle="Escolha o aluno para analisar e periodizar sem sair desta tela"
      />
    </div>
  );
};

export default Periodization;
