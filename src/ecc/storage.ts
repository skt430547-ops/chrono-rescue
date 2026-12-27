import { BLOCKED_ROADS, DEFAULT_LAYERS, DISASTER_ZONES, INITIAL_ECC_INCIDENTS } from './demoData';
import {
  EccBlockedRoad,
  EccDisasterZone,
  EccIncident,
  EccMapLayersState,
  EccPersona,
  RescueContactEntry,
} from './types';

export const KEY_ECC_INCIDENTS = 'chrono_ecc_incidents_kolkata_v1';
const KEY_LAYERS = 'chrono_ecc_layers_v2';
const KEY_PERSONA = 'chrono_ecc_persona_v1';
const KEY_ZONES = 'chrono_ecc_zones_v1';
const KEY_ROADS = 'chrono_ecc_blocked_roads_v1';
const KEY_RESCUE_CONTACTS = 'chrono_ecc_rescue_contacts_v1';

function isValidCoord(lat: unknown, lng: unknown): boolean {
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

export function loadEccIncidents(): EccIncident[] {
  try {
    const raw = window.localStorage.getItem(KEY_ECC_INCIDENTS);
    if (!raw) return INITIAL_ECC_INCIDENTS;
    const parsed = JSON.parse(raw) as EccIncident[];
    if (!Array.isArray(parsed)) return INITIAL_ECC_INCIDENTS;
    return parsed.map((inc) => {
      const lat = Number(inc?.latitude);
      const lng = Number(inc?.longitude);
      if (isValidCoord(lat, lng)) {
        return { ...inc, latitude: lat, longitude: lng };
      }
      return { ...inc, latitude: 22.5726, longitude: 88.3639 };
    });
  } catch {
    return INITIAL_ECC_INCIDENTS;
  }
}

export function saveEccIncidents(incidents: EccIncident[]) {
  try {
    window.localStorage.setItem(KEY_ECC_INCIDENTS, JSON.stringify(incidents));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadEccLayers(): EccMapLayersState {
  try {
    const raw = window.localStorage.getItem(KEY_LAYERS);
    if (!raw) return DEFAULT_LAYERS;
    return { ...DEFAULT_LAYERS, ...(JSON.parse(raw) as Partial<EccMapLayersState>) };
  } catch {
    return DEFAULT_LAYERS;
  }
}

export function saveEccLayers(layers: EccMapLayersState) {
  try {
    window.localStorage.setItem(KEY_LAYERS, JSON.stringify(layers));
  } catch {
    // Ignore
  }
}

export function loadEccPersona(): EccPersona {
  try {
    const raw = window.localStorage.getItem(KEY_PERSONA);
    if (raw === 'Developer' || raw === 'Administrator' || raw === 'Responder') return raw;
    return 'Administrator';
  } catch {
    return 'Administrator';
  }
}

export function saveEccPersona(persona: EccPersona) {
  try {
    window.localStorage.setItem(KEY_PERSONA, persona);
  } catch {
    // Ignore
  }
}

function sanitizeCoordsList(coords: unknown, minPoints: number): [number, number][] | null {
  if (!Array.isArray(coords) || coords.length < minPoints) return null;
  const clean: [number, number][] = [];
  for (const pt of coords) {
    if (!Array.isArray(pt) || pt.length < 2) return null;
    const lat = Number(pt[0]);
    const lng = Number(pt[1]);
    if (!isValidCoord(lat, lng)) return null;
    clean.push([lat, lng]);
  }
  return clean;
}

export function loadDisasterZones(): EccDisasterZone[] {
  try {
    const raw = window.localStorage.getItem(KEY_ZONES);
    if (!raw) return DISASTER_ZONES;
    const parsed = JSON.parse(raw) as EccDisasterZone[];
    if (!Array.isArray(parsed)) return DISASTER_ZONES;
    const valid = parsed
      .map((z) => {
        const coords = sanitizeCoordsList(z?.coords, 3);
        if (!coords || !z?.id || !z?.name) return null;
        return { ...z, coords };
      })
      .filter((z): z is EccDisasterZone => z !== null);
    return valid;
  } catch {
    return DISASTER_ZONES;
  }
}

export function saveDisasterZones(zones: EccDisasterZone[]) {
  try {
    window.localStorage.setItem(KEY_ZONES, JSON.stringify(zones));
  } catch {
    // Ignore
  }
}

export function loadBlockedRoads(): EccBlockedRoad[] {
  try {
    const raw = window.localStorage.getItem(KEY_ROADS);
    if (!raw) return BLOCKED_ROADS;
    const parsed = JSON.parse(raw) as EccBlockedRoad[];
    if (!Array.isArray(parsed)) return BLOCKED_ROADS;
    const valid = parsed
      .map((r) => {
        const coords = sanitizeCoordsList(r?.coords, 2);
        if (!coords || !r?.id || !r?.name) return null;
        return { ...r, coords };
      })
      .filter((r): r is EccBlockedRoad => r !== null);
    return valid;
  } catch {
    return BLOCKED_ROADS;
  }
}

export function saveBlockedRoads(roads: EccBlockedRoad[]) {
  try {
    window.localStorage.setItem(KEY_ROADS, JSON.stringify(roads));
  } catch {
    // Ignore
  }
}

export function loadCustomRescueContacts(): RescueContactEntry[] {
  try {
    const raw = window.localStorage.getItem(KEY_RESCUE_CONTACTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item): RescueContactEntry | null => {
        const entry = item as Partial<RescueContactEntry>;
        const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
        const phone = typeof entry?.phone === 'string' ? entry.phone.trim() : '';
        const role = typeof entry?.role === 'string' ? entry.role.trim() : 'Field Contact';
        const id = typeof entry?.id === 'string' && entry.id.trim() ? entry.id.trim() : '';
        if (!id || !name || !phone) return null;
        return { id, name, role: role || 'Field Contact', phone, isCustom: true };
      })
      .filter((entry): entry is RescueContactEntry => entry !== null);
  } catch {
    return [];
  }
}

export function saveCustomRescueContacts(contacts: RescueContactEntry[]) {
  try {
    window.localStorage.setItem(KEY_RESCUE_CONTACTS, JSON.stringify(contacts));
  } catch {
    // Ignore
  }
}
