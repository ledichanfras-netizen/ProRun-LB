import { createClient } from '@supabase/supabase-js';
import {
  clearStaleAuthStorage,
  isInvalidRefreshTokenError,
  sanitizeCorruptedAuthStorage,
} from '../utils/authStorage';

// Supabase configuration
// Always prefer environment variables. Fallback keys are for development only.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://yjmuhcglmhvbsogzrfuy.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_zVwpacFU6xhqeK53gKDFrQ_swCkZ1qs';

if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) {
  console.warn('Supabase environment variables are missing. Using provided fallback keys.');
}

// Remove malformed or incomplete auth tokens before GoTrueClient recovers storage on boot.
sanitizeCorruptedAuthStorage();

const authAwareFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  const requestUrl = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
  if (!response.ok && requestUrl.includes('/auth/v1/token') && requestUrl.includes('grant_type=refresh_token')) {
    try {
      const cloned = response.clone();
      const bodyText = await cloned.text();
      if (isInvalidRefreshTokenError(bodyText)) {
        clearStaleAuthStorage();
      }
    } catch {
      // Ignore response cloning/parsing failures and return original response.
    }
  }
  return response;
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: {
    fetch: authAwareFetch,
  },
});

let clearingInvalidSessionPromise: Promise<void> | null = null;

export async function clearInvalidAuthSession(): Promise<void> {
  if (clearingInvalidSessionPromise) {
    return clearingInvalidSessionPromise;
  }
  clearingInvalidSessionPromise = (async () => {
    clearStaleAuthStorage();
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // Ignore local signOut errors after storage has already been cleared.
    }
  })().finally(() => {
    clearingInvalidSessionPromise = null;
  });
  return clearingInvalidSessionPromise;
}

export async function safeGetSession() {
  try {
    const result = await supabase.auth.getSession();
    if (result.error && isInvalidRefreshTokenError(result.error)) {
      await clearInvalidAuthSession();
      return { data: { session: null }, error: null };
    }
    return result;
  } catch (error) {
    if (isInvalidRefreshTokenError(error)) {
      await clearInvalidAuthSession();
      return { data: { session: null }, error: null };
    }
    throw error;
  }
}

export { clearStaleAuthStorage, isInvalidRefreshTokenError };
