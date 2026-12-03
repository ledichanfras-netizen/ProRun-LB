import { safeGetSession } from '../lib/supabase';
import type { StravaActivitySummary, StravaConnectionStatus, WorkoutType } from '../types';
import type { RouteData } from '../utils/gpsUtils';
import type { WorkoutExportInput } from '../utils/workoutExport';

export interface ImportedStravaWorkoutPayload {
  stravaActivityId: number;
  title: string;
  sportType: string;
  workoutType: WorkoutType;
  date: string;
  startTime?: string;
  distanceKm: number;
  durationSeconds: number;
  durationStr: string;
  avgHeartRate?: number;
  calories?: number;
  notes?: string;
  routeData: RouteData;
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const { data } = await safeGetSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Sua sessão expirou. Entre novamente para usar a integração Strava.');
  }
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'Falha na comunicação com o servidor Strava.');
  }
  return data as T;
}

export async function getStravaStatus(athleteId: string): Promise<StravaConnectionStatus> {
  const headers = await getBearerHeaders();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const res = await fetch(
    `/api/strava/status?athleteId=${encodeURIComponent(athleteId)}&origin=${encodeURIComponent(origin)}`,
    { headers }
  );
  return parseJsonOrThrow<StravaConnectionStatus>(res);
}

export async function getStravaAuthUrl(
  athleteId: string,
  forcePrompt = false
): Promise<{ url: string; redirectUri: string }> {
  const headers = await getBearerHeaders();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const res = await fetch(
    `/api/strava/auth-url?athleteId=${encodeURIComponent(athleteId)}&origin=${encodeURIComponent(origin)}${forcePrompt ? '&force=1' : ''}`,
    { headers }
  );
  return parseJsonOrThrow<{ url: string; redirectUri: string }>(res);
}

export async function disconnectStrava(athleteId: string): Promise<void> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/strava/disconnect', {
    method: 'POST',
    headers,
    body: JSON.stringify({ athleteId }),
  });
  await parseJsonOrThrow<{ disconnected: boolean }>(res);
}

export async function fetchStravaActivities(
  athleteId: string
): Promise<{ activities: StravaActivitySummary[]; lastSyncAt?: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/strava/activities?athleteId=${encodeURIComponent(athleteId)}`, {
    headers,
  });
  return parseJsonOrThrow<{ activities: StravaActivitySummary[]; lastSyncAt?: string }>(res);
}

export async function importStravaActivityDetail(
  athleteId: string,
  activityId: number,
  athleteWeightKg?: number
): Promise<ImportedStravaWorkoutPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/strava/import-activity', {
    method: 'POST',
    headers,
    body: JSON.stringify({ athleteId, activityId, athleteWeightKg }),
  });
  return parseJsonOrThrow<ImportedStravaWorkoutPayload>(res);
}

export async function exportWorkoutToStrava(
  athleteId: string,
  workout: WorkoutExportInput
): Promise<{ stravaActivityId?: number; uploadId?: number; processing?: boolean; url?: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/strava/export-workout', {
    method: 'POST',
    headers,
    body: JSON.stringify({ athleteId, workout }),
  });
  return parseJsonOrThrow<{ stravaActivityId?: number; uploadId?: number; processing?: boolean; url?: string }>(res);
}
