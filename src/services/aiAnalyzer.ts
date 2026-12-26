import { AiAnalysisResult, DuplicateMatch, Incident, IncidentCategory, Severity } from '../types/rescue';

const CRITICAL_KEYWORDS = [
  'trapped',
  'collapse',
  'cardiac',
  'chest pain',
  'unconscious',
  'drowning',
  'breach',
  'elderly',
  'bleeding',
  'gas leak',
  'explosion',
  'life-threatening',
  'rising water',
  'boat',
  'stranded',
  'fire',
  'severe',
];

const HIGH_KEYWORDS = [
  'generator',
  'insulin',
  'smoke',
  'wildfire',
  'missing',
  'child',
  'depleted',
  'ran out',
  'outage',
  'shelter',
  'evacuate',
  'ambulance',
  'blocked',
  'urgent',
  'flooding',
];

const MODERATE_KEYWORDS = [
  'underpass',
  'stalling',
  'asthma',
  'respiratory',
  'tree',
  'debris',
  'pole',
  'minor',
  'detour',
  'visibility',
];

const CATEGORY_RULES: Array<{ category: IncidentCategory; keywords: string[] }> = [
  { category: 'Flooding', keywords: ['flood', 'surge', 'water', 'seawall', 'drain', 'tide', 'boat', 'submerged'] },
  { category: 'Structural Collapse', keywords: ['collapse', 'roof', 'building', 'truss', 'rubble', 'beam', 'bridge'] },
  { category: 'Medical Emergency', keywords: ['cardiac', 'chest pain', 'medical', 'injury', 'injuries', 'ambulance', 'asthma', 'bleeding', 'patient', 'inhaler'] },
  { category: 'Wildfire / Smoke', keywords: ['fire', 'smoke', 'plume', 'wildfire', 'brush', 'flame', 'ignition', 'haze'] },
  { category: 'Power Outage', keywords: ['power', 'generator', 'outage', 'blackout', 'lighting', 'electricity', 'battery'] },
  { category: 'Missing Person', keywords: ['missing', 'lost child', 'separated', 'last seen', 'unaccounted'] },
  { category: 'Road Blockage', keywords: ['road', 'blocked', 'tree', 'oak', 'pole', 'underpass', 'highway', 'stalling', 'lane'] },
  { category: 'Supply Shortage', keywords: ['water crates', 'drinking water', 'depleted', 'ran out', 'meal', 'rations', 'supply', 'shortage', 'food', 'kits'] },
];

const RESOURCE_RECOMMENDATIONS: Record<IncidentCategory, string[]> = {
  Flooding: ['Inflatable Rescue Boats', 'Thermal Emergency Blankets', 'Purified Drinking Water (5L)'],
  'Structural Collapse': ['Hydraulic Shoring & Rescue Jacks', 'Trauma First-Aid Kits', 'Portable Generators (20kW)'],
  'Medical Emergency': ['Trauma First-Aid Kits', 'Insulin & Cold-Chain Packs', 'Asthma Inhalers & Nebulizers'],
  'Wildfire / Smoke': ['Asthma Inhalers & Nebulizers', 'Purified Drinking Water (5L)', 'Thermal Emergency Blankets'],
  'Power Outage': ['Portable Generators (20kW)', 'Insulin & Cold-Chain Packs', 'Thermal Emergency Blankets'],
  'Road Blockage': ['Hydraulic Shoring & Rescue Jacks', 'Trauma First-Aid Kits'],
  'Missing Person': ['Ready-to-Eat Meal Kits', 'Purified Drinking Water (5L)', 'Thermal Emergency Blankets'],
  'Supply Shortage': ['Purified Drinking Water (5L)', 'Ready-to-Eat Meal Kits', 'Infant Nutrition Packs'],
};

const ACTION_PLANS: Record<Severity, string[]> = {
  critical: [
    'Dispatch nearest primary rescue unit immediately and verify radio contact.',
    'Confirm exact access route and clear staging corridor with field logistics.',
    'Assign secondary medical or water-rescue backup in case headcount rises.',
    'Log coordinator updates every 15 minutes until all occupants reach shelter.',
  ],
  high: [
    'Prioritize triage verification and assign a dedicated response crew.',
    'Check adjacent shelter reserves before committing regional stock.',
    'Notify nearby sector teams of potential cascading impact.',
  ],
  moderate: [
    'Schedule field inspection and confirm no escalation indicators.',
    'Coordinate public advisories or route detours if traffic is affected.',
    'Assign available support crew after critical queues are staffed.',
  ],
  low: [
    'Log incident in maintenance queue and verify safety perimeter.',
    'Bundle follow-up with the next scheduled patrol in the sector.',
  ],
};

function tokenize(text: string): Set<string> {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'near', 'into', 'are', 'was',
    'were', 'have', 'has', 'had', 'not', 'but', 'after', 'before', 'without', 'along',
    'about', 'around', 'people', 'reported', 'report', 'area', 'site',
  ]);
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !stopWords.has(w))
  );
}

export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findPotentialDuplicates(
  inputText: string,
  latitude: number | null,
  longitude: number | null,
  existingIncidents: Incident[],
  excludeId?: string
): DuplicateMatch[] {
  const inputTokens = tokenize(inputText);
  if (inputTokens.size === 0 && (latitude === null || longitude === null)) {
    return [];
  }

  const matches: DuplicateMatch[] = [];

  for (const inc of existingIncidents) {
    if (excludeId && inc.id === excludeId) continue;

    const incTokens = tokenize(`${inc.title} ${inc.description} ${inc.locationName}`);
    let shared = 0;
    for (const token of inputTokens) {
      if (incTokens.has(token)) shared += 1;
    }

    const unionSize = new Set([...inputTokens, ...incTokens]).size || 1;
    const jaccard = shared / unionSize;
    const overlapRatio = inputTokens.size > 0 ? shared / Math.min(inputTokens.size, incTokens.size || 1) : 0;

    let distanceKm = 999;
    let proximityBonus = 0;
    const reasons: string[] = [];

    if (latitude !== null && longitude !== null && !Number.isNaN(latitude) && !Number.isNaN(longitude)) {
      distanceKm = haversineDistanceKm(latitude, longitude, inc.latitude, inc.longitude);
      if (distanceKm <= 0.35) {
        proximityBonus = 0.48;
        reasons.push(`Located within ${Math.round(distanceKm * 1000)} m of ${inc.id}`);
      } else if (distanceKm <= 1.2) {
        proximityBonus = 0.25;
        reasons.push(`Within ${distanceKm.toFixed(2)} km of existing report`);
      }
    }

    const textScore = jaccard * 0.55 + overlapRatio * 0.45;
    if (shared >= 2) {
      reasons.push(`${shared} matching terms found in title/description`);
    }

    const combined = Math.min(98, Math.round((textScore * 0.65 + proximityBonus) * 100));
    if (combined >= 32) {
      matches.push({
        incident: inc,
        similarityScore: combined,
        distanceKm: distanceKm === 999 ? -1 : Number(distanceKm.toFixed(2)),
        reasons: reasons.length > 0 ? reasons : ['Semantic category and phrasing overlap'],
      });
    }
  }

  return matches.sort((a, b) => b.similarityScore - a.similarityScore).slice(0, 4);
}

/**
 * Deterministic client-side heuristic analyzer for demo mode.
 * Does not call any external paid API or expose credentials.
 */
export function analyzeEmergencyReport(
  title: string,
  description: string,
  latitude: number | null,
  longitude: number | null,
  existingIncidents: Incident[],
  excludeId?: string
): AiAnalysisResult {
  const combined = `${title} ${description}`.toLowerCase();

  // Detect category
  let suggestedCategory: IncidentCategory = 'Flooding';
  let bestCatHits = 0;
  for (const rule of CATEGORY_RULES) {
    const hits = rule.keywords.filter((kw) => combined.includes(kw)).length;
    if (hits > bestCatHits) {
      bestCatHits = hits;
      suggestedCategory = rule.category;
    }
  }

  // Detect severity signals
  const critHits = CRITICAL_KEYWORDS.filter((kw) => combined.includes(kw));
  const highHits = HIGH_KEYWORDS.filter((kw) => combined.includes(kw));
  const modHits = MODERATE_KEYWORDS.filter((kw) => combined.includes(kw));

  let predictedSeverity: Severity = 'low';
  let score = 15;
  if (critHits.length >= 1) {
    score += 45 + Math.min(35, critHits.length * 14);
  }
  if (highHits.length >= 1) {
    score += 20 + Math.min(25, highHits.length * 9);
  }
  if (modHits.length >= 1) {
    score += 10 + Math.min(12, modHits.length * 4);
  }

  // Number of people mentioned
  const numMatch = combined.match(/\b(\d{1,3})\s+(people|residents|occupants|workers|children|guests|commuters|elderly)\b/);
  const headcount = numMatch ? Number(numMatch[1]) : 0;
  if (headcount >= 15) score += 15;
  else if (headcount >= 5) score += 8;

  if (score >= 68 || critHits.length >= 2) {
    predictedSeverity = 'critical';
  } else if (score >= 45 || highHits.length >= 2) {
    predictedSeverity = 'high';
  } else if (score >= 28 || modHits.length >= 1) {
    predictedSeverity = 'moderate';
  } else {
    predictedSeverity = 'low';
  }

  const keySignals = [...new Set([...critHits, ...highHits, ...modHits])].slice(0, 6);
  const confidence = Math.min(96, Math.max(58, 62 + (keySignals.length * 6) + (bestCatHits * 4)));

  const priorityMap: Record<Severity, { rank: string; window: string; summary: string }> = {
    critical: {
      rank: 'Priority 1 — Immediate Dispatch',
      window: 'Under 15 minutes',
      summary: `High life-safety risk detected under ${suggestedCategory}. Indicators point to stranded, injured, or acutely vulnerable individuals requiring immediate field intervention.`,
    },
    high: {
      rank: 'Priority 2 — Urgent Response',
      window: '15–45 minutes',
      summary: `Significant operational or shelter impact identified for ${suggestedCategory}. Delay may escalate into life-safety risk or essential supply failure.`,
    },
    moderate: {
      rank: 'Priority 3 — Standard Coordination',
      window: '1–3 hours',
      summary: `Localized disruption classified under ${suggestedCategory}. Monitor for worsening conditions and assign next available support unit.`,
    },
    low: {
      rank: 'Priority 4 — Routine Queue',
      window: '4–12 hours',
      summary: `Low immediate hazard detected under ${suggestedCategory}. Suitable for scheduled maintenance or reserve patrol inspection.`,
    },
  };

  const duplicateMatches = findPotentialDuplicates(
    `${title} ${description}`,
    latitude,
    longitude,
    existingIncidents,
    excludeId
  );

  return {
    predictedSeverity,
    confidence,
    suggestedCategory,
    priorityRank: priorityMap[predictedSeverity].rank,
    estimatedResponseWindow: priorityMap[predictedSeverity].window,
    riskSummary: priorityMap[predictedSeverity].summary,
    keySignals,
    recommendedActions: ACTION_PLANS[predictedSeverity],
    recommendedResources: RESOURCE_RECOMMENDATIONS[suggestedCategory],
    duplicateMatches,
  };
}
