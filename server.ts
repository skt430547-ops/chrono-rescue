import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  fromRow,
  getSupabaseAdmin,
  INCIDENTS_TABLE,
  isSupabaseConfigured,
  toRow,
  type SupabaseIncidentRow,
} from './src/server/supabaseAdmin.ts';
import {
  GEMINI_TRIAGE_MODEL,
  isGeminiConfigured,
  runServerGeminiTriage,
} from './src/server/geminiTriage.ts';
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

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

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
        error: 'GEMINI_API_KEY is not configured on the server. Using local rule-based triage.',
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
      const msg = err instanceof Error ? err.message : 'Upstream error';
      console.error('[gemini-triage] error:', msg);
      res.status(502).json({
        error: 'Gemini triage service is temporarily unavailable. Using local rule-based triage.',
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[chrono-rescue] Server listening on http://localhost:${PORT} (supabase: ${
        isSupabaseConfigured() ? 'configured' : 'local_fallback'
      }, gemini: ${isGeminiConfigured() ? 'configured' : 'local_fallback'})`
    );
  });
}

startServer().catch((err) => {
  console.error('[chrono-rescue] Failed to start server:', err);
  process.exit(1);
});
