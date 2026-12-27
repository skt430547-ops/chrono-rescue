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
  result: EccTriageResult | null;
  configured?: boolean;
  code?: string;
  error?: string;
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
      const errBody = (await res.json().catch(() => ({}))) as {
        configured?: boolean;
        code?: string;
        error?: string;
      };

      // Only fall back to local rule-based triage when Gemini is explicitly not configured.
      if (res.status === 503 && errBody.configured === false) {
        return {
          result: { ...localBaseline, source: 'local_fallback', isDemoFallback: true },
          configured: false,
          code: errBody.code ?? 'GEMINI_NOT_CONFIGURED',
          fallbackReason:
            errBody.error ?? 'Server Gemini key is not configured. Using local rule-based triage.',
        };
      }

      // Configured Gemini failure or upstream error — propagate cleanly without masking.
      return {
        result: null,
        configured: errBody.configured ?? true,
        code: errBody.code ?? `HTTP_${res.status}`,
        error:
          errBody.error ??
          `Gemini triage request failed (HTTP ${res.status}). Please check the server logs and retry.`,
      };
    }

    const data = (await res.json()) as { result?: Partial<EccTriageResult>; model?: string };
    const r = data.result;
    if (!r || typeof r.riskScore !== 'number' || typeof r.recommendedAction !== 'string') {
      return {
        result: null,
        configured: true,
        code: 'INVALID_RESPONSE_FORMAT',
        error: 'Unexpected response format from triage API. Please retry.',
      };
    }

    return {
      configured: true,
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
      result: null,
      code: 'NETWORK_ERROR',
      error: 'Unable to reach the server triage API (/api/triage). Confirm the server is running and retry.',
    };
  }
}
