import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface LocationPickerMapProps {
  latitude: string;
  longitude: string;
  onSelect: (lat: number, lng: number) => void;
}

const DEFAULT_CENTER: [number, number] = [37.798, -122.36];

function createPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ecc-picker-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:9999px;background:#EF4444;color:#FFF;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;border:2.5px solid #F8FAFC;box-shadow:0 0 0 6px rgba(239,68,68,0.28),0 6px 16px rgba(0,0,0,0.7);">!</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

export const LocationPickerMap: React.FC<LocationPickerMapProps> = ({
  latitude,
  longitude,
  onSelect,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 12,
      zoomControl: false,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 19,
    }).addTo(map);

    // Subtle dashed perimeter frame for visual continuity with ECC map
    L.polygon(
      [
        [37.821, -122.425],
        [37.812, -122.345],
        [37.818, -122.248],
        [37.768, -122.255],
        [37.752, -122.355],
        [37.762, -122.435],
      ],
      {
        color: '#F97316',
        weight: 1.5,
        dashArray: '6 5',
        fillColor: '#B45309',
        fillOpacity: 0.14,
        interactive: false,
      }
    ).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      onSelectRef.current(
        Number(e.latlng.lat.toFixed(5)),
        Number(e.latlng.lng.toFixed(5))
      );
    });

    mapRef.current = map;
    const t = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    const valid =
      latitude.trim() !== '' &&
      longitude.trim() !== '' &&
      !Number.isNaN(latNum) &&
      !Number.isNaN(lngNum) &&
      latNum >= -90 &&
      latNum <= 90 &&
      lngNum >= -180 &&
      lngNum <= 180;

    if (!valid) {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      return;
    }

    if (!markerRef.current) {
      markerRef.current = L.marker([latNum, lngNum], { icon: createPinIcon() }).addTo(map);
    } else {
      markerRef.current.setLatLng([latNum, lngNum]);
    }

    map.panTo([latNum, lngNum], { animate: true });
  }, [latitude, longitude]);

  const hasCoords =
    latitude.trim() !== '' &&
    longitude.trim() !== '' &&
    !Number.isNaN(Number(latitude)) &&
    !Number.isNaN(Number(longitude));

  return (
    <div className="ecc-map-canvas relative overflow-hidden rounded-lg border border-[#1E2E47] bg-[#070E1A]">
      <div ref={containerRef} className="h-[220px] w-full cursor-crosshair" />
      <div className="pointer-events-none flex items-center justify-between border-t border-[#1E2E47] bg-[#0A1322] px-3 py-1.5 font-mono text-[10px]">
        <span className="text-slate-400">
          {hasCoords ? 'Pin active · click map to reposition' : 'Click anywhere on the map to pin coordinates'}
        </span>
        <span className="tabular-nums text-sky-300">
          {hasCoords
            ? `${Number(latitude).toFixed(5)}, ${Number(longitude).toFixed(5)}`
            : 'No pin set'}
        </span>
      </div>
    </div>
  );
};
