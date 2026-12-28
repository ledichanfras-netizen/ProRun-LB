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
import { ArrowUpRight, Download, FileBarChart2, Search, TrendingUp } from 'lucide-react';
import type { Athlete, AthletePlan } from '../types';
import { formatHoursMinutes } from '../utils/athleteInsights';
import { formatDistance } from '../utils/formatDistance';
import {
  buildTeamVolumeSummary,
  getAvailableVolumeYears,
  type VolumeGranularity,
} from '../utils/volumeControl';

interface TeamVolumeOverviewPanelProps {
  athletes: Athlete[];
  plans: Record<string, AthletePlan>;
  today: string;
  isLight: boolean;
  onOpenAthlete: (athleteId: string) => void;
  onOpenAnnualReport: (athleteId: string, year: number) => void;
}

type SortKey = 'volume_desc' | 'adherence_asc' | 'adherence_desc' | 'name_asc';

const MONTH_OPTIONS = [
  ['01', 'Janeiro'],
  ['02', 'Fevereiro'],
  ['03', 'Março'],
  ['04', 'Abril'],
  ['05', 'Maio'],
  ['06', 'Junho'],
  ['07', 'Julho'],
  ['08', 'Agosto'],
  ['09', 'Setembro'],
  ['10', 'Outubro'],
  ['11', 'Novembro'],
  ['12', 'Dezembro'],
] as const;

export const TeamVolumeOverviewPanel: React.FC<TeamVolumeOverviewPanelProps> = ({
  athletes,
  plans,
  today,
  isLight,
  onOpenAthlete,
  onOpenAnnualReport,
}) => {
  const defaultYear = Number(today.slice(0, 4)) || new Date().getFullYear();
  const availableYears = useMemo(
    () => getAvailableVolumeYears(athletes, plans, today),
    [athletes, plans, today]
  );

  const [granularity, setGranularity] = useState<VolumeGranularity>('monthly');
  const [selectedYear, setSelectedYear] = useState<number | 'all'>(
    availableYears[0] || defaultYear
  );
  const [tableScope, setTableScope] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('volume_desc');
  const [query, setQuery] = useState('');

  const effectiveTableScope =
    selectedYear === 'all' && /^\d{4}-\d{2}$/.test(tableScope) ? 'all' : tableScope;

  const team = useMemo(
    () =>
      buildTeamVolumeSummary(athletes, plans, today, {
        year: selectedYear,
        monthFilter: effectiveTableScope,
      }),
    [athletes, plans, today, selectedYear, effectiveTableScope]
  );

  const sortedRows = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('pt-BR');
    const filtered = q
      ? team.athleteRows.filter((r) =>
          r.athleteName.toLocaleLowerCase('pt-BR').includes(q)
        )
      : team.athleteRows;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'adherence_asc') {
        return a.adherencePct - b.adherencePct || b.plannedKm - a.plannedKm;
      }
      if (sortBy === 'adherence_desc') {
        return b.adherencePct - a.adherencePct || b.executedKm - a.executedKm;
      }
      if (sortBy === 'name_asc') {
        return a.athleteName.localeCompare(b.athleteName, 'pt-BR');
      }
      return b.executedKm - a.executedKm || b.adherencePct - a.adherencePct;
    });
  }, [team.athleteRows, query, sortBy]);

  const activeReportYear =
    selectedYear === 'all' ? availableYears[0] || defaultYear : selectedYear;

  const handleExportCsv = () => {
    const blob = new Blob([team.csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ProRun_LB_Volume_Equipe_${
      selectedYear === 'all' ? 'Historico' : selectedYear
    }.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const surface = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-slate-900 border-slate-700 text-slate-100';
  const muted = isLight ? 'text-slate-600' : 'text-slate-400';
  const divider = isLight ? 'border-slate-200/80' : 'border-slate-800';
  const inputSurface = isLight
    ? 'bg-white border-slate-200 text-slate-800'
    : 'bg-slate-950 border-slate-800 text-slate-100';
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

  const weeklyChartData =
    team.weeklySeries.length > 26 ? team.weeklySeries.slice(-26) : team.weeklySeries;
  const hasWeekly = team.weeklySeries.some((w) => w.executedKm > 0 || w.plannedKm > 0);
  const hasMonthly = team.monthlySeries.some((m) => m.executedKm > 0 || m.plannedKm > 0);
  const hasAnnual = team.annualSeries.some((y) => y.executedKm > 0 || y.plannedKm > 0);

  return (
    <section
      className={`prorun-panel rounded-3xl border p-4 sm:p-6 space-y-5 min-w-0 ${surface}`}
      aria-label="Volume consolidado da equipe"
    >
      {/* Header & Global Period Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="font-black uppercase italic text-base flex items-center gap-2 tracking-tight">
            <TrendingUp className="w-5 h-5 text-emerald-500 shrink-0" />
            <span>Volume da equipe · Todos os alunos</span>
          </h3>
          <p className={`text-xs mt-1 ${muted}`}>
            {team.totalAthletesCount}{' '}
            {team.totalAthletesCount === 1 ? 'atleta cadastrado' : 'atletas cadastrados'} ·
            Ciclo atual, ciclos arquivados e corridas livres
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className={`inline-flex items-center p-1 rounded-xl border ${segmentedBg}`}
            role="tablist"
            aria-label="Periodicidade do volume da equipe"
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
            aria-label="Ano do volume da equipe"
            value={selectedYear === 'all' ? 'all' : String(selectedYear)}
            onChange={(e) => {
              const v = e.target.value;
              setSelectedYear(v === 'all' ? 'all' : Number(v));
              setTableScope('all');
            }}
            className={`rounded-xl border px-3 py-2 text-xs font-bold tabular-nums min-h-[40px] cursor-pointer ${inputSurface}`}
          >
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
            <option value="all">Todos os anos</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={athletes.length === 0}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${inputSurface} hover:border-emerald-500/60`}
          >
            <Download className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>Exportar CSV</span>
          </button>
        </div>
      </div>

      {/* Team KPI Strip */}
      <div className={`grid grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-y ${divider}`}>
        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>
            Total da equipe
          </p>
          <p className="text-2xl font-black tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {formatDistance(team.totalExecutedKm)}
          </p>
          <p className={`text-[11px] tabular-nums mt-0.5 ${muted}`}>
            {team.totalPlannedKm > 0
              ? `de ${formatDistance(team.totalPlannedKm)} previstos`
              : 'Sem volume prescrito'}
          </p>
        </div>

        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>
            Adesão média
          </p>
          <p className="text-2xl font-black tabular-nums mt-1">{team.avgAdherencePct}%</p>
          <p className={`text-[11px] tabular-nums mt-0.5 ${muted}`}>
            {team.totalWorkouts} {team.totalWorkouts === 1 ? 'treino concluído' : 'treinos concluídos'}
          </p>
        </div>

        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>
            Atletas ativos
          </p>
          <p className="text-2xl font-black tabular-nums mt-1">
            {team.activeAthletesCount}{' '}
            <span className={`text-sm font-bold ${muted}`}>/ {team.totalAthletesCount}</span>
          </p>
          <p className={`text-[11px] mt-0.5 ${muted}`}>Com registro no período</p>
        </div>

        <div className="min-w-0">
          <p className={`text-[11px] font-bold uppercase tracking-wider ${muted}`}>
            Tempo & média
          </p>
          <p className="text-2xl font-black tabular-nums mt-1">
            {team.totalMinutes > 0 ? formatHoursMinutes(team.totalMinutes) : '0m'}
          </p>
          <p className={`text-[11px] tabular-nums mt-0.5 ${muted}`}>
            Média {formatDistance(team.avgKmPerAthlete)}/atleta
          </p>
        </div>
      </div>

      {/* Team Volume Chart */}
      <div className="h-[260px] w-full min-w-0">
        {granularity === 'weekly' &&
          (hasWeekly ? (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={weeklyChartData}
                margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={axisTick}
                  interval="preserveStartEnd"
                />
                <YAxis axisLine={false} tickLine={false} tick={axisTick} unit=" km" />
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
                  name="Previsto da equipe (km)"
                  fill={isLight ? '#94a3b8' : '#475569'}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                />
                <Bar
                  dataKey="executedKm"
                  name="Executado pela equipe (km)"
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className={`h-full flex items-center justify-center text-sm ${muted}`}>
              Nenhum treino registrado pela equipe neste período.
            </div>
          ))}

        {granularity === 'monthly' &&
          (hasMonthly ? (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={team.monthlySeries}
                margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis dataKey="shortLabel" axisLine={false} tickLine={false} tick={axisTick} />
                <YAxis axisLine={false} tickLine={false} tick={axisTick} unit=" km" />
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
                  name="Previsto da equipe (km)"
                  fill={isLight ? '#94a3b8' : '#475569'}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                />
                <Bar
                  dataKey="executedKm"
                  name="Executado pela equipe (km)"
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className={`h-full flex items-center justify-center text-sm ${muted}`}>
              Nenhum volume mensal registrado pela equipe neste ano.
            </div>
          ))}

        {granularity === 'annual' &&
          (selectedYear !== 'all' ? (
            hasMonthly ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <ComposedChart
                  data={team.monthlySeries}
                  margin={{ top: 10, right: 8, left: -10, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="teamAnnualCumulative" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis dataKey="shortLabel" axisLine={false} tickLine={false} tick={axisTick} />
                  <YAxis axisLine={false} tickLine={false} tick={axisTick} unit=" km" />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.fullLabel
                        ? `Acumulado da equipe até ${payload[0].payload.fullLabel} (${selectedYear})`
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
                    fill="url(#teamAnnualCumulative)"
                  />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className={`h-full flex items-center justify-center text-sm ${muted}`}>
                Nenhum volume anual registrado pela equipe em {selectedYear}.
              </div>
            )
          ) : hasAnnual ? (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={team.annualSeries}
                margin={{ top: 10, right: 8, left: -10, bottom: 0 }}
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
                  name="Previsto da equipe (km)"
                  fill={isLight ? '#94a3b8' : '#475569'}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={44}
                />
                <Bar
                  dataKey="executedKm"
                  name="Executado pela equipe (km)"
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={44}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className={`h-full flex items-center justify-center text-sm ${muted}`}>
              Nenhum histórico anual registrado pela equipe.
            </div>
          ))}
      </div>

      {/* Comparative Athlete Table */}
      <div className={`pt-4 border-t space-y-4 ${divider}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-black tracking-tight">
              Comparativo por atleta
            </h4>
            <p className={`text-xs ${muted}`}>
              Acompanhe cumprimento de volume e abra rapidamente o painel ou relatório anual do aluno.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${muted}`}
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filtrar atleta na tabela de volume"
                placeholder="Filtrar atleta…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className={`rounded-xl border pl-8 pr-3 py-2 text-xs font-medium min-h-[40px] w-44 ${inputSurface}`}
              />
            </div>

            <select
              aria-label="Recorte do comparativo por atleta"
              value={effectiveTableScope}
              onChange={(e) => setTableScope(e.target.value)}
              className={`rounded-xl border px-3 py-2 text-xs font-bold min-h-[40px] cursor-pointer ${inputSurface}`}
            >
              <option value="all">
                {selectedYear === 'all' ? 'Todo o histórico' : `Ano inteiro (${selectedYear})`}
              </option>
              <option value="current_week">Semana atual</option>
              {selectedYear !== 'all' &&
                MONTH_OPTIONS.map(([mm, label]) => (
                  <option key={mm} value={`${selectedYear}-${mm}`}>
                    {label} {selectedYear}
                  </option>
                ))}
            </select>

            <select
              aria-label="Ordenar comparativo por atleta"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className={`rounded-xl border px-3 py-2 text-xs font-bold min-h-[40px] cursor-pointer ${inputSurface}`}
            >
              <option value="volume_desc">Ordenar: Maior volume</option>
              <option value="adherence_asc">Ordenar: Menor adesão</option>
              <option value="adherence_desc">Ordenar: Maior adesão</option>
              <option value="name_asc">Ordenar: Nome A–Z</option>
            </select>
          </div>
        </div>

        {sortedRows.length > 0 ? (
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-xs border-collapse min-w-[640px]">
              <thead>
                <tr className={`border-b ${divider} ${muted} sticky top-0 z-10 ${isLight ? 'bg-white' : 'bg-slate-900'}`}>
                  <th scope="col" className="text-left py-2.5 pr-3 font-bold">
                    Atleta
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
                  <th scope="col" className="text-right py-2.5 pl-3 font-bold">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((row) => {
                  const adherenceTone =
                    row.statusBand === 'high'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : row.statusBand === 'medium'
                      ? 'text-amber-600 dark:text-amber-400'
                      : row.statusBand === 'low'
                      ? 'text-rose-600 dark:text-rose-400'
                      : muted;
                  const adherenceText =
                    row.statusBand === 'high'
                      ? 'No alvo'
                      : row.statusBand === 'medium'
                      ? 'Parcial'
                      : row.statusBand === 'low'
                      ? 'Baixa'
                      : 'Livre';

                  return (
                    <tr
                      key={row.athleteId}
                      className={`border-b ${divider} transition-colors ${
                        isLight ? 'hover:bg-slate-50/80' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 pr-3">
                        <p className="font-bold text-sm truncate max-w-[190px]">
                          {row.athleteName}
                        </p>
                        <p className={`text-[11px] ${muted}`}>{row.experience}</p>
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        {formatDistance(row.plannedKm)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatDistance(row.executedKm)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        <span className={`font-black ${adherenceTone}`}>
                          {row.adherencePct}%
                        </span>
                        <span className={`block text-[10px] font-semibold ${adherenceTone}`}>
                          {adherenceText}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        {row.plannedWorkouts > 0 ? (
                          <>
                            <span>
                              {row.completedPlanned}/{row.plannedWorkouts}
                            </span>
                            {row.workoutsCompleted > row.completedPlanned && (
                              <span className={`block text-[10px] font-semibold ${muted}`}>
                                +{row.workoutsCompleted - row.completedPlanned} extra
                              </span>
                            )}
                          </>
                        ) : (
                          row.workoutsCompleted
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        {row.totalMinutes > 0 ? formatHoursMinutes(row.totalMinutes) : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenAnnualReport(row.athleteId, activeReportYear)}
                            title={`Ver relatório anual ${activeReportYear} de ${row.athleteName}`}
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer min-h-[34px] whitespace-nowrap ${inputSurface} hover:border-emerald-500/60`}
                          >
                            <FileBarChart2 className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Anual</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenAthlete(row.athleteId)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer min-h-[34px] whitespace-nowrap"
                          >
                            <span>Abrir</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={`text-sm py-4 ${muted}`}>
            Nenhum atleta encontrado para esse filtro.
          </p>
        )}
      </div>
    </section>
  );
};
