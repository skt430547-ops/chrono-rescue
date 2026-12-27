import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import {
  fromRow,
  getSupabaseAdmin,
  INCIDENTS_TABLE,
  isSupabaseConfigured,
  toRow,
  type SupabaseIncidentRow,
} from './src/server/supabaseAdmin.ts';
import {
  classifyGeminiError,
  GEMINI_TRIAGE_MODEL,
  isGeminiConfigured,
  runServerGeminiTriage,
} from './src/server/geminiTriage.ts';
import {
  applyProviderWebhookStatus,
  createSosAlertRecord,
  dispatchSosNotifications,
  getAdminNotificationSettingsView,
  getNotificationSystemPublicStatus,
  getSosAlertById,
  listAuditLogs,
  listSosAlerts,
  runChannelTest,
  updateAdminNotificationSettings,
  updateSosAlertState,
  verifyMsg91WebhookSecret,
  verifyTwilioSignature,
  verifyWhatsAppSignature,
  type NotificationChannel,
  type NotificationDeliveryStatus,
  type SmsProviderPreference,
  type SosAlertRecord,
  type SosAlertWorkflowStatus,
} from './src/server/sosNotifications.ts';
import {
  extractBearerToken,
  getAdminAuthState,
  loginAdminWithPassword,
  requireAdminAuth,
  revokeAdminToken,
  setupFirstAdminPassword,
  verifyAdminToken,
} from './src/server/adminAuth.ts';
import {
  attachSseClient,
  isValidClientId,
  isValidLatLngServer,
  listLiveLocations,
  removeLiveLocation,
  reverseGeocodeServer,
  upsertLiveLocation,
  type LiveLocationRole,
  type StructuredAddress,
} from './src/server/liveLocations.ts';
import type { EccIncident } from './src/ecc/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_MODES = new Set(['normal', 'disaster', 'world_cup']);
const VALID_SEVERITIES = new Set(['critical', 'high', 'medium', 'normal']);
const VALID_STATUSES = new Set(['active_call', 'transferring', 'queued', 'dispatched', 'resolved']);
const VALID_CALL_STATUSES = new Set([
  'Active Call',
  'Transferring To Operator',
  'AI Leading',
  'On Hold',
  'Call Ended',
]);
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function isValidString(value: unknown, minLen = 1, maxLen = 500): value is string {
  return typeof value === 'string' && value.trim().length >= minLen && value.length <= maxLen;
}

function isValidIso(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const ms = Date.parse(value);
  return !Number.isNaN(ms);
}

function sanitizeIncident(raw: unknown): EccIncident | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== 'string' || !SAFE_ID_RE.test(obj.id)) return null;
  if (!isValidString(obj.title, 1, 180)) return null;
  if (!isValidString(obj.description, 1, 2000)) return null;
  if (!isValidString(obj.category, 1, 80)) return null;
  if (typeof obj.mode !== 'string' || !VALID_MODES.has(obj.mode)) return null;
  if (typeof obj.severity !== 'string' || !VALID_SEVERITIES.has(obj.severity)) return null;
  if (typeof obj.status !== 'string' || !VALID_STATUSES.has(obj.status)) return null;
  if (typeof obj.callStatus !== 'string' || !VALID_CALL_STATUSES.has(obj.callStatus)) return null;
  if (!isValidString(obj.locationName, 1, 260)) return null;
  if (!isValidString(obj.callerName, 1, 120)) return null;

  const lat = Number(obj.latitude);
  const lng = Number(obj.longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) return null;

  const nowIso = new Date().toISOString();
  const createdAt = isValidIso(obj.createdAt) ? obj.createdAt : nowIso;
  const updatedAt = isValidIso(obj.updatedAt) ? obj.updatedAt : nowIso;

  const affectedPeople =
    obj.affectedPeople === undefined || obj.affectedPeople === null
      ? undefined
      : Number.isInteger(Number(obj.affectedPeople)) && Number(obj.affectedPeople) >= 0
      ? Number(obj.affectedPeople)
      : undefined;

  const history = Array.isArray(obj.history)
    ? obj.history
        .slice(0, 50)
        .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
        .map((h, idx) => ({
          id: typeof h.id === 'string' && h.id.length <= 64 ? h.id : `h-${idx}`,
          time: isValidIso(h.time) ? h.time : nowIso,
          actor: isValidString(h.actor, 1, 80) ? h.actor : 'System',
          note: isValidString(h.note, 1, 500) ? h.note : '',
        }))
        .filter((h) => h.note.length > 0)
    : [];

  return {
    id: obj.id,
    title: obj.title.trim(),
    description: obj.description.trim(),
    category: obj.category as EccIncident['category'],
    mode: obj.mode as EccIncident['mode'],
    severity: obj.severity as EccIncident['severity'],
    isEmergency: Boolean(obj.isEmergency),
    status: obj.status as EccIncident['status'],
    callStatus: obj.callStatus as EccIncident['callStatus'],
    aiActive: Boolean(obj.aiActive),
    locationName: obj.locationName.trim(),
    latitude: lat,
    longitude: lng,
    createdAt,
    updatedAt,
    callerName: obj.callerName.trim(),
    callerContact:
      typeof obj.callerContact === 'string' && obj.callerContact.length <= 120
        ? obj.callerContact.trim() || undefined
        : undefined,
    affectedPeople,
    assignedOperatorId:
      typeof obj.assignedOperatorId === 'string' && SAFE_ID_RE.test(obj.assignedOperatorId)
        ? obj.assignedOperatorId
        : undefined,
    assignedResponderId:
      typeof obj.assignedResponderId === 'string' && SAFE_ID_RE.test(obj.assignedResponderId)
        ? obj.assignedResponderId
        : undefined,
    callNotes:
      typeof obj.callNotes === 'string' && obj.callNotes.length <= 2000
        ? obj.callNotes
        : undefined,
    history,
    isSimulated: true,
  };
}

function requireClient(res: Response) {
  const client = getSupabaseAdmin();
  if (!client) {
    res.status(503).json({
      configured: false,
      error: 'Supabase is not configured on this server. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.',
    });
    return null;
  }
  return client;
}

const DEMO_COOKIE_NAME = 'chrono_demo_sid';
const DEMO_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

interface ServerDemoSession {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  role: string;
  provider: 'demo' | 'email' | 'google' | 'phone';
  mode: 'opensource';
  signedInAt: string;
  expiresAt: number;
}

const demoSessions = new Map<string, ServerDemoSession>();

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function pruneExpiredDemoSessions(): void {
  const now = Date.now();
  for (const [token, session] of demoSessions.entries()) {
    if (session.expiresAt <= now) {
      demoSessions.delete(token);
    }
  }
}

function isDemoSessionEndpointAllowed(): boolean {
  const authMode = (process.env.VITE_AUTH_MODE ?? 'opensource').trim().toLowerCase();
  if (IS_PROD && authMode === 'supabase') {
    return false;
  }
  return true;
}

function setDemoCookie(res: Response, token: string, maxAgeSeconds: number, isHttps: boolean): void {
  const attrs = [
    `${DEMO_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        if ((req as Request).originalUrl?.startsWith('/api/webhooks/')) {
          (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
        }
      },
    })
  );
  app.use('/api/webhooks/twilio', express.urlencoded({ extended: false }));

  // Server health check endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    const supabaseConfigured = isSupabaseConfigured();
    const geminiConfigured = isGeminiConfigured();
    res.json({
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      port: PORT,
      env: IS_PROD ? 'production' : 'development',
      services: {
        supabase: {
          configured: supabaseConfigured,
          mode: supabaseConfigured ? 'supabase' : 'local_fallback',
          table: INCIDENTS_TABLE,
        },
        gemini: {
          configured: geminiConfigured,
          mode: geminiConfigured ? 'gemini' : 'local_fallback',
          model: GEMINI_TRIAGE_MODEL,
        },
        demoAuth: {
          enabled: isDemoSessionEndpointAllowed(),
          activeSessions: demoSessions.size,
        },
        sosAlerts: (() => {
          const st = getNotificationSystemPublicStatus();
          return {
            whatsapp: { configured: st.whatsapp.configured },
            sms: { configured: st.sms.configured, provider: st.sms.provider },
          };
        })(),
      },
    });
  });

  // Demo / Local Mode session management (never enabled when production enforces Supabase auth)
  app.get('/api/demo/session', (req: Request, res: Response) => {
    if (!isDemoSessionEndpointAllowed()) {
      res.status(403).json({
        error: 'Demo session authentication is disabled in production Supabase mode.',
      });
      return;
    }
    pruneExpiredDemoSessions();
    const cookies = parseCookieHeader(req.headers.cookie);
    const token = cookies[DEMO_COOKIE_NAME];
    if (!token) {
      res.json({ session: null });
      return;
    }
    const found = demoSessions.get(token);
    if (!found) {
      res.json({ session: null });
      return;
    }
    const { expiresAt: _expiresAt, ...publicSession } = found;
    res.json({ session: publicSession });
  });

  app.post('/api/demo/session', (req: Request, res: Response) => {
    if (!isDemoSessionEndpointAllowed()) {
      res.status(403).json({
        error: 'Demo session authentication is disabled in production Supabase mode.',
      });
      return;
    }
    pruneExpiredDemoSessions();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawProvider = typeof body.provider === 'string' ? body.provider : 'demo';
    const provider: ServerDemoSession['provider'] =
      rawProvider === 'email' || rawProvider === 'google' || rawProvider === 'phone' || rawProvider === 'demo'
        ? rawProvider
        : 'demo';

    const name = isValidString(body.name, 1, 100) ? body.name.trim() : 'Demo Operator';
    const email = isValidString(body.email, 3, 140)
      ? body.email.trim().toLowerCase()
      : 'operator@demo.local';
    const phone = isValidString(body.phone, 7, 32) ? body.phone.trim() : undefined;
    const role = isValidString(body.role, 1, 60) ? body.role.trim() : 'Demo Operator';
    const id =
      typeof body.id === 'string' && SAFE_ID_RE.test(body.id)
        ? body.id
        : 'demo-operator-kol-01';

    const existingCookies = parseCookieHeader(req.headers.cookie);
    if (existingCookies[DEMO_COOKIE_NAME]) {
      demoSessions.delete(existingCookies[DEMO_COOKIE_NAME]);
    }

    const token = crypto.randomBytes(24).toString('hex');
    const signedInAt = isValidIso(body.signedInAt) ? body.signedInAt : new Date().toISOString();
    const sessionRecord: ServerDemoSession = {
      id,
      name,
      email,
      phone,
      role,
      provider,
      mode: 'opensource',
      signedInAt,
      expiresAt: Date.now() + DEMO_SESSION_TTL_MS,
    };
    demoSessions.set(token, sessionRecord);

    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    setDemoCookie(res, token, DEMO_SESSION_TTL_MS / 1000, isHttps);

    const { expiresAt: _expiresAt, ...publicSession } = sessionRecord;
    res.status(201).json({ session: publicSession });
  });

  app.delete('/api/demo/session', (req: Request, res: Response) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const token = cookies[DEMO_COOKIE_NAME];
    if (token) {
      demoSessions.delete(token);
    }
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    setDemoCookie(res, '', 0, isHttps);
    res.json({ cleared: true });
  });

  // Read-only status endpoint (never returns secrets or full URLs)
  app.get('/api/supabase/status', (_req: Request, res: Response) => {
    const configured = isSupabaseConfigured();
    res.json({
      configured,
      table: INCIDENTS_TABLE,
      mode: configured ? 'supabase' : 'local_fallback',
    });
  });

  // Read-only AI triage configuration status (never returns API keys)
  app.get('/api/ai/status', (_req: Request, res: Response) => {
    const configured = isGeminiConfigured();
    res.json({
      configured,
      model: GEMINI_TRIAGE_MODEL,
      mode: configured ? 'gemini' : 'local_fallback',
    });
  });

  // Server-side Gemini emergency triage endpoint
  app.post('/api/triage', async (req: Request, res: Response) => {
    if (!isGeminiConfigured()) {
      res.status(503).json({
        configured: false,
        code: 'GEMINI_NOT_CONFIGURED',
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = isValidString(body.title, 2, 200) ? body.title.trim() : '';
    const description = isValidString(body.description, 5, 2500) ? body.description.trim() : '';

    if (!title || !description) {
      res.status(400).json({ error: 'Provide a valid incident title and description.' });
      return;
    }

    try {
      const result = await runServerGeminiTriage({
        id: typeof body.id === 'string' && SAFE_ID_RE.test(body.id) ? body.id : undefined,
        title,
        description,
        category: isValidString(body.category, 1, 80) ? body.category.trim() : undefined,
        mode: typeof body.mode === 'string' && VALID_MODES.has(body.mode) ? body.mode : undefined,
        severity:
          typeof body.severity === 'string' && VALID_SEVERITIES.has(body.severity)
            ? body.severity
            : undefined,
        isEmergency: Boolean(body.isEmergency),
        locationName: isValidString(body.locationName, 1, 260)
          ? body.locationName.trim()
          : undefined,
        callerContact: isValidString(body.callerContact, 1, 120)
          ? body.callerContact.trim()
          : undefined,
        affectedPeople:
          body.affectedPeople !== undefined &&
          Number.isFinite(Number(body.affectedPeople)) &&
          Number(body.affectedPeople) >= 0
            ? Math.round(Number(body.affectedPeople))
            : undefined,
        assignedOperatorId:
          typeof body.assignedOperatorId === 'string' && SAFE_ID_RE.test(body.assignedOperatorId)
            ? body.assignedOperatorId
            : undefined,
      });

      res.json({ result, model: GEMINI_TRIAGE_MODEL });
    } catch (err) {
      const classified = classifyGeminiError(err);
      const safeLogMsg = err instanceof Error ? err.message.slice(0, 300) : 'Upstream error';
      console.error(`[gemini-triage] ${classified.code} (${classified.status}):`, safeLogMsg);
      res.status(classified.status).json({
        configured: true,
        code: classified.code,
        error: classified.message,
      });
    }
  });

  // List incidents from Supabase
  app.get('/api/incidents', async (_req: Request, res: Response) => {
    const supabase = requireClient(res);
    if (!supabase) return;

    try {
      const { data, error } = await supabase
        .from(INCIDENTS_TABLE)
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(500);

      if (error) {
        const msg = String(error.message ?? '');
        const isHtml = msg.trimStart().startsWith('<');
        console.warn(
          '[supabase] select failed:',
          isHtml
            ? 'Received HTML instead of Supabase JSON API (verify SUPABASE_URL points to your https://<project-ref>.supabase.co URL).'
            : msg.slice(0, 300)
        );
        res.status(502).json({
          error: isHtml
            ? 'Invalid SUPABASE_URL endpoint (returned HTML instead of JSON). Using local fallback.'
            : 'Unable to load incidents from Supabase.',
        });
        return;
      }

      const rows = (data ?? []) as SupabaseIncidentRow[];
      res.json({ incidents: rows.map(fromRow) });
    } catch (err) {
      console.error('[supabase] select exception:', err);
      res.status(500).json({ error: 'Database request failed.' });
    }
  });

  // Upsert a single incident
  app.post('/api/incidents', async (req: Request, res: Response) => {
    const supabase = requireClient(res);
    if (!supabase) return;

    const clean = sanitizeIncident(req.body);
    if (!clean) {
      res.status(400).json({ error: 'Invalid incident payload.' });
      return;
    }

    try {
      const { data, error } = await supabase
        .from(INCIDENTS_TABLE)
        .upsert(toRow(clean), { onConflict: 'id' })
        .select('*')
        .single();

      if (error) {
        console.error('[supabase] upsert failed:', error.message);
        res.status(500).json({ error: 'Unable to save incident to Supabase.' });
        return;
      }

      res.status(201).json({ incident: fromRow(data as SupabaseIncidentRow) });
    } catch (err) {
      console.error('[supabase] upsert exception:', err);
      res.status(500).json({ error: 'Database request failed.' });
    }
  });

  // Bulk sync / replace incidents
  app.post('/api/incidents/sync', async (req: Request, res: Response) => {
    const supabase = requireClient(res);
    if (!supabase) return;

    const rawList = (req.body as { incidents?: unknown } | null)?.incidents;
    const replaceAll = Boolean((req.body as { replaceAll?: unknown } | null)?.replaceAll);

    if (!Array.isArray(rawList) || rawList.length > 200) {
      res.status(400).json({ error: 'Provide an incidents array (max 200 records).' });
      return;
    }

    const sanitized = rawList
      .map((item) => sanitizeIncident(item))
      .filter((item): item is EccIncident => item !== null);

    try {
      if (replaceAll) {
        const { error: delError } = await supabase
          .from(INCIDENTS_TABLE)
          .delete()
          .neq('id', '');
        if (delError) {
          console.error('[supabase] clear failed:', delError.message);
          res.status(500).json({ error: 'Unable to clear existing Supabase rows.' });
          return;
        }
      }

      if (sanitized.length === 0) {
        res.json({ synced: 0 });
        return;
      }

      const { error } = await supabase
        .from(INCIDENTS_TABLE)
        .upsert(sanitized.map(toRow), { onConflict: 'id' });

      if (error) {
        console.error('[supabase] bulk upsert failed:', error.message);
        res.status(500).json({ error: 'Unable to sync incidents to Supabase.' });
        return;
      }

      res.json({ synced: sanitized.length });
    } catch (err) {
      console.error('[supabase] sync exception:', err);
      res.status(500).json({ error: 'Database request failed.' });
    }
  });

  // Update specific fields on an incident
  app.patch('/api/incidents/:id', async (req: Request, res: Response) => {
    const supabase = requireClient(res);
    if (!supabase) return;

    const id = String(req.params.id ?? '');
    if (!SAFE_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid incident ID.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (typeof body.status === 'string') {
      if (!VALID_STATUSES.has(body.status)) {
        res.status(400).json({ error: 'Invalid status value.' });
        return;
      }
      patch.status = body.status;
    }
    if (typeof body.callStatus === 'string') {
      if (!VALID_CALL_STATUSES.has(body.callStatus)) {
        res.status(400).json({ error: 'Invalid callStatus value.' });
        return;
      }
      patch.call_status = body.callStatus;
    }
    if (body.assignedOperatorId === null) {
      patch.assigned_operator_id = null;
    } else if (typeof body.assignedOperatorId === 'string') {
      if (!SAFE_ID_RE.test(body.assignedOperatorId)) {
        res.status(400).json({ error: 'Invalid operator ID.' });
        return;
      }
      patch.assigned_operator_id = body.assignedOperatorId;
    }
    if (typeof body.callNotes === 'string') {
      if (body.callNotes.length > 2000) {
        res.status(400).json({ error: 'Call notes exceed 2000 characters.' });
        return;
      }
      patch.call_notes = body.callNotes;
    }
    if (Array.isArray(body.history)) {
      const nowIso = new Date().toISOString();
      patch.history = body.history
        .slice(0, 50)
        .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
        .map((h, idx) => ({
          id: typeof h.id === 'string' && h.id.length <= 64 ? h.id : `h-${idx}`,
          time: isValidIso(h.time) ? h.time : nowIso,
          actor: isValidString(h.actor, 1, 80) ? h.actor : 'System',
          note: isValidString(h.note, 1, 500) ? h.note : '',
        }))
        .filter((h) => h.note.length > 0);
    }

    try {
      const { data, error } = await supabase
        .from(INCIDENTS_TABLE)
        .update(patch)
        .eq('id', id)
        .select('*')
        .maybeSingle();

      if (error) {
        console.error('[supabase] update failed:', error.message);
        res.status(500).json({ error: 'Unable to update incident in Supabase.' });
        return;
      }
      if (!data) {
        res.status(404).json({ error: 'Incident not found in Supabase.' });
        return;
      }

      res.json({ incident: fromRow(data as SupabaseIncidentRow) });
    } catch (err) {
      console.error('[supabase] update exception:', err);
      res.status(500).json({ error: 'Database request failed.' });
    }
  });

  // Delete a single incident
  app.delete('/api/incidents/:id', async (req: Request, res: Response) => {
    const supabase = requireClient(res);
    if (!supabase) return;

    const id = String(req.params.id ?? '');
    if (!SAFE_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid incident ID.' });
      return;
    }

    try {
      const { error } = await supabase.from(INCIDENTS_TABLE).delete().eq('id', id);
      if (error) {
        console.error('[supabase] delete failed:', error.message);
        res.status(500).json({ error: 'Unable to delete incident from Supabase.' });
        return;
      }

      res.json({ deleted: id });
    } catch (err) {
      console.error('[supabase] delete exception:', err);
      res.status(500).json({ error: 'Database request failed.' });
    }
  });

  // =========================================================================
  // Admin Authentication (Bearer token in memory; protects SMS settings/inbox)
  // =========================================================================
  app.get('/api/admin/auth/status', (req: Request, res: Response) => {
    const authState = getAdminAuthState();
    const token = extractBearerToken(req);
    const session = verifyAdminToken(token);
    res.json({
      ...authState,
      authenticated: Boolean(session),
      label: session?.label ?? null,
    });
  });

  app.post('/api/admin/auth/setup', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const password = typeof body.password === 'string' ? body.password : '';
    const label = typeof body.label === 'string' ? body.label : 'Admin';
    const result = setupFirstAdminPassword(password, label);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({
      token: result.session.token,
      label: result.session.label,
      expiresAt: result.session.expiresAt,
    });
  });

  app.post('/api/admin/auth/login', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const password = typeof body.password === 'string' ? body.password : '';
    const result = loginAdminWithPassword(req, password);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      token: result.session.token,
      label: result.session.label,
      expiresAt: result.session.expiresAt,
    });
  });

  app.post('/api/admin/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    revokeAdminToken(token);
    res.json({ ok: true });
  });

  // =========================================================================
  // WhatsApp & SMS SOS Notifications + Admin SOS Inbox (Backend-Only Secrets)
  // No Gmail / Email channel configured.
  // =========================================================================
  const VALID_CHANNELS = new Set<NotificationChannel>(['whatsapp', 'sms']);
  const VALID_WORKFLOW_STATUSES = new Set<SosAlertWorkflowStatus>(['new', 'acknowledged', 'resolved']);
  const VALID_SOS_SEVERITIES = new Set<SosAlertRecord['severity']>([
    'critical',
    'high',
    'moderate',
    'low',
    'medium',
    'normal',
  ]);
  const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9:_-]{8,128}$/;

  // Public non-secret WhatsApp & SMS readiness status (masked numbers, zero API keys)
  app.get('/api/notifications/status', (_req: Request, res: Response) => {
    res.json(getNotificationSystemPublicStatus());
  });

  // Public lightweight badge summary (unread count only — zero reporter PII)
  app.get('/api/sos/alerts/summary', (_req: Request, res: Response) => {
    const summary = listSosAlerts();
    res.json({
      unreadCount: summary.unreadCount,
      counts: summary.counts,
      notifications: getNotificationSystemPublicStatus(),
    });
  });

  // Admin-only WhatsApp & SMS settings (never exposes API keys/tokens)
  const handleGetAdminSettings = (_req: Request, res: Response) => {
    res.json({ settings: getAdminNotificationSettingsView() });
  };
  app.get('/api/admin/notifications/settings', requireAdminAuth, handleGetAdminSettings);
  app.get('/api/admin/sms/settings', requireAdminAuth, handleGetAdminSettings);

  const handleUpdateAdminSettings = (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: {
      whatsappPhone?: string;
      whatsappTemplateName?: string;
      whatsappTemplateLang?: string;
      receiverPhone?: string;
      providerPreference?: SmsProviderPreference;
      msg91SenderId?: string;
      msg91TemplateId?: string;
    } = {};

    if (typeof body.whatsappPhone === 'string') patch.whatsappPhone = body.whatsappPhone;
    if (typeof body.whatsappTemplateName === 'string') {
      patch.whatsappTemplateName = body.whatsappTemplateName;
    }
    if (typeof body.whatsappTemplateLang === 'string') {
      patch.whatsappTemplateLang = body.whatsappTemplateLang;
    }
    if (typeof body.receiverPhone === 'string') patch.receiverPhone = body.receiverPhone;
    if (typeof body.providerPreference === 'string') {
      patch.providerPreference = body.providerPreference as SmsProviderPreference;
    }
    if (typeof body.msg91SenderId === 'string') patch.msg91SenderId = body.msg91SenderId;
    if (typeof body.msg91TemplateId === 'string') patch.msg91TemplateId = body.msg91TemplateId;

    const result = updateAdminNotificationSettings(patch);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ settings: result.settings });
  };
  app.put('/api/admin/notifications/settings', requireAdminAuth, handleUpdateAdminSettings);
  app.put('/api/admin/sms/settings', requireAdminAuth, handleUpdateAdminSettings);

  // Admin-only audit log of WhatsApp & SMS attempts (sanitized)
  app.get('/api/notifications/audit', requireAdminAuth, (req: Request, res: Response) => {
    const rawLimit = Number(req.query.limit ?? 120);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, Math.round(rawLimit)), 500) : 120;
    res.json({ logs: listAuditLogs(limit) });
  });

  // Admin-only standalone Test WhatsApp / SMS endpoint
  const runAdminChannelTestHandler = (channel: NotificationChannel) => async (_req: Request, res: Response) => {
    try {
      const result = await runChannelTest(channel);
      const statusObj = getNotificationSystemPublicStatus();
      res.status(result.status === 'failed' ? 502 : 200).json({
        channel,
        result,
        systemStatus: statusObj[channel],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 200) : `Test ${channel} failed.`;
      console.error(`[sos-notify] Test ${channel} failed:`, msg);
      res.status(500).json({ error: `Unable to execute test ${channel}.` });
    }
  };
  app.post('/api/admin/whatsapp/test', requireAdminAuth, runAdminChannelTestHandler('whatsapp'));
  app.post('/api/notifications/test/whatsapp', requireAdminAuth, runAdminChannelTestHandler('whatsapp'));
  app.post('/api/admin/sms/test', requireAdminAuth, runAdminChannelTestHandler('sms'));
  app.post('/api/notifications/test/sms', requireAdminAuth, runAdminChannelTestHandler('sms'));

  // Create/save SOS report & send WhatsApp + SMS independently (failures never block saving SOS)
  app.post('/api/sos', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = isValidString(body.title, 4, 180) ? body.title.trim() : '';
    const description = isValidString(body.description, 10, 2000) ? body.description.trim() : '';
    const category = isValidString(body.category, 2, 80) ? body.category.trim() : 'General';
    const reporterName = isValidString(body.reporterName, 2, 120) ? body.reporterName.trim() : '';
    const reporterContactRaw = isValidString(body.reporterContact, 5, 140)
      ? body.reporterContact.trim()
      : '';
    const reporterWhatsapp = isValidString(body.reporterWhatsapp, 7, 32)
      ? body.reporterWhatsapp.trim()
      : '';
    const locationName = isValidString(body.locationName, 2, 260) ? body.locationName.trim() : '';
    const zone = isValidString(body.zone, 1, 100) ? body.zone.trim() : undefined;
    const rawSeverity = typeof body.severity === 'string' ? body.severity.toLowerCase() : 'high';
    const severity = VALID_SOS_SEVERITIES.has(rawSeverity as SosAlertRecord['severity'])
      ? (rawSeverity as SosAlertRecord['severity'])
      : 'high';
    const lat = Number(body.latitude);
    const lng = Number(body.longitude);
    const affectedPeopleRaw = Number(body.affectedPeople ?? 1);
    const affectedPeople =
      Number.isFinite(affectedPeopleRaw) && affectedPeopleRaw >= 0
        ? Math.min(100000, Math.round(affectedPeopleRaw))
        : 1;
    const rawId = typeof body.id === 'string' && SAFE_ID_RE.test(body.id) ? body.id : undefined;
    const rawIdempotencyKey =
      typeof body.idempotencyKey === 'string' && IDEMPOTENCY_KEY_RE.test(body.idempotencyKey)
        ? body.idempotencyKey
        : typeof req.headers['x-idempotency-key'] === 'string' &&
          IDEMPOTENCY_KEY_RE.test(req.headers['x-idempotency-key'])
        ? req.headers['x-idempotency-key']
        : undefined;

    if (
      !title ||
      !description ||
      !reporterName ||
      !reporterContactRaw ||
      !locationName ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(lng) ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({
        error:
          'Invalid SOS payload. Provide title, description, reporterName, reporterContact, locationName, and valid latitude/longitude.',
      });
      return;
    }

    const phoneCandidate =
      typeof body.reporterPhone === 'string' && body.reporterPhone.trim().length >= 7
        ? body.reporterPhone.trim().slice(0, 32)
        : reporterContactRaw;

    // 1. Always save SOS report FIRST so channel failures never block storage
    let persistedTo: 'supabase' | 'server_memory' = 'server_memory';
    const supabase = getSupabaseAdmin();
    const preliminary = createSosAlertRecord(
      {
        id: rawId,
        idempotencyKey: rawIdempotencyKey,
        title,
        description,
        category,
        severity,
        reporterName,
        reporterPhone: phoneCandidate,
        reporterWhatsapp: reporterWhatsapp || undefined,
        reporterContactRaw,
        locationName,
        zone,
        latitude: lat,
        longitude: lng,
        affectedPeople,
      },
      persistedTo
    );

    if (preliminary.duplicate) {
      res.json({
        duplicate: true,
        alert: preliminary.alert,
        channels: preliminary.alert.channels,
        whatsapp: preliminary.alert.channels.whatsapp,
        sms: preliminary.alert.channels.sms,
        persistedTo: preliminary.alert.persistedTo,
      });
      return;
    }

    if (supabase) {
      const eccSeverity: EccIncident['severity'] =
        severity === 'critical'
          ? 'critical'
          : severity === 'high'
          ? 'high'
          : severity === 'moderate' || severity === 'medium'
          ? 'medium'
          : 'normal';
      const nowIso = preliminary.alert.submittedAt;
      const eccPayload: EccIncident = {
        id: preliminary.alert.id,
        title,
        description,
        category: category as EccIncident['category'],
        mode: 'disaster',
        severity: eccSeverity,
        isEmergency: eccSeverity === 'critical' || eccSeverity === 'high',
        status: 'queued',
        callStatus: 'AI Leading',
        aiActive: false,
        locationName,
        latitude: lat,
        longitude: lng,
        createdAt: nowIso,
        updatedAt: nowIso,
        callerName: reporterName,
        callerContact: reporterWhatsapp || reporterContactRaw,
        affectedPeople,
        history: [
          {
            id: `h-${Date.now()}`,
            time: nowIso,
            actor: 'SOS Intake API',
            note: `SOS report ${preliminary.alert.id} saved and queued for WhatsApp and SMS alert delivery.`,
          },
        ],
        isSimulated: true,
      };
      try {
        const { error } = await supabase
          .from(INCIDENTS_TABLE)
          .upsert(toRow(eccPayload), { onConflict: 'id' });
        if (!error) {
          persistedTo = 'supabase';
          preliminary.alert.persistedTo = 'supabase';
        } else {
          console.warn('[supabase] SOS upsert fallback to server memory:', error.message.slice(0, 200));
        }
      } catch {
        console.warn('[supabase] SOS upsert exception; continuing with server memory store.');
      }
    }

    // 2. Dispatch WhatsApp & SMS independently (safe retries + duplicate locks)
    const channels = await dispatchSosNotifications(preliminary.alert);
    res.status(201).json({
      duplicate: false,
      alert: preliminary.alert,
      channels,
      whatsapp: channels.whatsapp,
      sms: channels.sms,
      persistedTo,
    });
  });

  // Admin-only SOS Inbox list
  app.get('/api/sos/alerts', requireAdminAuth, (_req: Request, res: Response) => {
    const summary = listSosAlerts();
    res.json({
      ...summary,
      systemStatus: getNotificationSystemPublicStatus(),
    });
  });

  // Admin-only mark alert read / acknowledge / resolve
  app.patch('/api/sos/alerts/:id', requireAdminAuth, async (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!SAFE_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid SOS alert ID.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: { read?: boolean; status?: SosAlertWorkflowStatus } = {};
    if (typeof body.read === 'boolean') patch.read = body.read;
    if (typeof body.status === 'string') {
      if (!VALID_WORKFLOW_STATUSES.has(body.status as SosAlertWorkflowStatus)) {
        res.status(400).json({ error: 'Invalid alert status. Use new, acknowledged, or resolved.' });
        return;
      }
      patch.status = body.status as SosAlertWorkflowStatus;
    }

    const updated = updateSosAlertState(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'SOS alert not found.' });
      return;
    }

    if (updated.persistedTo === 'supabase' && patch.status) {
      const supabase = getSupabaseAdmin();
      if (supabase) {
        const mappedStatus =
          patch.status === 'resolved' ? 'resolved' : patch.status === 'acknowledged' ? 'dispatched' : 'queued';
        try {
          await supabase
            .from(INCIDENTS_TABLE)
            .update({ status: mappedStatus, updated_at: updated.updatedAt })
            .eq('id', id);
        } catch {
          // Keep in-memory alert state updated regardless
        }
      }
    }

    res.json({ alert: updated });
  });

  // Admin-only retry failed/not-configured WhatsApp or SMS channel(s)
  app.post('/api/sos/alerts/:id/retry', requireAdminAuth, async (req: Request, res: Response) => {
    const id = String(req.params.id ?? '');
    if (!SAFE_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid SOS alert ID.' });
      return;
    }
    const alert = getSosAlertById(id);
    if (!alert) {
      res.status(404).json({ error: 'SOS alert not found.' });
      return;
    }

    const requestedRaw =
      typeof (req.body as { channel?: unknown } | null)?.channel === 'string'
        ? String((req.body as { channel: string }).channel).toLowerCase()
        : '';
    const requested = VALID_CHANNELS.has(requestedRaw as NotificationChannel)
      ? (requestedRaw as NotificationChannel)
      : null;

    const candidates: NotificationChannel[] = requested ? [requested] : ['whatsapp', 'sms'];
    const channelsToRetry = candidates.filter(
      (ch) => alert.channels[ch].status === 'failed' || alert.channels[ch].status === 'not_configured'
    );

    if (channelsToRetry.length === 0) {
      res.json({
        alert,
        retried: [],
        note: 'Already sent or delivered; skipped to prevent duplicate alerts.',
      });
      return;
    }

    await dispatchSosNotifications(alert, { channels: channelsToRetry, allowResend: true });
    res.json({ alert, retried: channelsToRetry });
  });

  // Meta WhatsApp Cloud API verification challenge
  app.get('/api/webhooks/whatsapp', (req: Request, res: Response) => {
    const verifyToken = (process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? '').trim();
    if (!verifyToken) {
      res.status(503).send('Webhook verification token is not configured.');
      return;
    }
    const mode = String(req.query['hub.mode'] ?? '');
    const token = String(req.query['hub.verify_token'] ?? '');
    const challenge = String(req.query['hub.challenge'] ?? '');
    if (mode === 'subscribe' && token === verifyToken) {
      res.status(200).send(challenge);
      return;
    }
    res.status(403).send('Verification failed.');
  });

  // Meta WhatsApp Cloud API delivery status webhook (HMAC-SHA256 verified)
  app.post('/api/webhooks/whatsapp', (req: Request, res: Response) => {
    if (!(process.env.WHATSAPP_APP_SECRET ?? '').trim()) {
      res.status(503).json({ error: 'WHATSAPP_APP_SECRET is not configured for webhook verification.' });
      return;
    }
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody ?? Buffer.from('');
    const signature =
      typeof req.headers['x-hub-signature-256'] === 'string'
        ? req.headers['x-hub-signature-256']
        : undefined;
    if (!verifyWhatsAppSignature(rawBody, signature)) {
      res.status(401).json({ error: 'Invalid WhatsApp webhook signature.' });
      return;
    }

    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    let updatedCount = 0;
    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const statuses = Array.isArray(change?.value?.statuses) ? change.value.statuses : [];
        for (const st of statuses) {
          const msgId = typeof st?.id === 'string' ? st.id : '';
          const rawStatus = typeof st?.status === 'string' ? st.status.toLowerCase() : '';
          let mapped: NotificationDeliveryStatus | null = null;
          if (rawStatus === 'sent') mapped = 'sent';
          else if (rawStatus === 'delivered' || rawStatus === 'read') mapped = 'delivered';
          else if (rawStatus === 'failed') mapped = 'failed';
          if (msgId && mapped) {
            const detail =
              Array.isArray(st?.errors) && st.errors[0]?.title
                ? String(st.errors[0].title)
                : `Meta status: ${rawStatus}`;
            if (applyProviderWebhookStatus('whatsapp', msgId, mapped, detail)) {
              updatedCount += 1;
            }
          }
        }
      }
    }
    res.json({ ok: true, updatedCount });
  });

  // Twilio SMS delivery status callback (signature verified)
  app.post('/api/webhooks/twilio', (req: Request, res: Response) => {
    if (!(process.env.TWILIO_AUTH_TOKEN ?? '').trim()) {
      res.status(503).json({ error: 'TWILIO_AUTH_TOKEN is not configured for webhook verification.' });
      return;
    }
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol;
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || '';
    const fullUrl = `${proto}://${host}${req.originalUrl}`;
    const rawParams = (req.body ?? {}) as Record<string, unknown>;
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawParams)) {
      if (typeof v === 'string') params[k] = v;
    }
    const signature = typeof req.headers['x-twilio-signature'] === 'string'
      ? req.headers['x-twilio-signature']
      : undefined;
    if (!verifyTwilioSignature(fullUrl, params, signature)) {
      res.status(401).json({ error: 'Invalid Twilio webhook signature.' });
      return;
    }

    const sid = params.MessageSid || params.SmsSid || '';
    const statusRaw = (params.MessageStatus || params.SmsStatus || '').toLowerCase();
    let mapped: NotificationDeliveryStatus | null = null;
    if (statusRaw === 'delivered') {
      mapped = 'delivered';
    } else if (statusRaw === 'failed' || statusRaw === 'undelivered' || statusRaw === 'canceled') {
      mapped = 'failed';
    } else if (
      statusRaw === 'sent' ||
      statusRaw === 'queued' ||
      statusRaw === 'accepted' ||
      statusRaw === 'sending'
    ) {
      mapped = 'sent';
    }
    const detail =
      params.ErrorMessage ||
      (params.ErrorCode ? `Twilio error ${params.ErrorCode}` : `Twilio status: ${statusRaw}`);
    const updated = sid && mapped ? applyProviderWebhookStatus('sms', sid, mapped, detail) : false;
    res.json({ ok: true, updated });
  });

  // MSG91 India DLT delivery status webhook (secret header verified)
  app.post('/api/webhooks/msg91', (req: Request, res: Response) => {
    if (!(process.env.MSG91_WEBHOOK_SECRET ?? '').trim()) {
      res.status(503).json({ error: 'MSG91_WEBHOOK_SECRET is not configured for webhook verification.' });
      return;
    }
    const provided =
      typeof req.headers['x-webhook-secret'] === 'string' ? req.headers['x-webhook-secret'] : undefined;
    if (!verifyMsg91WebhookSecret(provided)) {
      res.status(401).json({ error: 'Invalid MSG91 webhook secret.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const reports = Array.isArray(body.report)
      ? body.report
      : Array.isArray(body)
      ? body
      : [body];

    let updatedCount = 0;
    for (const item of reports) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const reqId = String(entry.requestId ?? entry.request_id ?? entry.id ?? '').trim();
      const rawStatus = String(entry.status ?? entry.desc ?? '').toLowerCase();
      let mapped: NotificationDeliveryStatus | null = null;
      if (rawStatus.includes('delivered')) {
        mapped = 'delivered';
      } else if (
        rawStatus.includes('fail') ||
        rawStatus.includes('reject') ||
        rawStatus.includes('ndnc') ||
        rawStatus.includes('expired') ||
        rawStatus.includes('undeliver')
      ) {
        mapped = 'failed';
      } else if (rawStatus.includes('sent') || rawStatus.includes('submit')) {
        mapped = 'sent';
      }
      if (reqId && mapped) {
        if (applyProviderWebhookStatus('sms', reqId, mapped, `MSG91 report: ${rawStatus}`)) {
          updatedCount += 1;
        }
      }
    }

    res.json({ ok: true, updatedCount });
  });

  // =========================================================================
  // Real-Time Multi-User & Rescue Team Live GPS + Reverse Geocoding Proxy
  // =========================================================================
  app.get('/api/live-locations', (_req: Request, res: Response) => {
    res.json({
      locations: listLiveLocations(),
      serverTime: new Date().toISOString(),
    });
  });

  app.get('/api/live-locations/stream', (req: Request, res: Response) => {
    const detach = attachSseClient(res);
    req.on('close', detach);
  });

  app.post('/api/live-locations', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isValidClientId(body.clientId)) {
      res.status(400).json({ error: 'Provide a valid clientId.' });
      return;
    }

    const lat = Number(body.latitude);
    const lng = Number(body.longitude);
    const accuracy = Number(body.accuracy);

    if (!isValidLatLngServer(lat, lng)) {
      res.status(400).json({ error: 'Provide valid latitude (-90..90) and longitude (-180..180).' });
      return;
    }
    if (lat === 0 && lng === 0) {
      res.status(400).json({ error: 'Rejected invalid (0, 0) coordinates.' });
      return;
    }
    if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 500_000) {
      res.status(400).json({ error: 'Provide a valid GPS accuracy value in meters.' });
      return;
    }

    const role: LiveLocationRole = body.role === 'rescue_team' ? 'rescue_team' : 'user';
    const displayName = isValidString(body.displayName, 1, 80)
      ? body.displayName.trim()
      : role === 'rescue_team'
      ? 'Rescue Team'
      : 'Field User';
    const teamType = isValidString(body.teamType, 1, 40) ? body.teamType.trim() : undefined;
    const phone = isValidString(body.phone, 5, 32) ? body.phone.trim() : undefined;
    const heading =
      body.heading === null || body.heading === undefined ? null : Number(body.heading);
    const speed = body.speed === null || body.speed === undefined ? null : Number(body.speed);

    let address: StructuredAddress | null = null;
    if (body.address && typeof body.address === 'object') {
      const a = body.address as Record<string, unknown>;
      const srcLat = Number(a.sourceLat ?? lat);
      const srcLng = Number(a.sourceLng ?? lng);
      // Only accept an address whose coordinates actually match this GPS fix (~2 km tolerance)
      if (
        isValidLatLngServer(srcLat, srcLng) &&
        Math.abs(srcLat - lat) < 0.02 &&
        Math.abs(srcLng - lng) < 0.02
      ) {
        address = {
          road: typeof a.road === 'string' ? a.road.trim().slice(0, 120) : '',
          locality: typeof a.locality === 'string' ? a.locality.trim().slice(0, 120) : '',
          city: typeof a.city === 'string' ? a.city.trim().slice(0, 100) : '',
          district: typeof a.district === 'string' ? a.district.trim().slice(0, 100) : '',
          state: typeof a.state === 'string' ? a.state.trim().slice(0, 100) : '',
          country: typeof a.country === 'string' ? a.country.trim().slice(0, 100) : '',
          postcode: typeof a.postcode === 'string' ? a.postcode.trim().slice(0, 20) : undefined,
          shortName:
            typeof a.shortName === 'string'
              ? a.shortName.trim().slice(0, 180)
              : `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          displayName:
            typeof a.displayName === 'string'
              ? a.displayName.trim().slice(0, 320)
              : `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          sourceLat: srcLat,
          sourceLng: srcLng,
        };
      }
    }

    const saved = upsertLiveLocation({
      clientId: body.clientId,
      role,
      displayName,
      teamType,
      phone,
      latitude: lat,
      longitude: lng,
      accuracy,
      heading: Number.isFinite(heading) ? heading : null,
      speed: Number.isFinite(speed) ? speed : null,
      address,
    });

    res.status(200).json({ location: saved });
  });

  app.delete('/api/live-locations/:clientId', (req: Request, res: Response) => {
    const clientId = String(req.params.clientId ?? '');
    if (!isValidClientId(clientId)) {
      res.status(400).json({ error: 'Invalid clientId.' });
      return;
    }
    const removed = removeLiveLocation(clientId);
    res.json({ removed, clientId });
  });

  app.get('/api/geocode/reverse', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lon ?? req.query.lng);
    if (!isValidLatLngServer(lat, lng)) {
      res.status(400).json({ error: 'Provide valid lat and lon query parameters.' });
      return;
    }
    const result = await reverseGeocodeServer(lat, lng);
    if (!result.ok || !result.address) {
      res.status(502).json({ ok: false, error: result.error ?? 'Reverse geocoding unavailable.' });
      return;
    }
    res.json({ ok: true, address: result.address });
  });

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[chrono-rescue] Server listening on http://localhost:${PORT} (supabase: ${
        isSupabaseConfigured() ? 'configured' : 'local_fallback'
      }, gemini: ${isGeminiConfigured() ? 'configured' : 'local_fallback'})`
    );
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `[chrono-rescue] Port ${PORT} is already in use (EADDRINUSE). Another instance of the server is likely running — reuse it or set PORT to a free port.`
      );
      process.exit(1);
    }
    console.error('[chrono-rescue] Server error:', err.message);
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('[chrono-rescue] Failed to start server:', err);
  process.exit(1);
});
