import type {BillingAlert} from '../utils/billing';
import {billingRequest} from '../lib/billing';
import {accessRequest,type AccessAccount} from '../lib/access';
import type {MenstrualPhase} from '../utils/menstrualReadiness';

import React, { createContext, useContext, useState, ReactNode, useEffect, useCallback, useMemo, useRef } from 'react';
import { FreeRun, Athlete, Workout, HistoryEntry, TrainingWeek, UserRole, Assessment, AthletePlan, Subscription, TrainingTemplate, AppNotification, UserGoal, Exercise } from '../types';
import { getHrRangeString } from '../utils/calculations';
import { getActivityWeeks, activityDistance } from '../utils/trainingActivities';
import { safeDeepClone } from '../utils/helpers';
import { analyzeAthletePerformance } from '../services/performanceService';
import { updateGamificationData, countCompletedWorkouts, calculateAthleteGamification } from '../services/gamificationService';
import { clearInvalidAuthSession, clearStaleAuthStorage, isInvalidRefreshTokenError, safeGetSession, supabase } from '../lib/supabase';
import { sanitizeInput } from '../utils/sanitization';
import { getAppNow, getTodayDateString } from '../utils/time';
import { DEFAULT_WORKOUTS } from '../data/defaultWorkouts';
import { calculateShoeStats, getNewShoeWearAlert, getWorkoutShoeId } from '../utils/shoeUtils';
import { swapWorkoutsInPlan } from '../utils/planSchedule';
import { acceptPrescriptionReview, isPrescriptionReviewAccepted } from '../utils/prescriptionReviewAcceptance';
import { buildAuthoritativeCoachFeedbackUpdate, buildAuthoritativeFreeRunDeletion, buildAuthoritativeFreeRunPlan, buildAuthoritativeWorkoutPlanUpdate, buildAuthoritativeWorkoutUnlinkExecution } from '../utils/planWorkoutSave';
import { performAthleteDeletion } from '../utils/athleteDelete';
import { rescheduleWorkoutAsAthlete } from '../utils/athleteReschedule';
import { mergeAuthoritativeAthleteUpdate, type AthleteUpdateOptions } from '../utils/athleteArchive';
import {
  compactAthletePlansForCache,
  compactAthletesForCache,
  safeGetLocalStorage,
  safeRemoveLocalStorage,
  safeSetCacheJson,
  safeSetLocalStorage,
} from '../utils/safeStorage';

interface AppContextType {
// ... existing types ...
  userRole: UserRole;
  account:AccessAccount|null;
  canPeriodizeAI:boolean;
  refreshAccount:()=>Promise<void>;
  login: (username: string, password: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => void;
  
  athletes: Athlete[];
// ... existing types ...
  addAthlete: (athlete: Athlete) => Promise<void>;
  updateAthlete: (id: string, data: Partial<Athlete>, options?: AthleteUpdateOptions) => Promise<void>;
  updateAthleteReadiness: (id: string, readiness: Athlete['readiness']) => Promise<void>;
  deleteAthlete: (id: string) => Promise<void>;
  addNewAssessment: (athleteId: string, assessment: Assessment) => Promise<void>;
  updateAssessment: (athleteId: string, assessment: Assessment) => Promise<void>;
  deleteAssessment: (athleteId: string, assessmentId: string) => Promise<void>;
  
  workouts: Workout[];
  addWorkout: (workout: Workout) => Promise<void>;
  updateLibraryWorkout: (id: string, data: Partial<Workout>) => Promise<void>;
  deleteLibraryWorkout: (id: string) => Promise<void>;
  seedDefaultWorkouts: () => Promise<void>;
  
  selectedAthleteId: string | null;
  setSelectedAthleteId: (id: string | null) => void;
  
  athletePlans: Record<string, AthletePlan>;
  saveAthletePlan: (athleteId: string, plan: AthletePlan) => Promise<void>;
  saveFreeRun: (athleteId: string, run: FreeRun) => Promise<void>;
  deleteFreeRun: (athleteId: string, freeRunId: string) => Promise<void>;
  unlinkWorkoutExecution: (athleteId: string, weekIndex: number, dayIndex: number) => Promise<void>;
  clearAthletePlan: (athleteId: string) => Promise<void>;
  rescheduleWorkout: (
    athleteId: string,
    fromWeekIndex: number,
    fromDayIndex: number,
    toWeekIndex: number,
    toDayIndex: number,
    newDateStr?: string
  ) => Promise<AthletePlan>;
  updateWorkoutStatus: (
    athleteId: string, 
    weekIndex: number, 
    dayIndex: number, 
    completed: boolean, 
    feedback: string, 
    rpe?: number, 
    exercises?: Exercise[], 
    actualDistance?: number,
    sleepScore?: number,
    stressScore?: number,
    sorenessScore?: number,
    moodScore?: number,
    menstrualPhase?: MenstrualPhase,
    readinessScore?: number,
    gpsRoute?: any,
    structuredSteps?: any[],
    actualDuration?: string,
    avgHeartRate?: number,
    workoutType?: string,
    customDescription?: string,
    workoutDate?: string,
    shoeId?: string | null,
    weather?: import('../utils/workoutWeather').WorkoutWeather | null
  ) => Promise<void>;
  saveCoachWorkoutFeedback: (params: {
    athleteId: string;
    isFreeRun?: boolean;
    freeRunId?: string;
    weekIndex?: number;
    dayIndex?: number;
    coachFeedback: string;
    coachReaction?: string;
  }) => Promise<void>;
  
  getAthleteMetrics: (athleteId: string) => { 
    history: HistoryEntry[], 
    completionRate: number, 
    totalVolumeCompleted: number,
    totalVolumePlanned: number 
  };
  runAIAnalysis: (athleteId: string) => Promise<void>;
  isLoading: boolean;
  isCloudConnected: boolean;
  planLoadError: boolean;
  refreshData: () => Promise<void>;
  isFirebaseConfigured: boolean;
  
  subscription: Subscription | null;
  hasActiveSubscription: boolean;
  refreshSubscription: () => Promise<void>;

  templates: TrainingTemplate[];
  saveTemplate: (template: Omit<TrainingTemplate, 'id'>) => Promise<void>;
  deleteTemplate: (id: string) => Promise<void>;

  notifications: AppNotification[];
  billingAlerts: BillingAlert[];
  addNotification: (notification: Omit<AppNotification, 'id' | 'timestamp' | 'read'>) => void;
  markAsRead: (id: string) => void;
  removeNotification: (id: string) => void;
  addUserGoal: (athleteId: string, goal: Omit<UserGoal, 'id' | 'currentValue' | 'completed'>) => Promise<void>;

  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [userRole,setUserRole]=useState<UserRole>(null);
  const [account,setAccount]=useState<AccessAccount|null>(null);
  const accountRef=useRef<AccessAccount|null>(null);accountRef.current=account;
  const [selectedAthleteId,setSelectedAthleteId]=useState<string|null>(null);
  const [athletes,setAthletes]=useState<Athlete[]>([]);
  const [workouts,setWorkouts]=useState<Workout[]>(DEFAULT_WORKOUTS);
  const [athletePlans,setAthletePlans]=useState<Record<string,AthletePlan>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [planLoadError,setPlanLoadError]=useState(false);
  const [isCloudConnected, setIsCloudConnected] = useState(true);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [templates,setTemplates]=useState<TrainingTemplate[]>([]);
  const [notifications,setNotifications]=useState<AppNotification[]>([]);
  const [billingNotices,setBillingNotices]=useState<AppNotification[]>([]);
  const [billingAlerts,setBillingAlerts]=useState<BillingAlert[]>([]);
  const [theme, setThemeState] = useState<'dark' | 'light'>(() => {
    const saved = safeGetLocalStorage('proRun_theme');
    return (saved === 'light' || saved === 'dark') ? saved : 'dark';
  });

  const setTheme = useCallback((newTheme: 'dark' | 'light') => {
    setThemeState(newTheme);
    safeSetLocalStorage('proRun_theme', newTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState(prev => {
      const next = prev === 'dark' ? 'light' : 'dark';
      safeSetLocalStorage('proRun_theme', next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (theme === 'light') {
      document.documentElement.classList.add('light-mode');
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.remove('light-mode');
      document.documentElement.classList.add('dark');
    }
  }, [theme]);

  const logout = useCallback(async () => {
    // Guard: Only proceed if actually logged in to prevent infinite reload loops
    if (!safeGetLocalStorage('proRun_userRole') && !userRole && !accountRef.current) {
      return;
    }
    accountRef.current=null;setUserRole(null);setAccount(null);setAthletes([]);setAthletePlans({});
    setSelectedAthleteId(null);
    try {
      const { error } = await supabase.auth.signOut({ scope: 'global' });
      if (error) {
        await supabase.auth.signOut({ scope: 'local' });
      }
    } catch {
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch (e) {
        console.warn("supabase.auth.signOut failed:", e);
      }
    }
    try {
      clearStaleAuthStorage();
      const preservedTheme = safeGetLocalStorage('proRun_theme');
      localStorage.clear();
      if (preservedTheme === 'light' || preservedTheme === 'dark') {
        safeSetLocalStorage('proRun_theme', preservedTheme);
      }
    } catch (e) {
      console.warn("localStorage cleanup failed:", e);
    }

    // Clean redirection to the login view and reload the browser tab 
    // to cleanly sweep memory/context without lingering dark screen states.
    setTimeout(() => {
      window.location.hash = '#/login';
      window.location.reload();
    }, 100);
  }, [userRole]);

  const refreshAccount=async()=>{
    try{
      const {data}=await safeGetSession();
      if(!data.session){accountRef.current=null;setAccount(null);setUserRole(null);setAthletes([]);setAthletePlans({});setSelectedAthleteId(null);return;}
      const {account:verified}=await accessRequest('profile');
      const latest=(await safeGetSession()).data.session;
      if(latest?.user.id!==verified.user_id)return;
      accountRef.current=verified;
      const owner=safeGetLocalStorage('proRun_cache_owner');
      if(owner!==verified.user_id){
        try{
          Object.keys(localStorage).filter(k=>k.startsWith('proRun_')||k.startsWith('prorun_')).forEach(k=>safeRemoveLocalStorage(k));
        }catch{}
        setAthletes([]);setAthletePlans({});setWorkouts(DEFAULT_WORKOUTS);setTemplates([]);setNotifications([]);setSelectedAthleteId(null);
      }
      safeSetLocalStorage('proRun_cache_owner',verified.user_id);
      setAccount(verified);setUserRole(verified.role);
      if(verified.role==='athlete')setSelectedAthleteId(verified.athlete_id);
    }catch(error){
      if(isInvalidRefreshTokenError(error)){
        await clearInvalidAuthSession();
      }
      accountRef.current=null;setAccount(null);setUserRole(null);setAthletes([]);setAthletePlans({});setSelectedAthleteId(null);
    }finally{setIsLoading(false);}
  };
  useEffect(()=>{
    void refreshAccount();
    const {data}=supabase.auth.onAuthStateChange((event)=>{
      if(event==='SIGNED_OUT'){
        accountRef.current=null;setAccount(null);setUserRole(null);setAthletes([]);setAthletePlans({});setSelectedAthleteId(null);setIsLoading(false);
        return;
      }
      setTimeout(()=>void refreshAccount(),0);
    });
    return()=>data.subscription.unsubscribe();
  },[]);

  useEffect(() => {
    safeSetCacheJson('proRun_notifications', notifications);
  }, [notifications]);

  useEffect(()=>{
    setBillingNotices([]);setBillingAlerts([]);
    if(!account?.user_id)return;
    const owner=account.user_id;let alive=true,inFlight=false;
    const load=async()=>{if(inFlight)return;inFlight=true;try{const response=await billingRequest('reminders');if(alive&&accountRef.current?.user_id===owner){setBillingNotices(response.notices);setBillingAlerts(response.alerts);}}catch{/* Keep the last notices on a transient connection failure. */}finally{inFlight=false;}};
    void load();const timer=setInterval(()=>void load(),60000);window.addEventListener('focus',load);window.addEventListener('prorun-billing-changed',load);
    return()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',load);window.removeEventListener('prorun-billing-changed',load);};
  },[account?.user_id]);

  const addNotification = useCallback(async (notif: Omit<AppNotification, 'id' | 'timestamp' | 'read'>) => {
    const newNotif: AppNotification = {
      ...notif,
      id: crypto.randomUUID(),
      timestamp: getAppNow().toISOString(),
      read: false
    };
    setNotifications(prev => [newNotif, ...prev]);
    
    try {
      // Omit icon from DB insert payload to prevent "column icon of relation app_notifications does not exist"
      await supabase.from('app_notifications').insert({
        title: newNotif.title,
        message: newNotif.message,
        type: newNotif.type || null,
        category: newNotif.category || null,
        link: newNotif.link || null,
        timestamp: newNotif.timestamp
      });
    } catch (e) {
      console.warn("Could not sync notification to cloud", e);
    }
  }, []);

  const markAsRead = useCallback(async (id: string) => {
    if(id.startsWith('billing:')){setBillingNotices(prev=>prev.map(n=>n.id===id?{...n,read:true}:n));try{await billingRequest('notice-read',{noticeId:id.slice(8)});}catch{}return;}
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    try {
      await supabase.from('app_notifications').update({ read: true }).eq('id', id);
    } catch (e) {}
  }, []);

  const removeNotification = useCallback(async (id: string) => {
    if(id.startsWith('billing:')){setBillingNotices(prev=>prev.filter(n=>n.id!==id));try{await billingRequest('notice-dismiss',{noticeId:id.slice(8)});}catch{}return;}
    setNotifications(prev => prev.filter(n => n.id !== id));
    try {
      await supabase.from('app_notifications').delete().eq('id', id);
    } catch (e) {}
  }, []);

  const addUserGoal = async (athleteId: string, goalData: any) => {
    const athlete = athletes.find(a => a.id === athleteId);
    if (!athlete) return;

    const newGoal = {
      ...goalData,
      id: crypto.randomUUID(),
      currentValue: 0,
      completed: false
    };

    const updatedGamification = {
      ...(athlete.gamification || {
        xp: 0,
        level: 1,
        streak: 0,
        longestStreak: 0,
        totalWorkouts: 0,
        achievements: [],
        goals: []
      }),
      goals: [...(athlete.gamification?.goals || []), newGoal]
    };

    await updateAthlete(athleteId, { gamification: updatedGamification });
  };

  useEffect(() => {
    safeSetCacheJson('proRun_templates', templates);
  }, [templates]);

  const saveTemplate = async (templateData: Omit<TrainingTemplate, 'id'>) => {
    const newTemplate = { ...templateData, id: crypto.randomUUID() };
    setTemplates(prev => [...prev, newTemplate]);
  };

  const deleteTemplate = async (id: string) => {
    setTemplates(prev => prev.filter(t => t.id !== id));
  };

  const [billingAllowed,setBillingAllowed]=useState(true);
  const hasActiveSubscription = account?.platform_admin || billingAllowed;
  const refreshSubscription = async () => {
    if(!accountRef.current)return;
    const owner=accountRef.current.user_id;
    try {
      const data=await billingRequest('access');
      if(accountRef.current?.user_id===owner)setBillingAllowed(data.allowed===true);
    } catch { /* The access gate handles retry and never infers a successful payment. */ }
  };

  const runAIAnalysis = async (athleteId: string) => {
    if (!hasActiveSubscription) {
      addNotification({
        title: 'Assinatura Necessária',
        message: 'Esta funcionalidade requer uma assinatura ProRun Ativa.',
        type: 'warning',
        category: 'system',
        link: '/subscriptions'
      });
      return;
    }
    const athlete = athletes.find(a => a.id === athleteId);
    if (!athlete) return;
    
    const plan = athletePlans[athleteId] || null;
    const result = await analyzeAthletePerformance(athlete, plan);
    
    if (result) {
      const updatedAthlete = {
        ...athlete,
        metrics: {
          ...athlete.metrics,
          performanceScore: result.performanceScore,
          fatigueScore: result.fatigueScore,
          readinessScore: result.readinessScore,
          injuryRiskScore: result.injuryRiskScore,
          physicalCapabilities: result.physicalCapabilities,
          aiAnalysis: result.analysis
        }
      };
      
      await updateAthlete(athleteId, updatedAthlete);
    }
  };

  const fetchData = async () => {
    if(!account||account.must_change_password){setIsLoading(false);return;}
    const requestAccount=account.user_id;
    // Check cache first to avoid flickering
    const cachedAthletes = safeGetLocalStorage('proRun_cached_athletes');
    const cachedWorkouts = safeGetLocalStorage('proRun_cached_workouts');
    const cachedPlans = safeGetLocalStorage('proRun_cached_athletePlans');

    if (cachedAthletes) {
      try { setAthletes(JSON.parse(cachedAthletes)); } catch (e) {}
    }
    if (cachedWorkouts) {
      try { setWorkouts(JSON.parse(cachedWorkouts)); } catch (e) {}
    }
    if (cachedPlans) {
      try { setAthletePlans(JSON.parse(cachedPlans)); } catch (e) {}
    }
    
    setIsLoading(true);
    try {
      console.log("[Sync] Tentando sincronização de dados com Supabase...");
      
      const safeQuery = async (queryPromise: PromiseLike<any>) => {
        try {
          const res = await queryPromise;
          return res;
        } catch (err: any) {
          return { data: null, error: err };
        }
      };

      const [athletesRes, workoutsRes, plansRes, notifsRes] = await Promise.all([
        safeQuery(supabase.from('athletes').select('data,organization_id')),
        safeQuery(supabase.from('workouts_library').select('data')),
        safeQuery(supabase.from('athlete_plans').select('*')),
        safeQuery(supabase.from('app_notifications').select('*').order('timestamp', { ascending: false }).limit(20))
      ]);

      if(accountRef.current?.user_id!==requestAccount)return;
      if (athletesRes.error) {
        console.warn("[Sync] Informação: Nuvem inacessível para atletas. Usando armazenamento local.", athletesRes.error?.message || athletesRes.error);
      }
      if (workoutsRes.error) {
        console.warn("[Sync] Informação: Nuvem inacessível para biblioteca de treinos. Usando armazenamento local.", workoutsRes.error?.message || workoutsRes.error);
      }
      if (plansRes.error) {
        console.warn("[Sync] Informação: Nuvem inacessível para planos. Usando armazenamento local.", plansRes.error?.message || plansRes.error);
      }
      if (notifsRes.data) {
        setNotifications(notifsRes.data as any);
      }

      const hasError = !!(athletesRes.error || workoutsRes.error || plansRes.error);
      setIsCloudConnected(!hasError);
      setPlanLoadError(!!(plansRes.error||athletesRes.error));

      if (athletesRes.data && !athletesRes.error) {
        console.log(`[Sync] ${athletesRes.data.length} atletas sincronizados.`);
        const fetchedAthletes = athletesRes.data.map((row: any) => ({...row.data,organizationId:row.organization_id}));
        setAthletes(fetchedAthletes);
        safeSetCacheJson('proRun_cached_athletes', fetchedAthletes, compactAthletesForCache);
      }
      
      if (workoutsRes.data && !workoutsRes.error) {
        console.log(`[Sync] ${workoutsRes.data.length} treinos sincronizados.`);
        const fetchedWorkouts = workoutsRes.data.map((row: any) => row.data);
        setWorkouts(fetchedWorkouts);
        safeSetCacheJson('proRun_cached_workouts', fetchedWorkouts);
      }
      
      if (!plansRes.error && Array.isArray(plansRes.data)) {
        console.log(`[Sync] ${plansRes.data.length} planos sincronizados.`);
        const plans: Record<string, any> = {};
        plansRes.data.forEach((row: any) => {
          const athleteId = row.athlete_id || row.id;
          if (athleteId) {
            if (row.plan_data) {
              // Priority 1: Match hosted DB schema with nested plan_data JSONB column
              const pd = row.plan_data;
              const weeks = pd.weeks || [];
              const firstWeek = weeks[0];
              let startDate = pd.startDate || pd.start_date || null;
              let trainingDays = pd.trainingDays || pd.training_days || null;

              if (!startDate && firstWeek) {
                startDate = firstWeek.planStartDate || firstWeek.startDate || null;
              }
              if (!trainingDays && firstWeek) {
                trainingDays = firstWeek.planTrainingDays || firstWeek.trainingDays || null;
              }

              plans[athleteId] = {
                ...pd,
                freeRuns: pd.freeRuns || [],
                weeks: weeks,
                raceStrategy: pd.raceStrategy || pd.race_strategy || null,
                motivationalMessage: pd.motivationalMessage || pd.motivational_message || null,
                specificGoal: pd.specificGoal || pd.specific_goal || null,
                startDate: startDate,
                trainingDays: trainingDays
              };
            } else {
              // Priority 2: Fallback to single table columns
              const weeks = row.weeks || [];
              const firstWeek = weeks[0];
              let startDate = row.start_date || row.startDate || null;
              let trainingDays = row.training_days || row.trainingDays || null;

              if (!startDate && firstWeek) {
                startDate = firstWeek.planStartDate || firstWeek.startDate || null;
              }
              if (!trainingDays && firstWeek) {
                trainingDays = firstWeek.planTrainingDays || firstWeek.trainingDays || null;
              }

              plans[athleteId] = {
                weeks: weeks,
                raceStrategy: row.race_strategy || row.raceStrategy || null,
                motivationalMessage: row.motivational_message || row.motivationalMessage || null,
                specificGoal: row.specific_goal || row.specificGoal || null,
                startDate: startDate,
                trainingDays: trainingDays
              };
            }
          }
        });
        setAthletePlans(plans);
        safeSetCacheJson('proRun_cached_athletePlans', plans, compactAthletePlansForCache);

        // Auto-heal and reconcile athlete gamification (streaks, KM real, total workouts, level)
        setAthletes(prevAthletes => {
          let hasChanges = false;
          const reconciled = prevAthletes.map(ath => {
            const { updatedData } = calculateAthleteGamification(plans, ath.id, ath.gamification, ath.archivedPlans);
            if (JSON.stringify(updatedData) !== JSON.stringify(ath.gamification)) {
              hasChanges = true;
              return {
                ...ath,
                gamification: updatedData
              };
            }
            return ath;
          });
          if (hasChanges) {
            safeSetCacheJson('proRun_cached_athletes', reconciled, compactAthletesForCache);
          }
          return hasChanges ? reconciled : prevAthletes;
        });
      }
      
    } catch (err: any) {
      console.warn("[Sync] Operando em modo offline/local:", err?.message || err);
      setIsCloudConnected(false);
      setPlanLoadError(true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    refreshSubscription();
  }, [account?.user_id,account?.must_change_password]);

  useEffect(() => {
    if (userRole) {
      safeSetLocalStorage('proRun_userRole', userRole);
    } else {
      safeRemoveLocalStorage('proRun_userRole');
    }
  }, [userRole]);

  useEffect(() => {
    if (selectedAthleteId) {
      safeSetLocalStorage('proRun_selectedAthleteId', selectedAthleteId);
    } else {
      safeRemoveLocalStorage('proRun_selectedAthleteId');
    }
  }, [selectedAthleteId]);

  useEffect(() => {
    if (athletes && athletes.length > 0) {
      safeSetCacheJson('proRun_cached_athletes', athletes, compactAthletesForCache);
    }
  }, [athletes]);

  useEffect(() => {
    if (workouts && workouts.length > 0) {
      safeSetCacheJson('proRun_cached_workouts', workouts);
    }
  }, [workouts]);

  useEffect(() => {
    if (athletePlans && Object.keys(athletePlans).length > 0) {
      safeSetCacheJson('proRun_cached_athletePlans', athletePlans, compactAthletePlansForCache);
    }
  }, [athletePlans]);

  const login=async(username:string,password:string):Promise<{success:boolean;message?:string}>=>{
    try{
      const response=await accessRequest('login',{username,password});
      if(!response?.session?.access_token||!response?.session?.refresh_token){
        return {success:false,message:'Não foi possível iniciar a sessão.'};
      }
      const {error}=await supabase.auth.setSession({access_token:response.session.access_token,refresh_token:response.session.refresh_token});
      if(error)throw error;
      await refreshAccount();return {success:true};
    }catch(error:any){
      if(isInvalidRefreshTokenError(error)){
        await clearInvalidAuthSession();
        return {success:false,message:'Sua sessão expirou. Tente entrar novamente.'};
      }
      return {success:false,message:error.message||'Não foi possível entrar.'};
    }
  };
  const organizationRow=(row:any)=>({...row,organization_id:row.data?.organizationId||account?.organization_id});

  const addAthlete = async (athlete: Athlete) => {
    setAthletes(prev => [athlete, ...prev]);
    try {
      await supabase.from('athletes').upsert(organizationRow({ id: athlete.id, data: athlete }));
    } catch (err) {
      console.warn("Could not sync added athlete to cloud (stored locally):", err);
    }
  };
  
  const updateAthlete = async (id: string, data: Partial<Athlete>, options?: AthleteUpdateOptions) => {
    const protectsArchived =
      Object.prototype.hasOwnProperty.call(data, 'archivedPlans') ||
      Boolean(options?.removeArchivedPlanId);
    const mustThrow =
      protectsArchived ||
      Object.prototype.hasOwnProperty.call(data, 'readinessHistory') ||
      Object.prototype.hasOwnProperty.call(data, 'profilePhoto') ||
      Object.prototype.hasOwnProperty.call(data, 'raceResults');

    let optimisticAthlete: Athlete | undefined;
    setAthletes(prev =>
      prev.map(a => {
        if (a.id !== id) return a;
        optimisticAthlete = mergeAuthoritativeAthleteUpdate(a, data, options);
        return optimisticAthlete;
      })
    );

    const localFallback = optimisticAthlete || athletes.find(a => a.id === id);
    if (!localFallback) return;

    try {
      let baseAthlete: Athlete = localFallback;
      const { data: remoteRow, error: readError } = await supabase
        .from('athletes')
        .select('data,organization_id')
        .eq('id', id)
        .maybeSingle();

      if (readError) {
        throw readError;
      }
      if (remoteRow?.data) {
        baseAthlete = {
          ...(remoteRow.data as Athlete),
          organizationId: remoteRow.organization_id || (remoteRow.data as Athlete)?.organizationId,
        };
      }

      const authoritativeAthlete = mergeAuthoritativeAthleteUpdate(baseAthlete, data, options);
      const { error } = await supabase
        .from('athletes')
        .update({ data: authoritativeAthlete })
        .eq('id', id)
        .select('id')
        .single();
      if (error) throw error;

      setAthletes(prev => prev.map(a => (a.id === id ? authoritativeAthlete : a)));
    } catch (err) {
      console.warn("Could not sync updated athlete to cloud (stored locally):", err);
      if (mustThrow) throw err;
    }
  };

  const updateAthleteReadiness = async (id: string, readiness: Athlete['readiness']) => {
    const athlete = athletes.find(a => a.id === id);
    if (!athlete) return;

    await updateAthlete(id, { readiness });

    const statusMap = {
      ready: 'PRONTO ⚡',
      fatigued: 'FADIGADO 😴',
      recovering: 'EM RECUPERAÇÃO 🧘'
    };

    addNotification({
      title: 'Feedback de Prontidão',
      message: `${athlete.name} informou que está ${statusMap[readiness || 'ready']}.`,
      type: readiness === 'fatigued' ? 'warning' : 'info',
      link: '/dashboard',
      category: 'workout'
    });
  };

  const deleteAthlete = async (id: string) => {
    await performAthleteDeletion(id, {
      deleteViaRpc: async (targetId) => {
        const { error } = await supabase.rpc('prorun_delete_athlete', { p_athlete_id: targetId });
        if (error) throw error;
      },
      deletePlanByAthleteId: async (targetId) =>
        await supabase.from('athlete_plans').delete().eq('athlete_id', targetId),
      deletePlanById: async (targetId) =>
        await supabase.from('athlete_plans').delete().eq('id', targetId),
      deleteCycleReportsByAthleteId: async (targetId) =>
        await supabase.from('cycle_reports').delete().eq('athlete_id', targetId),
      deleteSubscriptionsByAthleteId: async (targetId) =>
        await supabase.from('subscriptions').delete().eq('athlete_id', targetId),
      deleteAthleteRow: async (targetId) =>
        await supabase.from('athletes').delete().eq('id', targetId).select('id'),
      deleteViaEdgeFunction: async (targetId) => {
        await accessRequest('delete_athlete', { athleteId: targetId });
      },
    });

    setAthletes(prev => {
      const next = prev.filter(a => a.id !== id);
      if (next.length > 0) {
        safeSetCacheJson('proRun_cached_athletes', next, compactAthletesForCache);
      } else {
        safeRemoveLocalStorage('proRun_cached_athletes');
      }
      return next;
    });

    setAthletePlans(prev => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      if (Object.keys(next).length > 0) {
        safeSetCacheJson('proRun_cached_athletePlans', next, compactAthletePlansForCache);
      } else {
        safeRemoveLocalStorage('proRun_cached_athletePlans');
      }
      return next;
    });

    if (selectedAthleteId === id) {
      setSelectedAthleteId(null);
    }
  };

  const addNewAssessment = async (athleteId: string, assessment: Assessment) => {
    const athlete = athletes.find(a => a.id === athleteId);
    if (!athlete) return;
    const newHistory = [assessment, ...(athlete.assessmentHistory || [])];
    const newFcMax = assessment.fcMax || athlete.metrics.fcMax;
    const newFcThreshold = assessment.fcThreshold || athlete.metrics.fcThreshold;
    const updatedMetrics = { ...athlete.metrics, vdot: assessment.calculatedVdot, fcMax: newFcMax, fcThreshold: newFcThreshold };
    let updatedCustomZones = athlete.customZones;
    if (updatedCustomZones && updatedCustomZones.length > 0) {
      updatedCustomZones = updatedCustomZones.map(zone => ({ ...zone, heartRateRange: getHrRangeString(zone.zone, newFcThreshold, newFcMax) }));
    }
    await updateAthlete(athleteId, {
      assessmentHistory: newHistory,
      metrics: updatedMetrics,
      customZones: updatedCustomZones,
    });
  };

  const updateAssessment = async (athleteId: string, updatedAssessment: Assessment) => {
    const athlete = athletes.find(a => a.id === athleteId);
    if (!athlete) return;
    const newHistory = (athlete.assessmentHistory || []).map(ass => ass.id === updatedAssessment.id ? updatedAssessment : ass);
    const isMostRecent = athlete.assessmentHistory?.[0]?.id === updatedAssessment.id;
    const patch: Partial<Athlete> = { assessmentHistory: newHistory };
    if (isMostRecent) {
      const newFcMax = updatedAssessment.fcMax || athlete.metrics.fcMax;
      const newFcThreshold = updatedAssessment.fcThreshold || athlete.metrics.fcThreshold;
      patch.metrics = { ...athlete.metrics, vdot: updatedAssessment.calculatedVdot, fcMax: newFcMax, fcThreshold: newFcThreshold };
      if (athlete.customZones && athlete.customZones.length > 0) {
        patch.customZones = athlete.customZones.map(zone => ({ ...zone, heartRateRange: getHrRangeString(zone.zone, newFcThreshold, newFcMax) }));
      }
    }
    await updateAthlete(athleteId, patch);
  };

  const deleteAssessment = async (athleteId: string, assessmentId: string) => {
    const athlete = athletes.find(a => a.id === athleteId);
    if (!athlete) return;
    const newHistory = (athlete.assessmentHistory || []).filter(ass => ass.id !== assessmentId);
    await updateAthlete(athleteId, { assessmentHistory: newHistory });
  };

  const addWorkout = async (workout: Workout) => {
    setWorkouts(prev => [workout, ...prev]);
    try {
      await supabase.from('workouts_library').upsert(organizationRow({ id: workout.id, data: workout }));
    } catch (err) {
      console.warn("Could not sync workout to cloud (stored locally):", err);
    }
  };

  const updateLibraryWorkout = async (id: string, data: Partial<Workout>) => {
    const updatedWorkouts = workouts.map(w => w.id === id ? { ...w, ...data } : w);
    setWorkouts(updatedWorkouts);
    const workout = updatedWorkouts.find(w => w.id === id);
    if (workout) {
      try {
        await supabase.from('workouts_library').upsert(organizationRow({ id: workout.id, data: workout }));
      } catch (err) {
        console.warn("Could not sync workout update to cloud (stored locally):", err);
      }
    }
  };

  const deleteLibraryWorkout = async (id: string) => {
    setWorkouts(prev => prev.filter(w => w.id !== id));
    try {
      await supabase.from('workouts_library').delete().eq('id', id);
    } catch (err) {
      console.warn("Could not sync workout deletion to cloud (removed locally):", err);
    }
  };

  const seedDefaultWorkouts = async () => {
    setWorkouts(prev => {
      const existingIds = new Set(prev.map(w => w.id));
      const newItems = DEFAULT_WORKOUTS.filter(w => !existingIds.has(w.id));
      const combined = [...prev, ...newItems];
      const result = combined.length > 0 ? combined : DEFAULT_WORKOUTS;
      safeSetCacheJson('proRun_cached_workouts', result);
      return result;
    });

    try {
      for (const w of DEFAULT_WORKOUTS) {
        await supabase.from('workouts_library').upsert(organizationRow({ id: w.id, data: w }));
      }
    } catch (err) {
      console.warn("Could not sync default workouts to cloud (stored locally):", err);
    }
  };

  const saveAthletePlan = async (athleteId: string, plan: AthletePlan) => {
    // Recalculate planned totalVolume and actualVolume for all weeks
    const weeksWithMetadata = (plan.weeks || []).map((w: any, index: number) => {
      const plannedTotal = (w.workouts || []).reduce(
        (acc: number, curr: any) => acc + (Number(curr.distance) || 0),
        0
      );
      const realTotal = (w.workouts || []).reduce(
        (acc: number, curr: any) => {
          if (curr.completed) {
            const d = curr.actualDistance !== undefined && curr.actualDistance !== null && curr.actualDistance !== ''
              ? Number(String(curr.actualDistance).replace(',', '.'))
              : (Number(curr.distance) || 0);
            return acc + (isNaN(d) ? 0 : d);
          }
          return acc;
        },
        0
      );
      const weekObj = {
        ...w,
        totalVolume: Math.round(plannedTotal * 10) / 10,
        actualVolume: Math.round(realTotal * 10) / 10
      };
      if (index === 0) {
        return {
          ...weekObj,
          planStartDate: plan.startDate,
          planTrainingDays: plan.trainingDays
        };
      }
      return weekObj;
    });

    const planWithMetadata = {
      ...plan,
      freeRuns: plan.freeRuns || athletePlans[athleteId]?.freeRuns || [],
      importDrafts:plan.importDrafts??athletePlans[athleteId]?.importDrafts??[],
      weeks: weeksWithMetadata
    };

    // Publish only after the primary-schema write is acknowledged and returned.
    const {data:saved,error}=await supabase.from('athlete_plans').upsert({
      athlete_id:athleteId,plan_data:planWithMetadata
    }).select('athlete_id').single();
    if(error||!saved)throw error||new Error('O servidor não confirmou o salvamento do ciclo.');
    setAthletePlans(prev=>({...prev,[athleteId]:planWithMetadata}));
    const athlete=athletes.find(a=>a.id===athleteId);
    if(athlete){
      const {updatedData}=calculateAthleteGamification({...athletePlans,[athleteId]:planWithMetadata},athleteId,athlete.gamification,athlete.archivedPlans);
      await updateAthlete(athleteId,{gamification:updatedData});
    }
  };

  const saveFreeRun = async (athleteId: string, run: FreeRun) => {
    const { data: sessionData } = await safeGetSession();
    if (!sessionData.session) {
      throw new Error('Sua sessão expirou. Entre novamente para salvar seu treino.');
    }

    // Read the current cloud plan so a free run never replaces a newer prescription.
    const { data, error: readError } = await supabase.from('athlete_plans')
      .select('plan_data').eq('athlete_id', athleteId).maybeSingle();
    if (readError) throw readError;

    const { planForDb, planForUi } = buildAuthoritativeFreeRunPlan({
      dbPlan: data?.plan_data,
      fallbackPlan: athletePlans[athleteId],
      run,
    });

    const { data: savedRow, error } = await supabase.from('athlete_plans').upsert({
      athlete_id: athleteId, plan_data: planForDb
    }, { onConflict: 'athlete_id' }).select('athlete_id').single();
    if (error || !savedRow) throw error || new Error('O servidor não confirmou o salvamento da corrida livre.');
    setAthletePlans(prev => ({ ...prev, [athleteId]: planForUi }));
    const athlete = athletes.find(item => item.id === athleteId);
    if (athlete) {
      const { updatedData } = calculateAthleteGamification({...athletePlans, [athleteId]: planForUi}, athleteId, athlete.gamification, athlete.archivedPlans);
      const athletePatch: Partial<Athlete> = { gamification: updatedData };
      if (run.shoeId && athlete.shoes && athlete.shoes.length > 0) {
        const targetShoe = athlete.shoes.find(s => s.id === run.shoeId);
        if (targetShoe) {
          const stats = calculateShoeStats(targetShoe, planForUi, athlete.archivedPlans);
          const alertInfo = getNewShoeWearAlert(targetShoe, stats);
          if (alertInfo) {
            athletePatch.shoes = athlete.shoes.map(s => s.id === targetShoe.id ? { ...s, alertedLevel: alertInfo.level } : s);
            addNotification({
              title: alertInfo.title,
              message: alertInfo.message,
              type: alertInfo.type,
              icon: '👟',
              category: 'workout',
              link: '/athlete-portal'
            } as any);
          }
        }
      }
      await updateAthlete(athleteId, athletePatch);
    }
  };

  const deleteFreeRun = async (athleteId: string, freeRunId: string) => {
    const { data: sessionData } = await safeGetSession();
    if (!sessionData.session) {
      throw new Error('Sua sessão expirou. Entre novamente para excluir este treino.');
    }

    const { data, error: readError } = await supabase.from('athlete_plans')
      .select('plan_data').eq('athlete_id', athleteId).maybeSingle();
    if (readError) throw readError;

    const { planForDb, planForUi, removed } = buildAuthoritativeFreeRunDeletion({
      dbPlan: data?.plan_data,
      fallbackPlan: athletePlans[athleteId],
      freeRunId,
    });

    if (!removed && data?.plan_data) {
      setAthletePlans(prev => ({ ...prev, [athleteId]: planForUi }));
      return;
    }

    const { data: savedRow, error } = await supabase.from('athlete_plans').upsert({
      athlete_id: athleteId, plan_data: planForDb
    }, { onConflict: 'athlete_id' }).select('athlete_id').single();
    if (error || !savedRow) throw error || new Error('O servidor não confirmou a exclusão do treino livre.');

    setAthletePlans(prev => ({ ...prev, [athleteId]: planForUi }));
    const athlete = athletes.find(item => item.id === athleteId);
    if (athlete) {
      const { updatedData } = calculateAthleteGamification(
        { ...athletePlans, [athleteId]: planForUi },
        athleteId,
        athlete.gamification,
        athlete.archivedPlans
      );
      await updateAthlete(athleteId, { gamification: updatedData });
    }
  };

  const unlinkWorkoutExecution = async (athleteId: string, weekIndex: number, dayIndex: number) => {
    const { data: sessionData } = await safeGetSession();
    if (!sessionData.session) {
      throw new Error('Sua sessão expirou. Entre novamente para desvincular este treino.');
    }

    const { data: cloudRow, error: readError } = await supabase
      .from('athlete_plans')
      .select('plan_data')
      .eq('athlete_id', athleteId)
      .maybeSingle();
    if (readError) throw readError;

    const { planForDb, planForUi } = buildAuthoritativeWorkoutUnlinkExecution({
      dbPlan: cloudRow?.plan_data,
      fallbackPlan: athletePlans[athleteId],
      weekIndex,
      dayIndex,
    });

    const { data: savedRow, error } = await supabase.from('athlete_plans').upsert({
      athlete_id: athleteId,
      plan_data: planForDb,
    }, { onConflict: 'athlete_id' }).select('athlete_id').single();
    if (error || !savedRow) throw error || new Error('O servidor não confirmou a desvinculação do treino.');

    setAthletePlans(prev => ({ ...prev, [athleteId]: planForUi }));
    const athlete = athletes.find(item => item.id === athleteId);
    if (athlete) {
      const { updatedData } = calculateAthleteGamification(
        { ...athletePlans, [athleteId]: planForUi },
        athleteId,
        athlete.gamification,
        athlete.archivedPlans
      );
      await updateAthlete(athleteId, { gamification: updatedData });
    }
  };

  const clearAthletePlan = async (athleteId: string) => {
    await saveAthletePlan(athleteId,{weeks:[],freeRuns:athletePlans[athleteId]?.freeRuns||[],importDrafts:athletePlans[athleteId]?.importDrafts||[]});
  };

  const rescheduleWorkout = async (
    athleteId: string,
    fromWeekIndex: number,
    fromDayIndex: number,
    toWeekIndex: number,
    toDayIndex: number,
    newDateStr?: string
  ): Promise<AthletePlan> => {
    const currentPlan = athletePlans[athleteId];
    if (!currentPlan || !currentPlan.weeks) throw new Error("Plano inexistente.");

    if (userRole === 'athlete') {
      const { data: sessionData } = await safeGetSession();
      if (!sessionData.session) {
        throw new Error('Sua sessão expirou. Entre novamente para reagendar seu treino.');
      }

      const updatedPlan = await rescheduleWorkoutAsAthlete({
        rpc: (fn, args) => supabase.rpc(fn, args),
        fromWeekIndex,
        fromDayIndex,
        toWeekIndex,
        toDayIndex,
        newDateStr,
      });

      setAthletePlans(prev => ({ ...prev, [athleteId]: updatedPlan }));
      return updatedPlan;
    }

    const wasAccepted = isPrescriptionReviewAccepted(currentPlan, athleteId);
    let newPlan = swapWorkoutsInPlan(
      currentPlan,
      fromWeekIndex,
      fromDayIndex,
      toWeekIndex,
      toDayIndex,
      newDateStr
    );

    if (currentPlan.prescriptionReview && (wasAccepted || currentPlan.prescriptionReviewAcceptance)) {
      newPlan = acceptPrescriptionReview(newPlan, athleteId);
    }

    await saveAthletePlan(athleteId, newPlan);
    return newPlan;
  };

  const updateWorkoutStatus = async (
    athleteId: string, 
    weekIndex: number, 
    dayIndex: number, 
    completed: boolean, 
    feedback: string, 
    rpe?: number, 
    exercises?: Exercise[], 
    actualDistance?: number,
    sleepScore?: number,
    stressScore?: number,
    sorenessScore?: number,
    moodScore?: number,
    menstrualPhase?: MenstrualPhase,
    readinessScore?: number,
    gpsRoute?: any,
    structuredSteps?: any[],
    actualDuration?: string,
    avgHeartRate?: number,
    workoutType?: string,
    customDescription?: string,
    workoutDate?: string,
    shoeId?: string | null,
    weather?: import('../utils/workoutWeather').WorkoutWeather | null
  ) => {
    const { data: sessionData } = await safeGetSession();
    if (!sessionData.session) {
      throw new Error('Sua sessão expirou. Entre novamente para salvar seu treino.');
    }

    const sFeedback = sanitizeInput(feedback);
    const { data: cloudRow, error: readError } = await supabase
      .from('athlete_plans')
      .select('plan_data')
      .eq('athlete_id', athleteId)
      .maybeSingle();
    if (readError) throw readError;

    const athlete = athletes.find(a => a.id === athleteId);
    const isCoach = userRole === 'coach';

    const { planForDb, planForUi, updatedWorkout } = buildAuthoritativeWorkoutPlanUpdate({
      dbPlan: cloudRow?.plan_data,
      fallbackPlan: athletePlans[athleteId],
      weekIndex,
      dayIndex,
      isCoach,
      shoes: athlete?.shoes,
      patch: {
        completed,
        feedback: sFeedback || '',
        rpe,
        exercises,
        actualDistance,
        sleepScore,
        stressScore,
        sorenessScore,
        moodScore,
        menstrualPhase,
        readinessScore,
        gpsRoute,
        structuredSteps,
        actualDuration,
        avgHeartRate,
        workoutType,
        customDescription,
        workoutDate,
        shoeId,
        weather,
      },
    });

    const { data: savedRow, error: workoutSaveError } = await supabase.from('athlete_plans').upsert({
      athlete_id: athleteId, plan_data: planForDb
    }, { onConflict: 'athlete_id' }).select('athlete_id').single();
    if (workoutSaveError || !savedRow) {
      throw workoutSaveError || new Error('O servidor não confirmou o salvamento do treino.');
    }

    setAthletePlans(prev => ({
      ...prev,
      [athleteId]: planForUi
    }));

    // Gamification Integration (handles new completion, edits, or unmarking without inflating counts)
    if (athlete) {
      const simulatedPlans = {
        ...athletePlans,
        [athleteId]: planForUi
      };

      const { updatedData, newAchievements } = calculateAthleteGamification(
        simulatedPlans,
        athleteId,
        athlete.gamification,
        athlete.archivedPlans
      );
      
      const updateData: Partial<Athlete> = { gamification: updatedData };

      const effectiveShoeId = shoeId !== undefined ? (shoeId || undefined) : getWorkoutShoeId(updatedWorkout);
      if (completed && effectiveShoeId && athlete.shoes && athlete.shoes.length > 0) {
        const targetShoe = athlete.shoes.find(s => s.id === effectiveShoeId);
        if (targetShoe) {
          const stats = calculateShoeStats(targetShoe, planForUi, athlete.archivedPlans);
          const alertInfo = getNewShoeWearAlert(targetShoe, stats);
          if (alertInfo) {
            updateData.shoes = athlete.shoes.map(s => s.id === targetShoe.id ? { ...s, alertedLevel: alertInfo.level } : s);
            addNotification({
              title: alertInfo.title,
              message: alertInfo.message,
              type: alertInfo.type,
              icon: '👟',
              category: 'workout',
              link: '/athlete-portal'
            } as any);
          }
        }
      }
      
      if (readinessScore !== undefined && readinessScore !== null && !isNaN(readinessScore)) {
        const clampedScore = Math.min(100, Math.max(0, Math.round(readinessScore)));
        const todayStr = getTodayDateString();
        const existingHistory = athlete.readinessHistory ? [...athlete.readinessHistory] : [];
        const existingIdx = existingHistory.findIndex(h => h.date === todayStr);
        const readinessEntry = {
          id: existingIdx >= 0 ? existingHistory[existingIdx].id : Math.random().toString(36).substring(2, 9),
          date: todayStr,
          sleepScore: sleepScore !== undefined ? sleepScore : 8,
          stressScore: stressScore !== undefined ? stressScore : 2,
          sorenessScore: sorenessScore !== undefined ? sorenessScore : 2,
          moodScore: moodScore !== undefined ? moodScore : 8,
          menstrualPhase: existingIdx>=0 ? existingHistory[existingIdx].menstrualPhase : menstrualPhase || 'none',
          readinessScore: clampedScore,
          energyLevel: clampedScore
        };

        if (existingIdx >= 0) {
          existingHistory[existingIdx] = { ...existingHistory[existingIdx], ...readinessEntry };
        } else {
          existingHistory.push(readinessEntry);
        }
        existingHistory.sort((a, b) => b.date.localeCompare(a.date));

        updateData.readinessHistory = existingHistory;
        updateData.lastReadiness = existingHistory[0];
        
        // Also set the simple backward compatible readiness field for dashboard filters
        if (clampedScore >= 70) {
          updateData.readiness = 'ready';
        } else if (clampedScore >= 40) {
          updateData.readiness = 'recovering';
        } else {
          updateData.readiness = 'fatigued';
        }
      }
      
      // Update athlete state with new gamification and readiness data
      await updateAthlete(athleteId, updateData);
      
      // Notify new achievements only if newly earned
      if (newAchievements && newAchievements.length > 0) {
        newAchievements.forEach(achievement => {
          addNotification({
            title: `Nova Conquista: ${achievement.name}`,
            message: achievement.description,
            type: 'success',
            icon: achievement.icon,
            category: 'system',
            link: '/athlete-portal'
          } as any);
        });
      }
    }
  };

  const saveCoachWorkoutFeedback: AppContextType['saveCoachWorkoutFeedback'] = async ({
    athleteId,
    isFreeRun,
    freeRunId,
    weekIndex,
    dayIndex,
    coachFeedback,
    coachReaction,
  }) => {
    if (userRole !== 'coach') {
      throw new Error('Apenas o treinador pode enviar comentários técnicos no treino.');
    }
    const { data: sessionData } = await safeGetSession();
    if (!sessionData.session) {
      throw new Error('Sua sessão expirou. Entre novamente para salvar o comentário.');
    }

    const cleanFeedback = sanitizeInput(coachFeedback) || '';
    const cleanReaction = sanitizeInput(coachReaction || '') || '';

    const { data: cloudRow, error: readError } = await supabase
      .from('athlete_plans')
      .select('plan_data')
      .eq('athlete_id', athleteId)
      .maybeSingle();
    if (readError) throw readError;

    const { planForDb, planForUi } = buildAuthoritativeCoachFeedbackUpdate({
      dbPlan: cloudRow?.plan_data,
      fallbackPlan: athletePlans[athleteId],
      isFreeRun,
      freeRunId,
      weekIndex,
      dayIndex,
      coachFeedback: cleanFeedback,
      coachReaction: cleanReaction,
      coachFeedbackAt: getAppNow().toISOString(),
    });

    const { data: savedRow, error: saveError } = await supabase
      .from('athlete_plans')
      .upsert({ athlete_id: athleteId, plan_data: planForDb }, { onConflict: 'athlete_id' })
      .select('athlete_id')
      .single();

    if (saveError || !savedRow) {
      throw saveError || new Error('O servidor não confirmou o envio do comentário.');
    }

    setAthletePlans(prev => ({ ...prev, [athleteId]: planForUi }));
    addNotification({
      title: 'Feedback enviado ao aluno',
      message: cleanFeedback ? cleanFeedback.slice(0, 90) : `Reação ${cleanReaction} registrada no treino.`,
      type: 'success',
      icon: cleanReaction || '💬',
      category: 'workout',
      link: '/athlete-portal',
    } as any);
  };

  const getAthleteMetrics = useCallback((athleteId: string) => {
    const plan = athletePlans[athleteId];
    const allWeeks = getActivityWeeks(plan, true, true);
    const visibleWeeks = allWeeks.filter(w => w.isVisible === true);
    let totalWorkouts = 0;
    let completedWorkouts = 0;
    let totalVolumePlanned = 0;
    let totalVolumeCompleted = 0;
    const history: HistoryEntry[] = visibleWeeks.map(week => {
      let weekPlanned = 0;
      let weekCompleted = 0;
      (week.workouts || []).forEach(w => {
        if (w.distance) {
          weekPlanned += w.distance;
        }
        if (w.completed) {
          weekCompleted += activityDistance(w);
        }
        if (w.type !== 'Descanso') {
          totalWorkouts++;
          if (w.completed) completedWorkouts++;
        }
      });
      totalVolumePlanned += weekPlanned;
      totalVolumeCompleted += weekCompleted;
      return { label: `Sem ${week.weekNumber}`, planned: weekPlanned, completed: weekCompleted };
    });
    const completionRate = totalWorkouts === 0 ? 0 : Math.round((completedWorkouts / totalWorkouts) * 100);
    return { history, completionRate, totalVolumePlanned, totalVolumeCompleted };
  }, [athletePlans]);

  return (
    <AppContext.Provider value={{
      userRole, account,canPeriodizeAI:account?.platform_admin===true,refreshAccount,login,logout,
      athletes, addAthlete, updateAthlete, updateAthleteReadiness, deleteAthlete, 
      addNewAssessment, updateAssessment, deleteAssessment,
      workouts, addWorkout, updateLibraryWorkout, deleteLibraryWorkout, seedDefaultWorkouts,
      selectedAthleteId, setSelectedAthleteId,
      athletePlans, saveAthletePlan, saveFreeRun, deleteFreeRun, unlinkWorkoutExecution, clearAthletePlan, rescheduleWorkout, updateWorkoutStatus, saveCoachWorkoutFeedback,
      getAthleteMetrics, runAIAnalysis, isLoading, isCloudConnected, planLoadError, refreshData:fetchData,
      isFirebaseConfigured: true, 
      subscription, hasActiveSubscription, refreshSubscription,
      templates, saveTemplate, deleteTemplate,
      notifications: [...billingNotices,...notifications].sort((a,b)=>b.timestamp.localeCompare(a.timestamp)), billingAlerts, addNotification, markAsRead, removeNotification,
      addUserGoal,
      theme, setTheme, toggleTheme
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used within AppProvider");
  return context;
};

