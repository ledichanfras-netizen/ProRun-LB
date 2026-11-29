import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearStaleAuthStorage,
  isInvalidRefreshTokenError,
  isValidStoredSessionPayload,
  sanitizeCorruptedAuthStorage,
} from '../utils/authStorage';

function createMockStorage(initial: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

test('isInvalidRefreshTokenError detects AuthApiError messages and error codes', () => {
  assert.equal(
    isInvalidRefreshTokenError(new Error('Invalid Refresh Token: Refresh Token Not Found')),
    true
  );
  assert.equal(
    isInvalidRefreshTokenError({
      name: 'AuthApiError',
      message: 'Invalid Refresh Token: Refresh Token Not Found',
      code: 'refresh_token_not_found',
    }),
    true
  );
  assert.equal(
    isInvalidRefreshTokenError('{"code":400,"error_code":"refresh_token_not_found"}'),
    true
  );
  assert.equal(isInvalidRefreshTokenError(new Error('Network request failed')), false);
});

test('isValidStoredSessionPayload validates required access and refresh tokens', () => {
  assert.equal(
    isValidStoredSessionPayload(JSON.stringify({ access_token: 'jwt', refresh_token: 'rt' })),
    true
  );
  assert.equal(isValidStoredSessionPayload(JSON.stringify({ access_token: 'jwt' })), false);
  assert.equal(
    isValidStoredSessionPayload(JSON.stringify({ access_token: 'jwt', refresh_token: '' })),
    false
  );
  assert.equal(isValidStoredSessionPayload('{not-json'), false);
  assert.equal(isValidStoredSessionPayload(null), false);
});

test('sanitizeCorruptedAuthStorage clears only invalid Supabase auth entries and stale role state', () => {
  const storage = createMockStorage({
    'sb-yjmuhcglmhvbsogzrfuy-auth-token': JSON.stringify({ access_token: 'only-access' }),
    'sb-yjmuhcglmhvbsogzrfuy-auth-token-user': '{"user":{}}',
    proRun_userRole: 'coach',
    proRun_cache_owner: 'user-1',
    proRun_theme: 'light',
  });

  const cleaned = sanitizeCorruptedAuthStorage(storage);
  assert.equal(cleaned, true);
  assert.deepEqual(storage.dump(), { proRun_theme: 'light' });
});

test('clearStaleAuthStorage clears Supabase tokens and app auth keys while keeping theme', () => {
  const storage = createMockStorage({
    'sb-yjmuhcglmhvbsogzrfuy-auth-token': JSON.stringify({ access_token: 'jwt', refresh_token: 'rt' }),
    'sb-yjmuhcglmhvbsogzrfuy-auth-token-code-verifier': 'verifier',
    proRun_userRole: 'athlete',
    proRun_selectedAthleteId: 'ath-1',
    proRun_cache_owner: 'user-1',
    proRun_theme: 'dark',
  });

  clearStaleAuthStorage(storage);
  assert.deepEqual(storage.dump(), { proRun_theme: 'dark' });
});
