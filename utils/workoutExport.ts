import type { WorkoutType } from '../types.ts';
import {
  calculateHaversineDistance,
  decodePolyline,
  encodePolyline,
  formatPace,
  type RouteData,
} from './gpsUtils.ts';
import { crossingSeconds } from './runCalculations.ts';
import { calculateRunningCalories, compactWorkoutTelemetry, type KmSplit, type TelemetryPoint } from './runningMetrics.ts';

export interface WorkoutExportInput {
  title: string;
  workoutType?: string;
  date?: string; // YYYY-MM-DD
  startTime?: string; // HH:MM
  distanceKm: number;
  durationSeconds: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  calories?: number;
  feedback?: string;
  route?: Partial<RouteData> | null;
}

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function parseDurationTextToSeconds(value?: string | number | null): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  const str = String(value || '').trim();
  if (!str) return 0;
  const parts = str.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 1) return Math.round(parts[0] * 60);
  if (parts.length === 2) return Math.round(parts[0] * 60 + parts[1]);
  if (parts.length === 3) return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  return 0;
}

export function inferStravaSportType(workoutType?: string): string {
  const t = String(workoutType || '').toLowerCase();
  if (t.includes('natação') || t.includes('natacao') || t.includes('swim')) return 'Swim';
  if (t.includes('ciclismo') || t.includes('bike') || t.includes('ride')) return 'Ride';
  if (t.includes('fortalecimento') || t.includes('força') || t.includes('forca') || t.includes('mobilidade')) {
    return 'WeightTraining';
  }
  if (t.includes('trilha') || t.includes('trail')) return 'TrailRun';
  return 'Run';
}

export function inferTcxSport(workoutType?: string): 'Running' | 'Biking' | 'Other' {
  const sport = inferStravaSportType(workoutType);
  if (sport === 'Ride') return 'Biking';
  if (sport === 'Run' || sport === 'TrailRun') return 'Running';
  return 'Other';
}

export function inferWorkoutTypeFromStrava(sportType?: string, name?: string): WorkoutType {
  const sport = String(sportType || '').toLowerCase();
  const title = String(name || '').toLowerCase();
  if (sport.includes('swim')) return 'Natação';
  if (sport.includes('ride') || sport.includes('cycling')) return 'Ciclismo';
  if (sport.includes('weight') || sport.includes('strength') || sport.includes('workout')) return 'Fortalecimento';
  if (title.includes('prova') || title.includes('race') || title.includes('maratona') || title.includes('meia')) return 'Prova';
  if (title.includes('long') || title.includes('longão') || title.includes('longao')) return 'Longão';
  if (title.includes('tiro') || title.includes('interval') || title.includes('vo2')) return 'Intervalado';
  if (title.includes('limiar') || title.includes('tempo')) return 'Limiar';
  if (title.includes('regener')) return 'Regenerativo';
  return 'Rodagem';
}

export function resolveStartIso(date?: string, startTime?: string, recordedAt?: string): string {
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const timePart = startTime && /^\d{2}:\d{2}/.test(startTime) ? `${startTime.slice(0, 5)}:00` : '07:00:00';
    const parsed = new Date(`${date}T${timePart}`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  if (recordedAt && !Number.isNaN(Date.parse(recordedAt))) {
    return new Date(recordedAt).toISOString();
  }
  return new Date().toISOString();
}

export function resolveLocalIsoForStrava(date?: string, startTime?: string, recordedAt?: string): string {
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const timePart = startTime && /^\d{2}:\d{2}/.test(startTime) ? `${startTime.slice(0, 5)}:00` : '07:00:00';
    return `${date}T${timePart}`;
  }
  if (recordedAt && !Number.isNaN(Date.parse(recordedAt))) {
    return new Date(recordedAt).toISOString().slice(0, 19);
  }
  return new Date().toISOString().slice(0, 19);
}

function resolvePointsFromRoute(route?: Partial<RouteData> | null): [number, number][] {
  if (!route) return [];
  if (Array.isArray(route.points) && route.points.length > 0) {
    return route.points.filter(
      (pt): pt is [number, number] =>
        Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])
    );
  }
  if (typeof route.polyline === 'string' && route.polyline.trim().length > 0) {
    return decodePolyline(route.polyline);
  }
  return [];
}

/**
 * Generates a Garmin/Strava-compatible Training Center XML (.tcx) document.
 */
export function buildTcxDocument(input: WorkoutExportInput): string {
  const route = input.route || undefined;
  const startIso = resolveStartIso(input.date, input.startTime, route?.recordedAt);
  const startMs = Date.parse(startIso);
  const durationSeconds = Math.max(1, Math.round(input.durationSeconds || route?.totalDurationSeconds || 60));
  const distanceMeters = Math.max(0, Math.round((input.distanceKm || route?.totalDistanceKm || 0) * 1000));
  const avgHr = input.avgHeartRate || route?.avgHeartRate;
  const maxHr = input.maxHeartRate || route?.maxHeartRate || avgHr;
  const calories = Math.max(0, Math.round(input.calories || route?.calories || calculateRunningCalories(70, distanceMeters / 1000)));
  const sport = inferTcxSport(input.workoutType);
  const points = resolvePointsFromRoute(route);
  const telemetry = Array.isArray(route?.telemetrySamples) ? route.telemetrySamples : [];
  const defaultRunCadence =
    route?.avgCadence && route.avgCadence > 0
      ? Math.round(route.avgCadence > 125 ? route.avgCadence / 2 : route.avgCadence)
      : undefined;

  const trackpoints: string[] = [];

  if (points.length >= 2) {
    const cumulativeMeters: number[] = [0];
    let totalGeoMeters = 0;
    for (let i = 1; i < points.length; i++) {
      totalGeoMeters += calculateHaversineDistance(points[i - 1][0], points[i - 1][1], points[i][0], points[i][1]) * 1000;
      cumulativeMeters.push(totalGeoMeters);
    }

    for (let i = 0; i < points.length; i++) {
      const progress = points.length > 1 ? i / (points.length - 1) : 0;
      const pointDistMeters =
        totalGeoMeters > 0
          ? distanceMeters > 0
            ? (cumulativeMeters[i] / totalGeoMeters) * distanceMeters
            : cumulativeMeters[i]
          : distanceMeters * progress;

      const sample =
        telemetry.length > 0
          ? telemetry[Math.min(telemetry.length - 1, Math.round(progress * (telemetry.length - 1)))]
          : undefined;
      const elapsedSec = sample?.durationSeconds ?? Math.round(progress * durationSeconds);
      const ptTimeIso = new Date(startMs + elapsedSec * 1000).toISOString();
      const hr = sample?.heartRate || avgHr;
      const alt = sample?.altitudeMeters;
      const cadenceHalf =
        sample?.cadenceSpm && sample.cadenceSpm > 0
          ? Math.round(sample.cadenceSpm > 125 ? sample.cadenceSpm / 2 : sample.cadenceSpm)
          : defaultRunCadence;

      trackpoints.push(
        [
          '          <Trackpoint>',
          `            <Time>${ptTimeIso}</Time>`,
          '            <Position>',
          `              <LatitudeDegrees>${points[i][0].toFixed(6)}</LatitudeDegrees>`,
          `              <LongitudeDegrees>${points[i][1].toFixed(6)}</LongitudeDegrees>`,
          '            </Position>',
          alt !== undefined && Number.isFinite(alt) ? `            <AltitudeMeters>${alt.toFixed(1)}</AltitudeMeters>` : '',
          `            <DistanceMeters>${pointDistMeters.toFixed(1)}</DistanceMeters>`,
          hr && hr > 0
            ? `            <HeartRateBpm><Value>${Math.round(hr)}</Value></HeartRateBpm>`
            : '',
          cadenceHalf && cadenceHalf > 0
            ? `            <Extensions><ns3:TPX xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><ns3:RunCadence>${cadenceHalf}</ns3:RunCadence></ns3:TPX></Extensions>`
            : '',
          '          </Trackpoint>',
        ]
          .filter(Boolean)
          .join('\n')
      );
    }
  } else {
    // Indoor / manual workout fallback trackpoints so Garmin & Strava TCX parsers accept it cleanly
    const samples = telemetry.length >= 2
      ? telemetry
      : [
          { distanceKm: 0, durationSeconds: 0, heartRate: avgHr, altitudeMeters: undefined, cadenceSpm: null },
          { distanceKm: distanceMeters / 1000, durationSeconds, heartRate: avgHr, altitudeMeters: undefined, cadenceSpm: null },
        ];
    for (const sample of samples) {
      const ptTimeIso = new Date(startMs + Math.round(sample.durationSeconds) * 1000).toISOString();
      const hr = sample.heartRate || avgHr;
      trackpoints.push(
        [
          '          <Trackpoint>',
          `            <Time>${ptTimeIso}</Time>`,
          `            <DistanceMeters>${Math.max(0, sample.distanceKm * 1000).toFixed(1)}</DistanceMeters>`,
          hr && hr > 0 ? `            <HeartRateBpm><Value>${Math.round(hr)}</Value></HeartRateBpm>` : '',
          '          </Trackpoint>',
        ]
          .filter(Boolean)
          .join('\n')
      );
    }
  }

  const notes = [input.title, input.feedback].filter(Boolean).join(' — ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2 http://www.garmin.com/xmlschemas/TrainingCenterDatabasev2.xsd">
  <Activities>
    <Activity Sport="${sport}">
      <Id>${startIso}</Id>
      <Lap StartTime="${startIso}">
        <TotalTimeSeconds>${durationSeconds}</TotalTimeSeconds>
        <DistanceMeters>${distanceMeters}</DistanceMeters>
        <Calories>${calories}</Calories>
${avgHr ? `        <AverageHeartRateBpm><Value>${Math.round(avgHr)}</Value></AverageHeartRateBpm>\n` : ''}${maxHr ? `        <MaximumHeartRateBpm><Value>${Math.round(maxHr)}</Value></MaximumHeartRateBpm>\n` : ''}        <Intensity>Active</Intensity>
        <TriggerMethod>Manual</TriggerMethod>
        <Track>
${trackpoints.join('\n')}
        </Track>
      </Lap>
${notes ? `      <Notes>${escapeXml(notes)}</Notes>\n` : ''}    </Activity>
  </Activities>
</TrainingCenterDatabase>`;
}

/**
 * Generates a GPX 1.1 XML document when GPS coordinates exist.
 */
export function buildGpxDocument(input: WorkoutExportInput): string {
  const route = input.route || undefined;
  const points = resolvePointsFromRoute(route);
  if (points.length < 2) {
    throw new Error('Este treino não possui rota GPS registrada para exportar em GPX. Use o formato .TCX.');
  }

  const startIso = resolveStartIso(input.date, input.startTime, route?.recordedAt);
  const startMs = Date.parse(startIso);
  const durationSeconds = Math.max(1, Math.round(input.durationSeconds || route?.totalDurationSeconds || 60));
  const telemetry = Array.isArray(route?.telemetrySamples) ? route.telemetrySamples : [];
  const avgHr = input.avgHeartRate || route?.avgHeartRate;

  const trkpts = points
    .map((pt, idx) => {
      const progress = points.length > 1 ? idx / (points.length - 1) : 0;
      const sample =
        telemetry.length > 0
          ? telemetry[Math.min(telemetry.length - 1, Math.round(progress * (telemetry.length - 1)))]
          : undefined;
      const elapsedSec = sample?.durationSeconds ?? Math.round(progress * durationSeconds);
      const timeIso = new Date(startMs + elapsedSec * 1000).toISOString();
      const hr = sample?.heartRate || avgHr;
      const cad = sample?.cadenceSpm || route?.avgCadence;
      const extParts = [
        hr && hr > 0 ? `<gpxtpx:hr>${Math.round(hr)}</gpxtpx:hr>` : '',
        cad && cad > 0 ? `<gpxtpx:cad>${Math.round(cad > 125 ? cad / 2 : cad)}</gpxtpx:cad>` : '',
      ].filter(Boolean);

      return `      <trkpt lat="${pt[0].toFixed(6)}" lon="${pt[1].toFixed(6)}">
        ${sample?.altitudeMeters !== undefined && Number.isFinite(sample.altitudeMeters) ? `<ele>${sample.altitudeMeters.toFixed(1)}</ele>\n        ` : ''}<time>${timeIso}</time>${
        extParts.length > 0
          ? `\n        <extensions><gpxtpx:TrackPointExtension>${extParts.join('')}</gpxtpx:TrackPointExtension></extensions>`
          : ''
      }
      </trkpt>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="ProRun LB" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <metadata>
    <name>${escapeXml(input.title || input.workoutType || 'Treino ProRun')}</name>
    <time>${startIso}</time>
  </metadata>
  <trk>
    <name>${escapeXml(input.title || input.workoutType || 'Treino ProRun')}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

export function downloadWorkoutFile(filename: string, content: string, mimeType = 'application/xml'): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Converts a Strava v3 Activity + optional telemetry streams into ProRun RouteData.
 */
export function buildStravaActivityToRouteData(
  activity: any,
  streams: any = null,
  weightKg = 70
): RouteData {
  const distanceKm = Number(((Number(activity?.distance) || 0) / 1000).toFixed(2));
  const durationSeconds = Math.max(
    1,
    Math.round(Number(activity?.moving_time) || Number(activity?.elapsed_time) || 0)
  );
  const avgPace = formatPace(durationSeconds, distanceKm);

  const rawLatLng: [number, number][] = Array.isArray(streams?.latlng?.data)
    ? streams.latlng.data.filter(
        (pt: any): pt is [number, number] =>
          Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])
      )
    : [];

  const summaryPolyline = activity?.map?.summary_polyline || activity?.map?.polyline || '';
  const decodedPoints = rawLatLng.length >= 2 ? rawLatLng : summaryPolyline ? decodePolyline(summaryPolyline) : [];

  const sampledPoints: [number, number][] = [];
  if (decodedPoints.length > 0) {
    const step = Math.max(1, Math.floor(decodedPoints.length / 800));
    for (let i = 0; i < decodedPoints.length; i += step) {
      sampledPoints.push(decodedPoints[i]);
    }
    const lastPt = decodedPoints[decodedPoints.length - 1];
    const tail = sampledPoints[sampledPoints.length - 1];
    if (!tail || tail[0] !== lastPt[0] || tail[1] !== lastPt[1]) {
      sampledPoints.push(lastPt);
    }
  }

  const polyline =
    sampledPoints.length >= 2
      ? encodePolyline(sampledPoints)
      : typeof summaryPolyline === 'string'
        ? summaryPolyline
        : '';

  const timeStream: number[] = Array.isArray(streams?.time?.data) ? streams.time.data : [];
  const distStream: number[] = Array.isArray(streams?.distance?.data) ? streams.distance.data : [];
  const altStream: number[] = Array.isArray(streams?.altitude?.data) ? streams.altitude.data : [];
  const hrStream: number[] = Array.isArray(streams?.heartrate?.data) ? streams.heartrate.data : [];
  const cadStream: number[] = Array.isArray(streams?.cadence?.data) ? streams.cadence.data : [];

  const isRunning = inferStravaSportType(activity?.sport_type || activity?.type).includes('Run');
  const normalizeCadence = (raw?: number): number | undefined => {
    if (!Number.isFinite(raw) || !raw || raw <= 0) return undefined;
    return isRunning && raw < 125 ? Math.round(raw * 2) : Math.round(raw);
  };

  const telemetrySamples: TelemetryPoint[] = [];
  const kmSplits: KmSplit[] = [];

  if (timeStream.length >= 2 && distStream.length >= 2) {
    const count = Math.min(timeStream.length, distStream.length);
    let nextKm = 1;
    let lastCrossing = 0;
    let splitHrSum = 0;
    let splitHrCount = 0;
    let splitCadSum = 0;
    let splitCadCount = 0;

    for (let i = 1; i < count; i++) {
      const prevKm = distStream[i - 1] / 1000;
      const currKm = distStream[i] / 1000;
      const prevSec = timeStream[i - 1];
      const currSec = timeStream[i];
      const hr = hrStream[i];
      const cad = normalizeCadence(cadStream[i]);

      if (Number.isFinite(hr) && hr > 0) {
        splitHrSum += hr;
        splitHrCount++;
      }
      if (cad && cad > 0) {
        splitCadSum += cad;
        splitCadCount++;
      }

      while (currKm >= nextKm && currKm > prevKm) {
        const crossing = crossingSeconds(
          { seconds: prevSec, kilometers: prevKm },
          { seconds: currSec, kilometers: currKm },
          nextKm
        );
        const splitDur = Math.max(1, crossing - lastCrossing);
        kmSplits.push({
          km: nextKm,
          durationSeconds: splitDur,
          splitTimeSeconds: crossing,
          pace: formatPace(splitDur, 1),
          paceSeconds: Math.round(splitDur),
          avgHeartRate: splitHrCount > 0 ? Math.round(splitHrSum / splitHrCount) : undefined,
          avgCadence: splitCadCount > 0 ? Math.round(splitCadSum / splitCadCount) : undefined,
          calories: calculateRunningCalories(weightKg, 1),
        });
        splitHrSum = 0;
        splitHrCount = 0;
        splitCadSum = 0;
        splitCadCount = 0;
        lastCrossing = crossing;
        nextKm++;
      }

      telemetrySamples.push({
        distanceKm: currKm,
        durationSeconds: currSec,
        paceSeconds: currKm > 0 ? Math.round(currSec / currKm) : 0,
        paceFormatted: formatPace(currSec, currKm),
        cadenceSpm: cad ?? null,
        altitudeMeters: Number.isFinite(altStream[i]) ? altStream[i] : undefined,
        calories: calculateRunningCalories(weightKg, currKm),
        heartRate: Number.isFinite(hr) && hr > 0 ? Math.round(hr) : undefined,
      });
    }
  } else if (Array.isArray(activity?.splits_metric) && activity.splits_metric.length > 0) {
    let accTime = 0;
    for (const split of activity.splits_metric) {
      const splitDistKm = (Number(split.distance) || 0) / 1000;
      const splitDur = Math.max(1, Math.round(Number(split.moving_time) || Number(split.elapsed_time) || 0));
      if (splitDistKm <= 0.05) continue;
      accTime += splitDur;
      kmSplits.push({
        km: Number(split.split) || kmSplits.length + 1,
        durationSeconds: splitDur,
        splitTimeSeconds: accTime,
        pace: formatPace(splitDur, splitDistKm),
        paceSeconds: Math.round(splitDur / splitDistKm),
        avgHeartRate: Number.isFinite(split.average_heartrate) ? Math.round(split.average_heartrate) : undefined,
        calories: calculateRunningCalories(weightKg, splitDistKm),
      });
    }
  }

  const avgHeartRate = Number.isFinite(activity?.average_heartrate)
    ? Math.round(activity.average_heartrate)
    : undefined;
  const maxHeartRate = Number.isFinite(activity?.max_heartrate)
    ? Math.round(activity.max_heartrate)
    : undefined;
  const avgCadence = normalizeCadence(activity?.average_cadence);
  const elevationGainMeters = Number.isFinite(activity?.total_elevation_gain)
    ? Math.round(activity.total_elevation_gain)
    : undefined;
  const calories = Number.isFinite(activity?.calories) && activity.calories > 0
    ? Math.round(activity.calories)
    : calculateRunningCalories(weightKg, distanceKm, elevationGainMeters);

  return {
    polyline,
    points: sampledPoints,
    totalDistanceKm: distanceKm,
    totalDurationSeconds: durationSeconds,
    avgPace,
    maxSpeedKmh:
      Number.isFinite(activity?.max_speed) && activity.max_speed > 0
        ? Number((activity.max_speed * 3.6).toFixed(1))
        : undefined,
    elevationGainMeters,
    avgHeartRate,
    maxHeartRate,
    avgCadence,
    cadenceSource: avgCadence ? 'gpx' : undefined,
    calories,
    kmSplits: kmSplits.length > 0 ? kmSplits : undefined,
    telemetrySamples: telemetrySamples.length > 0 ? compactWorkoutTelemetry(telemetrySamples) : undefined,
    source: 'strava_sync',
    recordedAt: activity?.start_date || new Date().toISOString(),
    stravaActivityId: Number(activity?.id) || undefined,
  };
}
