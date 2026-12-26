import { DEFAULT_LAYERS, INITIAL_ECC_INCIDENTS } from './demoData';
import { EccIncident, EccMapLayersState, EccPersona } from './types';

const KEY_INCIDENTS = 'chrono_ecc_incidents_kolkata_v1';
const KEY_LAYERS = 'chrono_ecc_layers_v1';
const KEY_PERSONA = 'chrono_ecc_persona_v1';

export function loadEccIncidents(): EccIncident[] {
  try {
    const raw = window.localStorage.getItem(KEY_INCIDENTS);
    if (!raw) return INITIAL_ECC_INCIDENTS;
    const parsed = JSON.parse(raw) as EccIncident[];
    return Array.isArray(parsed) ? parsed : INITIAL_ECC_INCIDENTS;
  } catch {
    return INITIAL_ECC_INCIDENTS;
  }
}

export function saveEccIncidents(incidents: EccIncident[]) {
  try {
    window.localStorage.setItem(KEY_INCIDENTS, JSON.stringify(incidents));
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
    return 'Developer';
  } catch {
    return 'Developer';
  }
}

export function saveEccPersona(persona: EccPersona) {
  try {
    window.localStorage.setItem(KEY_PERSONA, persona);
  } catch {
    // Ignore
  }
}
