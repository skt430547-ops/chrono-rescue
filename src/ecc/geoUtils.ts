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

/**
 * Reverse-geocode any lat/lng worldwide via Nominatim (OpenStreetMap).
 * Falls back cleanly to formatted coordinates on error or timeout.
 */
export async function reverseGeocodeNominatim(
  lat: number,
  lng: number
): Promise<{ displayName: string; shortName: string; ok: boolean }> {
  const fallback = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  if (!isValidLatLng(lat, lng)) {
    return { displayName: fallback, shortName: fallback, ok: false };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 7000);

  try {
    const base = OPTIONAL_INTEGRATIONS.geocoding.url || 'https://nominatim.openstreetmap.org/reverse';
    const sep = base.includes('?') ? '&' : '?';
    const url = `${base}${sep}format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(
      lng
    )}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { displayName: fallback, shortName: fallback, ok: false };
    }
    const data = (await res.json()) as {
      display_name?: string;
      address?: {
        road?: string;
        neighbourhood?: string;
        suburb?: string;
        city?: string;
        town?: string;
        village?: string;
        state_district?: string;
        state?: string;
      };
    };

    const addr = data.address;
    const parts = [
      addr?.road || addr?.neighbourhood || addr?.suburb,
      addr?.city || addr?.town || addr?.village || addr?.state_district,
      addr?.state,
    ].filter((p): p is string => Boolean(p && p.trim()));

    const shortName =
      parts.length > 0
        ? parts.slice(0, 2).join(', ')
        : data.display_name
        ? data.display_name.split(',').slice(0, 2).join(',').trim()
        : fallback;

    return {
      displayName: data.display_name || shortName,
      shortName,
      ok: true,
    };
  } catch {
    return { displayName: fallback, shortName: fallback, ok: false };
  } finally {
    window.clearTimeout(timeout);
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
