export interface RescueContactConfig {
  name: string;
  role: string;
  phone: string;
  displayPhone: string;
  telHref: string;
}

const DEFAULT_OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAULT_CARTO_LIGHT_TILE_URL =
  'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';
const DEFAULT_CARTO_DARK_TILE_URL =
  'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const DEFAULT_OSRM_ROUTING_URL = 'https://router.project-osrm.org/route/v1/driving';
const DEFAULT_NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';

function cleanEnvValue(value: string | undefined): string {
  return (value ?? '').trim();
}

function isValidHttpUrlTemplate(url: string): boolean {
  if (!url) return false;
  return url.startsWith('https://') || url.startsWith('http://') || url.startsWith('/');
}

function isPlaceholderKey(value: string): boolean {
  const upper = value.toUpperCase();
  return !value || upper.startsWith('MY_') || upper.includes('REPLACE_ME') || upper === 'YOUR_KEY';
}

function appendApiKey(baseUrl: string, apiKey: string): string {
  if (!apiKey || baseUrl.includes('api_key=') || baseUrl.includes('apikey=')) {
    return baseUrl;
  }
  const sep = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${sep}api_key=${encodeURIComponent(apiKey)}`;
}

const contactName = cleanEnvValue(import.meta.env.VITE_RESCUE_CONTACT_NAME) || 'Dispatch Coordinator';
const rawPhone = cleanEnvValue(import.meta.env.VITE_RESCUE_CONTACT_PHONE);
const sanitizedDigits = rawPhone.replace(/[^\d+]/g, '');

export const PRIMARY_RESCUE_CONTACT: RescueContactConfig = {
  name: contactName,
  role: 'Primary Rescue Contact',
  phone: sanitizedDigits,
  displayPhone: rawPhone || 'Not set',
  telHref: sanitizedDigits ? `tel:${sanitizedDigits}` : '',
};

const envOsmUrl = cleanEnvValue(import.meta.env.VITE_OSM_TILE_URL);
const envCartoUrl = cleanEnvValue(import.meta.env.VITE_CARTO_TILE_URL);
const envCartoKey = cleanEnvValue(import.meta.env.VITE_CARTO_API_KEY);
const validCartoKey = isPlaceholderKey(envCartoKey) ? '' : envCartoKey;

const osmTileUrl = isValidHttpUrlTemplate(envOsmUrl) ? envOsmUrl : DEFAULT_OSM_TILE_URL;

// Determine light & dark CARTO tile URLs safely regardless of whether VITE_CARTO_TILE_URL specifies light_all or dark_all
const rawCartoBase = isValidHttpUrlTemplate(envCartoUrl)
  ? envCartoUrl
  : DEFAULT_CARTO_LIGHT_TILE_URL;
const derivedLightBase = rawCartoBase.includes('/dark_all/')
  ? rawCartoBase.replace('/dark_all/', '/light_all/')
  : rawCartoBase;
const derivedDarkBase = rawCartoBase.includes('/light_all/')
  ? rawCartoBase.replace('/light_all/', '/dark_all/')
  : isValidHttpUrlTemplate(envCartoUrl) && envCartoUrl.includes('/dark_all/')
  ? envCartoUrl
  : DEFAULT_CARTO_DARK_TILE_URL;

const isPublicCartoBasemap = (url: string) => url.includes('basemaps.cartocdn.com');
const shouldAppendCartoKey = Boolean(validCartoKey) && !isPublicCartoBasemap(derivedLightBase);

const lightTileUrl = shouldAppendCartoKey
  ? appendApiKey(derivedLightBase, validCartoKey)
  : derivedLightBase;
const darkTileUrl = shouldAppendCartoKey
  ? appendApiKey(derivedDarkBase, validCartoKey)
  : derivedDarkBase;

const requestedStyle = cleanEnvValue(import.meta.env.VITE_MAP_DEFAULT_STYLE).toLowerCase();
const defaultStyle: 'light' | 'dark' = requestedStyle === 'dark' ? 'dark' : 'light';

export interface TileLayerConfig {
  url: string;
  attribution: string;
  maxZoom: number;
  providerLabel: string;
  isLight: boolean;
}

export const MAP_CONFIG = {
  // Neutral worldwide default view (no fixed city lock or maxBounds)
  worldCenter: [20, 0] as [number, number],
  worldZoom: 2,
  // Kept only for legacy compatibility where existing preset data is referenced
  kolkataCenter: [22.5726, 88.3639] as [number, number],
  defaultZoom: 12,
  defaultStyle,
  osmTileUrl,
  lightTileUrl: osmTileUrl,
  darkTileUrl: osmTileUrl,
  hasCartoApiKey: false,
  hasCustomCartoUrl: isValidHttpUrlTemplate(envCartoUrl),
  hasCustomOsmUrl: isValidHttpUrlTemplate(envOsmUrl),
  /** Primary global tile config: verified zero-key OpenStreetMap tiles (styled Light or Dark). */
  getTileLayerConfig(useDark: boolean): TileLayerConfig {
    return {
      url: osmTileUrl,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19,
      providerLabel: useDark ? 'OpenStreetMap Dark (Global)' : 'OpenStreetMap Light (Global)',
      isLight: !useDark,
    };
  },
  /** Automatic fallback tile config using OpenStreetMap standard global tiles. */
  getOsmFallbackConfig(): TileLayerConfig {
    return {
      url: DEFAULT_OSM_TILE_URL,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 19,
      providerLabel: 'OpenStreetMap Global',
      isLight: true,
    };
  },
};

const envGeocodingUrl = cleanEnvValue(import.meta.env.VITE_GEOCODING_API_URL);
const envGeocodingKey = cleanEnvValue(import.meta.env.VITE_GEOCODING_API_KEY);
const envRoutingUrl = cleanEnvValue(import.meta.env.VITE_ROUTING_API_URL);
const envAiEndpoint = cleanEnvValue(import.meta.env.VITE_AI_TRIAGE_ENDPOINT);

export const OPTIONAL_INTEGRATIONS = {
  geocoding: {
    configured: true,
    hasCustomKey: isValidHttpUrlTemplate(envGeocodingUrl) && !isPlaceholderKey(envGeocodingKey),
    url: isValidHttpUrlTemplate(envGeocodingUrl) ? envGeocodingUrl : DEFAULT_NOMINATIM_REVERSE_URL,
  },
  routing: {
    configured: true,
    hasCustomUrl: isValidHttpUrlTemplate(envRoutingUrl),
    url: (isValidHttpUrlTemplate(envRoutingUrl) ? envRoutingUrl : DEFAULT_OSRM_ROUTING_URL).replace(
      /\/+$/,
      ''
    ),
  },
  aiProxy: {
    configured: isValidHttpUrlTemplate(envAiEndpoint),
    endpoint: isValidHttpUrlTemplate(envAiEndpoint) ? envAiEndpoint : '',
  },
};

export interface IntegrationStatusItem {
  id: string;
  label: string;
  status: 'Active' | 'Zero-Key Fallback' | 'Local Engine' | 'Not Configured';
  detail: string;
}

export function getIntegrationStatuses(): IntegrationStatusItem[] {
  return [
    {
      id: 'map-light',
      label: 'CARTO Light Basemap',
      status: 'Active',
      detail: 'Default CARTO light_all tiles with automatic OpenStreetMap fallback on error.',
    },
    {
      id: 'map-osm',
      label: 'OSM Tile Fallback',
      status: 'Active',
      detail: `Automatic fallback ready at ${MAP_CONFIG.osmTileUrl}.`,
    },
    {
      id: 'geocoding',
      label: 'Nominatim Reverse GPS',
      status: 'Active',
      detail: 'Live browser GPS with Nominatim address reverse-geocoding (zero keys).',
    },
    {
      id: 'routing',
      label: 'OSRM Road Routing',
      status: OPTIONAL_INTEGRATIONS.routing.hasCustomUrl ? 'Active' : 'Zero-Key Fallback',
      detail: OPTIONAL_INTEGRATIONS.routing.hasCustomUrl
        ? 'Custom VITE_ROUTING_API_URL endpoint active for live road routes.'
        : 'Using public OSRM driving API with straight-line dashed fallback.',
    },
    {
      id: 'ai',
      label: 'AI Triage Engine',
      status: OPTIONAL_INTEGRATIONS.aiProxy.configured ? 'Active' : 'Local Engine',
      detail: OPTIONAL_INTEGRATIONS.aiProxy.configured
        ? 'Server-side AI triage proxy configured via VITE_AI_TRIAGE_ENDPOINT.'
        : 'Running deterministic local rule-based triage (zero keys required).',
    },
  ];
}
