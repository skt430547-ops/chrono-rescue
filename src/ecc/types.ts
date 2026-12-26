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
  callNotes?: string;
  history: EccHistoryEntry[];
  isSimulated: true;
}

export interface EccOperator {
  id: string;
  name: string;
  role: string;
  availability: 'Available' | 'Busy' | 'Offline';
}

export interface EccResponderUnit {
  id: string;
  name: string;
  type: 'Fire' | 'Medical' | 'Flood Rescue' | 'Crowd Control' | 'Utility';
  status: 'Active' | 'En Route' | 'Standby';
  latitude: number;
  longitude: number;
  locationName: string;
}

export interface EccMapLayersState {
  incidents: boolean;
  responders: boolean;
  clusters: boolean;
  heatmap: boolean;
  disasterZones: boolean;
  blockedRoads: boolean;
  eventLayers: boolean;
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
  isDemoFallback: true;
}
