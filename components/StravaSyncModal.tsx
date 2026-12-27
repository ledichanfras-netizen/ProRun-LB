import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  Link2,
  Loader2,
  RefreshCw,
  Unlink,
  Watch,
  X,
} from 'lucide-react';
import type { Athlete, AthletePlan, FreeRun, StravaActivitySummary, StravaConnectionStatus } from '../types';
import {
  disconnectStrava,
  exportWorkoutToStrava,
  fetchStravaActivities,
  getStravaAuthUrl,
  getStravaStatus,
  importStravaActivityDetail,
} from '../services/stravaService';
import { formatDistance } from '../utils/formatDistance';
import { decodePolyline, formatDuration, hasRecordedGpsRoute, parseGpxFile } from '../utils/gpsUtils';
import { getWorkoutDateString } from '../utils/time';
import { activityDistance } from '../utils/trainingActivities';
import {
  buildGpxDocument,
  buildTcxDocument,
  downloadWorkoutFile,
  extractGpxMetadata,
  inferWorkoutTypeFromStrava,
  parseDurationTextToSeconds,
  parseTcxWorkout,
} from '../utils/workoutExport';
import {
  areModalitiesCompatible,
  formatModalityPace,
  getFreeWorkoutButtonLabel,
  getModalityLabel,
  resolveSportModality,
} from '../utils/sportModality';
import { extractFirstCoordinate, fetchWorkoutWeather } from '../utils/workoutWeather';

async function attachAutoWeather(routeData: any, date?: string, startTime?: string) {
  if (!routeData || typeof routeData !== 'object' || routeData.weather) return routeData;
  try {
    let coord = extractFirstCoordinate(routeData);
    if (!coord && typeof routeData.polyline === 'string' && routeData.polyline.trim()) {
      const decoded = decodePolyline(routeData.polyline);
      if (decoded.length > 0) coord = decoded[0];
    }
    if (!coord) return routeData;
    const weather = await fetchWorkoutWeather({
      lat: coord[0],
      lng: coord[1],
      date,
      time: startTime,
      recordedAt: routeData.recordedAt,
      timeoutMs: 2500,
    });
    return weather ? { ...routeData, weather } : routeData;
  } catch {
    return routeData;
  }
}

interface StravaSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  athlete: Athlete;
  plan?: AthletePlan;
  isLight: boolean;
  onImportAsFreeRun: (run: FreeRun) => Promise<void>;
  onImportIntoScheduledWorkout: (params: {
    weekIndex: number;
    dayIndex: number;
    distanceKm: number;
    durationStr: string;
    avgHeartRate?: number;
    feedback: string;
    gpsRoute: any;
  }) => Promise<void>;
  onMarkExportedFreeRun: (run: FreeRun) => Promise<void>;
  onMarkExportedPlannedWorkout: (params: {
    weekIndex: number;
    dayIndex: number;
    workout: any;
    stravaExportedId: number;
    stravaExportedAt: string;
  }) => Promise<void>;
  onNotify?: (title: string, message: string, type?: 'success' | 'warning' | 'info') => void;
}

interface ExportableWorkoutItem {
  key: string;
  isFreeRun: boolean;
  freeRun?: FreeRun;
  weekIndex?: number;
  dayIndex?: number;
  rawWorkout?: any;
  title: string;
  workoutType: string;
  date: string;
  startTime?: string;
  distanceKm: number;
  durationSeconds: number;
  avgHeartRate?: number;
  calories?: number;
  feedback?: string;
  route?: any;
  hasGpsPoints: boolean;
  stravaExportedId?: number;
  stravaActivityId?: number;
}

export const StravaSyncModal: React.FC<StravaSyncModalProps> = ({
  isOpen,
  onClose,
  athlete,
  plan,
  isLight,
  onImportAsFreeRun,
  onImportIntoScheduledWorkout,
  onMarkExportedFreeRun,
  onMarkExportedPlannedWorkout,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'import' | 'export'>('import');
  const [status, setStatus] = useState<StravaConnectionStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [activities, setActivities] = useState<StravaActivitySummary[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [showSetupDetails, setShowSetupDetails] = useState(false);

  const loadActivities = useCallback(async () => {
    setLoadingActivities(true);
    setErrorMsg('');
    try {
      const res = await fetchStravaActivities(athlete.id);
      setActivities(res.activities || []);
      setStatus((prev) => (prev ? { ...prev, lastSyncAt: res.lastSyncAt || prev.lastSyncAt } : prev));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível carregar as atividades do Strava.');
    } finally {
      setLoadingActivities(false);
    }
  }, [athlete.id]);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    setErrorMsg('');
    try {
      const st = await getStravaStatus(athlete.id);
      setStatus(st);
      if (st.connected) {
        await loadActivities();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível consultar o status da integração.');
    } finally {
      setLoadingStatus(false);
    }
  }, [athlete.id, loadActivities]);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setSuccessMsg('');
    void loadStatus();
  }, [isOpen, loadStatus]);

  useEffect(() => {
    if (!isOpen) return;
    const handleMessage = (event: MessageEvent) => {
      const isTrustedOrigin =
        event.origin === window.location.origin ||
        /^https:\/\/[a-z0-9.-]+\.run\.app$/i.test(event.origin) ||
        /^http:\/\/localhost(:\d+)?$/i.test(event.origin);
      if (!isTrustedOrigin) {
        return;
      }
      if (event.data?.type === 'STRAVA_OAUTH_SUCCESS') {
        setSuccessMsg('Conta Strava conectada com sucesso!');
        void loadStatus();
      } else if (event.data?.type === 'STRAVA_OAUTH_ERROR') {
        setErrorMsg(event.data?.error || 'Não foi possível conectar com o Strava.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, loadStatus]);

  const importedStravaIds = useMemo(() => {
    const ids = new Set<number>();
    (plan?.freeRuns || []).forEach((run) => {
      if (run.stravaActivityId) ids.add(Number(run.stravaActivityId));
      if (run.gpsRoute?.stravaActivityId) ids.add(Number(run.gpsRoute.stravaActivityId));
      if (run.stravaExportedId) ids.add(Number(run.stravaExportedId));
      if (run.gpsRoute?.stravaExportedId) ids.add(Number(run.gpsRoute.stravaExportedId));
    });
    (plan?.weeks || []).forEach((week) => {
      (week.workouts || []).forEach((w) => {
        if (w.gpsRoute?.stravaActivityId) ids.add(Number(w.gpsRoute.stravaActivityId));
        if (w.gpsRoute?.stravaExportedId) ids.add(Number(w.gpsRoute.stravaExportedId));
      });
    });
    return ids;
  }, [plan]);

  const findScheduledMatchForDate = useCallback(
    (dateStr: string, activityTypeOrSport?: string, activityTitle?: string) => {
      const targetModality = resolveSportModality(activityTypeOrSport, activityTitle);
      const weeks = plan?.weeks || [];
      for (let wIdx = 0; wIdx < weeks.length; wIdx++) {
        const week = weeks[wIdx];
        if (!week?.isVisible) continue;
        const baseStart = week.calendarStartDate || plan?.startDate;
        const workouts = week.workouts || [];
        for (let dIdx = 0; dIdx < workouts.length; dIdx++) {
          const w = workouts[dIdx];
          if (!w || w.completed || w.type === 'Descanso') continue;
          const wDate =
            w.date && /^\d{4}-\d{2}-\d{2}$/.test(w.date)
              ? w.date
              : baseStart
                ? getWorkoutDateString(baseStart, week.calendarStartDate ? 0 : wIdx, dIdx)
                : '';
          if (wDate !== dateStr) continue;
          const scheduledModality = resolveSportModality(w.type, w.customDescription);
          if (!areModalitiesCompatible(targetModality, scheduledModality)) continue;
          return { weekIndex: wIdx, dayIndex: dIdx, workout: w };
        }
      }
      return null;
    },
    [plan]
  );

  const exportableWorkouts = useMemo<ExportableWorkoutItem[]>(() => {
    const list: ExportableWorkoutItem[] = [];
    const weeks = plan?.weeks || [];

    weeks.forEach((week, wIdx) => {
      const baseStart = week.calendarStartDate || plan?.startDate;
      (week.workouts || []).forEach((w, dIdx) => {
        if (!w?.completed || w.type === 'Descanso') return;
        const wDate =
          w.date && /^\d{4}-\d{2}-\d{2}$/.test(w.date)
            ? w.date
            : baseStart
              ? getWorkoutDateString(baseStart, week.calendarStartDate ? 0 : wIdx, dIdx)
              : '';
        const route = hasRecordedGpsRoute(w.gpsRoute) ? w.gpsRoute : undefined;
        const durSec =
          parseDurationTextToSeconds(w.actualDuration) ||
          route?.totalDurationSeconds ||
          (w.durationMinutes ? w.durationMinutes * 60 : 1800);
        const distKm = activityDistance(w);
        const hasGpsPoints = Boolean(
          (Array.isArray(route?.points) && route!.points!.length >= 2) ||
            (typeof route?.polyline === 'string' && route.polyline.trim().length > 0)
        );
        list.push({
          key: `plan-${wIdx}-${dIdx}`,
          isFreeRun: false,
          weekIndex: wIdx,
          dayIndex: dIdx,
          rawWorkout: w,
          title: w.customDescription?.slice(0, 60) || w.type,
          workoutType: w.type,
          date: wDate || new Date().toISOString().slice(0, 10),
          distanceKm: distKm,
          durationSeconds: durSec,
          avgHeartRate: w.avgHeartRate || route?.avgHeartRate,
          calories: route?.calories,
          feedback: w.feedback,
          route,
          hasGpsPoints,
          stravaExportedId: w.gpsRoute?.stravaExportedId,
          stravaActivityId: w.gpsRoute?.stravaActivityId,
        });
      });
    });

    (plan?.freeRuns || []).forEach((run) => {
      const route = hasRecordedGpsRoute(run.gpsRoute) ? run.gpsRoute : undefined;
      const durSec =
        parseDurationTextToSeconds(run.actualDuration) ||
        route?.totalDurationSeconds ||
        (run.durationMinutes ? run.durationMinutes * 60 : 1800);
      const distKm = activityDistance(run);
      const hasGpsPoints = Boolean(
        (Array.isArray(route?.points) && route!.points!.length >= 2) ||
          (typeof route?.polyline === 'string' && route.polyline.trim().length > 0)
      );
      list.push({
        key: `free-${run.id}`,
        isFreeRun: true,
        freeRun: run,
        title: run.customDescription || run.type || 'Corrida livre',
        workoutType: run.type || 'Rodagem',
        date: run.date || new Date().toISOString().slice(0, 10),
        startTime: run.startTime,
        distanceKm: distKm,
        durationSeconds: durSec,
        avgHeartRate: run.avgHeartRate || route?.avgHeartRate,
        calories: route?.calories,
        feedback: run.feedback,
        route,
        hasGpsPoints,
        stravaExportedId: run.stravaExportedId || run.gpsRoute?.stravaExportedId,
        stravaActivityId: run.stravaActivityId || run.gpsRoute?.stravaActivityId,
      });
    });

    return list.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  }, [plan]);

  if (!isOpen) return null;

  const handleConnect = async (forcePrompt = false) => {
    setErrorMsg('');
    setSuccessMsg('');
    setBusyKey('connect');
    try {
      const { url } = await getStravaAuthUrl(athlete.id, forcePrompt);
      const popup = window.open(url, 'strava_oauth', 'width=600,height=720');
      if (!popup) {
        setErrorMsg('O navegador bloqueou a janela de login do Strava. Permita pop-ups para este site e tente novamente.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível iniciar a conexão com o Strava.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleImportWorkoutFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setBusyKey('file-import');
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const isTcx = lower.endsWith('.tcx') || /<TrainingCenterDatabase\b/i.test(text);

      let title = file.name.replace(/\.(gpx|tcx)$/i, '');
      let workoutType = inferWorkoutTypeFromStrava('Run', title);
      let date = new Date().toISOString().slice(0, 10);
      let startTime: string | undefined;
      let distanceKm = 0;
      let durationStr = '00:00';
      let avgHeartRate: number | undefined;
      let notes = `Importado via arquivo (${file.name})`;
      let routeData: any;

      if (isTcx) {
        const parsed = parseTcxWorkout(text, athlete.weight || 70);
        title = parsed.title || title;
        workoutType = parsed.workoutType;
        date = parsed.date;
        startTime = parsed.startTime;
        distanceKm = parsed.distanceKm;
        durationStr = parsed.durationStr;
        avgHeartRate = parsed.avgHeartRate;
        notes = parsed.notes || notes;
        routeData = parsed.routeData;
      } else {
        const parsed = parseGpxFile(text, athlete.weight || 70);
        const meta = extractGpxMetadata(text);
        title = meta.title || title;
        workoutType = inferWorkoutTypeFromStrava(meta.sportType || 'Run', title);
        date = meta.date || date;
        startTime = meta.startTime;
        distanceKm = parsed.totalDistanceKm;
        durationStr = formatDuration(parsed.totalDurationSeconds);
        avgHeartRate = parsed.avgHeartRate;
        routeData = parsed;
      }

      routeData = await attachAutoWeather(routeData, date, startTime);

      const match = findScheduledMatchForDate(date, workoutType, title);
      if (match) {
        await onImportIntoScheduledWorkout({
          weekIndex: match.weekIndex,
          dayIndex: match.dayIndex,
          distanceKm,
          durationStr,
          avgHeartRate,
          feedback: notes,
          gpsRoute: routeData,
        });
        setSuccessMsg(`Arquivo "${title}" importado e vinculado ao treino de ${date.split('-').reverse().join('/')}.`);
        onNotify?.('Arquivo importado', `${title} (${formatDistance(distanceKm)} km) concluído na planilha.`, 'success');
      } else {
        const fileRunId = `file_${date}_${Math.round(distanceKm * 100)}_${durationStr.replace(/:/g, '')}`;
        await onImportAsFreeRun({
          id: fileRunId,
          day: '',
          date,
          startTime,
          type: workoutType,
          customDescription: title,
          completed: true,
          actualDistance: distanceKm,
          actualDuration: durationStr,
          avgHeartRate,
          feedback: notes,
          gpsRoute: routeData,
          createdAt: new Date().toISOString(),
        });
        setSuccessMsg(`Arquivo "${title}" importado para suas corridas no ProRun.`);
        onNotify?.('Arquivo importado', `${title} (${formatDistance(distanceKm)} km) salvo.`, 'success');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível importar este arquivo .GPX ou .TCX.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDisconnect = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setBusyKey('disconnect');
    try {
      await disconnectStrava(athlete.id);
      setActivities([]);
      setSuccessMsg('Conta Strava desconectada.');
      await loadStatus();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível desconectar.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleImportActivity = async (activity: StravaActivitySummary, mode: 'auto' | 'free') => {
    setBusyKey(`import-${activity.stravaActivityId}`);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const payload = await importStravaActivityDetail(athlete.id, activity.stravaActivityId, athlete.weight || 70);
      const enrichedRoute = await attachAutoWeather(
        { ...payload.routeData, stravaActivityId: payload.stravaActivityId },
        payload.date,
        payload.startTime
      );
      const match =
        mode === 'auto'
          ? findScheduledMatchForDate(payload.date, payload.workoutType || payload.sportType, payload.title)
          : null;

      if (match) {
        await onImportIntoScheduledWorkout({
          weekIndex: match.weekIndex,
          dayIndex: match.dayIndex,
          distanceKm: payload.distanceKm,
          durationStr: payload.durationStr,
          avgHeartRate: payload.avgHeartRate,
          feedback: payload.notes || `Importado do Strava: ${payload.title}`,
          gpsRoute: enrichedRoute,
        });
        setSuccessMsg(`"${payload.title}" importado e vinculado ao treino de ${payload.date.split('-').reverse().join('/')}.`);
        onNotify?.('Strava sincronizado', `${payload.title} (${formatDistance(payload.distanceKm)} km) concluído na planilha.`, 'success');
      } else {
        const freeRun: FreeRun = {
          id: `strava_${payload.stravaActivityId}`,
          day: '',
          date: payload.date,
          startTime: payload.startTime,
          type: payload.workoutType,
          customDescription: payload.title,
          completed: true,
          actualDistance: payload.distanceKm,
          actualDuration: payload.durationStr,
          avgHeartRate: payload.avgHeartRate,
          feedback: payload.notes || 'Importado do Strava',
          gpsRoute: enrichedRoute,
          stravaActivityId: payload.stravaActivityId,
          createdAt: new Date().toISOString(),
        };
        await onImportAsFreeRun(freeRun);
        setSuccessMsg(`"${payload.title}" importado para suas corridas no ProRun.`);
        onNotify?.('Strava sincronizado', `${payload.title} (${formatDistance(payload.distanceKm)} km) importado.`, 'success');
      }
    } catch (err: any) {
      const raw = String(err?.message || '');
      setErrorMsg(
        /statement timeout/i.test(raw)
          ? 'O banco de dados demorou demais para salvar este treino. Tente novamente em alguns segundos.'
          : raw || 'Erro ao importar atividade do Strava.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleSyncAllNew = async () => {
    const pending = activities.filter((a) => !importedStravaIds.has(a.stravaActivityId)).slice(0, 5);
    if (pending.length === 0) {
      setSuccessMsg('Todas as atividades recentes do Strava já estão sincronizadas.');
      return;
    }
    setBusyKey('sync-all');
    setErrorMsg('');
    setSuccessMsg('');
    let count = 0;
    try {
      for (const act of pending) {
        const payload = await importStravaActivityDetail(athlete.id, act.stravaActivityId, athlete.weight || 70);
        const enrichedRoute = await attachAutoWeather(
          { ...payload.routeData, stravaActivityId: payload.stravaActivityId },
          payload.date,
          payload.startTime
        );
        const match = findScheduledMatchForDate(
          payload.date,
          payload.workoutType || payload.sportType,
          payload.title
        );
        if (match) {
          await onImportIntoScheduledWorkout({
            weekIndex: match.weekIndex,
            dayIndex: match.dayIndex,
            distanceKm: payload.distanceKm,
            durationStr: payload.durationStr,
            avgHeartRate: payload.avgHeartRate,
            feedback: payload.notes || `Importado do Strava: ${payload.title}`,
            gpsRoute: enrichedRoute,
          });
        } else {
          await onImportAsFreeRun({
            id: `strava_${payload.stravaActivityId}`,
            day: '',
            date: payload.date,
            startTime: payload.startTime,
            type: payload.workoutType,
            customDescription: payload.title,
            completed: true,
            actualDistance: payload.distanceKm,
            actualDuration: payload.durationStr,
            avgHeartRate: payload.avgHeartRate,
            feedback: payload.notes || 'Importado do Strava',
            gpsRoute: enrichedRoute,
            stravaActivityId: payload.stravaActivityId,
            createdAt: new Date().toISOString(),
          });
        }
        count++;
      }
      setSuccessMsg(`${count} ${count === 1 ? 'atividade importada' : 'atividades importadas'} do Strava.`);
    } catch (err: any) {
      const raw = String(err?.message || '');
      setErrorMsg(
        /statement timeout/i.test(raw)
          ? 'O banco de dados demorou demais para salvar os treinos. Tente novamente em alguns segundos.'
          : raw || 'Erro ao sincronizar atividades.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleExportToStrava = async (item: ExportableWorkoutItem) => {
    setBusyKey(item.key);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const result = await exportWorkoutToStrava(athlete.id, {
        title: item.title,
        workoutType: item.workoutType,
        date: item.date,
        startTime: item.startTime,
        distanceKm: item.distanceKm,
        durationSeconds: item.durationSeconds,
        avgHeartRate: item.avgHeartRate,
        calories: item.calories,
        feedback: item.feedback,
        route: item.route,
      });

      const exportedId = Number(result.stravaActivityId || result.uploadId || 0);
      const exportedAt = new Date().toISOString();

      if (exportedId > 0) {
        if (item.isFreeRun && item.freeRun) {
          await onMarkExportedFreeRun({
            ...item.freeRun,
            stravaExportedId: exportedId,
            stravaExportedAt: exportedAt,
            gpsRoute: item.freeRun.gpsRoute
              ? { ...item.freeRun.gpsRoute, stravaExportedId: exportedId, stravaExportedAt: exportedAt }
              : undefined,
          });
        } else if (item.weekIndex !== undefined && item.dayIndex !== undefined) {
          await onMarkExportedPlannedWorkout({
            weekIndex: item.weekIndex,
            dayIndex: item.dayIndex,
            workout: item.rawWorkout,
            stravaExportedId: exportedId,
            stravaExportedAt: exportedAt,
          });
        }
      }

      setSuccessMsg(`"${item.title}" enviado para o Strava com sucesso.`);
      onNotify?.('Enviado ao Strava', `"${item.title}" publicado na sua conta Strava.`, 'success');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível enviar este treino ao Strava.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadFile = (item: ExportableWorkoutItem, format: 'tcx' | 'gpx') => {
    setErrorMsg('');
    try {
      const input = {
        title: item.title,
        workoutType: item.workoutType,
        date: item.date,
        startTime: item.startTime,
        distanceKm: item.distanceKm,
        durationSeconds: item.durationSeconds,
        avgHeartRate: item.avgHeartRate,
        calories: item.calories,
        feedback: item.feedback,
        route: item.route,
      };
      const safeName = (item.title || 'treino').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
      if (format === 'tcx') {
        downloadWorkoutFile(`prorun-${item.date}-${safeName}.tcx`, buildTcxDocument(input));
      } else {
        downloadWorkoutFile(`prorun-${item.date}-${safeName}.gpx`, buildGpxDocument(input));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível gerar o arquivo do treino.');
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="strava-sync-title"
      className="fixed inset-0 z-[10003] bg-black/70 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex items-start justify-center"
    >
      <div
        className={`w-full max-w-2xl rounded-3xl border shadow-2xl overflow-hidden my-auto ${
          isLight
            ? 'bg-white border-slate-200 text-slate-900'
            : 'bg-slate-900 border-slate-800 text-slate-100'
        }`}
      >
        {/* Header */}
        <div className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-orange-500/15 text-orange-500 flex items-center justify-center shrink-0">
              <Watch className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="strava-sync-title" className="text-base font-extrabold tracking-tight truncate">
                Strava &amp; Garmin · Sincronização
              </h2>
              <p className={`text-xs truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                Importe corridas do relógio/Strava e envie treinos do ProRun
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de sincronização"
            className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              isLight ? 'hover:bg-slate-100 text-slate-600' : 'hover:bg-slate-800 text-slate-300'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Status da Conexão */}
          <div
            className={`p-4 rounded-2xl border space-y-3 ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/70 border-slate-800'
            }`}
          >
            {loadingStatus ? (
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Verificando conexão com o Strava...
              </div>
            ) : status?.connected ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="text-sm font-bold">
                      Conectado como {status.stravaAthlete?.name || 'Atleta Strava'}
                    </span>
                  </div>
                  <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {status.hasWriteScope
                      ? 'Importação e envio de treinos habilitados'
                      : 'Reconecte para liberar o envio de treinos (activity:write)'}
                    {status.lastSyncAt ? ` · Última sync: ${new Date(status.lastSyncAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {!status.hasWriteScope && (
                    <button
                      type="button"
                      onClick={() => void handleConnect(true)}
                      disabled={busyKey === 'connect'}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold cursor-pointer"
                    >
                      Liberar envio
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    disabled={busyKey === 'disconnect'}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      isLight
                        ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    <Unlink className="w-3.5 h-3.5" /> Desconectar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold">Conecte sua conta Strava</p>
                    <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                      Sincronize corridas do Garmin/Polar/Coros via Strava e envie seus treinos do ProRun direto para lá.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleConnect(false)}
                    disabled={busyKey === 'connect' || status?.configured === false}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                  >
                    {busyKey === 'connect' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
                    Conectar Strava
                  </button>
                </div>

                <p className={`text-[11px] leading-relaxed ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Se o Strava exibir <strong>Erro 403 (limite de atletas conectados)</strong>, o aplicativo no Strava ainda está no modo inicial de 1 atleta até aprovação da cota de desenvolvedor. Enquanto isso, você pode importar arquivos <strong>.GPX / .TCX</strong> abaixo e baixar seus treinos normalmente.
                </p>

                {status && (!status.configured || showSetupDetails) && (
                  <div
                    className={`p-3 rounded-xl border text-xs space-y-2 ${
                      isLight ? 'bg-amber-50/70 border-amber-200 text-slate-700' : 'bg-amber-950/20 border-amber-500/20 text-slate-300'
                    }`}
                  >
                    <p className="font-bold">
                      {!status.configured
                        ? 'Configuração pendente das chaves STRAVA_CLIENT_ID e STRAVA_CLIENT_SECRET'
                        : 'Dados para cadastro no Strava API'}
                    </p>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-mono text-[11px] break-all">
                        Callback Domain: <strong>{status.callbackDomain}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(status.callbackDomain);
                          setCopiedUrl(true);
                          setTimeout(() => setCopiedUrl(false), 1800);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-current/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedUrl ? 'Copiado' : 'Copiar domínio'}
                      </button>
                    </div>
                    <p className="text-[11px] opacity-85 break-all">
                      Redirect URI: {status.callbackUrl}
                    </p>
                  </div>
                )}

                {status?.configured && (
                  <button
                    type="button"
                    onClick={() => setShowSetupDetails((v) => !v)}
                    className="text-[11px] font-semibold underline opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    {showSetupDetails ? 'Ocultar dados técnicos de callback' : 'Ver domínio de callback para Strava API'}
                  </button>
                )}
              </div>
            )}
          </div>

          {errorMsg && (
            <div role="alert" className="p-3.5 rounded-2xl border border-red-500/30 bg-red-500/10 text-xs font-semibold text-red-500">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div role="status" className="p-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {successMsg}
            </div>
          )}

          {/* Tabs: Strava -> ProRun | ProRun -> Strava / Garmin */}
          <div className={`grid grid-cols-2 gap-1 p-1 rounded-2xl ${isLight ? 'bg-slate-100' : 'bg-slate-950'}`}>
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'import'
                  ? isLight
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'bg-slate-800 text-white'
                  : isLight
                    ? 'text-slate-600 hover:text-slate-900'
                    : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowDownToLine className="w-4 h-4 shrink-0" />
              <span>Strava → ProRun</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('export')}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'export'
                  ? isLight
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'bg-slate-800 text-white'
                  : isLight
                    ? 'text-slate-600 hover:text-slate-900'
                    : 'text-slate-400 hover:text-white'
              }`}
            >
              <ArrowUpFromLine className="w-4 h-4 shrink-0" />
              <span>ProRun → Strava / Garmin</span>
            </button>
          </div>

          {activeTab === 'import' ? (
            <div className="space-y-3">
              {/* Direct GPX/TCX import card (works without OAuth / Strava quota) */}
              <div
                className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isLight ? 'bg-emerald-50/70 border-emerald-200' : 'bg-emerald-950/20 border-emerald-500/20'
                }`}
              >
                <div className="space-y-0.5">
                  <p className="text-xs font-bold">Importar arquivo do Strava ou Garmin (.GPX / .TCX)</p>
                  <p className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    Funciona para qualquer atleta sem depender da fila de autorização do Strava.
                  </p>
                </div>
                <label className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer">
                  {busyKey === 'file-import' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
                  <span>{busyKey === 'file-import' ? 'Importando...' : 'Escolher .GPX / .TCX'}</span>
                  <input
                    type="file"
                    accept=".gpx,.tcx,application/gpx+xml,application/xml,text/xml"
                    onChange={handleImportWorkoutFile}
                    disabled={busyKey === 'file-import'}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className={`text-xs font-semibold ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                  Atividades recentes do seu Strava (Garmin, Polar, Coros, Apple Watch)
                </p>
                {status?.connected && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadActivities()}
                      disabled={loadingActivities}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                        isLight ? 'bg-white border-slate-200 text-slate-700' : 'bg-slate-950 border-slate-800 text-slate-200'
                      }`}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingActivities ? 'animate-spin' : ''}`} /> Atualizar
                    </button>
                    <button
                      type="button"
                      onClick={handleSyncAllNew}
                      disabled={busyKey === 'sync-all' || activities.length === 0}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      {busyKey === 'sync-all' ? 'Sincronizando...' : 'Sincronizar novas'}
                    </button>
                  </div>
                )}
              </div>

              {!status?.connected ? (
                <div className={`p-6 rounded-2xl border text-center space-y-2 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/60 border-slate-800'}`}>
                  <Activity className="w-8 h-8 mx-auto text-slate-400" />
                  <p className="text-sm font-bold">Conecte o Strava acima para listar suas corridas automaticamente</p>
                  <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Ou use o botão <strong>Escolher .GPX / .TCX</strong> acima para importar direto e a aba &ldquo;ProRun → Strava / Garmin&rdquo; para exportar.
                  </p>
                </div>
              ) : loadingActivities ? (
                <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Buscando atividades no Strava...
                </div>
              ) : activities.length === 0 ? (
                <div className={`p-6 rounded-2xl border text-center text-xs ${isLight ? 'bg-slate-50 border-slate-200 text-slate-500' : 'bg-slate-950/60 border-slate-800 text-slate-400'}`}>
                  Nenhuma atividade recente encontrada no Strava.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activities.map((act) => {
                    const already = importedStravaIds.has(act.stravaActivityId);
                    const actModality = resolveSportModality(act.sportType, act.name);
                    const match = findScheduledMatchForDate(act.date, act.workoutTypeSuggestion || act.sportType, act.name);
                    const isBusy = busyKey === `import-${act.stravaActivityId}`;
                    const paceOrSpeedLabel = formatModalityPace(
                      act.durationSeconds,
                      act.distanceKm,
                      actModality,
                      act.avgPace
                    );

                    return (
                      <div
                        key={act.stravaActivityId}
                        className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isLight ? 'bg-white border-slate-200' : 'bg-slate-950/60 border-slate-800'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <span>{act.date.split('-').reverse().join('/')}</span>
                            {act.startTime && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{act.startTime}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{getModalityLabel(actModality)}</span>
                          </div>
                          <p className="text-sm font-bold truncate">{act.name}</p>
                          <div className="flex items-center gap-2 text-xs font-semibold tabular-nums flex-wrap">
                            <span className="text-emerald-600 dark:text-emerald-400">{formatDistance(act.distanceKm)} km</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatDuration(act.durationSeconds)}</span>
                            {paceOrSpeedLabel && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{paceOrSpeedLabel}</span>
                              </>
                            )}
                            {act.avgHeartRate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{act.avgHeartRate} bpm</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap shrink-0">
                          {already ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 px-3 py-2">
                              <CheckCircle2 className="w-4 h-4" /> Já no ProRun
                            </span>
                          ) : (
                            <>
                              {match && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleImportActivity(act, 'auto')}
                                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                                >
                                  {isBusy ? 'Importando...' : `Concluir ${match.workout.type}`}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleImportActivity(act, match ? 'free' : 'auto')}
                                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer disabled:opacity-50 ${
                                  match
                                    ? isLight
                                      ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                      : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                                    : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-600 text-white'
                                }`}
                              >
                                {isBusy ? 'Importando...' : match ? getFreeWorkoutButtonLabel(actModality) : 'Importar treino'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Envie treinos realizados no ProRun direto para o Strava ou baixe em formato <strong>.TCX</strong> (compatível com Garmin Connect e Strava) e <strong>.GPX</strong>.
              </p>

              {exportableWorkouts.length === 0 ? (
                <div className={`p-6 rounded-2xl border text-center text-xs ${isLight ? 'bg-slate-50 border-slate-200 text-slate-500' : 'bg-slate-950/60 border-slate-800 text-slate-400'}`}>
                  Nenhum treino concluído disponível para exportar ainda.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {exportableWorkouts.map((item) => {
                    const isBusy = busyKey === item.key;
                    const exportedId = item.stravaExportedId || item.stravaActivityId;

                    return (
                      <div
                        key={item.key}
                        className={`p-4 rounded-2xl border space-y-3 ${
                          isLight ? 'bg-white border-slate-200' : 'bg-slate-950/60 border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              <span>{item.date.split('-').reverse().join('/')}</span>
                              <span aria-hidden="true">·</span>
                              <span>{item.workoutType}</span>
                              {item.hasGpsPoints && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Com rota GPS</span>
                                </>
                              )}
                            </div>
                            <p className="text-sm font-bold truncate">{item.title}</p>
                            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                              {formatDistance(item.distanceKm)} km · {formatDuration(item.durationSeconds)}
                              {item.avgHeartRate ? ` · ${item.avgHeartRate} bpm` : ''}
                            </p>
                          </div>

                          {exportedId && (
                            <a
                              href={`https://www.strava.com/activities/${exportedId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 dark:text-orange-400 hover:underline shrink-0"
                            >
                              Ver no Strava <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {status?.connected && !item.stravaActivityId && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleExportToStrava(item)}
                              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUpFromLine className="w-3.5 h-3.5" />}
                              {exportedId ? 'Reenviar ao Strava' : 'Enviar ao Strava'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownloadFile(item, 'tcx')}
                            className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                              isLight
                                ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                            }`}
                          >
                            <Download className="w-3.5 h-3.5" /> Baixar .TCX (Garmin)
                          </button>
                          {item.hasGpsPoints && (
                            <button
                              type="button"
                              onClick={() => handleDownloadFile(item, 'gpx')}
                              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                                isLight
                                  ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                  : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                              }`}
                            >
                              <Download className="w-3.5 h-3.5" /> Baixar .GPX
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
