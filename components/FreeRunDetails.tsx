import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpFromLine, Download, Edit3, ExternalLink, Footprints, Loader2, MessageSquare, Share2, Trash2, X } from 'lucide-react';
import type { FreeRun, RunningShoe } from '../types';
import { activityDistance } from '../utils/trainingActivities';
import { calculateWorkoutTRIMP } from '../utils/stressModel';
import { freeRunDurationSeconds, freeRunRoute } from '../utils/freeRunSession';
import { formatShoeLabel } from '../utils/shoeUtils';
import { buildGpxDocument, buildTcxDocument, downloadWorkoutFile } from '../utils/workoutExport';
import { RunMetricsGrid } from './RunMetricsGrid';
import { RunRouteDetails } from './RunRouteDetails';
import { WorkoutWeatherBadge } from './WorkoutWeatherBadge';

const COACH_REACTIONS = ['👏', '🔥', '💪', '🎯'];

export function FreeRunDetails({
  run,
  shoes,
  isLight,
  onClose,
  onEdit,
  onPost,
  onDelete,
  canCoachReply = false,
  onSaveCoachFeedback,
  onExportToStrava,
}: {
  run: FreeRun;
  shoes?: RunningShoe[];
  isLight: boolean;
  onClose: () => void;
  onEdit: () => void;
  onPost: () => void;
  onDelete?: () => Promise<void>;
  canCoachReply?: boolean;
  onSaveCoachFeedback?: (payload: { coachFeedback: string; coachReaction?: string }) => Promise<void>;
  onExportToStrava?: () => Promise<void>;
}) {
  const route = freeRunRoute(run);
  const resolvedShoe = run.shoeId ? (shoes || []).find((s) => s.id === run.shoeId) : undefined;
  const shoeLabel = resolvedShoe ? formatShoeLabel(resolvedShoe) : run.shoeName;

  const [replyText, setReplyText] = useState(run.coachFeedback || '');
  const [replyReaction, setReplyReaction] = useState(run.coachReaction || '');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [replyError, setReplyError] = useState('');
  const [isExportingStrava, setIsExportingStrava] = useState(false);
  const [exportError, setExportError] = useState('');
  const [exportOk, setExportOk] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const stravaActivityRef = run.stravaExportedId || run.stravaActivityId || run.gpsRoute?.stravaExportedId || run.gpsRoute?.stravaActivityId;
  const hasGpsPoints = Boolean(
    (Array.isArray(route?.points) && route!.points!.length >= 2) ||
      (typeof route?.polyline === 'string' && route.polyline.trim().length > 0)
  );

  const handleReplySubmit = async () => {
    if (!onSaveCoachFeedback) return;
    setIsSendingReply(true);
    setReplyError('');
    try {
      await onSaveCoachFeedback({ coachFeedback: replyText, coachReaction: replyReaction });
    } catch (err: any) {
      setReplyError(err?.message || 'Não foi possível salvar o comentário.');
    } finally {
      setIsSendingReply(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="free-run-details-title"
      className="fixed inset-0 z-[10002] overflow-y-auto bg-slate-950 p-4 sm:p-6"
    >
      <div className="max-w-2xl mx-auto space-y-5 pb-8 text-slate-200">
        <header className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase italic tracking-wider text-emerald-400">
              Corrida livre · Concluída
            </p>
            <h2 id="free-run-details-title" className="text-xl font-black uppercase italic tracking-tight text-white">
              {run.customDescription || 'Corrida livre'}
            </h2>
            <p className="text-xs text-slate-400 mt-1 tabular-nums">
              {run.date?.split('-').reverse().join('/')} · {run.startTime || 'Horário não informado'}
            </p>
            {shoeLabel && (
              <p className="inline-flex items-center gap-1.5 mt-2 text-xs font-bold text-emerald-300">
                <Footprints className="w-3.5 h-3.5" /> {shoeLabel}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes da corrida livre"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 text-slate-300 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onEdit}
            className="min-h-[44px] flex-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 p-3 text-xs font-black uppercase italic flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Edit3 className="w-4 h-4" />
            Editar treino
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onPost}
            className="min-h-[44px] flex-1 rounded-xl bg-emerald-700 text-white p-3 text-xs font-black uppercase italic flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Share2 className="w-4 h-4" />
            Postar treino
          </button>
          {onDelete && (
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => {
                setDeleteError('');
                setConfirmingDelete(true);
              }}
              className="min-h-[44px] rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 px-4 py-3 text-xs font-black uppercase italic flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />
              Excluir
            </button>
          )}
        </div>
        {confirmingDelete && onDelete && (
          <div
            role="alertdialog"
            aria-label="Confirmar exclusão do treino livre"
            className="rounded-2xl border border-rose-500/40 bg-rose-950/50 p-4 space-y-3"
          >
            <div className="space-y-1">
              <p className="text-sm font-black text-rose-200">Excluir este treino livre?</p>
              <p className="text-xs text-slate-300">
                <strong>{run.customDescription || run.type || 'Corrida livre'}</strong>
                {run.date ? ` · ${run.date.split('-').reverse().join('/')}` : ''}
                {activityDistance(run) > 0 ? ` · ${activityDistance(run).toFixed(2).replace('.', ',')} km` : ''}
                . Ele será removido permanentemente e deixará de contar nos volumes e métricas.
              </p>
            </div>
            {deleteError && <p className="text-xs text-rose-300 font-semibold">{deleteError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setConfirmingDelete(false);
                  setDeleteError('');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={async () => {
                  setIsDeleting(true);
                  setDeleteError('');
                  try {
                    await onDelete();
                  } catch (err: any) {
                    setDeleteError(err?.message || 'Não foi possível excluir este treino agora.');
                    setIsDeleting(false);
                  }
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase italic inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                {isDeleting ? 'Excluindo...' : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {stravaActivityRef ? (
            <a
              href={`https://www.strava.com/activities/${stravaActivityRef}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-orange-500/15 border border-orange-500/30 text-orange-300 text-xs font-bold inline-flex items-center gap-1.5"
            >
              Ver no Strava <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            onExportToStrava && (
              <button
                type="button"
                disabled={isExportingStrava}
                onClick={async () => {
                  setIsExportingStrava(true);
                  setExportError('');
                  setExportOk(false);
                  try {
                    await onExportToStrava();
                    setExportOk(true);
                  } catch (err: any) {
                    setExportError(err?.message || 'Erro ao enviar para o Strava.');
                  } finally {
                    setIsExportingStrava(false);
                  }
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isExportingStrava ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUpFromLine className="w-3.5 h-3.5" />}
                Enviar ao Strava
              </button>
            )
          )}
          <button
            type="button"
            onClick={() => {
              const tcx = buildTcxDocument({
                title: run.customDescription || run.type || 'Corrida livre',
                workoutType: run.type,
                date: run.date,
                startTime: run.startTime,
                distanceKm: activityDistance(run),
                durationSeconds: freeRunDurationSeconds(run),
                avgHeartRate: run.avgHeartRate,
                calories: route?.calories,
                feedback: run.feedback,
                route,
              });
              downloadWorkoutFile(`prorun-${run.date || 'treino'}.tcx`, tcx);
            }}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> .TCX (Garmin)
          </button>
          {hasGpsPoints && (
            <button
              type="button"
              onClick={() => {
                const gpx = buildGpxDocument({
                  title: run.customDescription || run.type || 'Corrida livre',
                  workoutType: run.type,
                  date: run.date,
                  startTime: run.startTime,
                  distanceKm: activityDistance(run),
                  durationSeconds: freeRunDurationSeconds(run),
                  avgHeartRate: run.avgHeartRate,
                  calories: route?.calories,
                  feedback: run.feedback,
                  route,
                });
                downloadWorkoutFile(`prorun-${run.date || 'treino'}.gpx`, gpx);
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> .GPX
            </button>
          )}
        </div>
        {exportError && <p className="text-xs text-red-400">{exportError}</p>}
        {exportOk && <p className="text-xs text-emerald-400">Treino enviado para o Strava com sucesso.</p>}
        <RunMetricsGrid
          route={route}
          distanceKm={activityDistance(run)}
          durationSeconds={freeRunDurationSeconds(run)}
          avgHeartRate={run.avgHeartRate}
        />
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
            <p className="pro-label">PSE</p>
            <strong className="text-white tabular-nums">
              {run.rpe !== undefined ? `${run.rpe}/10` : 'Não informada'}
            </strong>
          </div>
          <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
            <p className="pro-label">Carga da sessão</p>
            <strong className="text-emerald-400 tabular-nums">{calculateWorkoutTRIMP(run)} UA</strong>
          </div>
        </div>
        <section className="rounded-2xl bg-white/5 border border-white/10 p-4">
          <h3 className="pro-label">Observações</h3>
          <p className="text-sm text-slate-200 whitespace-pre-wrap break-words">
            {run.feedback || 'Nenhuma observação registrada.'}
          </p>
        </section>

        {(run.coachFeedback || run.coachReaction || (canCoachReply && onSaveCoachFeedback)) && (
          <section className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4" /> Resposta do Treinador
              </h3>
              {run.coachReaction && <span className="text-base">{run.coachReaction}</span>}
            </div>
            {run.coachFeedback && (
              <p className="text-sm text-white whitespace-pre-wrap break-words">{run.coachFeedback}</p>
            )}
            {canCoachReply && onSaveCoachFeedback && (
              <div className="space-y-2.5 pt-2 border-t border-emerald-500/20">
                <div className="flex items-center gap-1.5">
                  {COACH_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setReplyReaction((prev) => (prev === emoji ? '' : emoji))}
                      className={`min-h-[44px] min-w-[44px] rounded-xl border text-base transition-colors cursor-pointer ${
                        replyReaction === emoji
                          ? 'bg-emerald-500/30 border-emerald-400'
                          : 'bg-slate-900 border-white/10 hover:bg-slate-800'
                      }`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Escreva um feedback rápido para o atleta..."
                  className="pro-input w-full min-h-[76px] text-xs"
                  maxLength={600}
                />
                {replyError && <p className="text-xs text-red-400">{replyError}</p>}
                <button
                  type="button"
                  disabled={isSendingReply}
                  onClick={handleReplySubmit}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSendingReply ? 'Salvando...' : 'Salvar resposta do treinador'}
                </button>
              </div>
            )}
          </section>
        )}

        {route ? (
          <RunRouteDetails
            route={route}
            isLight={isLight}
            structuredWorkout={run.structuredWorkout}
            workoutDescription={run.customDescription}
            workoutType={run.type}
            workoutTitle={run.customDescription || run.type}
            workoutDate={run.date}
          />
        ) : (
          <div className="space-y-3">
            <WorkoutWeatherBadge weather={run.gpsRoute?.weather || run.route?.weather} isLight={isLight} />
            <p className="text-xs text-slate-400">
              Registro manual: mapa, parciais e gráficos aparecem quando há dados GPS registrados.
            </p>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
