export type EccMode = 'normal' | 'disaster' | 'world_cup';

export type EccPersona = 'Developer' | 'Administrator' | 'Responder';

export type EccSeverity = 'critical' | 'high' | 'medium' | 'normal';

export type EccStatus =
  | 'active_call'
  | 'transferring'
  | 'queued'
  | 'dispatched'
  | 'resolved';

export type EccCategory =
  | 'Fire'
  | 'Urban Flood'
  | 'Road Accident'
  | 'Building Fire'
  | 'Medical Emergency'
  | 'Missing Person'
  | 'Waterlogging'
  | 'Power Outage'
  | 'Rescue Request'
  | 'Stolen Property'
  | 'Crowd Surge';

export interface EccHistoryEntry {
  id: string;
  time: string;
  actor: string;
  note: string;
}

export interface EccIncident {
  id: string;
  title: string;
  description: string;
  category: EccCategory;
  mode: EccMode;
  severity: EccSeverity;
  isEmergency: boolean;
  status: EccStatus;
  callStatus: 'Active Call' | 'Transferring To Operator' | 'AI Leading' | 'On Hold' | 'Call Ended';
  aiActive: boolean;
  locationName: string;
  latitude: number;
  longitude: number;
  createdAt: string;
  updatedAt: string;
  callerName: string;
  callerContact?: string;
  affectedPeople?: number;
  assignedOperatorId?: string;
  assignedResponderId?: string;
  callNotes?: string;
  history: EccHistoryEntry[];
  isSimulated: true;
}

export interface EccOperator {
  id: string;
  name: string;
  role: string;
  availability: 'Available' | 'Busy' | 'Offline';
  phone?: string;
  isPrimaryContact?: boolean;
}

export interface EccResponderUnit {
  id: string;
  name: string;
  type: 'Fire' | 'Medical' | 'Flood Rescue' | 'Crowd Control' | 'Utility';
  status: 'Active' | 'En Route' | 'Standby';
  latitude: number;
  longitude: number;
  locationName: string;
  region?: string;
  phone?: string;
  assignedIncidentId?: string;
  isLiveGps?: boolean;
  accuracy?: number;
  updatedAt?: string;
}

export interface EccDisasterZone {
  id: string;
  name: string;
  mode: 'disaster' | 'world_cup';
  coords: [number, number][];
  color: string;
  fill: string;
  isCustom?: boolean;
}

export interface EccBlockedRoad {
  id: string;
  name: string;
  coords: [number, number][];
  isCustom?: boolean;
}

export interface EccLandmark {
  id: string;
  name: string;
  sector: string;
  lat: number;
  lng: number;
}

export interface EccMapLayersState {
  incidents: boolean;
  responders: boolean;
  clusters: boolean;
  heatmap: boolean;
  disasterZones: boolean;
  blockedRoads: boolean;
  eventLayers: boolean;
  routeLines: boolean;
  darkBasemap: boolean;
}

export interface EccTriageResult {
  category: EccCategory;
  severity: EccSeverity;
  riskScore: number; // 0-100
  priorityLevel: string;
  recommendedAction: string;
  missingFields: string[];
  explanation: string;
  source?: 'gemini' | 'local_fallback';
  model?: string;
  isDemoFallback: boolean;
}

export interface RescueContactEntry {
  id: string;
  name: string;
  role: string;
  phone: string;
  isCustom?: boolean;
}
