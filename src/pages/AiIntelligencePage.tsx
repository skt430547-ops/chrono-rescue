import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Brain, CheckCircle2, Loader2, MapPin, RotateCcw, Sparkles } from 'lucide-react';
import { useRescueStore } from '../hooks/useRescueStore';
import { analyzeEmergencyReport } from '../services/aiAnalyzer';
import { requestSmartTriage } from '../services/aiTriageClient';
import { AiAnalysisResult } from '../types/rescue';
import { EccTriageResult } from '../ecc/types';
import { SeverityLabel } from '../components/SeverityLabel';

export const AiIntelligencePage: React.FC = () => {
  const { incidents } = useRescueStore();
  const [searchParams] = useSearchParams();
  const presetId = searchParams.get('incident');

  const [selectedIncidentId, setSelectedIncidentId] = useState<string>('');
  const [title, setTitle] = useState('Rising monsoon waterlogging trapping residents near Park Street');
  const [description, setDescription] = useState(
    'Rising runoff blocking ground-floor entryways along Park Street commercial block. Several elderly residents stranded awaiting flood rescue boat evacuation.'
  );
  const [latitude, setLatitude] = useState('22.5521');
  const [longitude, setLongitude] = useState('88.3529');
  const [result, setResult] = useState<AiAnalysisResult | null>(() =>
    analyzeEmergencyReport(
      'Rising monsoon waterlogging trapping residents near Park Street',
      'Rising runoff blocking ground-floor entryways along Park Street commercial block. Several elderly residents stranded awaiting flood rescue boat evacuation.',
      22.5521,
      88.3529,
      incidents
    )
  );
  const [geminiResult, setGeminiResult] = useState<EccTriageResult | null>(null);
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiNote, setGeminiNote] = useState<string | null>(null);
  const [geminiError, setGeminiError] = useState<string | null>(null);

  useEffect(() => {
    if (!presetId) return;
    const found = incidents.find((i) => i.id === presetId);
    if (!found) return;
    setSelectedIncidentId(found.id);
    setTitle(found.title);
    setDescription(found.description);
    setLatitude(String(found.latitude));
    setLongitude(String(found.longitude));
    setResult(
      analyzeEmergencyReport(found.title, found.description, found.latitude, found.longitude, incidents, found.id)
    );
    setGeminiResult(null);
    setGeminiNote(null);
    setGeminiError(null);
  }, [presetId, incidents]);

  const loadIncident = (id: string) => {
    setSelectedIncidentId(id);
    setGeminiResult(null);
    setGeminiNote(null);
    setGeminiError(null);
    if (!id) return;
    const found = incidents.find((i) => i.id === id);
    if (!found) return;
    setTitle(found.title);
    setDescription(found.description);
    setLatitude(String(found.latitude));
    setLongitude(String(found.longitude));
    setResult(
      analyzeEmergencyReport(found.title, found.description, found.latitude, found.longitude, incidents, found.id)
    );
  };

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    const latNum = latitude.trim() ? Number(latitude) : null;
    const lngNum = longitude.trim() ? Number(longitude) : null;
    const analysis = analyzeEmergencyReport(
      title,
      description,
      latNum !== null && !Number.isNaN(latNum) ? latNum : null,
      lngNum !== null && !Number.isNaN(lngNum) ? lngNum : null,
      incidents,
      selectedIncidentId || undefined
    );
    setResult(analysis);
  };

  const handleRunGemini = async () => {
    if (!title.trim() || !description.trim()) return;
    setGeminiLoading(true);
    setGeminiNote(null);
    setGeminiError(null);
    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    const res = await requestSmartTriage({
      id: selectedIncidentId || 'ANALYZE-PREVIEW',
      title: title.trim(),
      description: description.trim(),
      category: 'Urban Flood',
      mode: 'disaster',
      severity: 'high',
      isEmergency: true,
      status: 'queued',
      callStatus: 'AI Leading',
      aiActive: true,
      locationName: 'Kolkata Metropolitan Sector',
      latitude: Number.isFinite(latNum) ? latNum : 22.5726,
      longitude: Number.isFinite(lngNum) ? lngNum : 88.3639,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      callerName: 'Analyzer Preview',
      history: [],
      isSimulated: true,
    });
    if (res.error) {
      setGeminiResult(null);
      setGeminiError(res.error);
    } else {
      setGeminiResult(res.result);
      if (res.fallbackReason) {
        setGeminiNote(res.fallbackReason);
      }
    }
    setGeminiLoading(false);
  };

  const clearSample = () => {
    setSelectedIncidentId('');
    setTitle('');
    setDescription('');
    setLatitude('');
    setLongitude('');
    setResult(null);
    setGeminiResult(null);
    setGeminiNote(null);
    setGeminiError(null);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Emergency Report Analyzer</h2>
            <p className="mt-1 text-sm text-slate-400">
              Combines instant duplicate detection & local rule heuristics with optional server-side Gemini triage on the unified Kolkata incident queue.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunGemini}
            disabled={geminiLoading || !title.trim() || !description.trim()}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[#16C7F4]/50 bg-[#16C7F4]/15 px-3.5 text-xs font-semibold text-[#58DAF9] hover:bg-[#16C7F4]/25 disabled:opacity-50"
          >
            {geminiLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Run Gemini Triage</span>
          </button>
        </div>

        {(geminiResult || geminiNote || geminiError) && (
          <div
            role={geminiError ? 'alert' : undefined}
            className={`mt-4 rounded-lg border p-3.5 text-xs ${
              geminiError
                ? 'border-[#FF5C6C]/45 bg-[#FF5C6C]/10 text-[#FF9BA5]'
                : geminiResult?.source === 'gemini'
                ? 'border-[#20D6A0]/40 bg-[#20D6A0]/10 text-[#E8EEF7]'
                : 'border-[#F5CE55]/40 bg-[#2B2412]/70 text-[#F7DA78]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] font-semibold">
              <span>
                {geminiError
                  ? 'GEMINI TRIAGE ERROR'
                  : geminiResult?.source === 'gemini'
                  ? `GEMINI LIVE TRIAGE (${geminiResult.model ?? 'gemini-helium'})`
                  : 'LOCAL RULE FALLBACK'}
              </span>
              {geminiResult && !geminiError && (
                <span>
                  {geminiResult.severity.toUpperCase()} · {geminiResult.riskScore}/100 ·{' '}
                  {geminiResult.priorityLevel}
                </span>
              )}
            </div>
            {geminiError && <p className="mt-1.5 text-[11px]">{geminiError}</p>}
            {!geminiError && geminiNote && <p className="mt-1.5 text-[11px]">{geminiNote}</p>}
            {geminiResult && !geminiError && (
              <>
                <p className="mt-1.5 text-[#E8EEF7]">{geminiResult.recommendedAction}</p>
                <p className="mt-1 text-[11px] text-[#CBD5E1]">{geminiResult.explanation}</p>
              </>
            )}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Input Form */}
        <form
          onSubmit={handleAnalyze}
          className="space-y-4 rounded-xl border border-[#1F304A] bg-[#111C2E] p-5 lg:col-span-2"
        >
          <div>
            <label htmlFor="ai-load" className="block text-xs font-medium text-slate-300">
              Load Existing Incident (optional)
            </label>
            <select
              id="ai-load"
              value={selectedIncidentId}
              onChange={(e) => loadIncident(e.target.value)}
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="">Custom report text...</option>
              {incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.id} — {inc.title.slice(0, 42)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ai-title" className="block text-xs font-medium text-slate-300">
              Report Title
            </label>
            <input
              id="ai-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter emergency headline"
              className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="ai-desc" className="block text-xs font-medium text-slate-300">
              Emergency Narrative
            </label>
            <textarea
              id="ai-desc"
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Paste citizen report text, hazards, and affected people..."
              className="mt-1.5 w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ai-lat" className="block text-xs font-medium text-slate-300">
                Latitude
              </label>
              <input
                id="ai-lat"
                type="number"
                step="any"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                placeholder="22.5521"
                className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 font-mono text-xs tabular-nums text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="ai-lng" className="block text-xs font-medium text-slate-300">
                Longitude
              </label>
              <input
                id="ai-lng"
                type="number"
                step="any"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                placeholder="88.3529"
                className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 font-mono text-xs tabular-nums text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="submit"
              disabled={!title.trim() && !description.trim()}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <Brain className="h-4 w-4" aria-hidden="true" />
              Analyze Report
            </button>
            <button
              type="button"
              onClick={clearSample}
              aria-label="Clear analyzer input"
              className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-slate-300 hover:bg-[#17253B]"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </form>

        {/* Analysis Output */}
        <div className="space-y-5 lg:col-span-3">
          {!result ? (
            <div className="flex h-full min-h-[300px] items-center justify-center rounded-xl border border-[#1F304A] bg-[#111C2E] p-8 text-center text-sm text-slate-400">
              Enter an emergency title and narrative or choose an existing report to inspect triage classification and duplicate checks.
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-6">
                <div className="grid gap-5 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-slate-400">Severity Classification</p>
                    <div className="mt-2">
                      <SeverityLabel severity={result.predictedSeverity} />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Suggested Category</p>
                    <p className="mt-1.5 text-sm font-semibold text-white">{result.suggestedCategory}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Heuristic Match Confidence</p>
                    <p className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-blue-400">
                      {result.confidence}%
                    </p>
                  </div>
                </div>

                <div className="mt-5 border-t border-[#1F304A] pt-5">
                  <p className="text-xs font-medium text-slate-400">Suggested Response Priority</p>
                  <p className="mt-1 font-display text-base font-semibold text-white">{result.priorityRank}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Target response window: <span className="text-slate-200">{result.estimatedResponseWindow}</span>
                  </p>
                </div>

                <div className="mt-5 border-t border-[#1F304A] pt-5">
                  <p className="text-xs font-medium text-slate-400">Risk Summary</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-200">{result.riskSummary}</p>
                  {result.keySignals.length > 0 && (
                    <p className="mt-3 text-xs text-slate-400">
                      Detected terms:{' '}
                      <span className="font-mono text-slate-200">{result.keySignals.join(', ')}</span>
                    </p>
                  )}
                </div>

                <div className="mt-5 grid gap-5 border-t border-[#1F304A] pt-5 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-medium text-slate-400">Recommended Actions</p>
                    <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-200">
                      {result.recommendedActions.map((step, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-400" aria-hidden="true" />
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-400">Suggested Relief Supplies</p>
                    <ul className="mt-2.5 space-y-2 text-xs text-slate-200">
                      {result.recommendedResources.map((item) => (
                        <li key={item} className="border-b border-[#1F304A] pb-2 last:border-b-0">
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Duplicate Report Warning */}
              <div
                className={`rounded-xl border p-6 ${
                  result.duplicateMatches.length > 0
                    ? 'border-orange-500/45 bg-[#1A1B2A]'
                    : 'border-[#1F304A] bg-[#111C2E]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {result.duplicateMatches.length > 0 ? (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-orange-400" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-green-400" aria-hidden="true" />
                    )}
                    <h3 className="font-display text-sm font-semibold text-white">
                      {result.duplicateMatches.length > 0
                        ? `Duplicate Report Warning (${result.duplicateMatches.length} potential match${result.duplicateMatches.length > 1 ? 'es' : ''})`
                        : 'No Probable Duplicates Detected'}
                    </h3>
                  </div>
                </div>

                {result.duplicateMatches.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-400">
                    Coordinates and wording do not show significant overlap with other active demo incidents.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-orange-500/20">
                    {result.duplicateMatches.map((match) => (
                      <div key={match.incident.id} className="flex flex-col justify-between gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono text-slate-200">{match.incident.id}</span>
                            <span className="text-slate-500">·</span>
                            <span className="font-mono font-semibold tabular-nums text-orange-300">
                              {match.similarityScore}% similarity
                            </span>
                            {match.distanceKm >= 0 && (
                              <>
                                <span className="text-slate-500">·</span>
                                <span className="font-mono tabular-nums text-slate-300">
                                  {match.distanceKm < 1
                                    ? `${Math.round(match.distanceKm * 1000)} m away`
                                    : `${match.distanceKm} km away`}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="mt-1 font-medium text-white">{match.incident.title}</p>
                          <p className="mt-0.5 text-xs text-slate-400">{match.reasons.join(' · ')}</p>
                        </div>
                        <Link
                          to={`/map?focus=${match.incident.id}`}
                          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-orange-500/35 bg-[#080F1C] px-3 text-xs font-medium text-orange-200 hover:bg-[#17253B]"
                        >
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          Compare
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
