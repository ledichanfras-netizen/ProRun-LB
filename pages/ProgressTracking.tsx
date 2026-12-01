import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Calendar,
  Dumbbell,
  Footprints,
  Gauge,
  Scale,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../contexts/AppContext';
import { getTodayDateString } from '../utils/time';
import {
  computeConsistencyGoals,
  computeProgressTrackingSummary,
  computeRunnerPassportStats,
  formatShortDateBr,
} from '../utils/athleteInsights';

export default function ProgressTracking() {
  const { athletes, selectedAthleteId, setSelectedAthleteId, athletePlans, userRole, theme } = useApp();
  const isLight = theme === 'light';
  const today = getTodayDateString();

  const currentAthleteId = userRole === 'athlete' ? selectedAthleteId : selectedAthleteId || athletes[0]?.id;
  const activeAthlete = useMemo(
    () => athletes.find((a) => a.id === currentAthleteId) || null,
    [athletes, currentAthleteId]
  );
  const athletePlan = useMemo(
    () => (currentAthleteId ? athletePlans[currentAthleteId] || null : null),
    [currentAthleteId, athletePlans]
  );

  const progress = useMemo(
    () => computeProgressTrackingSummary(activeAthlete, athletePlan, today),
    [activeAthlete, athletePlan, today]
  );
  const passport = useMemo(
    () => computeRunnerPassportStats(activeAthlete, athletePlan, today),
    [activeAthlete, athletePlan, today]
  );
  const goals = useMemo(
    () => computeConsistencyGoals(activeAthlete, athletePlan, today),
    [activeAthlete, athletePlan, today]
  );

  const surface = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-slate-900/90 border-slate-800 text-slate-100';
  const subtleCard = isLight
    ? 'bg-slate-50 border-slate-200/80 text-slate-900'
    : 'bg-slate-950/60 border-slate-800 text-slate-100';
  const muted = isLight ? 'text-slate-600' : 'text-slate-400';

  if (!activeAthlete) {
    return (
      <div className="space-y-6 animate-fade-in">
        <header>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
            Meu Progresso
          </h1>
          <p className={`text-sm mt-1 ${muted}`}>
            Selecione um atleta para visualizar a evolução de condicionamento, volume e força.
          </p>
        </header>
        <div className={`rounded-3xl border p-8 text-center ${surface}`}>
          <p className={`text-sm font-medium ${muted}`}>Nenhum atleta selecionado no momento.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
            {userRole === 'coach' ? `Evolução de ${activeAthlete.name}` : 'Evolução Contínua'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
            {userRole === 'coach' ? 'Evolução Física e Desempenho' : 'Meu Progresso'}
          </h1>
          <p className={`text-sm mt-1 ${muted}`}>
            Acompanhamento real do Índice de Corrida, volume mensal, força e composição corporal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {userRole === 'coach' && athletes.length > 1 && (
            <select
              aria-label="Selecionar atleta"
              value={activeAthlete.id}
              onChange={(e) => setSelectedAthleteId(e.target.value)}
              className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-bold outline-none ${
                isLight
                  ? 'bg-white border-slate-200 text-slate-900'
                  : 'bg-slate-900 border-slate-700 text-white'
              }`}
            >
              {athletes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
          <Link
            to="/assessments"
            className={`min-h-[44px] px-4 py-2.5 rounded-xl border font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              isLight
                ? 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                : 'bg-slate-900 border-slate-700 text-slate-100 hover:bg-slate-800'
            }`}
          >
            <Activity className="w-4 h-4 text-emerald-500" />
            Zonas e Testes
          </Link>
          <Link
            to="/achievements"
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Trophy className="w-4 h-4" />
            Recordes em Provas
          </Link>
        </div>
      </header>

      {/* 4 KPIs Reais */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`p-5 rounded-3xl border shadow-sm ${surface}`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className={`text-xs font-bold ${muted}`}>Índice de Corrida</p>
              <p className="text-3xl font-black tabular-nums mt-1">
                {progress.currentVdot ?? '--'}
              </p>
            </div>
            <div className="p-2.5 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <p className={`text-xs mt-2 tabular-nums ${muted}`}>
            {progress.vdotDelta !== null
              ? `${progress.vdotDelta >= 0 ? '+' : ''}${progress.vdotDelta} pontos desde o 1º teste`
              : passport.levelLabel}
          </p>
        </div>

        <div className={`p-5 rounded-3xl border shadow-sm ${surface}`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className={`text-xs font-bold ${muted}`}>Volume Total Registrado</p>
              <p className="text-3xl font-black tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {progress.totalDistanceKm.toFixed(1)} <span className="text-sm font-bold">km</span>
              </p>
            </div>
            <div className="p-2.5 rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Footprints className="w-5 h-5" />
            </div>
          </div>
          <p className={`text-xs mt-2 tabular-nums ${muted}`}>
            {progress.totalSessions} sessões · {progress.totalHoursLabel} em atividade
          </p>
        </div>

        <div className={`p-5 rounded-3xl border shadow-sm ${surface}`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className={`text-xs font-bold ${muted}`}>Ritmo Médio Geral</p>
              <p className="text-3xl font-black tabular-nums mt-1">
                {progress.avgPaceStr || '--:--'}
              </p>
            </div>
            <div className="p-2.5 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Gauge className="w-5 h-5" />
            </div>
          </div>
          <p className={`text-xs mt-2 tabular-nums ${muted}`}>
            {passport.gpsBest1k
              ? `Melhor 1 km GPS: ${passport.gpsBest1k.paceStr}`
              : 'Média das corridas com distância e tempo'}
          </p>
        </div>

        <div className={`p-5 rounded-3xl border shadow-sm ${surface}`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className={`text-xs font-bold ${muted}`}>Peso e IMC</p>
              <p className="text-3xl font-black tabular-nums mt-1">
                {progress.weightKg ? `${progress.weightKg} kg` : '--'}
              </p>
            </div>
            <div className="p-2.5 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
              <Scale className="w-5 h-5" />
            </div>
          </div>
          <p className={`text-xs mt-2 tabular-nums ${muted}`}>
            {progress.bmi
              ? `IMC ${progress.bmi} · Altura ${progress.heightCm} cm`
              : 'Atualize peso e altura no perfil'}
          </p>
        </div>
      </section>

      {/* Metas da Semana e do Mês */}
      <section className={`p-6 rounded-3xl border shadow-sm space-y-4 ${surface}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black tracking-tight flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-500" /> Metas de Consistência
            </h2>
            <p className={`text-xs mt-0.5 ${muted}`}>{goals.statusLabel}</p>
          </div>
          <span className="text-xs font-black tabular-nums text-emerald-600 dark:text-emerald-400">
            Sequência atual: {goals.streak} {goals.streak === 1 ? 'treino' : 'treinos'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className={`p-4 rounded-2xl border space-y-2.5 ${subtleCard}`}>
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Semana Atual</span>
              <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                {goals.weekly.completedKm.toFixed(1)}
                {goals.weekly.plannedKm > 0 ? ` / ${goals.weekly.plannedKm.toFixed(1)} km` : ' km'}
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all"
                style={{ width: `${goals.weekly.plannedKm > 0 ? goals.weekly.kmPct : goals.weekly.sessionsPct}%` }}
              />
            </div>
            <p className={`text-[11px] tabular-nums ${muted}`}>
              {goals.weekly.completedSessions}
              {goals.weekly.plannedSessions > 0 ? ` de ${goals.weekly.plannedSessions} sessões prescritas` : ' sessões concluídas'}
              {goals.weekly.plannedKm > 0 ? ` · ${goals.weekly.kmPct}% do volume` : ''}
            </p>
          </div>

          <div className={`p-4 rounded-2xl border space-y-2.5 ${subtleCard}`}>
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="capitalize">Mês de {goals.monthly.monthLabel}</span>
              <span className="tabular-nums text-sky-600 dark:text-sky-400">
                {goals.monthly.completedKm.toFixed(1)}
                {goals.monthly.plannedKm > 0 ? ` / ${goals.monthly.plannedKm.toFixed(1)} km` : ' km'}
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-500 rounded-full transition-all"
                style={{ width: `${goals.monthly.plannedKm > 0 ? goals.monthly.kmPct : goals.monthly.sessionsPct}%` }}
              />
            </div>
            <p className={`text-[11px] tabular-nums ${muted}`}>
              {goals.monthly.completedSessions}
              {goals.monthly.plannedSessions > 0 ? ` de ${goals.monthly.plannedSessions} sessões prescritas` : ' sessões concluídas'}
              {goals.monthly.plannedKm > 0 ? ` · ${goals.monthly.kmPct}% do volume` : ''}
            </p>
          </div>
        </div>
      </section>

      {/* Gráficos Reais: Evolução do Índice de Corrida + Volume Mensal */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className={`p-6 rounded-3xl border shadow-sm space-y-4 ${surface}`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black tracking-tight">Evolução do Índice de Corrida</h2>
              <p className={`text-xs mt-0.5 ${muted}`}>
                Histórico dos seus testes de 3 km, campo (TRF) e laboratório
              </p>
            </div>
            <Link
              to="/assessments"
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              Novo teste <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div style={{ height: 240, width: '100%', minWidth: 0 }}>
            {progress.assessmentSeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <AreaChart data={progress.assessmentSeries} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="progressVdotFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isLight ? '#cbd5e1' : '#334155'} />
                  <XAxis
                    dataKey="dateLabel"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isLight ? '#334155' : '#e2e8f0', fontSize: 11, fontWeight: 700 }}
                  />
                  <YAxis
                    domain={['dataMin - 2', 'dataMax + 2']}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isLight ? '#475569' : '#cbd5e1', fontSize: 11, fontWeight: 700 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isLight ? '#ffffff' : '#0f172a',
                      borderRadius: '14px',
                      border: isLight ? '1px solid #e2e8f0' : '1px solid #334155',
                      color: isLight ? '#0f172a' : '#f8fafc',
                      fontWeight: 700,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="indexValue"
                    name="Índice de Corrida"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#progressVdotFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className={`h-full rounded-2xl border border-dashed flex flex-col items-center justify-center p-6 text-center ${subtleCard}`}>
                <p className={`text-xs font-semibold ${muted}`}>
                  Ainda não há avaliações registradas no histórico.
                </p>
                <Link
                  to="/assessments"
                  className="mt-3 min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  Registrar primeira avaliação
                </Link>
              </div>
            )}
          </div>
        </section>

        <section className={`p-6 rounded-3xl border shadow-sm space-y-4 ${surface}`}>
          <div>
            <h2 className="text-base font-black tracking-tight">Volume Mensal (Últimos 6 Meses)</h2>
            <p className={`text-xs mt-0.5 ${muted}`}>
              Quilometragem concluída em treinos prescritos e corridas livres
            </p>
          </div>

          <div style={{ height: 240, width: '100%', minWidth: 0 }}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={progress.monthlyVolumeSeries} margin={{ top: 10, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isLight ? '#cbd5e1' : '#334155'} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: isLight ? '#334155' : '#e2e8f0', fontSize: 11, fontWeight: 700 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: isLight ? '#475569' : '#cbd5e1', fontSize: 11, fontWeight: 700 }}
                />
                <Tooltip
                  formatter={(value: any) => [`${Number(value).toFixed(1)} km`, 'Volume']}
                  contentStyle={{
                    backgroundColor: isLight ? '#ffffff' : '#0f172a',
                    borderRadius: '14px',
                    border: isLight ? '1px solid #e2e8f0' : '1px solid #334155',
                    color: isLight ? '#0f172a' : '#f8fafc',
                    fontWeight: 700,
                  }}
                />
                <Bar dataKey="km" name="Volume (km)" fill="#10b981" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Histórico de Testes + Força Real */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className={`p-6 rounded-3xl border shadow-sm space-y-4 ${surface}`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-black tracking-tight">Histórico de Testes Aeróbicos</h2>
            <span className={`text-xs font-bold tabular-nums ${muted}`}>
              {progress.assessmentSeries.length} registro(s)
            </span>
          </div>

          {progress.assessmentSeries.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className={`border-b text-[11px] font-bold ${isLight ? 'border-slate-200 text-slate-500' : 'border-slate-800 text-slate-400'}`}>
                    <th className="py-2 pr-3">Data</th>
                    <th className="py-2 pr-3">Teste</th>
                    <th className="py-2 pr-3">Resultado</th>
                    <th className="py-2 text-right">Índice</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isLight ? 'divide-slate-100' : 'divide-slate-800/80'}`}>
                  {[...progress.assessmentSeries].reverse().map((item) => (
                    <tr key={item.id}>
                      <td className={`py-3 pr-3 tabular-nums ${muted}`}>{formatShortDateBr(item.date)}</td>
                      <td className="py-3 pr-3 font-bold">{item.type}</td>
                      <td className="py-3 pr-3 tabular-nums">{item.resultValue}</td>
                      <td className="py-3 text-right font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                        {item.indexValue}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className={`p-6 rounded-2xl border border-dashed text-center text-xs ${subtleCard} ${muted}`}>
              Sem testes registrados até o momento.
            </div>
          )}
        </section>

        <section className={`p-6 rounded-3xl border shadow-sm space-y-4 ${surface}`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-black tracking-tight flex items-center gap-2">
              <Dumbbell className="w-4 h-4 text-amber-500" /> Força e Fortalecimento
            </h2>
            <span className={`text-xs font-bold tabular-nums ${muted}`}>
              {progress.strengthExercises.length} exercício(s)
            </span>
          </div>

          {progress.strengthExercises.length > 0 ? (
            <div className="space-y-2.5">
              {progress.strengthExercises.map((ex) => (
                <div
                  key={ex.name}
                  className={`flex items-center justify-between gap-3 p-3.5 rounded-2xl border ${subtleCard}`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{ex.name}</p>
                    <p className={`text-[11px] tabular-nums mt-0.5 ${muted}`}>
                      {formatShortDateBr(ex.lastDate)} · {ex.latestSetsReps} · {ex.count} sessão(ões)
                    </p>
                  </div>
                  <span className="text-xs font-black tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                    {ex.latestLoad}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className={`p-6 rounded-2xl border border-dashed text-center text-xs ${subtleCard} ${muted}`}>
              Conclua treinos de fortalecimento com exercícios registrados para acompanhar sua evolução de cargas aqui.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
