/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_RESCUE_CONTACT_NAME?: string;
  readonly VITE_RESCUE_CONTACT_PHONE?: string;
  readonly VITE_MAP_DEFAULT_STYLE?: string;
  readonly VITE_OSM_TILE_URL?: string;
  readonly VITE_CARTO_TILE_URL?: string;
  readonly VITE_CARTO_API_KEY?: string;
  readonly VITE_GEOCODING_API_URL?: string;
  readonly VITE_GEOCODING_API_KEY?: string;
  readonly VITE_ROUTING_API_URL?: string;
  readonly VITE_ROUTING_API_KEY?: string;
  readonly VITE_AI_TRIAGE_ENDPOINT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
