import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Check,
  Crosshair,
  Globe,
  Loader2,
  MapPin,
  Moon,
  Navigation,
  PencilRuler,
  Phone,
  RotateCcw,
  Route,
  Search,
  Square,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { MAP_CONFIG, PRIMARY_RESCUE_CONTACT } from '../../config/env';
import {
  KOLKATA_LANDMARKS,
  MEDICAL_CAMPS,
} from '../../ecc/demoData';
import {
  NearestResponderMatch,
  PlaceSearchResult,
  ReverseGeocodeResult,
  RouteResult,
  distanceKm,
  fetchOsrmRoute,
  findNearestRescueUnit,
  formatDisplayPhoneNumber,
  isValidLatLng,
  resolveResponderForIncident,
  reverseGeocodeNominatim,
  sanitizePhoneHref,
  searchPlacesNominatim,
} from '../../ecc/geoUtils';
import {
  assessGpsAccuracy,
  getDeviceClientId,
  publishLiveLocation,
  validateGpsFix,
  withdrawLiveLocation,
  type LiveLocationRole,
  type PublicLiveLocation,
  type StructuredAddress,
} from '../../services/liveLocationClient';
import {
  EccBlockedRoad,
  EccDisasterZone,
  EccIncident,
  EccMapLayersState,
  EccResponderUnit,
} from '../../ecc/types';
import { SEVERITY_COLORS } from './StatusBadge';
import { MapLayers } from './MapLayers';

type DrawMode = 'none' | 'zone' | 'road';

interface DisasterMapProps {
  incidents: EccIncident[];
  responders: EccResponderUnit[];
  liveLocations?: PublicLiveLocation[];
  disasterZones: EccDisasterZone[];
  blockedRoads: EccBlockedRoad[];
  onAddZone: (zone: EccDisasterZone) => void;
  onUpdateZoneName: (id: string, name: string) => void;
  onDeleteZone: (id: string) => void;
  onAddRoad: (road: EccBlockedRoad) => void;
  onUpdateRoadName: (id: string, name: string) => void;
  onDeleteRoad: (id: string) => void;
  onResetOverlays: () => void;
  selectedId: string | null;
  onSelectIncident: (id: string) => void;
  layers: EccMapLayersState;
  onToggleLayer: (key: keyof EccMapLayersState) => void;
  resetTrigger: number;
  onCreateSosAtLocation?: (lat: number, lng: number, address: string) => void;
  onRouteInfoChange?: (
    info: { incidentId: string; match: NearestResponderMatch; route: RouteResult } | null
  ) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function markerGlyph(inc: EccIncident): string {
  const c = inc.category;
  if (c === 'Building Fire' || c === 'Fire') return 'F';
  if (c === 'Urban Flood' || c === 'Waterlogging') return 'W';
  if (c === 'Medical Emergency') return 'M';
  if (c === 'Road Accident') return 'R';
  if (c === 'Power Outage') return 'P';
  if (c === 'Missing Person') return '?';
  if (c === 'Rescue Request') return 'S';
  if (c === 'Crowd Surge') return 'C';
  return 'N';
}

function buildTileLayer(
  useDark: boolean,
  forceOsmFallback: boolean,
  onFallbackToOsm?: () => void
): L.TileLayer {
  const cfg = forceOsmFallback
    ? MAP_CONFIG.getOsmFallbackConfig()
    : MAP_CONFIG.getTileLayerConfig(useDark);
  const layer = L.tileLayer(cfg.url, {
    attribution: cfg.attribution,
    maxZoom: cfg.maxZoom,
    minZoom: 2,
    noWrap: false,
  });

  if (!forceOsmFallback && onFallbackToOsm) {
    let errorCount = 0;
    let triggered = false;
    layer.on('tileerror', () => {
      errorCount += 1;
      if (!triggered && errorCount >= 4) {
        triggered = true;
        onFallbackToOsm();
      }
    });
  }

  return layer;
}

function isMapSized(map: L.Map): boolean {
  const el = map.getContainer();
  if (!el || el.clientWidth <= 0 || el.clientHeight <= 0) return false;
  const size = map.getSize();
  return Number.isFinite(size.x) && Number.isFinite(size.y) && size.x > 0 && size.y > 0;
}

export const DisasterMap: React.FC<DisasterMapProps> = ({
  incidents,
  responders,
  liveLocations = [],
  disasterZones,
  blockedRoads,
  onAddZone,
  onUpdateZoneName,
  onDeleteZone,
  onAddRoad,
  onUpdateRoadName,
  onDeleteRoad,
  onResetOverlays,
  selectedId,
  onSelectIncident,
  layers,
  onToggleLayer,
  resetTrigger,
  onCreateSosAtLocation,
  onRouteInfoChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const [tileFallbackActive, setTileFallbackActive] = useState(false);

  // Global place search & quick jump state
  const [jumpQuery, setJumpQuery] = useState('');
  const [jumpOpen, setJumpOpen] = useState(false);
  const [globalResults, setGlobalResults] = useState<PlaceSearchResult[]>([]);
  const [globalSearching, setGlobalSearching] = useState(false);
  const [globalSearchError, setGlobalSearchError] = useState(false);

  // Overlay editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [drawMode, setDrawMode] = useState<DrawMode>('none');
  const [draftPoints, setDraftPoints] = useState<[number, number][]>([]);
  const [draftName, setDraftName] = useState('');
  const [draftColor, setDraftColor] = useState('#FF9B42');
  const [editingOverlay, setEditingOverlay] = useState<{
    kind: 'zone' | 'road';
    id: string;
    name: string;
  } | null>(null);

  // Real-time device GPS state (strictly separate from manual map clicks & incidents)
  const myClientIdRef = useRef<string>(getDeviceClientId());
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'ready' | 'error'>('idle');
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string>('');
  const [isTracking, setIsTracking] = useState(false);
  const [showGpsPrompt, setShowGpsPrompt] = useState(true);
  const [sharingLive, setSharingLive] = useState(false);
  const [shareRole, setShareRole] = useState<LiveLocationRole>('user');
  const [shareName, setShareName] = useState('');
  const [shareTeamType, setShareTeamType] = useState('Flood Rescue');
  const [sharePhone, setSharePhone] = useState('');
  const [shareError, setShareError] = useState('');
  const [sharePanelOpen, setSharePanelOpen] = useState(false);
  const sharingConfigRef = useRef({
    sharingLive: false,
    shareRole: 'user' as LiveLocationRole,
    shareName: '',
    shareTeamType: 'Flood Rescue',
    sharePhone: '',
  });
  sharingConfigRef.current = {
    sharingLive,
    shareRole,
    shareName,
    shareTeamType,
    sharePhone,
  };

  const watchIdRef = useRef<number | null>(null);
  const hasCenteredFirstWatchFixRef = useRef(false);
  const lastGeocodedGpsRef = useRef<{ lat: number; lng: number } | null>(null);
  const geocodeAbortRef = useRef<AbortController | null>(null);
  const geocodeSeqRef = useRef(0);
  const [userPin, setUserPin] = useState<{
    lat: number;
    lng: number;
    accuracy?: number;
    label: string;
    address?: ReverseGeocodeResult | null;
    source: 'gps' | 'click';
    loadingAddress: boolean;
    updatedAt?: number;
  } | null>(null);

  // Live OSRM route cache keyed by rounded coordinates
  const routeCacheRef = useRef<Map<string, RouteResult>>(new Map());
  const [routeRevision, setRouteRevision] = useState(0);

  const drawModeRef = useRef<DrawMode>('none');
  drawModeRef.current = drawMode;

  const overlayGroupsRef = useRef<{
    zones: L.LayerGroup;
    heatmap: L.LayerGroup;
    roads: L.LayerGroup;
    routes: L.LayerGroup;
    events: L.LayerGroup;
    responders: L.LayerGroup;
    liveUsers: L.LayerGroup;
    clusters: L.LayerGroup;
    incidents: L.LayerGroup;
    userPin: L.LayerGroup;
    draft: L.LayerGroup;
  } | null>(null);

  const safeFlyTo = (lat: number, lng: number, zoom: number) => {
    const map = mapRef.current;
    if (!map || !isValidLatLng(lat, lng)) return;
    map.stop();
    map.invalidateSize({ animate: false });
    const currentCenter = map.getCenter();
    const canAnimate =
      isMapSized(map) &&
      Number.isFinite(map.getZoom()) &&
      isValidLatLng(currentCenter?.lat, currentCenter?.lng);
    if (canAnimate) {
      try {
        map.flyTo([lat, lng], zoom, { duration: 0.65 });
      } catch {
        map.setView([lat, lng], zoom, { animate: false });
      }
    } else {
      map.setView([lat, lng], zoom, { animate: false });
    }
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    // Neutral global default view; fit to existing incident coordinates if available (no hardcoded city lock)
    const map = L.map(containerRef.current, {
      center: MAP_CONFIG.worldCenter,
      zoom: MAP_CONFIG.worldZoom,
      minZoom: 2,
      maxZoom: 19,
      worldCopyJump: true,
      zoomControl: false,
      preferCanvas: true,
    });

    const validIncidentPts = incidents
      .filter((i) => isValidLatLng(i.latitude, i.longitude))
      .map((i) => [i.latitude, i.longitude] as [number, number]);
    if (validIncidentPts.length > 0) {
      const bounds = L.latLngBounds(validIncidentPts);
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 12, animate: false });
    }

    L.control.zoom({ position: 'topright' }).addTo(map);

    const tiles = buildTileLayer(layers.darkBasemap, tileFallbackActive, () => {
      setTileFallbackActive(true);
    }).addTo(map);

    tileLayerRef.current = tiles;
    overlayGroupsRef.current = {
      zones: L.layerGroup().addTo(map),
      heatmap: L.layerGroup().addTo(map),
      roads: L.layerGroup().addTo(map),
      routes: L.layerGroup().addTo(map),
      events: L.layerGroup().addTo(map),
      responders: L.layerGroup().addTo(map),
      liveUsers: L.layerGroup().addTo(map),
      clusters: L.layerGroup().addTo(map),
      incidents: L.layerGroup().addTo(map),
      userPin: L.layerGroup().addTo(map),
      draft: L.layerGroup().addTo(map),
    };

    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      if (!isValidLatLng(lat, lng)) return;
      if (drawModeRef.current !== 'none') {
        setDraftPoints((prev) => [...prev, [lat, lng]]);
        return;
      }
      // Manual map click pin (distinct from real device GPS; aborts stale reverse-geocode requests)
      setGpsErrorMsg('');
      setGpsStatus('ready');
      setShowGpsPrompt(false);
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
        setIsTracking(false);
      }
      geocodeAbortRef.current?.abort();
      const ctrl = new AbortController();
      geocodeAbortRef.current = ctrl;
      const seq = ++geocodeSeqRef.current;

      setUserPin({
        lat,
        lng,
        label: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        address: null,
        source: 'click',
        loadingAddress: true,
        updatedAt: Date.now(),
      });
      void reverseGeocodeNominatim(lat, lng, ctrl.signal).then((geo) => {
        if (seq !== geocodeSeqRef.current || ctrl.signal.aborted) return;
        setUserPin((curr) =>
          curr &&
          curr.source === 'click' &&
          Math.abs(curr.lat - lat) < 0.0001 &&
          Math.abs(curr.lng - lng) < 0.0001
            ? { ...curr, label: geo.shortName, address: geo, loadingAddress: false }
            : curr
        );
      });
    });

    mapRef.current = map;

    // Ensure proper sizing on mount (covers hidden tabs, split layouts, and font loads)
    const rafId = window.requestAnimationFrame(() => {
      if (mapRef.current) mapRef.current.invalidateSize({ animate: false });
    });
    const mountTimer = window.setTimeout(() => {
      if (mapRef.current) mapRef.current.invalidateSize({ animate: false });
    }, 200);

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        map.invalidateSize({ animate: false });
      }
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(mountTimer);
      resizeObserver.disconnect();
      geocodeAbortRef.current?.abort();
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      if (sharingConfigRef.current.sharingLive) {
        void withdrawLiveLocation(myClientIdRef.current);
      }
      map.stop();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayGroupsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch basemap tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    tileLayerRef.current = buildTileLayer(layers.darkBasemap, tileFallbackActive, () => {
      setTileFallbackActive(true);
    }).addTo(map);
  }, [layers.darkBasemap, tileFallbackActive]);

  // Reset view trigger — fit active incidents worldwide or neutral global view
  useEffect(() => {
    if (!resetTrigger) return;
    const map = mapRef.current;
    if (!map) return;
    const validPts = incidents
      .filter((i) => isValidLatLng(i.latitude, i.longitude))
      .map((i) => [i.latitude, i.longitude] as [number, number]);
    if (validPts.length > 0) {
      map.stop();
      map.fitBounds(L.latLngBounds(validPts), { padding: [48, 48], maxZoom: 12, animate: true });
    } else {
      safeFlyTo(MAP_CONFIG.worldCenter[0], MAP_CONFIG.worldCenter[1], MAP_CONFIG.worldZoom);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetTrigger]);

  // Smoothly fly/pan toward selected incident anywhere worldwide
  useEffect(() => {
    const map = mapRef.current;
    if (!selectedId || !map || drawMode !== 'none') return;
    const target = incidents.find((i) => i.id === selectedId);
    if (!target || !isValidLatLng(target.latitude, target.longitude)) return;

    const currentCenter = map.getCenter();
    const currentZoom = Number.isFinite(map.getZoom()) ? map.getZoom() : MAP_CONFIG.defaultZoom;
    const distDeg = Math.hypot(
      (currentCenter?.lat ?? target.latitude) - target.latitude,
      (currentCenter?.lng ?? target.longitude) - target.longitude
    );
    if (distDeg > 0.25) {
      safeFlyTo(target.latitude, target.longitude, Math.max(12, Math.min(currentZoom, 14)));
      return;
    }

    map.stop();
    map.invalidateSize({ animate: false });
    if (isMapSized(map) && Number.isFinite(map.getZoom())) {
      try {
        map.panTo([target.latitude, target.longitude], { animate: true, duration: 0.45 });
      } catch {
        map.setView([target.latitude, target.longitude], currentZoom, { animate: false });
      }
    } else {
      map.setView([target.latitude, target.longitude], currentZoom, { animate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, incidents, drawMode]);

  // Nearest responder to active GPS / clicked pin
  const userPinMatch = useMemo(() => {
    if (!userPin) return null;
    return findNearestRescueUnit(userPin.lat, userPin.lng, responders);
  }, [userPin, responders]);

  // Fetch & cache live OSRM road routes for active dispatches, selected incident, and user GPS pin
  useEffect(() => {
    const routePairs: Array<{ fromLat: number; fromLng: number; toLat: number; toLng: number }> = [];

    if (layers.routeLines) {
      incidents
        .filter(
          (inc) =>
            inc.status !== 'resolved' &&
            (inc.status === 'dispatched' ||
              inc.status === 'transferring' ||
              Boolean(inc.assignedResponderId) ||
              inc.id === selectedId)
        )
        .forEach((inc) => {
          const match = resolveResponderForIncident(inc, responders);
          if (match) {
            routePairs.push({
              fromLat: match.unit.latitude,
              fromLng: match.unit.longitude,
              toLat: inc.latitude,
              toLng: inc.longitude,
            });
          }
        });
    }

    if (userPin && userPinMatch) {
      routePairs.push({
        fromLat: userPinMatch.unit.latitude,
        fromLng: userPinMatch.unit.longitude,
        toLat: userPin.lat,
        toLng: userPin.lng,
      });
    }

    let cancelled = false;
    const toFetch = routePairs.filter((p) => {
      const key = `${p.fromLat.toFixed(4)},${p.fromLng.toFixed(4)}->${p.toLat.toFixed(4)},${p.toLng.toFixed(4)}`;
      return !routeCacheRef.current.has(key);
    });

    if (toFetch.length === 0) return;

    Promise.all(
      toFetch.map(async (p) => {
        const key = `${p.fromLat.toFixed(4)},${p.fromLng.toFixed(4)}->${p.toLat.toFixed(4)},${p.toLng.toFixed(4)}`;
        const result = await fetchOsrmRoute(p.fromLat, p.fromLng, p.toLat, p.toLng);
        routeCacheRef.current.set(key, result);
      })
    ).then(() => {
      if (!cancelled) {
        setRouteRevision((r) => r + 1);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [incidents, responders, selectedId, layers.routeLines, userPin, userPinMatch]);

  // Emit live route info for the selected incident to IncidentDetails
  useEffect(() => {
    if (!onRouteInfoChange) return;
    if (!selectedId) {
      onRouteInfoChange(null);
      return;
    }
    const inc = incidents.find((i) => i.id === selectedId);
    if (!inc) {
      onRouteInfoChange(null);
      return;
    }
    const match = resolveResponderForIncident(inc, responders);
    if (!match) {
      onRouteInfoChange(null);
      return;
    }
    const key = `${match.unit.latitude.toFixed(4)},${match.unit.longitude.toFixed(4)}->${inc.latitude.toFixed(4)},${inc.longitude.toFixed(4)}`;
    const cached = routeCacheRef.current.get(key);
    const fallbackRoute: RouteResult = {
      coords: [
        [match.unit.latitude, match.unit.longitude],
        [inc.latitude, inc.longitude],
      ],
      distanceKm: match.km,
      etaMin: match.etaMin,
      source: 'fallback',
    };
    onRouteInfoChange({
      incidentId: inc.id,
      match,
      route: cached ?? fallbackRoute,
    });
  }, [selectedId, incidents, responders, routeRevision, onRouteInfoChange]);

  // Render map overlays
  useEffect(() => {
    const groups = overlayGroupsRef.current;
    if (!groups) return;

    Object.entries(groups).forEach(([key, g]) => {
      if (key !== 'draft') g.clearLayers();
    });

    // Disaster zones
    if (layers.disasterZones) {
      disasterZones.forEach((zone) => {
        if (!Array.isArray(zone.coords) || zone.coords.length < 3) return;
        L.polygon(zone.coords, {
          color: zone.color,
          weight: zone.isCustom ? 2.25 : 1.75,
          dashArray: zone.isCustom ? '4 4' : '6 5',
          fillColor: zone.fill,
          fillOpacity: zone.isCustom ? 0.28 : 0.22,
        })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.4">
              <strong style="color:${escapeHtml(zone.color)}">${escapeHtml(zone.name)}</strong><br/>
              <span style="color:#94a3b8">${zone.isCustom ? 'Custom operator zone' : 'Disaster zone overlay'}</span>
            </div>`
          )
          .addTo(groups.zones);
      });
    }

    // Heatmap
    if (layers.heatmap) {
      incidents.forEach((inc) => {
        if (!isValidLatLng(inc.latitude, inc.longitude)) return;
        const radius =
          inc.severity === 'critical'
            ? 1450
            : inc.severity === 'high'
            ? 1100
            : inc.severity === 'medium'
            ? 850
            : 600;
        const fillColor =
          inc.severity === 'critical'
            ? '#FF4545'
            : inc.severity === 'high'
            ? '#FF9B42'
            : inc.severity === 'medium'
            ? '#F5CE55'
            : '#16C7F4';

        L.circle([inc.latitude, inc.longitude], {
          radius,
          stroke: false,
          fillColor,
          fillOpacity: inc.severity === 'critical' ? 0.22 : 0.14,
          interactive: false,
        }).addTo(groups.heatmap);
      });
    }

    // Blocked roads
    if (layers.blockedRoads) {
      blockedRoads.forEach((road) => {
        if (!Array.isArray(road.coords) || road.coords.length < 2) return;
        L.polyline(road.coords, {
          color: '#FF4545',
          weight: road.isCustom ? 4 : 3.5,
          dashArray: '7 7',
          opacity: 0.88,
        })
          .bindPopup(
            `<div style="font-size:12px">
              <strong style="color:#FF6B6B">Blocked Corridor</strong><br/>
              <span>${escapeHtml(road.name)}</span>
            </div>`
          )
          .addTo(groups.roads);
      });
    }

    const isLight = !layers.darkBasemap;
    const tooltipClass = isLight ? 'ecc-stage-label-light' : 'ecc-stage-label';
    const badgeBg = isLight ? 'rgba(255,255,255,0.96)' : 'rgba(5,11,22,0.94)';
    const badgeShadow = isLight
      ? '0 4px 12px rgba(15,23,42,0.18)'
      : '0 4px 12px rgba(0,0,0,0.6)';

    // Live Responder-to-Incident Route Lines (OSRM with dashed straight-line fallback)
    if (layers.routeLines) {
      const activeDispatches = incidents.filter(
        (inc) =>
          inc.status !== 'resolved' &&
          (inc.status === 'dispatched' ||
            inc.status === 'transferring' ||
            Boolean(inc.assignedResponderId) ||
            inc.id === selectedId)
      );

      activeDispatches.forEach((inc) => {
        const match = resolveResponderForIncident(inc, responders);
        if (!match) return;
        const isSelected = inc.id === selectedId;
        const key = `${match.unit.latitude.toFixed(4)},${match.unit.longitude.toFixed(4)}->${inc.latitude.toFixed(4)},${inc.longitude.toFixed(4)}`;
        const cached = routeCacheRef.current.get(key);
        const routeCoords: [number, number][] = cached?.coords ?? [
          [match.unit.latitude, match.unit.longitude],
          [inc.latitude, inc.longitude],
        ];
        const routeKm = cached?.distanceKm ?? match.km;
        const routeEta = cached?.etaMin ?? match.etaMin;
        const isOsrm = cached?.source === 'osrm';

        const color = isSelected
          ? isLight
            ? '#0284C7'
            : '#16C7F4'
          : isLight
          ? '#059669'
          : '#20D6A0';

        // Crisp white/dark casing for high contrast on Light & Dark maps
        if (isSelected) {
          L.polyline(routeCoords, {
            color: isLight ? '#FFFFFF' : '#050B16',
            weight: 7,
            opacity: 0.85,
            interactive: false,
          }).addTo(groups.routes);
        }

        L.polyline(routeCoords, {
          color,
          weight: isSelected ? 4.25 : 2.75,
          dashArray: isOsrm ? undefined : '8 6',
          opacity: isSelected ? 0.96 : 0.72,
        })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.45">
              <strong style="color:${color}">${escapeHtml(match.unit.name)} → ${escapeHtml(inc.id)}</strong><br/>
              <span>${routeKm.toFixed(1)} km · ETA ${
                routeEta === 0 ? 'On Scene' : `${routeEta} min`
              } (${isOsrm ? 'OSRM Road' : 'Direct Est.'})</span><br/>
              <span style="opacity:0.78">${escapeHtml(inc.locationName)}</span>
            </div>`
          )
          .addTo(groups.routes);

        if (isSelected || inc.status === 'dispatched') {
          const midIdx = Math.floor(routeCoords.length / 2);
          const midPt = routeCoords[midIdx] ?? [
            (match.unit.latitude + inc.latitude) / 2,
            (match.unit.longitude + inc.longitude) / 2,
          ];
          const etaLabel =
            routeEta === 0
              ? 'ON SCENE'
              : `ETA ${routeEta}m · ${routeKm.toFixed(1)}km · ${isOsrm ? 'OSRM' : 'EST'}`;
          const badgeIcon = L.divIcon({
            className: 'ecc-route-eta',
            html: `<div style="
              white-space:nowrap;
              padding:2px 7px;
              border-radius:4px;
              background:${badgeBg};
              border:1.5px solid ${color};
              color:${color};
              font-family:IBM Plex Mono,monospace;
              font-size:9px;
              font-weight:700;
              box-shadow:${badgeShadow};
            ">${escapeHtml(etaLabel)}</div>`,
            iconSize: [0, 0],
            iconAnchor: [52, 10],
          });
          L.marker(midPt, { icon: badgeIcon, interactive: false }).addTo(groups.routes);
        }
      });
    }

    // Event Medical & Relief Camps
    if (layers.eventLayers) {
      MEDICAL_CAMPS.forEach((site) => {
        if (!isValidLatLng(site.lat, site.lng)) return;
        const icon = L.divIcon({
          className: 'ecc-event-pin',
          html: `<div style="
            width:22px;height:22px;border-radius:9999px;
            background:#9333EA;border:2px solid #FFFFFF;
            color:#FFFFFF;font-family:IBM Plex Mono,monospace;
            font-size:10px;font-weight:700;
            display:flex;align-items:center;justify-content:center;
            box-shadow:0 2px 10px rgba(147,51,234,0.45);
          ">E</div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });

        const marker = L.marker([site.lat, site.lng], { icon }).bindPopup(
          `<div style="font-size:12px;line-height:1.4">
            <strong style="color:#9333EA">${escapeHtml(site.name)}</strong><br/>
            <span style="opacity:0.78">${escapeHtml(site.kind)} · Simulated</span>
          </div>`
        );

        if (site.permanentLabel) {
          marker.bindTooltip(escapeHtml(site.name), {
            permanent: true,
            direction: 'bottom',
            offset: [0, 12],
            className: tooltipClass,
          });
        }

        marker.addTo(groups.events);
      });
    }

    // Responders (clearly distinguishes LIVE GPS teams from static base stations)
    if (layers.responders) {
      responders.forEach((unit) => {
        if (!isValidLatLng(unit.latitude, unit.longitude)) return;
        const isLive = Boolean(unit.isLiveGps);
        if (isLive && typeof unit.accuracy === 'number' && unit.accuracy > 0) {
          L.circle([unit.latitude, unit.longitude], {
            radius: Math.max(8, unit.accuracy),
            color: '#10B981',
            weight: 1.5,
            opacity: 0.65,
            fillColor: '#10B981',
            fillOpacity: 0.12,
            interactive: false,
          }).addTo(groups.responders);
        }
        const activeRing = isLive
          ? '0 0 0 3px #FFFFFF, 0 0 18px rgba(16,185,129,0.85)'
          : unit.status === 'En Route'
          ? '0 0 0 2px #16C7F4, 0 0 14px rgba(22,199,244,0.6)'
          : '0 0 12px rgba(32,214,160,0.5)';
        const size = isLive ? 28 : 24;
        const icon = L.divIcon({
          className: isLive ? 'ecc-responder-live' : 'ecc-responder-pin',
          html: `<div style="
            width:${size}px;height:${size}px;border-radius:9999px;
            background:${isLive ? '#10B981' : unit.status === 'En Route' ? '#16C7F4' : '#20D6A0'};
            border:2px solid #050B16;
            color:#050B16;font-family:IBM Plex Mono,monospace;
            font-size:10px;font-weight:800;
            display:flex;align-items:center;justify-content:center;
            box-shadow:${activeRing};
          ">${unit.type === 'Fire' ? 'F' : unit.type === 'Medical' ? 'M' : unit.type === 'Flood Rescue' ? 'B' : 'R'}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const accInfo =
          isLive && typeof unit.accuracy === 'number' ? ` · ±${Math.round(unit.accuracy)}m` : '';
        const marker = L.marker([unit.latitude, unit.longitude], {
          icon,
          zIndexOffset: isLive ? 950 : 400,
        }).bindPopup(
          `<div style="font-size:12px;line-height:1.45">
            <strong style="color:${isLive ? '#10B981' : '#20D6A0'}">${escapeHtml(unit.name)}</strong><br/>
            <span style="color:#cbd5e1">${escapeHtml(unit.type)} · ${
              isLive ? 'LIVE GPS TEAM' : 'Static Base Station'
            }${escapeHtml(accInfo)}</span><br/>
            <span style="color:#94a3b8">${escapeHtml(unit.locationName)}</span><br/>
            <span style="font-family:IBM Plex Mono,monospace;font-size:10px;color:#64748b">${unit.latitude.toFixed(
              5
            )}, ${unit.longitude.toFixed(5)}</span>
          </div>`
        );
        if (isLive) {
          marker.bindTooltip(escapeHtml(`TEAM: ${unit.name}${accInfo}`), {
            permanent: true,
            direction: 'bottom',
            offset: [0, 16],
            className: tooltipClass,
          });
        }
        marker.addTo(groups.responders);
      });
    }

    // Distinct live markers for OTHER connected users sharing real device GPS
    liveLocations.forEach((loc) => {
      if (loc.role !== 'user') return;
      if (loc.clientId === myClientIdRef.current) return;
      if (!isValidLatLng(loc.latitude, loc.longitude)) return;

      if (loc.accuracy > 0) {
        L.circle([loc.latitude, loc.longitude], {
          radius: Math.max(8, loc.accuracy),
          color: '#A855F7',
          weight: 1.5,
          opacity: 0.55,
          fillColor: '#A855F7',
          fillOpacity: 0.12,
          interactive: false,
        }).addTo(groups.liveUsers);
      }

      const initials = (loc.displayName || 'U')
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
      const userIcon = L.divIcon({
        className: 'ecc-remote-user-pin',
        html: `<div style="
          width:24px;height:24px;border-radius:9999px;
          background:#9333EA;border:2.5px solid #FFFFFF;
          color:#FFFFFF;font-family:IBM Plex Mono,monospace;
          font-size:9px;font-weight:800;
          display:flex;align-items:center;justify-content:center;
          box-shadow:0 0 0 4px rgba(147,51,234,0.28),0 3px 10px rgba(15,23,42,0.5);
        ">${escapeHtml(initials)}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      const addrLabel = loc.address?.shortName || `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`;
      const districtLine = [loc.address?.district, loc.address?.state, loc.address?.country]
        .filter(Boolean)
        .join(', ');
      L.marker([loc.latitude, loc.longitude], { icon: userIcon, zIndexOffset: 880 })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.45">
            <strong style="color:#C084FC">${escapeHtml(loc.displayName)} (Live User)</strong><br/>
            <span>${escapeHtml(addrLabel)}</span><br/>
            ${districtLine ? `<span style="color:#94a3b8">${escapeHtml(districtLine)}</span><br/>` : ''}
            <span style="font-family:IBM Plex Mono,monospace;font-size:10px;color:#64748b">${loc.latitude.toFixed(
              6
            )}, ${loc.longitude.toFixed(6)} (±${Math.round(loc.accuracy)}m)</span>
          </div>`
        )
        .bindTooltip(escapeHtml(`${loc.displayName} (±${Math.round(loc.accuracy)}m)`), {
          permanent: true,
          direction: 'top',
          offset: [0, -14],
          className: tooltipClass,
        })
        .addTo(groups.liveUsers);
    });

    // Dynamic zone cluster counters
    if (layers.clusters && incidents.length > 0) {
      const buckets = new Map<string, { lat: number; lng: number; count: number }>();
      incidents.forEach((inc) => {
        if (!isValidLatLng(inc.latitude, inc.longitude)) return;
        const latKey = Math.round(inc.latitude * 40) / 40;
        const lngKey = Math.round(inc.longitude * 40) / 40;
        const key = `${latKey}:${lngKey}`;
        const prev = buckets.get(key);
        if (prev) {
          prev.lat = (prev.lat * prev.count + inc.latitude) / (prev.count + 1);
          prev.lng = (prev.lng * prev.count + inc.longitude) / (prev.count + 1);
          prev.count += 1;
        } else {
          buckets.set(key, { lat: inc.latitude, lng: inc.longitude, count: 1 });
        }
      });

      buckets.forEach((bucket) => {
        if (bucket.count < 2) return;
        const icon = L.divIcon({
          className: 'ecc-cluster-badge',
          html: `<div style="
            width:32px;height:32px;border-radius:9999px;
            background:rgba(22,199,244,0.18);
            border:1.5px solid #16C7F4;
            color:#E8EEF7;font-family:IBM Plex Mono,monospace;
            font-size:11px;font-weight:700;
            display:flex;align-items:center;justify-content:center;
            box-shadow:0 0 18px rgba(22,199,244,0.35);
          ">${bucket.count}</div>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        });

        L.marker([bucket.lat + 0.0025, bucket.lng + 0.0025], {
          icon,
          interactive: false,
        }).addTo(groups.clusters);
      });
    }

    // Incident pins
    if (layers.incidents) {
      incidents.forEach((inc) => {
        if (!isValidLatLng(inc.latitude, inc.longitude)) return;
        const color = SEVERITY_COLORS[inc.severity].hex;
        const isSelected = inc.id === selectedId;
        const size = isSelected ? 30 : 24;
        const glyph = markerGlyph(inc);
        const ring = isSelected
          ? `0 0 0 3px #E8EEF7, 0 0 18px ${color}`
          : `0 0 12px ${color}99`;

        const icon = L.divIcon({
          className: 'ecc-incident-pin',
          html: `<div style="
            width:${size}px;height:${size}px;border-radius:9999px;
            background:${color};border:2px solid #050B16;
            color:#050B16;font-family:IBM Plex Mono,monospace;
            font-size:${isSelected ? 12 : 10}px;font-weight:800;
            display:flex;align-items:center;justify-content:center;
            box-shadow:${ring};
            transition:transform 0.15s ease;
          ">${glyph}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const marker = L.marker([inc.latitude, inc.longitude], {
          icon,
          zIndexOffset: isSelected ? 900 : inc.severity === 'critical' ? 500 : 100,
        })
          .on('click', () => {
            if (drawModeRef.current === 'none') {
              onSelectIncident(inc.id);
            }
          })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.45;min-width:170px">
              <div style="font-family:IBM Plex Mono,monospace;font-size:10px;color:${color};font-weight:700">
                ${escapeHtml(inc.id)} · ${escapeHtml(inc.severity.toUpperCase())}
              </div>
              <div style="font-weight:600;color:#E8EEF7;margin-top:2px">${escapeHtml(inc.title)}</div>
              <div style="color:#94a3b8;font-size:11px;margin-top:2px">${escapeHtml(inc.locationName)}</div>
            </div>`
          );

        if (isSelected) {
          marker.bindTooltip(escapeHtml(inc.locationName), {
            permanent: true,
            direction: 'top',
            offset: [0, -18],
            className: tooltipClass,
          });
        }

        marker.addTo(groups.incidents);
      });
    }

    // Real-time Blue GPS Location Marker + Accuracy Circle (distinct from incident & responder markers)
    if (userPin && isValidLatLng(userPin.lat, userPin.lng)) {
      if (userPin.source === 'gps') {
        const accuracyMeters =
          typeof userPin.accuracy === 'number' && Number.isFinite(userPin.accuracy) && userPin.accuracy > 0
            ? userPin.accuracy
            : 25;

        L.circle([userPin.lat, userPin.lng], {
          radius: Math.max(5, accuracyMeters),
          color: '#2563EB',
          weight: 1.75,
          opacity: 0.72,
          fillColor: '#3B82F6',
          fillOpacity: 0.16,
          interactive: false,
        }).addTo(groups.userPin);
      }

      const isGps = userPin.source === 'gps';
      const pinIcon = L.divIcon({
        className: isGps ? 'ecc-gps-pin-live' : 'ecc-manual-pin',
        html: isGps
          ? `<div style="position:relative;width:22px;height:22px;display:flex;align-items:center;justify-content:center;">
              <div style="position:absolute;inset:-6px;border-radius:9999px;background:rgba(59,130,246,0.28);animation:ping 2s cubic-bezier(0,0,0.2,1) infinite;"></div>
              <div style="width:18px;height:18px;border-radius:9999px;background:#2563EB;border:3px solid #FFFFFF;box-shadow:0 0 0 4px rgba(37,99,235,0.3),0 3px 10px rgba(15,23,42,0.5);"></div>
            </div>`
          : `<div style="
              width:26px;height:26px;border-radius:9999px;
              background:#6366F1;border:2.5px solid #FFFFFF;
              color:#FFFFFF;font-family:IBM Plex Mono,monospace;
              font-size:10px;font-weight:800;
              display:flex;align-items:center;justify-content:center;
              box-shadow:0 0 0 5px rgba(99,102,241,0.25),0 4px 12px rgba(15,23,42,0.45);
            ">P</div>`,
        iconSize: isGps ? [22, 22] : [26, 26],
        iconAnchor: isGps ? [11, 11] : [13, 13],
      });

      const accuracySuffix =
        isGps && typeof userPin.accuracy === 'number'
          ? ` (±${Math.round(userPin.accuracy)}m)`
          : '';
      L.marker([userPin.lat, userPin.lng], { icon: pinIcon, zIndexOffset: 1050 })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.45">
            <strong style="color:${isGps ? '#2563EB' : '#6366F1'}">${
              isGps ? 'Your Real GPS Location' : 'Selected Map Point'
            }</strong><br/>
            <span>${escapeHtml(userPin.label)}</span><br/>
            <span style="font-family:IBM Plex Mono,monospace;font-size:10px;color:#64748b">${userPin.lat.toFixed(
              6
            )}, ${userPin.lng.toFixed(6)}${escapeHtml(accuracySuffix)}</span>
          </div>`
        )
        .bindTooltip(escapeHtml(isGps ? `You are here${accuracySuffix}` : userPin.label), {
          permanent: true,
          direction: 'top',
          offset: [0, -16],
          className: tooltipClass,
        })
        .addTo(groups.userPin);

      if (userPinMatch) {
        const key = `${userPinMatch.unit.latitude.toFixed(4)},${userPinMatch.unit.longitude.toFixed(4)}->${userPin.lat.toFixed(4)},${userPin.lng.toFixed(4)}`;
        const cached = routeCacheRef.current.get(key);
        const coords: [number, number][] = cached?.coords ?? [
          [userPinMatch.unit.latitude, userPinMatch.unit.longitude],
          [userPin.lat, userPin.lng],
        ];
        const isOsrm = cached?.source === 'osrm';
        const km = cached?.distanceKm ?? userPinMatch.km;
        const eta = cached?.etaMin ?? userPinMatch.etaMin;
        const routeColor = isLight ? '#0369A1' : '#38BDF8';

        L.polyline(coords, {
          color: isLight ? '#FFFFFF' : '#050B16',
          weight: 7,
          opacity: 0.85,
          interactive: false,
        }).addTo(groups.userPin);

        L.polyline(coords, {
          color: routeColor,
          weight: 4,
          dashArray: isOsrm ? undefined : '8 6',
          opacity: 0.96,
        }).addTo(groups.userPin);

        const midIdx = Math.floor(coords.length / 2);
        const midPt = coords[midIdx] ?? [
          (userPinMatch.unit.latitude + userPin.lat) / 2,
          (userPinMatch.unit.longitude + userPin.lng) / 2,
        ];
        L.marker(midPt, {
          icon: L.divIcon({
            className: 'ecc-route-eta',
            html: `<div style="
              white-space:nowrap;padding:2px 7px;border-radius:4px;
              background:${badgeBg};border:1.5px solid ${routeColor};color:${routeColor};
              font-family:IBM Plex Mono,monospace;font-size:9px;font-weight:700;
              box-shadow:${badgeShadow};
            ">${escapeHtml(`NEAREST ${eta}m · ${km.toFixed(1)}km`)}</div>`,
            iconSize: [0, 0],
            iconAnchor: [58, 10],
          }),
          interactive: false,
        }).addTo(groups.userPin);
      }
    }
  }, [
    incidents,
    responders,
    liveLocations,
    disasterZones,
    blockedRoads,
    selectedId,
    layers,
    onSelectIncident,
    userPin,
    userPinMatch,
    routeRevision,
  ]);

  // Render live drawing draft
  useEffect(() => {
    const draftGroup = overlayGroupsRef.current?.draft;
    if (!draftGroup) return;
    draftGroup.clearLayers();

    if (drawMode === 'none' || draftPoints.length === 0) return;

    draftPoints.forEach(([lat, lng], idx) => {
      L.circleMarker([lat, lng], {
        radius: 5,
        color: '#E8EEF7',
        weight: 2,
        fillColor: drawMode === 'zone' ? draftColor : '#FF4545',
        fillOpacity: 1,
      })
        .bindTooltip(`${idx + 1}`, { permanent: false })
        .addTo(draftGroup);
    });

    if (drawMode === 'zone' && draftPoints.length >= 2) {
      if (draftPoints.length >= 3) {
        L.polygon(draftPoints, {
          color: draftColor,
          weight: 2,
          dashArray: '5 5',
          fillColor: draftColor,
          fillOpacity: 0.2,
        }).addTo(draftGroup);
      } else {
        L.polyline(draftPoints, { color: draftColor, weight: 2, dashArray: '5 5' }).addTo(draftGroup);
      }
    } else if (drawMode === 'road' && draftPoints.length >= 2) {
      L.polyline(draftPoints, { color: '#FF4545', weight: 3.5, dashArray: '6 5' }).addTo(draftGroup);
    }
  }, [drawMode, draftPoints, draftColor]);

  // Debounced worldwide Nominatim place/country/city search
  useEffect(() => {
    const trimmed = jumpQuery.trim();
    if (trimmed.length < 2 || !jumpOpen) {
      setGlobalResults([]);
      setGlobalSearching(false);
      setGlobalSearchError(false);
      return;
    }

    const controller = new AbortController();
    setGlobalSearching(true);
    setGlobalSearchError(false);

    const timer = window.setTimeout(() => {
      void searchPlacesNominatim(trimmed, controller.signal).then((res) => {
        if (controller.signal.aborted) return;
        setGlobalResults(res.results);
        setGlobalSearchError(!res.ok);
        setGlobalSearching(false);
      });
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [jumpQuery, jumpOpen]);

  // Filtered landmark & incident jump results
  const jumpResults = useMemo(() => {
    const q = jumpQuery.trim().toLowerCase();
    const landmarkMatches = KOLKATA_LANDMARKS.filter(
      (l) => !q || l.name.toLowerCase().includes(q) || l.sector.toLowerCase().includes(q)
    ).slice(0, q ? 4 : 6);

    const incidentMatches = q
      ? incidents
          .filter(
            (i) =>
              i.id.toLowerCase().includes(q) ||
              i.title.toLowerCase().includes(q) ||
              i.locationName.toLowerCase().includes(q)
          )
          .slice(0, 4)
      : [];

    return { landmarkMatches, incidentMatches };
  }, [jumpQuery, incidents]);

  const handleSaveDraft = () => {
    if (drawMode === 'zone') {
      if (draftPoints.length < 3) return;
      onAddZone({
        id: `zone-${Date.now().toString(36)}`,
        name: draftName.trim() || `Custom Zone ${disasterZones.length + 1}`,
        mode: 'disaster',
        coords: draftPoints,
        color: draftColor,
        fill: draftColor,
        isCustom: true,
      });
    } else if (drawMode === 'road') {
      if (draftPoints.length < 2) return;
      onAddRoad({
        id: `road-${Date.now().toString(36)}`,
        name: draftName.trim() || `Blocked Road ${blockedRoads.length + 1}`,
        coords: draftPoints,
        isCustom: true,
      });
    }
    setDrawMode('none');
    setDraftPoints([]);
    setDraftName('');
  };

  const handleCancelDraft = () => {
    setDrawMode('none');
    setDraftPoints([]);
    setDraftName('');
  };

  const pushPinToServer = async (
    lat: number,
    lng: number,
    accuracy: number,
    heading: number | null,
    speed: number | null,
    address: StructuredAddress | null
  ) => {
    const cfg = sharingConfigRef.current;
    if (!cfg.sharingLive) return;
    try {
      setShareError('');
      await publishLiveLocation({
        clientId: myClientIdRef.current,
        role: cfg.shareRole,
        displayName:
          cfg.shareName.trim() ||
          (cfg.shareRole === 'rescue_team' ? 'Rescue Team Unit' : 'Field User'),
        teamType: cfg.shareRole === 'rescue_team' ? cfg.shareTeamType : undefined,
        phone: cfg.sharePhone.trim() || undefined,
        latitude: lat,
        longitude: lng,
        accuracy,
        heading,
        speed,
        address,
      });
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Unable to sync live location to server.');
    }
  };

  const applyRealGpsPosition = (pos: GeolocationPosition, recenterZoom: number | null) => {
    const lat = Number(pos.coords.latitude.toFixed(6));
    const lng = Number(pos.coords.longitude.toFixed(6));
    const accuracy = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined;
    const heading = Number.isFinite(pos.coords.heading) ? pos.coords.heading : null;
    const speed = Number.isFinite(pos.coords.speed) ? pos.coords.speed : null;

    const validation = validateGpsFix(lat, lng, accuracy);
    if (!validation.valid) {
      setGpsStatus('error');
      setGpsErrorMsg(validation.error ?? 'Device returned invalid GPS coordinates.');
      return;
    }

    setGpsStatus('ready');
    setGpsErrorMsg('');
    setShowGpsPrompt(false);

    const lastGeo = lastGeocodedGpsRef.current;
    const shouldGeocode = !lastGeo || distanceKm(lastGeo.lat, lastGeo.lng, lat, lng) > 0.025;

    setUserPin((prev) => ({
      lat,
      lng,
      accuracy,
      label:
        !shouldGeocode && prev?.source === 'gps' && prev.label
          ? prev.label
          : `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
      address: !shouldGeocode && prev?.source === 'gps' ? prev.address ?? null : null,
      source: 'gps',
      loadingAddress: shouldGeocode,
      updatedAt: Date.now(),
    }));

    if (recenterZoom !== null) {
      safeFlyTo(lat, lng, recenterZoom);
    } else if (mapRef.current) {
      mapRef.current.panTo([lat, lng], { animate: true, duration: 0.45 });
    }

    if (shouldGeocode) {
      lastGeocodedGpsRef.current = { lat, lng };
      geocodeAbortRef.current?.abort();
      const ctrl = new AbortController();
      geocodeAbortRef.current = ctrl;
      const seq = ++geocodeSeqRef.current;

      void reverseGeocodeNominatim(lat, lng, ctrl.signal).then((geo) => {
        if (seq !== geocodeSeqRef.current || ctrl.signal.aborted) return;
        setUserPin((curr) =>
          curr &&
          curr.source === 'gps' &&
          Math.abs(curr.lat - lat) < 0.0005 &&
          Math.abs(curr.lng - lng) < 0.0005
            ? { ...curr, label: geo.shortName, address: geo, loadingAddress: false }
            : curr
        );
        if (sharingConfigRef.current.sharingLive && accuracy !== undefined) {
          void pushPinToServer(lat, lng, accuracy, heading, speed, geo.ok ? geo : null);
        }
      });
    } else if (sharingConfigRef.current.sharingLive && accuracy !== undefined) {
      void pushPinToServer(lat, lng, accuracy, heading, speed, null);
    }
  };

  const formatGeolocationError = (err: GeolocationPositionError): string => {
    if (err.code === err.PERMISSION_DENIED) {
      return 'Location permission denied. Allow location access in your browser site settings to view your real GPS position.';
    }
    if (err.code === err.POSITION_UNAVAILABLE) {
      return 'GPS position unavailable. Check that device location services are turned on.';
    }
    if (err.code === err.TIMEOUT) {
      return 'GPS request timed out. Move near a window/outdoors for stronger signal and tap Locate Me again.';
    }
    return 'Unable to retrieve your device GPS position.';
  };

  const ensureGeolocationSupported = (): boolean => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsStatus('error');
      setGpsErrorMsg('Device GPS requires HTTPS or localhost. Open the app over HTTPS to enable location access.');
      return false;
    }
    if (!navigator.geolocation) {
      setGpsStatus('error');
      setGpsErrorMsg('Geolocation is not supported in this browser.');
      return false;
    }
    return true;
  };

  const handleLocateMe = () => {
    if (!ensureGeolocationSupported()) return;

    setGpsStatus('locating');
    setGpsErrorMsg('');
    setShowGpsPrompt(false);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyRealGpsPosition(pos, 16);
      },
      (err) => {
        setGpsStatus('error');
        setGpsErrorMsg(formatGeolocationError(err));
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  };

  const handleStartTracking = () => {
    if (!ensureGeolocationSupported()) return;
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    setGpsStatus('locating');
    setGpsErrorMsg('');
    setShowGpsPrompt(false);
    setIsTracking(true);
    hasCenteredFirstWatchFixRef.current = false;

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const shouldZoom = !hasCenteredFirstWatchFixRef.current;
        hasCenteredFirstWatchFixRef.current = true;
        applyRealGpsPosition(pos, shouldZoom ? 16 : null);
      },
      (err) => {
        setGpsStatus('error');
        setGpsErrorMsg(formatGeolocationError(err));
        if (err.code === err.PERMISSION_DENIED) {
          if (watchIdRef.current !== null) {
            navigator.geolocation.clearWatch(watchIdRef.current);
            watchIdRef.current = null;
          }
          setIsTracking(false);
          if (sharingConfigRef.current.sharingLive) {
            setSharingLive(false);
            void withdrawLiveLocation(myClientIdRef.current);
          }
        }
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
    watchIdRef.current = id;
  };

  const handleStopTracking = () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsTracking(false);
  };

  const handleEnableSharing = () => {
    if (!ensureGeolocationSupported()) return;
    setShareError('');
    setSharingLive(true);
    sharingConfigRef.current.sharingLive = true;

    if (userPin?.source === 'gps' && typeof userPin.accuracy === 'number') {
      void pushPinToServer(
        userPin.lat,
        userPin.lng,
        userPin.accuracy,
        null,
        null,
        userPin.address?.ok ? userPin.address : null
      );
    }
    if (!isTracking) {
      handleStartTracking();
    }
    setSharePanelOpen(false);
  };

  const handleStopSharing = () => {
    setSharingLive(false);
    sharingConfigRef.current.sharingLive = false;
    setShareError('');
    void withdrawLiveLocation(myClientIdRef.current);
  };

  const handleFlyToPlace = (place: PlaceSearchResult) => {
    const map = mapRef.current;
    if (map && place.boundingBox) {
      const [south, north, west, east] = place.boundingBox;
      if (isValidLatLng(south, west) && isValidLatLng(north, east)) {
        map.stop();
        map.flyToBounds(
          [
            [south, west],
            [north, east],
          ],
          { padding: [36, 36], maxZoom: 16, duration: 0.7 }
        );
      } else {
        safeFlyTo(place.lat, place.lng, 12);
      }
    } else {
      safeFlyTo(place.lat, place.lng, 12);
    }
    setJumpQuery(place.name);
    setJumpOpen(false);
  };

  const handleGlobalView = () => {
    safeFlyTo(MAP_CONFIG.worldCenter[0], MAP_CONFIG.worldCenter[1], MAP_CONFIG.worldZoom);
  };

  const userPinRoute = useMemo(() => {
    if (!userPin || !userPinMatch) return null;
    const key = `${userPinMatch.unit.latitude.toFixed(4)},${userPinMatch.unit.longitude.toFixed(4)}->${userPin.lat.toFixed(4)},${userPin.lng.toFixed(4)}`;
    return routeCacheRef.current.get(key) ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userPin, userPinMatch, routeRevision]);

  const basemapToneClass = layers.darkBasemap
    ? tileFallbackActive
      ? 'ecc-map-osm-fallback'
      : 'ecc-map-dark'
    : 'ecc-map-light';

  return (
    <div
      className={`ecc-map-canvas ${basemapToneClass} relative min-h-[420px] h-full w-full overflow-hidden ${
        layers.darkBasemap ? 'bg-[#050608]' : 'bg-[#eef2f6]'
      } ${drawMode !== 'none' ? '[&_.leaflet-container]:cursor-crosshair' : ''}`}
    >
      <div
        ref={containerRef}
        className="min-h-[420px] h-full w-full"
        aria-label="Interactive live rescue map"
      />

      {/* Top-Left: Global Place Search + Locate Me + Global View + Light/Dark Toggle + Overlay Editor */}
      <div className="pointer-events-none absolute top-3 left-3 z-[400] flex max-w-[calc(100%-64px)] flex-col gap-2 sm:max-w-[490px]">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <div className="relative min-w-[175px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8292A8]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={jumpQuery}
              onFocus={() => setJumpOpen(true)}
              onChange={(e) => {
                setJumpQuery(e.target.value);
                setJumpOpen(true);
              }}
              placeholder="Search country, city, landmark, or ID..."
              aria-label="Search countries, cities, landmarks, or incidents"
              className="h-[32px] w-full rounded-md border border-[#1D2B40] bg-[#050B16]/92 pr-7 pl-8 text-[11px] text-[#E8EEF7] placeholder:text-[#64748B] shadow-lg backdrop-blur-md focus:border-[#16C7F4] focus:outline-none"
            />
            {jumpQuery && (
              <button
                type="button"
                onClick={() => {
                  setJumpQuery('');
                  setGlobalResults([]);
                  setJumpOpen(false);
                }}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-[#8292A8] hover:text-[#E8EEF7]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleLocateMe}
            disabled={gpsStatus === 'locating'}
            title="Find My Real GPS Location"
            className="inline-flex h-[32px] shrink-0 items-center gap-1 rounded-md border border-[#2563EB] bg-[#2563EB] px-2.5 text-[10px] font-semibold text-white shadow-lg transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            {gpsStatus === 'locating' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Locate Me</span>
          </button>

          <button
            type="button"
            onClick={handleGlobalView}
            title="Zoom out to Global View"
            aria-label="Zoom out to global map view"
            className="inline-flex h-[32px] shrink-0 items-center gap-1 rounded-md border border-[#1D2B40] bg-[#050B16]/92 px-2 text-[10px] font-semibold text-[#E8EEF7] shadow-lg backdrop-blur-md transition-colors hover:border-[#16C7F4]"
          >
            <Globe className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
            <span className="hidden md:inline">World</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTileFallbackActive(false);
              onToggleLayer('darkBasemap');
            }}
            title={`Switch to ${layers.darkBasemap ? 'Light' : 'Dark'} basemap`}
            aria-label={`Switch map to ${layers.darkBasemap ? 'light' : 'dark'} basemap`}
            className="inline-flex h-[32px] shrink-0 items-center gap-1 rounded-md border border-[#1D2B40] bg-[#050B16]/92 px-2 text-[10px] font-semibold text-[#E8EEF7] shadow-lg backdrop-blur-md transition-colors hover:border-[#16C7F4]"
          >
            {layers.darkBasemap ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                <span className="hidden lg:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                <span className="hidden lg:inline">Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setEditorOpen((v) => !v);
              setJumpOpen(false);
            }}
            className={`inline-flex h-[32px] shrink-0 items-center gap-1 rounded-md border px-2 text-[10px] font-semibold shadow-lg backdrop-blur-md transition-colors ${
              editorOpen || drawMode !== 'none'
                ? 'border-[#FF9B42] bg-[#FF9B42]/20 text-[#FFB067]'
                : 'border-[#1D2B40] bg-[#050B16]/92 text-[#CBD5E1] hover:border-[#2C405E]'
            }`}
          >
            <PencilRuler className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden lg:inline">Overlays</span>
          </button>
        </div>

        {/* Non-blocking offer to enable real device GPS when opening the map */}
        {showGpsPrompt && !userPin && gpsStatus === 'idle' && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#2563EB]/50 bg-[#050B16]/94 px-2.5 py-2 text-[10px] text-[#E8EEF7] shadow-xl backdrop-blur-md">
            <span className="flex items-center gap-1.5">
              <Navigation className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" aria-hidden="true" />
              <span>Enable device GPS to center on your live location?</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleLocateMe}
                className="rounded bg-[#2563EB] px-2 py-1 font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Enable GPS
              </button>
              <button
                type="button"
                onClick={() => setShowGpsPrompt(false)}
                aria-label="Dismiss GPS prompt"
                className="rounded p-0.5 text-[#8292A8] hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        {/* Inline GPS Error Banner */}
        {gpsStatus === 'error' && gpsErrorMsg && (
          <div
            role="alert"
            className="pointer-events-auto flex items-start justify-between gap-2 rounded-md border border-[#FF9B42]/60 bg-[#050B16]/95 px-2.5 py-2 text-[10px] text-[#FFD09B] shadow-xl backdrop-blur-md"
          >
            <span>{gpsErrorMsg}</span>
            <button
              type="button"
              onClick={() => {
                setGpsStatus('idle');
                setGpsErrorMsg('');
              }}
              className="shrink-0 text-[#8292A8] hover:text-white"
              aria-label="Dismiss location error"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {/* Active Real GPS / Manual Clicked Pin Card */}
        {userPin && (() => {
          const accInfo = userPin.source === 'gps' ? assessGpsAccuracy(userPin.accuracy) : null;
          const addr = userPin.address;
          return (
          <div className="pointer-events-auto rounded-lg border border-[#2563EB]/65 bg-[#050B16]/95 p-2.5 text-[11px] text-[#E8EEF7] shadow-2xl backdrop-blur-md">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p
                    className={`font-mono text-[9px] font-semibold tracking-wider ${
                      userPin.source === 'gps' ? 'text-[#60A5FA]' : 'text-[#A5B4FC]'
                    }`}
                  >
                    {userPin.source === 'gps' ? 'YOUR LIVE GPS LOCATION' : 'SELECTED MAP POINT'}
                  </p>
                  {isTracking && userPin.source === 'gps' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#2563EB]/25 px-1.5 py-0.5 font-mono text-[8px] font-semibold text-[#93C5FD]">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#60A5FA]" />
                      TRACKING
                    </span>
                  )}
                  {sharingLive && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#10B981]/20 px-1.5 py-0.5 font-mono text-[8px] font-semibold text-[#6EE7B7]">
                      SHARING ({shareRole === 'rescue_team' ? 'TEAM' : 'USER'})
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate font-semibold text-white">
                  {userPin.loadingAddress ? 'Resolving exact address...' : userPin.label}
                </p>
                {addr && addr.ok && (
                  <p className="mt-0.5 text-[10px] text-[#CBD5E1]">
                    {[addr.road, addr.locality, addr.city, addr.district, addr.state, addr.country]
                      .filter(Boolean)
                      .filter((v, i, arr) => arr.indexOf(v) === i)
                      .join(' · ')}
                  </p>
                )}
                <p className="font-mono text-[9px] tabular-nums text-[#94A3B8]">
                  Lat: {userPin.lat.toFixed(6)} · Lng: {userPin.lng.toFixed(6)}
                  {accInfo ? ` · ${accInfo.label}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleStopTracking();
                  if (sharingLive) handleStopSharing();
                  geocodeAbortRef.current?.abort();
                  setUserPin(null);
                  lastGeocodedGpsRef.current = null;
                }}
                aria-label="Clear pin"
                className="rounded p-0.5 text-[#8292A8] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {accInfo?.isPoor && (
              <div
                role="alert"
                className={`mt-2 rounded border px-2 py-1.5 text-[10px] leading-snug ${
                  accInfo.tier === 'poor'
                    ? 'border-red-500/50 bg-red-500/15 text-red-200'
                    : 'border-amber-500/45 bg-amber-500/12 text-amber-200'
                }`}
              >
                {accInfo.warning}
              </div>
            )}

            {shareError && (
              <p className="mt-1.5 text-[10px] text-red-300">{shareError}</p>
            )}

            {/* Real-Time Tracking & Multi-User / Team Sharing Controls */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {isTracking ? (
                <button
                  type="button"
                  onClick={handleStopTracking}
                  className="inline-flex h-[26px] flex-1 items-center justify-center gap-1 rounded border border-[#EF4444]/60 bg-[#EF4444]/20 px-2 font-mono text-[9px] font-semibold text-[#FCA5A5] hover:bg-[#EF4444]/30"
                >
                  <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                  Stop Tracking
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartTracking}
                  className="inline-flex h-[26px] flex-1 items-center justify-center gap-1 rounded border border-[#2563EB]/70 bg-[#2563EB]/25 px-2 font-mono text-[9px] font-semibold text-[#93C5FD] hover:bg-[#2563EB]/40"
                >
                  <Navigation className="h-2.5 w-2.5" aria-hidden="true" />
                  Start Tracking
                </button>
              )}
              {sharingLive ? (
                <button
                  type="button"
                  onClick={handleStopSharing}
                  className="inline-flex h-[26px] items-center justify-center gap-1 rounded border border-[#10B981]/60 bg-[#10B981]/20 px-2 font-mono text-[9px] font-semibold text-[#6EE7B7] hover:bg-[#10B981]/30"
                >
                  Stop Sharing
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSharePanelOpen((v) => !v)}
                  className="inline-flex h-[26px] items-center justify-center gap-1 rounded border border-[#10B981]/50 bg-[#0f1722] px-2 font-mono text-[9px] font-semibold text-[#6EE7B7] hover:border-[#10B981]"
                >
                  Share Live
                </button>
              )}
              <button
                type="button"
                onClick={() => safeFlyTo(userPin.lat, userPin.lng, userPin.source === 'gps' ? 16 : 15)}
                className="inline-flex h-[26px] items-center justify-center gap-1 rounded border border-[#1e293b] bg-[#0f1722] px-2 font-mono text-[9px] font-semibold text-[#CBD5E1] hover:border-[#38BDF8] hover:text-white"
              >
                <Crosshair className="h-2.5 w-2.5" aria-hidden="true" />
                Center
              </button>
            </div>

            {sharePanelOpen && !sharingLive && (
              <div className="mt-2 space-y-1.5 rounded border border-[#1D2B40] bg-[#0B1423] p-2 text-[10px]">
                <p className="font-mono text-[9px] font-semibold text-[#6EE7B7]">
                  BROADCAST YOUR REAL GPS TO ALL CONNECTED CLIENTS
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShareRole('user')}
                    className={`rounded border px-2 py-1 font-medium ${
                      shareRole === 'user'
                        ? 'border-[#A855F7] bg-[#A855F7]/20 text-white'
                        : 'border-[#1D2B40] text-slate-400'
                    }`}
                  >
                    Field User
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareRole('rescue_team')}
                    className={`rounded border px-2 py-1 font-medium ${
                      shareRole === 'rescue_team'
                        ? 'border-[#10B981] bg-[#10B981]/20 text-white'
                        : 'border-[#1D2B40] text-slate-400'
                    }`}
                  >
                    Rescue Team
                  </button>
                </div>
                <input
                  type="text"
                  value={shareName}
                  onChange={(e) => setShareName(e.target.value)}
                  placeholder={shareRole === 'rescue_team' ? 'Team name (e.g. KGP Boat Team 1)' : 'Your name'}
                  className="h-[26px] w-full rounded border border-[#1D2B40] bg-[#050B16] px-2 text-[10px] text-white placeholder:text-slate-500"
                />
                {shareRole === 'rescue_team' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={shareTeamType}
                      onChange={(e) => setShareTeamType(e.target.value)}
                      className="h-[26px] rounded border border-[#1D2B40] bg-[#050B16] px-1.5 text-[10px] text-white"
                    >
                      <option value="Flood Rescue">Flood Rescue</option>
                      <option value="Medical">Medical</option>
                      <option value="Fire">Fire</option>
                      <option value="Utility">Utility</option>
                      <option value="Crowd Control">Crowd Control</option>
                    </select>
                    <input
                      type="text"
                      value={sharePhone}
                      onChange={(e) => setSharePhone(e.target.value)}
                      placeholder="Team phone"
                      className="h-[26px] rounded border border-[#1D2B40] bg-[#050B16] px-2 text-[10px] text-white placeholder:text-slate-500"
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleEnableSharing}
                  className="h-[26px] w-full rounded bg-[#10B981] font-mono text-[9px] font-bold text-[#050B16] hover:bg-[#34D399]"
                >
                  Enable Live GPS Sharing
                </button>
              </div>
            )}

            {userPinMatch && (
              <div className="mt-2 rounded border border-[#1e293b] bg-[#0f1722] px-2 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-semibold text-[#20D6A0]">
                      Nearest: {userPinMatch.unit.name}
                      {userPinMatch.unit.isLiveGps ? ' (LIVE GPS)' : ' (Base)'}
                    </p>
                    <p className="font-mono text-[9px] tabular-nums text-[#CBD5E1]">
                      {(userPinRoute?.distanceKm ?? userPinMatch.km).toFixed(1)} km · ETA{' '}
                      {(userPinRoute?.etaMin ?? userPinMatch.etaMin) === 0
                        ? 'On Scene'
                        : `${userPinRoute?.etaMin ?? userPinMatch.etaMin} min`}{' '}
                      ({userPinRoute?.source === 'osrm' ? 'OSRM' : 'Est.'})
                    </p>
                  </div>
                  <a
                    href={`tel:${sanitizePhoneHref(
                      userPinMatch.unit.phone ?? PRIMARY_RESCUE_CONTACT.phone
                    )}`}
                    className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-[#20D6A0]/50 bg-[#20D6A0]/15 px-2 font-mono text-[9px] font-semibold text-[#20D6A0] hover:bg-[#20D6A0]/25"
                    title={`Call ${formatDisplayPhoneNumber(userPinMatch.unit.phone)}`}
                  >
                    <Phone className="h-2.5 w-2.5" aria-hidden="true" />
                    Call
                  </a>
                </div>
              </div>
            )}

            {onCreateSosAtLocation && (
              <button
                type="button"
                onClick={() => {
                  onCreateSosAtLocation(userPin.lat, userPin.lng, userPin.label);
                }}
                className="mt-2 inline-flex h-[28px] w-full items-center justify-center gap-1 rounded border border-[#EF4444]/60 bg-[#EF4444]/20 font-mono text-[10px] font-semibold text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/35 hover:text-white"
              >
                <MapPin className="h-3 w-3" aria-hidden="true" />
                Log SOS Here
              </button>
            )}
          </div>
          );
        })()}

        {/* Global Place, Country, City & Incident Search Dropdown */}
        {jumpOpen && (
          <div className="pointer-events-auto max-h-[300px] overflow-y-auto rounded-lg border border-[#1D2B40] bg-[#050B16]/95 p-1.5 shadow-2xl backdrop-blur-md">
            {/* Worldwide OpenStreetMap Nominatim Results */}
            {jumpQuery.trim().length >= 2 && (
              <div className="mb-1 border-b border-[#1D2B40] pb-1.5">
                <div className="flex items-center justify-between px-2 py-1">
                  <span className="font-mono text-[9px] font-semibold tracking-wider text-[#38BDF8]">
                    GLOBAL PLACES (COUNTRIES / CITIES)
                  </span>
                  <button
                    type="button"
                    onClick={() => setJumpOpen(false)}
                    className="font-mono text-[9px] text-[#8292A8] hover:text-[#E8EEF7]"
                  >
                    Close
                  </button>
                </div>
                {globalSearching && (
                  <p className="flex items-center gap-1.5 px-2 py-1.5 text-[10px] text-[#94A3B8]">
                    <Loader2 className="h-3 w-3 animate-spin text-[#38BDF8]" aria-hidden="true" />
                    Searching worldwide places...
                  </p>
                )}
                {!globalSearching && globalSearchError && (
                  <p className="px-2 py-1.5 text-[10px] text-[#F7DA78]">
                    Global place search unavailable right now.
                  </p>
                )}
                {!globalSearching && !globalSearchError && globalResults.length === 0 && (
                  <p className="px-2 py-1 text-[10px] text-[#8292A8]">
                    No global places matched &ldquo;{jumpQuery.trim()}&rdquo;.
                  </p>
                )}
                {globalResults.map((place) => (
                  <button
                    key={place.id}
                    type="button"
                    onClick={() => handleFlyToPlace(place)}
                    className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-[11px] hover:bg-[#111D30]"
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 truncate font-medium text-[#E8EEF7]">
                        <Globe className="h-3 w-3 shrink-0 text-[#38BDF8]" aria-hidden="true" />
                        <span className="truncate">{place.name}</span>
                      </span>
                      <span className="block truncate pl-4 text-[9px] text-[#8292A8]">
                        {place.subtitle}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[8px] uppercase text-[#64748B]">
                      {place.placeType}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between px-2 py-1">
              <span className="font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
                QUICK SECTORS
              </span>
              {jumpQuery.trim().length < 2 && (
                <button
                  type="button"
                  onClick={() => setJumpOpen(false)}
                  className="font-mono text-[9px] text-[#8292A8] hover:text-[#E8EEF7]"
                >
                  Close
                </button>
              )}
            </div>
            {jumpResults.landmarkMatches.map((lm) => (
              <button
                key={lm.id}
                type="button"
                onClick={() => {
                  safeFlyTo(lm.lat, lm.lng, 14);
                  setJumpQuery(lm.name);
                  setJumpOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-[11px] hover:bg-[#111D30]"
              >
                <span className="flex items-center gap-1.5 truncate text-[#E8EEF7]">
                  <MapPin className="h-3 w-3 shrink-0 text-[#16C7F4]" aria-hidden="true" />
                  <span className="truncate">{lm.name}</span>
                </span>
                <span className="shrink-0 font-mono text-[9px] text-[#8292A8]">{lm.sector}</span>
              </button>
            ))}

            {jumpResults.incidentMatches.length > 0 && (
              <div className="mt-1 border-t border-[#1D2B40] pt-1">
                <p className="px-2 py-1 font-mono text-[9px] font-semibold tracking-wider text-[#FF9B42]">
                  MATCHING INCIDENTS
                </p>
                {jumpResults.incidentMatches.map((inc) => (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => {
                      onSelectIncident(inc.id);
                      safeFlyTo(inc.latitude, inc.longitude, 15);
                      setJumpOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-[11px] hover:bg-[#111D30]"
                  >
                    <span className="truncate text-[#E8EEF7]">{inc.title}</span>
                    <span className="shrink-0 font-mono text-[9px] text-[#8292A8]">{inc.id}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Active Drawing Banner */}
        {drawMode !== 'none' && (
          <div className="pointer-events-auto rounded-lg border border-[#FF9B42]/60 bg-[#050B16]/95 p-2.5 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-[#FFB067]">
                {drawMode === 'zone' ? 'DRAW DISASTER ZONE' : 'DRAW BLOCKED ROAD'}
              </span>
              <span className="font-mono text-[9px] text-[#8292A8]">
                {draftPoints.length} pts {drawMode === 'zone' ? '(min 3)' : '(min 2)'}
              </span>
            </div>
            <p className="mt-1 text-[10px] text-[#CBD5E1]">
              Click directly on the map to place vertices.
            </p>
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder={drawMode === 'zone' ? 'Zone name...' : 'Road closure name...'}
              className="mt-2 h-[28px] w-full rounded border border-[#1D2B40] bg-[#0B1423] px-2 text-[11px] text-[#E8EEF7] focus:border-[#16C7F4] focus:outline-none"
            />
            {drawMode === 'zone' && (
              <div className="mt-2 flex items-center gap-1.5">
                {['#FF4545', '#FF9B42', '#F5CE55', '#16C7F4', '#C084FC'].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Zone color ${hex}`}
                    onClick={() => setDraftColor(hex)}
                    className={`h-5 w-5 rounded-full border ${
                      draftColor === hex ? 'border-white ring-2 ring-white/40' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            )}
            <div className="mt-2 flex gap-1.5">
              <button
                type="button"
                disabled={drawMode === 'zone' ? draftPoints.length < 3 : draftPoints.length < 2}
                onClick={handleSaveDraft}
                className="inline-flex h-[28px] flex-1 items-center justify-center gap-1 rounded border border-[#20D6A0]/50 bg-[#20D6A0]/20 text-[10px] font-semibold text-[#20D6A0] hover:bg-[#20D6A0]/30 disabled:opacity-40"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                Save
              </button>
              <button
                type="button"
                onClick={() => setDraftPoints((p) => p.slice(0, -1))}
                disabled={draftPoints.length === 0}
                className="h-[28px] rounded border border-[#1D2B40] bg-[#0B1423] px-2 text-[10px] text-[#CBD5E1] hover:bg-[#111D30] disabled:opacity-40"
              >
                Undo
              </button>
              <button
                type="button"
                onClick={handleCancelDraft}
                className="h-[28px] rounded border border-[#1D2B40] bg-[#0B1423] px-2 text-[10px] text-[#8292A8] hover:text-[#E8EEF7]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Overlay Manager Drawer */}
        {editorOpen && drawMode === 'none' && (
          <div className="pointer-events-auto max-h-[340px] w-[275px] overflow-y-auto rounded-lg border border-[#1D2B40] bg-[#050B16]/95 p-2.5 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-[#1D2B40] pb-2">
              <span className="font-mono text-[10px] font-semibold tracking-wider text-[#E8EEF7]">
                EDIT ZONES & ROADS
              </span>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="text-[#8292A8] hover:text-[#E8EEF7]"
                aria-label="Close overlay editor"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDrawMode('zone');
                  setDraftPoints([]);
                  setDraftName('');
                }}
                className="inline-flex h-[30px] items-center justify-center gap-1 rounded border border-[#FF9B42]/45 bg-[#FF9B42]/12 text-[10px] font-semibold text-[#FFB067] hover:bg-[#FF9B42]/22"
              >
                <PencilRuler className="h-3 w-3" aria-hidden="true" />
                + Zone
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawMode('road');
                  setDraftPoints([]);
                  setDraftName('');
                }}
                className="inline-flex h-[30px] items-center justify-center gap-1 rounded border border-[#FF4545]/45 bg-[#FF4545]/12 text-[10px] font-semibold text-[#FF8080] hover:bg-[#FF4545]/22"
              >
                <Route className="h-3 w-3" aria-hidden="true" />
                + Blocked Road
              </button>
            </div>

            <div className="mt-3 space-y-1.5">
              <p className="font-mono text-[9px] tracking-wider text-[#8292A8]">
                DISASTER ZONES ({disasterZones.length})
              </p>
              {disasterZones.map((z) => (
                <div
                  key={z.id}
                  className="flex items-center gap-1.5 rounded border border-[#1D2B40] bg-[#0B1423] px-2 py-1"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: z.color }}
                  />
                  {editingOverlay?.kind === 'zone' && editingOverlay.id === z.id ? (
                    <>
                      <input
                        type="text"
                        value={editingOverlay.name}
                        onChange={(e) =>
                          setEditingOverlay({ ...editingOverlay, name: e.target.value })
                        }
                        className="h-[22px] min-w-0 flex-1 rounded border border-[#16C7F4] bg-[#050B16] px-1 text-[10px] text-[#E8EEF7]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (editingOverlay.name.trim()) {
                            onUpdateZoneName(z.id, editingOverlay.name.trim());
                          }
                          setEditingOverlay(null);
                        }}
                        className="text-[#20D6A0]"
                        aria-label="Save zone name"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingOverlay({ kind: 'zone', id: z.id, name: z.name })
                        }
                        className="min-w-0 flex-1 truncate text-left text-[10px] text-[#E8EEF7] hover:text-[#16C7F4]"
                        title="Click to rename"
                      >
                        {z.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteZone(z.id)}
                        className="text-[#8292A8] hover:text-[#FF6B6B]"
                        aria-label={`Delete ${z.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-1.5">
              <p className="font-mono text-[9px] tracking-wider text-[#8292A8]">
                BLOCKED ROADS ({blockedRoads.length})
              </p>
              {blockedRoads.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-1.5 rounded border border-[#1D2B40] bg-[#0B1423] px-2 py-1"
                >
                  <span className="h-1.5 w-3 shrink-0 rounded bg-[#FF4545]" />
                  {editingOverlay?.kind === 'road' && editingOverlay.id === r.id ? (
                    <>
                      <input
                        type="text"
                        value={editingOverlay.name}
                        onChange={(e) =>
                          setEditingOverlay({ ...editingOverlay, name: e.target.value })
                        }
                        className="h-[22px] min-w-0 flex-1 rounded border border-[#16C7F4] bg-[#050B16] px-1 text-[10px] text-[#E8EEF7]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (editingOverlay.name.trim()) {
                            onUpdateRoadName(r.id, editingOverlay.name.trim());
                          }
                          setEditingOverlay(null);
                        }}
                        className="text-[#20D6A0]"
                        aria-label="Save road name"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingOverlay({ kind: 'road', id: r.id, name: r.name })
                        }
                        className="min-w-0 flex-1 truncate text-left text-[10px] text-[#E8EEF7] hover:text-[#16C7F4]"
                        title="Click to rename"
                      >
                        {r.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRoad(r.id)}
                        className="text-[#8292A8] hover:text-[#FF6B6B]"
                        aria-label={`Delete ${r.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onResetOverlays}
              className="mt-3 inline-flex h-[28px] w-full items-center justify-center gap-1 rounded border border-[#1D2B40] bg-[#111D30] text-[10px] text-[#CBD5E1] hover:bg-[#192841]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Restore Default Overlays
            </button>
          </div>
        )}
      </div>

      {/* Floating LAYERS control panel positioned below crisp white zoom controls */}
      <div className="pointer-events-none absolute top-[76px] right-3 z-[400] hidden sm:block">
        <MapLayers layers={layers} onToggle={onToggleLayer} />
      </div>

      {/* Compact mobile layers panel */}
      <div className="pointer-events-none absolute top-[52px] right-3 z-[400] sm:hidden">
        <MapLayers layers={layers} onToggle={onToggleLayer} />
      </div>

      {/* Compact bottom-left legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-[#1E2430] bg-[#050608]/92 px-2.5 py-1.5 font-mono text-[9px] text-[#CBD5E1] backdrop-blur-md">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#FF4545]" />
          Critical
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#FF9B42]" />
          High
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#F5CE55]" />
          Medium
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#16C7F4]" />
          En Route
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#20D6A0]" />
          Responder
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#C084FC]" />
          Medical Camp
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#2563EB] ring-2 ring-[#3B82F6]/40" />
          Your GPS
        </span>
        <span className="hidden text-[#8292A8] md:inline">
          | Global · {tileFallbackActive ? 'OpenStreetMap' : layers.darkBasemap ? 'OSM Dark' : 'OSM Light'}
        </span>
      </div>
    </div>
  );
};
