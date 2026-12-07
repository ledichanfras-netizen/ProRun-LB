import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudRain,
  CloudSun,
  Droplets,
  Loader2,
  RefreshCw,
  Sun,
  Thermometer,
  Trash2,
  Wind,
} from 'lucide-react';
import {
  WEATHER_CONDITION_OPTIONS,
  type WeatherCondition,
  type WorkoutWeather,
  fetchWorkoutWeather,
  getWeatherThermalAdvisory,
  hasWorkoutWeather,
  normalizeWorkoutWeather,
} from '../utils/workoutWeather';

function renderConditionIcon(condition: WeatherCondition, className = 'w-3.5 h-3.5') {
  switch (condition) {
    case 'sun':
      return <Sun className={className} />;
    case 'cloudy':
      return <Cloud className={className} />;
    case 'rain':
      return <CloudRain className={className} />;
    case 'wind':
      return <Wind className={className} />;
  }
}

function parseNumericField(raw: string): number | undefined {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed || trimmed === '-' || trimmed === '.' || trimmed === '-.') return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function WorkoutWeatherField({
  value,
  onChange,
  coords,
  date,
  time,
  recordedAt,
  autoFetchOnMount = false,
  collapsible = false,
  isLight = false,
  disabled = false,
}: {
  value?: WorkoutWeather | null;
  onChange: (next: WorkoutWeather | undefined) => void;
  coords?: [number, number] | null;
  date?: string;
  time?: string;
  recordedAt?: string;
  autoFetchOnMount?: boolean;
  collapsible?: boolean;
  isLight?: boolean;
  disabled?: boolean;
}) {
  const hasValue = hasWorkoutWeather(value);
  const [expanded, setExpanded] = useState<boolean>(() => !collapsible || hasValue);
  const [fetching, setFetching] = useState(false);
  const [fetchHint, setFetchHint] = useState('');
  const [tempText, setTempText] = useState<string>(() =>
    value?.temperatureC !== undefined ? String(value.temperatureC) : ''
  );
  const [humidityText, setHumidityText] = useState<string>(() =>
    value?.humidityPct !== undefined ? String(value.humidityPct) : ''
  );
  const [windText, setWindText] = useState<string>(() =>
    value?.windKmh !== undefined ? String(value.windKmh) : ''
  );
  const autoTriedRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (hasValue) setExpanded(true);
  }, [hasValue]);

  useEffect(() => {
    const extTemp = value?.temperatureC !== undefined ? String(value.temperatureC) : '';
    if (parseNumericField(tempText) !== value?.temperatureC) {
      setTempText(extTemp);
    }
    const extHum = value?.humidityPct !== undefined ? String(value.humidityPct) : '';
    if (parseNumericField(humidityText) !== value?.humidityPct) {
      setHumidityText(extHum);
    }
    const extWind = value?.windKmh !== undefined ? String(value.windKmh) : '';
    if (parseNumericField(windText) !== value?.windKmh) {
      setWindText(extWind);
    }
  }, [value?.temperatureC, value?.humidityPct, value?.windKmh]);

  const handleFetchFromGps = async (silent = false) => {
    if (!coords || fetching) return;
    setFetching(true);
    if (!silent) setFetchHint('');
    const result = await fetchWorkoutWeather({
      lat: coords[0],
      lng: coords[1],
      date,
      time,
      recordedAt,
    });
    setFetching(false);
    if (result) {
      onChangeRef.current(result);
      setTempText(result.temperatureC !== undefined ? String(result.temperatureC) : '');
      setHumidityText(result.humidityPct !== undefined ? String(result.humidityPct) : '');
      setWindText(result.windKmh !== undefined ? String(result.windKmh) : '');
      setFetchHint('Preenchido pelo GPS');
    } else if (!silent) {
      setFetchHint('Sem resposta automática agora. Preencha manualmente se quiser.');
    }
  };

  useEffect(() => {
    if (!autoFetchOnMount || autoTriedRef.current || hasValue || !coords) return;
    autoTriedRef.current = true;
    handleFetchFromGps(true);
  }, [autoFetchOnMount, hasValue, coords?.[0], coords?.[1], date, time, recordedAt]);

  const emitChange = (partial: Partial<WorkoutWeather>, nextSource?: 'manual' | 'auto_gps') => {
    const merged: WorkoutWeather = {
      ...(value || {}),
      ...partial,
      source: nextSource || 'manual',
    };
    const normalized = normalizeWorkoutWeather(merged);
    onChange(normalized);
  };

  const handleToggleCondition = (cond: WeatherCondition) => {
    setFetchHint('');
    const nextCondition = value?.condition === cond ? undefined : cond;
    emitChange({ condition: nextCondition }, 'manual');
  };

  const handleTempInput = (raw: string) => {
    setTempText(raw);
    setFetchHint('');
    emitChange({ temperatureC: parseNumericField(raw) }, 'manual');
  };

  const handleHumidityInput = (raw: string) => {
    const cleaned = raw.replace(/\D/g, '').slice(0, 3);
    setHumidityText(cleaned);
    setFetchHint('');
    emitChange({ humidityPct: parseNumericField(cleaned) }, 'manual');
  };

  const handleWindInput = (raw: string) => {
    const cleaned = raw.replace(/\D/g, '').slice(0, 3);
    setWindText(cleaned);
    setFetchHint('');
    emitChange({ windKmh: parseNumericField(cleaned) }, 'manual');
  };

  const handleClear = () => {
    setTempText('');
    setHumidityText('');
    setWindText('');
    setFetchHint('');
    onChange(undefined);
  };

  if (collapsible && !expanded) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setExpanded(true)}
        className={`w-full min-h-[44px] px-4 py-2.5 rounded-2xl border border-dashed text-xs font-black uppercase tracking-wider flex items-center justify-between gap-2 transition-all cursor-pointer disabled:opacity-50 ${
          isLight
            ? 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-700'
            : 'bg-white/[0.03] hover:bg-white/[0.06] border-white/15 text-slate-300'
        }`}
      >
        <span className="inline-flex items-center gap-2">
          <CloudSun className="w-4 h-4 text-amber-400" />
          + Registrar clima do treino (opcional)
        </span>
        <span className="text-[10px] font-bold text-slate-400">Temp · Umidade · Vento</span>
      </button>
    );
  }

  const advisory = getWeatherThermalAdvisory(value);

  return (
    <div
      className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-colors ${
        isLight
          ? 'bg-slate-50 border-slate-200 text-slate-900'
          : 'bg-white/[0.04] border-white/10 text-slate-100'
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <CloudSun className="w-4 h-4 text-amber-400 shrink-0" />
          <span
            className={`text-[10px] font-black uppercase tracking-wider ${
              isLight ? 'text-slate-800' : 'text-slate-200'
            }`}
          >
            Clima do treino (opcional)
          </span>
          {value?.source === 'auto_gps' && (
            <span
              className={`text-[9px] font-bold px-2 py-0.5 rounded-md border ${
                isLight
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              }`}
            >
              Auto GPS
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {coords && (
            <button
              type="button"
              disabled={disabled || fetching}
              onClick={() => handleFetchFromGps(false)}
              className={`min-h-[32px] px-2.5 py-1 rounded-xl border text-[10px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
                isLight
                  ? 'bg-white hover:bg-emerald-50 text-emerald-700 border-slate-200'
                  : 'bg-slate-900 hover:bg-slate-800 text-emerald-300 border-white/10'
              }`}
            >
              {fetching ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3" />
              )}
              <span>{fetching ? 'Buscando...' : 'Buscar do GPS'}</span>
            </button>
          )}
          {hasValue && (
            <button
              type="button"
              disabled={disabled}
              onClick={handleClear}
              aria-label="Limpar clima do treino"
              className={`min-h-[32px] px-2 py-1 rounded-xl border text-[10px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer disabled:opacity-50 ${
                isLight
                  ? 'bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border-slate-200'
                  : 'bg-slate-900 hover:bg-rose-500/15 text-slate-400 hover:text-rose-300 border-white/10'
              }`}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Chips de condição */}
      <div className="grid grid-cols-4 gap-1.5">
        {WEATHER_CONDITION_OPTIONS.map((option) => {
          const active = value?.condition === option.id;
          return (
            <button
              key={option.id}
              type="button"
              disabled={disabled}
              onClick={() => handleToggleCondition(option.id)}
              className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
                active
                  ? isLight
                    ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-xs'
                    : 'bg-amber-400 text-slate-950 border-amber-400 shadow-xs'
                  : isLight
                  ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                  : 'bg-slate-900/70 hover:bg-white/10 text-slate-300 border-white/10'
              }`}
            >
              {renderConditionIcon(option.id, 'w-3.5 h-3.5 shrink-0')}
              <span className="truncate">{option.label}</span>
            </button>
          );
        })}
      </div>

      {/* Entradas numéricas compactas */}
      <div className="grid grid-cols-3 gap-2">
        <label className="block space-y-1">
          <span
            className={`text-[9px] font-black uppercase tracking-wider flex items-center gap-1 ${
              isLight ? 'text-slate-600' : 'text-slate-400'
            }`}
          >
            <Thermometer className="w-3 h-3 text-amber-500" /> Temp. (°C)
          </span>
          <input
            type="text"
            inputMode="decimal"
            disabled={disabled}
            placeholder="26"
            aria-label="Temperatura em graus Celsius"
            value={tempText}
            onChange={(e) => handleTempInput(e.target.value)}
            className={`pro-input w-full py-2 px-3 text-xs font-bold rounded-xl ${
              isLight
                ? 'bg-white border-slate-300 text-slate-900'
                : 'bg-slate-900/80 border-white/10 text-white'
            }`}
          />
        </label>

        <label className="block space-y-1">
          <span
            className={`text-[9px] font-black uppercase tracking-wider flex items-center gap-1 ${
              isLight ? 'text-slate-600' : 'text-slate-400'
            }`}
          >
            <Droplets className="w-3 h-3 text-sky-400" /> Umidade (%)
          </span>
          <input
            type="text"
            inputMode="numeric"
            disabled={disabled}
            placeholder="70"
            aria-label="Umidade relativa em porcentagem"
            value={humidityText}
            onChange={(e) => handleHumidityInput(e.target.value)}
            className={`pro-input w-full py-2 px-3 text-xs font-bold rounded-xl ${
              isLight
                ? 'bg-white border-slate-300 text-slate-900'
                : 'bg-slate-900/80 border-white/10 text-white'
            }`}
          />
        </label>

        <label className="block space-y-1">
          <span
            className={`text-[9px] font-black uppercase tracking-wider flex items-center gap-1 ${
              isLight ? 'text-slate-600' : 'text-slate-400'
            }`}
          >
            <Wind className="w-3 h-3 text-teal-400" /> Vento (km/h)
          </span>
          <input
            type="text"
            inputMode="numeric"
            disabled={disabled}
            placeholder="12"
            aria-label="Velocidade do vento em km/h"
            value={windText}
            onChange={(e) => handleWindInput(e.target.value)}
            className={`pro-input w-full py-2 px-3 text-xs font-bold rounded-xl ${
              isLight
                ? 'bg-white border-slate-300 text-slate-900'
                : 'bg-slate-900/80 border-white/10 text-white'
            }`}
          />
        </label>
      </div>

      {fetchHint && (
        <p className={`text-[10px] font-semibold ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
          {fetchHint}
        </p>
      )}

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
    </div>
  );
}
