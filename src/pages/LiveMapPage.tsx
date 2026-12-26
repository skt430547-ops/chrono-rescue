import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import { CATEGORIES, ZONES } from '../data/demoData';
import { useRescueStore } from '../hooks/useRescueStore';
import { analyzeEmergencyReport } from '../services/aiAnalyzer';
import { Incident, IncidentCategory, IncidentStatus, Severity } from '../types/rescue';
import { SEVERITY_META, STATUS_META } from '../components/SeverityLabel';
import { useToast } from '../components/ToastProvider';
import { formatCoord, formatRelativeTime, formatTimestamp } from '../utils/formatters';

const TILE_URLS = {
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  },
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
  },
};

const CATEGORY_LETTERS: Record<IncidentCategory, string> = {
  Flooding: 'F',
  'Medical Emergency': 'M',
  'Structural Collapse': 'S',
  'Wildfire / Smoke': 'W',
  'Power Outage': 'P',
  'Road Blockage': 'R',
  'Missing Person': 'X',
  'Supply Shortage': 'Q',
};

const STATUS_OPTIONS: IncidentStatus[] = ['reported', 'verified', 'dispatched', 'in_progress', 'resolved'];

const SIMULATED_PRESETS: Array<{
  title: string;
  description: string;
  category: IncidentCategory;
  severity: Severity;
  locationName: string;
  zone: string;
  latitude: number;
  longitude: number;
  affectedPeople: number;
}> = [
  {
    title: 'Flash surge flooding lower ferry terminal',
    description: 'High water blocking pedestrian ramps near north berth. Families awaiting shuttle transfer.',
    category: 'Flooding',
    severity: 'critical',
    locationName: 'North Ferry Terminal',
    zone: 'North Harbor',
    latitude: 37.8085,
    longitude: -122.4112,
    affectedPeople: 22,
  },
  {
    title: 'Downed tree across hillside evacuation lane',
    description: 'Large eucalyptus blocking northbound emergency corridor; utility crew requested.',
    category: 'Road Blockage',
    severity: 'high',
    locationName: 'Claremont Ave Turnout',
    zone: 'East Hills',
    latitude: 37.8612,
    longitude: -122.2321,
    affectedPeople: 11,
  },
  {
    title: 'Shelter requesting urgent medical oxygen refill',
    description: 'Backup concentrators running low after extended grid interruption at community hall.',
    category: 'Medical Emergency',
    severity: 'critical',
    locationName: 'Harborview Civic Hall',
    zone: 'East Port',
    latitude: 37.7958,
    longitude: -122.2865,
    affectedPeople: 5,
  },
];

function createLetterMarkerIcon(
  letter: string,
  severity: Severity,
  isResolved: boolean,
  isSelected: boolean
): L.DivIcon {
  const color = isResolved ? '#22C55E' : SEVERITY_META[severity].hex;
  const size = isSelected ? 30 : severity === 'critical' && !isResolved ? 26 : 24;
  const outerRing = isSelected
    ? '0 0 0 4px rgba(56,189,248,0.7), '
    : `0 0 0 3px ${color}35, `;
  return L.divIcon({
    className: 'ecc-letter-marker',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:${color};color:#050B14;font-family:'IBM Plex Mono',monospace;font-size:${isSelected ? 12 : 11}px;font-weight:700;border:2px solid #F8FAFC;box-shadow:${outerRing}0 4px 12px rgba(0,0,0,0.65);">${letter}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function createResponderMarkerIcon(label: string): L.DivIcon {
  return L.divIcon({
    className: 'ecc-responder-marker',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:9999px;background:#0EA5E9;color:#04111F;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:700;border:2.5px solid #E0F2FE;box-shadow:0 0 0 4px rgba(14,165,233,0.3),0 3px 10px rgba(0,0,0,0.65);">${label}</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

function createStagingMarkerIcon(label: string): L.DivIcon {
  return L.divIcon({
    className: 'ecc-staging-marker',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:9999px;background:#C084FC;color:#1E0A3C;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:700;border:2px solid #F5F3FF;box-shadow:0 0 0 3px rgba(192,132,252,0.32),0 3px 10px rgba(0,0,0,0.6);">${label}</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

function createClusterIcon(count: number): L.DivIcon {
  return L.divIcon({
    className: 'ecc-cluster-marker',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:#10B981;color:#042416;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;border:2.5px solid #ECFDF5;box-shadow:0 0 0 5px rgba(16,185,129,0.28),0 4px 12px rgba(0,0,0,0.65);">${count}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

// Sweeping amber/copper disaster zone polygons matching the tactical ECC map
const DISASTER_ZONE_POLYGONS: Array<{ name: string; coords: [number, number][]; color: string; fill: string }> = [
  {
    name: 'Bay Harbor Surge Perimeter (Demo)',
    coords: [
      [37.821, -122.425],
      [37.812, -122.345],
      [37.818, -122.248],
      [37.768, -122.255],
      [37.752, -122.355],
      [37.762, -122.435],
    ],
    color: '#F97316',
    fill: '#B45309',
  },
  {
    name: 'East Hills Smoke Advisory Zone (Demo)',
    coords: [
      [37.896, -122.275],
      [37.892, -122.212],
      [37.848, -122.208],
      [37.842, -122.265],
    ],
    color: '#EAB308',
    fill: '#92400E',
  },
];

const BLOCKED_ROAD_SEGMENTS: Array<[number, number][]> = [
  [
    [37.798, -122.405],
    [37.791, -122.391],
    [37.784, -122.388],
  ],
  [
    [37.861, -122.252],
    [37.854, -122.244],
    [37.848, -122.238],
  ],
  [
    [37.816, -122.272],
    [37.809, -122.262],
    [37.802, -122.254],
  ],
];

const STAGING_INFRASTRUCTURE: Array<{ name: string; label: string; lat: number; lng: number }> = [
  { name: 'Medical tent: Hangar B', label: 'E', lat: 37.7862, lng: -122.2745 },
  { name: 'Relief hub: Mission Bay', label: 'E', lat: 37.7702, lng: -122.3895 },
  { name: 'Water point: Ferry Plaza', label: 'E', lat: 37.7962, lng: -122.3948 },
  { name: 'Command post: Sausalito', label: 'E', lat: 37.8572, lng: -122.4828 },
];

type InspectorTab = 'triage' | 'operator' | 'details' | 'ai';

const SwitchControl: React.FC<{
  label: string;
  checked: boolean;
  onChange: () => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    onClick={onChange}
    role="switch"
    aria-checked={checked}
    className="flex w-full items-center justify-between gap-2 py-1 text-left text-[11px] text-slate-200 transition-colors hover:text-white"
  >
    <span className="truncate">{label}</span>
    <span
      className={`relative inline-flex h-[18px] w-[38px] shrink-0 items-center rounded-full transition-colors duration-150 ${
        checked ? 'bg-emerald-500' : 'bg-[#1F2D42]'
      }`}
    >
      <span
        className={`font-mono text-[8px] font-bold leading-none select-none ${
          checked ? 'pl-1.5 text-[#042416]' : 'ml-auto pr-1.5 text-slate-400'
        }`}
      >
        {checked ? 'ON' : 'OFF'}
      </span>
      <span
        className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-transform duration-150 ${
          checked ? 'translate-x-[22px]' : 'translate-x-[2px]'
        }`}
      />
    </span>
  </button>
);

export const LiveMapPage: React.FC = () => {
  const {
    incidents,
    settings,
    addIncident,
    updateSettings,
    updateIncidentStatus,
    deleteIncident,
  } = useRescueStore();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const focusId = searchParams.get('focus');

  const [quickMode, setQuickMode] = useState<'all' | 'critical' | 'high' | 'active' | 'resolved'>('all');
  const [zoneFilter, setZoneFilter] = useState<string>('All Zones');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [showIncidents, setShowIncidents] = useState(true);
  const [showResponders, setShowResponders] = useState(true);
  const [showClusters, setShowClusters] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showImpactZones, setShowImpactZones] = useState(true);
  const [showBlockedRoads, setShowBlockedRoads] = useState(true);
  const [showStagingSites, setShowStagingSites] = useState(true);
  const [layersCollapsed, setLayersCollapsed] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(() => focusId || incidents[0]?.id || null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('triage');
  const [simIndex, setSimIndex] = useState(0);

  // Operator inline form state
  const [editStatus, setEditStatus] = useState<IncidentStatus>('reported');
  const [editTeam, setEditTeam] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const heatmapLayerRef = useRef<L.LayerGroup | null>(null);
  const zonesLayerRef = useRef<L.LayerGroup | null>(null);
  const roadsLayerRef = useRef<L.LayerGroup | null>(null);
  const stagingLayerRef = useRef<L.LayerGroup | null>(null);
  const clustersLayerRef = useRef<L.LayerGroup | null>(null);
  const respondersLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (quickMode === 'critical' && (inc.severity !== 'critical' || inc.status === 'resolved')) return false;
      if (quickMode === 'high' && (inc.severity !== 'high' || inc.status === 'resolved')) return false;
      if (quickMode === 'active' && inc.status === 'resolved') return false;
      if (quickMode === 'resolved' && inc.status !== 'resolved') return false;

      if (zoneFilter !== 'All Zones' && inc.zone !== zoneFilter) return false;
      if (severityFilter !== 'all' && inc.severity !== severityFilter) return false;
      if (statusFilter !== 'all' && inc.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && inc.category !== categoryFilter) return false;
      return true;
    });
  }, [incidents, quickMode, zoneFilter, severityFilter, statusFilter, categoryFilter]);

  const selectedIncident: Incident | null = useMemo(() => {
    if (!selectedId) return filteredIncidents[0] ?? incidents[0] ?? null;
    return incidents.find((i) => i.id === selectedId) ?? filteredIncidents[0] ?? null;
  }, [selectedId, incidents, filteredIncidents]);

  useEffect(() => {
    if (selectedIncident) {
      setEditStatus(selectedIncident.status);
      setEditTeam(selectedIncident.assignedTeam ?? '');
      setEditNotes(selectedIncident.notes ?? '');
      setConfirmDelete(false);
    }
  }, [selectedIncident?.id, selectedIncident?.status, selectedIncident?.assignedTeam, selectedIncident?.notes]);

  const stats = useMemo(() => {
    const active = incidents.filter((i) => i.status !== 'resolved').length;
    const critical = incidents.filter((i) => i.severity === 'critical' && i.status !== 'resolved').length;
    const assigned = incidents.filter((i) => i.status !== 'resolved' && i.assignedTeam).length;
    const loadPct = active > 0 ? Math.round((assigned / active) * 100) : 0;
    return { active, critical, assigned, loadPct };
  }, [incidents]);

  const triageAnalysis = useMemo(() => {
    if (!selectedIncident) return null;
    return analyzeEmergencyReport(
      selectedIncident.title,
      selectedIncident.description,
      selectedIncident.latitude,
      selectedIncident.longitude,
      incidents,
      selectedIncident.id
    );
  }, [selectedIncident, incidents]);

  const missingFields = useMemo(() => {
    if (!selectedIncident) return [];
    const list: string[] = [];
    if (!selectedIncident.assignedTeam) list.push('assigned team');
    if (selectedIncident.status === 'reported') list.push('verification check');
    if (!selectedIncident.notes) list.push('staging notes');
    if (!selectedIncident.reporterContact) list.push('callback number');
    return list;
  }, [selectedIncident]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [37.808, -122.33],
      zoom: settings.defaultZoom || 11,
      zoomControl: false,
    });

    // Place zoom control top-right just like the ECC layout
    L.control.zoom({ position: 'topright' }).addTo(map);

    const tileCfg = TILE_URLS[settings.mapTileStyle] || TILE_URLS.dark;
    tileLayerRef.current = L.tileLayer(tileCfg.url, {
      attribution: tileCfg.attribution,
      maxZoom: 19,
    }).addTo(map);

    zonesLayerRef.current = L.layerGroup().addTo(map);
    heatmapLayerRef.current = L.layerGroup().addTo(map);
    roadsLayerRef.current = L.layerGroup().addTo(map);
    stagingLayerRef.current = L.layerGroup().addTo(map);
    clustersLayerRef.current = L.layerGroup().addTo(map);
    respondersLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const timer = window.setTimeout(() => map.invalidateSize(), 180);

    const handleWindowResize = () => map.invalidateSize();
    window.addEventListener('resize', handleWindowResize);

    return () => {
      window.removeEventListener('resize', handleWindowResize);
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      heatmapLayerRef.current = null;
      markersLayerRef.current = null;
      respondersLayerRef.current = null;
      clustersLayerRef.current = null;
      stagingLayerRef.current = null;
      zonesLayerRef.current = null;
      roadsLayerRef.current = null;
    };
  }, []);

  // Swap basemap tiles cleanly
  useEffect(() => {
    if (!mapRef.current) return;
    if (tileLayerRef.current) {
      mapRef.current.removeLayer(tileLayerRef.current);
    }
    const tileCfg = TILE_URLS[settings.mapTileStyle] || TILE_URLS.dark;
    tileLayerRef.current = L.tileLayer(tileCfg.url, {
      attribution: tileCfg.attribution,
      maxZoom: 19,
    }).addTo(mapRef.current);
  }, [settings.mapTileStyle]);

  // Render Impact Zone Polygons, Heatmap Glow, Blocked Road Corridors & Staging Sites
  useEffect(() => {
    const zonesLayer = zonesLayerRef.current;
    const heatmapLayer = heatmapLayerRef.current;
    const roadsLayer = roadsLayerRef.current;
    const stagingLayer = stagingLayerRef.current;
    const clustersLayer = clustersLayerRef.current;
    if (!zonesLayer || !heatmapLayer || !roadsLayer || !stagingLayer || !clustersLayer) return;

    zonesLayer.clearLayers();
    heatmapLayer.clearLayers();
    roadsLayer.clearLayers();
    stagingLayer.clearLayers();
    clustersLayer.clearLayers();

    if (showImpactZones) {
      for (const poly of DISASTER_ZONE_POLYGONS) {
        L.polygon(poly.coords, {
          color: poly.color,
          weight: 1.5,
          dashArray: '6 5',
          fillColor: poly.fill,
          fillOpacity: 0.28,
        })
          .bindTooltip(poly.name, { sticky: true })
          .addTo(zonesLayer);
      }
    }

    if (showHeatmap) {
      const heatTargets = filteredIncidents.filter((i) => i.status !== 'resolved');
      for (const inc of heatTargets) {
        const isCrit = inc.severity === 'critical';
        L.circle([inc.latitude, inc.longitude], {
          radius: isCrit ? 2200 : 1400,
          stroke: false,
          fillColor: isCrit ? '#EA580C' : '#D97706',
          fillOpacity: isCrit ? 0.14 : 0.08,
        }).addTo(heatmapLayer);
        L.circle([inc.latitude, inc.longitude], {
          radius: isCrit ? 900 : 600,
          stroke: false,
          fillColor: isCrit ? '#FACC15' : '#FB923C',
          fillOpacity: isCrit ? 0.16 : 0.1,
        }).addTo(heatmapLayer);
      }
    }

    if (showBlockedRoads) {
      for (const seg of BLOCKED_ROAD_SEGMENTS) {
        L.polyline(seg, {
          color: '#F97316',
          weight: 3.5,
          dashArray: '6 6',
          opacity: 0.9,
        })
          .bindTooltip('Blocked corridor (Demo)', { sticky: true })
          .addTo(roadsLayer);
      }
    }

    if (showStagingSites) {
      for (const site of STAGING_INFRASTRUCTURE) {
        L.marker([site.lat, site.lng], {
          icon: createStagingMarkerIcon(site.label),
          zIndexOffset: 250,
        })
          .bindTooltip(site.name, {
            permanent: site.name.startsWith('Medical tent'),
            direction: 'bottom',
            offset: [0, 10],
            className: 'ecc-stage-label',
          })
          .addTo(stagingLayer);
      }
    }

    if (showClusters) {
      const hubCounts = new Map<string, { lat: number; lng: number; count: number }>();
      for (const inc of filteredIncidents) {
        const key = inc.zone;
        const curr = hubCounts.get(key);
        if (curr) {
          curr.lat += inc.latitude;
          curr.lng += inc.longitude;
          curr.count += 1;
        } else {
          hubCounts.set(key, { lat: inc.latitude, lng: inc.longitude, count: 1 });
        }
      }
      hubCounts.forEach((val, zone) => {
        if (val.count >= 2) {
          const avgLat = val.lat / val.count;
          const avgLng = val.lng / val.count;
          L.marker([avgLat + 0.008, avgLng - 0.009], {
            icon: createClusterIcon(val.count),
            zIndexOffset: 180,
          })
            .bindTooltip(`${zone} cluster · ${val.count} reports`, { direction: 'top', offset: [0, -12] })
            .addTo(clustersLayer);
        }
      });
    }
  }, [filteredIncidents, showImpactZones, showHeatmap, showBlockedRoads, showStagingSites, showClusters]);

  // Render Responder Unit markers offset near assigned open incidents
  useEffect(() => {
    const layer = respondersLayerRef.current;
    if (!layer) return;

    layer.clearLayers();
    if (!showResponders) return;

    const assignedOpen = filteredIncidents.filter((i) => i.status !== 'resolved' && i.assignedTeam);
    for (const inc of assignedOpen) {
      const unitMarker = L.marker([inc.latitude + 0.005, inc.longitude + 0.006], {
        icon: createResponderMarkerIcon('U'),
        zIndexOffset: 200,
      });
      unitMarker.bindTooltip(`${inc.assignedTeam} (Demo Unit)`, {
        direction: 'top',
        offset: [0, -10],
      });
      unitMarker.addTo(layer);
    }
  }, [filteredIncidents, showResponders]);

  // Render Incident lettered markers
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;

    layer.clearLayers();
    if (!showIncidents) return;

    for (const inc of filteredIncidents) {
      const isResolved = inc.status === 'resolved';
      const isSelected = selectedIncident?.id === inc.id;
      const letter = CATEGORY_LETTERS[inc.category] ?? '!';
      const marker = L.marker([inc.latitude, inc.longitude], {
        icon: createLetterMarkerIcon(letter, inc.severity, isResolved, isSelected),
        zIndexOffset: isSelected ? 700 : inc.severity === 'critical' ? 400 : 150,
      });

      marker.on('click', () => {
        setSelectedId(inc.id);
        setInspectorTab('triage');
      });

      marker.bindTooltip(`${inc.id} · ${inc.title}`, {
        direction: 'top',
        offset: [0, -12],
      });

      marker.addTo(layer);
    }
  }, [filteredIncidents, showIncidents, selectedIncident?.id]);

  // Handle focus URL param
  useEffect(() => {
    if (!focusId || !mapRef.current) return;
    const target = incidents.find((i) => i.id === focusId);
    if (!target) return;
    setSelectedId(target.id);
    mapRef.current.setView([target.latitude, target.longitude], 13, { animate: true });
  }, [focusId, incidents]);

  const handleSelectCard = (inc: Incident) => {
    setSelectedId(inc.id);
    setInspectorTab('triage');
    mapRef.current?.setView([inc.latitude, inc.longitude], Math.max(mapRef.current.getZoom(), 12), {
      animate: true,
    });
  };

  const handleResetFilters = () => {
    setQuickMode('all');
    setZoneFilter('All Zones');
    setSeverityFilter('all');
    setStatusFilter('all');
    setCategoryFilter('all');
    mapRef.current?.setView([37.808, -122.33], 11, { animate: true });
  };

  const handleAddDemoIncident = () => {
    const preset = SIMULATED_PRESETS[simIndex % SIMULATED_PRESETS.length];
    const jitter = ((simIndex % 5) - 2) * 0.004;
    const created = addIncident({
      ...preset,
      latitude: Number((preset.latitude + jitter).toFixed(4)),
      longitude: Number((preset.longitude - jitter).toFixed(4)),
      status: 'reported',
      reporterName: 'Demo Citizen Report',
      reporterContact: '(415) 555-0199',
    });
    setSimIndex((i) => i + 1);
    setSelectedId(created.id);
    setInspectorTab('triage');
    mapRef.current?.setView([created.latitude, created.longitude], 13, { animate: true });
    showToast(`Added simulated incident ${created.id} (Demo Data).`, 'info');
  };

  const handleSaveOperator = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIncident) return;
    updateIncidentStatus(
      selectedIncident.id,
      editStatus,
      editTeam.trim() || undefined,
      editNotes.trim() || undefined
    );
    showToast(`Updated ${selectedIncident.id} to ${STATUS_META[editStatus].label}.`, 'success');
  };

  return (
    <div className="flex min-h-[calc(100vh-100px)] w-full flex-col bg-[#060C18] text-slate-100">
      {/* Row 1: ECC Top Header Strip (faithful to screenshot proportions) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A2940] bg-[#08101E] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <p className="font-mono text-[9px] tracking-[0.22em] text-slate-400">ECC</p>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-semibold text-white sm:text-base">
                Emergency Command Center
              </h2>
              <span className="rounded border border-white/10 bg-[#111C2E] px-2 py-0.5 font-mono text-[9px] font-medium text-slate-300">
                DEMO MODE
              </span>
            </div>
          </div>

          <div className="flex items-center gap-0.5 rounded-full border border-[#1E2E47] bg-[#050A14] p-0.5">
            {([
              ['all', 'All'],
              ['critical', 'Critical'],
              ['high', 'High'],
              ['active', 'Active'],
              ['resolved', 'Resolved'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setQuickMode(key)}
                className={`rounded-full px-3 py-1 text-[11px] font-medium transition-colors ${
                  quickMode === key
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <div className="min-w-[68px] rounded-md border border-[#1E2E47] bg-[#0B1526] px-2.5 py-1 text-center">
              <p className="font-mono text-sm font-semibold leading-none tabular-nums text-white">
                {stats.active}
              </p>
              <p className="mt-0.5 font-mono text-[8px] text-slate-400">ACTIVE</p>
            </div>
            <div className="min-w-[68px] rounded-md border border-[#1E2E47] bg-[#0B1526] px-2.5 py-1 text-center">
              <p className="font-mono text-sm font-semibold leading-none tabular-nums text-red-400">
                {stats.critical}
              </p>
              <p className="mt-0.5 font-mono text-[8px] text-slate-400">CRITICAL</p>
            </div>
            <div className="min-w-[68px] rounded-md border border-[#1E2E47] bg-[#0B1526] px-2.5 py-1 text-center">
              <p className="font-mono text-sm font-semibold leading-none tabular-nums text-white">
                {stats.loadPct}%
              </p>
              <p className="mt-0.5 font-mono text-[8px] text-slate-400">TEAM LOAD</p>
            </div>
          </div>

          <div className="hidden min-w-[165px] rounded-md border border-[#1E2E47] bg-[#0B1526] px-3 py-1.5 xl:block">
            <div className="flex items-center justify-between font-mono text-[9px] text-slate-400">
              <span>TEAM LOAD</span>
              <span className="tabular-nums text-white">{stats.loadPct}%</span>
            </div>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#19283E]">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${stats.loadPct}%` }}
              />
            </div>
            <p className="mt-1 font-mono text-[8px] text-slate-400">
              {stats.assigned} assigned / {stats.active} active cases
            </p>
          </div>

          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex h-[34px] items-center gap-1.5 rounded-md border border-[#1E2E47] bg-[#0F1B2E] px-3 text-[11px] font-medium text-slate-200 hover:bg-[#17253B]"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </button>

          <span className="hidden items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-medium text-emerald-300 sm:inline-flex">
            Local Demo
          </span>
        </div>
      </div>

      {/* Row 2: Demo Controls Sub-bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1A2940] bg-[#070E1A] px-4 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[9px] font-semibold tracking-wider text-slate-400">
            DEMO CONTROLS
          </span>
          <span className="rounded border border-white/10 bg-[#0F1B2E] px-2 py-0.5 font-mono text-[10px] text-slate-300">
            Bay Sector
          </span>
          <button
            type="button"
            onClick={handleAddDemoIncident}
            className="inline-flex items-center gap-1 rounded border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 font-medium text-sky-200 hover:bg-sky-500/20"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            Simulate incident
          </button>
          <button
            type="button"
            onClick={() => {
              setQuickMode('critical');
              const firstCrit = incidents.find((i) => i.severity === 'critical' && i.status !== 'resolved');
              if (firstCrit) handleSelectCard(firstCrit);
            }}
            className="rounded border border-red-500/35 bg-red-500/10 px-2.5 py-1 font-medium text-red-300 hover:bg-red-500/20"
          >
            Focus critical
          </button>
          <button
            type="button"
            onClick={handleResetFilters}
            className="rounded border border-[#1E2E47] bg-[#0F1B2E] px-2.5 py-1 text-slate-200 hover:bg-[#17253B]"
          >
            Reset view / clear selection
          </button>
        </div>

        <span className="hidden font-mono text-[10px] text-slate-400 lg:inline">
          Client-side OpenStreetMap + Leaflet layers; changes persist in browser localStorage.
        </span>
      </div>

      {/* Row 3: Main Full-Width 3-Column Tactical Workspace */}
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[276px_minmax(0,1fr)_300px] xl:grid-cols-[296px_minmax(0,1fr)_320px]">
        {/* LEFT COLUMN: INCIDENT QUEUE */}
        <aside className="flex max-h-[calc(100vh-185px)] flex-col border-b border-[#1A2940] bg-[#070E1A] lg:border-r lg:border-b-0">
          <div className="border-b border-[#1A2940] p-3">
            <div className="flex items-baseline justify-between">
              <h3 className="font-mono text-[10px] font-semibold tracking-wider text-slate-400">
                INCIDENT QUEUE
              </h3>
              <span className="text-xs font-semibold text-white">
                <span className="font-mono tabular-nums">{filteredIncidents.length}</span>{' '}
                <span className="font-normal text-slate-400">shown</span>
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
              <div>
                <span className="mb-0.5 block font-mono text-[8px] text-slate-500">ZONE</span>
                <select
                  aria-label="Filter by zone"
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value)}
                  className="min-h-[30px] w-full rounded border border-[#1E2E47] bg-[#0B1424] px-2 text-[11px] text-slate-200 focus:border-sky-400 focus:outline-none"
                >
                  {ZONES.map((z) => (
                    <option key={z} value={z}>
                      {z === 'All Zones' ? 'All zones' : z}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="mb-0.5 block font-mono text-[8px] text-slate-500">URGENCY</span>
                <select
                  aria-label="Filter by urgency"
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                  className="min-h-[30px] w-full rounded border border-[#1E2E47] bg-[#0B1424] px-2 text-[11px] text-slate-200 focus:border-sky-400 focus:outline-none"
                >
                  <option value="all">All urgency</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="moderate">Moderate</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div>
                <span className="mb-0.5 block font-mono text-[8px] text-slate-500">STATUS</span>
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="min-h-[30px] w-full rounded border border-[#1E2E47] bg-[#0B1424] px-2 text-[11px] text-slate-200 focus:border-sky-400 focus:outline-none"
                >
                  <option value="all">All status</option>
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {STATUS_META[opt].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="mb-0.5 block font-mono text-[8px] text-slate-500">TYPE</span>
                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="min-h-[30px] w-full rounded border border-[#1E2E47] bg-[#0B1424] px-2 text-[11px] text-slate-200 focus:border-sky-400 focus:outline-none"
                >
                  <option value="all">All types</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
            {filteredIncidents.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#1E2E47] p-6 text-center text-xs text-slate-400">
                No incidents match the active filters.
              </div>
            ) : (
              filteredIncidents.map((inc) => {
                const isSelected = selectedIncident?.id === inc.id;
                const isCritical = inc.severity === 'critical' && inc.status !== 'resolved';
                const sevBadgeClass =
                  inc.status === 'resolved'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                    : inc.severity === 'critical'
                    ? 'border-red-500/45 bg-red-500/15 text-red-300'
                    : inc.severity === 'high'
                    ? 'border-orange-500/40 bg-orange-500/12 text-orange-300'
                    : 'border-slate-500/35 bg-slate-500/10 text-slate-300';

                return (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => handleSelectCard(inc)}
                    className={`block w-full rounded-lg border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-sky-400/80 bg-[#0F2036]'
                        : isCritical
                        ? 'border-red-500/45 bg-[#111320] hover:bg-[#16192A]'
                        : 'border-[#1C2C45] bg-[#0B1526] hover:border-[#2C4266] hover:bg-[#101D33]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="font-mono text-[10px] text-slate-400">{inc.id}</span>
                        <span className="truncate rounded-full border border-sky-400/30 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[9px] font-medium text-sky-200">
                          {inc.category.split(' ')[0].toUpperCase()}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${sevBadgeClass}`}
                      >
                        {inc.status === 'resolved' ? 'RESOLVED' : inc.severity.toUpperCase()}
                      </span>
                    </div>

                    <p className="mt-2 text-xs font-semibold leading-snug text-white">
                      {inc.title}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                      {inc.description}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1">
                      <span className="rounded border border-white/10 bg-[#142238] px-1.5 py-0.5 text-[9px] font-medium text-slate-200">
                        {STATUS_META[inc.status].label}
                      </span>
                      <span className="rounded border border-sky-500/25 bg-sky-500/10 px-1.5 py-0.5 text-[9px] font-medium text-sky-200">
                        {inc.assignedTeam ? inc.assignedTeam : 'Unassigned'}
                      </span>
                      <span className="rounded border border-white/10 bg-[#0A1322] px-1.5 py-0.5 font-mono text-[9px] tabular-nums text-slate-300">
                        {inc.affectedPeople} pax
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span className="inline-flex min-w-0 items-center gap-1 truncate">
                        <MapPin className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{inc.locationName}</span>
                      </span>
                      <span className="shrink-0 font-mono tabular-nums">
                        {formatRelativeTime(inc.reportedAt)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* CENTER COLUMN: Interactive Full-Height Leaflet Map + Floating LAYERS Control */}
        <div className="ecc-map-canvas relative min-h-[480px] bg-[#080F1C] lg:min-h-[calc(100vh-185px)]">
          <div
            ref={mapContainerRef}
            className="h-full min-h-[480px] w-full lg:min-h-[calc(100vh-185px)]"
          />

          {/* Floating LAYERS Panel anchored below crisp white top-right zoom controls */}
          <div className="absolute top-[74px] right-2.5 z-[400] w-[218px] rounded-xl border border-[#243652] bg-[#08101E]/95 p-3 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-200">
                LAYERS
              </span>
              <button
                type="button"
                onClick={() => setLayersCollapsed((v) => !v)}
                className="rounded border border-white/10 bg-[#111C2E] px-1.5 py-0.5 font-mono text-[9px] text-slate-300 hover:text-white"
              >
                {layersCollapsed ? 'EXPAND' : 'HIDE'}
              </button>
            </div>

            {!layersCollapsed && (
              <div className="mt-2.5 space-y-2.5">
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-mono text-[9px] font-semibold tracking-wider text-slate-400">
                      CORE
                    </span>
                    <span className="font-mono text-[8px] text-slate-500">markers &amp; clusters</span>
                  </div>
                  <div className="space-y-0.5">
                    <SwitchControl
                      label="Incidents"
                      checked={showIncidents}
                      onChange={() => setShowIncidents((v) => !v)}
                    />
                    <SwitchControl
                      label="Responders"
                      checked={showResponders}
                      onChange={() => setShowResponders((v) => !v)}
                    />
                    <SwitchControl
                      label="Clusters"
                      checked={showClusters}
                      onChange={() => setShowClusters((v) => !v)}
                    />
                  </div>
                </div>

                <div className="border-t border-white/10 pt-2">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-mono text-[9px] font-semibold tracking-wider text-slate-400">
                      DISASTER
                    </span>
                    <span className="font-mono text-[8px] text-slate-500">zones &amp; heat</span>
                  </div>
                  <div className="space-y-0.5">
                    <SwitchControl
                      label="Heatmap"
                      checked={showHeatmap}
                      onChange={() => setShowHeatmap((v) => !v)}
                    />
                    <SwitchControl
                      label="Disaster zones"
                      checked={showImpactZones}
                      onChange={() => setShowImpactZones((v) => !v)}
                    />
                    <SwitchControl
                      label="Blocked roads"
                      checked={showBlockedRoads}
                      onChange={() => setShowBlockedRoads((v) => !v)}
                    />
                  </div>
                </div>

                <div className="border-t border-white/10 pt-2">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-mono text-[9px] font-semibold tracking-wider text-slate-400">
                      STAGING
                    </span>
                    <span className="font-mono text-[8px] text-slate-500">infrastructure</span>
                  </div>
                  <SwitchControl
                    label="Event layers"
                    checked={showStagingSites}
                    onChange={() => setShowStagingSites((v) => !v)}
                  />
                </div>

                <div className="border-t border-white/10 pt-2">
                  <span className="mb-1 block font-mono text-[9px] font-semibold tracking-wider text-slate-400">
                    BASEMAP
                  </span>
                  <SwitchControl
                    label="Dark canvas"
                    checked={settings.mapTileStyle === 'dark'}
                    onChange={() =>
                      updateSettings({
                        mapTileStyle: settings.mapTileStyle === 'dark' ? 'osm' : 'dark',
                      })
                    }
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Triage & Inspector Panel */}
        <aside className="flex max-h-[calc(100vh-185px)] flex-col border-t border-[#1A2940] bg-[#070E1A] lg:border-t-0 lg:border-l">
          {!selectedIncident ? (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-slate-400">
              Select an incident from the queue or click a map marker to inspect details.
            </div>
          ) : (
            <>
              <div className="border-b border-[#1A2940] p-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] text-slate-400">
                    {selectedIncident.id}
                  </span>
                  <span className="rounded-full border border-sky-400/35 bg-sky-500/12 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase text-sky-200">
                    {selectedIncident.category}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                      selectedIncident.status === 'resolved'
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                        : selectedIncident.severity === 'critical'
                        ? 'border-red-500/45 bg-red-500/15 text-red-300'
                        : 'border-orange-500/40 bg-orange-500/12 text-orange-300'
                    }`}
                  >
                    {selectedIncident.status === 'resolved'
                      ? 'RESOLVED'
                      : selectedIncident.severity}
                  </span>
                </div>

                <h3 className="mt-2.5 font-display text-base font-semibold leading-snug text-white">
                  {selectedIncident.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  {selectedIncident.description}
                </p>

                <div className="mt-4 flex items-center gap-4 border-t border-white/10 pt-3 font-mono text-[10px]">
                  {([
                    ['triage', 'TRIAGE'],
                    ['operator', 'OPERATOR'],
                    ['details', 'DETAILS'],
                    ['ai', 'AI BRIEF'],
                  ] as const).map(([tabKey, label]) => (
                    <button
                      key={tabKey}
                      type="button"
                      onClick={() => setInspectorTab(tabKey)}
                      className={`pb-1 transition-colors ${
                        inspectorTab === tabKey
                          ? 'border-b-2 border-sky-400 font-semibold text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4">
                {inspectorTab === 'triage' && triageAnalysis && (
                  <div className="space-y-5">
                    <div>
                      <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-400">
                        RECOMMENDED ACTION
                      </p>
                      <div className="mt-2 rounded-lg border border-[#1E2E47] bg-[#0D182A] p-3.5 text-xs leading-relaxed text-slate-200">
                        <p className="font-semibold text-white">{triageAnalysis.priorityRank}</p>
                        <p className="mt-1.5 text-slate-300">{triageAnalysis.riskSummary}</p>
                      </div>
                    </div>

                    <div>
                      <p className="font-mono text-[10px] font-semibold tracking-wider text-slate-400">
                        MISSING FIELDS
                      </p>
                      <div className="mt-2 space-y-1.5">
                        {missingFields.length === 0 ? (
                          <div className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>All intake fields complete</span>
                          </div>
                        ) : (
                          missingFields.map((field) => (
                            <div
                              key={field}
                              className="flex items-center gap-2 rounded-md border border-amber-500/30 bg-[#1B170D] px-3 py-2 text-xs text-amber-200"
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                                aria-hidden="true"
                              />
                              <span>{field}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {triageAnalysis.duplicateMatches.length > 0 && (
                      <div>
                        <p className="font-mono text-[10px] font-semibold tracking-wider text-orange-400">
                          DUPLICATE WARNING
                        </p>
                        <div className="mt-2 space-y-1.5">
                          {triageAnalysis.duplicateMatches.slice(0, 2).map((m) => (
                            <button
                              key={m.incident.id}
                              type="button"
                              onClick={() => handleSelectCard(m.incident)}
                              className="flex w-full items-start gap-2 rounded-md border border-orange-500/35 bg-orange-500/10 p-2.5 text-left text-xs hover:bg-orange-500/15"
                            >
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-400" aria-hidden="true" />
                              <div className="min-w-0">
                                <p className="font-mono text-[10px] text-orange-300">
                                  {m.incident.id} · {m.similarityScore}% match
                                </p>
                                <p className="truncate font-medium text-white">{m.incident.title}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {inspectorTab === 'operator' && (
                  <form onSubmit={handleSaveOperator} className="space-y-4">
                    <div>
                      <label htmlFor="ecc-status" className="block font-mono text-[10px] tracking-wider text-slate-400">
                        RESPONSE STATUS
                      </label>
                      <select
                        id="ecc-status"
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as IncidentStatus)}
                        className="mt-1.5 min-h-[38px] w-full rounded-md border border-[#1E2E47] bg-[#0B1424] px-3 text-xs text-white focus:border-sky-400 focus:outline-none"
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {STATUS_META[opt].label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="ecc-team" className="block font-mono text-[10px] tracking-wider text-slate-400">
                        ASSIGNED TEAM
                      </label>
                      <input
                        id="ecc-team"
                        type="text"
                        value={editTeam}
                        onChange={(e) => setEditTeam(e.target.value)}
                        placeholder="e.g. Swift Water Unit 02"
                        className="mt-1.5 min-h-[38px] w-full rounded-md border border-[#1E2E47] bg-[#0B1424] px-3 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label htmlFor="ecc-notes" className="block font-mono text-[10px] tracking-wider text-slate-400">
                        DISPATCH NOTES
                      </label>
                      <textarea
                        id="ecc-notes"
                        rows={4}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Add field staging updates..."
                        className="mt-1.5 w-full rounded-md border border-[#1E2E47] bg-[#0B1424] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      className="min-h-[38px] w-full rounded-md bg-sky-500 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      Save Incident Update
                    </button>

                    <div className="border-t border-[#1A2940] pt-3">
                      {!confirmDelete ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(true)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-red-400 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete record
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              deleteIncident(selectedIncident.id);
                              setSelectedId(null);
                              showToast(`Removed ${selectedIncident.id}.`, 'info');
                            }}
                            className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(false)}
                            className="rounded-md border border-[#1E2E47] px-3 py-1.5 text-xs text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </form>
                )}

                {inspectorTab === 'details' && (
                  <dl className="space-y-4 text-xs">
                    <div>
                      <dt className="font-mono text-[10px] text-slate-400">LOCATION</dt>
                      <dd className="mt-1 font-medium text-white">{selectedIncident.locationName}</dd>
                      <dd className="mt-0.5 text-slate-400">{selectedIncident.zone}</dd>
                      <dd className="mt-0.5 font-mono tabular-nums text-sky-300">
                        {formatCoord(selectedIncident.latitude)}, {formatCoord(selectedIncident.longitude)}
                      </dd>
                    </div>
                    <div className="border-t border-[#1A2940] pt-3">
                      <dt className="font-mono text-[10px] text-slate-400">REPORTER</dt>
                      <dd className="mt-1 font-medium text-white">{selectedIncident.reporterName}</dd>
                      <dd className="mt-0.5 inline-flex items-center gap-1 font-mono text-slate-300">
                        <Phone className="h-3 w-3" aria-hidden="true" />
                        {selectedIncident.reporterContact}
                      </dd>
                    </div>
                    <div className="border-t border-[#1A2940] pt-3">
                      <dt className="font-mono text-[10px] text-slate-400">AFFECTED PEOPLE</dt>
                      <dd className="mt-1 inline-flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums text-white">
                        <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {selectedIncident.affectedPeople}
                      </dd>
                    </div>
                    <div className="border-t border-[#1A2940] pt-3">
                      <dt className="font-mono text-[10px] text-slate-400">TIMESTAMPS</dt>
                      <dd className="mt-1 text-slate-300">
                        Reported: {formatTimestamp(selectedIncident.reportedAt)}
                      </dd>
                      <dd className="mt-0.5 text-slate-400">
                        Updated: {formatTimestamp(selectedIncident.updatedAt)}
                      </dd>
                    </div>
                  </dl>
                )}

                {inspectorTab === 'ai' && triageAnalysis && (
                  <div className="space-y-4 text-xs">
                    <div className="rounded-lg border border-[#1E2E47] bg-[#0D182A] p-3.5">
                      <p className="font-mono text-[9px] text-slate-400">TARGET WINDOW</p>
                      <p className="mt-1 font-semibold text-white">
                        {triageAnalysis.estimatedResponseWindow}
                      </p>
                      <p className="mt-2 font-mono text-[9px] text-slate-400">CONFIDENCE</p>
                      <p className="mt-0.5 font-mono font-semibold tabular-nums text-sky-300">
                        {triageAnalysis.confidence}% (local heuristic)
                      </p>
                    </div>

                    <div>
                      <p className="font-mono text-[10px] text-slate-400">ACTION CHECKLIST</p>
                      <ul className="mt-2 space-y-2 text-slate-300">
                        {triageAnalysis.recommendedActions.map((step, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Link
                      to={`/ai-intelligence?incident=${selectedIncident.id}`}
                      className="inline-flex min-h-[36px] w-full items-center justify-center gap-2 rounded-md border border-[#1E2E47] bg-[#111C2E] px-3 text-xs font-medium text-sky-200 hover:bg-[#17253B]"
                    >
                      <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                      Open Full AI Analyzer
                    </Link>
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
};
