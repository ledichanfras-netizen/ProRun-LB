import { TelemetryExplorer } from './TelemetryExplorer';
import React, { useState } from 'react';
import {
  HeartPulse,
  Activity,
  Footprints,
  Mountain,
  Trophy,
  TrendingUp,
  Layers,
  Timer,
} from 'lucide-react';
import { KmSplit, TelemetryPoint } from '../utils/runningMetrics';
import type { IntervalWorkoutMetricsReport } from '../utils/intervalMetrics';
import { IntervalSplitsTable } from './IntervalSplitsTable';

interface WorkoutTelemetryChartsProps {
  kmSplits?: KmSplit[];
  telemetrySamples?: TelemetryPoint[];
  intervalReport?: IntervalWorkoutMetricsReport | null;
  avgPace?: string;
  avgHeartRate?: number;
  maxHeartRate?: number;
  avgCadence?: number;
  maxCadence?: number;
  calories?: number;
  elevationGainMeters?: number;
  totalDistanceKm?: number;
  totalDurationSeconds?: number;
  isLight?: boolean;
}

export const WorkoutTelemetryCharts: React.FC<WorkoutTelemetryChartsProps> = ({
  kmSplits = [],
  telemetrySamples = [],
  intervalReport = null,
  avgPace = '--:--',
  avgHeartRate,
  maxHeartRate,
  avgCadence,
  maxCadence,
  calories,
  elevationGainMeters,
  totalDistanceKm = 0,
  totalDurationSeconds = 0,
  isLight = false
}) => {
  const hasIntervals = !!(intervalReport && intervalReport.hasIntervals);
  const [activeTab, setActiveTab] = useState<'tiros' | 'splits' | 'pace' | 'cadence' | 'elevation' | 'heartRate'>(
    hasIntervals ? 'tiros' : 'splits'
  );

  // Find best (fastest) full 1 km split, avoiding partial tail splits and GPS spike artifacts
  const bestSplitIndex = (() => {
    const validFullIdx = kmSplits.reduce((bestIdx, split, idx, arr) => {
      const isFullKm = Number.isInteger(split.km) && split.paceSeconds >= 150 && split.paceSeconds <= 1200;
      if (!isFullKm) return bestIdx;
      if (bestIdx === -1) return idx;
      return split.paceSeconds < arr[bestIdx].paceSeconds ? idx : bestIdx;
    }, -1);
    if (validFullIdx !== -1) return validFullIdx;
    return kmSplits.reduce((bestIdx, split, idx, arr) => {
      if (split.paceSeconds < 120) return bestIdx;
      if (bestIdx === -1) return idx;
      return split.paceSeconds < arr[bestIdx].paceSeconds ? idx : bestIdx;
    }, -1);
  })();

  // Format seconds to mm:ss for axis & tooltip
  const formatSecToMinSec = (sec: number) => {
    if (!Number.isFinite(sec) || sec < 0) return '--:--';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Format pace axis tick
  const paceTickFormatter = (sec: number) => {
    return formatSecToMinSec(sec);
  };

  // Distance tick formatter
  const distTickFormatter = (km: number) => {
    return `${km}k`;
  };

  const hasTelemetry = telemetrySamples && telemetrySamples.length > 1;
  const hasSplits = kmSplits && kmSplits.length > 0;

  return (
    <div className={`rounded-2xl border transition-all overflow-hidden ${
      isLight ? 'bg-white border-slate-200' : 'bg-slate-900/90 border-white/10'
    }`}>
      {/* Header com Navegação de Métricas Esportivas */}
      <div className={`p-3 sm:p-4 border-b flex flex-wrap items-center justify-between gap-2 ${
        isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/5'
      }`}>
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <h4 className={`text-xs sm:text-sm font-black uppercase italic tracking-tight ${
              isLight ? 'text-slate-900' : 'text-white'
            }`}>
              Telemetria & Gráficos de Performance
            </h4>
            <p className="text-[10px] text-slate-400 font-medium">
              Parciais, frequência cardíaca e comparação de métricas
            </p>
          </div>
        </div>

        {/* Abas */}
        <div className={`flex flex-wrap items-center p-1 rounded-xl border text-[11px] font-bold ${
          isLight ? 'bg-slate-100 border-slate-300' : 'bg-slate-950/60 border-white/10'
        }`}>
          {hasIntervals && intervalReport && (
            <button
              type="button"
              onClick={() => setActiveTab('tiros')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'tiros'
                  ? 'bg-emerald-500 text-white shadow-xs font-black'
                  : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              <span>Tiros ({intervalReport.intervals.length}x)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('splits')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'splits'
                ? 'bg-emerald-500 text-white shadow-xs font-black'
                : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Parciais ({kmSplits.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pace')}
            disabled={!hasTelemetry}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'pace'
                ? 'bg-emerald-500 text-white shadow-xs font-black'
                : hasTelemetry
                ? isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
                : 'opacity-40 cursor-not-allowed text-slate-500'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Ritmo</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cadence')}
            disabled={!hasTelemetry}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'cadence'
                ? 'bg-emerald-500 text-white shadow-xs font-black'
                : hasTelemetry
                ? isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
                : 'opacity-40 cursor-not-allowed text-slate-500'
            }`}
          >
            <Footprints className="w-3.5 h-3.5" />
            <span>Cadência</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('elevation')}
            disabled={!hasTelemetry}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'elevation'
                ? 'bg-emerald-500 text-white shadow-xs font-black'
                : hasTelemetry
                ? isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
                : 'opacity-40 cursor-not-allowed text-slate-500'
            }`}
          >
            <Mountain className="w-3.5 h-3.5" />
            <span>Elevação</span>
          </button>
          <button type="button" aria-pressed={activeTab==='heartRate'} onClick={()=>setActiveTab('heartRate')} className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 ${activeTab==='heartRate'?'bg-emerald-700 text-white':isLight?'text-slate-700':'text-slate-200'}`}><HeartPulse className="w-3.5 h-3.5"/>FC</button>
        </div>
      </div>

      {/* Resumo Rápido Superior */}
      <div className={`grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 sm:p-4 border-b ${
        isLight ? 'bg-slate-50/50 border-slate-100' : 'bg-white/[0.02] border-white/5'
      }`}>
        <div className={`p-2.5 rounded-xl border ${
          isLight ? 'bg-white border-slate-200' : 'bg-white/5 border-white/5'
        }`}>
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block mb-0.5">
            Ritmo Médio
          </span>
          <span className={`text-base font-black font-mono italic ${
            isLight ? 'text-emerald-700' : 'text-emerald-400'
          }`}>
            {avgPace} <span className="text-[10px] font-bold">/km</span>
          </span>
        </div>

        <div className={`p-2.5 rounded-xl border ${
          isLight ? 'bg-white border-slate-200' : 'bg-white/5 border-white/5'
        }`}>
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block mb-0.5">
            Cadência Média
          </span>
          <span className={`text-base font-black font-mono italic ${
            isLight ? 'text-purple-700' : 'text-purple-400'
          }`}>
            {avgCadence ? `${avgCadence} SPM` : 'Não informado'}
          </span>
        </div>

        <div className={`p-2.5 rounded-xl border ${
          isLight ? 'bg-white border-slate-200' : 'bg-white/5 border-white/5'
        }`}>
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block mb-0.5">
            Calorias Estimadas
          </span>
          <span className={`text-base font-black font-mono italic ${
            isLight ? 'text-orange-700' : 'text-orange-400'
          }`}>
            {calories ? `${calories} kcal` : '--'}
          </span>
        </div>

        <div className={`p-2.5 rounded-xl border ${
          isLight ? 'bg-white border-slate-200' : 'bg-white/5 border-white/5'
        }`}>
          <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block mb-0.5">
            Ganho de Elevação
          </span>
          <span className={`text-base font-black font-mono italic ${
            isLight ? 'text-blue-700' : 'text-blue-400'
          }`}>
            +{elevationGainMeters || 0}m
          </span>
        </div>
      </div>

      {activeTab !== 'tiros' && (
        <div className={`grid grid-cols-2 gap-2 p-3 sm:px-4 border-b ${isLight?'border-slate-200':'border-white/10'}`}>
          {[['FC média',avgHeartRate],['FC máxima',maxHeartRate]].map(([label,value])=><div key={String(label)} className={`rounded-xl border p-2.5 min-w-0 ${isLight?'bg-rose-50 border-rose-100':'bg-rose-950/20 border-rose-500/20'}`}><span className="block text-[9px] font-black uppercase text-slate-400">{label}</span><strong className={`text-base font-mono ${isLight?'text-rose-700':'text-rose-300'}`}>{typeof value==='number'&&Number.isFinite(value)&&value>0?`${Math.round(value)} bpm`:'Não informada'}</strong></div>)}
        </div>
      )}

      {/* Conteúdo da Aba */}
      <div className="p-3 sm:p-4">
        {/* ABA: TABELA DE PARCIAIS TIRO POR TIRO (ESTILO KM + FC) */}
        {activeTab === 'tiros' && intervalReport && (
          <IntervalSplitsTable
            report={intervalReport}
            isLight={isLight}
            workoutAvgHeartRate={avgHeartRate}
            workoutMaxHeartRate={maxHeartRate}
            showHeartRateCards={true}
            showModeToggle={true}
            showSummaryStrip={true}
          />
        )}

        {/* ABA: TABELA DE PARCIAIS POR KM */}
        {activeTab === 'splits' && (
          <div className="space-y-3">
            {hasSplits ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className={`text-[9px] font-black uppercase tracking-wider border-b ${
                      isLight ? 'text-slate-500 border-slate-200' : 'text-slate-400 border-white/10'
                    }`}>
                      <th className="pb-2 pl-2 pr-3 whitespace-nowrap">Quilômetro</th>
                      <th className="pb-2 px-2 whitespace-nowrap">Tempo Parcial</th>
                      <th className="pb-2 px-2 whitespace-nowrap">Ritmo (Pace)</th>
                      <th className="pb-2 px-2 whitespace-nowrap">FC Média</th>
                      <th className="pb-2 px-2 whitespace-nowrap">Cadência Média</th>
                      <th className="pb-2 px-2 whitespace-nowrap">Calorias</th>
                      <th className="pb-2 text-right pl-2 pr-2 whitespace-nowrap">Tempo Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono text-xs">
                    {kmSplits.map((split, idx) => {
                      const isBest = idx === bestSplitIndex && kmSplits.length > 1;
                      return (
                        <tr
                          key={split.km}
                          className={`transition-colors ${
                            isBest
                              ? isLight ? 'bg-emerald-50/80 font-bold' : 'bg-emerald-500/10 font-bold'
                              : isLight ? 'hover:bg-slate-50' : 'hover:bg-white/[0.02]'
                          }`}
                        >
                          <td className="py-2.5 pl-2 pr-3 font-bold flex items-center gap-1.5 whitespace-nowrap">
                            <span className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] ${
                              isBest 
                                ? 'bg-emerald-500 text-white' 
                                : isLight ? 'bg-slate-200 text-slate-700' : 'bg-white/10 text-slate-300'
                            }`}>
                              {split.km}
                            </span>
                            <span className={isLight ? 'text-slate-800' : 'text-white'}>KM {split.km}</span>
                            {isBest && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[8px] bg-emerald-500 text-white font-black uppercase tracking-tighter">
                                <Trophy className="w-2.5 h-2.5" /> Melhor KM
                              </span>
                            )}
                          </td>
                          <td className={`py-2.5 px-2 whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                            {formatSecToMinSec(split.durationSeconds)}
                          </td>
                          <td className={`py-2.5 px-2 font-bold whitespace-nowrap ${
                            isBest 
                              ? isLight ? 'text-emerald-700' : 'text-emerald-400' 
                              : isLight ? 'text-amber-700' : 'text-amber-400'
                          }`}>
                            {split.pace} /km
                          </td>
                          <td className={`py-2.5 px-2 font-bold whitespace-nowrap ${isLight ? 'text-rose-700' : 'text-rose-400'}`}>
                            {split.avgHeartRate ? `${split.avgHeartRate} bpm` : '--'}
                          </td>
                          <td className={`py-2.5 px-2 whitespace-nowrap ${isLight ? 'text-purple-700' : 'text-purple-400'}`}>
                            {split.avgCadence ? `${split.avgCadence} SPM` : '--'}
                          </td>
                          <td className={`py-2.5 px-2 whitespace-nowrap ${isLight ? 'text-orange-700' : 'text-orange-400'}`}>
                            {split.calories ? `${split.calories} kcal` : '--'}
                          </td>
                          <td className={`py-2.5 pl-2 pr-2 text-right text-slate-400 whitespace-nowrap`}>
                            {formatSecToMinSec(split.splitTimeSeconds)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-8 text-center text-slate-400 text-xs">
                <Footprints className="w-8 h-8 mx-auto mb-2 opacity-40 text-emerald-400" />
                <p className="font-bold">Nenhuma parcial de KM registrada ainda.</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Corra pelo menos 1 km com o GPS para gerar o histórico de parciais e alertas de voz.
                </p>
              </div>
            )}
          </div>
        )}

        {activeTab !== 'splits' && activeTab !== 'tiros' && <TelemetryExplorer samples={telemetrySamples} metric={activeTab==='heartRate'?'heartRate':activeTab==='cadence'?'cadenceSpm':activeTab==='elevation'?'altitudeMeters':'paceSeconds'} isLight={isLight} totalDistanceKm={totalDistanceKm} totalDurationSeconds={totalDurationSeconds}/>}
      </div>
    </div>
  );
};
