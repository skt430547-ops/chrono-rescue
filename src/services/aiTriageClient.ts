import { EccIncident, EccTriageResult } from '../ecc/types';
import { runDemoAiTriage } from '../ecc/triageEngine';

export interface AiStatusResponse {
  configured: boolean;
  model: string;
  mode: 'gemini' | 'local_fallback';
}

export async function fetchAiTriageStatus(): Promise<AiStatusResponse> {
  try {
    const res = await fetch('/api/ai/status', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { configured: false, model: 'gemini-helium', mode: 'local_fallback' };
    }
    return (await res.json()) as AiStatusResponse;
  } catch {
    return { configured: false, model: 'gemini-helium', mode: 'local_fallback' };
  }
}

export interface TriageCallResponse {
  result: EccTriageResult;
  fallbackReason?: string;
}

export async function requestSmartTriage(incident: EccIncident): Promise<TriageCallResponse> {
  const localBaseline = runDemoAiTriage(incident);

  try {
    const res = await fetch('/api/triage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: incident.id,
        title: incident.title,
        description: incident.description,
        category: incident.category,
        mode: incident.mode,
        severity: incident.severity,
        isEmergency: incident.isEmergency,
        locationName: incident.locationName,
        callerContact: incident.callerContact ?? '',
        affectedPeople: incident.affectedPeople,
        assignedOperatorId: incident.assignedOperatorId ?? '',
      }),
    });

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        result: { ...localBaseline, source: 'local_fallback', isDemoFallback: true },
        fallbackReason:
          errBody.error ??
          (res.status === 503
            ? 'Server Gemini key is not configured. Using local rule-based triage.'
            : 'Gemini triage request failed. Using local rule-based triage.'),
      };
    }

    const data = (await res.json()) as { result?: Partial<EccTriageResult>; model?: string };
    const r = data.result;
    if (!r || typeof r.riskScore !== 'number' || typeof r.recommendedAction !== 'string') {
      return {
        result: { ...localBaseline, source: 'local_fallback', isDemoFallback: true },
        fallbackReason: 'Unexpected response format from triage API. Using local rule-based triage.',
      };
    }

    return {
      result: {
        category: r.category ?? localBaseline.category,
        severity: r.severity ?? localBaseline.severity,
        riskScore: Math.max(0, Math.min(100, Math.round(r.riskScore))),
        priorityLevel: r.priorityLevel ?? localBaseline.priorityLevel,
        recommendedAction: r.recommendedAction,
        missingFields: Array.isArray(r.missingFields) ? r.missingFields : localBaseline.missingFields,
        explanation: r.explanation ?? localBaseline.explanation,
        source: 'gemini',
        model: data.model ?? 'gemini-helium',
        isDemoFallback: false,
      },
    };
  } catch {
    return {
      result: { ...localBaseline, source: 'local_fallback', isDemoFallback: true },
      fallbackReason: 'Backend unreachable. Using local rule-based triage.',
    };
  }
}
