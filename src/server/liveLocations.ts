import type { Response } from 'express';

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

export interface LiveLocationEntry {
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
  sharingEnabled: boolean;
  updatedAt: string;
  expiresAt: number;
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

const LOCATION_TTL_MS = 5 * 60 * 1000; // 5 minutes without update => auto-expire
const MAX_ACTIVE_LOCATIONS = 250;
const GEOCODE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_GEOCODE_CACHE = 400;

const activeLocations = new Map<string, LiveLocationEntry>();
const sseClients = new Set<Response>();
const reverseGeocodeCache = new Map<string, { data: StructuredAddress; expiresAt: number }>();

export function isValidLatLngServer(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function isValidClientId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9:_-]{6,80}$/.test(value.trim());
}

function toPublicLocation(entry: LiveLocationEntry): PublicLiveLocation {
  const { expiresAt: _expiresAt, sharingEnabled: _sharing, ...pub } = entry;
  return pub;
}

export function pruneExpiredLocations(): PublicLiveLocation[] {
  const now = Date.now();
  const removed: PublicLiveLocation[] = [];
  for (const [id, entry] of activeLocations.entries()) {
    if (entry.expiresAt <= now) {
      activeLocations.delete(id);
      removed.push(toPublicLocation(entry));
    }
  }
  return removed;
}

// Periodically expire stale devices so offline users/teams don't linger forever
setInterval(() => {
  const removed = pruneExpiredLocations();
  for (const item of removed) {
    broadcastSseEvent('location:removed', { clientId: item.clientId });
  }
}, 30_000).unref();

export function listLiveLocations(): PublicLiveLocation[] {
  pruneExpiredLocations();
  return Array.from(activeLocations.values())
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map(toPublicLocation);
}

function sendSseRaw(res: Response, event: string, data: unknown): void {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    sseClients.delete(res);
  }
}

export function broadcastSseEvent(event: string, data: unknown): void {
  for (const client of Array.from(sseClients)) {
    sendSseRaw(client, event, data);
  }
}

export function attachSseClient(res: Response): () => void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  sseClients.add(res);
  sendSseRaw(res, 'snapshot', {
    locations: listLiveLocations(),
    serverTime: new Date().toISOString(),
  });

  const keepAlive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepAlive);
      sseClients.delete(res);
    }
  }, 20_000);

  return () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  };
}

export function upsertLiveLocation(input: {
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
}): PublicLiveLocation {
  pruneExpiredLocations();

  const now = Date.now();
  const entry: LiveLocationEntry = {
    clientId: input.clientId.trim(),
    role: input.role,
    displayName: input.displayName.trim().slice(0, 80),
    teamType: input.teamType?.trim().slice(0, 40) || undefined,
    phone: input.phone?.trim().slice(0, 32) || undefined,
    latitude: Number(input.latitude.toFixed(6)),
    longitude: Number(input.longitude.toFixed(6)),
    accuracy: Math.max(0, Math.round(input.accuracy)),
    heading:
      typeof input.heading === 'number' && Number.isFinite(input.heading) ? input.heading : null,
    speed: typeof input.speed === 'number' && Number.isFinite(input.speed) ? input.speed : null,
    address: input.address ?? null,
    sharingEnabled: true,
    updatedAt: new Date(now).toISOString(),
    expiresAt: now + LOCATION_TTL_MS,
  };

  activeLocations.set(entry.clientId, entry);

  if (activeLocations.size > MAX_ACTIVE_LOCATIONS) {
    const oldestKey = activeLocations.keys().next().value;
    if (oldestKey) {
      activeLocations.delete(oldestKey);
      broadcastSseEvent('location:removed', { clientId: oldestKey });
    }
  }

  const pub = toPublicLocation(entry);
  broadcastSseEvent('location:updated', { location: pub });
  return pub;
}

export function removeLiveLocation(clientId: string): boolean {
  const cleanId = clientId.trim();
  const existed = activeLocations.delete(cleanId);
  if (existed) {
    broadcastSseEvent('location:removed', { clientId: cleanId });
  }
  return existed;
}

export async function reverseGeocodeServer(
  lat: number,
  lng: number
): Promise<{ ok: boolean; address: StructuredAddress | null; error?: string }> {
  const safeLat = Number(lat.toFixed(6));
  const safeLng = Number(lng.toFixed(6));
  const cacheKey = `${safeLat.toFixed(4)},${safeLng.toFixed(4)}`;

  const cached = reverseGeocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      ok: true,
      address: {
        ...cached.data,
        sourceLat: safeLat,
        sourceLng: safeLng,
      },
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const envBase = (process.env.VITE_GEOCODING_API_URL ?? '').trim();
    const baseUrl =
      envBase && /^https?:\/\//i.test(envBase)
        ? envBase
        : 'https://nominatim.openstreetmap.org/reverse';
    const sep = baseUrl.includes('?') ? '&' : '?';
    const url = `${baseUrl}${sep}format=jsonv2&lat=${encodeURIComponent(
      String(safeLat)
    )}&lon=${encodeURIComponent(String(safeLng))}&zoom=18&addressdetails=1`;

    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'ChronoRescue/1.0 (Emergency Response Dispatch)',
        'Accept-Language': 'en',
      },
    });
    clearTimeout(timer);

    if (!response.ok) {
      return {
        ok: false,
        address: null,
        error: `Geocoding service returned HTTP ${response.status}.`,
      };
    }

    const json = (await response.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };

    const addr = json.address ?? {};
    const road = (addr.road || addr.pedestrian || addr.footway || addr.path || '').trim();
    const locality = (
      addr.neighbourhood ||
      addr.suburb ||
      addr.quarter ||
      addr.hamlet ||
      addr.residential ||
      addr.amenity ||
      addr.building ||
      ''
    ).trim();
    const city = (
      addr.city ||
      addr.town ||
      addr.village ||
      addr.municipality ||
      addr.city_district ||
      ''
    ).trim();
    const district = (addr.state_district || addr.county || addr.district || '').trim();
    const state = (addr.state || addr.region || '').trim();
    const country = (addr.country || '').trim();
    const postcode = (addr.postcode || '').trim() || undefined;

    const shortParts = [
      road || locality,
      locality && road && locality !== road ? locality : '',
      city || district,
      state,
    ].filter(Boolean);

    const uniqueShortParts = Array.from(new Set(shortParts));
    const displayName = (json.display_name || uniqueShortParts.join(', ')).trim();
    const shortName =
      uniqueShortParts.length > 0
        ? uniqueShortParts.slice(0, 3).join(', ')
        : displayName
        ? displayName.split(',').slice(0, 3).join(',').trim()
        : `${safeLat.toFixed(5)}, ${safeLng.toFixed(5)}`;

    const structured: StructuredAddress = {
      road,
      locality,
      city,
      district,
      state,
      country,
      postcode,
      shortName,
      displayName: displayName || shortName,
      sourceLat: safeLat,
      sourceLng: safeLng,
    };

    reverseGeocodeCache.set(cacheKey, {
      data: structured,
      expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS,
    });
    if (reverseGeocodeCache.size > MAX_GEOCODE_CACHE) {
      const oldest = reverseGeocodeCache.keys().next().value;
      if (oldest) reverseGeocodeCache.delete(oldest);
    }

    return { ok: true, address: structured };
  } catch (err) {
    clearTimeout(timer);
    const reason = err instanceof Error ? err.message : String(err);
    const causeMsg =
      err instanceof Error && 'cause' in err && err.cause instanceof Error
        ? err.cause.message
        : '';
    console.warn('[geocode/reverse] failed:', reason, causeMsg);
    return {
      ok: false,
      address: null,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Reverse geocoding timed out.'
          : 'Unable to reach reverse geocoding service.',
    };
  }
}
