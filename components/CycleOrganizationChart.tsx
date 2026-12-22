import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Flag, TrendingUp } from 'lucide-react';
import type { AthletePlan } from '../types';
import { formatDistance } from '../utils/formatDistance';
import {
  buildCycleOrganizationSnapshot,
  type CyclePeriodKey,
} from '../utils/cyclePeriodizationChart';

interface CycleOrganizationChartProps {
  plan: AthletePlan;
  isLight?: boolean;
}

const PERIOD_STYLES: Record<
  CyclePeriodKey,
  {
    bannerLight: string;
    bannerDark: string;
    accentBar: string;
    bandLight: string;
    bandDark: string;
    dot: string;
    textLight: string;
    textDark: string;
  }
> = {
  prep_general: {
    bannerLight: 'bg-emerald-100 border-emerald-300 text-emerald-900',
    bannerDark: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200',
    accentBar: 'bg-emerald-500',
    bandLight: 'rgba(16, 185, 129, 0.08)',
    bandDark: 'rgba(16, 185, 129, 0.09)',
    dot: 'bg-emerald-500',
    textLight: 'text-emerald-700',
    textDark: 'text-emerald-300',
  },
  prep_specific: {
    bannerLight: 'bg-sky-100 border-sky-300 text-sky-900',
    bannerDark: 'bg-sky-500/20 border-sky-400/40 text-sky-200',
    accentBar: 'bg-sky-500',
    bandLight: 'rgba(14, 165, 233, 0.08)',
    bandDark: 'rgba(56, 189, 248, 0.09)',
    dot: 'bg-sky-500',
    textLight: 'text-sky-700',
    textDark: 'text-sky-300',
  },
  competitive: {
    bannerLight: 'bg-amber-100 border-amber-300 text-amber-900',
    bannerDark: 'bg-amber-500/20 border-amber-400/40 text-amber-200',
    accentBar: 'bg-amber-500',
    bandLight: 'rgba(245, 158, 11, 0.10)',
    bandDark: 'rgba(245, 158, 11, 0.10)',
    dot: 'bg-amber-500',
    textLight: 'text-amber-700',
    textDark: 'text-amber-300',
  },
  transition: {
    bannerLight: 'bg-violet-100 border-violet-300 text-violet-900',
    bannerDark: 'bg-violet-500/20 border-violet-400/40 text-violet-200',
    accentBar: 'bg-violet-400',
    bandLight: 'rgba(139, 92, 246, 0.08)',
    bandDark: 'rgba(167, 139, 250, 0.10)',
    dot: 'bg-violet-400',
    textLight: 'text-violet-700',
    textDark: 'text-violet-300',
  },
};

export const CycleOrganizationChart: React.FC<CycleOrganizationChartProps> = ({
  plan,
  isLight = false,
}) => {
  const [showIntensity, setShowIntensity] = useState(true);
  const snapshot = useMemo(() => buildCycleOrganizationSnapshot(plan), [plan]);

  if (!snapshot.weeks.length) return null;

  const raceWeeks = snapshot.weeks.filter((w) => w.hasRace);
  const barSize =
    snapshot.weeks.length <= 4
      ? 24
      : snapshot.weeks.length <= 8
      ? 16
      : snapshot.weeks.length <= 14
      ? 11
      : 8;

  const yMaxKm = Math.max(10, Math.ceil(snapshot.maxKm * 1.18));

  return (
    <section
      aria-label="Organização do Ciclo"
      className={`rounded-3xl border p-4 sm:p-6 shadow-sm space-y-5 min-w-0 transition-colors ${
        isLight
          ? 'bg-white border-slate-200 text-slate-900'
          : 'bg-slate-900/80 border-white/10 text-slate-100'
      }`}
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-black uppercase italic tracking-tight flex items-center gap-2">
            <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-500 shrink-0">
              <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5" />
            </span>
            <span className="truncate">Organização do Ciclo</span>
          </h3>
          <p className={`text-xs mt-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
            Volume × Intensidade ao longo do macrociclo · Base automática do ciclo atual
          </p>
        </div>

        <div
          className={`inline-flex items-center p-1 rounded-xl border self-start md:self-auto shrink-0 ${
            isLight
              ? 'bg-slate-100 border-slate-200'
              : 'bg-slate-950 border-slate-800'
          }`}
          role="group"
          aria-label="Modo de visualização do gráfico"
        >
          <button
            type="button"
            onClick={() => setShowIntensity(true)}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
              showIntensity
                ? isLight
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'bg-slate-800 text-white shadow-sm'
                : isLight
                ? 'text-slate-600 hover:text-slate-900'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Volume + Intensidade
          </button>
          <button
            type="button"
            onClick={() => setShowIntensity(false)}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
              !showIntensity
                ? isLight
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'bg-slate-800 text-white shadow-sm'
                : isLight
                ? 'text-slate-600 hover:text-slate-900'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Apenas Volume
          </button>
        </div>
      </div>

      {/* Horizontal Period Banner */}
      <div className="overflow-x-auto pb-1 no-scrollbar">
        <div className="flex items-stretch gap-1.5 min-w-[460px]">
          {snapshot.segments.map((seg, idx) => {
            const style = PERIOD_STYLES[seg.key];
            return (
              <div
                key={`${seg.key}-${seg.startIndex}-${idx}`}
                style={{ flexGrow: seg.weekCount, flexBasis: 0 }}
                className={`px-2.5 py-2 rounded-xl border text-center min-w-[68px] flex flex-col justify-center ${
                  isLight ? style.bannerLight : style.bannerDark
                }`}
                title={`${seg.label} (${seg.sublabel}) · ${seg.weekRangeLabel} · ${formatDistance(seg.plannedKm)} km planejados`}
              >
                <span className="text-[10px] font-black uppercase tracking-tight truncate leading-tight">
                  {seg.weekCount >= 2 ? seg.label : seg.shortLabel}
                </span>
                <span className="text-[9px] font-bold opacity-80 whitespace-nowrap mt-0.5 tabular-nums">
                  {seg.weekCount >= 2 ? `${seg.sublabel} · ${seg.weekRangeLabel}` : seg.weekRangeLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Combined Bar + Intensity Curve Chart */}
      <div className="w-full min-w-0" style={{ height: 270 }}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart
            data={snapshot.weeks}
            margin={{ top: 22, right: showIntensity ? 12 : 8, left: 0, bottom: 4 }}
            barGap={3}
            barCategoryGap="20%"
          >
            <defs>
              <linearGradient id="cycleRealBarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" />
                <stop offset="100%" stopColor="#059669" />
              </linearGradient>
              <linearGradient id="cyclePlanBarLight" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#94a3b8" stopOpacity={0.85} />
                <stop offset="100%" stopColor="#cbd5e1" stopOpacity={0.65} />
              </linearGradient>
              <linearGradient id="cyclePlanBarDark" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#64748b" stopOpacity={0.78} />
                <stop offset="100%" stopColor="#475569" stopOpacity={0.55} />
              </linearGradient>
            </defs>

            {/* Period vertical background bands */}
            {snapshot.segments.map((seg, idx) => {
              const style = PERIOD_STYLES[seg.key];
              const x1 = snapshot.weeks[seg.startIndex]?.label;
              const x2 = snapshot.weeks[seg.endIndex]?.label;
              if (!x1 || !x2) return null;
              return (
                <ReferenceArea
                  key={`band-${seg.key}-${idx}`}
                  yAxisId="km"
                  x1={x1}
                  x2={x2}
                  fill={isLight ? style.bandLight : style.bandDark}
                  ifOverflow="extendDomain"
                />
              );
            })}

            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke={isLight ? '#e2e8f0' : '#1e293b'}
            />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: isLight ? '#334155' : '#cbd5e1', fontSize: 11, fontWeight: 800 }}
            />
            <YAxis
              yAxisId="km"
              domain={[0, yMaxKm]}
              axisLine={false}
              tickLine={false}
              width={36}
              tick={{ fill: isLight ? '#64748b' : '#94a3b8', fontSize: 10, fontWeight: 700 }}
              tickFormatter={(val) => `${val}`}
            />
            {showIntensity && (
              <YAxis
                yAxisId="intensity"
                orientation="right"
                domain={[0, 100]}
                axisLine={false}
                tickLine={false}
                width={34}
                tick={{ fill: isLight ? '#d97706' : '#fbbf24', fontSize: 10, fontWeight: 700 }}
                tickFormatter={(val) => `${val}%`}
              />
            )}

            {/* Race week marker */}
            {raceWeeks.map((rw) => (
              <ReferenceLine
                key={`race-${rw.index}`}
                yAxisId="km"
                x={rw.label}
                stroke="#f59e0b"
                strokeDasharray="4 3"
                strokeWidth={1.5}
                label={{
                  value: 'PROVA',
                  position: 'top',
                  fill: isLight ? '#b45309' : '#fbbf24',
                  fontSize: 9,
                  fontWeight: 900,
                }}
              />
            ))}

            <Tooltip
              cursor={{ fill: isLight ? 'rgba(15, 23, 42, 0.05)' : 'rgba(255, 255, 255, 0.05)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0]?.payload;
                if (!row) return null;
                const style = PERIOD_STYLES[row.periodKey as CyclePeriodKey];
                return (
                  <div
                    className={`rounded-2xl border px-3.5 py-2.5 shadow-xl text-[11px] font-bold space-y-1.5 min-w-[170px] ${
                      isLight
                        ? 'bg-white border-slate-200 text-slate-900'
                        : 'bg-slate-950 border-slate-700 text-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-black text-xs">Semana {row.weekNumber}</span>
                      {row.hasRace && (
                        <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-amber-500">
                          <Flag className="w-3 h-3" /> Prova
                        </span>
                      )}
                    </div>
                    <div className={`flex items-center gap-1.5 text-[10px] ${isLight ? style.textLight : style.textDark}`}>
                      <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                      <span>{row.periodLabel} · {row.phase}</span>
                    </div>
                    <div className={`pt-1 border-t space-y-1 ${isLight ? 'border-slate-100' : 'border-slate-800'}`}>
                      <p className="flex items-center justify-between gap-4">
                        <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Planejado</span>
                        <span className="font-black tabular-nums">{formatDistance(row.plannedKm)} km</span>
                      </p>
                      <p className="flex items-center justify-between gap-4 text-emerald-500">
                        <span>Executado</span>
                        <span className="font-black tabular-nums">{formatDistance(row.executedKm)} km</span>
                      </p>
                      {showIntensity && (
                        <p className={`flex items-center justify-between gap-4 ${isLight ? 'text-amber-600' : 'text-amber-400'}`}>
                          <span>Intensidade</span>
                          <span className="font-black tabular-nums">{row.intensityPct}%</span>
                        </p>
                      )}
                      {row.completionPct !== null && row.executedKm > 0 && (
                        <p className={`flex items-center justify-between gap-4 text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          <span>Cumprimento</span>
                          <span className="font-black tabular-nums">{row.completionPct}%</span>
                        </p>
                      )}
                    </div>
                  </div>
                );
              }}
            />

            <Bar
              yAxisId="km"
              dataKey="plannedKm"
              name="Planejado (km)"
              fill={isLight ? 'url(#cyclePlanBarLight)' : 'url(#cyclePlanBarDark)'}
              radius={[6, 6, 0, 0]}
              barSize={barSize}
            />
            <Bar
              yAxisId="km"
              dataKey="executedKm"
              name="Executado (km)"
              fill="url(#cycleRealBarGrad)"
              radius={[6, 6, 0, 0]}
              barSize={barSize}
            />
            {showIntensity && (
              <Line
                yAxisId="intensity"
                type="monotone"
                dataKey="intensityPct"
                name="Intensidade (%)"
                stroke="#f59e0b"
                strokeWidth={2.5}
                dot={{ r: 3, fill: '#f59e0b', strokeWidth: 0 }}
                activeDot={{ r: 5, fill: '#fbbf24', stroke: '#0f172a', strokeWidth: 1.5 }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Legend */}
      <div
        className={`flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] font-bold ${
          isLight ? 'text-slate-600' : 'text-slate-300'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <span
            className={`w-3 h-3 rounded-sm inline-block ${
              isLight ? 'bg-slate-400/80' : 'bg-slate-500/80'
            }`}
            aria-hidden="true"
          />
          Planejado (km)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" aria-hidden="true" />
          Executado (km)
        </span>
        {showIntensity && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-amber-500 inline-block rounded-full" aria-hidden="true" />
            Intensidade (%)
          </span>
        )}
      </div>

      {/* 4 Period Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {snapshot.summaries.map((item) => {
          const style = PERIOD_STYLES[item.key];
          const isEmpty = item.weekCount === 0;
          return (
            <div
              key={item.key}
              className={`rounded-2xl border overflow-hidden flex items-stretch transition-opacity ${
                isLight
                  ? 'bg-slate-50 border-slate-200'
                  : 'bg-slate-950/70 border-white/10'
              } ${isEmpty ? 'opacity-55' : ''}`}
            >
              <span className={`w-1.5 shrink-0 ${style.accentBar}`} aria-hidden="true" />
              <div className="p-3 min-w-0 flex-1 space-y-1">
                <p className="text-xs font-black tracking-tight truncate">{item.shortLabel}</p>
                {isEmpty ? (
                  <p className={`text-[11px] font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Não prevista
                  </p>
                ) : (
                  <>
                    <p className={`text-[11px] font-bold tabular-nums ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                      {item.weekCount} sem · {formatDistance(item.plannedKm)} km
                    </p>
                    <p className={`text-[10px] font-semibold truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      {item.focus}
                      {item.executedKm > 0 ? ` · ${formatDistance(item.executedKm)} real` : ''}
                    </p>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
