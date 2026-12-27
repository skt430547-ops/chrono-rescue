import React, { useEffect, useState } from 'react';
import { Check, Copy, Phone, PhoneCall, PhoneOff, Radio } from 'lucide-react';
import { PRIMARY_RESCUE_CONTACT } from '../../config/env';
import { EccIncident } from '../../ecc/types';
import { copyToClipboard } from '../../utils/clipboard';

interface LiveVoicePanelProps {
  incident: EccIncident;
  onSaveNotes: (incidentId: string, notes: string) => void;
  onCallStateChange: (
    incidentId: string,
    callStatus: EccIncident['callStatus'],
    note: string
  ) => void;
}

function formatDuration(seconds: number): string {
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export const LiveVoicePanel: React.FC<LiveVoicePanelProps> = ({
  incident,
  onSaveNotes,
  onCallStateChange,
}) => {
  const [callActive, setCallActive] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [draftNotes, setDraftNotes] = useState(incident.callNotes ?? '');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCallActive(false);
    setElapsed(0);
    setDraftNotes(incident.callNotes ?? '');
  }, [incident.id, incident.callNotes]);

  useEffect(() => {
    if (!callActive) return;
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [callActive]);

  const handleStartCall = () => {
    setCallActive(true);
    setElapsed(0);
    onCallStateChange(incident.id, 'Active Call', 'Simulated demo voice call started.');
  };

  const handleEndCall = () => {
    setCallActive(false);
    onCallStateChange(
      incident.id,
      'Call Ended',
      `Simulated demo voice call ended (${formatDuration(elapsed)}).`
    );
  };

  const handleCopyRescuePhone = async () => {
    if (!PRIMARY_RESCUE_CONTACT.phone) return;
    const ok = await copyToClipboard(PRIMARY_RESCUE_CONTACT.phone);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="space-y-3">
      {/* Honest Demo Disclaimer */}
      <div className="rounded-md border border-[#F5CE55]/35 bg-[#2B2412]/70 px-2.5 py-2 text-[10px] leading-relaxed text-[#F7DA78]">
        <strong className="font-mono tracking-wider">SIMULATED DEMO CALL</strong> — No real phone
        calls are placed or recorded inside the simulator. Use the direct line below to dial the
        rescue team.
      </div>

      {/* Direct Rescue Contact Dial Card */}
      <div className="rounded-md border border-[#20D6A0]/35 bg-[#081A1D] p-2.5">
        <p className="font-mono text-[9px] font-semibold tracking-wider text-[#20D6A0]">
          RESCUE TEAM HOTLINE
        </p>
        <div className="mt-1 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[#E8EEF7]">{PRIMARY_RESCUE_CONTACT.name}</p>
            <p className="font-mono text-[10px] text-[#58DAF9]">
              {PRIMARY_RESCUE_CONTACT.displayPhone}
            </p>
          </div>
          {PRIMARY_RESCUE_CONTACT.telHref && (
            <div className="flex gap-1.5">
              <a
                href={PRIMARY_RESCUE_CONTACT.telHref}
                className="inline-flex h-[28px] items-center gap-1 rounded border border-[#20D6A0]/45 bg-[#20D6A0]/15 px-2 text-[10px] font-semibold text-[#20D6A0] hover:bg-[#20D6A0]/25"
              >
                <Phone className="h-3 w-3" aria-hidden="true" />
                <span>Dial</span>
              </a>
              <button
                type="button"
                onClick={handleCopyRescuePhone}
                aria-label="Copy rescue team phone number"
                className="inline-flex h-[28px] items-center gap-1 rounded border border-[#1D2B40] bg-[#0B1423] px-2 text-[10px] text-[#E8EEF7] hover:bg-[#111D30]"
              >
                {copied ? <Check className="h-3 w-3 text-[#20D6A0]" /> : <Copy className="h-3 w-3" />}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Caller Status Card */}
      <div className="rounded-md border border-[#1D2B40] bg-[#0B1423] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
            <Radio
              className={`h-3 w-3 ${callActive ? 'animate-pulse text-[#20D6A0]' : 'text-[#5C6E87]'}`}
              aria-hidden="true"
            />
            {callActive ? 'DEMO LINE CONNECTED' : incident.callStatus.toUpperCase()}
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums text-[#E8EEF7]">
            {callActive ? formatDuration(elapsed) : '00:00'}
          </span>
        </div>

        <div className="mt-2.5 space-y-1 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#8292A8]">Caller</span>
            <span className="truncate font-medium text-[#E8EEF7]">{incident.callerName}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#8292A8]">Contact</span>
            <span className="font-mono text-[#CBD5E1]">
              {incident.callerContact ?? 'Not provided'}
            </span>
          </div>
        </div>

        <div className="mt-3 flex gap-2">
          {!callActive ? (
            <button
              type="button"
              onClick={handleStartCall}
              className="inline-flex h-[32px] flex-1 items-center justify-center gap-1.5 rounded border border-[#20D6A0]/45 bg-[#20D6A0]/15 px-3 text-[11px] font-semibold text-[#20D6A0] transition-colors hover:bg-[#20D6A0]/25"
            >
              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Start Demo Call</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleEndCall}
              className="inline-flex h-[32px] flex-1 items-center justify-center gap-1.5 rounded border border-[#FF4545]/50 bg-[#FF4545]/18 px-3 text-[11px] font-semibold text-[#FF8080] transition-colors hover:bg-[#FF4545]/28"
            >
              <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>End Demo Call</span>
            </button>
          )}
        </div>
      </div>

      {/* Persisted Call Notes */}
      <div className="rounded-md border border-[#1D2B40] bg-[#0B1423] p-2.5">
        <label
          htmlFor="ecc-call-notes"
          className="mb-1.5 block font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]"
        >
          OPERATOR CALL NOTES
        </label>
        <textarea
          id="ecc-call-notes"
          rows={4}
          value={draftNotes}
          onChange={(e) => setDraftNotes(e.target.value)}
          placeholder="Record caller landmarks, medical cues, or access instructions..."
          className="w-full resize-none rounded border border-[#1D2B40] bg-[#050B16] p-2 text-[11px] text-[#E8EEF7] placeholder:text-[#5C6E87] focus:border-[#16C7F4] focus:outline-none"
        />
        <button
          type="button"
          onClick={() => onSaveNotes(incident.id, draftNotes)}
          className="mt-2 h-[28px] w-full rounded border border-[#16C7F4]/40 bg-[#16C7F4]/12 text-[11px] font-medium text-[#58DAF9] transition-colors hover:bg-[#16C7F4]/22"
        >
          Save Notes
        </button>
      </div>
    </div>
  );
};
