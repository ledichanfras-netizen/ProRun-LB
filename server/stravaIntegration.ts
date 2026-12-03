import type { Express, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import {
  buildStravaActivityToRouteData,
  buildTcxDocument,
  inferStravaSportType,
  inferWorkoutTypeFromStrava,
  resolveLocalIsoForStrava,
  type WorkoutExportInput,
} from '../utils/workoutExport.ts';
import { formatDuration, formatPace } from '../utils/gpsUtils.ts';

interface StoredStravaToken {
  athleteId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix seconds
  scopes: string[];
  stravaAthlete?: {
    id: number;
    name: string;
    username?: string;
    profile?: string;
  };
  lastSyncAt?: string;
  updatedAt: string;
}

const TOKEN_STORE_DIR = path.resolve(process.cwd(), '.prorun-strava');
const STRAVA_COOKIE_NAME = 'prorun_strava_conn';
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
const memoryTokenMap = new Map<string, StoredStravaToken>();

function getTokenEncryptionKey(): Buffer {
  const secret = process.env.STRAVA_TOKEN_SECRET || process.env.STRAVA_CLIENT_SECRET || EPHEMERAL_SECRET;
  return crypto.createHash('sha256').update(`token:${secret}`).digest();
}

function getStateSigningKey(): Buffer {
  const secret = process.env.STRAVA_STATE_SECRET || process.env.STRAVA_CLIENT_SECRET || EPHEMERAL_SECRET;
  return crypto.createHash('sha256').update(`state:${secret}`).digest();
}

function encryptPayload(data: unknown): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getTokenEncryptionKey(), iv);
  const json = JSON.stringify(data);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function decryptPayload<T>(sealed: string): T | null {
  try {
    const raw = Buffer.from(sealed, 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getTokenEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(plain) as T;
  } catch {
    return null;
  }
}

function getTokenFilePath(athleteId: string): string {
  const digest = crypto.createHash('sha256').update(athleteId).digest('hex');
  const resolved = path.resolve(TOKEN_STORE_DIR, `${digest}.enc`);
  if (!resolved.startsWith(TOKEN_STORE_DIR + path.sep)) {
    throw new Error('Caminho inválido para token Strava.');
  }
  return resolved;
}

function parseCookieHeader(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eqIdx + 1).trim());
    }
  }
  return null;
}

function readStoredToken(athleteId: string, req?: Request): StoredStravaToken | null {
  const cached = memoryTokenMap.get(athleteId);
  if (cached) return cached;

  try {
    const filePath = getTokenFilePath(athleteId);
    if (fs.existsSync(filePath)) {
      const sealed = fs.readFileSync(filePath, 'utf8').trim();
      const parsed = decryptPayload<StoredStravaToken>(sealed);
      if (parsed && parsed.athleteId === athleteId && parsed.refreshToken) {
        memoryTokenMap.set(athleteId, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore disk cache miss/corruption and inspect cookie backup
  }

  if (req) {
    const cookieVal = parseCookieHeader(req.headers.cookie, STRAVA_COOKIE_NAME);
    if (cookieVal) {
      const parsed = decryptPayload<StoredStravaToken>(cookieVal);
      if (parsed && parsed.athleteId === athleteId && parsed.refreshToken) {
        saveStoredToken(parsed);
        return parsed;
      }
    }
  }

  return null;
}

function saveStoredToken(record: StoredStravaToken): void {
  memoryTokenMap.set(record.athleteId, record);
  try {
    if (!fs.existsSync(TOKEN_STORE_DIR)) {
      fs.mkdirSync(TOKEN_STORE_DIR, { recursive: true, mode: 0o700 });
    }
    const filePath = getTokenFilePath(record.athleteId);
    fs.writeFileSync(filePath, encryptPayload(record), { mode: 0o600 });
  } catch {
    // Keep memory cache even if disk is read-only
  }
}

function deleteStoredToken(athleteId: string): void {
  memoryTokenMap.delete(athleteId);
  try {
    const filePath = getTokenFilePath(athleteId);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Ignore cleanup errors
  }
}

function setStravaBackupCookie(res: Response, record: StoredStravaToken): void {
  const sealed = encryptPayload(record);
  if (sealed.length > 3600) return;
  const maxAge = 60 * 60 * 24 * 60;
  res.append(
    'Set-Cookie',
    `${STRAVA_COOKIE_NAME}=${encodeURIComponent(sealed)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearStravaBackupCookie(res: Response): void {
  res.append(
    'Set-Cookie',
    `${STRAVA_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function signOAuthState(payload: { athleteId: string; userId: string; redirectUri: string; exp: number; nonce: string }): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getStateSigningKey()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyOAuthState(stateStr: string): { athleteId: string; userId: string; redirectUri: string; exp: number; nonce: string } | null {
  const parts = String(stateStr || '').split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getStateSigningKey()).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed?.athleteId || !parsed?.userId || !parsed?.redirectUri || !Number.isFinite(parsed?.exp)) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isAllowedOrigin(origin: unknown): origin is string {
  if (typeof origin !== 'string') return false;
  if (/^https:\/\/[a-z0-9.-]+\.(run\.app|onrender\.com)$/i.test(origin) || /^http:\/\/localhost:3000$/.test(origin)) {
    return true;
  }
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      return new URL(appUrl).origin === origin;
    } catch {
      return false;
    }
  }
  return false;
}

function resolveCallbackUrl(clientOrigin?: unknown): string {
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    return `${appUrl.replace(/\/+$/, '')}/auth/strava/callback`;
  }
  if (isAllowedOrigin(clientOrigin)) {
    return `${clientOrigin.replace(/\/+$/, '')}/auth/strava/callback`;
  }
  return 'http://localhost:3000/auth/strava/callback';
}

function getStravaCredentials(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim() || '';
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

function getSupabaseConfig() {
  return {
    url: process.env.VITE_SUPABASE_URL || 'https://yjmuhcglmhvbsogzrfuy.supabase.co',
    anonKey: process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_zVwpacFU6xhqeK53gKDFrQ_swCkZ1qs',
  };
}

async function authenticateAthleteAccess(
  req: Request,
  res: Response,
  athleteId: string
): Promise<{ userId: string; role: 'coach' | 'athlete'; athleteId: string } | null> {
  if (!athleteId || !/^[a-zA-Z0-9_-]{1,80}$/.test(athleteId)) {
    res.status(400).json({ error: 'Identificador de atleta inválido.' });
    return null;
  }
  const bearer = req.headers.authorization;
  if (!bearer?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Entre novamente para acessar a integração Strava.' });
    return null;
  }

  const { url, anonKey } = getSupabaseConfig();
  const cloud = createClient(url, anonKey, {
    global: { headers: { Authorization: bearer } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userRes, error: authError } = await cloud.auth.getUser(bearer.slice(7));
  if (authError || !userRes.user) {
    res.status(401).json({ error: 'Sessão expirada. Entre novamente.' });
    return null;
  }

  const { data: account } = await cloud
    .from('prorun_accounts')
    .select('role,athlete_id,active,must_change_password')
    .eq('user_id', userRes.user.id)
    .single();

  if (!account || !account.active || account.must_change_password) {
    res.status(403).json({ error: 'Conta sem permissão ativa.' });
    return null;
  }

  if (account.role === 'athlete' && account.athlete_id !== athleteId) {
    res.status(403).json({ error: 'Você só pode gerenciar a conexão do seu próprio perfil.' });
    return null;
  }

  const { data: athleteRow, error: athleteErr } = await cloud
    .from('athletes')
    .select('id')
    .eq('id', athleteId)
    .single();

  if (athleteErr || !athleteRow) {
    res.status(403).json({ error: 'Atleta fora do seu acesso.' });
    return null;
  }

  return {
    userId: userRes.user.id,
    role: account.role === 'coach' ? 'coach' : 'athlete',
    athleteId,
  };
}

async function ensureFreshStravaToken(
  athleteId: string,
  req: Request,
  res: Response
): Promise<StoredStravaToken | null> {
  const existing = readStoredToken(athleteId, req);
  if (!existing) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (existing.expiresAt > nowSec + 120) {
    return existing;
  }

  const creds = getStravaCredentials();
  if (!creds) return null;

  const tokenRes = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: existing.refreshToken,
    }),
  });

  if (!tokenRes.ok) {
    if (tokenRes.status === 400 || tokenRes.status === 401) {
      deleteStoredToken(athleteId);
      clearStravaBackupCookie(res);
    }
    return null;
  }

  const refreshed = (await tokenRes.json()) as any;
  const updated: StoredStravaToken = {
    ...existing,
    accessToken: refreshed.access_token,
    refreshToken: refreshed.refresh_token || existing.refreshToken,
    expiresAt: Number(refreshed.expires_at) || nowSec + 18000,
    updatedAt: new Date().toISOString(),
  };

  saveStoredToken(updated);
  setStravaBackupCookie(res, updated);
  return updated;
}

function renderPopupClosePage(
  payload: Record<string, unknown>,
  message: string,
  targetOrigin?: string
): string {
  const safePayload = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeTargetOrigin = JSON.stringify(targetOrigin || '').replace(/</g, '\\u003c');
  const safeMessage = message.replace(/[<>&"]/g, '');
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Conexão Strava · ProRun</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
    .box { max-width: 380px; background: #1e293b; border: 1px solid rgba(255,255,255,0.1); border-radius: 20px; padding: 28px; }
    h1 { font-size: 18px; margin: 0 0 8px; }
    p { font-size: 14px; color: #cbd5e1; margin: 0; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="box">
    <h1>ProRun &times; Strava</h1>
    <p>${safeMessage}</p>
  </div>
  <script>
    (function () {
      var data = ${safePayload};
      var targetOrigin = ${safeTargetOrigin} || window.location.origin;
      try {
        if (window.opener && typeof window.opener.postMessage === 'function') {
          window.opener.postMessage(data, targetOrigin);
          setTimeout(function () { window.close(); }, 300);
          return;
        }
      } catch (e) {}
      setTimeout(function () { window.location.href = '/'; }, 1200);
    })();
  </script>
</body>
</html>`;
}

export function registerStravaIntegration(app: Express): void {
  // 1. Connection status
  app.get('/api/strava/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const athleteId = String(req.query.athleteId || '');
      const access = await authenticateAthleteAccess(req, res, athleteId);
      if (!access) return;

      const callbackUrl = resolveCallbackUrl(req.query.origin);
      const callbackDomain = new URL(callbackUrl).hostname;
      const creds = getStravaCredentials();
      const stored = readStoredToken(athleteId, req);

      res.json({
        configured: Boolean(creds),
        connected: Boolean(stored),
        callbackUrl,
        callbackDomain,
        stravaAthlete: stored?.stravaAthlete,
        scopes: stored?.scopes || [],
        hasWriteScope: Boolean(stored?.scopes?.includes('activity:write')),
        lastSyncAt: stored?.lastSyncAt,
      });
    } catch {
      res.status(500).json({ error: 'Não foi possível verificar o status do Strava.' });
    }
  });

  // 2. Construct Strava OAuth URL (popup opens provider URL directly)
  app.get('/api/strava/auth-url', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const athleteId = String(req.query.athleteId || '');
      const access = await authenticateAthleteAccess(req, res, athleteId);
      if (!access) return;

      const creds = getStravaCredentials();
      if (!creds) {
        return void res.status(503).json({
          error: 'Integração Strava não configurada no servidor. Adicione STRAVA_CLIENT_ID e STRAVA_CLIENT_SECRET nas variáveis de ambiente.',
        });
      }

      const redirectUri = resolveCallbackUrl(req.query.origin);
      const state = signOAuthState({
        athleteId,
        userId: access.userId,
        redirectUri,
        exp: Date.now() + 10 * 60 * 1000,
        nonce: crypto.randomBytes(8).toString('hex'),
      });

      const forcePrompt = req.query.force === '1';
      const params = new URLSearchParams({
        client_id: creds.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        approval_prompt: forcePrompt ? 'force' : 'auto',
        scope: 'read,activity:read_all,activity:write',
        state,
      });

      res.json({
        url: `https://www.strava.com/oauth/authorize?${params.toString()}`,
        redirectUri,
      });
    } catch {
      res.status(500).json({ error: 'Não foi possível gerar a URL de autorização do Strava.' });
    }
  });

  // 3. Strava OAuth callback (handles trailing slash variations)
  app.get(['/auth/strava/callback', '/auth/strava/callback/'], async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const errorParam = req.query.error ? String(req.query.error) : '';
    if (errorParam) {
      return void res.send(
        renderPopupClosePage(
          { type: 'STRAVA_OAUTH_ERROR', error: errorParam === 'access_denied' ? 'Autorização cancelada no Strava.' : errorParam },
          'Autorização cancelada. Você já pode fechar esta janela.'
        )
      );
    }

    const code = String(req.query.code || '');
    const stateRaw = String(req.query.state || '');
    const scopeParam = String(req.query.scope || '');
    const state = verifyOAuthState(stateRaw);
    const creds = getStravaCredentials();

    if (!code || !state || !creds) {
      return void res.status(400).send(
        renderPopupClosePage(
          { type: 'STRAVA_OAUTH_ERROR', error: 'Sessão de autorização Strava inválida ou expirada.' },
          'Sessão expirada ou inválida. Feche esta janela e tente conectar novamente.'
        )
      );
    }

    try {
      const tokenRes = await fetch('https://www.strava.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: creds.clientId,
          client_secret: creds.clientSecret,
          code,
          grant_type: 'authorization_code',
        }),
      });

      const tokenData = (await tokenRes.json()) as any;
      if (!tokenRes.ok || !tokenData?.access_token || !tokenData?.refresh_token) {
        return void res.status(502).send(
          renderPopupClosePage(
            { type: 'STRAVA_OAUTH_ERROR', error: 'O Strava recusou a troca de código OAuth.' },
            'Não foi possível concluir a conexão com o Strava. Tente novamente.'
          )
        );
      }

      const athleteSummary = tokenData.athlete
        ? {
            id: Number(tokenData.athlete.id),
            name: [tokenData.athlete.firstname, tokenData.athlete.lastname].filter(Boolean).join(' ') || tokenData.athlete.username || 'Atleta Strava',
            username: tokenData.athlete.username || undefined,
            profile: tokenData.athlete.profile_medium || tokenData.athlete.profile || undefined,
          }
        : undefined;

      const scopes = scopeParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const stored: StoredStravaToken = {
        athleteId: state.athleteId,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresAt: Number(tokenData.expires_at) || Math.floor(Date.now() / 1000) + 18000,
        scopes,
        stravaAthlete: athleteSummary,
        updatedAt: new Date().toISOString(),
      };

      saveStoredToken(stored);
      setStravaBackupCookie(res, stored);

      const targetOrigin = new URL(state.redirectUri).origin;

      res.send(
        renderPopupClosePage(
          {
            type: 'STRAVA_OAUTH_SUCCESS',
            athleteId: state.athleteId,
            stravaAthlete: athleteSummary,
            scopes,
          },
          'Conta Strava conectada com sucesso! Fechando esta janela...',
          targetOrigin
        )
      );
    } catch {
      const targetOrigin = new URL(state.redirectUri).origin;
      res.status(500).send(
        renderPopupClosePage(
          { type: 'STRAVA_OAUTH_ERROR', error: 'Erro de comunicação com o Strava.' },
          'Erro de rede ao conectar com o Strava. Feche esta janela e tente novamente.',
          targetOrigin
        )
      );
    }
  });

  // 4. Disconnect Strava account
  app.post('/api/strava/disconnect', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const athleteId = String(req.body?.athleteId || '');
      const access = await authenticateAthleteAccess(req, res, athleteId);
      if (!access) return;

      const existing = readStoredToken(athleteId, req);
      if (existing?.accessToken) {
        try {
          await fetch('https://www.strava.com/oauth/deauthorize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ access_token: existing.accessToken }).toString(),
          });
        } catch {
          // Best-effort remote deauth
        }
      }

      deleteStoredToken(athleteId);
      clearStravaBackupCookie(res);
      res.json({ disconnected: true });
    } catch {
      res.status(500).json({ error: 'Não foi possível desconectar a conta Strava.' });
    }
  });

  // 5. Fetch recent Strava activities (Strava -> ProRun)
  app.get('/api/strava/activities', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const athleteId = String(req.query.athleteId || '');
      const access = await authenticateAthleteAccess(req, res, athleteId);
      if (!access) return;

      const token = await ensureFreshStravaToken(athleteId, req, res);
      if (!token) {
        return void res.status(401).json({ error: 'Conta Strava desconectada ou expirada. Conecte novamente.' });
      }

      const stravaRes = await fetch('https://www.strava.com/api/v3/athlete/activities?per_page=25', {
        headers: { Authorization: `Bearer ${token.accessToken}` },
      });

      if (!stravaRes.ok) {
        return void res.status(stravaRes.status === 401 ? 401 : 502).json({
          error:
            stravaRes.status === 401
              ? 'Autorização Strava expirada. Reconecte sua conta.'
              : 'Não foi possível listar as atividades do Strava agora.',
        });
      }

      const rawList = (await stravaRes.json()) as any[];
      const activities = (Array.isArray(rawList) ? rawList : []).map((act) => {
        const distanceKm = Number(((Number(act.distance) || 0) / 1000).toFixed(2));
        const durationSeconds = Math.max(1, Math.round(Number(act.moving_time) || Number(act.elapsed_time) || 0));
        const localStart = String(act.start_date_local || act.start_date || '');
        const dateMatch = localStart.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
        const sportType = String(act.sport_type || act.type || 'Run');
        const isRunning = sportType.toLowerCase().includes('run');
        const rawCad = Number(act.average_cadence);
        const avgCadence = Number.isFinite(rawCad) && rawCad > 0 ? (isRunning && rawCad < 125 ? Math.round(rawCad * 2) : Math.round(rawCad)) : undefined;

        return {
          stravaActivityId: Number(act.id),
          name: String(act.name || 'Treino Strava'),
          sportType,
          workoutTypeSuggestion: inferWorkoutTypeFromStrava(sportType, act.name),
          date: dateMatch ? dateMatch[1] : new Date().toISOString().slice(0, 10),
          startTime: dateMatch ? dateMatch[2] : undefined,
          distanceKm,
          durationSeconds,
          avgPace: formatPace(durationSeconds, distanceKm),
          avgHeartRate: Number.isFinite(act.average_heartrate) ? Math.round(act.average_heartrate) : undefined,
          maxHeartRate: Number.isFinite(act.max_heartrate) ? Math.round(act.max_heartrate) : undefined,
          avgCadence,
          elevationGainMeters: Number.isFinite(act.total_elevation_gain) ? Math.round(act.total_elevation_gain) : undefined,
          calories: Number.isFinite(act.calories) && act.calories > 0 ? Math.round(act.calories) : undefined,
          polyline: act.map?.summary_polyline || undefined,
          isIndoor: Boolean(act.trainer),
        };
      });

      const updated: StoredStravaToken = { ...token, lastSyncAt: new Date().toISOString() };
      saveStoredToken(updated);

      res.json({ activities, lastSyncAt: updated.lastSyncAt });
    } catch {
      res.status(500).json({ error: 'Erro ao consultar atividades do Strava.' });
    }
  });

  // 6. Fetch detailed activity + streams for clean import into ProRun
  app.post('/api/strava/import-activity', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const athleteId = String(req.body?.athleteId || '');
      const activityId = Number(req.body?.activityId);
      const weightKg = Number(req.body?.athleteWeightKg) > 25 ? Number(req.body.athleteWeightKg) : 70;

      const access = await authenticateAthleteAccess(req, res, athleteId);
      if (!access) return;
      if (!Number.isInteger(activityId) || activityId <= 0) {
        return void res.status(400).json({ error: 'ID da atividade Strava inválido.' });
      }

      const token = await ensureFreshStravaToken(athleteId, req, res);
      if (!token) {
        return void res.status(401).json({ error: 'Conta Strava desconectada ou expirada.' });
      }

      const detailRes = await fetch(`https://www.strava.com/api/v3/activities/${activityId}`, {
        headers: { Authorization: `Bearer ${token.accessToken}` },
      });
      if (!detailRes.ok) {
        return void res.status(502).json({ error: 'Não foi possível carregar os detalhes da atividade no Strava.' });
      }
      const detail = (await detailRes.json()) as any;

      let streams: any = null;
      try {
        const streamRes = await fetch(
          `https://www.strava.com/api/v3/activities/${activityId}/streams?keys=time,distance,latlng,altitude,heartrate,cadence&key_by_type=true`,
          { headers: { Authorization: `Bearer ${token.accessToken}` } }
        );
        if (streamRes.ok) {
          streams = await streamRes.json();
        }
      } catch {
        // Streams are optional for manual/indoor Strava activities
      }

      const routeData = buildStravaActivityToRouteData(detail, streams, weightKg);
      const localStart = String(detail.start_date_local || detail.start_date || '');
      const dateMatch = localStart.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
      const sportType = String(detail.sport_type || detail.type || 'Run');
      const workoutType = inferWorkoutTypeFromStrava(sportType, detail.name);

      const updated: StoredStravaToken = { ...token, lastSyncAt: new Date().toISOString() };
      saveStoredToken(updated);

      res.json({
        stravaActivityId: activityId,
        title: String(detail.name || 'Treino Strava'),
        sportType,
        workoutType,
        date: dateMatch ? dateMatch[1] : new Date().toISOString().slice(0, 10),
        startTime: dateMatch ? dateMatch[2] : undefined,
        distanceKm: routeData.totalDistanceKm,
        durationSeconds: routeData.totalDurationSeconds,
        durationStr: formatDuration(routeData.totalDurationSeconds),
        avgHeartRate: routeData.avgHeartRate,
        calories: routeData.calories,
        notes: detail.description ? String(detail.description) : '',
        routeData,
      });
    } catch {
      res.status(500).json({ error: 'Erro ao importar atividade do Strava.' });
    }
  });

  // 7. Export completed ProRun workout to Strava (ProRun -> Strava)
  app.post('/api/strava/export-workout', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const athleteId = String(req.body?.athleteId || '');
      const workout = req.body?.workout as WorkoutExportInput | undefined;

      const access = await authenticateAthleteAccess(req, res, athleteId);
      if (!access) return;

      if (!workout || typeof workout !== 'object') {
        return void res.status(400).json({ error: 'Dados do treino ausentes para exportação.' });
      }

      const token = await ensureFreshStravaToken(athleteId, req, res);
      if (!token) {
        return void res.status(401).json({ error: 'Conecte sua conta Strava antes de enviar o treino.' });
      }

      if (token.scopes.length > 0 && !token.scopes.includes('activity:write')) {
        return void res.status(403).json({
          error: 'Sua conexão atual não tem permissão de envio (activity:write). Reconecte sua conta Strava.',
        });
      }

      const durationSeconds = Math.max(60, Math.round(Number(workout.durationSeconds) || 0));
      const distanceMeters = Math.max(0, Math.round((Number(workout.distanceKm) || 0) * 1000));
      const sportType = inferStravaSportType(workout.workoutType);
      const hasGpsPoints =
        (Array.isArray(workout.route?.points) && workout.route!.points.length >= 2) ||
        (typeof workout.route?.polyline === 'string' && workout.route.polyline.trim().length > 0);

      if (hasGpsPoints) {
        const tcxXml = buildTcxDocument({
          ...workout,
          durationSeconds,
          distanceKm: distanceMeters / 1000,
        });

        const form = new FormData();
        form.append('file', new Blob([tcxXml], { type: 'application/xml' }), `prorun-${workout.date || 'treino'}.tcx`);
        form.append('data_type', 'tcx');
        form.append('name', String(workout.title || workout.workoutType || 'Treino ProRun').slice(0, 120));
        if (workout.feedback) {
          form.append('description', String(workout.feedback).slice(0, 1000));
        }
        form.append('sport_type', sportType);

        const uploadRes = await fetch('https://www.strava.com/api/v3/uploads', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token.accessToken}` },
          body: form,
        });

        const uploadData = (await uploadRes.json()) as any;
        if (!uploadRes.ok) {
          const msg = uploadData?.message || uploadData?.error || 'O Strava rejeitou o envio do arquivo TCX.';
          return void res.status(uploadRes.status === 401 ? 401 : 502).json({ error: msg });
        }

        let stravaActivityId: number | undefined = Number(uploadData?.activity_id) || undefined;
        const uploadId = Number(uploadData?.id) || undefined;

        if (!stravaActivityId && uploadId) {
          for (let attempt = 0; attempt < 4; attempt++) {
            await new Promise((r) => setTimeout(r, 850));
            const pollRes = await fetch(`https://www.strava.com/api/v3/uploads/${uploadId}`, {
              headers: { Authorization: `Bearer ${token.accessToken}` },
            });
            if (!pollRes.ok) break;
            const pollData = (await pollRes.json()) as any;
            if (pollData?.error) {
              const duplicateMatch = String(pollData.error).match(/duplicate of activity (\d+)/i);
              if (duplicateMatch) {
                stravaActivityId = Number(duplicateMatch[1]);
                break;
              }
              return void res.status(409).json({ error: `Strava: ${pollData.error}` });
            }
            if (pollData?.activity_id) {
              stravaActivityId = Number(pollData.activity_id);
              break;
            }
          }
        }

        const updated: StoredStravaToken = { ...token, lastSyncAt: new Date().toISOString() };
        saveStoredToken(updated);

        return void res.json({
          stravaActivityId: stravaActivityId || uploadId,
          uploadId,
          processing: !stravaActivityId,
          url: stravaActivityId ? `https://www.strava.com/activities/${stravaActivityId}` : undefined,
        });
      }

      // Manual / indoor / strength workout without GPS track -> Strava /activities
      const startDateLocal = resolveLocalIsoForStrava(workout.date, workout.startTime, workout.route?.recordedAt);
      const createRes = await fetch('https://www.strava.com/api/v3/activities', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: String(workout.title || workout.workoutType || 'Treino ProRun').slice(0, 120),
          sport_type: sportType,
          start_date_local: startDateLocal,
          elapsed_time: durationSeconds,
          distance: distanceMeters,
          description: [workout.feedback, 'Registrado no ProRun'].filter(Boolean).join('\n\n').slice(0, 1000),
          trainer: sportType === 'WeightTraining' || distanceMeters === 0 ? 1 : 0,
        }),
      });

      const created = (await createRes.json()) as any;
      if (!createRes.ok || !created?.id) {
        const msg = created?.message || 'Não foi possível criar a atividade no Strava.';
        return void res.status(createRes.status === 401 ? 401 : 502).json({ error: msg });
      }

      const updated: StoredStravaToken = { ...token, lastSyncAt: new Date().toISOString() };
      saveStoredToken(updated);

      res.json({
        stravaActivityId: Number(created.id),
        processing: false,
        url: `https://www.strava.com/activities/${created.id}`,
      });
    } catch {
      res.status(500).json({ error: 'Erro ao enviar treino para o Strava.' });
    }
  });
}
