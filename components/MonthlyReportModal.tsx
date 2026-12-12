import React, { useState } from 'react';
import {
  X,
  Copy,
  Check,
  Printer,
  Award,
  Activity,
  Target,
  Flame,
  Clock,
  Gauge,
  Download,
  Loader2,
  Trophy,
} from 'lucide-react';
import { buildMonthlyEvolutionReport, formatHoursMinutes } from '../utils/athleteInsights';
import { exportElementAsImage } from '../utils/exporter';
import { AthletePhoto } from './AthletePhoto';
import type { Athlete, AthletePlan } from '../types';

interface MonthlyReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  athlete: Athlete;
  plan?: AthletePlan | null;
  today: string;
  isLight: boolean;
}

export const MonthlyReportModal: React.FC<MonthlyReportModalProps> = ({
  isOpen,
  onClose,
  athlete,
  plan,
  today,
  isLight,
}) => {
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [copied, setCopied] = useState(false);
  const [downloadingCard, setDownloadingCard] = useState(false);
  const [downloadedCard, setDownloadedCard] = useState(false);

  if (!isOpen) return null;

  const report = buildMonthlyEvolutionReport(athlete, plan, today, selectedMonth);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(report.shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadCard = async () => {
    if (downloadingCard) return;
    setDownloadingCard(true);
    try {
      const safeName = report.athleteName.replace(/\s+/g, '_');
      const result = await exportElementAsImage(
        'monthly-evolution-share-card',
        `ProRun_LB_${safeName}_${report.monthKey}`,
        { format: 'png', transparent: false, scale: 2, backgroundColor: '#020617' }
      );
      if (result.success) {
        setDownloadedCard(true);
        setTimeout(() => setDownloadedCard(false), 2500);
      }
    } finally {
      setDownloadingCard(false);
    }
  };

  const surface = isLight
    ? 'bg-white text-slate-900 border-slate-200'
    : 'bg-slate-900 text-slate-100 border-slate-800';
  const metricCard = isLight
    ? 'bg-slate-50/90 border-slate-200 text-slate-900'
    : 'bg-slate-950/70 border-slate-800 text-slate-100';
  const muted = isLight ? 'text-slate-600' : 'text-slate-400';

  const workoutsShortLabel =
    report.workoutsCompleted === 1
      ? '1 treino'
      : `${report.workoutsCompleted} treinos`;

  const volumePct =
    report.plannedKm > 0
      ? Math.min(100, Math.round((report.totalKm / report.plannedKm) * 100))
      : report.totalKm > 0
      ? 100
      : 0;
  const volumeDiff =
    report.plannedKm > 0 ? Math.round((report.totalKm - report.plannedKm) * 10) / 10 : null;

  const volumeDescription =
    report.plannedKm > 0
      ? `de ${report.plannedKm.toFixed(1)} km previstos${
          volumeDiff !== null && volumeDiff !== 0
            ? ` (${volumeDiff > 0 ? `+${volumeDiff.toFixed(1)}` : volumeDiff.toFixed(1)} km)`
            : ''
        }`
      : report.workoutsCompleted > 0
      ? 'Total registrado em corrida no mês'
      : 'Nenhuma corrida registrada neste mês';

  const adherenceDescription =
    report.plannedWorkouts > 0
      ? `${report.completedPlanned} de ${report.plannedWorkouts} ${
          report.plannedWorkouts === 1 ? 'treino prescrito concluído' : 'treinos prescritos concluídos'
        }`
      : report.workoutsCompleted > 0
      ? `${report.workoutsCompleted} ${
          report.workoutsCompleted === 1 ? 'sessão concluída' : 'sessões concluídas'
        } no mês`
      : 'Nenhum treino prescrito para o período';

  const paceDescription =
    report.totalMinutes > 0
      ? `${formatHoursMinutes(report.totalMinutes)} totais em movimento`
      : 'Sem tempo de corrida registrado';

  const zoneColorClass =
    report.zoneAdherencePct === null
      ? isLight
        ? 'text-slate-400'
        : 'text-slate-500'
      : report.zoneAdherencePct >= 75
      ? isLight
        ? 'text-emerald-700'
        : 'text-emerald-400'
      : report.zoneAdherencePct >= 50
      ? isLight
        ? 'text-amber-700'
        : 'text-amber-400'
      : isLight
      ? 'text-rose-700'
      : 'text-rose-400';

  const zoneBarClass =
    report.zoneAdherencePct === null
      ? 'bg-slate-400'
      : report.zoneAdherencePct >= 75
      ? 'bg-emerald-500'
      : report.zoneAdherencePct >= 50
      ? 'bg-amber-500'
      : 'bg-rose-500';

  const zoneDescription =
    report.zoneAdherencePct === null
      ? 'Sem dados de ritmo ou FC para avaliar zonas'
      : report.zoneAdherencePct >= 75
      ? 'Excelente controle das zonas de treino prescritas'
      : report.zoneAdherencePct >= 50
      ? 'Controle moderado · atenção ao ritmo alvo'
      : 'Abaixo do alvo · ajustar ritmo nas sessões';

  const readinessDescription =
    report.avgReadiness === null
      ? 'Sem check-ins de prontidão no período'
      : report.avgRpe !== null
      ? `PSE médio ${report.avgRpe}/10 · Bem-estar diário`
      : report.avgReadiness >= 75
      ? 'Boa recuperação física ao longo do mês'
      : report.avgReadiness >= 55
      ? 'Recuperação moderada · monitorar fadiga'
      : 'Prontidão baixa · atenção à recuperação';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="monthly-report-title"
    >
      <div className={`w-full max-w-2xl rounded-3xl border shadow-2xl overflow-hidden my-auto ${surface}`}>
        {/* Modal Header */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 sm:py-5 border-b ${
            isLight ? 'border-slate-100 bg-slate-50/60' : 'border-slate-800 bg-slate-950/40'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 logo-box bg-[#020617] rounded-xl border border-emerald-500/40 flex items-center justify-center overflow-hidden shadow-sm">
              <img
                src="/logo.png?v=11"
                alt="ProRun LB"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Relatório Mensal de Evolução
              </p>
              <h2 id="monthly-report-title" className="text-lg sm:text-xl font-black tracking-tight truncate">
                {report.athleteName}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <input
              type="month"
              value={selectedMonth}
              max={today.slice(0, 7)}
              onChange={(e) => setSelectedMonth(e.target.value || today.slice(0, 7))}
              aria-label="Selecionar mês do relatório"
              className={`min-w-[152px] rounded-xl border px-3 py-2 text-xs font-bold tabular-nums min-h-[44px] ${
                isLight
                  ? 'bg-white border-slate-200 text-slate-800'
                  : 'bg-slate-800 border-slate-700 text-slate-100'
              }`}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar relatório mensal"
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors cursor-pointer shrink-0 ${
                isLight
                  ? 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {/* Card Visual Compartilhável (Instagram / WhatsApp) — Padrão ProRun LB */}
          <div
            id="monthly-evolution-share-card"
            data-export-card="true"
            className="rounded-3xl bg-gradient-to-br from-[#020617] via-[#071426] to-[#04281e] text-white p-5 sm:p-6 border border-emerald-500/35 shadow-xl space-y-5"
          >
            {/* Card Top Brand + Athlete */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <AthletePhoto
                  name={athlete.name}
                  src={athlete.profilePhoto}
                  className="w-13 h-13 sm:w-14 sm:h-14 text-lg rounded-2xl border-2 border-emerald-400/50 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-[10.5px] font-black uppercase tracking-[0.14em] text-emerald-400">
                    Resumo Mensal de Performance
                  </p>
                  <h3 className="text-lg sm:text-xl font-black text-white tracking-tight truncate mt-0.5">
                    {report.athleteName}
                  </h3>
                  <p className="text-xs font-medium text-slate-300 mt-0.5">
                    {report.monthLabel}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                <div className="text-right">
                  <p className="text-xs sm:text-sm font-black tracking-tight italic uppercase text-white whitespace-nowrap">
                    PRORUN <span className="text-emerald-400">LB</span>
                  </p>
                  {report.goalLabel && (
                    <p className="text-[11px] font-semibold text-emerald-200/85 max-w-[160px] truncate mt-0.5">
                      {report.goalLabel}
                    </p>
                  )}
                </div>
                <div
                  data-logo-box="true"
                  className="w-9 h-9 rounded-xl bg-[#020617] border border-emerald-500/40 overflow-hidden shrink-0 flex items-center justify-center"
                >
                  <img
                    src="/logo.png?v=11"
                    alt="ProRun LB"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>
            </div>

            {/* Primary 3 KPI Blocks (2+1 responsive on mobile so numbers never wrap mid-digit) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="col-span-2 sm:col-span-1 rounded-2xl bg-slate-900/75 border border-emerald-500/25 p-4 flex flex-col justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300/90">
                  Volume no mês
                </p>
                <div className="mt-1.5">
                  <p className="text-3xl sm:text-2xl font-black tabular-nums text-emerald-400 whitespace-nowrap leading-none">
                    {report.totalKm.toFixed(1)}{' '}
                    <span className="text-xs font-bold text-slate-200">km</span>
                  </p>
                  <p className="text-[11px] text-slate-300 tabular-nums mt-1.5">
                    {report.plannedKm > 0
                      ? `Meta: ${report.plannedKm.toFixed(1)} km`
                      : 'Corrida registrada'}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-3.5 sm:p-4 flex flex-col justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Adesão
                </p>
                <div className="mt-1.5">
                  <p className="text-2xl font-black tabular-nums text-white whitespace-nowrap leading-none">
                    {report.adherencePct}%
                  </p>
                  <p className="text-[11px] text-slate-300 tabular-nums mt-1.5 whitespace-nowrap">
                    {workoutsShortLabel}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-3.5 sm:p-4 flex flex-col justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Ritmo médio
                </p>
                <div className="mt-1.5">
                  <p className="text-xl sm:text-2xl font-black tabular-nums text-white whitespace-nowrap leading-none">
                    {report.avgPaceStr || '--:--/km'}
                  </p>
                  <p className="text-[11px] text-slate-300 tabular-nums mt-1.5 whitespace-nowrap">
                    {report.totalMinutes > 0 ? formatHoursMinutes(report.totalMinutes) : 'Sem tempo'}
                  </p>
                </div>
              </div>
            </div>

            {/* Card Bottom Telemetry Bar */}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-3 border-t border-white/10 text-xs text-slate-300 tabular-nums">
              <span className="whitespace-nowrap">
                Índice de Corrida:{' '}
                <strong className="font-black text-white">{report.vdot}</strong>
              </span>
              <span className="whitespace-nowrap">
                Fidelidade de zona:{' '}
                <strong className="font-black text-emerald-400">
                  {report.zoneAdherencePct !== null ? `${report.zoneAdherencePct}%` : '--'}
                </strong>
              </span>
              {report.avgReadiness !== null && (
                <span className="whitespace-nowrap">
                  Prontidão média:{' '}
                  <strong className="font-black text-white">{report.avgReadiness}%</strong>
                </span>
              )}
            </div>
          </div>

          {/* Analytical Breakdown Grid (6 Cards with Rich Descriptions & Colors) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {/* 1. Volume Executado */}
            <div className={`p-4 rounded-2xl border space-y-2 ${metricCard}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                  <Activity className="w-4 h-4 shrink-0" /> Volume executado
                </span>
                {report.plannedKm > 0 && (
                  <span className="text-[11px] font-black tabular-nums text-emerald-700 dark:text-emerald-400">
                    {Math.round((report.totalKm / report.plannedKm) * 100)}%
                  </span>
                )}
              </div>
              <p className="text-2xl font-black tabular-nums whitespace-nowrap">
                {report.totalKm.toFixed(1)} <span className="text-xs font-bold">km</span>
              </p>
              <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${volumePct}%` }}
                />
              </div>
              <p className={`text-[11px] leading-snug tabular-nums ${muted}`}>{volumeDescription}</p>
            </div>

            {/* 2. Adesão ao Plano */}
            <div className={`p-4 rounded-2xl border space-y-2 ${metricCard}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-sky-600 dark:text-sky-400 flex items-center gap-1.5">
                  <Target className="w-4 h-4 shrink-0" /> Adesão ao plano
                </span>
              </div>
              <p className="text-2xl font-black tabular-nums whitespace-nowrap">
                {report.adherencePct}%
              </p>
              <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
                <div
                  className="h-full rounded-full bg-sky-500 transition-all"
                  style={{ width: `${Math.min(100, report.adherencePct)}%` }}
                />
              </div>
              <p className={`text-[11px] leading-snug tabular-nums ${muted}`}>{adherenceDescription}</p>
            </div>

            {/* 3. Tempo & Ritmo */}
            <div className={`p-4 rounded-2xl border space-y-2 ${metricCard}`}>
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                <Clock className="w-4 h-4 shrink-0" /> Tempo &amp; Ritmo
              </div>
              <p className="text-2xl font-black tabular-nums whitespace-nowrap">
                {report.avgPaceStr || '--:--/km'}
              </p>
              <p className={`text-[11px] leading-snug tabular-nums ${muted}`}>{paceDescription}</p>
              <p className={`text-[10.5px] leading-snug ${muted}`}>
                Ritmo médio ponderado pelas sessões de corrida
              </p>
            </div>

            {/* 4. Índice de Corrida */}
            <div className={`p-4 rounded-2xl border space-y-2 ${metricCard}`}>
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                <Award className="w-4 h-4 shrink-0" /> Índice de Corrida
              </div>
              <p className="text-2xl font-black tabular-nums whitespace-nowrap">{report.vdot}</p>
              <p className={`text-[11px] leading-snug font-semibold ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                Nível {report.experienceLevel}
              </p>
              <p className={`text-[10.5px] leading-snug ${muted}`}>
                Referência aeróbica atual para cálculo das zonas
              </p>
            </div>

            {/* 5. Fidelidade de Zona */}
            <div className={`p-4 rounded-2xl border space-y-2 ${metricCard}`}>
              <div className="flex items-center gap-1.5 text-xs font-bold text-teal-600 dark:text-teal-400">
                <Gauge className="w-4 h-4 shrink-0" /> Fidelidade de zona
              </div>
              <p className={`text-2xl font-black tabular-nums whitespace-nowrap ${zoneColorClass}`}>
                {report.zoneAdherencePct !== null ? `${report.zoneAdherencePct}%` : '--'}
              </p>
              <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
                <div
                  className={`h-full rounded-full transition-all ${zoneBarClass}`}
                  style={{ width: `${report.zoneAdherencePct !== null ? Math.min(100, report.zoneAdherencePct) : 0}%` }}
                />
              </div>
              <p className={`text-[11px] leading-snug ${muted}`}>{zoneDescription}</p>
            </div>

            {/* 6. Prontidão & Esforço */}
            <div className={`p-4 rounded-2xl border space-y-2 ${metricCard}`}>
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                <Flame className="w-4 h-4 shrink-0" /> Prontidão &amp; Esforço
              </div>
              <p className="text-2xl font-black tabular-nums whitespace-nowrap">
                {report.avgReadiness !== null ? `${report.avgReadiness}%` : '--'}
              </p>
              <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-slate-200' : 'bg-slate-800'}`}>
                <div
                  className="h-full rounded-full bg-rose-500 transition-all"
                  style={{ width: `${report.avgReadiness !== null ? Math.min(100, report.avgReadiness) : 0}%` }}
                />
              </div>
              <p className={`text-[11px] leading-snug tabular-nums ${muted}`}>{readinessDescription}</p>
            </div>
          </div>

          {/* Destaque do Mês */}
          {report.bestSessionLabel && (
            <div
              className={`p-4 rounded-2xl border flex items-center gap-3.5 ${
                isLight
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-emerald-950/35 border-emerald-700/50 text-emerald-100'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isLight ? 'bg-emerald-600 text-white' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                }`}
              >
                <Trophy className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Destaque de ritmo do mês
                </p>
                <p className="text-sm sm:text-base font-black tabular-nums mt-0.5 truncate">
                  {report.bestSessionLabel}
                </p>
                <p className={`text-[11px] mt-0.5 ${isLight ? 'text-emerald-800/80' : 'text-emerald-200/75'}`}>
                  Sessão mais rápida com distância mínima de 3 km no período
                </p>
              </div>
            </div>
          )}

          {/* Texto pronto para compartilhamento */}
          <div className={`p-4 rounded-2xl border space-y-1.5 ${metricCard}`}>
            <p className={`text-[10.5px] font-black uppercase tracking-wider ${muted}`}>
              Texto formatado para envio
            </p>
            <div className={`text-xs leading-relaxed whitespace-pre-line font-medium ${muted}`}>
              {report.shareText}
            </div>
          </div>

          {/* Ações */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <button
              type="button"
              onClick={handleDownloadCard}
              disabled={downloadingCard}
              className="min-h-[44px] py-3 px-4 rounded-2xl bg-slate-900 dark:bg-emerald-500 hover:bg-black dark:hover:bg-emerald-400 text-white dark:text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {downloadingCard ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : downloadedCard ? (
                <Check className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {downloadingCard
                ? 'Gerando Card...'
                : downloadedCard
                ? 'Card baixado!'
                : 'Baixar Card (Imagem)'}
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copiado para WhatsApp!' : 'Copiar para WhatsApp'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className={`min-h-[44px] py-3 px-4 rounded-2xl border font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                isLight
                  ? 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  : 'border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Printer className="w-4 h-4" /> Imprimir / PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
