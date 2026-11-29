const SUPABASE_AUTH_KEY_REGEX = /^sb-.*-auth-token(?:-user|-code-verifier)?$/;
const SUPABASE_BASE_AUTH_KEY_REGEX = /^sb-.*-auth-token$/;
const APP_AUTH_STATE_KEYS = ['proRun_userRole', 'proRun_selectedAthleteId', 'proRun_cache_owner'];

export function extractAuthErrorText(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    const parts = [
      obj.message,
      obj.msg,
      obj.error_description,
      obj.error,
      obj.code,
      obj.error_code,
      obj.name,
    ].filter((v): v is string => typeof v === 'string' && v.length > 0);
    return parts.join(' ');
  }
  return String(error);
}

export function isInvalidRefreshTokenError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    if (obj.code === 'refresh_token_not_found' || obj.error_code === 'refresh_token_not_found') {
      return true;
    }
  }
  const text = extractAuthErrorText(error);
  return /invalid refresh token|refresh token not found|refresh_token_not_found/i.test(text);
}

export function isValidStoredSessionPayload(rawValue: string | null): boolean {
  if (!rawValue) return false;
  try {
    const parsed = JSON.parse(rawValue);
    if (!parsed || typeof parsed !== 'object') return false;
    const record = parsed as Record<string, unknown>;
    if (typeof record.access_token !== 'string' || record.access_token.trim().length === 0) {
      return false;
    }
    if (typeof record.refresh_token !== 'string' || record.refresh_token.trim().length === 0) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function clearStaleAuthStorage(storage?: Pick<Storage, 'length' | 'key' | 'removeItem'> | null): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < target.length; i++) {
      const k = target.key(i);
      if (k && (SUPABASE_AUTH_KEY_REGEX.test(k) || APP_AUTH_STATE_KEYS.includes(k))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      target.removeItem(k);
    }
  } catch {
    // Ignore storage access errors in restricted environments.
  }
}

export function sanitizeCorruptedAuthStorage(
  storage?: Pick<Storage, 'length' | 'key' | 'getItem' | 'removeItem'> | null
): boolean {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return false;
  try {
    const authKeys: string[] = [];
    for (let i = 0; i < target.length; i++) {
      const k = target.key(i);
      if (k && SUPABASE_BASE_AUTH_KEY_REGEX.test(k)) {
        authKeys.push(k);
      }
    }
    let cleaned = false;
    for (const key of authKeys) {
      const raw = target.getItem(key);
      if (!isValidStoredSessionPayload(raw)) {
        target.removeItem(key);
        target.removeItem(`${key}-user`);
        target.removeItem(`${key}-code-verifier`);
        cleaned = true;
      }
    }
    if (cleaned) {
      for (const appKey of APP_AUTH_STATE_KEYS) {
        target.removeItem(appKey);
      }
    }
    return cleaned;
  } catch {
    return false;
  }
}
