import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const MAX_FAILED_ATTEMPTS = 8;
const LOCKOUT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

interface AdminSession {
  token: string;
  label: string;
  createdAt: string;
  expiresAt: number;
}

interface StoredHashRecord {
  salt: string;
  hash: string;
  claimedAt: string;
}

const sessions = new Map<string, AdminSession>();
const loginFailures = new Map<string, { count: number; resetAt: number }>();
let claimedPasswordHash: StoredHashRecord | null = null;

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function isRateLimited(clientKey: string): boolean {
  const entry = loginFailures.get(clientKey);
  if (!entry) return false;
  if (entry.resetAt <= Date.now()) {
    loginFailures.delete(clientKey);
    return false;
  }
  return entry.count >= MAX_FAILED_ATTEMPTS;
}

function recordFailure(clientKey: string): void {
  const now = Date.now();
  const entry = loginFailures.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    loginFailures.set(clientKey, { count: 1, resetAt: now + LOCKOUT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailures(clientKey: string): void {
  loginFailures.delete(clientKey);
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [token, session] of sessions.entries()) {
    if (session.expiresAt <= now) {
      sessions.delete(token);
    }
  }
}

setInterval(pruneExpiredSessions, 5 * 60 * 1000).unref();

export function getAdminAuthState(): {
  needsSetup: boolean;
  envPasscodeConfigured: boolean;
  passwordConfigured: boolean;
} {
  const envConfigured = getEnvPasscode().length > 0;
  const claimed = claimedPasswordHash !== null;
  return {
    needsSetup: !envConfigured && !claimed,
    envPasscodeConfigured: envConfigured,
    passwordConfigured: envConfigured || claimed,
  };
}

function issueSession(label: string): AdminSession {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const session: AdminSession = {
    token,
    label,
    createdAt: new Date(now).toISOString(),
    expiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(token, session);
  return session;
}

export function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return '';
  if (!header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

export function verifyAdminToken(token: string): AdminSession | null {
  if (!token) return null;
  pruneExpiredSessions();
  const session = sessions.get(token);
  if (!session || session.expiresAt <= Date.now()) {
    if (session) sessions.delete(token);
    return null;
  }
  return session;
}

export function setupFirstAdminPassword(
  password: string,
  label = 'Admin'
): { ok: true; session: AdminSession } | { ok: false; status: number; error: string } {
  const state = getAdminAuthState();
  if (!state.needsSetup) {
    return {
      ok: false,
      status: 409,
      error: 'Admin password is already configured. Please sign in.',
    };
  }
  const clean = password.trim();
  if (clean.length < 8 || clean.length > 128) {
    return {
      ok: false,
      status: 400,
      error: 'Choose an admin password between 8 and 128 characters.',
    };
  }

  const { salt, hash } = hashPassword(clean);
  claimedPasswordHash = {
    salt,
    hash,
    claimedAt: new Date().toISOString(),
  };
  const session = issueSession(label.trim().slice(0, 60) || 'Admin');
  return { ok: true, session };
}

export function loginAdminWithPassword(
  req: Request,
  password: string
): { ok: true; session: AdminSession } | { ok: false; status: number; error: string } {
  const clientKey = getClientKey(req);
  if (isRateLimited(clientKey)) {
    return {
      ok: false,
      status: 429,
      error: 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
    };
  }

  const envPasscode = getEnvPasscode();
  const state = getAdminAuthState();
  if (state.needsSetup) {
    return {
      ok: false,
      status: 409,
      error: 'No admin password has been set yet. Complete first-run setup first.',
    };
  }

  const provided = password.trim();
  if (!provided) {
    return { ok: false, status: 400, error: 'Enter the admin password.' };
  }

  let valid = false;
  if (envPasscode) {
    valid = timingSafeMatch(provided, envPasscode);
  } else if (claimedPasswordHash) {
    const derived = hashPassword(provided, claimedPasswordHash.salt).hash;
    valid = timingSafeMatch(derived, claimedPasswordHash.hash);
  }

  if (!valid) {
    recordFailure(clientKey);
    return { ok: false, status: 401, error: 'Incorrect admin password.' };
  }

  clearFailures(clientKey);
  return { ok: true, session: issueSession('Admin') };
}

export function revokeAdminToken(token: string): boolean {
  if (!token) return false;
  return sessions.delete(token);
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const session = verifyAdminToken(token);
  if (!session) {
    res.status(401).json({
      error: 'Admin authentication required to access SMS settings and inbox controls.',
    });
    return;
  }
  (req as Request & { adminSession?: AdminSession }).adminSession = session;
  next();
}
