import { Incident, IncidentCategory, IncidentStatus, Severity } from '../types/rescue';
import { DEMO_OPERATORS, DEMO_RESPONDERS } from './demoData';
import { findNearestRescueUnit } from './geoUtils';
import {
  EccCategory,
  EccIncident,
  EccSeverity,
  EccStatus,
} from './types';

export const KOLKATA_ZONES = [
  'All Zones',
  'Central Kolkata',
  'Howrah / Riverfront',
  'Salt Lake / Bidhannagar',
  'South Kolkata',
  'North Kolkata',
  'Behala / South West',
  'New Town / East',
];

export function inferKolkataZone(locationName: string, lat: number, lng: number): string {
  const text = locationName.toLowerCase();
  if (text.includes('kharagpur') || text.includes('iit kgp') || text.includes('hijli') || text.includes('malancha') || text.includes('inda')) {
    return 'Kharagpur / Paschim Medinipur';
  }
  if (text.includes('midnapore') || text.includes('medinipur')) {
    return 'Paschim Medinipur';
  }
  if (text.includes('howrah') || text.includes('strand')) return 'Howrah / Riverfront';
  if (text.includes('salt lake') || text.includes('sector v') || text.includes('stadium') || text.includes('bidhannagar')) {
    return 'Salt Lake / Bidhannagar';
  }
  if (text.includes('new town') || text.includes('rajarhat')) return 'New Town / East';
  if (text.includes('behala') || text.includes('taratala')) return 'Behala / South West';
  if (text.includes('dum dum') || text.includes('shyambazar') || text.includes('north')) return 'North Kolkata';
  if (text.includes('ballygunge') || text.includes('jadavpur') || text.includes('garia') || text.includes('south')) {
    return 'South Kolkata';
  }
  // Only apply Kolkata sector bounds when coordinates are actually inside Greater Kolkata
  if (lat >= 22.42 && lat <= 22.72 && lng >= 88.24 && lng <= 88.52) {
    if (lng >= 88.43) return 'New Town / East';
    if (lng >= 88.395) return 'Salt Lake / Bidhannagar';
    if (lat >= 22.6) return 'North Kolkata';
    if (lat <= 22.52 && lng <= 88.33) return 'Behala / South West';
    if (lat <= 22.535) return 'South Kolkata';
    if (lng <= 88.348 && lat >= 22.575) return 'Howrah / Riverfront';
    return 'Central Kolkata';
  }
  // Kharagpur urban area bounding box (Paschim Medinipur)
  if (lat >= 22.25 && lat <= 22.42 && lng >= 87.22 && lng <= 87.42) {
    return 'Kharagpur / Paschim Medinipur';
  }
  return locationName.split(',').slice(-2, -1)[0]?.trim() || 'Live GPS Location';
}

export function mapEccSeverityToLegacy(sev: EccSeverity): Severity {
  if (sev === 'critical') return 'critical';
  if (sev === 'high') return 'high';
  if (sev === 'medium') return 'moderate';
  return 'low';
}

export function mapLegacySeverityToEcc(sev: Severity): EccSeverity {
  if (sev === 'critical') return 'critical';
  if (sev === 'high') return 'high';
  if (sev === 'moderate') return 'medium';
  return 'normal';
}

export function mapEccStatusToLegacy(status: EccStatus): IncidentStatus {
  if (status === 'resolved') return 'resolved';
  if (status === 'dispatched') return 'dispatched';
  if (status === 'active_call') return 'in_progress';
  if (status === 'transferring') return 'verified';
  return 'reported';
}

export function mapLegacyStatusToEcc(status: IncidentStatus): EccStatus {
  if (status === 'resolved') return 'resolved';
  if (status === 'dispatched') return 'dispatched';
  if (status === 'in_progress') return 'active_call';
  if (status === 'verified') return 'transferring';
  return 'queued';
}

export function mapEccCategoryToLegacy(cat: EccCategory): IncidentCategory {
  if (cat === 'Urban Flood' || cat === 'Waterlogging') return 'Flooding';
  if (cat === 'Building Fire' || cat === 'Fire') return 'Wildfire / Smoke';
  if (cat === 'Medical Emergency' || cat === 'Crowd Surge' || cat === 'Rescue Request') {
    return 'Medical Emergency';
  }
  if (cat === 'Road Accident') return 'Road Blockage';
  if (cat === 'Power Outage') return 'Power Outage';
  if (cat === 'Missing Person') return 'Missing Person';
  return 'Supply Shortage';
}

export function mapLegacyCategoryToEcc(cat: IncidentCategory): EccCategory {
  if (cat === 'Flooding') return 'Urban Flood';
  if (cat === 'Wildfire / Smoke') return 'Building Fire';
  if (cat === 'Medical Emergency') return 'Medical Emergency';
  if (cat === 'Structural Collapse') return 'Rescue Request';
  if (cat === 'Power Outage') return 'Power Outage';
  if (cat === 'Road Blockage') return 'Road Accident';
  if (cat === 'Missing Person') return 'Missing Person';
  return 'Rescue Request';
}

export function eccToLegacyIncident(inc: EccIncident): Incident {
  const operator = DEMO_OPERATORS.find((o) => o.id === inc.assignedOperatorId);
  const responder = DEMO_RESPONDERS.find((r) => r.id === inc.assignedResponderId);
  const assignedLabel = [responder?.name, operator?.name].filter(Boolean).join(' · ') || undefined;

  return {
    id: inc.id,
    title: inc.title,
    description: inc.description,
    category: mapEccCategoryToLegacy(inc.category),
    severity: mapEccSeverityToLegacy(inc.severity),
    status: mapEccStatusToLegacy(inc.status),
    reporterName: inc.callerName,
    reporterContact: inc.callerContact ?? 'Not provided',
    locationName: inc.locationName,
    zone: inferKolkataZone(inc.locationName, inc.latitude, inc.longitude),
    latitude: inc.latitude,
    longitude: inc.longitude,
    reportedAt: inc.createdAt,
    updatedAt: inc.updatedAt,
    affectedPeople: inc.affectedPeople ?? 0,
    assignedTeam: assignedLabel,
    notes: inc.callNotes,
    isDemo: true,
  };
}

export function legacyInputToEccIncident(
  input: Omit<Incident, 'id' | 'reportedAt' | 'updatedAt' | 'isDemo'>,
  id: string
): EccIncident {
  const nowIso = new Date().toISOString();
  const severity = mapLegacySeverityToEcc(input.severity);
  const eccCategory = mapLegacyCategoryToEcc(input.category);
  const nearest = findNearestRescueUnit(input.latitude, input.longitude, DEMO_RESPONDERS);

  return {
    id,
    title: input.title,
    description: input.description,
    category: eccCategory,
    mode: severity === 'critical' || input.category === 'Flooding' ? 'disaster' : 'normal',
    severity,
    isEmergency: severity !== 'normal',
    status: nearest ? 'dispatched' : mapLegacyStatusToEcc(input.status),
    callStatus: 'Active Call',
    aiActive: true,
    locationName: input.locationName,
    latitude: input.latitude,
    longitude: input.longitude,
    createdAt: nowIso,
    updatedAt: nowIso,
    callerName: input.reporterName,
    callerContact: input.reporterContact,
    affectedPeople: input.affectedPeople,
    assignedResponderId: nearest?.unit.id,
    callNotes: input.notes,
    history: [
      {
        id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: nowIso,
        actor: 'Citizen SOS Intake',
        note: `Submitted via Report SOS (${input.locationName || input.zone || 'Live GPS'}).`,
      },
      ...(nearest
        ? [
            {
              id: `h-${Date.now()}-auto`,
              time: nowIso,
              actor: 'Auto-Dispatch',
              note: `Nearest unit assigned: ${nearest.unit.name} (${nearest.km.toFixed(
                1
              )} km · ETA ${nearest.etaMin} min).`,
            },
          ]
        : []),
    ],
    isSimulated: true,
  };
}
