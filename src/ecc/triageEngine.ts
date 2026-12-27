import { EccCategory, EccIncident, EccSeverity, EccTriageResult } from './types';

const CRITICAL_TERMS = ['fire', 'flame', 'flames', 'smoke', 'trapped', 'stranded', 'collapse', 'fainted', 'pulse weak', 'drowning', 'cardiac', 'rising runoff'];
const HIGH_TERMS = ['collision', 'accident', 'missing', 'separated', 'surge', 'pushing', 'congestion', 'outage', 'clinic', 'elderly', 'exhaustion', 'dehydration'];
const MEDIUM_TERMS = ['waterlogging', 'overflow', 'stalled', 'blocked', 'detour', 'drainage', 'backup'];

export function runDemoAiTriage(incident: EccIncident): EccTriageResult {
  const text = `${incident.title} ${incident.description}`.toLowerCase();

  let score = 18;
  const matchedCrit = CRITICAL_TERMS.filter((w) => text.includes(w));
  const matchedHigh = HIGH_TERMS.filter((w) => text.includes(w));
  const matchedMed = MEDIUM_TERMS.filter((w) => text.includes(w));

  score += matchedCrit.length * 22;
  score += matchedHigh.length * 12;
  score += matchedMed.length * 8;

  if (incident.severity === 'critical') score = Math.max(score, 86);
  if (incident.severity === 'high') score = Math.max(score, 66);
  if (incident.severity === 'medium') score = Math.max(score, 44);
  if (!incident.isEmergency) score = Math.min(score, 26);

  if (incident.affectedPeople && incident.affectedPeople >= 20) score += 8;
  score = Math.min(99, Math.max(8, score));

  let severity: EccSeverity = incident.severity;
  if (score >= 80) severity = 'critical';
  else if (score >= 60) severity = 'high';
  else if (score >= 38) severity = 'medium';
  else severity = 'normal';

  const missingFields: string[] = [];
  if (!incident.callerContact) missingFields.push('callback number');
  if (incident.affectedPeople === undefined) missingFields.push('number of people affected');
  if (!incident.assignedOperatorId) missingFields.push('assigned operator');
  if (!incident.locationName || incident.locationName.length < 6) missingFields.push('exact incident location');
  if (!incident.isEmergency && text.includes('stolen')) {
    missingFields.push('time of theft');
    missingFields.push('suspect description');
  }

  let recommendedAction = 'Continue AI intake and collect non-emergency report details.';
  let priorityLevel = 'P4 — Standard Queue';

  if (severity === 'critical') {
    priorityLevel = 'P1 — Immediate Dispatch';
    recommendedAction =
      'Dispatch nearest available emergency response team immediately and confirm safe access route around the reported Kolkata sector.';
  } else if (severity === 'high') {
    priorityLevel = 'P2 — Urgent Response';
    recommendedAction =
      'Assign an active operator desk, alert nearby medical or traffic support units, and verify caller location.';
  } else if (severity === 'medium') {
    priorityLevel = 'P3 — Coordinated Monitoring';
    recommendedAction =
      'Coordinate civic drainage or corridor clearance crew and monitor cluster density for escalation.';
  }

  const hits = [...matchedCrit, ...matchedHigh, ...matchedMed];
  const explanation =
    hits.length > 0
      ? `Rule-based demo triage flagged keywords (${hits.slice(0, 4).join(', ')}) combined with ${incident.mode.replace('_', ' ')} mode context to assign a ${score}/100 risk score.`
      : `Rule-based demo triage found no acute life-safety keywords in the caller narrative; classified as ${incident.category} (${score}/100).`;

  const category: EccCategory = incident.category;

  return {
    category,
    severity,
    riskScore: score,
    priorityLevel,
    recommendedAction,
    missingFields,
    explanation,
    source: 'local_fallback',
    isDemoFallback: true,
  };
}
