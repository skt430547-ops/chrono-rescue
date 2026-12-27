import { GoogleGenAI } from '@google/genai';

export const GEMINI_TRIAGE_MODEL = 'gemini-helium';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

export function isGeminiConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!key) return false;
  const upper = key.toUpperCase();
  if (upper.startsWith('MY_') || upper.includes('REPLACE_ME') || upper === 'YOUR_KEY') {
    return false;
  }
  return true;
}

function getGeminiClient(): GoogleGenAI | null {
  const key = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!isGeminiConfigured()) return null;
  if (cachedClient && cachedKey === key) return cachedClient;

  cachedClient = new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  cachedKey = key;
  return cachedClient;
}

export interface TriageInputPayload {
  id?: string;
  title: string;
  description: string;
  category?: string;
  mode?: string;
  severity?: string;
  isEmergency?: boolean;
  locationName?: string;
  callerContact?: string;
  affectedPeople?: number;
  assignedOperatorId?: string;
}

export interface GeminiTriageOutput {
  severity: 'critical' | 'high' | 'medium' | 'normal';
  riskScore: number;
  priorityLevel: string;
  recommendedAction: string;
  missingFields: string[];
  explanation: string;
}

const VALID_SEVERITIES = new Set(['critical', 'high', 'medium', 'normal']);

export interface ClassifiedGeminiError {
  status: number;
  code: string;
  message: string;
}

export function classifyGeminiError(err: unknown): ClassifiedGeminiError {
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const rawUpper = rawMessage.toUpperCase();
  const statusHint =
    err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  if (rawMessage === 'GEMINI_NOT_CONFIGURED') {
    return {
      status: 503,
      code: 'GEMINI_NOT_CONFIGURED',
      message: 'GEMINI_API_KEY is not configured on the server.',
    };
  }
  if (rawMessage === 'EMPTY_MODEL_RESPONSE') {
    return {
      status: 502,
      code: 'EMPTY_MODEL_RESPONSE',
      message: 'Gemini returned an empty response. Please retry the triage request.',
    };
  }
  if (statusHint === 400 || rawUpper.includes('API_KEY_INVALID') || rawUpper.includes('API KEY NOT VALID')) {
    return {
      status: 400,
      code: 'API_KEY_INVALID',
      message: 'Gemini API key is invalid or rejected. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (statusHint === 403 || rawUpper.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Gemini API access was denied. Please check your GEMINI_API_KEY permissions in Settings > Secrets.',
    };
  }
  if (statusHint === 404 || rawUpper.includes('NOT_FOUND')) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: `Configured model "${GEMINI_TRIAGE_MODEL}" was not found by the Gemini API.`,
    };
  }
  if (statusHint === 429 || rawUpper.includes('RESOURCE_EXHAUSTED') || rawUpper.includes('QUOTA')) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: 'Gemini API quota or rate limit was exceeded. Wait briefly or verify billing in Settings > Secrets.',
    };
  }
  if (err instanceof SyntaxError) {
    return {
      status: 502,
      code: 'INVALID_MODEL_JSON',
      message: 'Gemini returned invalid JSON for triage assessment. Please retry.',
    };
  }
  return {
    status: 502,
    code: 'UPSTREAM_ERROR',
    message: 'Gemini triage request failed due to an upstream API error. Please retry shortly.',
  };
}

export async function runServerGeminiTriage(
  payload: TriageInputPayload
): Promise<GeminiTriageOutput> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }

  const prompt = [
    `Incident ID: ${payload.id ?? 'new'}`,
    `Title: ${payload.title}`,
    `Description: ${payload.description}`,
    `Reported Category: ${payload.category ?? 'Unknown'}`,
    `Operational Mode: ${payload.mode ?? 'normal'}`,
    `Reported Severity: ${payload.severity ?? 'normal'}`,
    `Emergency Flag: ${payload.isEmergency ? 'Yes' : 'No'}`,
    `Location: ${payload.locationName ?? 'Not provided'}`,
    `Callback Number Provided: ${payload.callerContact ? 'Yes' : 'No'}`,
    `People Potentially Affected: ${
      typeof payload.affectedPeople === 'number' ? payload.affectedPeople : 'Not specified'
    }`,
    `Assigned Operator: ${payload.assignedOperatorId ? 'Yes' : 'No'}`,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: GEMINI_TRIAGE_MODEL,
    system_instruction:
      'You are an emergency operations triage analyst for the Kolkata Emergency Command Center (CHRONO RESCUE). Assess life-safety risk accurately, output concise actionable dispatch guidance, identify missing intake fields, and explain your score briefly in 1-2 sentences. Do not invent facts not present in the input.',
    input: prompt,
    store: false,
    generation_config: {
      thinking_level: 'minimal',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          severity: {
            type: 'string',
            enum: ['critical', 'high', 'medium', 'normal'],
            description: 'Calibrated life-safety severity level.',
          },
          riskScore: {
            type: 'integer',
            description: 'Numeric urgency score from 0 to 100.',
          },
          priorityLevel: {
            type: 'string',
            description: 'Short label like "P1 — Immediate Dispatch".',
          },
          recommendedAction: {
            type: 'string',
            description: 'Concise 1-2 sentence operational recommendation for the dispatcher.',
          },
          missingFields: {
            type: 'array',
            items: { type: 'string' },
            description: 'Short names of missing critical intake fields.',
          },
          explanation: {
            type: 'string',
            description: '1-2 sentence rationale explaining the severity and score.',
          },
        },
        required: [
          'severity',
          'riskScore',
          'priorityLevel',
          'recommendedAction',
          'missingFields',
          'explanation',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('EMPTY_MODEL_RESPONSE');
  }

  const parsed = JSON.parse(text) as Record<string, unknown>;
  const sev =
    typeof parsed.severity === 'string' && VALID_SEVERITIES.has(parsed.severity)
      ? (parsed.severity as GeminiTriageOutput['severity'])
      : 'medium';
  const rawScore = Number(parsed.riskScore);
  const riskScore = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 50;

  return {
    severity: sev,
    riskScore,
    priorityLevel:
      typeof parsed.priorityLevel === 'string' && parsed.priorityLevel.trim()
        ? parsed.priorityLevel.trim().slice(0, 80)
        : 'P3 — Coordinated Monitoring',
    recommendedAction:
      typeof parsed.recommendedAction === 'string' && parsed.recommendedAction.trim()
        ? parsed.recommendedAction.trim().slice(0, 500)
        : 'Assign an operator desk to verify caller details and confirm safe access.',
    missingFields: Array.isArray(parsed.missingFields)
      ? parsed.missingFields
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim().slice(0, 80))
          .slice(0, 8)
      : [],
    explanation:
      typeof parsed.explanation === 'string' && parsed.explanation.trim()
        ? parsed.explanation.trim().slice(0, 500)
        : 'Evaluated from submitted incident title, narrative, and operational context.',
  };
}
