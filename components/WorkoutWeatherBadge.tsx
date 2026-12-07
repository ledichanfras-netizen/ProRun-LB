import React from 'react';
import { Cloud, CloudRain, Droplets, Sun, Thermometer, Wind } from 'lucide-react';
import {
  type WeatherCondition,
  type WorkoutWeather,
  getWeatherConditionMeta,
  getWeatherThermalAdvisory,
  normalizeWorkoutWeather,
} from '../utils/workoutWeather';

function ConditionIcon({ condition, className = 'w-4 h-4' }: { condition?: WeatherCondition; className?: string }) {
  switch (condition) {
    case 'cloudy':
      return <Cloud className={`${className} text-slate-300`} />;
    case 'rain':
      return <CloudRain className={`${className} text-sky-400`} />;
    case 'wind':
      return <Wind className={`${className} text-teal-400`} />;
    case 'sun':
    default:
      return <Sun className={`${className} text-amber-400`} />;
  }
}

export function WorkoutWeatherBadge({
  weather,
  isLight = false,
}: {
  weather?: WorkoutWeather | null;
  isLight?: boolean;
}) {
  const normalized = normalizeWorkoutWeather(weather);
  if (!normalized) return null;

  const meta = getWeatherConditionMeta(normalized.condition);
  const advisory = getWeatherThermalAdvisory(normalized);

  const hasApparentDiff =
    normalized.apparentTempC !== undefined &&
    normalized.temperatureC !== undefined &&
    Math.abs(normalized.apparentTempC - normalized.temperatureC) >= 2;

  return (
    <section
      className={`rounded-2xl border p-3.5 space-y-2.5 ${
        isLight
          ? 'bg-slate-50 border-slate-200 text-slate-900'
          : 'bg-white/[0.04] border-white/10 text-slate-100'
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <ConditionIcon condition={normalized.condition} />
          <span
            className={`text-[10px] font-black uppercase italic tracking-wider ${
              isLight ? 'text-slate-800' : 'text-slate-200'
            }`}
          >
            Clima do treino · {meta.label}
          </span>
        </div>
        {normalized.source === 'auto_gps' && (
          <span
            className={`text-[9px] font-bold px-2 py-0.5 rounded-md border ${
              isLight
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
            }`}
          >
            GPS Automático
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {normalized.temperatureC !== undefined && (
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-black tabular-nums ${
              isLight
                ? 'bg-white border-slate-200 text-slate-900'
                : 'bg-slate-900/80 border-white/10 text-white'
            }`}
          >
            <Thermometer className="w-3.5 h-3.5 text-amber-400" />
            <span>
              {Number.isInteger(normalized.temperatureC)
                ? `${normalized.temperatureC}°C`
                : `${normalized.temperatureC.toFixed(1).replace('.', ',')}°C`}
            </span>
            {hasApparentDiff && (
              <span className="text-[10px] font-semibold text-slate-400">
                (sensação {Math.round(normalized.apparentTempC!)}°C)
              </span>
            )}
          </div>
        )}

        {normalized.humidityPct !== undefined && (
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-black tabular-nums ${
              isLight
                ? 'bg-white border-slate-200 text-slate-900'
                : 'bg-slate-900/80 border-white/10 text-white'
            }`}
          >
            <Droplets className="w-3.5 h-3.5 text-sky-400" />
            <span>{normalized.humidityPct}% umidade</span>
          </div>
        )}

        {normalized.windKmh !== undefined && (
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-black tabular-nums ${
              isLight
                ? 'bg-white border-slate-200 text-slate-900'
                : 'bg-slate-900/80 border-white/10 text-white'
            }`}
          >
            <Wind className="w-3.5 h-3.5 text-teal-400" />
            <span>{normalized.windKmh} km/h vento</span>
          </div>
        )}
      </div>

      {advisory && (
        <div
          className={`rounded-xl border px-3 py-2 text-[10px] font-semibold leading-relaxed ${
            advisory.level === 'high'
              ? isLight
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
              : advisory.level === 'moderate'
              ? isLight
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
              : isLight
              ? 'bg-sky-50 border-sky-200 text-sky-800'
              : 'bg-sky-500/10 border-sky-500/25 text-sky-300'
          }`}
        >
          <strong className="uppercase tracking-wider mr-1">{advisory.label}:</strong>
          {advisory.description}
        </div>
      )}
    </section>
  );
}
