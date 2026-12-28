import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FileBarChart2, TrendingUp } from 'lucide-react';
import type { Athlete, AthletePlan } from '../types';
import { formatHoursMinutes } from '../utils/athleteInsights';
import { formatDistance } from '../utils/formatDistance';
import { buildAthleteVolumeSnapshot, type VolumeGranularity } from '../utils/volumeControl';

interface VolumeControlPanelProps {
  athlete: Athlete;
  plan?: AthletePlan | null;
  today: string;
  isLight: boolean;
  onOpenAnnualReport?: (year: number) => void;
}

export const VolumeControlPanel: React.FC<VolumeControlPanelProps> = ({
  athlete,
  plan,
  today,
  isLight,
  onOpenAnnualReport,
}) => {
  const defaultYear = Number(today.slice(0, 4)) || new Date().getFullYear();
  const [granularity, setGranularity] = useState<VolumeGranularity>('monthly');
  const [selectedYear, setSelectedYear] = useState<number | 'all'>(defaultYear);

  const snapshot = useMemo(
    () => buildAthleteVolumeSnapshot(athlete, plan, today, { year: selectedYear }),
    [athlete, plan, today, selectedYear]
  );

  const activeYearForReport =
    selectedYear === 'all' ? snapshot.years[0] || defaultYear : selectedYear;

  const surface = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-slate-900 border-slate-800 text-slate-100';
  const muted = isLight ? 'text-slate-600' : 'text-slate-400';
  const divider = isLight ? 'border-slate-200/80' : 'border-slate-800';
  const gridStroke = isLight ? '#e2e8f0' : '#1e293b';
  const axisTick = { fill: isLight ? '#475569' : '#cbd5e1', fontSize: 11, fontWeight: 700 };
  const tooltipStyle = {
    backgroundColor: isLight ? '#ffffff' : '#0f172a',
    borderRadius: '14px',
    border: isLight ? '1px solid #e2e8f0' : '1px solid #334155',
    color: isLight ? '#0f172a' : '#f8fafc',
    fontWeight: 700,
    fontSize: '12px',
  };

  const segmentedBg = isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800';
  const activeTabClass = isLight
    ? 'bg-white text-slate-900 shadow-sm'
    : 'bg-slate-800 text-white shadow-sm';
  const inactiveTabClass = isLight
    ? 'text-slate-600 hover:text-slate-900'
    : 'text-slate-400 hover:text-slate-100';

  const hasAnyWeeklyData = snapshot.weeklySeries.some(
    (w) => w.executedKm > 0 || w.plannedKm > 0
  );
  const hasAnyMonthlyData = snapshot.monthlySeries.some(
    (m) => m.executedKm > 0 || m.plannedKm > 0
  );
  const hasAnyAnnualData = snapshot.annualSeries.some(
    (y) => y.executedKm > 0 || y.plannedKm > 0
  );

  const weeklyChartData =
    snapshot.weeklySeries.length > 26
      ? snapshot.weeklySeries.slice(-26)
      : snapshot.weeklySeries;

  return (
    <section
      className={`p-5 sm:p-6 rounded-3xl shadow-sm border space-y-5 min-w-0 ${surface}`}
      aria-label="Controle de volume de treino"
    >
      {/* Header + Period Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-black flex items-center gap-2 tracking-tight">
            <TrendingUp className="text-emerald-500 w-5 h-5 shrink-0" />
            <span>Controle de Volume</span>
          </h2>
          <p className={`text-xs mt-1 ${muted}`}>
            Ciclo atual, ciclos arquivados e corridas livres ·{' '}
            {selectedYear === 'all' ? 'Todo o histórico' : `Ano ${selectedYear}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className={`inline-flex items-center p-1 rounded-xl border ${segmentedBg}`}
            role="tablist"
            aria-label="Periodicidade do gráfico de volume"
          >
            {(
              [
                ['weekly', 'Semanal'],
                ['monthly', 'Mensal'],
                ['annual', 'Anual'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={granularity === key}
                onClick={() => setGranularity(key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] ${
                  granularity === key ? activeTabClass : inactiveTabClass
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            aria-label="Selecionar ano de referência"
            value={selectedYear === 'all' ? 'all' : String(selectedYear)}
            onChange={(e) => {
              const v = e.target.value;
              setSelectedYear(v === 'all' ? 'all' : Number(v));
            }}
            className={`rounded-xl border px-3 py-2 text-xs font-bold tabular-nums min-h-[40px] cursor-pointer ${
              isLight
                ? 'bg-white border-slate-200 text-slate-800'
                : 'bg-slate-950 border-slate-800 text-slate-100'
            }`}
          >
            {snapshot.years.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
            <option value="all">Todos os anos</option>
          </select>

          {onOpenAnnualReport && (
            <button
              type="button"
              onClick={() => onOpenAnnualReport(activeYearForReport)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isLight
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-emerald-950/40 border-emerald-700/50 text-emerald-300 hover:bg-emerald-950/70'
              }`}
            >
              <FileBarChart2 className="w-4 h-4 shrink-0" />
              <span>Relatório Anual</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI Strip (clean flat cells divided by hairline border, zero card-in-card nesting) */}
      <div
        className={`grid grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-y ${divider}`}
      >
        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>
            Executado
          </p>
          <p className="text-2xl font-black tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {formatDistance(snapshot.summary.executedKm)}
          </p>
          <p className={`text-[11px] tabular-nums mt-0.5 ${muted}`}>
            {snapshot.summary.plannedKm > 0
              ? `de ${formatDistance(snapshot.summary.plannedKm)} previstos (${snapshot.summary.volumePct}%)`
              : 'Sem volume prescrito'}
          </p>
        </div>

        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>
            Adesão
          </p>
          <p className="text-2xl font-black tabular-nums mt-1">
            {snapshot.summary.adherencePct}%
          </p>
          <p className={`text-[11px] tabular-nums mt-0.5 ${muted}`}>
            {snapshot.summary.plannedWorkouts > 0
              ? `${snapshot.summary.completedPlanned} de ${snapshot.summary.plannedWorkouts} previstos${
                  snapshot.summary.workoutsCompleted > snapshot.summary.completedPlanned
                    ? ` · +${snapshot.summary.workoutsCompleted - snapshot.summary.completedPlanned} extra${
                        snapshot.summary.workoutsCompleted - snapshot.summary.completedPlanned === 1 ? '' : 's'
                      }`
                    : ''
                }`
              : `${snapshot.summary.workoutsCompleted} ${
                  snapshot.summary.workoutsCompleted === 1 ? 'treino' : 'treinos'
                }`}
          </p>
        </div>

        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>
            Média semanal
          </p>
          <p className="text-2xl font-black tabular-nums mt-1">
            {snapshot.summary.avgWeeklyKm.toFixed(1)}{' '}
            <span className="text-xs font-bold">km/sem</span>
          </p>
          <p className={`text-[11px] tabular-nums mt-0.5 truncate ${muted}`}>
            {snapshot.summary.peakWeekKm > 0
              ? `Pico: ${formatDistance(snapshot.summary.peakWeekKm)}`
              : 'Sem pico semanal'}
          </p>
        </div>

        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>
            Tempo & ritmo
          </p>
          <p className="text-2xl font-black tabular-nums mt-1">
            {snapshot.summary.totalMinutes > 0
              ? formatHoursMinutes(snapshot.summary.totalMinutes)
              : '0m'}
          </p>
          <p className={`text-[11px] tabular-nums mt-0.5 ${muted}`}>
            {snapshot.summary.avgPaceStr
              ? `Ritmo médio ${snapshot.summary.avgPaceStr}`
              : snapshot.summary.peakMonthLabel
              ? `Maior mês: ${snapshot.summary.peakMonthLabel}`
              : 'Sem tempo registrado'}
          </p>
        </div>
      </div>

      {/* Main Interactive Chart */}
      <div className="h-[290px] w-full min-w-0">
        {granularity === 'weekly' &&
          (hasAnyWeeklyData ? (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={weeklyChartData}
                margin={{ top: 10, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={axisTick}
                  interval="preserveStartEnd"
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={axisTick}
                  unit=" km"
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.rangeLabel
                      ? `Semana ${payload[0].payload.rangeLabel}`
                      : ''
                  }
                  formatter={(value, name) => [
                    `${Number(value ?? 0).toFixed(1)} km`,
                    String(name ?? ''),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '12px', fontWeight: 700, paddingTop: '8px' }} />
                <Bar
                  dataKey="plannedKm"
                  name="Previsto (km)"
                  fill={isLight ? '#94a3b8' : '#475569'}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={26}
                />
                <Bar
                  dataKey="executedKm"
                  name="Executado (km)"
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={26}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className={`h-full flex items-center justify-center text-sm ${muted}`}>
              Nenhum treino semanal registrado ou prescrito neste período.
            </div>
          ))}

        {granularity === 'monthly' &&
          (hasAnyMonthlyData ? (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={snapshot.monthlySeries}
                margin={{ top: 10, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis
                  dataKey="shortLabel"
                  axisLine={false}
                  tickLine={false}
                  tick={axisTick}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={axisTick}
                  unit=" km"
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullLabel || ''}
                  formatter={(value, name) => [
                    `${Number(value ?? 0).toFixed(1)} km`,
                    String(name ?? ''),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '12px', fontWeight: 700, paddingTop: '8px' }} />
                <Bar
                  dataKey="plannedKm"
                  name="Previsto (km)"
                  fill={isLight ? '#94a3b8' : '#475569'}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                />
                <Bar
                  dataKey="executedKm"
                  name="Executado (km)"
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className={`h-full flex items-center justify-center text-sm ${muted}`}>
              Nenhum volume mensal registrado neste ano.
            </div>
          ))}

        {granularity === 'annual' &&
          (selectedYear !== 'all' ? (
            hasAnyMonthlyData ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <ComposedChart
                  data={snapshot.monthlySeries}
                  margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="athleteAnnualCumulative" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis
                    dataKey="shortLabel"
                    axisLine={false}
                    tickLine={false}
                    tick={axisTick}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={axisTick}
                    unit=" km"
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.fullLabel
                        ? `Acumulado até ${payload[0].payload.fullLabel} (${selectedYear})`
                        : ''
                    }
                    formatter={(value, name) => [
                      `${Number(value ?? 0).toFixed(1)} km`,
                      String(name ?? ''),
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', fontWeight: 700, paddingTop: '8px' }} />
                  <Line
                    type="monotone"
                    dataKey="cumulativePlannedKm"
                    name="Acumulado previsto (km)"
                    stroke={isLight ? '#64748b' : '#94a3b8'}
                    strokeDasharray="5 5"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulativeExecutedKm"
                    name="Acumulado executado (km)"
                    stroke="#10b981"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#athleteAnnualCumulative)"
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className={`h-full flex items-center justify-center text-sm ${muted}`}>
                Nenhum volume anual registrado em {selectedYear}.
              </div>
            )
          ) : hasAnyAnnualData ? (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={snapshot.annualSeries}
                margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} />
                <YAxis axisLine={false} tickLine={false} tick={axisTick} unit=" km" />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value, name) => [
                    `${Number(value ?? 0).toFixed(1)} km`,
                    String(name ?? ''),
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '12px', fontWeight: 700, paddingTop: '8px' }} />
                <Bar
                  dataKey="plannedKm"
                  name="Previsto (km)"
                  fill={isLight ? '#94a3b8' : '#475569'}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={44}
                />
                <Bar
                  dataKey="executedKm"
                  name="Executado (km)"
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={44}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className={`h-full flex items-center justify-center text-sm ${muted}`}>
              Nenhum histórico anual registrado ainda.
            </div>
          ))}
      </div>

      {/* Collapsible Tabular Breakdown for Exact Verification */}
      <details className={`pt-3 border-t ${divider}`}>
        <summary className={`cursor-pointer text-xs font-bold py-1.5 ${muted} hover:text-emerald-600 dark:hover:text-emerald-400`}>
          {granularity === 'weekly'
            ? `Ver tabela semanal (${snapshot.weeklySeries.length} ${
                snapshot.weeklySeries.length === 1 ? 'semana' : 'semanas'
              })`
            : granularity === 'monthly'
            ? 'Ver tabela mensal detalhada'
            : 'Ver comparativo ano a ano'}
        </summary>
        <div className="mt-3 max-h-64 overflow-y-auto overflow-x-auto">
          {granularity === 'weekly' && (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className={`border-b ${divider} ${muted}`}>
                  <th className="text-left py-2 pr-3 font-bold">Semana</th>
                  <th className="text-right py-2 px-2 font-bold">Previsto</th>
                  <th className="text-right py-2 px-2 font-bold">Executado</th>
                  <th className="text-right py-2 px-2 font-bold">Adesão</th>
                  <th className="text-right py-2 pl-2 font-bold">Treinos</th>
                </tr>
              </thead>
              <tbody>
                {[...snapshot.weeklySeries].reverse().map((row) => (
                  <tr key={row.key} className={`border-b ${divider}`}>
                    <td className="py-2 pr-3 font-bold tabular-nums">{row.rangeLabel}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{formatDistance(row.plannedKm)}</td>
                    <td className="py-2 px-2 text-right font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatDistance(row.executedKm)}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums">{row.adherencePct}%</td>
                    <td className="py-2 pl-2 text-right tabular-nums">
                      {row.workouts}
                      {row.plannedWorkouts > 0 ? `/${row.plannedWorkouts}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {granularity === 'monthly' && (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className={`border-b ${divider} ${muted}`}>
                  <th className="text-left py-2 pr-3 font-bold">Mês</th>
                  <th className="text-right py-2 px-2 font-bold">Previsto</th>
                  <th className="text-right py-2 px-2 font-bold">Executado</th>
                  <th className="text-right py-2 px-2 font-bold">Adesão</th>
                  <th className="text-right py-2 pl-2 font-bold">Tempo</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.monthlySeries.map((row) => (
                  <tr key={row.monthKey} className={`border-b ${divider}`}>
                    <td className="py-2 pr-3 font-bold">{row.fullLabel}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{formatDistance(row.plannedKm)}</td>
                    <td className="py-2 px-2 text-right font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatDistance(row.executedKm)}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums">{row.adherencePct}%</td>
                    <td className="py-2 pl-2 text-right tabular-nums">
                      {row.minutes > 0 ? formatHoursMinutes(row.minutes) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {granularity === 'annual' && (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className={`border-b ${divider} ${muted}`}>
                  <th className="text-left py-2 pr-3 font-bold">Ano</th>
                  <th className="text-right py-2 px-2 font-bold">Previsto</th>
                  <th className="text-right py-2 px-2 font-bold">Executado</th>
                  <th className="text-right py-2 px-2 font-bold">Média sem.</th>
                  <th className="text-right py-2 pl-2 font-bold">Treinos</th>
                </tr>
              </thead>
              <tbody>
                {[...snapshot.annualSeries].reverse().map((row) => (
                  <tr key={row.year} className={`border-b ${divider}`}>
                    <td className="py-2 pr-3 font-black tabular-nums">{row.label}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{formatDistance(row.plannedKm)}</td>
                    <td className="py-2 px-2 text-right font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatDistance(row.executedKm)}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums">{row.avgWeeklyKm.toFixed(1)} km</td>
                    <td className="py-2 pl-2 text-right tabular-nums">{row.workouts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </details>
    </section>
  );
};
