import { OPTIONAL_INTEGRATIONS, PRIMARY_RESCUE_CONTACT } from '../config/env';
import { EccIncident, EccResponderUnit } from './types';

export interface RouteResult {
  coords: [number, number][];
  distanceKm: number;
  etaMin: number;
  source: 'osrm' | 'fallback';
}

export interface NearestResponderMatch {
  unit: EccResponderUnit;
  km: number;
  etaMin: number;
}

export function isValidLatLng(lat: unknown, lng: unknown): boolean {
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

/** Haversine great-circle distance in kilometers between two geographic coordinates. */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Estimate emergency travel ETA in minutes given straight-line or road distance in km. */
export function estimateEtaMinutes(km: number, isRoadDistance = false): number {
  if (!Number.isFinite(km) || km <= 0.12) return 0;
  const roadKm = isRoadDistance ? km : km * 1.28;
  // Blend urban vs highway speeds realistically for short vs regional trips
  const avgSpeedKmh = roadKm > 25 ? 52 : roadKm > 8 ? 38 : 28;
  return Math.max(1, Math.round((roadKm / avgSpeedKmh) * 60));
}

/** Format dialable phone number safely for tel:/sms: hrefs. */
export function sanitizePhoneHref(raw: string | undefined): string {
  const digits = (raw ?? PRIMARY_RESCUE_CONTACT.phone).replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (/^\d{10}$/.test(digits)) return `+91${digits}`;
  return digits;
}

/** Display phone neatly with +91 prefix for 10-digit Indian numbers. */
export function formatDisplayPhoneNumber(raw: string | undefined): string {
  const trimmed = (raw ?? PRIMARY_RESCUE_CONTACT.displayPhone).trim();
  if (!trimmed || trimmed.toLowerCase() === 'not set') return 'Not set';
  const digitsOnly = trimmed.replace(/\D/g, '');
  if (digitsOnly.length === 10 && !trimmed.startsWith('+')) {
    return `+91 ${digitsOnly}`;
  }
  return trimmed;
}

/** Match preferred responder unit type to an incident category. */
export function preferredResponderType(
  category: EccIncident['category']
): EccResponderUnit['type'] {
  if (category === 'Building Fire' || category === 'Fire') return 'Fire';
  if (category === 'Urban Flood' || category === 'Waterlogging' || category === 'Rescue Request') {
    return 'Flood Rescue';
  }
  if (category === 'Medical Emergency' || category === 'Road Accident') return 'Medical';
  if (category === 'Crowd Surge' || category === 'Missing Person') return 'Crowd Control';
  return 'Utility';
}

/** Pure Haversine nearest-unit lookup for any coordinates worldwide. */
export function findNearestRescueUnit(
  lat: number,
  lng: number,
  responders: EccResponderUnit[]
): NearestResponderMatch | null {
  if (!isValidLatLng(lat, lng) || responders.length === 0) return null;

  let best: NearestResponderMatch | null = null;
  for (const unit of responders) {
    if (!isValidLatLng(unit.latitude, unit.longitude)) continue;
    const km = distanceKm(unit.latitude, unit.longitude, lat, lng);
    if (!best || km < best.km) {
      best = {
        unit,
        km,
        etaMin: estimateEtaMinutes(km, false),
      };
    }
  }
  return best;
}

/** Find the best responder unit for an incident (manual assignment or true Haversine nearest). */
export function resolveResponderForIncident(
  incident: Pick<EccIncident, 'latitude' | 'longitude' | 'assignedResponderId'>,
  responders: EccResponderUnit[]
): NearestResponderMatch | null {
  if (responders.length === 0 || !isValidLatLng(incident.latitude, incident.longitude)) {
    return null;
  }

  if (incident.assignedResponderId) {
    const exact = responders.find((r) => r.id === incident.assignedResponderId);
    if (exact && isValidLatLng(exact.latitude, exact.longitude)) {
      const km = distanceKm(exact.latitude, exact.longitude, incident.latitude, incident.longitude);
      return { unit: exact, km, etaMin: estimateEtaMinutes(km, false) };
    }
  }

  return findNearestRescueUnit(incident.latitude, incident.longitude, responders);
}

export interface ReverseGeocodeResult {
  displayName: string;
  shortName: string;
  ok: boolean;
  road: string;
  locality: string;
  city: string;
  district: string;
  state: string;
  country: string;
  postcode?: string;
  sourceLat: number;
  sourceLng: number;
}

function formatFallbackGeocode(lat: number, lng: number): ReverseGeocodeResult {
  const fallback = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  return {
    displayName: fallback,
    shortName: fallback,
    ok: false,
    road: '',
    locality: '',
    city: '',
    district: '',
    state: '',
    country: '',
    sourceLat: lat,
    sourceLng: lng,
  };
}

/**
 * Reverse-geocode any lat/lng worldwide via our Express proxy (/api/geocode/reverse)
 * at zoom=18 & addressdetails=1, with a safe direct Nominatim fallback.
 * Returns structured road, locality, city, district, state, and country bound to exact source coordinates.
 */
export async function reverseGeocodeNominatim(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<ReverseGeocodeResult> {
  if (!isValidLatLng(lat, lng)) {
    return formatFallbackGeocode(0, 0);
  }

  const safeLat = Number(lat.toFixed(6));
  const safeLng = Number(lng.toFixed(6));
  const fallback = formatFallbackGeocode(safeLat, safeLng);

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8500);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener('abort', forwardAbort);

  const parseRawAddress = (
    displayRaw: string | undefined,
    addr: Record<string, string | undefined> | undefined
  ): ReverseGeocodeResult => {
    const a = addr ?? {};
    const road = (a.road || a.pedestrian || a.footway || a.path || '').trim();
    const locality = (
      a.neighbourhood ||
      a.suburb ||
      a.quarter ||
      a.hamlet ||
      a.residential ||
      a.amenity ||
      a.building ||
      ''
    ).trim();
    const city = (
      a.city ||
      a.town ||
      a.village ||
      a.municipality ||
      a.city_district ||
      ''
    ).trim();
    const district = (a.state_district || a.county || a.district || '').trim();
    const state = (a.state || a.region || '').trim();
    const country = (a.country || '').trim();
    const postcode = (a.postcode || '').trim() || undefined;

    const parts = Array.from(
      new Set(
        [
          road || locality,
          locality && road && locality !== road ? locality : '',
          city || district,
          state,
        ].filter((p): p is string => Boolean(p && p.trim()))
      )
    );

    const displayName = (displayRaw || parts.join(', ')).trim() || fallback.displayName;
    const shortName =
      parts.length > 0
        ? parts.slice(0, 3).join(', ')
        : displayRaw
        ? displayRaw.split(',').slice(0, 3).join(',').trim()
        : fallback.shortName;

    return {
      displayName,
      shortName,
      ok: true,
      road,
      locality,
      city,
      district,
      state,
      country,
      postcode,
      sourceLat: safeLat,
      sourceLng: safeLng,
    };
  };

  try {
    // 1. Prefer backend proxy (sends compliant User-Agent, zoom=18, caches duplicate fixes)
    try {
      const proxyRes = await fetch(
        `/api/geocode/reverse?lat=${encodeURIComponent(String(safeLat))}&lon=${encodeURIComponent(
          String(safeLng)
        )}`,
        { signal: controller.signal, headers: { Accept: 'application/json' } }
      );
      if (proxyRes.ok) {
        const proxyJson = (await proxyRes.json()) as {
          ok?: boolean;
          address?: Partial<ReverseGeocodeResult>;
        };
        if (proxyJson.ok && proxyJson.address) {
          const a = proxyJson.address;
          return {
            displayName: a.displayName || fallback.displayName,
            shortName: a.shortName || fallback.shortName,
            ok: true,
            road: a.road || '',
            locality: a.locality || '',
            city: a.city || '',
            district: a.district || '',
            state: a.state || '',
            country: a.country || '',
            postcode: a.postcode,
            sourceLat: safeLat,
            sourceLng: safeLng,
          };
        }
      }
    } catch {
      if (controller.signal.aborted) return fallback;
    }

    // 2. Direct Nominatim fallback with zoom=18 & addressdetails=1
    const base = OPTIONAL_INTEGRATIONS.geocoding.url || 'https://nominatim.openstreetmap.org/reverse';
    const sep = base.includes('?') ? '&' : '?';
    const url = `${base}${sep}format=jsonv2&lat=${encodeURIComponent(
      String(safeLat)
    )}&lon=${encodeURIComponent(String(safeLng))}&zoom=18&addressdetails=1`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };

    return parseRawAddress(data.display_name, data.address);
  } catch {
    return fallback;
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

export interface PlaceSearchResult {
  id: string;
  name: string;
  subtitle: string;
  displayName: string;
  lat: number;
  lng: number;
  boundingBox?: [number, number, number, number]; // [south, north, west, east]
  placeType: string;
}

/**
 * Forward-geocode countries, cities, villages, roads, and landmarks worldwide via Nominatim.
 */
export async function searchPlacesNominatim(
  query: string,
  signal?: AbortSignal
): Promise<{ results: PlaceSearchResult[]; ok: boolean }> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return { results: [], ok: true };

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 7500);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener('abort', forwardAbort);

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&q=${encodeURIComponent(
      trimmed
    )}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { results: [], ok: false };

    const raw = (await res.json()) as Array<{
      place_id?: number | string;
      lat?: string;
      lon?: string;
      display_name?: string;
      name?: string;
      type?: string;
      class?: string;
      boundingbox?: [string, string, string, string];
      address?: {
        country?: string;
        state?: string;
        city?: string;
        town?: string;
        village?: string;
      };
    }>;

    const results: PlaceSearchResult[] = [];
    for (const item of raw) {
      const lat = Number(item.lat);
      const lng = Number(item.lon);
      if (!isValidLatLng(lat, lng)) continue;
      const displayName = item.display_name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      const parts = displayName.split(',').map((p) => p.trim()).filter(Boolean);
      const primary = (item.name && item.name.trim()) || parts[0] || displayName;
      const subtitle =
        parts.slice(1, 4).join(', ') ||
        item.address?.country ||
        item.address?.state ||
        'Global';
      const bb = item.boundingbox;
      const boundingBox =
        Array.isArray(bb) && bb.length === 4 && bb.every((v) => Number.isFinite(Number(v)))
          ? ([Number(bb[0]), Number(bb[1]), Number(bb[2]), Number(bb[3])] as [
              number,
              number,
              number,
              number,
            ])
          : undefined;

      results.push({
        id: String(item.place_id ?? `${lat},${lng}`),
        name: primary,
        subtitle,
        displayName,
        lat,
        lng,
        boundingBox,
        placeType: item.type || item.class || 'place',
      });
    }

    return { results, ok: true };
  } catch {
    return { results: [], ok: false };
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

/**
 * Fetch live road route polyline from OSRM (`/{lon1},{lat1};{lon2},{lat2}?overview=full&geometries=geojson`).
 * Falls back gracefully to a straight-line dashed route if OSRM fails or times out.
 */
export async function fetchOsrmRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): Promise<RouteResult> {
  const straightKm = distanceKm(fromLat, fromLng, toLat, toLng);
  const fallback: RouteResult = {
    coords: [
      [fromLat, fromLng],
      [toLat, toLng],
    ],
    distanceKm: straightKm,
    etaMin: estimateEtaMinutes(straightKm, false),
    source: 'fallback',
  };

  if (!isValidLatLng(fromLat, fromLng) || !isValidLatLng(toLat, toLng) || straightKm < 0.05) {
    return fallback;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6500);

  try {
    const base = OPTIONAL_INTEGRATIONS.routing.url || 'https://router.project-osrm.org/route/v1/driving';
    const url = `${base}/${fromLng.toFixed(5)},${fromLat.toFixed(5)};${toLng.toFixed(
      5
    )},${toLat.toFixed(5)}?overview=full&geometries=geojson`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return fallback;

    const json = (await res.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { type?: string; coordinates?: [number, number][] };
      }>;
    };

    const route = json.routes?.[0];
    const rawCoords = route?.geometry?.coordinates;
    if (!route || json.code !== 'Ok' || !Array.isArray(rawCoords) || rawCoords.length < 2) {
      return fallback;
    }

    const latLngCoords: [number, number][] = rawCoords
      .filter((pt) => Array.isArray(pt) && pt.length >= 2 && isValidLatLng(pt[1], pt[0]))
      .map((pt) => [pt[1], pt[0]]);

    if (latLngCoords.length < 2) return fallback;

    const roadKm =
      typeof route.distance === 'number' && route.distance > 0
        ? route.distance / 1000
        : straightKm * 1.28;
    const durationMin =
      typeof route.duration === 'number' && route.duration > 0
        ? Math.max(1, Math.round(route.duration / 60))
        : estimateEtaMinutes(roadKm, true);

    return {
      coords: latLngCoords,
      distanceKm: roadKm,
      etaMin: durationMin,
      source: 'osrm',
    };
  } catch {
    return fallback;
  } finally {
    window.clearTimeout(timeout);
  }
}
