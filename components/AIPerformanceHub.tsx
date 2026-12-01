import React, { useMemo } from 'react';
import {
  Activity as ActivityIcon,
  Zap
} from 'lucide-react';
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer
} from 'recharts';
import { Athlete } from '../types';

interface AIPerformanceHubProps {
  athlete: Athlete;
  isAnalyzing?: boolean;
  onAnalyze?: () => void;
  canAnalyze?: boolean;
  unifiedReadinessScore?: number;
}

export const AIPerformanceHub: React.FC<AIPerformanceHubProps> = ({
  athlete,
  isAnalyzing = false,
  onAnalyze = () => {},
  canAnalyze = false,
  unifiedReadinessScore
}) => {
  const radarData = useMemo(() => {
    if (!athlete.metrics.physicalCapabilities) return [];
    const caps = athlete.metrics.physicalCapabilities;
    return [
      { subject: 'Aeróbica', A: caps.aerobic, fullMark: 100 },
      { subject: 'Anaeróbica', A: caps.anaerobic, fullMark: 100 },
      { subject: 'Força', A: caps.strength, fullMark: 100 },
      { subject: 'Velocidade', A: caps.speed, fullMark: 100 },
      { subject: 'Flexibilidade', A: caps.flexibility, fullMark: 100 },
      { subject: 'Resistência', A: caps.endurance, fullMark: 100 },
    ];
  }, [athlete]);

  const displayedReadiness =
    typeof unifiedReadinessScore === 'number'
      ? unifiedReadinessScore
      : athlete.metrics.readinessScore;

  const fallbackAnalysis = canAnalyze
    ? "Clique em 'Atualizar IA' para gerar um relatório detalhado baseado nos treinos recentes e métricas fisiológicas."
    : 'A síntese técnica do treinador será atualizada aqui conforme seus treinos e check-ins da semana forem registrados.';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 min-w-0 [&>*]:min-w-0 items-stretch">
      <div className="lg:col-span-2 bg-white dark:bg-slate-900 text-slate-900 dark:text-white p-5 sm:p-8 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-800 relative overflow-hidden group flex flex-col justify-between">
        <div className="absolute top-0 right-0 p-12 opacity-5 dark:opacity-10 group-hover:opacity-15 transition-opacity text-slate-900 dark:text-white pointer-events-none">
          <ActivityIcon className="w-64 h-64" />
        </div>

        <div className="relative z-10">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div>
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tracking-tight">
                Diagnóstico de Performance
              </span>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {canAnalyze
                  ? 'Síntese fisiológica e recomendações para prescrição'
                  : 'Visão integrada de desempenho, fadiga e prevenção de lesão'}
              </p>
            </div>
            {canAnalyze && (
              <button
                type="button"
                onClick={onAnalyze}
                disabled={isAnalyzing}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 min-h-[40px] rounded-xl font-bold text-xs flex items-center gap-2 transition-colors disabled:opacity-50 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
              >
                <Zap className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-pulse' : ''}`} />
                {isAnalyzing ? 'Analisando...' : 'Atualizar IA'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6 mb-6">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Performance</p>
              <div className="flex items-baseline gap-1 tabular-nums">
                <span className="text-3xl sm:text-4xl font-black text-emerald-600 dark:text-emerald-400">
                  {athlete.metrics.performanceScore ?? '--'}
                </span>
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">/100</span>
              </div>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Fadiga</p>
              <div className="flex items-baseline gap-1 tabular-nums">
                <span className="text-3xl sm:text-4xl font-black text-amber-600 dark:text-amber-400">
                  {athlete.metrics.fatigueScore ?? '--'}
                </span>
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">/100</span>
              </div>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Prontidão</p>
              <div className="flex items-baseline gap-1 tabular-nums">
                <span className="text-3xl sm:text-4xl font-black text-sky-600 dark:text-sky-400">
                  {displayedReadiness ?? '--'}
                </span>
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">/100</span>
              </div>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Risco de lesão</p>
              <div className="flex items-baseline gap-1 tabular-nums">
                <span className={`text-3xl sm:text-4xl font-black ${(athlete.metrics.injuryRiskScore || 0) > 60 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}`}>
                  {athlete.metrics.injuryRiskScore ?? '--'}
                </span>
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">/100</span>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/60 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/60">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
              {athlete.metrics.aiAnalysis || fallbackAnalysis}
            </p>
          </div>
        </div>
      </div>

      <div data-capacity-radar className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white p-5 sm:p-6 rounded-3xl shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center">
        <div className="w-full flex items-center justify-between mb-2">
          <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300">Radar de Capacidades</h3>
          <span className="text-xs text-slate-400 tabular-nums">0–100</span>
        </div>
        <div style={{ height: 250, width: '100%', minWidth: 0 }}>
          {radarData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <RadarChart cx="50%" cy="50%" outerRadius="58%" data={radarData} margin={{ top: 12, right: 8, bottom: 12, left: 8 }}>
                <PolarGrid stroke="#94a3b8" strokeOpacity={0.4} />
                <PolarAngleAxis
                  dataKey="subject"
                  tick={(props: any) => (
                    <text x={props.x} y={props.y} textAnchor="middle" dominantBaseline="middle" fill="currentColor" fontSize={11} fontWeight={700}>
                      {props.payload.value}
                    </text>
                  )}
                  className="text-slate-700 dark:text-slate-300"
                />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                <Radar
                  name="Atleta"
                  dataKey="A"
                  stroke="#10b981"
                  fill="#10b981"
                  fillOpacity={0.55}
                />
              </RadarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 text-xs text-center px-4">
              <p className="font-semibold">Radar aguardando diagnóstico</p>
              <p className="text-[11px] mt-1 opacity-80">
                {canAnalyze ? 'Clique em "Atualizar IA" para gerar o perfil de capacidades.' : 'Disponível assim que o treinador atualizar sua avaliação.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
