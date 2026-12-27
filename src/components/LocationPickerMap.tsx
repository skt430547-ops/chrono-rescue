import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Moon, Sun } from 'lucide-react';
import { MAP_CONFIG } from '../config/env';

interface LocationPickerMapProps {
  latitude: string;
  longitude: string;
  onSelect: (lat: number, lng: number) => void;
}

const DEFAULT_CENTER: [number, number] = MAP_CONFIG.worldCenter;

function createPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ecc-picker-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#DC2626;color:#FFF;font-family:'IBM Plex Mono',monospace;font-size:12px;font-weight:800;border:2.5px solid #FFFFFF;box-shadow:0 0 0 6px rgba(220,38,38,0.25),0 6px 16px rgba(15,23,42,0.5);">!</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export const LocationPickerMap: React.FC<LocationPickerMapProps> = ({
  latitude,
  longitude,
  onSelect,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const [useDark, setUseDark] = useState<boolean>(MAP_CONFIG.defaultStyle === 'dark');
  const [fallbackOsm, setFallbackOsm] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: MAP_CONFIG.worldZoom,
      minZoom: 2,
      maxZoom: 19,
      worldCopyJump: true,
      zoomControl: false,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      onSelectRef.current(
        Number(e.latlng.lat.toFixed(5)),
        Number(e.latlng.lng.toFixed(5))
      );
    });

    mapRef.current = map;
    const rafId = window.requestAnimationFrame(() => {
      if (mapRef.current) mapRef.current.invalidateSize({ animate: false });
    });
    const t = window.setTimeout(() => {
      if (
        mapRef.current &&
        containerRef.current &&
        containerRef.current.clientWidth > 0 &&
        containerRef.current.clientHeight > 0
      ) {
        mapRef.current.invalidateSize({ animate: false });
      }
    }, 150);

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0 && mapRef.current) {
        mapRef.current.invalidateSize({ animate: false });
      }
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t);
      resizeObserver.disconnect();
      map.stop();
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Swap tile layer when Light / Dark changes (with automatic OSM fallback for BOTH)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileRef.current) {
      map.removeLayer(tileRef.current);
      tileRef.current = null;
    }

    const cfg = fallbackOsm
      ? MAP_CONFIG.getOsmFallbackConfig()
      : MAP_CONFIG.getTileLayerConfig(useDark);
    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);

    if (!fallbackOsm) {
      let errors = 0;
      let triggered = false;
      layer.on('tileerror', () => {
        errors += 1;
        if (!triggered && errors >= 4) {
          triggered = true;
          setFallbackOsm(true);
        }
      });
    }

    tileRef.current = layer;
  }, [useDark, fallbackOsm]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const latNum = Number(latitude);
    const lngNum = Number(longitude);
    const valid =
      latitude.trim() !== '' &&
      longitude.trim() !== '' &&
      Number.isFinite(latNum) &&
      Number.isFinite(lngNum) &&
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

    const size = map.getSize();
    if (size.x > 0 && size.y > 0) {
      const targetZoom = Math.max(map.getZoom(), 14);
      map.flyTo([latNum, lngNum], targetZoom, { duration: 0.65 });
    } else {
      map.setView([latNum, lngNum], 14, { animate: false });
    }
  }, [latitude, longitude]);

  const hasCoords =
    latitude.trim() !== '' &&
    longitude.trim() !== '' &&
    !Number.isNaN(Number(latitude)) &&
    !Number.isNaN(Number(longitude));

  const toneClass = useDark
    ? fallbackOsm
      ? 'ecc-map-osm-fallback'
      : 'ecc-map-dark'
    : 'ecc-map-light';

  return (
    <div className={`ecc-map-canvas ${toneClass} relative overflow-hidden rounded-lg border border-[#1E2430] bg-[#eef2f6]`}>
      <div ref={containerRef} className="h-[240px] w-full cursor-crosshair" />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2430] bg-[#080c12] px-3 py-1.5 font-mono text-[10px]">
        <span className="text-slate-300">
          {hasCoords
            ? 'Pin active · click anywhere worldwide to move'
            : 'Click anywhere on the map to pin coordinates'}
        </span>
        <div className="flex items-center gap-2.5">
          <span className="tabular-nums text-sky-300">
            {hasCoords
              ? `${Number(latitude).toFixed(5)}, ${Number(longitude).toFixed(5)}`
              : 'No pin set'}
          </span>
          <button
            type="button"
            onClick={() => {
              setFallbackOsm(false);
              setUseDark((v) => !v);
            }}
            className="inline-flex items-center gap-1 rounded border border-[#1e293b] bg-[#0f1722] px-2 py-0.5 text-[9px] font-semibold text-slate-200 transition-colors hover:border-[#16C7F4] hover:text-white"
            aria-label={`Switch map to ${useDark ? 'light' : 'dark'} theme`}
          >
            {useDark ? (
              <>
                <Sun className="h-3 w-3 text-amber-300" aria-hidden="true" />
                Light
              </>
            ) : (
              <>
                <Moon className="h-3 w-3 text-sky-300" aria-hidden="true" />
                Dark
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
