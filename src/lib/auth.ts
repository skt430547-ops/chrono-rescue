import { createClient, SupabaseClient } from '@supabase/supabase-js';

export type AuthProviderKind = 'email' | 'google' | 'phone' | 'demo';
export type AuthModeKind = 'opensource' | 'supabase';

export interface AuthSession {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  provider: AuthProviderKind;
  mode: AuthModeKind;
  signedInAt: string;
}

export interface SupabaseAuthConfigStatus {
  configured: boolean;
  mode: AuthModeKind;
  warning: string | null;
}

const SESSION_STORAGE_KEY = 'chrono_auth_session_v1';

const rawAuthMode = (import.meta.env.VITE_AUTH_MODE ?? 'opensource').trim().toLowerCase();
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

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
  if (rawAuthMode === 'local') {
    return {
      configured: false,
      mode: 'opensource',
      warning: null,
    };
  }

  if (!supabaseUrl && !supabaseAnonKey) {
    return {
      configured: false,
      mode: 'opensource',
      warning: null,
    };
  }

  if (!isValidProjectUrl(supabaseUrl)) {
    return {
      configured: false,
      mode: 'opensource',
      warning:
        'VITE_SUPABASE_URL is invalid or incomplete. Use your <project-ref>.supabase.co URL, or continue in Demo / Local Mode.',
    };
  }

  if (isPlaceholderValue(supabaseAnonKey)) {
    return {
      configured: false,
      mode: 'opensource',
      warning:
        'VITE_SUPABASE_ANON_KEY is missing. Provide a public anon key or continue in Demo / Local Mode.',
    };
  }

  if (isSecretOrServerKey(supabaseAnonKey)) {
    return {
      configured: false,
      mode: 'opensource',
      warning:
        'Blocked a secret/service-role key in VITE_SUPABASE_ANON_KEY. Only browser-safe public anon keys are allowed. Running in Demo / Local Mode.',
    };
  }

  return {
    configured: true,
    mode: 'supabase',
    warning: null,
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
    return {
      id: parsed.id,
      name: parsed.name,
      email: typeof parsed.email === 'string' ? parsed.email : undefined,
      phone: typeof parsed.phone === 'string' ? parsed.phone : undefined,
      provider: validProvider,
      mode: parsed.mode === 'supabase' ? 'supabase' : 'opensource',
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
}

export function clearAuthSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage quota errors
  }
}

export function continueInDemoMode(): AuthSession {
  const session: AuthSession = {
    id: `demo-local-${Date.now().toString(36)}`,
    name: 'Guest Operator (Demo)',
    email: 'demo@chrono-rescue.local',
    provider: 'demo',
    mode: 'opensource',
    signedInAt: new Date().toISOString(),
  };
  saveAuthSession(session);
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
            : 'Unable to reach Supabase auth. You can continue in Demo / Local Mode.',
      };
    }
  }

  // Safe local/demo fallback session
  const session: AuthSession = {
    id: `email-os-${Date.now().toString(36)}`,
    name: trimmedEmail.split('@')[0] || 'Operator',
    email: trimmedEmail,
    provider: 'email',
    mode: 'opensource',
    signedInAt: new Date().toISOString(),
  };
  saveAuthSession(session);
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
            : 'Unable to reach Google OAuth. Try Demo / Local Mode.',
      };
    }
  }

  // Zero-cost open-source local session
  const session: AuthSession = {
    id: `google-os-${Date.now().toString(36)}`,
    name: 'Operator (Google Demo)',
    email: 'operator@chrono-rescue.local',
    provider: 'google',
    mode: 'opensource',
    signedInAt: new Date().toISOString(),
  };
  saveAuthSession(session);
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
    return { ok: false, error: 'Enter a valid phone number (e.g. +91 6294498758).' };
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
            : 'Unable to send OTP via Supabase. Try Demo / Local Mode.',
      };
    }
  }

  // 100% free open-source in-memory OTP (no paid SMS gateway required)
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

  if (!expectedDevOtp || cleanToken !== expectedDevOtp) {
    return { ok: false, error: 'Incorrect OTP code. Check the Open-Source Dev OTP toast.' };
  }

  const isPrimary = normalized.endsWith('6294498758');
  const session: AuthSession = {
    id: `phone-os-${Date.now().toString(36)}`,
    name: isPrimary ? 'SK Tamim' : formatPhoneHint(normalized),
    phone: formatPhoneHint(normalized),
    provider: 'phone',
    mode: 'opensource',
    signedInAt: new Date().toISOString(),
  };
  saveAuthSession(session);
  return { ok: true, session };
}

export async function signOutAuth(): Promise<void> {
  const client = getSupabaseClient();
  clearAuthSession();
  if (client) {
    try {
      await client.auth.signOut();
    } catch {
      // Ignore network sign-out errors
    }
  }
}
