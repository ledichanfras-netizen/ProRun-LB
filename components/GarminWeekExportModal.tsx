import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderArchive,
  Watch,
  X,
} from 'lucide-react';
import type { AthletePlan, TrainingPace } from '../types';
import { formatDistance } from '../utils/formatDistance';
import {
  buildExportableWeekWorkouts,
  buildZipArchive,
  encodeGarminFitWorkout,
  sanitizeFileSlug,
  triggerBinaryDownload,
  type ExportableWeekWorkout,
} from '../utils/garminFitExport';
import {
  formatWeekForIntervalsIcu,
  formatWorkoutForIntervalsIcu,
} from '../utils/intervalsIcuExport';

interface GarminWeekExportModalProps {
  plan: AthletePlan;
  weekIndex: number;
  athleteName?: string;
  athletePaces?: TrainingPace[];
  isLight?: boolean;
  onClose: () => void;
}

const formatShortBrDate = (iso?: string | null): string => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [, month, day] = iso.split('-');
  return `${day}/${month}`;
};

const copyTextSafe = async (text: string): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(textarea);
    }
  }
};

export const GarminWeekExportModal: React.FC<GarminWeekExportModalProps> = ({
  plan,
  weekIndex,
  athleteName,
  athletePaces,
  isLight = false,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'fit' | 'intervals'>('fit');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadedKey, setDownloadedKey] = useState<string | null>(null);

  const week = plan.weeks?.[weekIndex];
  const weekNumber = Number(week?.weekNumber) || weekIndex + 1;

  const items = useMemo(
    () => buildExportableWeekWorkouts(plan, weekIndex, athletePaces),
    [plan, weekIndex, athletePaces]
  );

  const fullWeekIntervalsText = useMemo(
    () => formatWeekForIntervalsIcu(items, { weekNumber, athleteName }),
    [items, weekNumber, athleteName]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const markCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2500);
  };

  const markDownloaded = (key: string) => {
    setDownloadedKey(key);
    window.setTimeout(() => setDownloadedKey((prev) => (prev === key ? null : prev)), 2500);
  };

  const handleDownloadSingleFit = (item: ExportableWeekWorkout) => {
    const bytes = encodeGarminFitWorkout({
      name: item.title,
      sportType: item.type,
      steps: item.structured.steps,
      serialNumber: 10000 + weekNumber * 100 + item.dayIndex,
    });
    triggerBinaryDownload(bytes, `${item.fileNameBase}.fit`, 'application/octet-stream');
    markDownloaded(`fit-${item.dayIndex}`);
  };

  const handleDownloadWeekZip = () => {
    if (!items.length) return;
    const encoder = new TextEncoder();
    const readme = [
      `ProRun LB - Semana ${weekNumber}${athleteName ? ` (${athleteName})` : ''}`,
      '',
      'COMO COLOCAR OS TREINOS NO RELOGIO GARMIN (.FIT):',
      '1. Conecte o relogio Garmin ao computador via cabo USB.',
      '2. Abra a unidade do relogio e entre na pasta: GARMIN/NewFiles',
      '3. Copie os arquivos .fit desta pasta para dentro de GARMIN/NewFiles.',
      '4. Desconecte com seguranca. Os treinos aparecerao em Treino > Treinos no relogio!',
      '',
      'ALTERNATIVA SEM CABO (INTERVALS.ICU):',
      'Use o arquivo Semana_' + weekNumber + '_Intervals_icu.txt no site https://intervals.icu',
      'conectado ao Garmin Connect para sincronizar direto pelo celular.',
    ].join('\r\n');

    const entries = [
      ...items.map((item, idx) => ({
        name: `${item.fileNameBase}.fit`,
        data: encodeGarminFitWorkout({
          name: item.title,
          sportType: item.type,
          steps: item.structured.steps,
          serialNumber: 10000 + weekNumber * 100 + idx,
        }),
      })),
      {
        name: `Semana_${weekNumber}_Intervals_icu.txt`,
        data: encoder.encode(fullWeekIntervalsText),
      },
      {
        name: 'LEIA-ME_GARMIN.txt',
        data: encoder.encode(readme),
      },
    ];

    const zipBytes = buildZipArchive(entries);
    const athleteSlug = athleteName ? `_${sanitizeFileSlug(athleteName)}` : '';
    triggerBinaryDownload(zipBytes, `Semana_${weekNumber}${athleteSlug}_Garmin_FIT.zip`, 'application/zip');
    markDownloaded('zip');
  };

  const handleCopyText = async (key: string, text: string) => {
    await copyTextSafe(text);
    markCopied(key);
  };

  const handleDownloadIntervalsTxt = () => {
    const encoder = new TextEncoder();
    const athleteSlug = athleteName ? `_${sanitizeFileSlug(athleteName)}` : '';
    triggerBinaryDownload(
      encoder.encode(fullWeekIntervalsText),
      `Semana_${weekNumber}${athleteSlug}_Intervals_icu.txt`,
      'text/plain;charset=utf-8'
    );
    markDownloaded('txt');
  };

  const surface = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-slate-950 border-slate-800 text-slate-100';
  const subSurface = isLight
    ? 'bg-slate-50 border-slate-200'
    : 'bg-slate-900/90 border-slate-800';
  const cardSurface = isLight
    ? 'bg-white border-slate-200'
    : 'bg-slate-900 border-slate-800';
  const muted = isLight ? 'text-slate-600' : 'text-slate-400';

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="garmin-export-title"
    >
      <div
        className={`w-full max-w-2xl max-h-[90vh] rounded-[2rem] border shadow-2xl overflow-hidden flex flex-col ${surface}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={`px-5 py-4 sm:px-6 border-b flex items-start justify-between gap-3 shrink-0 ${subSurface}`}>
          <div className="min-w-0 flex-1">
            <h3
              id="garmin-export-title"
              className="text-base sm:text-xl font-black uppercase italic tracking-tight flex items-center gap-2 leading-tight"
            >
              <Watch className="w-5 h-5 text-emerald-500 shrink-0" />
              <span className="truncate">Enviar Semana {weekNumber} ao Garmin</span>
            </h3>
            <p className={`text-[11px] font-semibold mt-0.5 truncate ${muted}`}>
              {athleteName ? `${athleteName} · ` : ''}
              {items.length} {items.length === 1 ? 'treino estruturado' : 'treinos estruturados'} disponíveis
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar exportação Garmin"
            className={`shrink-0 p-2 rounded-full border transition-colors cursor-pointer ${
              isLight
                ? 'bg-slate-200/70 border-slate-300/60 text-slate-700 hover:bg-slate-300/70'
                : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className={`px-5 pt-3.5 pb-3 border-b shrink-0 ${isLight ? 'bg-white border-slate-200' : 'bg-slate-900/50 border-slate-800'}`}>
          <div
            className={`grid grid-cols-2 p-1 rounded-xl border ${
              isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
            }`}
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'fit'}
              onClick={() => setActiveTab('fit')}
              className={`min-h-[38px] px-3 py-2 rounded-lg text-xs font-black uppercase tracking-tight transition-colors cursor-pointer ${
                activeTab === 'fit'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Garmin (.FIT)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'intervals'}
              onClick={() => setActiveTab('intervals')}
              className={`min-h-[38px] px-3 py-2 rounded-lg text-xs font-black uppercase tracking-tight transition-colors cursor-pointer ${
                activeTab === 'intervals'
                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                  : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Intervals.icu (Sem cabo)
            </button>
          </div>
        </div>

        {/* Content */}
        <div className={`p-4 sm:p-5 overflow-y-auto custom-scrollbar flex-1 space-y-4 ${isLight ? 'bg-slate-50/70' : 'bg-slate-950'}`}>
          {items.length === 0 ? (
            <div className={`p-8 rounded-2xl border text-center space-y-1 ${cardSurface}`}>
              <p className="text-sm font-bold">Nenhum treino de corrida/cardio nesta semana.</p>
              <p className={`text-xs ${muted}`}>
                Dias de descanso e fortalecimento não geram arquivos de corrida para o Garmin.
              </p>
            </div>
          ) : activeTab === 'fit' ? (
            <>
              {/* Quick 3-step guide + Garmin Connect warning */}
              <div className={`p-3.5 rounded-2xl border text-xs leading-relaxed space-y-2 ${
                isLight
                  ? 'bg-amber-50 border-amber-300 text-amber-950'
                  : 'bg-amber-500/10 border-amber-500/40 text-amber-100'
              }`}>
                <p className="font-black uppercase text-[10px] tracking-wider text-amber-700 dark:text-amber-300">
                  Atenção: não use &ldquo;Importar Dados&rdquo; do site Garmin Connect
                </p>
                <p className="text-[11px]">
                  O site do Garmin Connect só aceita <strong>atividades já realizadas</strong> naquela tela — por isso recusa arquivos <strong>.FIT</strong> de treino planejado. Use um destes dois caminhos:
                </p>
                <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                  <li><strong>Pelo computador (cabo USB):</strong> copie os arquivos <strong>.FIT</strong> direto para a pasta <strong>GARMIN/NewFiles</strong> do relógio.</li>
                  <li><strong>Pelo celular (sem cabo):</strong> use a aba <strong>Intervals.icu (Sem cabo)</strong>, que envia direto para o calendário do Garmin Connect e para o relógio.</li>
                </ul>
                <button
                  type="button"
                  onClick={() => setActiveTab('intervals')}
                  className={`mt-1 px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide border transition-colors cursor-pointer ${
                    isLight
                      ? 'bg-white border-amber-300 text-amber-900 hover:bg-amber-100'
                      : 'bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30'
                  }`}
                >
                  Ir para Intervals.icu (Sem cabo)
                </button>
              </div>

              {/* Primary ZIP Download */}
              <button
                type="button"
                onClick={handleDownloadWeekZip}
                className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
              >
                {downloadedKey === 'zip' ? (
                  <>
                    <Check className="w-4 h-4" /> Pacote da semana baixado!
                  </>
                ) : (
                  <>
                    <FolderArchive className="w-4 h-4" /> Baixar Semana {weekNumber} completa (.ZIP com .FIT)
                  </>
                )}
              </button>

              {/* Individual Workouts */}
              <div className="space-y-2.5">
                {items.map((item) => {
                  const shortDate = formatShortBrDate(item.date);
                  const isDone = downloadedKey === `fit-${item.dayIndex}`;
                  return (
                    <div
                      key={item.dayIndex}
                      className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${cardSurface}`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                            {item.type}
                          </span>
                          <span className={`text-[10px] font-bold ${muted}`}>
                            {item.dayName}
                            {shortDate ? ` · ${shortDate}` : ''}
                          </span>
                        </div>
                        <p className="text-sm font-black tracking-tight mt-1 truncate">
                          {item.title}
                        </p>
                        <p className={`text-[11px] font-semibold tabular-nums ${muted}`}>
                          {item.structured.steps.length}{' '}
                          {item.structured.steps.length === 1 ? 'etapa' : 'etapas'}
                          {item.distanceKm > 0 ? ` · ${formatDistance(item.distanceKm)} km` : ''}
                          {item.durationMinutes > 0 ? ` · ${item.durationMinutes} min` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadSingleFit(item)}
                        className={`shrink-0 min-h-[38px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          isDone
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : isLight
                            ? 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-emerald-50 hover:border-emerald-300'
                            : 'bg-slate-800 border-slate-700 text-slate-100 hover:border-emerald-500/60 hover:text-emerald-300'
                        }`}
                      >
                        {isDone ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Baixado
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5" /> .FIT
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              {/* Intervals.icu guide */}
              <div className={`p-3.5 rounded-2xl border text-xs leading-relaxed space-y-1.5 ${
                isLight
                  ? 'bg-sky-50 border-sky-200 text-sky-900'
                  : 'bg-sky-500/10 border-sky-500/30 text-sky-100'
              }`}>
                <p className="font-black uppercase text-[10px] tracking-wider text-sky-600 dark:text-sky-400">
                  Sincronização sem cabo via Intervals.icu → Garmin Connect
                </p>
                <ol className="list-decimal list-inside space-y-0.5 text-[11px]">
                  <li>
                    Conecte o Garmin Connect uma única vez em{' '}
                    <a
                      href="https://intervals.icu"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold underline inline-flex items-center gap-0.5"
                    >
                      intervals.icu <ExternalLink className="w-3 h-3" />
                    </a>
                    .
                  </li>
                  <li>No calendário, clique no dia do treino &rarr; <strong>Add Workout &rarr; Run</strong>.</li>
                  <li>Cole o bloco abaixo e salve — o treino vai automático para o relógio.</li>
                </ol>
              </div>

              {/* Bulk actions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopyText('week', fullWeekIntervalsText)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {copiedKey === 'week' ? (
                    <>
                      <Check className="w-4 h-4" /> Semana copiada!
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" /> Copiar semana inteira
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadIntervalsTxt}
                  className={`min-h-[44px] px-4 py-2.5 rounded-xl border font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    downloadedKey === 'txt'
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : isLight
                      ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                      : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {downloadedKey === 'txt' ? (
                    <>
                      <Check className="w-4 h-4" /> .TXT baixado!
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" /> Baixar .TXT da semana
                    </>
                  )}
                </button>
              </div>

              {/* Per-workout copy blocks */}
              <div className="space-y-3">
                {items.map((item) => {
                  const text = formatWorkoutForIntervalsIcu(item.structured.steps);
                  const shortDate = formatShortBrDate(item.date);
                  const isCopied = copiedKey === `w-${item.dayIndex}`;
                  return (
                    <div key={item.dayIndex} className={`p-3.5 rounded-2xl border space-y-2 ${cardSurface}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-black tracking-tight truncate">
                            {item.dayName}
                            {shortDate ? ` (${shortDate})` : ''} — {item.title}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyText(`w-${item.dayIndex}`, text)}
                          className={`shrink-0 px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                            isCopied
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : isLight
                              ? 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-emerald-50 hover:border-emerald-300'
                              : 'bg-slate-800 border-slate-700 text-slate-200 hover:border-emerald-500/60 hover:text-emerald-300'
                          }`}
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5" /> Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" /> Copiar
                            </>
                          )}
                        </button>
                      </div>
                      <pre
                        className={`p-3 rounded-xl text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre-wrap border ${
                          isLight
                            ? 'bg-slate-50 border-slate-200 text-slate-700'
                            : 'bg-slate-950 border-slate-800 text-slate-300'
                        }`}
                      >
                        {text}
                      </pre>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
