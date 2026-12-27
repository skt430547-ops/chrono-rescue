import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  Loader2,
  MapPin,
  Phone,
  Send,
} from 'lucide-react';
import { PRIMARY_RESCUE_CONTACT } from '../config/env';
import { CATEGORIES, ZONES } from '../data/demoData';
import { DEMO_RESPONDERS } from '../ecc/demoData';
import {
  findNearestRescueUnit,
  formatDisplayPhoneNumber,
  isValidLatLng,
  reverseGeocodeNominatim,
  sanitizePhoneHref,
} from '../ecc/geoUtils';
import { useRescueStore } from '../hooks/useRescueStore';
import { findPotentialDuplicates } from '../services/aiAnalyzer';
import { Incident, IncidentCategory, Severity } from '../types/rescue';
import { copyToClipboard } from '../utils/clipboard';
import { SeverityLabel } from '../components/SeverityLabel';
import { LocationPickerMap } from '../components/LocationPickerMap';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { useToast } from '../components/ToastProvider';

interface FormErrors {
  title?: string;
  description?: string;
  reporterName?: string;
  reporterContact?: string;
  locationName?: string;
  latitude?: string;
  longitude?: string;
  affectedPeople?: string;
}

export const ReportSosPage: React.FC = () => {
  const { incidents, addIncident } = useRescueStore();
  const { showToast } = useToast();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IncidentCategory>('Flooding');
  const [severity, setSeverity] = useState<Severity>('high');
  const [reporterName, setReporterName] = useState('');
  const [reporterContact, setReporterContact] = useState('');
  const [locationName, setLocationName] = useState('');
  const [zone, setZone] = useState('Central Kolkata');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [affectedPeople, setAffectedPeople] = useState('1');

  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'granted' | 'error'>('idle');
  const [gpsMessage, setGpsMessage] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedIncident, setSubmittedIncident] = useState<Incident | null>(null);
  const [copiedContact, setCopiedContact] = useState(false);

  const handleCopyRescuePhone = async () => {
    const ok = await copyToClipboard(PRIMARY_RESCUE_CONTACT.phone);
    if (ok) {
      setCopiedContact(true);
      showToast(`Copied ${PRIMARY_RESCUE_CONTACT.name}'s phone number.`, 'success');
      window.setTimeout(() => setCopiedContact(false), 1800);
    }
  };

  const duplicateHints = useMemo(() => {
    const lat = latitude.trim() ? Number(latitude) : null;
    const lng = longitude.trim() ? Number(longitude) : null;
    if (title.trim().length < 5 && description.trim().length < 10 && lat === null) {
      return [];
    }
    return findPotentialDuplicates(
      `${title} ${description} ${locationName}`,
      lat !== null && !Number.isNaN(lat) ? lat : null,
      lng !== null && !Number.isNaN(lng) ? lng : null,
      incidents
    ).slice(0, 2);
  }, [title, description, locationName, latitude, longitude, incidents]);

  const nearestUnitMatch = useMemo(() => {
    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    if (!latitude.trim() || !longitude.trim() || !isValidLatLng(latNum, lngNum)) {
      return null;
    }
    return findNearestRescueUnit(latNum, lngNum, DEMO_RESPONDERS);
  }, [latitude, longitude]);

  const applyReverseGeocode = async (latNum: number, lngNum: number) => {
    const geo = await reverseGeocodeNominatim(latNum, lngNum);
    if (geo.ok) {
      setLocationName((prev) => (prev.trim() === '' || prev.includes(',') ? geo.shortName : prev));
      setErrors((prev) => ({ ...prev, locationName: undefined }));
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('error');
      setGpsMessage('Geolocation is not supported by this browser. Click anywhere on the map or enter coordinates manually.');
      return;
    }

    setGpsStatus('locating');
    setGpsMessage('Requesting device location permission...');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latNum = Number(position.coords.latitude.toFixed(5));
        const lngNum = Number(position.coords.longitude.toFixed(5));
        setLatitude(String(latNum));
        setLongitude(String(lngNum));
        setGpsStatus('granted');
        setGpsMessage(
          `Captured live GPS coordinates (±${Math.round(position.coords.accuracy)} m accuracy).`
        );
        setErrors((prev) => ({ ...prev, latitude: undefined, longitude: undefined }));
        showToast('Device GPS coordinates populated.', 'success');
        void applyReverseGeocode(latNum, lngNum);
      },
      (err) => {
        setGpsStatus('error');
        if (err.code === err.PERMISSION_DENIED) {
          setGpsMessage('Location permission was denied. Enable it in browser settings or click anywhere on the map below.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsMessage('Device position is currently unavailable. Click anywhere on the map or enter coordinates manually.');
        } else if (err.code === err.TIMEOUT) {
          setGpsMessage('Location request timed out. Try again or click anywhere on the map below.');
        } else {
          setGpsMessage('Could not determine location. Click anywhere on the map or enter coordinates manually.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const validate = (): FormErrors => {
    const errs: FormErrors = {};
    if (title.trim().length < 6) errs.title = 'Enter a clear title (at least 6 characters).';
    if (description.trim().length < 15) errs.description = 'Provide a short description (at least 15 characters).';
    if (reporterName.trim().length < 2) errs.reporterName = 'Reporter name is required.';
    if (reporterContact.trim().length < 7) errs.reporterContact = 'Provide a valid phone number or email.';
    if (locationName.trim().length < 3) errs.locationName = 'Enter a street, landmark, or shelter name.';

    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    if (!latitude.trim() || Number.isNaN(latNum) || latNum < -90 || latNum > 90) {
      errs.latitude = 'Valid latitude (-90 to 90) is required.';
    }
    if (!longitude.trim() || Number.isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
      errs.longitude = 'Valid longitude (-180 to 180) is required.';
    }

    const peopleNum = Number(affectedPeople);
    if (Number.isNaN(peopleNum) || peopleNum < 0 || !Number.isInteger(peopleNum)) {
      errs.affectedPeople = 'Enter a whole number (0 or higher).';
    }
    return errs;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      showToast('Please correct the highlighted fields before submitting.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const created = addIncident({
        title: title.trim(),
        description: description.trim(),
        category,
        severity,
        status: 'reported',
        reporterName: reporterName.trim(),
        reporterContact: reporterContact.trim(),
        locationName: locationName.trim(),
        zone,
        latitude: Number(latitude),
        longitude: Number(longitude),
        affectedPeople: Number(affectedPeople),
      });

      setSubmittedIncident(created);
      showToast(
        `Emergency report ${created.id} saved and ready to route from the nearest rescue team.`,
        'success'
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to save SOS report. Please try again.';
      setSubmitError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setCategory('Flooding');
    setSeverity('high');
    setReporterName('');
    setReporterContact('');
    setLocationName('');
    setLatitude('');
    setLongitude('');
    setAffectedPeople('1');
    setGpsStatus('idle');
    setGpsMessage('');
    setErrors({});
    setSubmitError(null);
    setSubmittedIncident(null);
  };

  if (submittedIncident) {
    return (
      <div className="mx-auto max-w-2xl rounded-xl border border-[#1F304A] bg-[#111C2E] p-8">
        <div className="flex items-start gap-4">
          <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-green-400" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-green-400">SOS Report Logged (Demo Data)</p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-white">
              Report {submittedIncident.id} received
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Your report has been added to local browser storage and plotted on the disaster map. Remember this prototype uses simulated data and does not contact real emergency dispatch services.
            </p>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-4 border-y border-[#1F304A] py-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-400">Title</dt>
            <dd className="mt-1 font-medium text-white">{submittedIncident.title}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-400">Severity & Category</dt>
            <dd className="mt-1 flex items-center gap-2">
              <SeverityLabel severity={submittedIncident.severity} />
              <span className="text-slate-500">·</span>
              <span className="text-slate-200">{submittedIncident.category}</span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-400">Location</dt>
            <dd className="mt-1 text-slate-100">{submittedIncident.locationName}</dd>
            <dd className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
              {submittedIncident.latitude.toFixed(5)}, {submittedIncident.longitude.toFixed(5)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-400">Reporter</dt>
            <dd className="mt-1 text-slate-100">{submittedIncident.reporterName}</dd>
            <dd className="mt-0.5 font-mono text-xs text-slate-400">{submittedIncident.reporterContact}</dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#20D6A0]/35 bg-[#081A1D] px-4 py-3">
          <div>
            <p className="font-mono text-[10px] font-semibold tracking-wider text-[#20D6A0]">
              PRIMARY RESCUE TEAM CONTACT
            </p>
            <p className="mt-0.5 text-sm font-semibold text-[#E8EEF7]">
              {PRIMARY_RESCUE_CONTACT.name} ·{' '}
              <span className="font-mono text-[#58DAF9]">{PRIMARY_RESCUE_CONTACT.displayPhone}</span>
            </p>
          </div>
          <div className="flex gap-2">
            <a
              href={PRIMARY_RESCUE_CONTACT.telHref}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#20D6A0]/45 bg-[#20D6A0]/15 px-3 text-xs font-semibold text-[#20D6A0] hover:bg-[#20D6A0]/25"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Call
            </a>
            <button
              type="button"
              onClick={handleCopyRescuePhone}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#1D2B40] bg-[#0B1423] px-3 text-xs font-medium text-[#E8EEF7] hover:bg-[#111D30]"
            >
              {copiedContact ? <Check className="h-3.5 w-3.5 text-[#20D6A0]" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedContact ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to={`/dashboard?select=${encodeURIComponent(submittedIncident.id)}`}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-sky-600 px-4 text-sm font-medium text-white hover:bg-sky-500"
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
            Open in Command Center & Route
          </Link>
          <Link
            to={`/ai-intelligence?incident=${submittedIncident.id}`}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#1F304A] bg-[#080F1C] px-4 text-sm font-medium text-slate-200 hover:bg-[#17253B] hover:text-white"
          >
            Analyze with AI Triage
          </Link>
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex min-h-[42px] items-center rounded-lg border border-[#1F304A] px-4 text-sm font-medium text-slate-300 hover:bg-[#17253B] hover:text-white"
          >
            Submit Another Report
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-6 rounded-xl border border-[#1F304A] bg-[#111C2E] p-6 lg:col-span-2"
      >
        <div>
          <h2 className="font-display text-lg font-semibold text-white">Submit Emergency SOS</h2>
          <p className="mt-1 text-sm text-slate-400">
            Provide concise details and location coordinates. In a real emergency, always call local emergency services directly.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="sos-title" className="block text-xs font-medium text-slate-300">
              Emergency Title *
            </label>
            <input
              id="sos-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errors.title) setErrors((p) => ({ ...p, title: undefined }));
              }}
              placeholder="e.g. Floodwater blocking apartment stairwell"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {errors.title && <p className="mt-1.5 text-xs text-red-400">{errors.title}</p>}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="sos-desc" className="block text-xs font-medium text-slate-300">
              Situation Description *
            </label>
            <textarea
              id="sos-desc"
              rows={4}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (errors.description) setErrors((p) => ({ ...p, description: undefined }));
              }}
              placeholder="Describe hazards, injuries, access obstacles, and immediate needs..."
              className="mt-1.5 w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {errors.description && <p className="mt-1.5 text-xs text-red-400">{errors.description}</p>}
          </div>

          <div>
            <label htmlFor="sos-category" className="block text-xs font-medium text-slate-300">
              Emergency Category
            </label>
            <select
              id="sos-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as IncidentCategory)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sos-severity" className="block text-xs font-medium text-slate-300">
              Estimated Severity
            </label>
            <select
              id="sos-severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as Severity)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="critical">Critical — Life safety immediate</option>
              <option value="high">High — Urgent intervention</option>
              <option value="moderate">Moderate — Localized hazard</option>
              <option value="low">Low — Routine support</option>
            </select>
          </div>

          <div>
            <label htmlFor="sos-name" className="block text-xs font-medium text-slate-300">
              Reporter Name *
            </label>
            <input
              id="sos-name"
              type="text"
              value={reporterName}
              onChange={(e) => {
                setReporterName(e.target.value);
                if (errors.reporterName) setErrors((p) => ({ ...p, reporterName: undefined }));
              }}
              placeholder="Full name"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
            {errors.reporterName && <p className="mt-1.5 text-xs text-red-400">{errors.reporterName}</p>}
          </div>

          <div>
            <label htmlFor="sos-contact" className="block text-xs font-medium text-slate-300">
              Contact Phone or Email *
            </label>
            <input
              id="sos-contact"
              type="text"
              value={reporterContact}
              onChange={(e) => {
                setReporterContact(e.target.value);
                if (errors.reporterContact) setErrors((p) => ({ ...p, reporterContact: undefined }));
              }}
              placeholder="(415) 555-0100"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
            {errors.reporterContact && <p className="mt-1.5 text-xs text-red-400">{errors.reporterContact}</p>}
          </div>
        </div>

        {/* Location Section */}
        <div className="space-y-4 border-t border-[#1F304A] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">Incident Location</h3>
              <p className="text-xs text-slate-400">Use device GPS or enter coordinates manually.</p>
            </div>
            <button
              type="button"
              onClick={handleUseGps}
              disabled={gpsStatus === 'locating'}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-500/10 px-3.5 py-2 text-xs font-medium text-blue-300 transition-colors hover:bg-blue-500/20 disabled:opacity-60"
            >
              {gpsStatus === 'locating' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Use My GPS Location
            </button>
          </div>

          {gpsMessage && (
            <p
              className={`text-xs ${
                gpsStatus === 'error'
                  ? 'text-orange-400'
                  : gpsStatus === 'granted'
                  ? 'text-green-400'
                  : 'text-slate-300'
              }`}
            >
              {gpsMessage}
            </p>
          )}

          <ErrorBoundary
            compact
            fallbackTitle="Location picker map failed to load"
            fallbackDescription="Enter latitude and longitude directly below or click Retry View."
          >
            <LocationPickerMap
              latitude={latitude}
              longitude={longitude}
              onSelect={(lat, lng) => {
                setLatitude(String(lat));
                setLongitude(String(lng));
                setErrors((p) => ({ ...p, latitude: undefined, longitude: undefined }));
                void applyReverseGeocode(lat, lng);
              }}
            />
          </ErrorBoundary>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sos-location" className="block text-xs font-medium text-slate-300">
                Street Address or Landmark *
              </label>
              <input
                id="sos-location"
                type="text"
                value={locationName}
                onChange={(e) => {
                  setLocationName(e.target.value);
                  if (errors.locationName) setErrors((p) => ({ ...p, locationName: undefined }));
                }}
                placeholder="e.g. Ferry Plaza East Apron"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              {errors.locationName && <p className="mt-1.5 text-xs text-red-400">{errors.locationName}</p>}
            </div>

            <div>
              <label htmlFor="sos-zone" className="block text-xs font-medium text-slate-300">
                Sector Zone
              </label>
              <select
                id="sos-zone"
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3 text-sm text-white focus:border-blue-500 focus:outline-none"
              >
                {ZONES.filter((z) => z !== 'All Zones').map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sos-lat" className="block text-xs font-medium text-slate-300">
                Latitude *
              </label>
              <input
                id="sos-lat"
                type="number"
                step="any"
                value={latitude}
                onChange={(e) => {
                  setLatitude(e.target.value);
                  if (errors.latitude) setErrors((p) => ({ ...p, latitude: undefined }));
                }}
                placeholder="22.5726"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3.5 font-mono text-sm tabular-nums text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              {errors.latitude && <p className="mt-1.5 text-xs text-red-400">{errors.latitude}</p>}
            </div>

            <div>
              <label htmlFor="sos-lng" className="block text-xs font-medium text-slate-300">
                Longitude *
              </label>
              <input
                id="sos-lng"
                type="number"
                step="any"
                value={longitude}
                onChange={(e) => {
                  setLongitude(e.target.value);
                  if (errors.longitude) setErrors((p) => ({ ...p, longitude: undefined }));
                }}
                placeholder="88.3639"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3.5 font-mono text-sm tabular-nums text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              {errors.longitude && <p className="mt-1.5 text-xs text-red-400">{errors.longitude}</p>}
            </div>

            <div>
              <label htmlFor="sos-affected" className="block text-xs font-medium text-slate-300">
                Estimated People Affected
              </label>
              <input
                id="sos-affected"
                type="number"
                min={0}
                step={1}
                value={affectedPeople}
                onChange={(e) => setAffectedPeople(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#1F304A] bg-[#080F1C] px-3.5 font-mono text-sm tabular-nums text-white focus:border-blue-500 focus:outline-none"
              />
              {errors.affectedPeople && <p className="mt-1.5 text-xs text-red-400">{errors.affectedPeople}</p>}
            </div>
          </div>
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-500/45 bg-red-500/12 px-4 py-3 text-xs text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#1F304A] pt-5">
          <button
            type="button"
            onClick={resetForm}
            disabled={submitting}
            className="min-h-[44px] rounded-lg border border-[#1F304A] px-4 text-sm font-medium text-slate-300 hover:bg-[#17253B] hover:text-white disabled:opacity-50"
          >
            Clear Form
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-600 px-6 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            {submitting ? 'Submitting SOS...' : 'Submit SOS Report'}
          </button>
        </div>
      </form>

      {/* Right Context Column */}
      <div className="space-y-5">
        {nearestUnitMatch && (
          <div className="rounded-xl border border-sky-500/40 bg-[#081523] p-5">
            <p className="font-mono text-[10px] font-semibold tracking-wider text-sky-400">
              NEAREST RESCUE TEAM (AUTO-ASSIGN)
            </p>
            <p className="mt-1.5 text-base font-semibold text-[#E8EEF7]">
              {nearestUnitMatch.unit.name}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              {nearestUnitMatch.unit.region || nearestUnitMatch.unit.locationName}
            </p>
            <div className="mt-2.5 flex items-center gap-4 border-y border-[#1e293b] py-2 font-mono text-xs tabular-nums">
              <span className="text-slate-300">
                Dist: <strong className="text-white">{nearestUnitMatch.km.toFixed(1)} km</strong>
              </span>
              <span className="text-slate-300">
                ETA:{' '}
                <strong className="text-[#20D6A0]">
                  {nearestUnitMatch.etaMin === 0 ? 'On Scene' : `${nearestUnitMatch.etaMin} min`}
                </strong>
              </span>
            </div>
            <a
              href={`tel:${sanitizePhoneHref(nearestUnitMatch.unit.phone)}`}
              className="mt-3 inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#20D6A0]/45 bg-[#20D6A0]/15 px-3 text-xs font-semibold text-[#20D6A0] hover:bg-[#20D6A0]/25"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Call {formatDisplayPhoneNumber(nearestUnitMatch.unit.phone)}
            </a>
          </div>
        )}

        <div className="rounded-xl border border-[#20D6A0]/35 bg-[#081A1D] p-5">
          <p className="font-mono text-[10px] font-semibold tracking-wider text-[#20D6A0]">
            PRIMARY RESCUE TEAM CONTACT
          </p>
          <p className="mt-1.5 text-base font-semibold text-[#E8EEF7]">
            {PRIMARY_RESCUE_CONTACT.name}
          </p>
          <a
            href={PRIMARY_RESCUE_CONTACT.telHref}
            className="mt-0.5 inline-block font-mono text-sm text-[#58DAF9] hover:underline"
          >
            {PRIMARY_RESCUE_CONTACT.displayPhone}
          </a>
          <div className="mt-3 flex gap-2">
            <a
              href={PRIMARY_RESCUE_CONTACT.telHref}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#20D6A0]/45 bg-[#20D6A0]/15 px-3 text-xs font-semibold text-[#20D6A0] hover:bg-[#20D6A0]/25"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              Call Team
            </a>
            <button
              type="button"
              onClick={handleCopyRescuePhone}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#1D2B40] bg-[#0B1423] px-3 text-xs font-medium text-[#E8EEF7] hover:bg-[#111D30]"
            >
              {copiedContact ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#20D6A0]" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy Number
                </>
              )}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-[#1D2B40] bg-[#0B1423] p-5">
          <h3 className="font-display text-sm font-semibold text-white">Reporting Guidance</h3>
          <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-300">
            <li>Include visible hazards (rising water, downed wires, gas odor, or unstable structures).</li>
            <li>Note vulnerable occupants such as children, elderly residents, or medical device users.</li>
            <li>GPS capture uses the browser Geolocation API only when you click the button.</li>
            <li>Submitted entries are saved locally as Demo Data inside your browser.</li>
          </ul>
        </div>

        {duplicateHints.length > 0 && (
          <div className="rounded-xl border border-orange-500/40 bg-[#1A1A26] p-5">
            <div className="flex items-center gap-2 text-orange-400">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold">Possible Duplicate Detected</h3>
            </div>
            <p className="mt-1.5 text-xs text-slate-300">
              Similar active reports already exist in this demo log:
            </p>
            <div className="mt-3 space-y-3">
              {duplicateHints.map((match) => (
                <div key={match.incident.id} className="border-t border-orange-500/20 pt-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-slate-200">{match.incident.id}</span>
                    <span className="font-mono tabular-nums text-orange-300">
                      {match.similarityScore}% match
                    </span>
                  </div>
                  <p className="mt-1 font-medium text-white">{match.incident.title}</p>
                  <p className="mt-0.5 text-slate-400">{match.incident.locationName}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
