import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  BLOCKED_ROADS,
  DISASTER_ZONES,
  KOLKATA_CENTER,
  MEDICAL_CAMPS,
} from '../../ecc/demoData';
import { EccIncident, EccMapLayersState, EccResponderUnit } from '../../ecc/types';
import { SEVERITY_COLORS } from './StatusBadge';
import { MapLayers } from './MapLayers';

interface DisasterMapProps {
  incidents: EccIncident[];
  responders: EccResponderUnit[];
  selectedId: string | null;
  onSelectIncident: (id: string) => void;
  layers: EccMapLayersState;
  onToggleLayer: (key: keyof EccMapLayersState) => void;
  resetTrigger: number;
}

const DARK_TILES = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const OSM_TILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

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

export const DisasterMap: React.FC<DisasterMapProps> = ({
  incidents,
  responders,
  selectedId,
  onSelectIncident,
  layers,
  onToggleLayer,
  resetTrigger,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupsRef = useRef<{
    zones: L.LayerGroup;
    heatmap: L.LayerGroup;
    roads: L.LayerGroup;
    events: L.LayerGroup;
    responders: L.LayerGroup;
    clusters: L.LayerGroup;
    incidents: L.LayerGroup;
  } | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: KOLKATA_CENTER,
      zoom: 12,
      zoomControl: false,
      preferCanvas: true,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    const tiles = L.tileLayer(layers.darkBasemap ? DARK_TILES : OSM_TILES, {
      attribution: layers.darkBasemap
        ? '&copy; OpenStreetMap &copy; CARTO'
        : '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    tileLayerRef.current = tiles;
    overlayGroupsRef.current = {
      zones: L.layerGroup().addTo(map),
      heatmap: L.layerGroup().addTo(map),
      roads: L.layerGroup().addTo(map),
      events: L.layerGroup().addTo(map),
      responders: L.layerGroup().addTo(map),
      clusters: L.layerGroup().addTo(map),
      incidents: L.layerGroup().addTo(map),
    };

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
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
    tileLayerRef.current = L.tileLayer(layers.darkBasemap ? DARK_TILES : OSM_TILES, {
      attribution: layers.darkBasemap
        ? '&copy; OpenStreetMap &copy; CARTO'
        : '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
  }, [layers.darkBasemap]);

  // Reset view trigger
  useEffect(() => {
    if (!resetTrigger || !mapRef.current) return;
    mapRef.current.flyTo(KOLKATA_CENTER, 12, { duration: 0.65 });
  }, [resetTrigger]);

  // Pan subtly toward selected incident
  useEffect(() => {
    if (!selectedId || !mapRef.current) return;
    const target = incidents.find((i) => i.id === selectedId);
    if (!target) return;
    mapRef.current.panTo([target.latitude, target.longitude], { animate: true, duration: 0.45 });
  }, [selectedId, incidents]);

  // Render overlays whenever incidents, selection, or layers change
  useEffect(() => {
    const groups = overlayGroupsRef.current;
    if (!groups) return;

    Object.values(groups).forEach((g) => g.clearLayers());

    // Disaster zones
    if (layers.disasterZones) {
      DISASTER_ZONES.forEach((zone) => {
        L.polygon(zone.coords, {
          color: zone.color,
          weight: 1.75,
          dashArray: '6 5',
          fillColor: zone.fill,
          fillOpacity: 0.24,
        })
          .bindPopup(
            `<div style="font-size:12px;line-height:1.4">
              <strong style="color:${zone.color}">${escapeHtml(zone.name)}</strong><br/>
              <span style="color:#94a3b8">Simulated overlay polygon</span>
            </div>`
          )
          .addTo(groups.zones);
      });
    }

    // Heatmap
    if (layers.heatmap) {
      incidents.forEach((inc) => {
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
      BLOCKED_ROADS.forEach((road) => {
        L.polyline(road.coords, {
          color: '#FF4545',
          weight: 3.5,
          dashArray: '7 7',
          opacity: 0.85,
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

    // World Cup / Event Medical & Relief Camps
    if (layers.eventLayers) {
      MEDICAL_CAMPS.forEach((site) => {
        const icon = L.divIcon({
          className: 'ecc-event-pin',
          html: `<div style="
            width:22px;height:22px;border-radius:9999px;
            background:#C084FC;border:2px solid #050B16;
            color:#050B16;font-family:IBM Plex Mono,monospace;
            font-size:10px;font-weight:700;
            display:flex;align-items:center;justify-content:center;
            box-shadow:0 0 12px rgba(192,132,252,0.55);
          ">E</div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });

        const marker = L.marker([site.lat, site.lng], { icon }).bindPopup(
          `<div style="font-size:12px;line-height:1.4">
            <strong style="color:#D8B4FE">${escapeHtml(site.name)}</strong><br/>
            <span style="color:#94a3b8">${escapeHtml(site.kind)} · Simulated</span>
          </div>`
        );

        if (site.permanentLabel) {
          marker.bindTooltip(site.name, {
            permanent: true,
            direction: 'bottom',
            offset: [0, 12],
            className: 'ecc-stage-label',
          });
        }

        marker.addTo(groups.events);
      });
    }

    // Responders
    if (layers.responders) {
      responders.forEach((unit) => {
        const icon = L.divIcon({
          className: 'ecc-responder-pin',
          html: `<div style="
            width:24px;height:24px;border-radius:9999px;
            background:#20D6A0;border:2px solid #050B16;
            color:#050B16;font-family:IBM Plex Mono,monospace;
            font-size:11px;font-weight:800;
            display:flex;align-items:center;justify-content:center;
            box-shadow:0 0 12px rgba(32,214,160,0.5);
          ">A</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });

        L.marker([unit.latitude, unit.longitude], { icon })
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
          .on('click', () => onSelectIncident(inc.id))
          .bindPopup(
            `<div style="font-size:12px;line-height:1.45;min-width:170px">
              <div style="font-family:IBM Plex Mono,monospace;font-size:10px;color:${color};font-weight:700">
                ${escapeHtml(inc.id)} · ${escapeHtml(inc.severity.toUpperCase())}
              </div>
              <div style="font-weight:600;color:#E8EEF7;margin-top:2px">${escapeHtml(inc.title)}</div>
              <div style="color:#94a3b8;font-size:11px;margin-top:2px">${escapeHtml(inc.locationName)}</div>
            </div>`
          );

        marker.addTo(groups.incidents);
      });
    }
  }, [incidents, responders, selectedId, layers, onSelectIncident]);

  return (
    <div className="ecc-map-canvas relative h-full w-full overflow-hidden bg-[#050B16]">
      <div ref={containerRef} className="h-full w-full" aria-label="Kolkata live disaster map" />

      {/* Floating LAYERS control panel positioned below crisp white zoom controls */}
      <div className="pointer-events-none absolute top-[76px] right-3 z-[400] hidden sm:block">
        <MapLayers layers={layers} onToggle={onToggleLayer} />
      </div>

      {/* Compact mobile toggle-friendly layers panel */}
      <div className="pointer-events-none absolute top-3 left-3 z-[400] sm:hidden">
        <MapLayers layers={layers} onToggle={onToggleLayer} />
      </div>

      {/* Compact bottom-left legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-[#1D2B40] bg-[#050B16]/88 px-2.5 py-1.5 font-mono text-[9px] text-[#CBD5E1] backdrop-blur-md">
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
          Normal
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#20D6A0]" />
          Responder
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#C084FC]" />
          Medical Camp
        </span>
        <span className="hidden text-[#8292A8] md:inline">| Simulated Kolkata Coords</span>
      </div>
    </div>
  );
};
