import type { MenstrualPhase } from './utils/menstrualReadiness';

export type ExperienceLevel = 'Iniciante' | 'Intermediário' | 'Avançado' | 'Elite';
export type UserRole = 'coach' | 'athlete' | null;

export interface Assessment {
  id: string;
  date: string;
  type: '3k' | 'VO2_Lab' | 'TRF'; 
  resultValue: string; 
  calculatedVdot: number;
  vo2Max?: number;
  fcMax?: number; 
  fcThreshold?: number; 
  distanceKm?: number; 
  notes?: string;
}

export interface Exercise {
  id: string;
  name: string;
  sets: string;
  reps: string;
  load: string;
  description?: string;
  order: number;
}

export interface Workout {
  id: string;
  title: string;
  type: WorkoutType;
  description: string;
  durationMinutes: number;
  distanceKm: number;
  rpe: number;
  exercises?: Exercise[];
}

export interface TrainingPace {
  zone: 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5'; 
  name: string;
  description: string;
  minPace: string; 
  maxPace: string; 
  speedKmh: string; 
  heartRateRange?: string; 
}

export type ShoeCategory = 'daily' | 'speed' | 'race' | 'recovery' | 'trail';

export interface RunningShoe {
  id: string;
  name: string;
  brand: string;
  category: ShoeCategory;
  initialKm: number;
  maxKm: number;
  isDefault?: boolean;
  retired?: boolean;
  retiredAt?: string;
  notes?: string;
  color?: 'emerald' | 'amber' | 'sky' | 'violet' | 'rose';
  alertedLevel?: '80' | '100';
  createdAt: string;
}

export interface Athlete {
  organizationId?:string;
  raceResults?: import('./utils/raceResults').RaceResult[];
  profilePhoto?: string;
  id: string;
  name: string;
  age: number;
  birthDate?: string; 
  weight: number; 
  height: number; 
  experience: ExperienceLevel;
  email: string;
  phone?: string;
  metrics: {
    vo2Max?: number; 
    test3kTime?: string; 
    vdot: number;
    fcMax?: number;
    fcThreshold?: number;
    performanceScore?: number;
    fatigueScore?: number;
    readinessScore?: number;
    injuryRiskScore?: number;
    physicalCapabilities?: {
      aerobic: number;
      anaerobic: number;
      strength: number;
      speed: number;
      flexibility: number;
      endurance: number;
    };
    aiAnalysis?: string;
  };
  injuryHistory?: string;
  gender?: 'male' | 'female';
  trackMenstrual?: boolean;
  readiness?: 'ready' | 'fatigued' | 'recovering';
  lastReadiness?: {
    date: string;
    sleepScore: number;
    sleepHours?: number;
    bedTime?: string;
    wakeTime?: string;
    pse?: number;
    stressScore: number;
    sorenessScore: number;
    sorenessType?: 'doms' | 'symptom';
    sorenessRegions?: string[];
    sorenessLocation?: string;
    hydrationScore?: number;
    restingHeartRate?: number;
    hrvMs?: number;
    moodScore: number;
    menstrualPhase?: MenstrualPhase;
    menstrualSymptoms?: string[];
    menstrualIntensity?: 'mild' | 'moderate' | 'severe' | '';
    menstrualNotes?: string;
    readinessScore: number;
    energyLevel?: number;
    notes?: string;
  };
  readinessHistory?: {
    id: string;
    date: string;
    sleepScore: number;
    sleepHours?: number;
    bedTime?: string;
    wakeTime?: string;
    pse?: number;
    stressScore: number;
    sorenessScore: number;
    sorenessType?: 'doms' | 'symptom';
    sorenessRegions?: string[];
    sorenessLocation?: string;
    hydrationScore?: number;
    restingHeartRate?: number;
    hrvMs?: number;
    moodScore: number;
    menstrualPhase?: MenstrualPhase;
    menstrualSymptoms?: string[];
    menstrualIntensity?: 'mild' | 'moderate' | 'severe' | '';
    menstrualNotes?: string;
    readinessScore: number;
    energyLevel?: number;
    notes?: string;
  }[];
  customZones?: TrainingPace[]; 
  assessmentHistory: Assessment[];
  gamification?: GamificationData;
  shoes?: RunningShoe[];
  archivedPlans?: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    specificGoal: string;
    weeks: TrainingWeek[];
    archivedAt: string;
    cyclePlanning?: import('./utils/cyclePlanning').CyclePlanning;
  }[];
}

export interface GamificationData {
  xp: number;
  level: number;
  streak: number;
  longestStreak: number;
  totalWorkouts: number;
  lastWorkoutDate?: string;
  achievements: UserAchievement[];
  goals: UserGoal[];
}

export interface UserAchievement {
  id: string;
  type: string;
  name: string;
  description: string;
  icon: string;
  dateEarned: string;
}

export interface UserGoal {
  id: string;
  title: string;
  type: 'distance' | 'vo2' | 'frequency' | 'consistency';
  targetValue: number;
  currentValue: number;
  deadline: string;
  completed: boolean;
}

export type WorkoutType = 'Rodagem' | 'Regenerativo' | 'Longão' | 'Limiar' | 'Intervalado' | 'Maratona' | 'Descanso' | 'Fortalecimento' | 'Velocidade' | 'Natação' | 'Ciclismo' | 'Transição' | 'Prova';

export type StepType = 'warmup' | 'interval' | 'recovery' | 'cooldown' | 'steady';
export type StepTargetType = 'distance' | 'time' | 'lap_button';

export interface WorkoutStep {
  plannedIntensity?: import('./utils/cyclePlanning').PlannedIntensity;
  id: string;
  name: string; // Ex: "Aquecimento", "Tiro 1/5", "Recuperação 1/5", "Desaquecimento"
  type: StepType;
  targetType: StepTargetType;
  targetValue: number; // Metros (ex: 1000) se 'distance', Segundos (ex: 120) se 'time'
  targetPaceMin?: string; // Ex: "04:10"
  targetPaceMax?: string; // Ex: "04:20"
  notes?: string;
  repeatIndex?: number; // 1 a repeatTotal
  repeatTotal?: number; // Ex: 5
}

export interface StructuredWorkout {
  title?: string;
  description?: string;
  steps: WorkoutStep[];
  totalDistanceEstimatedKm?: number;
  totalDurationEstimatedSeconds?: number;
}

export interface TrainingWeek {
  calendarStartDate?: string;
  id: string;
  phase: 'Base' | 'Construção' | 'Pico' | 'Polimento';
  weekNumber: number;
  totalVolume: number;
  actualVolume?: number;
  isVisible?: boolean; 
  coachNotes?: string; 
    workouts: {
      plannedIntensity?: import('./utils/cyclePlanning').PlannedIntensity;
      plannedDurationMinutes?: number;
      objective?: string;
      capacity?: string;
      method?: string;
      day: string; 
      workoutId?: string;
      date?: string;
      type: WorkoutType; 
      customDescription?: string;
      distance?: number;
      actualDistance?: number;
      actualDuration?: string;
      durationMinutes?: number;
      avgHeartRate?: number;
      completed?: boolean;
      feedback?: string; 
      coachFeedback?: string;
      coachReaction?: string;
      coachFeedbackAt?: string;
      rpe?: number;
      shoeId?: string;
      shoeName?: string;
      exercises?: Exercise[];
      structuredWorkout?: StructuredWorkout;
      sleepScore?: number;
      stressScore?: number;
      sorenessScore?: number;
      moodScore?: number;
      menstrualPhase?: MenstrualPhase;
    menstrualSymptoms?: string[];
    menstrualIntensity?: 'mild' | 'moderate' | 'severe' | '';
    menstrualNotes?: string;
      readinessScore?: number;
      route?: TrainingWeek["workouts"][number]["gpsRoute"];
      gpsRoute?: {
        polyline?: string;
        points?: [number, number][]; // [lat, lng] array
        totalDistanceKm: number;
        totalDurationSeconds: number;
        durationSeconds?: number;
        avgPace: string; // "05:15" min/km
        maxSpeedKmh?: number;
        elevationGainMeters?: number;
        elevationLossMeters?: number;
        avgHeartRate?: number;
        maxHeartRate?: number;
        cadenceSource?: 'phone_accelerometer' | 'gpx';
        completion?: { rpe: number; observations: string };
        shoeId?: string;
        shoeName?: string;
        weather?: {
          condition?: 'sun' | 'cloudy' | 'rain' | 'wind';
          temperatureC?: number;
          humidityPct?: number;
          windKmh?: number;
          apparentTempC?: number;
          source?: 'auto_gps' | 'manual';
          fetchedAt?: string;
        };
        avgCadence?: number; // SPM
        maxCadence?: number;
        calories?: number; // kcal
        kmSplits?: {
          km: number;
          durationSeconds: number;
          splitTimeSeconds: number;
          pace: string;
          paceSeconds?: number;
          avgCadence?: number;
          avgHeartRate?: number;
          calories?: number;
          elevationGainMeters?: number;
        }[];
        telemetrySamples?: {
          distanceKm: number;
          durationSeconds: number;
          paceSeconds: number;
          paceFormatted: string;
          cadenceSpm: number | null;
          altitudeMeters?: number;
          calories: number;
          heartRate?: number;
        }[];
        source: 'live_gps' | 'gpx_file' | 'manual_or_indoor' | 'strava_sync';
        recordedAt: string;
        stravaActivityId?: number;
        stravaExportedId?: number;
        stravaExportedAt?: string;
        completedSteps?: {
          stepId: string;
          name: string;
          type: StepType;
          targetType: StepTargetType;
          targetValue: number;
          completedDistanceMeters: number;
          completedDurationSeconds: number;
          splitTimeSeconds?: number;
          avgPace: string;
          avgSpeedKmh?: number;
          avgHeartRate?: number;
          maxHeartRate?: number;
          avgCadence?: number;
          calories?: number;
        }[];
      };
    }[];
}

export type FreeRun = TrainingWeek["workouts"][number] & {
  id: string;
  startTime?: string;
  createdAt?: string;
  updatedAt?: string;
  stravaActivityId?: number;
  stravaExportedId?: number;
  stravaExportedAt?: string;
};

export interface StravaConnectionStatus {
  configured: boolean;
  connected: boolean;
  callbackUrl: string;
  callbackDomain: string;
  stravaAthlete?: {
    id: number;
    name: string;
    username?: string;
    profile?: string;
  };
  scopes?: string[];
  hasWriteScope?: boolean;
  lastSyncAt?: string;
}

export interface StravaActivitySummary {
  stravaActivityId: number;
  name: string;
  sportType: string;
  workoutTypeSuggestion: WorkoutType;
  date: string;
  startTime?: string;
  distanceKm: number;
  durationSeconds: number;
  avgPace: string;
  avgHeartRate?: number;
  maxHeartRate?: number;
  avgCadence?: number;
  elevationGainMeters?: number;
  calories?: number;
  polyline?: string;
  isIndoor?: boolean;
}

export interface AthletePlan {
  prescriptionMode?: 'ai' | 'cycle';
  raceDistance?: string;
  editorDraft?: boolean;
  cyclePlanning?: import('./utils/cyclePlanning').CyclePlanning;
  importDrafts?: import('./utils/planTranscription').PlanImportDraft[];
  priorPrescriptionReview?: import('./utils/prescriptionIntelligence').PrescriptionReview;
  prescriptionReview?: import('./utils/prescriptionIntelligence').PrescriptionReview;
  prescriptionReviewAcceptance?: import('./utils/prescriptionReviewAcceptance').PrescriptionReviewAcceptance;
  freeRuns?: FreeRun[];
  weeks: TrainingWeek[];
  raceStrategy?: string;
  motivationalMessage?: string;
  specificGoal?: string; 
  startDate?: string;
  endDate?: string;
  trainingDays?: number[];
  runningDaysOfWeek?: number[];
  gymDaysOfWeek?: number[];
  longRunDayOfWeek?: number;
  runningDaysCount?: number;
  gymDaysCount?: number;
}

export interface HistoryEntry {
  label: string;
  planned: number;
  completed: number;
}

export interface Subscription {
  id: string;
  userId: string;
  planType: 'mensal' | 'trimestral' | 'semestral' | 'anual';
  status: 'active' | 'expired';
  startDate: string;
  endDate: string;
}

export interface TrainingTemplate {
  id: string;
  name: string;
  description: string;
  workouts: TrainingWeek['workouts']; // Reutiliza a estrutura de treinos da semana
  category: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'success' | 'warning' | 'info' | 'critical';
  icon?: string;
  timestamp: string;
  read: boolean;
  link: string; // Rota para onde o usuário será levado
  category: 'workout' | 'plan' | 'payment' | 'chat' | 'system';
}
