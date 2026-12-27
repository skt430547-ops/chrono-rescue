import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Check,
  Crosshair,
  Loader2,
  MapPin,
  Moon,
  PencilRuler,
  Phone,
  RotateCcw,
  Route,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { MAP_CONFIG, PRIMARY_RESCUE_CONTACT } from '../../config/env';
import {
  KOLKATA_CENTER,
  KOLKATA_LANDMARKS,
  MEDICAL_CAMPS,
} from '../../ecc/demoData';
import {
  NearestResponderMatch,
  RouteResult,
  fetchOsrmRoute,
  findNearestRescueUnit,
  formatDisplayPhoneNumber,
  isValidLatLng,
  resolveResponderForIncident,
  reverseGeocodeNominatim,
  sanitizePhoneHref,
} from '../../ecc/geoUtils';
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

  // Location search & quick jump state
  const [jumpQuery, setJumpQuery] = useState('');
  const [jumpOpen, setJumpOpen] = useState(false);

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

  // Universal GPS / manual clicked-point state
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'ready' | 'error'>('idle');
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string>('');
  const [userPin, setUserPin] = useState<{
    lat: number;
    lng: number;
    label: string;
    source: 'gps' | 'click';
    loadingAddress: boolean;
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

    const initialCenter: [number, number] = isValidLatLng(
      KOLKATA_CENTER[0],
      KOLKATA_CENTER[1]
    )
      ? KOLKATA_CENTER
      : [22.5726, 88.3639];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: MAP_CONFIG.defaultZoom,
      zoomControl: false,
      preferCanvas: true,
    });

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
      clusters: L.layerGroup().addTo(map),
      incidents: L.layerGroup().addTo(map),
      userPin: L.layerGroup().addTo(map),
      draft: L.layerGroup().addTo(map),
    };

    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = Number(e.latlng.lat.toFixed(5));
      const lng = Number(e.latlng.lng.toFixed(5));
      if (!isValidLatLng(lat, lng)) return;
      if (drawModeRef.current !== 'none') {
        setDraftPoints((prev) => [...prev, [lat, lng]]);
        return;
      }
      // Drop universal pin & reverse-geocode via Nominatim anywhere worldwide
      setGpsErrorMsg('');
      setGpsStatus('ready');
      setUserPin({
        lat,
        lng,
        label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        source: 'click',
        loadingAddress: true,
      });
      void reverseGeocodeNominatim(lat, lng).then((geo) => {
        setUserPin((curr) =>
          curr && Math.abs(curr.lat - lat) < 0.0001 && Math.abs(curr.lng - lng) < 0.0001
            ? { ...curr, label: geo.shortName, loadingAddress: false }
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

  // Reset view trigger
  useEffect(() => {
    if (!resetTrigger) return;
    safeFlyTo(KOLKATA_CENTER[0], KOLKATA_CENTER[1], MAP_CONFIG.defaultZoom);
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
              <span style="color:#94a3b8">${zone.isCustom ? 'Custom operator zone' : 'Kolkata sector overlay'}</span>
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

    // Responders
    if (layers.responders) {
      responders.forEach((unit) => {
        if (!isValidLatLng(unit.latitude, unit.longitude)) return;
        const activeRing =
          unit.status === 'En Route' ? '0 0 0 2px #16C7F4, 0 0 14px rgba(22,199,244,0.6)' : '0 0 12px rgba(32,214,160,0.5)';
        const icon = L.divIcon({
          className: 'ecc-responder-pin',
          html: `<div style="
            width:24px;height:24px;border-radius:9999px;
            background:${unit.status === 'En Route' ? '#16C7F4' : '#20D6A0'};
            border:2px solid #050B16;
            color:#050B16;font-family:IBM Plex Mono,monospace;
            font-size:10px;font-weight:800;
            display:flex;align-items:center;justify-content:center;
            box-shadow:${activeRing};
          ">${unit.type === 'Fire' ? 'F' : unit.type === 'Medical' ? 'M' : unit.type === 'Flood Rescue' ? 'B' : 'A'}</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });

        L.marker([unit.latitude, unit.longitude], { icon, zIndexOffset: 400 })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.45">
              <strong style="color:#20D6A0">${escapeHtml(unit.name)}</strong><br/>
              <span style="color:#cbd5e1">${escapeHtml(unit.type)} · ${escapeHtml(unit.status)}</span><br/>
              <span style="color:#94a3b8">${escapeHtml(unit.locationName)}</span>
            </div>`
          )
          .addTo(groups.responders);
      });
    }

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

    // Universal GPS / Clicked Pin + Nearest Rescue Team Route Preview
    if (userPin && isValidLatLng(userPin.lat, userPin.lng)) {
      const pinIcon = L.divIcon({
        className: 'ecc-gps-pin',
        html: `<div style="
          width:28px;height:28px;border-radius:9999px;
          background:#0284C7;border:3px solid #FFFFFF;
          color:#FFFFFF;font-family:IBM Plex Mono,monospace;
          font-size:11px;font-weight:800;
          display:flex;align-items:center;justify-content:center;
          box-shadow:0 0 0 6px rgba(2,132,199,0.28),0 4px 14px rgba(15,23,42,0.45);
        ">${userPin.source === 'gps' ? '◎' : 'P'}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      L.marker([userPin.lat, userPin.lng], { icon: pinIcon, zIndexOffset: 1000 })
        .bindTooltip(escapeHtml(userPin.label), {
          permanent: true,
          direction: 'top',
          offset: [0, -18],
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

  // Filtered landmark & incident jump results
  const jumpResults = useMemo(() => {
    const q = jumpQuery.trim().toLowerCase();
    const landmarkMatches = KOLKATA_LANDMARKS.filter(
      (l) => !q || l.name.toLowerCase().includes(q) || l.sector.toLowerCase().includes(q)
    ).slice(0, q ? 6 : 6);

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

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setGpsStatus('error');
      setGpsErrorMsg('Geolocation is not supported in this browser. Click anywhere on the map to pin your location.');
      return;
    }

    setGpsStatus('locating');
    setGpsErrorMsg('');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setGpsStatus('ready');
        setUserPin({
          lat,
          lng,
          label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          source: 'gps',
          loadingAddress: true,
        });
        safeFlyTo(lat, lng, 14);
        void reverseGeocodeNominatim(lat, lng).then((geo) => {
          setUserPin((curr) =>
            curr && Math.abs(curr.lat - lat) < 0.0001 && Math.abs(curr.lng - lng) < 0.0001
              ? { ...curr, label: geo.shortName, loadingAddress: false }
              : curr
          );
        });
      },
      (err) => {
        setGpsStatus('error');
        if (err.code === err.PERMISSION_DENIED) {
          setGpsErrorMsg('Location permission denied. Enable location access or click anywhere on the map.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsErrorMsg('GPS position unavailable. Click anywhere on the map to set your pin.');
        } else if (err.code === err.TIMEOUT) {
          setGpsErrorMsg('Location request timed out. Try again or click anywhere on the map.');
        } else {
          setGpsErrorMsg('Could not get your location. Click anywhere on the map to pin manually.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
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

      {/* Top-Left: Universal Location Search + Locate Me + Light/Dark Toggle + Overlay Editor */}
      <div className="pointer-events-none absolute top-3 left-3 z-[400] flex max-w-[calc(100%-64px)] flex-col gap-2 sm:max-w-[430px]">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <div className="relative min-w-[165px] flex-1">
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
              placeholder="Search place, landmark, or ID..."
              aria-label="Search landmarks or incidents"
              className="h-[32px] w-full rounded-md border border-[#1D2B40] bg-[#050B16]/92 pr-7 pl-8 text-[11px] text-[#E8EEF7] placeholder:text-[#64748B] shadow-lg backdrop-blur-md focus:border-[#16C7F4] focus:outline-none"
            />
            {jumpQuery && (
              <button
                type="button"
                onClick={() => {
                  setJumpQuery('');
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
            title="Use My Location (Universal GPS)"
            className="inline-flex h-[32px] shrink-0 items-center gap-1 rounded-md border border-[#0284C7]/70 bg-[#050B16]/92 px-2.5 text-[10px] font-semibold text-[#58DAF9] shadow-lg backdrop-blur-md transition-colors hover:border-[#38BDF8] hover:bg-[#0B1D33] disabled:opacity-60"
          >
            {gpsStatus === 'locating' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Locate Me</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTileFallbackActive(false);
              onToggleLayer('darkBasemap');
            }}
            title={`Switch to ${layers.darkBasemap ? 'Light' : 'Dark'} basemap`}
            aria-label={`Switch map to ${layers.darkBasemap ? 'light' : 'dark'} basemap`}
            className="inline-flex h-[32px] shrink-0 items-center gap-1 rounded-md border border-[#1D2B40] bg-[#050B16]/92 px-2.5 text-[10px] font-semibold text-[#E8EEF7] shadow-lg backdrop-blur-md transition-colors hover:border-[#16C7F4]"
          >
            {layers.darkBasemap ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                <span className="hidden md:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                <span className="hidden md:inline">Dark</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setEditorOpen((v) => !v);
              setJumpOpen(false);
            }}
            className={`inline-flex h-[32px] shrink-0 items-center gap-1 rounded-md border px-2.5 text-[10px] font-semibold shadow-lg backdrop-blur-md transition-colors ${
              editorOpen || drawMode !== 'none'
                ? 'border-[#FF9B42] bg-[#FF9B42]/20 text-[#FFB067]'
                : 'border-[#1D2B40] bg-[#050B16]/92 text-[#CBD5E1] hover:border-[#2C405E]'
            }`}
          >
            <PencilRuler className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Overlays</span>
          </button>
        </div>

        {/* Inline GPS Error Banner */}
        {gpsStatus === 'error' && gpsErrorMsg && (
          <div className="pointer-events-auto flex items-start justify-between gap-2 rounded-md border border-[#FF9B42]/60 bg-[#050B16]/95 px-2.5 py-2 text-[10px] text-[#FFD09B] shadow-xl backdrop-blur-md">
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

        {/* Active GPS / Clicked Pin Card with Nearest Rescue Team & Log SOS */}
        {userPin && (
          <div className="pointer-events-auto rounded-lg border border-[#0284C7]/60 bg-[#050B16]/95 p-2.5 text-[11px] text-[#E8EEF7] shadow-2xl backdrop-blur-md">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-[9px] font-semibold tracking-wider text-[#38BDF8]">
                  {userPin.source === 'gps' ? 'LIVE GPS LOCATION' : 'SELECTED MAP POINT'}
                </p>
                <p className="mt-0.5 truncate font-semibold text-white">
                  {userPin.loadingAddress ? 'Resolving address...' : userPin.label}
                </p>
                <p className="font-mono text-[9px] tabular-nums text-[#94A3B8]">
                  {userPin.lat.toFixed(5)}, {userPin.lng.toFixed(5)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUserPin(null)}
                aria-label="Clear pin"
                className="rounded p-0.5 text-[#8292A8] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {userPinMatch && (
              <div className="mt-2 rounded border border-[#1e293b] bg-[#0f1722] px-2 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-semibold text-[#20D6A0]">
                      Nearest: {userPinMatch.unit.name}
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
                  setUserPin(null);
                }}
                className="mt-2 inline-flex h-[28px] w-full items-center justify-center gap-1 rounded border border-[#EF4444]/60 bg-[#EF4444]/20 font-mono text-[10px] font-semibold text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/35 hover:text-white"
              >
                <MapPin className="h-3 w-3" aria-hidden="true" />
                Log SOS Here
              </button>
            )}
          </div>
        )}

        {/* Landmark Quick Jump Dropdown */}
        {jumpOpen && (
          <div className="pointer-events-auto max-h-[260px] overflow-y-auto rounded-lg border border-[#1D2B40] bg-[#050B16]/95 p-1.5 shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="font-mono text-[9px] font-semibold tracking-wider text-[#8292A8]">
                KOLKATA LANDMARKS
              </span>
              <button
                type="button"
                onClick={() => setJumpOpen(false)}
                className="font-mono text-[9px] text-[#8292A8] hover:text-[#E8EEF7]"
              >
                Close
              </button>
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
              Click directly on the Kolkata map to place vertices.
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
        <span className="hidden text-[#8292A8] md:inline">
          | {tileFallbackActive ? 'OSM Fallback' : layers.darkBasemap ? 'Dark Basemap' : 'Light Basemap'}
        </span>
      </div>
    </div>
  );
};
