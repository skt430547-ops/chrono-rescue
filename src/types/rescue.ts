export type Severity = 'critical' | 'high' | 'moderate' | 'low';

export type IncidentStatus = 'reported' | 'verified' | 'dispatched' | 'in_progress' | 'resolved';

export type IncidentCategory =
  | 'Flooding'
  | 'Medical Emergency'
  | 'Structural Collapse'
  | 'Wildfire / Smoke'
  | 'Power Outage'
  | 'Road Blockage'
  | 'Missing Person'
  | 'Supply Shortage';

export interface Incident {
  id: string;
  title: string;
  description: string;
  category: IncidentCategory;
  severity: Severity;
  status: IncidentStatus;
  reporterName: string;
  reporterContact: string;
  locationName: string;
  zone: string;
  latitude: number;
  longitude: number;
  reportedAt: string; // ISO string
  updatedAt: string; // ISO string
  affectedPeople: number;
  assignedTeam?: string;
  notes?: string;
  isDemo?: boolean;
}

export type ResourceCategory = 'Food' | 'Drinking Water' | 'Medicines' | 'Rescue Equipment';

export type ResourceStatus = 'adequate' | 'low_stock' | 'critical' | 'depleted';

export interface ReliefResource {
  id: string;
  name: string;
  category: ResourceCategory;
  unit: string;
  availableQuantity: number;
  assignedQuantity: number;
  minThreshold: number;
  warehouse: string;
  lastUpdated: string;
  notes?: string;
}

export type MapTileStyle = 'osm' | 'dark';

export interface AppSettings {
  coordinatorName: string;
  coordinatorRole: string;
  regionName: string;
  mapTileStyle: MapTileStyle;
  autoRefreshDisplay: boolean;
  showDemoBanner: boolean;
  defaultZoom: number;
}

export interface DuplicateMatch {
  incident: Incident;
  similarityScore: number; // 0 to 100
  distanceKm: number;
  reasons: string[];
}

export interface AiAnalysisResult {
  predictedSeverity: Severity;
  confidence: number; // 0 to 100
  suggestedCategory: IncidentCategory;
  priorityRank: string;
  estimatedResponseWindow: string;
  riskSummary: string;
  keySignals: string[];
  recommendedActions: string[];
  recommendedResources: string[];
  duplicateMatches: DuplicateMatch[];
}
