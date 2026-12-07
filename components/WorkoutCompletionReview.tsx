import { RpeSelector } from './RpeSelector';
import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RouteData, formatDuration, formatPace } from '../utils/gpsUtils';
import type { Athlete, AthletePlan, RunningShoe, StructuredWorkout } from '../types';
import { formatShoeLabel, isRunningShoeWorkout, suggestShoeForWorkout } from '../utils/shoeUtils';
import { formatWorkoutSaveErrorMessage } from '../utils/planWorkoutSave';
import { resolveIntervalMetricsForWorkout } from '../utils/intervalMetrics';
import { IntervalMetricsTriggerCard } from './IntervalMetricsModal';
import { IntervalSplitsTable } from './IntervalSplitsTable';
import { ShoeSelectorField } from './ShoeSelectorField';
import { RunMetricsGrid } from './RunMetricsGrid';
import { WorkoutMap } from './WorkoutMap';
import { WorkoutWeatherField } from './WorkoutWeatherField';
import { extractFirstCoordinate, normalizeWorkoutWeather, type WorkoutWeather } from '../utils/workoutWeather';

export function WorkoutCompletionReview({ route, onConfirm, onBack, shoes, plan, archivedPlans, workoutType, initialShoeId, structuredWorkout, workoutDescription }: {
  route: RouteData;
  onConfirm: (reviewed: RouteData) => Promise<void>;
  onBack: () => void;
  shoes?: RunningShoe[];
  plan?: AthletePlan | null;
  archivedPlans?: Athlete['archivedPlans'];
  workoutType?: string;
  initialShoeId?: string;
  structuredWorkout?: StructuredWorkout | null;
  workoutDescription?: string;
}) {
  const [rpe, setRpe] = useState(route.completion ? String(route.completion.rpe) : '');
  const [observations, setObservations] = useState(route.completion?.observations || '');
  const [distance, setDistance] = useState(String(route.totalDistanceKm || ''));
  const [time, setTime] = useState(route.totalDurationSeconds > 0 ? `${Math.floor(route.totalDurationSeconds / 60)}:${String(Math.round(route.totalDurationSeconds) % 60).padStart(2, '0')}` : '');
  const [selectedShoeId, setSelectedShoeId] = useState<string>(() => {
    if (route.shoeId) return route.shoeId;
    if (initialShoeId) return initialShoeId;
    if (isRunningShoeWorkout(workoutType)) {
      return suggestShoeForWorkout(shoes, workoutType).shoe?.id || '';
    }
    return '';
  });
  const [weather, setWeather] = useState<WorkoutWeather | undefined>(() =>
    normalizeWorkoutWeather(route.weather)
  );
  const firstCoord = useMemo(() => extractFirstCoordinate(route), [route]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const intervalReport = useMemo(
    () => resolveIntervalMetricsForWorkout(route, structuredWorkout, workoutDescription, workoutType),
    [route, structuredWorkout, workoutDescription, workoutType]
  );
  const km = route.totalDistanceKm > 0 ? route.totalDistanceKm : Number(distance.replace(',', '.'));
  const seconds = route.totalDurationSeconds > 0 ? route.totalDurationSeconds : (/^\d+:[0-5]\d$/.test(time) ? Number(time.split(':')[0]) * 60 + Number(time.split(':')[1]) : 0);
  const submit = async () => {
    if (lock.current) return;
    if (rpe === '' || !Number.isInteger(Number(rpe)) || Number(rpe) < 0 || Number(rpe) > 10) { setError('Preencha a PSE de 0 a 10.'); return; }
    if (!Number.isFinite(km) || km <= 0 || seconds <= 0) { setError('Preencha a distância e o tempo real do treino.'); return; }
    lock.current = true; setSaving(true); setError('');
    const chosenShoe = (shoes || []).find((s) => s.id === selectedShoeId);
    const normalizedWeather = normalizeWorkoutWeather(weather);
    try {
      await onConfirm({
        ...route,
        totalDistanceKm: km,
        totalDurationSeconds: seconds,
        avgPace: formatPace(seconds, km),
        shoeId: chosenShoe ? chosenShoe.id : undefined,
        shoeName: chosenShoe ? formatShoeLabel(chosenShoe) : undefined,
        ...(normalizedWeather ? { weather: normalizedWeather } : {}),
        completion: { rpe: Number(rpe), observations: observations.trim() },
      });
    } catch (err) {
      console.warn('[WorkoutCompletionReview] Erro ao salvar treino:', err);
      setError(formatWorkoutSaveErrorMessage(err));
    }
    finally { lock.current = false; setSaving(false); }
  };
  return createPortal(<div role="dialog" aria-modal="true" aria-labelledby="completion-title" className="fixed inset-0 z-[20000] overflow-y-auto bg-slate-950 p-4 sm:p-6">
    <div className="max-w-lg mx-auto space-y-5 pb-8 text-slate-200">
      <button type="button" disabled={saving} onClick={onBack} className="text-[10px] font-black uppercase italic tracking-widest p-2 text-slate-300">Voltar</button>
      <div><h2 id="completion-title" className="text-xl font-black uppercase italic tracking-tight text-white">Salvar treino</h2>
        <p className="text-xs text-slate-400 mt-2">Confira as métricas, preencha sua PSE e registre como foi a corrida.</p></div>
      <RunMetricsGrid route={route} distanceKm={km} durationSeconds={seconds} />
      <p className="text-[10px] text-slate-400">{route.cadenceSource === 'phone_accelerometer' ? 'Cadência estimada pelo acelerômetro do celular.' : route.cadenceSource === 'gpx' ? 'Cadência importada; unidade conforme o arquivo GPX.' : 'Cadência não disponível: nenhum dado de passadas foi registrado.'} Pace atual é o ritmo recente; pace geral usa tempo ÷ distância. No GPS ao vivo, as pausas manuais são excluídas. Calorias e elevação são estimativas.</p>
      {intervalReport && (
        <div className="space-y-3">
          <IntervalMetricsTriggerCard
            report={intervalReport}
            workoutTitle={workoutDescription || workoutType}
            workoutAvgHeartRate={route.avgHeartRate}
            workoutMaxHeartRate={route.maxHeartRate}
            isLight={false}
          />
          <div className="rounded-2xl border border-white/10 bg-slate-900/90 p-3 sm:p-4 space-y-2">
            <p className="text-[10px] font-black uppercase italic tracking-wider text-emerald-400">
              Parciais Tiro a Tiro ({intervalReport.intervals.length}x)
            </p>
            <IntervalSplitsTable
              report={intervalReport}
              isLight={false}
              workoutAvgHeartRate={route.avgHeartRate}
              workoutMaxHeartRate={route.maxHeartRate}
              showHeartRateCards={true}
              showModeToggle={true}
              showSummaryStrip={true}
            />
          </div>
        </div>
      )}
      {!(route.totalDistanceKm > 0) && <label className="block text-xs font-bold text-slate-300">Distância real (km)<input aria-label="Distância real (km)" className="pro-input block w-full mt-2" inputMode="decimal" value={distance} onChange={e => setDistance(e.target.value)} /></label>}
      {!(route.totalDurationSeconds > 0) && <label className="block text-xs font-bold text-slate-300">Tempo real (minutos:segundos)<input aria-label="Tempo real (minutos:segundos)" className="pro-input block w-full mt-2" placeholder="30:00" value={time} onChange={e => setTime(e.target.value)} /></label>}
      {!!route.points?.length && <WorkoutMap points={route.points} height="180px" />}
      {!!route.kmSplits?.length && <details><summary className="pro-label cursor-pointer">Parciais por quilômetro ({route.kmSplits.length})</summary><div className="space-y-2">{route.kmSplits.map((split, index) => <p key={index} className="text-xs text-slate-300">KM {split.km} · {split.pace}/km · {formatDuration(split.durationSeconds)}{split.avgHeartRate ? ` · ${split.avgHeartRate} bpm` : ''}</p>)}</div></details>}
      {shoes && shoes.length > 0 && isRunningShoeWorkout(workoutType) && (
        <ShoeSelectorField
          shoes={shoes}
          plan={plan}
          archivedPlans={archivedPlans}
          value={selectedShoeId}
          onChange={setSelectedShoeId}
          workoutType={workoutType}
          isLight={false}
          disabled={saving}
        />
      )}
      <WorkoutWeatherField
        value={weather}
        onChange={setWeather}
        coords={firstCoord}
        recordedAt={route.recordedAt}
        autoFetchOnMount={Boolean(firstCoord && !route.weather)}
        isLight={false}
        disabled={saving}
      />
      <RpeSelector value={rpe} disabled={saving} onChange={value => { setRpe(value); setError(''); }} />
      <label className="block text-xs font-black uppercase italic tracking-wide text-slate-300">Observações<textarea aria-label="Observações" value={observations} onChange={e => { setObservations(e.target.value); setError(''); }} className="pro-input block w-full mt-2 min-h-24" placeholder="Como você se sentiu? Dor, cansaço, clima ou outros detalhes." maxLength={3000} /></label>
      {error && <p role="alert" className="text-red-400 text-sm font-semibold">{error}</p>}
      <button type="button" disabled={saving} onClick={submit} className="w-full rounded-2xl bg-emerald-700 text-white px-5 py-4 text-xs font-black uppercase italic tracking-widest disabled:opacity-50">{saving ? 'Salvando…' : 'Postar treino'}</button>
      <p className="text-center text-[10px] text-slate-400">Salva o treino e abre a tela para criar sua postagem.</p>
    </div>
  </div>, document.body);
}
