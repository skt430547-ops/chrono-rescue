export type LiveLocationRole = 'user' | 'rescue_team';

export interface StructuredAddress {
  road: string;
  locality: string;
  city: string;
  district: string;
  state: string;
  country: string;
  postcode?: string;
  shortName: string;
  displayName: string;
  sourceLat: number;
  sourceLng: number;
}

export interface PublicLiveLocation {
  clientId: string;
  role: LiveLocationRole;
  displayName: string;
  teamType?: string;
  phone?: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  heading?: number | null;
  speed?: number | null;
  address?: StructuredAddress | null;
  updatedAt: string;
}

export type AccuracyTier = 'high' | 'fair' | 'moderate' | 'poor';

export interface AccuracyAssessment {
  tier: AccuracyTier;
  label: string;
  isPoor: boolean;
  warning?: string;
}

const CLIENT_ID_STORAGE_KEY = 'chrono_rescue_live_client_id';

/** Unique per-tab/per-device identifier so two users/tabs never share or overwrite each other's GPS fix. */
export function getDeviceClientId(): string {
  if (typeof window === 'undefined') return 'server-client';
  try {
    const existing = window.sessionStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing && /^[A-Za-z0-9:_-]{6,80}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `dev-${crypto.randomUUID()}`
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(CLIENT_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

/** Validate real GPS coordinates strictly (rejects NaN, out-of-range, and Null Island 0,0). */
export function validateGpsFix(lat: number, lng: number, accuracy?: number): {
  valid: boolean;
  error?: string;
} {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { valid: false, error: 'GPS returned invalid numeric coordinates.' };
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { valid: false, error: 'GPS coordinates are out of valid Earth bounds.' };
  }
  if (lat === 0 && lng === 0) {
    return { valid: false, error: 'Device returned placeholder (0, 0) coordinates.' };
  }
  if (accuracy !== undefined && (!Number.isFinite(accuracy) || accuracy < 0)) {
    return { valid: false, error: 'GPS returned an invalid accuracy radius.' };
  }
  return { valid: true };
}

/** Classify GPS accuracy honestly so IP/cell fallback fixes (e.g., showing wrong city) are flagged clearly. */
export function assessGpsAccuracy(accuracyMeters: number | undefined): AccuracyAssessment {
  if (accuracyMeters === undefined || !Number.isFinite(accuracyMeters)) {
    return {
      tier: 'moderate',
      label: 'Accuracy Unknown',
      isPoor: true,
      warning: 'Your browser did not report GPS accuracy. Verify the pinned street before submitting SOS.',
    };
  }
  if (accuracyMeters <= 30) {
    return {
      tier: 'high',
      label: `High Accuracy (±${Math.round(accuracyMeters)}m)`,
      isPoor: false,
    };
  }
  if (accuracyMeters <= 120) {
    return {
      tier: 'fair',
      label: `Good Accuracy (±${Math.round(accuracyMeters)}m)`,
      isPoor: false,
    };
  }
  if (accuracyMeters <= 500) {
    return {
      tier: 'moderate',
      label: `Approximate (±${Math.round(accuracyMeters)}m)`,
      isPoor: true,
      warning:
        'Moderate GPS accuracy (likely Wi-Fi/cell positioning). Move outdoors or click the map to fine-tune your exact street.',
    };
  }
  const kmText = accuracyMeters >= 1000 ? `${(accuracyMeters / 1000).toFixed(1)} km` : `${Math.round(accuracyMeters)} m`;
  return {
    tier: 'poor',
    label: `Poor Accuracy (±${kmText})`,
    isPoor: true,
    warning:
      `Very low GPS accuracy (±${kmText}). Your device/ISP may be using IP-based location (which can show a distant city or wrong road instead of your real locality). Switch to a mobile device with GPS enabled or click your exact spot on the map.`,
  };
}

export async function publishLiveLocation(payload: {
  clientId: string;
  role: LiveLocationRole;
  displayName: string;
  teamType?: string;
  phone?: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  heading?: number | null;
  speed?: number | null;
  address?: StructuredAddress | null;
}): Promise<PublicLiveLocation> {
  const res = await fetch('/api/live-locations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Failed to share live GPS (HTTP ${res.status}).`
    );
  }
  return data.location as PublicLiveLocation;
}

export async function withdrawLiveLocation(clientId: string): Promise<void> {
  await fetch(`/api/live-locations/${encodeURIComponent(clientId)}`, {
    method: 'DELETE',
  }).catch(() => undefined);
}

export async function fetchLiveLocations(): Promise<PublicLiveLocation[]> {
  const res = await fetch('/api/live-locations');
  if (!res.ok) return [];
  const data = await res.json().catch(() => ({}));
  return Array.isArray(data?.locations) ? (data.locations as PublicLiveLocation[]) : [];
}

/**
 * Subscribe to real-time live user & rescue-team GPS updates over Server-Sent Events.
 * Automatically reconnects on transient disconnects via native EventSource.
 */
export function subscribeLiveLocations(handlers: {
  onSnapshot: (locations: PublicLiveLocation[]) => void;
  onUpdated: (location: PublicLiveLocation) => void;
  onRemoved: (clientId: string) => void;
  onConnectionChange?: (connected: boolean) => void;
}): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    void fetchLiveLocations().then(handlers.onSnapshot);
    return () => undefined;
  }

  let closed = false;
  const es = new EventSource('/api/live-locations/stream');

  es.onopen = () => {
    if (!closed) handlers.onConnectionChange?.(true);
  };

  es.onerror = () => {
    if (!closed) handlers.onConnectionChange?.(false);
  };

  es.addEventListener('snapshot', (ev) => {
    if (closed) return;
    try {
      const parsed = JSON.parse((ev as MessageEvent).data) as {
        locations?: PublicLiveLocation[];
      };
      if (Array.isArray(parsed.locations)) {
        handlers.onSnapshot(parsed.locations);
      }
    } catch {
      // Ignore malformed SSE frame
    }
  });

  es.addEventListener('location:updated', (ev) => {
    if (closed) return;
    try {
      const parsed = JSON.parse((ev as MessageEvent).data) as {
        location?: PublicLiveLocation;
      };
      if (parsed.location) {
        handlers.onUpdated(parsed.location);
      }
    } catch {
      // Ignore malformed SSE frame
    }
  });

  es.addEventListener('location:removed', (ev) => {
    if (closed) return;
    try {
      const parsed = JSON.parse((ev as MessageEvent).data) as { clientId?: string };
      if (typeof parsed.clientId === 'string') {
        handlers.onRemoved(parsed.clientId);
      }
    } catch {
      // Ignore malformed SSE frame
    }
  });

  return () => {
    closed = true;
    es.close();
  };
}
