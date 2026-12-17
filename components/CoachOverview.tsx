import { selectPortalSchedule } from '../utils/portalSchedule';
import { Users, ClipboardCheck, Activity, Flag, ArrowUpRight, Search, HeartPulse, FileBarChart2, Sparkles } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { Athlete, AthletePlan } from '../types';
import { formatDistance } from '../utils/formatDistance';
import { buildCoachTriageSummary } from '../utils/athleteInsights';
import { MenstrualReadinessSummary } from './MenstrualReadiness';
import { MonthlyReportModal } from './MonthlyReportModal';
import { AnnualReportModal } from './AnnualReportModal';
import { TeamVolumeOverviewPanel } from './TeamVolumeOverviewPanel';
import { Link } from 'react-router-dom';

const dateLabel = (date?: string) => (date ? date.split('-').reverse().join('/') : 'Sem registro');

export function CoachOverview({
  athletes,
  plans,
  today,
  isLight,
  onOpen,
  syncFailed = false,
}: {
  athletes: Athlete[];
  plans: Record<string, AthletePlan>;
  today: string;
  isLight: boolean;
  onOpen: (id: string) => void;
  syncFailed?: boolean;
}) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [reportAthleteId, setReportAthleteId] = useState<string | null>(null);
  const [annualReportTarget, setAnnualReportTarget] = useState<{
    athleteId: string;
    year: number;
  } | null>(null);

  const triage = useMemo(
    () => buildCoachTriageSummary(athletes, plans, today),
    [athletes, plans, today]
  );

  const rows = useMemo(
    () =>
      triage.items
        .map((item) => ({
          ...item.row,
          triageBucket: item.bucket,
          acwr: item.acwr,
          adherencePct: item.adherencePct,
          zoneAdherencePct: item.zoneAdherencePct,
          tooFastEasyCount: item.tooFastEasyCount,
          readyForProgression: item.readyForProgression,
          bucketReasons: item.bucketReasons,
          schedule: selectPortalSchedule(plans[item.row.athlete.id], today),
        }))
        .sort(
          (a, b) =>
            Number(b.reasons.some((r) => r.urgent) || b.tooFastEasyCount >= 2) -
              Number(a.reasons.some((r) => r.urgent) || a.tooFastEasyCount >= 2) ||
            b.reasons.length - a.reasons.length ||
            a.athlete.name.localeCompare(b.athlete.name)
        ),
    [triage, plans, today]
  );

  const visible = rows.filter((r) => {
    const matchesSearch = r.athlete.name.toLocaleLowerCase().includes(search.toLocaleLowerCase());
    if (!matchesSearch) return false;
    if (filter === 'all') return true;
    if (filter === 'attention') return r.reasons.length > 0 || r.triageBucket === 'urgent';
    if (filter === 'missing') return r.score === null;
    if (filter === 'pending') return r.triageBucket === 'pending';
    if (filter === 'ready') return r.triageBucket === 'ready';
    if (filter === 'done') return r.sessionsToday.length > 0;
    return true;
  });

  const surface = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-slate-900 border-slate-700 text-slate-100';
  const muted = isLight ? 'text-slate-600' : 'text-slate-300';
  const soft = isLight
    ? 'bg-emerald-50 border-emerald-200'
    : 'bg-emerald-950/30 border-emerald-700/40';
  const button =
    'rounded-xl px-4 py-3 text-xs font-black uppercase italic tracking-wide border transition-colors min-h-[44px]';
  const pending = rows.filter(
    (r) => r.score === null || r.missingRpe || !r.hasPublishedWeek || r.unpublished
  );

  const reportAthlete = reportAthleteId
    ? athletes.find((a) => a.id === reportAthleteId) || null
    : null;
  const annualReportAthlete = annualReportTarget
    ? athletes.find((a) => a.id === annualReportTarget.athleteId) || null
    : null;

  return (
    <section className="space-y-6 min-w-0" data-coach-overview data-prorun-cards>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black uppercase italic tracking-tight">Visão do treinador</h2>
          <p className={`text-xs mt-1 ${muted}`}>
            Hoje · {dateLabel(today)} · Respostas e treinos registrados
          </p>
        </div>
        <Link className={`${button} ${surface}`} to="/athletes">
          Gerenciar atletas
        </Link>
      </div>

      {/* KPIs Principais + Triagem Semáforo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          ['Atletas cadastrados', rows.length, 'all'],
          ['Prontidões de hoje', `${rows.filter((r) => r.score !== null).length}/${rows.length}`, 'missing'],
          ['Atenção imediata', triage.counts.urgent, 'attention'],
          ['Prontos para evoluir', triage.counts.ready, 'ready'],
        ].map(([label, value, key]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(String(key))}
            className={`prorun-stat text-left p-4 sm:p-5 rounded-3xl border min-w-0 cursor-pointer ${surface} ${
              filter === key ? 'ring-2 ring-emerald-500/60' : ''
            }`}
          >
            <span className="prorun-stat-icon" aria-hidden="true">
              {key === 'all' ? (
                <Users size={19} />
              ) : key === 'missing' ? (
                <ClipboardCheck size={19} />
              ) : key === 'attention' ? (
                <Flag size={19} />
              ) : (
                <Sparkles size={19} />
              )}
            </span>
            <span className={`block text-[10px] font-black uppercase tracking-wider break-words ${muted}`}>
              {label}
            </span>
            <strong className="prorun-stat-value block text-2xl sm:text-3xl font-black mt-2 tabular-nums text-emerald-600">
              {value}
            </strong>
            <span className={`text-[10px] ${muted}`}>
              {key === 'missing'
                ? 'Ver quem ainda não respondeu'
                : key === 'attention'
                ? 'Dor, prontidão baixa ou ACWR alto'
                : key === 'ready'
                ? 'Boa prontidão e adesão'
                : 'Ver todos os atletas'}
            </span>
          </button>
        ))}
      </div>

      <section className={`prorun-panel rounded-3xl border p-4 sm:p-6 ${surface}`}>
        <h3 className="font-black uppercase italic text-base">Atenção do treinador</h3>
        <p className={`text-xs mt-1 mb-4 ${muted}`}>
          Sinais para conferir com o atleta. Cada indicação mantém o motivo e a data.
        </p>
        {rows.some((r) => r.reasons.length || r.tooFastEasyCount >= 2 || (r.acwr !== null && r.acwr > 1.5)) ? (
          <div className="space-y-3">
            {rows
              .filter((r) => r.reasons.length || r.tooFastEasyCount >= 2 || (r.acwr !== null && r.acwr > 1.5))
              .map((row) => {
                const isUrgent = row.reasons.some((r) => r.urgent) || (row.acwr !== null && row.acwr > 1.5);
                return (
                  <button
                    key={row.athlete.id}
                    type="button"
                    onClick={() => onOpen(row.athlete.id)}
                    data-severity={isUrgent ? 'urgent' : 'attention'}
                    className={`prorun-alert w-full text-left rounded-2xl border p-4 min-w-0 cursor-pointer ${
                      isUrgent
                        ? isLight
                          ? 'bg-rose-50 border-rose-200'
                          : 'bg-rose-950/20 border-rose-800'
                        : isLight
                        ? 'bg-amber-50 border-amber-200'
                        : 'bg-amber-950/20 border-amber-800'
                    }`}
                  >
                    <strong className="text-sm uppercase italic block break-words">
                      {isUrgent ? '🔴' : '🟠'} {row.athlete.name}
                    </strong>
                    <ul className={`text-xs mt-2 space-y-1 ${muted}`}>
                      {row.reasons.map((r, i) => (
                        <li className="break-words" key={i}>
                          {r.text} · {dateLabel(r.date)}
                        </li>
                      ))}
                      {row.acwr !== null && row.acwr > 1.5 && (
                        <li className="break-words">
                          ACWR elevado ({row.acwr.toFixed(2)}) — risco de sobrecarga
                        </li>
                      )}
                      {row.tooFastEasyCount >= 2 && (
                        <li className="break-words">
                          Rodagens leves rápidas demais ({row.tooFastEasyCount} sessões) — ajustar disciplina de zona
                        </li>
                      )}
                    </ul>
                    <span className="block mt-3 text-xs font-black text-emerald-600">
                      Abrir atleta →
                    </span>
                  </button>
                );
              })}
          </div>
        ) : (
          <p className={`text-sm ${muted}`}>
            Nenhum ponto de atenção nos dados disponíveis.{' '}
            {rows.filter((r) => r.score === null).length} atleta(s) sem prontidão válida hoje.
          </p>
        )}
        <details className={`text-[10px] mt-4 ${muted}`}>
          <summary className="cursor-pointer font-bold py-2">
            Como os pontos de atenção são definidos
          </summary>
          <p className="mt-2">
            Critérios: prontidão abaixo de 50, queda ≥15 pontos frente às respostas anteriores de 7 dias, desconforto ≥4/10, sono ≤3/10, estresse ≥7/10, sintomas do ciclo relatados, último treino dos últimos 3 dias com PSE ≥8, ACWR acima de 1,50 ou 2+ rodagens leves acima do ritmo alvo. Indicações para revisão, sem diagnóstico.
          </p>
        </details>
      </section>

      <TeamVolumeOverviewPanel
        athletes={athletes}
        plans={plans}
        today={today}
        isLight={isLight}
        onOpenAthlete={onOpen}
        onOpenAnnualReport={(athleteId, year) =>
          setAnnualReportTarget({ athleteId, year })
        }
      />

      <section className="space-y-4">
        <h3 className="font-black uppercase italic text-base">Acompanhamento dos atletas</h3>
        <div className="flex flex-wrap gap-2">
          {[
            ['all', `Todos (${rows.length})`],
            ['attention', `Atenção (${triage.counts.urgent})`],
            ['pending', `Pendentes (${triage.counts.pending})`],
            ['ready', `Prontos (${triage.counts.ready})`],
            ['missing', 'Sem prontidão'],
            ['done', 'Treinaram hoje'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={`${button} cursor-pointer ${
                filter === key ? 'bg-emerald-700 text-white border-emerald-600' : surface
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="prorun-search">
          <Search size={18} aria-hidden="true" />
          <input
            aria-label="Buscar atleta no painel"
            placeholder="Buscar atleta…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={`w-full rounded-2xl p-3 border text-sm ${surface}`}
          />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {visible.map((row) => (
            <article
              key={row.athlete.id}
              data-state={
                row.score === null ? 'missing' : row.reasons.length ? 'attention' : 'recorded'
              }
              className={`prorun-athlete-card rounded-3xl border p-4 sm:p-6 min-w-0 overflow-hidden ${surface}`}
            >
              <div className="flex flex-wrap justify-between gap-3">
                <div className="prorun-athlete-identity">
                  <span className="prorun-avatar" aria-hidden="true">
                    {row.athlete.name
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((word) => word[0])
                      .join('')}
                  </span>
                  <div className="min-w-0">
                    <h4 className="font-black italic uppercase break-words min-w-0">
                      {row.athlete.name}
                    </h4>
                    <p className={`text-[11px] tabular-nums ${muted}`}>
                      Adesão {row.adherencePct}%
                      {row.zoneAdherencePct !== null ? ` · Fidelidade de zona ${row.zoneAdherencePct}%` : ''}
                      {row.acwr !== null ? ` · ACWR ${row.acwr.toFixed(2)}` : ''}
                    </p>
                  </div>
                </div>
                <span
                  className={`text-xs font-bold rounded-lg px-3 py-1 border self-start ${
                    row.score === null
                      ? isLight
                        ? 'bg-slate-100 border-slate-300'
                        : 'bg-slate-800 border-slate-600'
                      : row.reasons.length || row.tooFastEasyCount >= 2
                      ? isLight
                        ? 'bg-amber-50 border-amber-200'
                        : 'bg-amber-950/30 border-amber-800'
                      : soft
                  }`}
                >
                  {row.score === null
                    ? '◷ Sem prontidão hoje'
                    : row.reasons.length || row.tooFastEasyCount >= 2
                    ? '🟠 Conferir respostas'
                    : '✓ Resposta registrada'}
                </span>
              </div>

              {row.tooFastEasyCount >= 2 && (
                <p className={`mt-3 text-xs font-bold ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>
                  Rodagens leves rápidas demais ({row.tooFastEasyCount} sessões recentes acima da zona alvo).
                </p>
              )}
              {row.readyForProgression && (
                <p className={`mt-3 text-xs font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                  Pronto para reavaliar Índice Aeróbico e progredir ritmos.
                </p>
              )}

              <div className={`prorun-readiness mt-4 rounded-2xl p-4 border ${soft}`}>
                <div
                  className="prorun-score-ring"
                  style={{ '--score-angle': `${(row.score ?? 0) * 3.6}deg` } as React.CSSProperties}
                >
                  <strong>{row.score ?? '—'}</strong>
                  <span>/100</span>
                </div>
                <div className="min-w-0">
                  <p className="prorun-eyebrow">
                    <HeartPulse size={14} aria-hidden="true" />
                    Prontidão de hoje
                  </p>
                  <p className="prorun-score-caption">
                    {row.score === null
                      ? 'Aguardando resposta'
                      : row.reasons.length
                      ? 'Confira os sinais de hoje'
                      : 'Resposta registrada'}
                  </p>
                  <p className={`text-xs mt-1 ${muted}`}>
                    {row.score !== null
                      ? `Respondida em ${dateLabel(today)}`
                      : row.current
                      ? 'Resposta de hoje sem score válido'
                      : row.lastReadiness
                      ? `Não respondida hoje · último registro ${dateLabel(row.lastReadiness.date)}`
                      : 'Prontidão não respondida'}
                  </p>
                </div>
              </div>

              <dl className="prorun-metric-board mt-4 text-xs">
                <div>
                  <dt className={`font-black uppercase ${muted}`}>Treino de hoje</dt>
                  <dd className="mt-1 break-words">
                    {syncFailed
                      ? 'Atualização pendente — confira os dados antes de alterar'
                      : row.schedule.todayWorkout
                      ? `${row.schedule.todayWorkout.workout.type} · ${
                          row.schedule.todayWorkout.workout.completed ? 'Concluído' : 'Programado'
                        }`
                      : row.schedule.state === 'unpublished'
                      ? 'Semana aguardando publicação'
                      : row.schedule.state === 'ended'
                      ? 'Ciclo encerrado'
                      : row.schedule.state === 'undated'
                      ? 'Definir datas do ciclo'
                      : 'Sem treino publicado para hoje'}
                    {row.sessionsToday.some((a) => a.isFreeRun) &&
                      ` · ${row.sessionsToday.filter((a) => a.isFreeRun).length} corrida(s) livre(s) registrada(s)`}
                  </dd>
                </div>
                <div>
                  <dt className={`font-black uppercase ${muted}`}>Semana · segunda a domingo</dt>
                  <dd className="mt-1 tabular-nums">
                    <strong>{formatDistance(row.completedKm)} km realizados</strong> /{' '}
                    {formatDistance(row.plannedKm)} km prescritos publicados
                  </dd>
                  <dd className="prorun-volume-track" aria-hidden="true">
                    <span
                      style={{
                        width: `${
                          row.plannedKm > 0
                            ? Math.min(100, (row.completedKm / row.plannedKm) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </dd>
                  <dd className={`mt-1 ${muted}`}>
                    {row.extras} sessão(ões) livre(s) · {formatDistance(row.extraKm)} km já incluídos no realizado
                  </dd>
                </div>
                <div>
                  <dt className={`font-black uppercase ${muted}`}>Último treino registrado</dt>
                  <dd className="mt-1 break-words">
                    {row.latest
                      ? `${dateLabel(row.latest.date)} · ${row.latest.type} · ${
                          row.latest.rpe != null ? `PSE ${row.latest.rpe}/10` : 'PSE não preenchida'
                        }`
                      : 'Nenhum treino registrado'}
                  </dd>
                  {row.latest?.feedback && (
                    <dd className={`mt-2 whitespace-pre-wrap break-words ${muted}`}>
                      “{row.latest.feedback}”
                    </dd>
                  )}
                </div>
                <div>
                  <dt className={`font-black uppercase ${muted}`}>Carga registrada · últimos 7 dias</dt>
                  <dd className="mt-1 tabular-nums">
                    {Math.round(row.recentLoad).toLocaleString('pt-BR')} UA
                    {row.loadIncomplete
                      ? ' · parcial: faltam PSE ou tempo'
                      : row.loadChange !== null
                      ? ` · ${row.loadChange > 0 ? '+' : ''}${row.loadChange}% frente aos 7 dias anteriores`
                      : ' · sem comparação suficiente'}
                  </dd>
                  <dd className={`mt-1 ${muted}`}>
                    Tempo real × PSE. Tendência de carga; não equivale à prontidão.
                  </dd>
                </div>
                <div>
                  <dt className={`font-black uppercase ${muted}`}>Fadiga estimada · ATL</dt>
                  <dd className="mt-1 tabular-nums">
                    {row.fatigue === null
                      ? 'Sem treinos registrados'
                      : `${row.fatigue.toLocaleString('pt-BR')} UA${
                          row.fatigueDirection ? ` · ${row.fatigueDirection} frente a ontem` : ''
                        }`}
                  </dd>
                  <dd className={`mt-1 ${muted}`}>
                    Estimativa do modelo de carga de 7 dias, separada da resposta do atleta.
                    {row.loadIncomplete ? ' Inclui estimativas quando faltam PSE ou duração.' : ''}
                  </dd>
                </div>
              </dl>

              {!syncFailed && row.schedule.state !== 'available' && (
                <Link
                  to="/periodization?publishWeek=current"
                  onClick={() => onOpen(row.athlete.id)}
                  className={`${button} inline-block mt-4 ${soft}`}
                >
                  {row.schedule.state === 'unpublished'
                    ? 'Revisar e publicar semana'
                    : row.schedule.state === 'ended'
                    ? 'Planejar próximo ciclo'
                    : row.schedule.state === 'undated'
                    ? 'Definir datas'
                    : 'Prescrever treino'}
                </Link>
              )}

              {row.current && (
                <details className="mt-4">
                  <summary className="cursor-pointer text-xs font-black text-emerald-600 py-2">
                    Ver respostas e observações de hoje
                  </summary>
                  <div className={`text-xs space-y-2 mt-2 ${muted}`}>
                    <p>
                      Sono: {row.current.sleepScore ?? '—'}/10 · Estresse: {row.current.stressScore ?? '—'}/10 · Desconforto:{' '}
                      {row.current.sorenessScore ?? '—'}/10
                    </p>
                    <p>
                      Humor: {row.current.moodScore ?? '—'}/10
                      {row.current.sleepHours != null ? ` · Sono: ${row.current.sleepHours} h` : ''}
                    </p>
                    {(row.current.sorenessType || (row.current.sorenessLocation && row.current.sorenessLocation !== 'none')) && (
                      <p className="break-words">
                        {row.current.sorenessScore > 0 && row.current.sorenessType && (
                          <span className={row.current.sorenessType === 'symptom' ? 'font-bold text-rose-500' : 'font-bold text-amber-500'}>
                            {row.current.sorenessType === 'symptom' ? 'Dor Sintoma / Alerta' : 'DOMS'}
                          </span>
                        )}
                        {row.current.sorenessScore > 0 && row.current.sorenessType && row.current.sorenessLocation && row.current.sorenessLocation !== 'none' ? ' · ' : ''}
                        {row.current.sorenessLocation && row.current.sorenessLocation !== 'none' ? `Local: ${row.current.sorenessLocation}` : ''}
                      </p>
                    )}
                    {row.current.notes && (
                      <p className="whitespace-pre-wrap break-words">{row.current.notes}</p>
                    )}
                    {row.athlete.gender === 'female' && (
                      <MenstrualReadinessSummary value={row.current} date={row.current.date} />
                    )}
                  </div>
                </details>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 mt-4">
                <button
                  type="button"
                  onClick={() => onOpen(row.athlete.id)}
                  className="prorun-primary flex-1 rounded-2xl py-3 px-4 bg-emerald-700 text-white text-xs font-black uppercase italic min-h-[44px] cursor-pointer"
                >
                  Abrir atleta / revisar treino <ArrowUpRight size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setReportAthleteId(row.athlete.id)}
                  className={`rounded-2xl py-3 px-4 border text-xs font-bold flex items-center justify-center gap-1.5 min-h-[44px] cursor-pointer ${
                    isLight
                      ? 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      : 'border-slate-700 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <FileBarChart2 className="w-4 h-4 text-emerald-500" /> Relatório
                </button>
              </div>
            </article>
          ))}
        </div>
        {!visible.length && <p className={`text-sm ${muted}`}>Nenhum atleta nesse filtro.</p>}
      </section>

      <section className={`prorun-panel rounded-3xl border p-4 sm:p-6 ${surface}`}>
        <h3 className="font-black uppercase italic text-base mb-4">Pendências da semana</h3>
        {pending.length ? (
          <div className="space-y-3">
            {pending.map((row) => (
              <div key={row.athlete.id} className={`p-3 rounded-2xl border min-w-0 ${soft}`}>
                <button
                  type="button"
                  onClick={() => onOpen(row.athlete.id)}
                  className="text-xs font-black uppercase italic break-words text-left cursor-pointer"
                >
                  {row.athlete.name} →
                </button>
                <p className={`text-xs mt-2 break-words ${muted}`}>
                  {[
                    row.score === null ? 'Prontidão de hoje pendente' : null,
                    row.missingRpe ? `${row.missingRpe} treino(s) da semana sem PSE` : null,
                    row.unpublished
                      ? 'Há treinos desta semana ainda não publicados'
                      : !row.hasPublishedWeek
                      ? 'Sem treinos publicados nesta semana'
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className={`text-sm ${muted}`}>Sem pendências nos registros desta semana.</p>
        )}
        <Link to="/periodization" className="inline-block mt-4 text-xs font-black text-emerald-600">
          Abrir prescrição de treinos →
        </Link>
      </section>

      {reportAthlete && (
        <MonthlyReportModal
          isOpen={Boolean(reportAthlete)}
          onClose={() => setReportAthleteId(null)}
          athlete={reportAthlete}
          plan={plans[reportAthlete.id]}
          today={today}
          isLight={isLight}
        />
      )}

      {annualReportAthlete && annualReportTarget && (
        <AnnualReportModal
          isOpen={Boolean(annualReportAthlete)}
          onClose={() => setAnnualReportTarget(null)}
          athlete={annualReportAthlete}
          plan={plans[annualReportAthlete.id]}
          today={today}
          isLight={isLight}
          initialYear={annualReportTarget.year}
        />
      )}
    </section>
  );
}
