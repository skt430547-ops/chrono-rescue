import { createClient, SupabaseClient } from '@supabase/supabase-js';

export type AuthProviderKind = 'email' | 'google' | 'phone' | 'demo';
export type AuthModeKind = 'opensource' | 'supabase';

export interface AuthSession {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  role?: string;
  provider: AuthProviderKind;
  mode: AuthModeKind;
  signedInAt: string;
}

export interface SupabaseAuthConfigStatus {
  configured: boolean;
  mode: AuthModeKind;
  /** Blocking/actionable warning — only set when Supabase mode is explicitly requested with invalid config. */
  warning: string | null;
  /** Non-blocking informational note surfaced only in Settings. */
  configNote: string | null;
  /** True when demo/local auth is permitted in the current environment. */
  demoAllowed: boolean;
}

export const DEMO_OPERATOR_ACCOUNT = {
  id: 'demo-operator-kol-01',
  name: 'Demo Operator',
  email: 'operator@demo.local',
  phone: '',
  role: 'Demo Operator',
} as const;

export const AUTH_CHANGED_EVENT = 'chrono-auth-changed';

const SESSION_STORAGE_KEY = 'chrono_auth_session_v1';

const rawAuthMode = (import.meta.env.VITE_AUTH_MODE ?? 'opensource').trim().toLowerCase();
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
const IS_PROD_BUILD = Boolean(import.meta.env.PROD);

function isExplicitSupabaseMode(): boolean {
  return rawAuthMode === 'supabase';
}

function isDemoAuthAllowed(): boolean {
  // Never allow fake/demo authentication when production explicitly enforces Supabase mode.
  if (IS_PROD_BUILD && isExplicitSupabaseMode()) {
    return false;
  }
  return true;
}

function isValidProjectUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    // Reject bare marketing/docs hosts such as https://supabase.co or https://supabase.com/docs
    if (
      host === 'supabase.co' ||
      host === 'www.supabase.co' ||
      host === 'supabase.com' ||
      host === 'www.supabase.com' ||
      host === 'supabase.io'
    ) {
      return false;
    }
    if (parsed.pathname.toLowerCase().includes('/docs')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isSecretOrServerKey(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.startsWith('sb_secret_') || lower.includes('service_role');
}

function isPlaceholderValue(val: string): boolean {
  const upper = val.toUpperCase();
  return !val || upper.startsWith('MY_') || upper.includes('REPLACE_ME') || upper === 'YOUR_KEY';
}

export function getSupabaseAuthConfigStatus(): SupabaseAuthConfigStatus {
  const demoAllowed = isDemoAuthAllowed();
  const explicitDemo =
    rawAuthMode === 'local' || rawAuthMode === 'demo' || rawAuthMode === 'opensource';

  // If valid Supabase URL and browser-safe anon key are provided, enable Supabase Auth
  // (unless the user explicitly pinned VITE_AUTH_MODE to "local" or "demo").
  const urlValid = isValidProjectUrl(supabaseUrl);
  const keyPresent = !isPlaceholderValue(supabaseAnonKey);
  const keyIsSecret = keyPresent && isSecretOrServerKey(supabaseAnonKey);

  if (
    rawAuthMode !== 'local' &&
    rawAuthMode !== 'demo' &&
    urlValid &&
    keyPresent &&
    !keyIsSecret
  ) {
    return {
      configured: true,
      mode: 'supabase',
      warning: null,
      configNote: null,
      demoAllowed,
    };
  }

  // Diagnose any partial/invalid Supabase values without blocking Demo / Local Mode
  let issue: string | null = null;
  if (supabaseUrl || supabaseAnonKey) {
    if (!urlValid) {
      issue =
        'VITE_SUPABASE_URL is invalid or incomplete. Use your https://<project-ref>.supabase.co URL.';
    } else if (!keyPresent) {
      issue = 'VITE_SUPABASE_ANON_KEY is missing. Provide a browser-safe public anon key.';
    } else if (keyIsSecret) {
      issue =
        'Blocked a secret/service-role key in VITE_SUPABASE_ANON_KEY. Only browser-safe public anon keys are allowed.';
    }
  } else if (isExplicitSupabaseMode()) {
    issue = 'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not configured.';
  }

  // Only surface a blocking warning when Supabase mode was explicitly requested.
  // In Demo / Local / Open-Source Mode, keep warning null so the user is never blocked.
  const shouldWarn = isExplicitSupabaseMode() && !explicitDemo && issue !== null;

  return {
    configured: false,
    mode: 'opensource',
    warning: shouldWarn ? `${issue} ${demoAllowed ? 'Switch to Demo / Local Mode or fix your env vars.' : ''}`.trim() : null,
    configNote: issue,
    demoAllowed,
  };
}

export function isSupabaseAuthConfigured(): boolean {
  return getSupabaseAuthConfigStatus().configured;
}

export function getActiveAuthMode(): AuthModeKind {
  return getSupabaseAuthConfigStatus().mode;
}

let cachedClient: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseAuthConfigured()) return null;
  if (!cachedClient) {
    try {
      cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });
    } catch {
      return null;
    }
  }
  return cachedClient;
}

function notifyAuthChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUTH_CHANGED_EVENT));
  }
}

export function normalizePhoneNumber(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  if (!cleaned.startsWith('+') && /^\d{11,15}$/.test(cleaned)) return `+${cleaned}`;
  return cleaned;
}

export function formatPhoneHint(raw: string): string {
  const normalized = normalizePhoneNumber(raw);
  if (/^\+91\d{10}$/.test(normalized)) {
    return `+91 ${normalized.slice(3)}`;
  }
  return normalized || raw.trim();
}

export function loadAuthSession(): AuthSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed?.id || !parsed?.name || !parsed?.provider) return null;
    const validProvider: AuthProviderKind =
      parsed.provider === 'google' ||
      parsed.provider === 'phone' ||
      parsed.provider === 'email' ||
      parsed.provider === 'demo'
        ? parsed.provider
        : 'demo';
    const mode: AuthModeKind = parsed.mode === 'supabase' ? 'supabase' : 'opensource';
    // Never honor stale demo/fake sessions in production Supabase mode
    if (mode === 'opensource' && !isDemoAuthAllowed()) {
      return null;
    }
    return {
      id: parsed.id,
      name: parsed.name,
      email: typeof parsed.email === 'string' ? parsed.email : undefined,
      phone: typeof parsed.phone === 'string' ? parsed.phone : undefined,
      role: typeof parsed.role === 'string' ? parsed.role : undefined,
      provider: validProvider,
      mode,
      signedInAt:
        typeof parsed.signedInAt === 'string' ? parsed.signedInAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
  notifyAuthChanged();
}

export function clearAuthSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage quota errors
  }
  notifyAuthChanged();
}

async function syncDemoSessionToServer(session: AuthSession): Promise<void> {
  try {
    await fetch('/api/demo/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        id: session.id,
        name: session.name,
        email: session.email,
        phone: session.phone,
        role: session.role ?? 'Demo Operator',
        provider: session.provider,
        signedInAt: session.signedInAt,
      }),
    });
  } catch {
    // Local storage remains authoritative if offline
  }
}

export async function restoreDemoSessionFromServer(): Promise<AuthSession | null> {
  if (!isDemoAuthAllowed()) return null;
  const existing = loadAuthSession();
  if (existing) return existing;
  try {
    const res = await fetch('/api/demo/session', {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { session?: AuthSession | null };
    if (data.session?.id && data.session?.name) {
      saveAuthSession({ ...data.session, mode: 'opensource' });
      return data.session;
    }
  } catch {
    // Ignore network failures in offline/local mode
  }
  return null;
}

export function continueInDemoMode(): AuthSession {
  const session: AuthSession = {
    id: DEMO_OPERATOR_ACCOUNT.id,
    name: DEMO_OPERATOR_ACCOUNT.name,
    email: DEMO_OPERATOR_ACCOUNT.email,
    phone: DEMO_OPERATOR_ACCOUNT.phone,
    role: DEMO_OPERATOR_ACCOUNT.role,
    provider: 'demo',
    mode: 'opensource',
    signedInAt: new Date().toISOString(),
  };
  saveAuthSession(session);
  void syncDemoSessionToServer(session);
  return session;
}

export async function signInWithEmailPassword(
  email: string,
  password: string,
  mode: 'signin' | 'signup' = 'signin'
): Promise<{ ok: true; session: AuthSession; message?: string } | { ok: false; error: string }> {
  const trimmedEmail = email.trim().toLowerCase();
  if (!trimmedEmail || !trimmedEmail.includes('@')) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (!password || password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      const result =
        mode === 'signup'
          ? await client.auth.signUp({ email: trimmedEmail, password })
          : await client.auth.signInWithPassword({ email: trimmedEmail, password });

      if (result.error) {
        return { ok: false, error: result.error.message || 'Email authentication failed.' };
      }

      const session: AuthSession = {
        id: result.data.user?.id ?? `email-sb-${Date.now().toString(36)}`,
        name: trimmedEmail.split('@')[0] || 'Operator',
        email: trimmedEmail,
        role: 'Operator',
        provider: 'email',
        mode: 'supabase',
        signedInAt: new Date().toISOString(),
      };
      saveAuthSession(session);
      return {
        ok: true,
        session,
        message:
          mode === 'signup' && !result.data.session
            ? 'Account created. Check your inbox to confirm your email.'
            : undefined,
      };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Supabase auth unreachable: ${err.message}`
            : 'Unable to reach Supabase auth.',
      };
    }
  }

  if (!isDemoAuthAllowed()) {
    return {
      ok: false,
      error: 'Authentication is unavailable: configure valid Supabase credentials for production mode.',
    };
  }

  // Explicit Demo / Local Mode session (never used in production Supabase mode)
  const session: AuthSession = {
    id: `email-demo-${Date.now().toString(36)}`,
    name: `${trimmedEmail.split('@')[0] || 'Operator'} (Demo)`,
    email: trimmedEmail,
    role: 'Demo Operator',
    provider: 'email',
    mode: 'opensource',
    signedInAt: new Date().toISOString(),
  };
  saveAuthSession(session);
  void syncDemoSessionToServer(session);
  return { ok: true, session };
}

export async function signInWithGoogle(): Promise<
  { ok: true; session?: AuthSession; redirecting?: boolean } | { ok: false; error: string }
> {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/dashboard`,
        },
      });
      if (error) {
        return { ok: false, error: error.message || 'Google sign-in failed.' };
      }
      return { ok: true, redirecting: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Google sign-in failed: ${err.message}`
            : 'Unable to reach Google OAuth.',
      };
    }
  }

  if (!isDemoAuthAllowed()) {
    return {
      ok: false,
      error: 'Google sign-in requires valid Supabase OAuth credentials in production mode.',
    };
  }

  // Explicit Demo / Local Mode session (never used in production Supabase mode)
  const session: AuthSession = {
    id: `google-demo-${Date.now().toString(36)}`,
    name: 'Operator (Google Demo)',
    email: DEMO_OPERATOR_ACCOUNT.email,
    role: 'Demo Operator',
    provider: 'google',
    mode: 'opensource',
    signedInAt: new Date().toISOString(),
  };
  saveAuthSession(session);
  void syncDemoSessionToServer(session);
  return { ok: true, session };
}

function generateSixDigitOtp(): string {
  const arr = new Uint32Array(1);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function sendPhoneOtp(
  rawPhone: string
): Promise<
  | { ok: true; mode: AuthModeKind; phone: string; devOtp?: string }
  | { ok: false; error: string }
> {
  const normalized = normalizePhoneNumber(rawPhone);
  const digitCount = normalized.replace(/\D/g, '').length;
  if (!normalized || digitCount < 10 || digitCount > 15) {
    return { ok: false, error: 'Enter a valid phone number (e.g. +91 XXXXXXXXXX).' };
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      const { error } = await client.auth.signInWithOtp({ phone: normalized });
      if (error) {
        return { ok: false, error: error.message || 'Unable to send OTP via Supabase.' };
      }
      return { ok: true, mode: 'supabase', phone: normalized };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `OTP send failed: ${err.message}`
            : 'Unable to send OTP via Supabase.',
      };
    }
  }

  if (!isDemoAuthAllowed()) {
    return {
      ok: false,
      error: 'Phone OTP requires valid Supabase SMS credentials in production mode.',
    };
  }

  // 100% free open-source in-memory OTP for Demo / Local Mode
  const devOtp = generateSixDigitOtp();
  return { ok: true, mode: 'opensource', phone: normalized, devOtp };
}

export async function verifyPhoneOtp(
  rawPhone: string,
  token: string,
  expectedDevOtp?: string
): Promise<{ ok: true; session: AuthSession } | { ok: false; error: string }> {
  const normalized = normalizePhoneNumber(rawPhone);
  const cleanToken = token.replace(/\D/g, '');
  if (cleanToken.length !== 6) {
    return { ok: false, error: 'Enter all 6 digits of the verification code.' };
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client.auth.verifyOtp({
        phone: normalized,
        token: cleanToken,
        type: 'sms',
      });
      if (error) {
        return { ok: false, error: error.message || 'Invalid verification code.' };
      }
      const session: AuthSession = {
        id: data.user?.id ?? `phone-sb-${Date.now().toString(36)}`,
        name: formatPhoneHint(normalized),
        phone: formatPhoneHint(normalized),
        role: 'Operator',
        provider: 'phone',
        mode: 'supabase',
        signedInAt: new Date().toISOString(),
      };
      saveAuthSession(session);
      return { ok: true, session };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `OTP verification failed: ${err.message}`
            : 'Network error during OTP verification.',
      };
    }
  }

  if (!isDemoAuthAllowed()) {
    return {
      ok: false,
      error: 'OTP verification requires valid Supabase credentials in production mode.',
    };
  }

  if (!expectedDevOtp || cleanToken !== expectedDevOtp) {
    return { ok: false, error: 'Incorrect OTP code. Check the Open-Source Dev OTP toast.' };
  }

  const session: AuthSession = {
    id: `phone-demo-${Date.now().toString(36)}`,
    name: `${formatPhoneHint(normalized)} (Demo)`,
    phone: formatPhoneHint(normalized),
    role: 'Demo Operator',
    provider: 'phone',
    mode: 'opensource',
    signedInAt: new Date().toISOString(),
  };
  saveAuthSession(session);
  void syncDemoSessionToServer(session);
  return { ok: true, session };
}

export async function signOutAuth(): Promise<void> {
  const client = getSupabaseClient();
  clearAuthSession();
  try {
    await fetch('/api/demo/session', {
      method: 'DELETE',
      credentials: 'include',
    });
  } catch {
    // Ignore offline errors
  }
  if (client) {
    try {
      await client.auth.signOut();
    } catch {
      // Ignore network sign-out errors
    }
  }
}
