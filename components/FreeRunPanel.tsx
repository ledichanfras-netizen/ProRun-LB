import {formatDistanceInput} from '../utils/formatDistance';
import { RpeSelector } from './RpeSelector';
import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Play, Trash2 } from 'lucide-react';
import { Athlete, FreeRun } from '../types';
import { useApp } from '../contexts/AppContext';
import { GpsWorkoutTracker } from './GpsWorkoutTracker';
import { WorkoutShareModal, WorkoutShareData } from './WorkoutShareModal';
import { RouteData } from '../utils/gpsUtils';
import { FreeRunDetails } from './FreeRunDetails';
import { applyFreeRunEdits, freeRunDurationSeconds, freeRunRoute, freeRunShareData } from '../utils/freeRunSession';
import { exportWorkoutToStrava } from '../services/stravaService';
import { activityDistance, getTrainingActivities, weekStart } from '../utils/trainingActivities';
import { calculateWorkoutTRIMP } from '../utils/stressModel';
import { getAppNow, getTodayDateString, parseDateString } from '../utils/time';
import { clearActiveWorkoutBackup, clearUnsavedRouteBackup, getActiveWorkoutBackup, getUnsavedRouteBackup } from '../utils/gpsUtils';
import { ShoeSelectorField } from './ShoeSelectorField';
import { formatShoeLabel, suggestShoeForWorkout } from '../utils/shoeUtils';
import { formatWorkoutSaveErrorMessage } from '../utils/planWorkoutSave';
import { WorkoutWeatherField } from './WorkoutWeatherField';
import { extractFirstCoordinate, hasWorkoutWeather, normalizeWorkoutWeather, type WorkoutWeather } from '../utils/workoutWeather';

export const FreeRunPanel = ({ athlete, compact = false }: { athlete: Athlete; compact?: boolean }) => {
  const { athletePlans, saveFreeRun, deleteFreeRun, saveCoachWorkoutFeedback, userRole, theme } = useApp();
  const [mode, setMode] = useState<'gps' | 'manual' | null>(null);
  const [editingRun, setEditingRun] = useState<FreeRun | null>(null);
  const [title, setTitle] = useState('Corrida livre');
  const [date, setDate] = useState(getTodayDateString());
  const [startTime, setStartTime] = useState('');
  const [heartRate, setHeartRate] = useState('');
  const createdAt = useRef('');
  const [distance, setDistance] = useState('');
  const [distanceEdited,setDistanceEdited]=useState(false);
  const [duration, setDuration] = useState('');
  const [rpe, setRpe] = useState('');
  const [observations, setObservations] = useState('');
  const [shareData, setShareData] = useState<WorkoutShareData | null>(null);
  const [route, setRoute] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteRun, setConfirmDeleteRun] = useState<FreeRun | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedShoeId, setSelectedShoeId] = useState('');
  const [weather, setWeather] = useState<WorkoutWeather | undefined>(undefined);
  const [resume, setResume] = useState(false);
  const runId = useRef('');
  const saveLock = useRef(false);
  const plan = athletePlans[athlete.id];
  const runs = plan?.freeRuns || [];
  const selected = runs.find(run => run.id === selectedId);
  const today = getTodayDateString();
  const activities = getTrainingActivities(plan).filter(run => run.completed && run.type !== 'Descanso');
  const dailyActivities = activities.filter(run => run.date === today);
  const weeklyActivities = activities.filter(run => weekStart(run.date) === weekStart(today));
  const hasWeeklyFreeRun = weeklyActivities.some(run => run.isFreeRun);
  const freeToday = dailyActivities.some(run => run.isFreeRun);
  const dailyKm = dailyActivities.reduce((sum, run) => sum + activityDistance(run), 0);
  const weeklyKm = weeklyActivities.reduce((sum, run) => sum + activityDistance(run), 0);
  const dailyLoad = dailyActivities.reduce((sum, run) => sum + calculateWorkoutTRIMP(run, athlete.metrics.vdot), 0);
  const activeBackup = getActiveWorkoutBackup();
  const unsavedBackup = getUnsavedRouteBackup();
  const recoverable = activeBackup?.weekIndex === -1 || unsavedBackup?.workoutContext?.weekIndex === -1;

  const open = (next: 'gps' | 'manual') => {
    if (getActiveWorkoutBackup() && !recoverable) {
      setError('Conclua ou descarte a corrida em andamento antes de iniciar outra.');
      return;
    }
    runId.current = crypto.randomUUID();
    createdAt.current = getAppNow().toISOString();
    setEditingRun(null); setSelectedId(null); setTitle('Corrida livre'); setDate(getTodayDateString()); setStartTime(getAppNow().toTimeString().slice(0,5)); setHeartRate('');
    setDistanceEdited(false);setDistance(''); setDuration(''); setRpe(''); setObservations(''); setRoute(null);
    setSelectedShoeId(suggestShoeForWorkout(athlete.shoes, 'Corrida livre').shoe?.id || '');
    setWeather(undefined);
    setConfirmDeleteRun(null);
    setError(''); setSuccess(false); setStatusMessage(''); setResume(false); setMode(next);
  };

  const capture = (captured: any) => {
    setRoute(captured);
    if (captured.shoeId !== undefined) setSelectedShoeId(captured.shoeId || '');
    setWeather(normalizeWorkoutWeather(captured.weather));
    setDistanceEdited(false);
    setDistance(String(captured.totalDistanceKm || 0));
    const seconds = Math.round(captured.totalDurationSeconds || captured.durationSeconds || 0);
    setDuration(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
    setMode('manual');
  };

  const save = async (post = false) => {
    if (saveLock.current) return;
    let run: FreeRun;
    const chosenShoe = (athlete.shoes || []).find(s => s.id === selectedShoeId);
    try {
      run = applyFreeRunEdits(editingRun || {
        id: runId.current || (runId.current = crypto.randomUUID()), day: '', type: 'Rodagem', completed: true,
        createdAt: createdAt.current || getAppNow().toISOString(),
        ...(route ? {gpsRoute: route} : {})
      }, {title,date,startTime,distance,duration,rpe,heartRate,observations,shoeId:chosenShoe?chosenShoe.id:'',shoeName:chosenShoe?formatShoeLabel(chosenShoe):'',weather:weather??null});
    } catch (cause) {setError(cause instanceof Error ? cause.message : 'Confira os dados do treino.'); return;}
    saveLock.current = true; setSaving(true); setError('');
    try {
      await saveFreeRun(athlete.id, run);
      if (!editingRun && (recoverable || route)) {clearActiveWorkoutBackup(); clearUnsavedRouteBackup();}
      setMode(null); setSuccess(true); setStatusMessage('Corrida salva e contabilizada nos treinos e métricas.'); setRoute(null); setEditingRun(null); setSelectedShoeId(''); setWeather(undefined); setSelectedId(run.id);
      if (post) setShareData(freeRunShareData(run,athlete));
    } catch (err) {
      console.warn('[FreeRunPanel] Erro ao salvar corrida livre:', err);
      setError(formatWorkoutSaveErrorMessage(err));
    } finally { saveLock.current = false; setSaving(false); }
  };

  const saveCapturedWorkout = async (captured: RouteData) => {
    if (!captured.completion) { capture(captured); return; }
    const { rpe: effort, observations: notes } = captured.completion;
    const seconds = Math.round(captured.totalDurationSeconds);
    const duration = `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;
    const chosenShoe = captured.shoeId ? (athlete.shoes || []).find(s => s.id === captured.shoeId) : undefined;
    await saveFreeRun(athlete.id, {
      id: runId.current || (runId.current = crypto.randomUUID()),
      day: parseDateString(date).toLocaleDateString('pt-BR', { weekday: 'long' }), date,
      type: 'Rodagem', customDescription: title || 'Corrida livre', completed: true,
      startTime, createdAt: createdAt.current || getAppNow().toISOString(),
      actualDistance: captured.totalDistanceKm, actualDuration: duration, rpe: effort, feedback: notes,
      gpsRoute: captured as FreeRun['gpsRoute'], avgHeartRate: captured.avgHeartRate,
      shoeId: chosenShoe ? chosenShoe.id : captured.shoeId,
      shoeName: chosenShoe ? formatShoeLabel(chosenShoe) : captured.shoeName
    });
    clearActiveWorkoutBackup(); clearUnsavedRouteBackup(); setMode(null); setSuccess(true); setSelectedShoeId(''); setSelectedId(runId.current);
    setShareData({ title: title || 'Corrida livre', athleteName: athlete.name, date,
      distanceKm: captured.totalDistanceKm, durationSeconds: seconds, avgPace: captured.avgPace,
      rpe: effort, route: captured, elevationGainMeters: captured.elevationGainMeters,
      calories: captured.calories, avgHeartRate: captured.avgHeartRate, weather: normalizeWorkoutWeather(captured.weather), initialBackgroundType: 'transparent' });
  };

  const recover = () => {
    runId.current = crypto.randomUUID(); createdAt.current = getAppNow().toISOString(); setEditingRun(null); setDate(getTodayDateString()); setTitle('Corrida livre'); setStartTime(''); setSelectedShoeId(suggestShoeForWorkout(athlete.shoes, 'Corrida livre').shoe?.id || ''); setWeather(undefined); setError(''); setSuccess(false);
    if (unsavedBackup?.workoutContext?.weekIndex === -1) { setResume(true); setMode('gps'); }
    else if (activeBackup?.weekIndex === -1) { setResume(true); setMode('gps'); }
  };

  const edit = (run: FreeRun) => {
    setEditingRun(run); runId.current=run.id; setTitle(run.customDescription || 'Corrida livre'); setDate(run.date || getTodayDateString()); setStartTime(run.startTime || '');
    setDistanceEdited(false);setDistance(String(activityDistance(run))); setDuration(run.actualDuration || ''); setRpe(run.rpe !== undefined ? String(run.rpe) : ''); setHeartRate(run.avgHeartRate !== undefined ? String(run.avgHeartRate) : ''); setObservations(run.feedback || '');
    setSelectedShoeId(run.shoeId || '');
    setWeather(normalizeWorkoutWeather(run.gpsRoute?.weather || run.route?.weather));
    setRoute(run.gpsRoute || run.route || null);setConfirmDeleteRun(null);setError('');setSuccess(false);setStatusMessage('');setSelectedId(null);setMode('manual');
  };

  const handleDeleteFreeRun = async (runToDelete: FreeRun) => {
    if (saveLock.current) return;
    saveLock.current = true;
    setDeleting(true);
    setError('');
    try {
      await deleteFreeRun(athlete.id, runToDelete.id);
      setConfirmDeleteRun(null);
      setSelectedId(null);
      setEditingRun(null);
      setMode(null);
      setRoute(null);
      setSuccess(true);
      setStatusMessage('Treino livre excluído e métricas atualizadas.');
    } catch (err: any) {
      console.warn('[FreeRunPanel] Erro ao excluir corrida livre:', err);
      const msg = err?.message || formatWorkoutSaveErrorMessage(err);
      setError(msg);
      throw err instanceof Error ? err : new Error(msg);
    } finally {
      saveLock.current = false;
      setDeleting(false);
    }
  };

  const history = runs.length > 0 && <details className="w-full space-y-2" data-free-run-history>
    <summary className="text-[10px] font-black uppercase italic tracking-widest text-emerald-400 cursor-pointer p-2">Corridas livres registradas ({runs.length})</summary>
    {[...runs].sort((a,b)=>(`${b.date} ${b.startTime || ''} ${b.createdAt || ''}`).localeCompare(`${a.date} ${a.startTime || ''} ${a.createdAt || ''}`)).map(run=>(
      <div key={run.id} className="rounded-2xl border border-white/10 bg-white/5 p-4 flex items-center justify-between gap-3">
        <button type="button" onClick={()=>setSelectedId(run.id)} data-free-run-id={run.id} className="min-w-0 flex-1 text-left break-words text-slate-200 space-y-1 cursor-pointer">
          <span className="block text-xs font-black uppercase italic text-white">{run.customDescription || run.type || 'Corrida livre'}</span>
          <span className="block text-[10px] text-slate-400">{run.date?.split('-').reverse().join('/')} · {run.startTime || 'Horário não informado'}</span>
          <span className="block text-xs font-bold">{activityDistance(run).toFixed(2).replace('.', ',')} km · {run.actualDuration || 'Tempo não informado'}{run.rpe !== undefined && ` · PSE ${run.rpe}`}</span>
          <span className="block text-[9px] font-black uppercase italic text-emerald-400">Ver métricas · Editar · Excluir · Postar</span>
        </button>
        <button
          type="button"
          aria-label={`Excluir ${run.customDescription || run.type || 'corrida livre'}`}
          onClick={() => {
            setError('');
            setConfirmDeleteRun(run);
          }}
          className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border border-rose-500/25 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 flex items-center justify-center cursor-pointer"
          title="Excluir treino livre"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    ))}
  </details>;

  return (
    <section className={compact ? 'flex flex-col items-center gap-2' : 'glass-card p-5 space-y-4'}>
      {compact ? (
        <button data-start-free-run type="button" onClick={() => recoverable ? recover() : open('gps')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500/30 font-black uppercase italic tracking-widest text-[10px] transition-all active:scale-[0.98]">
          <Play className="w-3.5 h-3.5" /> Iniciar Corrida Livre
        </button>
      ) : <>

      <div><h2 className="text-lg font-black text-white">Corrida livre</h2>
        <p className="text-sm text-slate-400">Corra e registre sua atividade mesmo sem treino programado para hoje.</p></div>
      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => open('gps')} className="bg-emerald-700 text-white rounded-xl p-3 font-bold">Correr com GPS</button>
        <button onClick={() => open('manual')} className="bg-slate-800 text-white rounded-xl p-3 font-bold">Registrar corrida</button>
      </div>
      {recoverable && <button className="text-amber-400 text-sm font-bold" onClick={recover}>Recuperar corrida livre pendente</button>}
      </>}
      {hasWeeklyFreeRun && <div data-free-run-summary className="w-full rounded-2xl p-4 bg-emerald-500/10 border border-emerald-500/20 text-slate-200 space-y-2">
        <p className="text-xs font-black uppercase italic text-emerald-400">{freeToday ? 'Corrida livre concluída hoje' : 'Corrida livre contabilizada na semana'}</p>
        <p className="text-sm font-bold">Hoje: {dailyActivities.length} treino(s) · {dailyKm.toFixed(2).replace('.', ',')} km</p>
        <p className="text-xs">Semana: {weeklyKm.toFixed(2).replace('.', ',')} km · Carga de hoje: {dailyLoad} UA</p>
        <p className="text-[10px] text-slate-400">Totais incluem os treinos prescritos e as corridas livres.</p>
      </div>}
      {success && <p role="status" className="text-emerald-400 text-sm">{statusMessage || 'Corrida salva e contabilizada nos treinos e métricas.'}</p>}
      {!mode && error && <p role="alert" className="text-red-400 text-sm">{error}</p>}
      {history}
      {confirmDeleteRun && createPortal(
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Confirmar exclusão do treino livre"
          className="fixed inset-0 z-[10003] bg-black/75 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-500/35 bg-slate-900 p-5 space-y-4 shadow-2xl text-slate-200">
            <div className="space-y-1.5">
              <h3 className="text-base font-black uppercase italic text-rose-400">Excluir treino livre?</h3>
              <p className="text-sm font-bold text-white break-words">
                {confirmDeleteRun.customDescription || confirmDeleteRun.type || 'Corrida livre'}
              </p>
              <p className="text-xs text-slate-400">
                {confirmDeleteRun.date?.split('-').reverse().join('/')}
                {activityDistance(confirmDeleteRun) > 0
                  ? ` · ${activityDistance(confirmDeleteRun).toFixed(2).replace('.', ',')} km`
                  : ''}
                {confirmDeleteRun.actualDuration ? ` · ${confirmDeleteRun.actualDuration}` : ''}
              </p>
              <p className="text-xs text-slate-300 pt-1">
                Este treino será removido permanentemente e deixará de contabilizar nos volumes, gráficos e métricas.
              </p>
            </div>
            {error && <p role="alert" className="text-xs text-rose-300 font-semibold">{error}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setConfirmDeleteRun(null);
                  setError('');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteFreeRun(confirmDeleteRun).catch(() => {})}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase italic inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                {deleting ? 'Excluindo...' : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {mode && createPortal(<div role="dialog" aria-modal="true" aria-label={editingRun ? 'Editar corrida livre' : 'Registrar corrida livre'} className="fixed inset-0 z-[10001] bg-slate-950 overflow-y-auto p-4">
        <div className="max-w-lg mx-auto space-y-5">
          <button disabled={saving} className="text-slate-300 p-3" onClick={() => setMode(null)}>Fechar</button>
          {compact && !editingRun && <div className="space-y-3">
            <button type="button" disabled={saving} onClick={() => setMode(mode === 'gps' ? 'manual' : 'gps')}
              className="text-[10px] font-black uppercase italic tracking-widest text-emerald-400 hover:underline">
              {mode === 'gps' ? 'Registrar corrida manualmente' : 'Voltar ao GPS'}
            </button>
          </div>}
          {mode === 'gps' ? <GpsWorkoutTracker workoutType="Corrida livre" athleteWeight={athlete.weight || 70}
            shoes={athlete.shoes} athletePlan={plan} archivedPlans={athlete.archivedPlans} initialShoeId={selectedShoeId}
            workoutContext={{ weekIndex: -1, dayIndex: -1 }} autoResumeBackup={resume}
            onRouteCaptured={saveCapturedWorkout} onCancel={() => setMode(null)} /> : <>
            <h2 className="text-xl font-black text-white uppercase italic">{editingRun ? 'Editar corrida livre' : 'Registrar corrida livre'}</h2>
            <label className="block text-slate-300">Nome do treino<input aria-label="Nome do treino" className="pro-input block w-full mt-2" value={title} onChange={e=>setTitle(e.target.value)} maxLength={120}/></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-slate-300">Data<input aria-label="Data do treino" type="date" className="pro-input block w-full mt-2" value={date} onChange={e=>setDate(e.target.value)}/></label>
              <label className="block text-slate-300">Horário<input aria-label="Horário do treino" type="time" className="pro-input block w-full mt-2" value={startTime} onChange={e=>setStartTime(e.target.value)}/></label>
            </div>
            <label className="block text-slate-300">Distância (km)<input aria-label="Distância (km)" className="pro-input block w-full mt-2" inputMode="decimal" value={distanceEdited?distance:formatDistanceInput(distance)} onChange={e => {setDistanceEdited(true);setDistance(e.target.value);}} /></label>
            <label className="block text-slate-300">Tempo (minutos:segundos)<input aria-label="Tempo (minutos:segundos)" className="pro-input block w-full mt-2" placeholder="30:00" value={duration} onChange={e => setDuration(e.target.value)} /></label>
            <label className="block text-slate-300">FC média (bpm)<input aria-label="FC média (bpm)" className="pro-input block w-full mt-2" type="number" min="1" max="300" value={heartRate} onChange={e=>setHeartRate(e.target.value)}/></label>
            {(athlete.shoes && athlete.shoes.length > 0) && (
              <ShoeSelectorField
                shoes={athlete.shoes}
                plan={plan}
                archivedPlans={athlete.archivedPlans}
                value={selectedShoeId}
                onChange={setSelectedShoeId}
                workoutType="Corrida livre"
                isLight={false}
                disabled={saving}
              />
            )}
            <WorkoutWeatherField
              value={weather}
              onChange={setWeather}
              coords={extractFirstCoordinate(route)}
              date={date}
              time={startTime}
              recordedAt={route?.recordedAt}
              collapsible={!editingRun && !hasWorkoutWeather(weather)}
              isLight={false}
              disabled={saving}
            />
            <RpeSelector value={rpe} onChange={setRpe} />
            <label className="block text-slate-300">Observações<textarea aria-label="Observações" className="pro-input block w-full mt-2" value={observations} onChange={e => setObservations(e.target.value)} maxLength={3000} /></label>
            {error && <p role="alert" className="text-red-400">{error}</p>}
            {editingRun?.gpsRoute && <p className="text-[10px] text-slate-400">Corrigir os totais não altera o percurso e as parciais registrados pelo GPS.</p>}
            {editingRun && <button type="button" disabled={saving || deleting} onClick={()=>save(false)} className="w-full bg-emerald-700 text-white rounded-xl p-4 font-black uppercase italic disabled:opacity-50">{saving ? 'Salvando…' : 'Salvar alterações'}</button>}
            <button disabled={saving || deleting} onClick={() => save(true)} className="w-full bg-emerald-700 text-white rounded-xl p-4 font-bold disabled:opacity-50">{saving ? 'Salvando…' : editingRun ? 'Salvar e postar treino' : 'Postar treino'}</button>
            {editingRun && (
              <button
                type="button"
                disabled={saving || deleting}
                onClick={() => {
                  setError('');
                  setConfirmDeleteRun(editingRun);
                }}
                className="w-full min-h-[44px] rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 p-3.5 text-xs font-black uppercase italic flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Excluir treino livre
              </button>
            )}
          </>}
        </div>
      </div>, document.body)}
      {shareData && <WorkoutShareModal data={shareData} onClose={() => setShareData(null)} />}
      {selected && (
        <FreeRunDetails
          run={selected}
          shoes={athlete.shoes}
          isLight={theme === 'light'}
          onClose={() => setSelectedId(null)}
          onEdit={() => edit(selected)}
          onPost={() => setShareData(freeRunShareData(selected, athlete))}
          onDelete={() => handleDeleteFreeRun(selected)}
          canCoachReply={userRole === 'coach'}
          onSaveCoachFeedback={({ coachFeedback, coachReaction }) =>
            saveCoachWorkoutFeedback({
              athleteId: athlete.id,
              isFreeRun: true,
              freeRunId: selected.id,
              coachFeedback,
              coachReaction,
            })
          }
          onExportToStrava={async () => {
            const routeData = freeRunRoute(selected);
            const result = await exportWorkoutToStrava(athlete.id, {
              title: selected.customDescription || selected.type || 'Corrida livre',
              workoutType: selected.type,
              date: selected.date,
              startTime: selected.startTime,
              distanceKm: activityDistance(selected),
              durationSeconds: freeRunDurationSeconds(selected),
              avgHeartRate: selected.avgHeartRate,
              calories: routeData?.calories,
              feedback: selected.feedback,
              route: routeData,
            });
            const exportedId = Number(result.stravaActivityId || result.uploadId || 0);
            if (exportedId > 0) {
              const exportedAt = new Date().toISOString();
              await saveFreeRun(athlete.id, {
                ...selected,
                stravaExportedId: exportedId,
                stravaExportedAt: exportedAt,
                gpsRoute: selected.gpsRoute
                  ? { ...selected.gpsRoute, stravaExportedId: exportedId, stravaExportedAt: exportedAt }
                  : undefined,
              });
            }
          }}
        />
      )}
    </section>
  );
};
