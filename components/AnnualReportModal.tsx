import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Loader2,
  Printer,
  X,
} from 'lucide-react';
import type { Athlete, AthletePlan } from '../types';
import { formatHoursMinutes } from '../utils/athleteInsights';
import { exportElementAsImage } from '../utils/exporter';
import { formatDistance } from '../utils/formatDistance';
import { buildAnnualVolumeReport, getAvailableVolumeYears } from '../utils/volumeControl';
import { AthletePhoto } from './AthletePhoto';

interface AnnualReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  athlete: Athlete;
  plan?: AthletePlan | null;
  today: string;
  isLight: boolean;
  initialYear?: number;
}

export const AnnualReportModal: React.FC<AnnualReportModalProps> = ({
  isOpen,
  onClose,
  athlete,
  plan,
  today,
  isLight,
  initialYear,
}) => {
  const availableYears = useMemo(
    () => getAvailableVolumeYears([athlete], { [athlete.id]: plan || undefined }, today),
    [athlete, plan, today]
  );
  const fallbackYear = initialYear || availableYears[0] || Number(today.slice(0, 4)) || 2026;

  const [selectedYear, setSelectedYear] = useState<number>(fallbackYear);
  const [copied, setCopied] = useState(false);
  const [downloadingCard, setDownloadingCard] = useState(false);
  const [downloadedCard, setDownloadedCard] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedYear(initialYear || availableYears[0] || Number(today.slice(0, 4)) || 2026);
    }
  }, [isOpen, initialYear, availableYears, today]);

  if (!isOpen) return null;

  const report = buildAnnualVolumeReport(athlete, plan, today, selectedYear);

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
        'annual-volume-share-card',
        `ProRun_LB_${safeName}_Anual_${report.year}`,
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

  const handleExportCsv = () => {
    const safeName = report.athleteName.replace(/[^a-z0-9]/gi, '_');
    const blob = new Blob([report.csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ProRun_LB_${safeName}_Volume_${report.year}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const surface = isLight
    ? 'bg-white text-slate-900 border-slate-200'
    : 'bg-slate-900 text-slate-100 border-slate-800';
  const muted = isLight ? 'text-slate-600' : 'text-slate-400';
  const divider = isLight ? 'border-slate-200' : 'border-slate-800';

  const workoutsShortLabel =
    report.summary.workoutsCompleted === 1
      ? '1 treino'
      : `${report.summary.workoutsCompleted} treinos`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="annual-report-title"
    >
      <div className={`w-full max-w-3xl rounded-3xl border shadow-2xl overflow-hidden my-auto ${surface}`}>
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
                Relatório Anual de Volume
              </p>
              <h2 id="annual-report-title" className="text-lg sm:text-xl font-black tracking-tight truncate">
                {report.athleteName}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <select
              value={String(selectedYear)}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              aria-label="Selecionar ano do relatório anual"
              className={`rounded-xl border px-3 py-2 text-xs font-bold tabular-nums min-h-[44px] cursor-pointer ${
                isLight
                  ? 'bg-white border-slate-200 text-slate-800'
                  : 'bg-slate-800 border-slate-700 text-slate-100'
              }`}
            >
              {availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  Ano {y}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar relatório anual"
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
          {/* Card Visual Compartilhável — Padrão ProRun LB */}
          <div
            id="annual-volume-share-card"
            data-export-card="true"
            className="rounded-3xl bg-gradient-to-br from-[#020617] via-[#071426] to-[#04281e] text-white p-5 sm:p-6 border border-emerald-500/35 shadow-xl space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <AthletePhoto
                  name={athlete.name}
                  src={athlete.profilePhoto}
                  className="w-13 h-13 sm:w-14 sm:h-14 text-lg rounded-2xl border-2 border-emerald-400/50 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-[10.5px] font-black uppercase tracking-[0.14em] text-emerald-400">
                    Consolidado Anual · {report.year}
                  </p>
                  <h3 className="text-lg sm:text-xl font-black text-white tracking-tight truncate mt-0.5">
                    {report.athleteName}
                  </h3>
                  <p className="text-xs font-medium text-slate-300 mt-0.5">
                    {report.experienceLevel} · Todos os ciclos e corridas livres
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                <div className="text-right">
                  <p className="text-xs sm:text-sm font-black tracking-tight italic uppercase text-white whitespace-nowrap">
                    PRORUN <span className="text-emerald-400">LB</span>
                  </p>
                  <p className="text-[11px] font-semibold text-emerald-200/85 mt-0.5">
                    Temporada {report.year}
                  </p>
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

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="col-span-2 sm:col-span-1 rounded-2xl bg-slate-900/75 border border-emerald-500/25 p-4 flex flex-col justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300/90">
                  Volume no ano
                </p>
                <div className="mt-1.5">
                  <p className="text-3xl sm:text-2xl font-black tabular-nums text-emerald-400 whitespace-nowrap leading-none">
                    {report.summary.executedKm.toFixed(1)}{' '}
                    <span className="text-xs font-bold text-slate-200">km</span>
                  </p>
                  <p className="text-[11px] text-slate-300 tabular-nums mt-1.5">
                    {report.summary.plannedKm > 0
                      ? `Meta: ${report.summary.plannedKm.toFixed(1)} km`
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
                    {report.summary.adherencePct}%
                  </p>
                  <p className="text-[11px] text-slate-300 tabular-nums mt-1.5 whitespace-nowrap">
                    {workoutsShortLabel}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-3.5 sm:p-4 flex flex-col justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Média semanal
                </p>
                <div className="mt-1.5">
                  <p className="text-2xl font-black tabular-nums text-white whitespace-nowrap leading-none">
                    {report.summary.avgWeeklyKm.toFixed(1)}
                  </p>
                  <p className="text-[11px] text-slate-300 tabular-nums mt-1.5 whitespace-nowrap">
                    km/semana
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-3.5 sm:p-4 flex flex-col justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Tempo total
                </p>
                <div className="mt-1.5">
                  <p className="text-xl sm:text-2xl font-black tabular-nums text-white whitespace-nowrap leading-none">
                    {report.summary.totalMinutes > 0
                      ? formatHoursMinutes(report.summary.totalMinutes)
                      : '0m'}
                  </p>
                  <p className="text-[11px] text-slate-300 tabular-nums mt-1.5 whitespace-nowrap">
                    {report.summary.avgPaceStr || 'Sem ritmo'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-3 border-t border-white/10 text-xs text-slate-300 tabular-nums">
              <span className="whitespace-nowrap">
                Índice de Corrida: <strong className="font-black text-white">{report.vdot}</strong>
              </span>
              {report.summary.peakMonthLabel && report.summary.peakMonthKm > 0 && (
                <span className="whitespace-nowrap">
                  Maior mês:{' '}
                  <strong className="font-black text-emerald-400">
                    {report.summary.peakMonthLabel} ({report.summary.peakMonthKm.toFixed(1)} km)
                  </strong>
                </span>
              )}
              {report.summary.peakWeekKm > 0 && (
                <span className="whitespace-nowrap">
                  Pico semanal:{' '}
                  <strong className="font-black text-white">
                    {report.summary.peakWeekKm.toFixed(1)} km
                  </strong>
                </span>
              )}
            </div>
          </div>

          {/* Tabela Mês a Mês (Jan - Dez) */}
          <div className={`rounded-2xl border overflow-hidden ${divider}`}>
            <div className={`px-4 py-3 border-b ${divider} flex items-center justify-between`}>
              <h4 className="text-xs font-black uppercase tracking-wider">
                Detalhamento mês a mês ({report.year})
              </h4>
              <span className={`text-[11px] tabular-nums ${muted}`}>
                Previsto vs Executado
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[540px]">
                <thead>
                  <tr className={`border-b ${divider} ${muted}`}>
                    <th scope="col" className="text-left py-2.5 px-4 font-bold">
                      Mês
                    </th>
                    <th scope="col" className="text-right py-2.5 px-2 font-bold">
                      Previsto
                    </th>
                    <th scope="col" className="text-right py-2.5 px-2 font-bold">
                      Executado
                    </th>
                    <th scope="col" className="text-right py-2.5 px-2 font-bold">
                      Adesão
                    </th>
                    <th scope="col" className="text-right py-2.5 px-2 font-bold">
                      Treinos
                    </th>
                    <th scope="col" className="text-right py-2.5 px-2 font-bold">
                      Tempo
                    </th>
                    <th scope="col" className="text-right py-2.5 px-4 font-bold">
                      Ritmo
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.months.map((m) => (
                    <tr
                      key={m.monthKey}
                      className={`border-b ${divider} ${
                        m.executedKm === 0 && m.plannedKm === 0 ? 'opacity-55' : ''
                      }`}
                    >
                      <td className="py-2 px-4 font-bold">{m.fullLabel}</td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {formatDistance(m.plannedKm)}
                      </td>
                      <td className="py-2 px-2 text-right font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatDistance(m.executedKm)}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {m.plannedKm > 0 || m.workouts > 0 ? `${m.adherencePct}%` : '—'}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {m.workouts}
                        {m.plannedWorkouts > 0 ? `/${m.plannedWorkouts}` : ''}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {m.minutes > 0 ? formatHoursMinutes(m.minutes) : '—'}
                      </td>
                      <td className="py-2 px-4 text-right tabular-nums">
                        {m.avgPaceStr || '—'}
                      </td>
                    </tr>
                  ))}
                  <tr className={isLight ? 'bg-slate-50 font-black' : 'bg-slate-950/60 font-black'}>
                    <td className="py-2.5 px-4">TOTAL {report.year}</td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {formatDistance(report.summary.plannedKm)}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatDistance(report.summary.executedKm)}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {report.summary.adherencePct}%
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {report.summary.workoutsCompleted}
                      {report.summary.plannedWorkouts > 0
                        ? `/${report.summary.plannedWorkouts}`
                        : ''}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {report.summary.totalMinutes > 0
                        ? formatHoursMinutes(report.summary.totalMinutes)
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">
                      {report.summary.avgPaceStr || '—'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Ações */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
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
              {downloadingCard ? 'Gerando...' : downloadedCard ? 'Baixado!' : 'Baixar Card PNG'}
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copiado!' : 'Copiar WhatsApp'}
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className={`min-h-[44px] py-3 px-4 rounded-2xl border font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                isLight
                  ? 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  : 'border-slate-700 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-500" /> Exportar CSV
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
