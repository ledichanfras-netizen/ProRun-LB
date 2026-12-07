/**
 * GPS & GPX Utility functions for ProRun LB
 * - Live GPS position tracking & haversine distance calculation
 * - Polyline compression (Google Encoded Polyline algorithm) to minimize database storage (under 10KB/workout)
 * - GPX file parsing (XML parser extracts coordinates, time, elevation, speed)
 */

import type { StepTargetType, StepType, StructuredWorkout } from '../types.ts';
import { paceFromTotals, crossingSeconds } from './runCalculations.ts';
import { type KmSplit, type TelemetryPoint, calculateRunningCalories, compactWorkoutTelemetry } from './runningMetrics.ts';
import type { WorkoutWeather } from './workoutWeather.ts';

export interface GpsPoint {
  lat: number;
  lng: number;
  time?: number; // timestamp ms
  altitude?: number; // meters
}

export interface RouteData {
  polyline: string;
  points: [number, number][]; // [lat, lng] array
  totalDistanceKm: number;
  totalDurationSeconds: number;
  avgPace: string; // "05:20" min/km
  maxSpeedKmh?: number;
  elevationGainMeters?: number;
  elevationLossMeters?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  avgCadence?: number; // SPM
  maxCadence?: number; // SPM peak
  cadenceSource?: 'phone_accelerometer' | 'gpx';
  completion?: { rpe: number; observations: string };
  shoeId?: string;
  shoeName?: string;
  weather?: WorkoutWeather;
  calories?: number; // kcal
  kmSplits?: KmSplit[]; // Parciais por KM
  telemetrySamples?: TelemetryPoint[]; // Stream de telemetria compactado
  source: 'live_gps' | 'gpx_file' | 'manual_or_indoor' | 'strava_sync';
  recordedAt: string;
  stravaActivityId?: number;
  stravaExportedId?: number;
  stravaExportedAt?: string;
  completedSteps?: {
    stepId: string;
    name: string;
    type: StepType;
    targetType: StepTargetType;
    targetValue: number;
    completedDistanceMeters: number;
    completedDurationSeconds: number;
    splitTimeSeconds?: number;
    avgPace: string;
    avgSpeedKmh?: number;
    avgHeartRate?: number;
    maxHeartRate?: number;
    avgCadence?: number;
    calories?: number;
  }[];
}

export function hasRecordedGpsRoute(route: any): route is RouteData {
  if (!route || typeof route !== 'object') return false;
  if (Array.isArray(route.points) && route.points.length > 0) return true;
  if (typeof route.polyline === 'string' && route.polyline.trim().length > 0) return true;
  if (typeof route.encodedPolyline === 'string' && route.encodedPolyline.trim().length > 0) return true;
  if (Array.isArray(route.kmSplits) && route.kmSplits.length > 0) return true;
  if (Array.isArray(route.completedSteps) && route.completedSteps.length > 0) return true;
  if (Array.isArray(route.telemetrySamples) && route.telemetrySamples.length > 0) return true;
  if (route.source === 'live_gps' || route.source === 'gpx_file' || route.source === 'strava_sync') return true;
  if (typeof route.totalDistanceKm === 'number' && Number.isFinite(route.totalDistanceKm) && route.totalDistanceKm > 0) return true;
  if (typeof route.totalDurationSeconds === 'number' && Number.isFinite(route.totalDurationSeconds) && route.totalDurationSeconds > 0) return true;
  return false;
}

/**
 * Calculates distance between two GPS coordinates using Haversine formula
 * Returns distance in kilometers
 */
export function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Encodes array of [lat, lng] points into a lightweight Polyline string
 * Reduces storage requirement by 90%+ compared to storing full raw point arrays
 */
export function encodePolyline(points: [number, number][]): string {
  let result = '';
  let prevLat = 0;
  let prevLng = 0;

  for (const [lat, lng] of points) {
    const late5 = Math.round(lat * 1e5);
    const lnge5 = Math.round(lng * 1e5);

    const dLat = late5 - prevLat;
    const dLng = lnge5 - prevLng;

    prevLat = late5;
    prevLng = lnge5;

    result += encodeSignedNumber(dLat) + encodeSignedNumber(dLng);
  }

  return result;
}

function encodeSignedNumber(num: number): string {
  let sgn_num = num < 0 ? ~(num << 1) : num << 1;
  let encodeString = '';
  while (sgn_num >= 0x20) {
    encodeString += String.fromCharCode((0x20 | (sgn_num & 0x1f)) + 63);
    sgn_num >>= 5;
  }
  encodeString += String.fromCharCode(sgn_num + 63);
  return encodeString;
}

/**
 * Decodes a Polyline string back into [lat, lng] coordinates
 */
export function decodePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let b: number;
    let shift = 0;
    let result = 0;

    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);

    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);

    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push([lat / 1e5, lng / 1e5]);
  }

  return points;
}

/**
 * Formats pace in min/km (e.g. 330 seconds/km -> "05:30")
 */
export function formatPace(totalSeconds: number, distanceKm: number): string {
  return paceFromTotals(totalSeconds, distanceKm);
}

/**
 * Formats time duration in hh:mm:ss or mm:ss
 */
export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  if (hours > 0) {
    return `${hours.toString().padStart(2, '0')}:${minutes
      .toString()
      .padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

/**
 * Parses GPX (GPS Exchange Format XML) from GPS watches, Strava, Apple Watch, Polar, Coros
 */
export function parseGpxFile(gpxXmlText: string, weightKg = 70, structuredWorkout?: StructuredWorkout | null): RouteData {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(gpxXmlText, 'application/xml');

  const parserError = xmlDoc.querySelector('parsererror');
  if (parserError) {
    throw new Error('Arquivo GPX corrompido ou formato XML inválido.');
  }

  const trkpts = xmlDoc.querySelectorAll('trkpt');
  if (!trkpts || trkpts.length === 0) {
    throw new Error('Nenhum ponto de rastreamento GPS encontrado no arquivo GPX.');
  }

  const rawPoints: { lat: number; lng: number; time?: number; ele?: number; cadence?: number; heartRate?: number }[] = [];
  let totalDistanceKm = 0;
  let totalElevationGain = 0;
  let totalElevationLoss = 0;
  let hasElevation = false;
  let lastEle: number | null = null;

  for (let i = 0; i < trkpts.length; i++) {
    const pt = trkpts[i];
    const lat = parseFloat(pt.getAttribute('lat') || '');
    const lon = parseFloat(pt.getAttribute('lon') || '');

    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;

    const timeEl = pt.querySelector('time');
    const eleEl = pt.querySelector('ele');

    const time = timeEl && timeEl.textContent ? new Date(timeEl.textContent).getTime() : undefined;
    const ele = eleEl && eleEl.textContent ? parseFloat(eleEl.textContent) : undefined;

    if (ele !== undefined && !isNaN(ele)) {
      hasElevation = true;
      if (lastEle !== null && ele < lastEle) totalElevationLoss += lastEle - ele;
      if (lastEle !== null && ele > lastEle) {
        totalElevationGain += ele - lastEle;
      }
      lastEle = ele;
    }

    if (rawPoints.length > 0) {
      const prev = rawPoints[rawPoints.length - 1];
      const d = calculateHaversineDistance(prev.lat, prev.lng, lat, lon);
      totalDistanceKm += d;
    }

    const extensions = Array.from(pt.getElementsByTagName('*'));
    const readExtension = (names: string[]) => {
      const element = extensions.find(node => names.includes(node.localName.toLowerCase()));
      const value = Number(element?.textContent);
      return Number.isFinite(value) && value > 0 ? value : undefined;
    };
    rawPoints.push({ lat, lng: lon, time, ele, cadence: readExtension(['cad', 'cadence']), heartRate: readExtension(['hr', 'heartrate']) });
  }

  if (rawPoints.length < 2) {
    throw new Error('O arquivo GPX possui dados de rota insuficientes.');
  }

  // Calculate duration
  let totalDurationSeconds = 0;
  const firstTime = rawPoints[0].time;
  const lastTime = rawPoints[rawPoints.length - 1].time;

  if (firstTime && lastTime && lastTime > firstTime) {
    totalDurationSeconds = Math.round((lastTime - firstTime) / 1000);
  } else {
    // Missing timestamps must be supplied by the athlete during review.
    totalDurationSeconds = 0;
  }

  // Simplify points to reduce polyline footprint (take max 800 sampled points for ultra long runs)
  const sampledPoints: [number, number][] = [];
  const step = Math.max(1, Math.floor(rawPoints.length / 800));
  for (let i = 0; i < rawPoints.length; i += step) {
    sampledPoints.push([rawPoints[i].lat, rawPoints[i].lng]);
  }
  // Always include the finish point
  const lastPt = rawPoints[rawPoints.length - 1];
  if (sampledPoints[sampledPoints.length - 1][0] !== lastPt.lat || sampledPoints[sampledPoints.length - 1][1] !== lastPt.lng) {
    sampledPoints.push([lastPt.lat, lastPt.lng]);
  }

  const polyline = encodePolyline(sampledPoints);
  const avgPace = formatPace(totalDurationSeconds, totalDistanceKm);
  const totalCalories = calculateRunningCalories(weightKg, totalDistanceKm, totalElevationGain);

  const kmSplits: KmSplit[] = [];
  const telemetrySamples: TelemetryPoint[] = [];
  let accDist = 0;
  let previousSeconds = 0;
  let lastCrossing = 0;
  let nextKm = 1;
  let cadenceWeighted = 0;
  let cadenceSeconds = 0;
  let splitHrSum = 0;
  let splitHrCount = 0;
  let splitCadSum = 0;
  let splitCadCount = 0;
  const cadences = rawPoints.flatMap(point => point.cadence ? [point.cadence] : []);
  const heartRates = rawPoints.flatMap(point => point.heartRate ? [point.heartRate] : []);
  for (let i = 1; i < rawPoints.length; i++) {
    const prev = rawPoints[i - 1], curr = rawPoints[i];
    const before = accDist;
    accDist += calculateHaversineDistance(prev.lat, prev.lng, curr.lat, curr.lng);
    if (!firstTime || !curr.time || curr.time <= firstTime || curr.time < (prev.time || firstTime)) continue;
    const elapsed = (curr.time - firstTime) / 1000;
    const interval = prev.time ? (curr.time - prev.time) / 1000 : 0;
    if (curr.cadence && interval > 0) { cadenceWeighted += curr.cadence * interval; cadenceSeconds += interval; }
    if (curr.heartRate && curr.heartRate > 0) { splitHrSum += curr.heartRate; splitHrCount++; }
    if (curr.cadence && curr.cadence > 0) { splitCadSum += curr.cadence; splitCadCount++; }
    while (accDist >= nextKm) {
      const crossing = crossingSeconds({ seconds: previousSeconds, kilometers: before }, { seconds: elapsed, kilometers: accDist }, nextKm);
      const duration = crossing - lastCrossing;
      kmSplits.push({ km: nextKm, durationSeconds: duration, splitTimeSeconds: crossing,
        pace: formatPace(duration, 1), paceSeconds: Math.round(duration),
        avgCadence: splitCadCount > 0 ? Math.round(splitCadSum / splitCadCount) : undefined,
        avgHeartRate: splitHrCount > 0 ? Math.round(splitHrSum / splitHrCount) : undefined,
        calories: calculateRunningCalories(weightKg, 1) });
      splitHrSum = 0; splitHrCount = 0; splitCadSum = 0; splitCadCount = 0;
      lastCrossing = crossing; nextKm++;
    }
    telemetrySamples.push({ distanceKm: accDist, durationSeconds: elapsed,
      paceSeconds: accDist > 0 ? Math.round(elapsed / accDist) : 0,
      paceFormatted: formatPace(elapsed, accDist), cadenceSpm: curr.cadence ?? null,
      altitudeMeters: curr.ele, calories: calculateRunningCalories(weightKg, accDist), heartRate: curr.heartRate });
    previousSeconds = elapsed;
  }
  const finalDistance = totalDistanceKm - (nextKm - 1);
  const finalDuration = totalDurationSeconds - lastCrossing;
  if (finalDuration >= 3 && finalDistance >= 0.05) {
    const partialKmLabel = finalDistance >= 0.999 ? nextKm : Number(totalDistanceKm.toFixed(2));
    kmSplits.push({ km: partialKmLabel, durationSeconds: finalDuration, splitTimeSeconds: totalDurationSeconds,
      pace: formatPace(finalDuration, finalDistance), paceSeconds: Math.round(finalDuration / finalDistance),
      avgCadence: splitCadCount > 0 ? Math.round(splitCadSum / splitCadCount) : undefined,
      avgHeartRate: splitHrCount > 0 ? Math.round(splitHrSum / splitHrCount) : undefined,
      calories: calculateRunningCalories(weightKg, finalDistance) });
  }
  const avgCadence = cadenceSeconds > 0 ? Math.round(cadenceWeighted / cadenceSeconds) : undefined;
  let completedSteps: RouteData['completedSteps'];
  if (structuredWorkout?.steps?.some((s) => s.type === 'interval') && telemetrySamples.length >= 2) {
    const ordered = [{ distanceKm: 0, durationSeconds: 0 }, ...telemetrySamples];
    const maxDistKm = ordered[ordered.length - 1].distanceKm;
    const maxDurSec = ordered[ordered.length - 1].durationSeconds;
    const steps: NonNullable<RouteData['completedSteps']> = [];
    let cKm = 0;
    let cSec = 0;
    const interpTime = (targetKm: number) => {
      if (targetKm <= ordered[0].distanceKm) return ordered[0].durationSeconds;
      if (targetKm >= maxDistKm) return maxDurSec;
      for (let idx = 1; idx < ordered.length; idx++) {
        if (ordered[idx].distanceKm >= targetKm) {
          return crossingSeconds(
            { seconds: ordered[idx - 1].durationSeconds, kilometers: ordered[idx - 1].distanceKm },
            { seconds: ordered[idx].durationSeconds, kilometers: ordered[idx].distanceKm },
            targetKm
          );
        }
      }
      return maxDurSec;
    };
    const interpDist = (targetSec: number) => {
      if (targetSec <= ordered[0].durationSeconds) return ordered[0].distanceKm;
      if (targetSec >= maxDurSec) return maxDistKm;
      for (let idx = 1; idx < ordered.length; idx++) {
        if (ordered[idx].durationSeconds >= targetSec) {
          const span = ordered[idx].durationSeconds - ordered[idx - 1].durationSeconds;
          if (span <= 0) return ordered[idx].distanceKm;
          const frac = Math.min(1, Math.max(0, (targetSec - ordered[idx - 1].durationSeconds) / span));
          return ordered[idx - 1].distanceKm + (ordered[idx].distanceKm - ordered[idx - 1].distanceKm) * frac;
        }
      }
      return maxDistKm;
    };
    const extractStepBiometrics = (startSec: number, endSec: number, meters: number, secs: number) => {
      const windowSamples = telemetrySamples.filter(
        (pt) => pt.durationSeconds >= startSec && pt.durationSeconds <= endSec
      );
      const hrVals = windowSamples
        .map((pt) => pt.heartRate)
        .filter((hr): hr is number => typeof hr === 'number' && Number.isFinite(hr) && hr > 0);
      const cadVals = windowSamples
        .map((pt) => pt.cadenceSpm)
        .filter((cad): cad is number => typeof cad === 'number' && Number.isFinite(cad) && cad > 0);
      const avgSpeedKmh =
        meters > 0 && secs > 0
          ? Number((((meters / 1000) * 3600) / secs).toFixed(1))
          : undefined;
      return {
        splitTimeSeconds: Math.round(endSec),
        avgSpeedKmh: avgSpeedKmh && avgSpeedKmh <= 60 ? avgSpeedKmh : undefined,
        avgHeartRate: hrVals.length
          ? Math.round(hrVals.reduce((a, b) => a + b, 0) / hrVals.length)
          : undefined,
        maxHeartRate: hrVals.length ? Math.round(Math.max(...hrVals)) : undefined,
        avgCadence: cadVals.length
          ? Math.round(cadVals.reduce((a, b) => a + b, 0) / cadVals.length)
          : undefined,
        calories: meters > 10 ? calculateRunningCalories(weightKg, meters / 1000) : undefined,
      };
    };
    for (const s of structuredWorkout.steps) {
      if (s.targetType === 'distance' && s.targetValue > 0) {
        const sKm = s.targetValue / 1000;
        if (maxDistKm < cKm + sKm * 0.45) break;
        const endKm = Math.min(cKm + sKm, maxDistKm);
        const endSec = interpTime(endKm);
        const meters = Math.max(0, Math.round((endKm - cKm) * 1000));
        const secs = Math.max(1, Math.round(endSec - cSec));
        const bio = extractStepBiometrics(cSec, endSec, meters, secs);
        steps.push({
          stepId: s.id,
          name: s.name,
          type: s.type,
          targetType: s.targetType,
          targetValue: s.targetValue,
          completedDistanceMeters: meters,
          completedDurationSeconds: secs,
          avgPace: formatPace(secs, meters / 1000),
          ...bio,
        });
        cKm = endKm;
        cSec = Math.max(cSec, endSec);
      } else if (s.targetType === 'time' && s.targetValue > 0) {
        if (maxDurSec < cSec + s.targetValue * 0.45) break;
        const endSec = Math.min(cSec + s.targetValue, maxDurSec);
        const endKm = interpDist(endSec);
        const meters = Math.max(0, Math.round((endKm - cKm) * 1000));
        const secs = Math.max(1, Math.round(endSec - cSec));
        const bio = extractStepBiometrics(cSec, endSec, meters, secs);
        steps.push({
          stepId: s.id,
          name: s.name,
          type: s.type,
          targetType: s.targetType,
          targetValue: s.targetValue,
          completedDistanceMeters: meters,
          completedDurationSeconds: secs,
          avgPace: formatPace(secs, meters / 1000),
          ...bio,
        });
        cKm = Math.max(cKm, endKm);
        cSec = endSec;
      }
    }
    if (steps.length > 0) completedSteps = steps;
  }
  return {
    polyline, points: sampledPoints, totalDistanceKm, totalDurationSeconds, avgPace,
    avgCadence, maxCadence: cadences.length ? Math.max(...cadences) : undefined,
    cadenceSource: cadences.length ? 'gpx' : undefined,
    maxHeartRate: heartRates.length ? Math.max(...heartRates) : undefined,
    avgHeartRate: heartRates.length ? Math.round(heartRates.reduce((a, b) => a + b, 0) / heartRates.length) : undefined,
    calories: totalCalories, kmSplits: kmSplits.length ? kmSplits : undefined,
    telemetrySamples: compactWorkoutTelemetry(telemetrySamples),
    elevationGainMeters: hasElevation ? Math.round(totalElevationGain) : undefined,
    elevationLossMeters: hasElevation ? Math.round(totalElevationLoss) : undefined,
    source: 'gpx_file',
    recordedAt: new Date().toISOString(),
    ...(completedSteps ? { completedSteps } : {})
  };
}

/**
 * ============================================================================
 * SISTEMA DE BLINDAGEM E AUTO-RECUPERAÇÃO DE CORRIDA (CRASH & BACK-BUTTON GUARD)
 * Salva continuamente o progresso do treino no dispositivo para evitar perda
 * por toque acidental no botão Voltar, fechamento de aba ou queda de bateria.
 * ============================================================================
 */
export const ACTIVE_WORKOUT_BACKUP_KEY = 'prorun_active_gps_workout_backup_v1';

export interface ActiveWorkoutBackup {
  workoutType: string;
  workoutDescription?: string;
  plannedDistanceKm?: number;
  athleteWeight: number;
  weekIndex?: number;
  dayIndex?: number;
  distanceKm: number;
  durationSeconds: number;
  currentPace: string;
  gpsPoints: [number, number][];
  currentPosition: [number, number] | null;
  elevationGainMeters: number;
  currentCalories: number;
  currentCadence: number;
  maxCadence: number;
  cadenceSummary?: { sum: number; count: number };
  maxSpeedKmh?: number;
  heartRateDeviceId?: string;
  heartRateExpected?: boolean;
  heartRateSummary?: {sum:number;count:number;max:number};
  heartRateAverage: number | null;
  heartRateMax: number | null;
  kmSplits: KmSplit[];
  telemetrySamples: TelemetryPoint[];
  activeStepIndex: number;
  stepDistanceMeters: number;
  stepDurationSeconds: number;
  stepHeartRateSummary?: { sum: number; count: number; max: number };
  stepCadenceSummary?: { sum: number; count: number };
  stepStartCalories?: number;
  completedSteps: any[];
  activeStructured?: any;
  savedAt: string; // ISO string
}

// Retain the previous committed snapshot if the latest write is damaged or fails.
export const PREVIOUS_WORKOUT_BACKUP_KEY = `${ACTIVE_WORKOUT_BACKUP_KEY}_previous`;

export function saveActiveWorkoutBackup(backup: ActiveWorkoutBackup): boolean {
  const payload = {...backup, savedAt: new Date().toISOString()};
  try {
    const serialized = JSON.stringify(payload);
    const previous = localStorage.getItem(ACTIVE_WORKOUT_BACKUP_KEY);
    // Rotation is best effort: lack of room must not prevent the latest checkpoint.
    if (previous) {
      try { localStorage.setItem(PREVIOUS_WORKOUT_BACKUP_KEY, previous); } catch {}
    }
    try {
      localStorage.setItem(ACTIVE_WORKOUT_BACKUP_KEY, serialized);
    } catch {
      // Free only our redundant copy; never delete other application data.
      localStorage.removeItem(PREVIOUS_WORKOUT_BACKUP_KEY);
      localStorage.setItem(ACTIVE_WORKOUT_BACKUP_KEY, serialized);
    }
    return true;
  } catch (err) {
    console.warn('Auto-save workout backup warning:', err);
    return false;
  }
}

export function getActiveWorkoutBackup(): ActiveWorkoutBackup | null {
  const candidates: ActiveWorkoutBackup[] = [];
  for (const key of [ACTIVE_WORKOUT_BACKUP_KEY, PREVIOUS_WORKOUT_BACKUP_KEY]) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as ActiveWorkoutBackup;
      if (!parsed || !Number.isFinite(parsed.durationSeconds) || !Number.isFinite(parsed.distanceKm)
        || (parsed.durationSeconds < 3 && parsed.distanceKm <= 0)
        || !Array.isArray(parsed.gpsPoints) || !Number.isFinite(Date.parse(parsed.savedAt))) continue;
      candidates.push(parsed);
    } catch { /* A damaged copy must not prevent recovery from the other one. */ }
  }
  // An unfinished run is retained until explicitly saved or discarded, even after 24h.
  return candidates.sort((a,b)=>Date.parse(b.savedAt)-Date.parse(a.savedAt))[0] || null;
}

export function clearActiveWorkoutBackup(): void {
  for (const key of [ACTIVE_WORKOUT_BACKUP_KEY, PREVIOUS_WORKOUT_BACKUP_KEY]) {
    try { localStorage.removeItem(key); } catch {}
  }
}

/** Request protection against automatic browser eviction when supported. */
export async function requestWorkoutStoragePersistence(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch { return false; }
}

export function convertBackupToRouteData(backup: ActiveWorkoutBackup): RouteData {
  const hasGps = backup.gpsPoints && backup.gpsPoints.length >= 2 && backup.distanceKm >= 0.02;
  const polyline = hasGps ? encodePolyline(backup.gpsPoints) : '';
  const avgPace = hasGps ? formatPace(backup.durationSeconds, backup.distanceKm) : formatPace(backup.durationSeconds, backup.distanceKm);
  const finalCalories = backup.currentCalories || calculateRunningCalories(backup.athleteWeight || 70, backup.distanceKm, backup.elevationGainMeters);

  return {
    polyline,
    points: backup.gpsPoints || [],
    totalDistanceKm: backup.distanceKm || 0,
    totalDurationSeconds: backup.durationSeconds || 0,
    avgPace,
    elevationGainMeters: backup.elevationGainMeters || undefined,
    avgCadence: backup.cadenceSummary?.count ? Math.round(backup.cadenceSummary.sum / backup.cadenceSummary.count) : undefined,
    cadenceSource: backup.cadenceSummary?.count ? 'phone_accelerometer' : undefined,
    maxHeartRate: backup.heartRateMax || undefined,
    maxSpeedKmh: backup.maxSpeedKmh,
    maxCadence: backup.maxCadence > 0 ? backup.maxCadence : undefined,
    calories: finalCalories,
    kmSplits: backup.kmSplits && backup.kmSplits.length > 0 ? backup.kmSplits : undefined,
    telemetrySamples: backup.telemetrySamples && backup.telemetrySamples.length > 0 ? compactWorkoutTelemetry(backup.telemetrySamples) : undefined,
    source: hasGps ? 'live_gps' : 'manual_or_indoor',
    recordedAt: backup.savedAt || new Date().toISOString(),
    avgHeartRate: backup.heartRateAverage || undefined,
    completedSteps: backup.completedSteps && backup.completedSteps.length > 0 ? backup.completedSteps : undefined
  };
}

export const COMPLETED_UNSAVED_ROUTE_KEY = 'prorun_completed_unsaved_route_v1';

export interface UnsavedRouteBackup {
  routeData: RouteData;
  workoutContext?: { weekIndex?: number; dayIndex?: number };
  savedAt: string;
}

export function saveUnsavedRouteBackup(routeData: RouteData, workoutContext?: { weekIndex?: number; dayIndex?: number }): void {
  try {
    const payload: UnsavedRouteBackup = {
      routeData,
      workoutContext,
      savedAt: new Date().toISOString()
    };
    localStorage.setItem(COMPLETED_UNSAVED_ROUTE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('Error saving unsaved route backup:', err);
  }
}

export function getUnsavedRouteBackup(): UnsavedRouteBackup | null {
  try {
    const raw = localStorage.getItem(COMPLETED_UNSAVED_ROUTE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UnsavedRouteBackup;
    const savedTime = new Date(parsed.savedAt).getTime();
    if (isNaN(savedTime) || Date.now() - savedTime > 48 * 60 * 60 * 1000) {
      localStorage.removeItem(COMPLETED_UNSAVED_ROUTE_KEY);
      return null;
    }
    return parsed;
  } catch (err) {
    return null;
  }
}

export function clearUnsavedRouteBackup(): void {
  try {
    localStorage.removeItem(COMPLETED_UNSAVED_ROUTE_KEY);
  } catch (err) {}
}

