import React, { useState } from 'react';
import { X, Copy, Check, Printer, Award, Activity, Target, Flame, Clock, Gauge, Download, Loader2 } from 'lucide-react';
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
        { format: 'png', transparent: false, scale: 2 }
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
  const subtleCard = isLight
    ? 'bg-slate-50 border-slate-200/80'
    : 'bg-slate-950/60 border-slate-800';
  const muted = isLight ? 'text-slate-600' : 'text-slate-400';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="monthly-report-title"
    >
      <div className={`w-full max-w-2xl rounded-3xl border shadow-2xl overflow-hidden my-auto ${surface}`}>
        <div className={`flex items-center justify-between gap-4 px-6 py-5 border-b ${isLight ? 'border-slate-100' : 'border-slate-800'}`}>
          <div>
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Relatório Mensal de Evolução
            </p>
            <h2 id="monthly-report-title" className="text-xl font-black tracking-tight mt-0.5">
              {report.athleteName}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="month"
              value={selectedMonth}
              max={today.slice(0, 7)}
              onChange={(e) => setSelectedMonth(e.target.value || today.slice(0, 7))}
              aria-label="Selecionar mês do relatório"
              className={`rounded-xl border px-3 py-2 text-xs font-bold tabular-nums min-h-[44px] ${
                isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-800 border-slate-700 text-slate-100'
              }`}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar relatório mensal"
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                isLight ? 'border-slate-200 text-slate-600 hover:bg-slate-100' : 'border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Card Visual Compartilhável (Instagram / WhatsApp) */}
          <div
            id="monthly-evolution-share-card"
            className="rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white p-6 border border-emerald-500/30 shadow-lg space-y-5"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <AthletePhoto
                  name={athlete.name}
                  src={athlete.profilePhoto}
                  className="w-14 h-14 text-lg rounded-2xl border border-emerald-400/40"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                    Resumo Mensal de Corrida
                  </p>
                  <h3 className="text-lg font-black truncate">{report.athleteName}</h3>
                  <p className="text-xs text-slate-300 capitalize">{report.monthLabel}</p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs font-black tracking-tight text-white">
                  PRORUN <span className="text-emerald-400">LB</span>
                </p>
                {report.goalLabel && (
                  <p className="text-[11px] text-slate-300 max-w-[160px] truncate mt-0.5">
                    {report.goalLabel}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-1">
              <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
                <p className="text-[11px] text-slate-300 font-semibold">Volume no mês</p>
                <p className="text-2xl font-black tabular-nums text-emerald-400 mt-1">
                  {report.totalKm.toFixed(1)} <span className="text-xs font-bold text-white">km</span>
                </p>
              </div>
              <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
                <p className="text-[11px] text-slate-300 font-semibold">Adesão ao plano</p>
                <p className="text-2xl font-black tabular-nums text-white mt-1">
                  {report.adherencePct}%
                </p>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {report.workoutsCompleted} treino(s)
                </p>
              </div>
              <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
                <p className="text-[11px] text-slate-300 font-semibold">Ritmo médio</p>
                <p className="text-xl sm:text-2xl font-black tabular-nums text-white mt-1">
                  {report.avgPaceStr || '--:--/km'}
                </p>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {report.totalMinutes > 0 ? formatHoursMinutes(report.totalMinutes) : 'Sem tempo'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs text-slate-300 tabular-nums">
              <span>
                Índice de Corrida: <strong className="text-white">{report.vdot}</strong>
              </span>
              <span>
                Fidelidade de zona:{' '}
                <strong className="text-emerald-400">
                  {report.zoneAdherencePct !== null ? `${report.zoneAdherencePct}%` : '--'}
                </strong>
              </span>
              {report.avgReadiness !== null && (
                <span>
                  Prontidão média: <strong className="text-white">{report.avgReadiness}%</strong>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className={`p-4 rounded-2xl border ${subtleCard}`}>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <Activity className="w-4 h-4" /> Volume executado
              </div>
              <p className="text-2xl font-black tabular-nums mt-1.5">
                {report.totalKm.toFixed(1)} <span className="text-xs font-bold">km</span>
              </p>
              <p className={`text-xs mt-1 tabular-nums ${muted}`}>
                {report.plannedKm > 0 ? `de ${report.plannedKm.toFixed(1)} km previstos` : 'Corridas registradas'}
              </p>
            </div>

            <div className={`p-4 rounded-2xl border ${subtleCard}`}>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
                <Target className="w-4 h-4" /> Adesão ao plano
              </div>
              <p className="text-2xl font-black tabular-nums mt-1.5">{report.adherencePct}%</p>
              <p className={`text-xs mt-1 tabular-nums ${muted}`}>
                {report.workoutsCompleted} sessão(ões) concluída(s)
              </p>
            </div>

            <div className={`p-4 rounded-2xl border ${subtleCard}`}>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                <Clock className="w-4 h-4" /> Tempo & Ritmo
              </div>
              <p className="text-2xl font-black tabular-nums mt-1.5">
                {report.avgPaceStr || '--:--/km'}
              </p>
              <p className={`text-xs mt-1 tabular-nums ${muted}`}>
                {report.totalMinutes > 0 ? `${formatHoursMinutes(report.totalMinutes)} totais` : 'Sem tempo registrado'}
              </p>
            </div>

            <div className={`p-4 rounded-2xl border ${subtleCard}`}>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-600 dark:text-purple-400">
                <Award className="w-4 h-4" /> Índice de Corrida
              </div>
              <p className="text-2xl font-black tabular-nums mt-1.5">{report.vdot}</p>
              <p className={`text-xs mt-1 ${muted}`}>Nível atual do corredor</p>
            </div>

            <div className={`p-4 rounded-2xl border ${subtleCard}`}>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-600 dark:text-teal-400">
                <Gauge className="w-4 h-4" /> Fidelidade de zona
              </div>
              <p className="text-2xl font-black tabular-nums mt-1.5">
                {report.zoneAdherencePct !== null ? `${report.zoneAdherencePct}%` : '--'}
              </p>
              <p className={`text-xs mt-1 ${muted}`}>Respeito ao ritmo alvo</p>
            </div>

            <div className={`p-4 rounded-2xl border ${subtleCard}`}>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                <Flame className="w-4 h-4" /> PSE & Prontidão
              </div>
              <p className="text-2xl font-black tabular-nums mt-1.5">
                {report.avgReadiness !== null ? `${report.avgReadiness}%` : '--'}
              </p>
              <p className={`text-xs mt-1 tabular-nums ${muted}`}>
                {report.avgRpe !== null ? `PSE médio ${report.avgRpe}/10` : 'Prontidão média no mês'}
              </p>
            </div>
          </div>

          {report.bestSessionLabel && (
            <div className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
              isLight ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-emerald-950/30 border-emerald-800/50 text-emerald-100'
            }`}>
              <div>
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">Destaque de ritmo do mês</p>
                <p className="text-sm font-black tabular-nums mt-0.5">{report.bestSessionLabel}</p>
              </div>
            </div>
          )}

          <div className={`p-4 rounded-2xl border text-xs leading-relaxed whitespace-pre-line font-medium ${subtleCard} ${muted}`}>
            {report.shareText}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <button
              type="button"
              onClick={handleDownloadCard}
              disabled={downloadingCard}
              className="min-h-[44px] py-3 px-4 rounded-2xl bg-slate-900 dark:bg-emerald-500 hover:bg-black dark:hover:bg-emerald-400 text-white dark:text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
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
              className="min-h-[44px] py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copiado para WhatsApp!' : 'Copiar para WhatsApp'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className={`min-h-[44px] py-3 px-4 rounded-2xl border font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                isLight ? 'border-slate-200 text-slate-700 hover:bg-slate-50' : 'border-slate-700 text-slate-200 hover:bg-slate-800'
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
