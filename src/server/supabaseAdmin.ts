import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { EccIncident } from '../ecc/types.ts';

export const INCIDENTS_TABLE = 'ecc_incidents';

export interface SupabaseIncidentRow {
  id: string;
  title: string;
  description: string;
  category: string;
  mode: EccIncident['mode'];
  severity: EccIncident['severity'];
  is_emergency: boolean;
  status: EccIncident['status'];
  call_status: EccIncident['callStatus'];
  ai_active: boolean;
  location_name: string;
  latitude: number;
  longitude: number;
  created_at: string;
  updated_at: string;
  caller_name: string;
  caller_contact: string | null;
  affected_people: number | null;
  assigned_operator_id: string | null;
  call_notes: string | null;
  history: EccIncident['history'];
  is_simulated: boolean;
}

let cachedClient: SupabaseClient | null = null;
let cachedKeyFingerprint = '';

function readEnv(name: string): string {
  return (process.env[name] ?? '').trim();
}

function isPlaceholder(val: string): boolean {
  const upper = val.toUpperCase();
  return !val || upper.startsWith('MY_') || upper.includes('REPLACE_ME') || upper === 'YOUR_KEY';
}

function isValidSupabaseUrl(url: string): boolean {
  if (!url || isPlaceholder(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    // Reject Supabase docs/marketing URLs pasted by mistake instead of <ref>.supabase.co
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

export function isSupabaseConfigured(): boolean {
  const url = readEnv('SUPABASE_URL');
  const serviceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');
  return isValidSupabaseUrl(url) && !isPlaceholder(serviceRoleKey);
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = readEnv('SUPABASE_URL');
  const serviceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY');

  if (!isValidSupabaseUrl(url) || isPlaceholder(serviceRoleKey)) {
    return null;
  }

  // Re-create only if env values change across restarts
  const fingerprint = `${url}:${serviceRoleKey.length}`;
  if (cachedClient && cachedKeyFingerprint === fingerprint) {
    return cachedClient;
  }

  cachedClient = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedKeyFingerprint = fingerprint;
  return cachedClient;
}

export function toRow(inc: EccIncident): SupabaseIncidentRow {
  return {
    id: inc.id,
    title: inc.title,
    description: inc.description,
    category: inc.category,
    mode: inc.mode,
    severity: inc.severity,
    is_emergency: Boolean(inc.isEmergency),
    status: inc.status,
    call_status: inc.callStatus,
    ai_active: Boolean(inc.aiActive),
    location_name: inc.locationName,
    latitude: inc.latitude,
    longitude: inc.longitude,
    created_at: inc.createdAt,
    updated_at: inc.updatedAt,
    caller_name: inc.callerName,
    caller_contact: inc.callerContact ?? null,
    affected_people: typeof inc.affectedPeople === 'number' ? inc.affectedPeople : null,
    assigned_operator_id: inc.assignedOperatorId ?? null,
    call_notes: inc.callNotes ?? null,
    history: Array.isArray(inc.history) ? inc.history : [],
    is_simulated: true,
  };
}

export function fromRow(row: SupabaseIncidentRow): EccIncident {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category as EccIncident['category'],
    mode: row.mode,
    severity: row.severity,
    isEmergency: Boolean(row.is_emergency),
    status: row.status,
    callStatus: row.call_status,
    aiActive: Boolean(row.ai_active),
    locationName: row.location_name,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    callerName: row.caller_name,
    callerContact: row.caller_contact ?? undefined,
    affectedPeople: row.affected_people ?? undefined,
    assignedOperatorId: row.assigned_operator_id ?? undefined,
    callNotes: row.call_notes ?? undefined,
    history: Array.isArray(row.history) ? row.history : [],
    isSimulated: true,
  };
}
