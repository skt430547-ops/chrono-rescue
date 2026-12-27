import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2, ShieldAlert, Sparkles } from 'lucide-react';
import { EccIncident, EccTriageResult } from '../../ecc/types';
import { runDemoAiTriage } from '../../ecc/triageEngine';
import { fetchAiTriageStatus, requestSmartTriage } from '../../services/aiTriageClient';
import { SEVERITY_COLORS } from './StatusBadge';

interface TriagePanelProps {
  incident: EccIncident;
}

export const TriagePanel: React.FC<TriagePanelProps> = ({ incident }) => {
  const [result, setResult] = useState<EccTriageResult>(() => runDemoAiTriage(incident));
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [running, setRunning] = useState(false);
  const [fallbackNote, setFallbackNote] = useState<string | null>(null);
  const [geminiError, setGeminiError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchAiTriageStatus().then((status) => {
      if (active) setGeminiConfigured(status.configured);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setResult(runDemoAiTriage(incident));
    setFallbackNote(null);
    setGeminiError(null);
  }, [incident]);

  const handleRunGemini = async () => {
    setRunning(true);
    setFallbackNote(null);
    setGeminiError(null);
    const res = await requestSmartTriage(incident);
    if (res.result) {
      setResult(res.result);
    }
    if (res.error) {
      setGeminiError(res.error);
    } else if (res.fallbackReason) {
      setFallbackNote(res.fallbackReason);
    }
    setRunning(false);
  };

  const sevMeta = SEVERITY_COLORS[result.severity];
  const isGemini = result.source === 'gemini';

  return (
    <div className="space-y-3">
      {/* AI Source Banner + On-Demand Server-Side Gemini Analysis */}
      <div
        className={`rounded-md border px-2.5 py-2 ${
          geminiError
            ? 'border-[#FF5C6C]/45 bg-[#FF5C6C]/10'
            : isGemini
            ? 'border-[#20D6A0]/40 bg-[#20D6A0]/10'
            : 'border-[#16C7F4]/30 bg-[#16C7F4]/8'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-[9px] font-semibold tracking-wider ${
              geminiError
                ? 'text-[#FF8A96]'
                : isGemini
                ? 'text-[#20D6A0]'
                : 'text-[#58DAF9]'
            }`}
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {geminiError ? 'GEMINI ERROR' : isGemini ? 'GEMINI LIVE TRIAGE' : 'LOCAL RULE TRIAGE'}
          </span>
          <span className="font-mono text-[8px] text-[#8292A8]">
            {isGemini ? result.model ?? 'GEMINI-HELIUM' : geminiConfigured ? 'GEMINI READY' : 'FALLBACK'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleRunGemini}
          disabled={running}
          className="mt-2 inline-flex h-[28px] w-full items-center justify-center gap-1.5 rounded border border-[#16C7F4]/45 bg-[#0f1722] px-2 text-[10px] font-semibold text-[#E8EEF7] transition-colors hover:border-[#16C7F4] hover:bg-[#111D30] disabled:opacity-60"
        >
          {running ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin text-[#16C7F4]" aria-hidden="true" />
              <span>Analyzing with Gemini...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-3 w-3 text-[#16C7F4]" aria-hidden="true" />
              <span>{geminiError ? 'Retry Gemini Triage' : isGemini ? 'Re-run Gemini Triage' : 'Run Server-Side Gemini Triage'}</span>
            </>
          )}
        </button>

        {geminiError && (
          <p className="mt-1.5 text-[10px] leading-snug text-[#FF9BA5]" role="alert">
            {geminiError}
          </p>
        )}
        {!geminiError && fallbackNote && (
          <p className="mt-1.5 text-[10px] leading-snug text-[#F7DA78]">{fallbackNote}</p>
        )}
      </div>

      {/* Severity & Risk Score */}
      <div className="rounded-md border border-[#1e293b] bg-[#0f1722] p-2.5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[9px] tracking-wider text-[#8292A8]">
            RISK ASSESSMENT
          </span>
          <span
            className="font-mono text-xs font-semibold tabular-nums"
            style={{ color: sevMeta.hex }}
          >
            {result.riskScore}/100
          </span>
        </div>

        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#1D2B40]">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{ width: `${result.riskScore}%`, backgroundColor: sevMeta.hex }}
          />
        </div>

        <div className="mt-2 flex items-center justify-between text-[11px]">
          <span className="text-[#8292A8]">Priority</span>
          <span className="font-medium text-[#E8EEF7]">{result.priorityLevel}</span>
        </div>
        <div className="mt-1 flex items-center justify-between text-[11px]">
          <span className="text-[#8292A8]">Category</span>
          <span className="font-medium text-[#E8EEF7]">{result.category}</span>
        </div>
      </div>

      {/* Recommended Action */}
      <div>
        <h3 className="mb-1.5 font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
          RECOMMENDED ACTION
        </h3>
        <div className="rounded-md border border-[#16C7F4]/35 bg-[#0D1E31] p-2.5 text-[11px] leading-relaxed text-[#E8EEF7]">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16C7F4]" aria-hidden="true" />
            <p>{result.recommendedAction}</p>
          </div>
        </div>
      </div>

      {/* Missing Fields */}
      <div>
        <h3 className="mb-1.5 font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
          MISSING FIELDS
        </h3>
        {result.missingFields.length === 0 ? (
          <div className="rounded-md border border-[#20D6A0]/30 bg-[#20D6A0]/10 px-2.5 py-2 text-[11px] text-[#20D6A0]">
            All key intake fields captured.
          </div>
        ) : (
          <ul className="space-y-1.5">
            {result.missingFields.map((field) => (
              <li
                key={field}
                className="flex items-center gap-2 rounded-md border border-[#F5CE55]/30 bg-[#2B2412]/70 px-2.5 py-1.5 text-[11px] text-[#F7DA78]"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F5CE55]" />
                <span>{field}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* AI Explanation */}
      <div className="rounded-md border border-[#1e293b] bg-[#0f1722] p-2.5">
        <div className="mb-1 flex items-center gap-1.5 font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
          <AlertCircle className="h-3 w-3 text-[#8292A8]" aria-hidden="true" />
          EXPLANATION
        </div>
        <p className="text-[11px] leading-relaxed text-[#CBD5E1]">{result.explanation}</p>
      </div>
    </div>
  );
};
