import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Crosshair, Loader2, MapPin, Send } from 'lucide-react';
import { CATEGORIES, ZONES } from '../data/demoData';
import { useRescueStore } from '../hooks/useRescueStore';
import { findPotentialDuplicates } from '../services/aiAnalyzer';
import { Incident, IncidentCategory, Severity } from '../types/rescue';
import { SeverityLabel } from '../components/SeverityLabel';
import { LocationPickerMap } from '../components/LocationPickerMap';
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
  const [zone, setZone] = useState('North Harbor');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [affectedPeople, setAffectedPeople] = useState('1');

  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'granted' | 'error'>('idle');
  const [gpsMessage, setGpsMessage] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submittedIncident, setSubmittedIncident] = useState<Incident | null>(null);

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

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('error');
      setGpsMessage('Geolocation is not supported by this browser. Enter coordinates manually.');
      return;
    }

    setGpsStatus('locating');
    setGpsMessage('Requesting device location permission...');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(5);
        const lng = position.coords.longitude.toFixed(5);
        setLatitude(lat);
        setLongitude(lng);
        setGpsStatus('granted');
        setGpsMessage(
          `Captured device coordinates (±${Math.round(position.coords.accuracy)} m accuracy).`
        );
        setErrors((prev) => ({ ...prev, latitude: undefined, longitude: undefined }));
        showToast('Device GPS coordinates populated.', 'success');
      },
      (err) => {
        setGpsStatus('error');
        if (err.code === err.PERMISSION_DENIED) {
          setGpsMessage('Location permission was denied. Please enable it in browser settings or enter coordinates manually.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsMessage('Device position is currently unavailable. Please enter latitude and longitude manually.');
        } else if (err.code === err.TIMEOUT) {
          setGpsMessage('Location request timed out. Try again or enter coordinates manually.');
        } else {
          setGpsMessage('Could not determine location. Enter coordinates manually.');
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
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      showToast('Please correct the highlighted fields before submitting.', 'error');
      return;
    }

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
    showToast(`Emergency report ${created.id} saved locally as Demo Data.`, 'success');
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

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to={`/map?focus=${submittedIncident.id}`}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-500"
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
            View on Map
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

          <LocationPickerMap
            latitude={latitude}
            longitude={longitude}
            onSelect={(lat, lng) => {
              setLatitude(String(lat));
              setLongitude(String(lng));
              setErrors((p) => ({ ...p, latitude: undefined, longitude: undefined }));
            }}
          />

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
                placeholder="37.7955"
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
                placeholder="-122.3937"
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

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#1F304A] pt-5">
          <button
            type="button"
            onClick={resetForm}
            className="min-h-[44px] rounded-lg border border-[#1F304A] px-4 text-sm font-medium text-slate-300 hover:bg-[#17253B] hover:text-white"
          >
            Clear Form
          </button>
          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-600 px-6 text-sm font-semibold text-white transition-colors hover:bg-red-500"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Submit SOS Report
          </button>
        </div>
      </form>

      {/* Right Context Column */}
      <div className="space-y-5">
        <div className="rounded-xl border border-[#1F304A] bg-[#111C2E] p-5">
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
