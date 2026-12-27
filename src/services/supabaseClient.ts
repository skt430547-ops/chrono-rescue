import { EccIncident } from '../ecc/types';

export interface SupabaseStatusResponse {
  configured: boolean;
  table: string;
  mode: 'supabase' | 'local_fallback';
}

const DEFAULT_OFFLINE_STATUS: SupabaseStatusResponse = {
  configured: false,
  table: 'ecc_incidents',
  mode: 'local_fallback',
};

export async function fetchSupabaseStatus(): Promise<SupabaseStatusResponse> {
  try {
    const res = await fetch('/api/supabase/status', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return DEFAULT_OFFLINE_STATUS;
    return (await res.json()) as SupabaseStatusResponse;
  } catch {
    return DEFAULT_OFFLINE_STATUS;
  }
}

export async function fetchSupabaseIncidents(): Promise<EccIncident[] | null> {
  try {
    const res = await fetch('/api/incidents', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { incidents?: EccIncident[] };
    return Array.isArray(data.incidents) ? data.incidents : null;
  } catch {
    return null;
  }
}

export async function syncIncidentsToSupabase(
  incidents: EccIncident[],
  replaceAll = false
): Promise<{ ok: boolean; synced: number; error?: string }> {
  try {
    const res = await fetch('/api/incidents/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ incidents, replaceAll }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      return { ok: false, synced: 0, error: errBody.error ?? 'Sync failed.' };
    }
    const data = (await res.json()) as { synced?: number };
    return { ok: true, synced: data.synced ?? 0 };
  } catch {
    return { ok: false, synced: 0, error: 'Backend server unreachable.' };
  }
}

export async function upsertSupabaseIncident(incident: EccIncident): Promise<boolean> {
  try {
    const res = await fetch('/api/incidents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(incident),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function patchSupabaseIncident(
  id: string,
  patch: Partial<
    Pick<
      EccIncident,
      'status' | 'callStatus' | 'assignedOperatorId' | 'assignedResponderId' | 'callNotes' | 'history'
    >
  >
): Promise<boolean> {
  try {
    const res = await fetch(`/api/incidents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteSupabaseIncident(id: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/incidents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}
