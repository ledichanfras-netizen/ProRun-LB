import { getLocalDateString, parseDateString } from './time';

export type WeatherCondition = 'sun' | 'cloudy' | 'rain' | 'wind';

export interface WorkoutWeather {
  condition?: WeatherCondition;
  temperatureC?: number;
  humidityPct?: number;
  windKmh?: number;
  apparentTempC?: number;
  source?: 'auto_gps' | 'manual';
  fetchedAt?: string;
}

export interface WeatherConditionMeta {
  id: WeatherCondition;
  label: string;
  emoji: string;
}

export const WEATHER_CONDITION_OPTIONS: WeatherConditionMeta[] = [
  { id: 'sun', label: 'Sol', emoji: '☀️' },
  { id: 'cloudy', label: 'Nublado', emoji: '⛅' },
  { id: 'rain', label: 'Chuva', emoji: '🌧️' },
  { id: 'wind', label: 'Vento', emoji: '💨' },
];

export function getWeatherConditionMeta(condition?: WeatherCondition): WeatherConditionMeta {
  return (
    WEATHER_CONDITION_OPTIONS.find((item) => item.id === condition) || {
      id: 'sun',
      label: 'Sol',
      emoji: '☀️',
    }
  );
}

export function hasWorkoutWeather(weather?: WorkoutWeather | null): boolean {
  if (!weather || typeof weather !== 'object') return false;
  return Boolean(
    weather.condition ||
      (typeof weather.temperatureC === 'number' && Number.isFinite(weather.temperatureC)) ||
      (typeof weather.humidityPct === 'number' && Number.isFinite(weather.humidityPct)) ||
      (typeof weather.windKmh === 'number' && Number.isFinite(weather.windKmh))
  );
}

export function normalizeWorkoutWeather(weather?: WorkoutWeather | null): WorkoutWeather | undefined {
  if (!weather || typeof weather !== 'object') return undefined;

  const validConditions: WeatherCondition[] = ['sun', 'cloudy', 'rain', 'wind'];
  const condition =
    weather.condition && validConditions.includes(weather.condition) ? weather.condition : undefined;

  const temperatureC =
    typeof weather.temperatureC === 'number' &&
    Number.isFinite(weather.temperatureC) &&
    weather.temperatureC >= -50 &&
    weather.temperatureC <= 65
      ? Math.round(weather.temperatureC * 10) / 10
      : undefined;

  const humidityPct =
    typeof weather.humidityPct === 'number' && Number.isFinite(weather.humidityPct)
      ? Math.min(100, Math.max(0, Math.round(weather.humidityPct)))
      : undefined;

  const windKmh =
    typeof weather.windKmh === 'number' && Number.isFinite(weather.windKmh)
      ? Math.min(250, Math.max(0, Math.round(weather.windKmh)))
      : undefined;

  const apparentTempC =
    typeof weather.apparentTempC === 'number' &&
    Number.isFinite(weather.apparentTempC) &&
    weather.apparentTempC >= -60 &&
    weather.apparentTempC <= 75
      ? Math.round(weather.apparentTempC * 10) / 10
      : undefined;

  if (
    condition === undefined &&
    temperatureC === undefined &&
    humidityPct === undefined &&
    windKmh === undefined
  ) {
    return undefined;
  }

  return {
    ...(condition !== undefined ? { condition } : {}),
    ...(temperatureC !== undefined ? { temperatureC } : {}),
    ...(humidityPct !== undefined ? { humidityPct } : {}),
    ...(windKmh !== undefined ? { windKmh } : {}),
    ...(apparentTempC !== undefined ? { apparentTempC } : {}),
    ...(weather.source === 'auto_gps' || weather.source === 'manual' ? { source: weather.source } : {}),
    ...(typeof weather.fetchedAt === 'string' && weather.fetchedAt ? { fetchedAt: weather.fetchedAt } : {}),
  };
}

export function mapWmoCodeToWeatherCondition(wmoCode?: number, windKmh?: number): WeatherCondition {
  if (typeof wmoCode === 'number' && Number.isFinite(wmoCode)) {
    const isPrecipitation =
      (wmoCode >= 51 && wmoCode <= 67) ||
      (wmoCode >= 71 && wmoCode <= 77) ||
      (wmoCode >= 80 && wmoCode <= 86) ||
      wmoCode >= 95;
    if (isPrecipitation) return 'rain';
  }

  if (typeof windKmh === 'number' && Number.isFinite(windKmh) && windKmh >= 25) {
    return 'wind';
  }

  if (typeof wmoCode === 'number' && Number.isFinite(wmoCode)) {
    if (wmoCode === 0 || wmoCode === 1) return 'sun';
    if (wmoCode === 2 || wmoCode === 3 || wmoCode === 45 || wmoCode === 48) return 'cloudy';
    return 'cloudy';
  }

  return 'sun';
}

export function parseOpenMeteoHourlySample(
  payload: any,
  targetDate: string,
  targetHour: number
): WorkoutWeather | null {
  const hourly = payload?.hourly;
  const times: unknown = hourly?.time;
  if (!Array.isArray(times) || times.length === 0) return null;

  let bestIndex = -1;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (let i = 0; i < times.length; i++) {
    const entry = times[i];
    if (typeof entry !== 'string' || !entry.includes('T')) continue;
    const [datePart, timePart] = entry.split('T');
    if (datePart !== targetDate) continue;
    const hour = Number(timePart.slice(0, 2));
    if (!Number.isFinite(hour)) continue;
    const diff = Math.abs(hour - targetHour);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIndex = i;
    }
  }

  if (bestIndex < 0) return null;

  const readAt = (arr: unknown): number | undefined => {
    if (!Array.isArray(arr)) return undefined;
    const val = Number(arr[bestIndex]);
    return Number.isFinite(val) ? val : undefined;
  };

  const temperatureC = readAt(hourly.temperature_2m);
  const humidityPct = readAt(hourly.relative_humidity_2m);
  const windKmh = readAt(hourly.wind_speed_10m);
  const apparentTempC = readAt(hourly.apparent_temperature);
  const wmoCode = readAt(hourly.weather_code);
  const condition = mapWmoCodeToWeatherCondition(wmoCode, windKmh);

  return (
    normalizeWorkoutWeather({
      condition,
      temperatureC,
      humidityPct,
      windKmh,
      apparentTempC,
      source: 'auto_gps',
      fetchedAt: new Date().toISOString(),
    }) || null
  );
}

function resolveTargetDateAndHour(params: {
  date?: string;
  time?: string;
  recordedAt?: string;
}): { targetDate: string; targetHour: number; diffDaysFromToday: number } {
  const now = new Date();
  const todayStr = getLocalDateString(now);

  let targetDate = todayStr;
  let targetHour = now.getHours();

  if (params.recordedAt) {
    const parsedRecorded = new Date(params.recordedAt);
    if (Number.isFinite(parsedRecorded.getTime())) {
      targetDate = getLocalDateString(parsedRecorded);
      const mins = parsedRecorded.getMinutes();
      targetHour = Math.min(23, parsedRecorded.getHours() + (mins >= 30 ? 1 : 0));
    }
  }

  if (params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)) {
    targetDate = params.date;
  } else if (params.date && /^\d{2}\/\d{2}\/\d{4}$/.test(params.date)) {
    const [dd, mm, yyyy] = params.date.split('/');
    targetDate = `${yyyy}-${mm}-${dd}`;
  }

  if (params.time && /^([01]?\d|2[0-3]):[0-5]\d/.test(params.time)) {
    const [hh, mm] = params.time.split(':').map(Number);
    targetHour = Math.min(23, hh + (mm >= 30 ? 1 : 0));
  }

  const todayMs = parseDateString(todayStr).getTime();
  const targetMs = parseDateString(targetDate).getTime();
  const diffDaysFromToday = Number.isFinite(targetMs)
    ? Math.round((todayMs - targetMs) / 86400000)
    : 0;

  return { targetDate, targetHour, diffDaysFromToday };
}

export async function fetchWorkoutWeather(params: {
  lat: number;
  lng: number;
  date?: string;
  time?: string;
  recordedAt?: string;
  timeoutMs?: number;
}): Promise<WorkoutWeather | null> {
  const { lat, lng, timeoutMs = 5000 } = params;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (typeof fetch !== 'function') return null;

  const { targetDate, targetHour, diffDaysFromToday } = resolveTargetDateAndHour(params);
  // Don't fetch historical/current conditions for dates further than tomorrow
  if (diffDaysFromToday < -1) return null;

  const baseUrl =
    diffDaysFromToday > 5
      ? 'https://archive-api.open-meteo.com/v1/archive'
      : 'https://api.open-meteo.com/v1/forecast';

  const url =
    `${baseUrl}?latitude=${encodeURIComponent(lat.toFixed(4))}` +
    `&longitude=${encodeURIComponent(lng.toFixed(4))}` +
    `&hourly=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
    `&timezone=auto&start_date=${targetDate}&end_date=${targetDate}`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller?.signal,
    });
    if (!response.ok) return null;
    const json = await response.json();
    return parseOpenMeteoHourlySample(json, targetDate, targetHour);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function formatWorkoutWeatherSummary(weather?: WorkoutWeather | null): string {
  const normalized = normalizeWorkoutWeather(weather);
  if (!normalized) return '';

  const parts: string[] = [];
  if (normalized.temperatureC !== undefined) {
    const tempStr = Number.isInteger(normalized.temperatureC)
      ? `${normalized.temperatureC}°C`
      : `${normalized.temperatureC.toFixed(1).replace('.', ',')}°C`;
    parts.push(tempStr);
  }
  if (normalized.humidityPct !== undefined) {
    parts.push(`${normalized.humidityPct}% umidade`);
  }
  if (normalized.windKmh !== undefined) {
    parts.push(`${normalized.windKmh} km/h vento`);
  }

  if (parts.length > 0) return parts.join(' · ');
  if (normalized.condition) return getWeatherConditionMeta(normalized.condition).label;
  return '';
}

export function formatWorkoutWeatherCompact(weather?: WorkoutWeather | null): string {
  const normalized = normalizeWorkoutWeather(weather);
  if (!normalized) return '';
  const meta = getWeatherConditionMeta(normalized.condition);
  const parts: string[] = [];
  if (normalized.temperatureC !== undefined) {
    const tempStr = Number.isInteger(normalized.temperatureC)
      ? `${normalized.temperatureC}°C`
      : `${normalized.temperatureC.toFixed(1).replace('.', ',')}°C`;
    parts.push(tempStr);
  }
  if (normalized.humidityPct !== undefined) {
    parts.push(`${normalized.humidityPct}% umid.`);
  }
  if (normalized.windKmh !== undefined) {
    parts.push(`${normalized.windKmh} km/h`);
  }
  if (parts.length === 0) return `${meta.emoji} ${meta.label}`;
  return `${meta.emoji} ${parts.join(' · ')}`;
}

export interface WeatherThermalAdvisory {
  level: 'high' | 'moderate' | 'wind';
  label: string;
  description: string;
}

export function getWeatherThermalAdvisory(
  weather?: WorkoutWeather | null
): WeatherThermalAdvisory | null {
  const normalized = normalizeWorkoutWeather(weather);
  if (!normalized) return null;

  const temp = normalized.temperatureC;
  const humidity = normalized.humidityPct;
  const wind = normalized.windKmh;

  if (
    (temp !== undefined && temp >= 28) ||
    (temp !== undefined && humidity !== undefined && temp >= 25 && humidity >= 75)
  ) {
    return {
      level: 'high',
      label: 'Carga térmica alta',
      description:
        'Calor e umidade elevados aumentam a deriva cardíaca e o esforço percebido para o mesmo pace.',
    };
  }

  if (
    (temp !== undefined && temp >= 24) ||
    (temp !== undefined && humidity !== undefined && temp >= 21 && humidity >= 80)
  ) {
    return {
      level: 'moderate',
      label: 'Calor moderado',
      description:
        'Temperatura ou umidade acima do ideal exige atenção à hidratação e leve ajuste de ritmo.',
    };
  }

  if (wind !== undefined && wind >= 25) {
    return {
      level: 'wind',
      label: 'Vento forte',
      description:
        'Vento acima de 25 km/h eleva o gasto energético e pode impactar as parciais em trechos abertos.',
    };
  }

  return null;
}

export function extractFirstCoordinate(route?: any): [number, number] | null {
  if (!route || typeof route !== 'object') return null;
  if (Array.isArray(route.points) && route.points.length > 0) {
    const first = route.points[0];
    if (Array.isArray(first) && first.length >= 2) {
      const lat = Number(first[0]);
      const lng = Number(first[1]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];
    } else if (first && typeof first === 'object') {
      const lat = Number(first.lat ?? first.latitude);
      const lng = Number(first.lng ?? first.lon ?? first.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];
    }
  }
  return null;
}
