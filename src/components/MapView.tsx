import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { LANDMARKS } from '../data/coimbatoreSeed';
import {
  OBSTACLE_LABELS,
  RouteScore,
  SegmentScore,
} from '../types/accessmap';
import { getTierMeta } from '../lib/format';

interface MapViewProps {
  routeScores: RouteScore[];
  selectedRouteId: string | null;
  selectedSegmentId: string | null;
  onSelectSegment: (segmentId: string) => void;
  focusTrigger: number;
  className?: string;
}

function createLandmarkIcon(kind: 'start' | 'transit' | 'destination', shortCode: string): L.DivIcon {
  const bg =
    kind === 'start'
      ? '#0F5C5E'
      : kind === 'transit'
      ? '#0F172A'
      : '#B91C1C';

  return L.divIcon({
    className: 'accessmap-landmark-icon',
    html: `<div style="
      width:30px;height:30px;border-radius:9999px;
      background:${bg};color:#ffffff;
      border:3px solid #ffffff;
      box-shadow:0 3px 10px rgba(15,23,42,0.28);
      display:flex;align-items:center;justify-content:center;
      font-family:'Plus Jakarta Sans',sans-serif;
      font-weight:800;font-size:12px;letter-spacing:-0.01em;
    ">${shortCode}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

function createObstacleMarkerIcon(tier: 'caution' | 'blocked', count: number): L.DivIcon {
  const bg = tier === 'blocked' ? '#B91C1C' : '#B45309';
  const symbol = tier === 'blocked' ? '!' : count > 1 ? String(count) : '•';

  return L.divIcon({
    className: 'accessmap-obstacle-icon',
    html: `<div style="
      width:24px;height:24px;border-radius:9999px;
      background:${bg};color:#ffffff;
      border:2px solid #ffffff;
      box-shadow:0 2px 6px rgba(15,23,42,0.28);
      display:flex;align-items:center;justify-content:center;
      font-family:'IBM Plex Mono',monospace;
      font-weight:600;font-size:11px;
    ">${symbol}</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

export const MapView: React.FC<MapViewProps> = ({
  routeScores,
  selectedRouteId,
  selectedSegmentId,
  onSelectSegment,
  focusTrigger,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const landmarkGroupRef = useRef<L.LayerGroup | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [10.965, 76.958],
      zoom: 13,
      zoomControl: false,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    const landmarkGroup = L.layerGroup().addTo(map);

    // Plot the 3 core Coimbatore corridor landmarks
    for (const lm of LANDMARKS) {
      const code = lm.kind === 'start' ? 'S' : lm.kind === 'transit' ? 'B' : 'H';
      const marker = L.marker([lm.coords.lat, lm.coords.lng], {
        icon: createLandmarkIcon(lm.kind, code),
        zIndexOffset: 500,
        title: lm.label,
        alt: `${lm.label}: ${lm.subtitle}`,
      });
      marker.bindTooltip(
        `<div style="line-height:1.3"><strong>${lm.label}</strong><br/><span style="opacity:.8">${lm.subtitle}</span></div>`,
        { direction: 'top', offset: [0, -14], className: 'accessmap-tooltip' },
      );
      marker.addTo(landmarkGroup);
    }

    mapRef.current = map;
    layerGroupRef.current = layerGroup;
    landmarkGroupRef.current = landmarkGroup;

    // Fit full corridor on initial load
    const allCoords: L.LatLngExpression[] = [];
    for (const r of routeScores) {
      for (const s of r.segments) {
        for (const p of s.segment.path) {
          allCoords.push([p.lat, p.lng]);
        }
      }
    }
    if (allCoords.length > 0) {
      map.fitBounds(L.latLngBounds(allCoords), { padding: [38, 38] });
    }

    // Ensure proper layout after container mount
    const timer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      landmarkGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render routes & segments whenever scores or selection change
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // Draw non-selected routes first so selected/recommended stays cleanly on top
    const orderedRoutes = [...routeScores].sort((a, b) => {
      const aWeight =
        a.route.id === selectedRouteId ? 2 : a.isRecommended ? 1 : 0;
      const bWeight =
        b.route.id === selectedRouteId ? 2 : b.isRecommended ? 1 : 0;
      return aWeight - bWeight;
    });

    for (const routeScore of orderedRoutes) {
      const isRouteFocused =
        !selectedRouteId || routeScore.route.id === selectedRouteId;

      for (const segScore of routeScore.segments) {
        const isSegSelected = segScore.segment.id === selectedSegmentId;
        const meta = getTierMeta(segScore.tier);
        const latlngs: L.LatLngExpression[] = segScore.segment.path.map((p) => [
          p.lat,
          p.lng,
        ]);

        // White casing for high-contrast outdoor legibility on OpenStreetMap streets
        L.polyline(latlngs, {
          color: '#FFFFFF',
          weight: isSegSelected ? 12 : isRouteFocused ? 9.5 : 7,
          opacity: isRouteFocused || isSegSelected ? 0.92 : 0.45,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        }).addTo(group);

        // Visible semantic segment line (color + dash pattern for color-blind accessibility)
        L.polyline(latlngs, {
          color: meta.stroke,
          weight: isSegSelected ? 7.5 : isRouteFocused ? 5.5 : 4,
          opacity: isSegSelected ? 1 : isRouteFocused ? 0.92 : 0.42,
          dashArray: meta.dashArray,
          lineCap: 'round',
          lineJoin: 'round',
          interactive: false,
        }).addTo(group);

        // Wide invisible hit target so tapping segments on mobile is effortless (>= 26px strip)
        const hitLine = L.polyline(latlngs, {
          color: '#000000',
          weight: 26,
          opacity: 0,
          interactive: true,
          bubblingMouseEvents: false,
        });

        const obstacleLine = segScore.topObstacle
          ? ` · ${OBSTACLE_LABELS[segScore.topObstacle]}`
          : '';
        hitLine.bindTooltip(
          `<div style="line-height:1.35">
            <strong>Route ${segScore.segment.routeShort}: ${segScore.segment.name}</strong><br/>
            <span>${meta.label} (${segScore.passability}/100) · Confidence ${segScore.confidence}%${obstacleLine}</span>
          </div>`,
          { sticky: true, className: 'accessmap-tooltip', opacity: 0.97 },
        );

        hitLine.on('click', () => onSelectSegment(segScore.segment.id));
        hitLine.addTo(group);

        // Subtle obstacle marker for caution/blocked segments so issues pop immediately
        if (segScore.tier === 'blocked' || (segScore.tier === 'caution' && isRouteFocused)) {
          const marker = L.marker(
            [segScore.segment.center.lat, segScore.segment.center.lng],
            {
              icon: createObstacleMarkerIcon(
                segScore.tier,
                segScore.activeReports.length,
              ),
              zIndexOffset: segScore.tier === 'blocked' ? 400 : 250,
              title: `${segScore.segment.name}: ${meta.label}`,
            },
          );
          marker.on('click', () => onSelectSegment(segScore.segment.id));
          marker.addTo(group);
        }
      }
    }
  }, [routeScores, selectedRouteId, selectedSegmentId, onSelectSegment]);

  // Smoothly focus bounds when user explicitly switches route or clicks a segment
  useEffect(() => {
    const map = mapRef.current;
    if (!map || focusTrigger === 0) return;

    if (selectedSegmentId) {
      let target: SegmentScore | undefined;
      for (const r of routeScores) {
        const hit = r.segments.find((s) => s.segment.id === selectedSegmentId);
        if (hit) {
          target = hit;
          break;
        }
      }
      if (target) {
        map.panTo([target.segment.center.lat, target.segment.center.lng], {
          animate: true,
          duration: 0.35,
        });
        return;
      }
    }

    const activeRoute = selectedRouteId
      ? routeScores.find((r) => r.route.id === selectedRouteId)
      : null;
    const coords: L.LatLngExpression[] = [];
    const routesToFit = activeRoute ? [activeRoute] : routeScores;
    for (const r of routesToFit) {
      for (const s of r.segments) {
        for (const p of s.segment.path) {
          coords.push([p.lat, p.lng]);
        }
      }
    }
    if (coords.length > 0) {
      map.fitBounds(L.latLngBounds(coords), {
        padding: [42, 42],
        animate: true,
        duration: 0.35,
      });
    }
  }, [focusTrigger, selectedRouteId, selectedSegmentId, routeScores]);

  return (
    <div className={`relative w-full h-full ${className}`}>
      <div
        ref={containerRef}
        className="w-full h-full"
        aria-label="Interactive accessibility map of Coimbatore from SKCET to Kuniamuthur Bus Stop and CMCH Hospital"
        role="region"
      />

      {/* High-contrast accessible map legend (color + line style + plain text label) */}
      <div
        className="absolute bottom-3 left-3 z-[350] bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-3 py-2 shadow-sm pointer-events-auto"
        aria-label="Map line legend"
      >
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] font-medium text-slate-700">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="inline-block w-5 h-1 bg-[#15803D] rounded-full" aria-hidden="true" />
            Passable
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className="inline-block w-5 h-0 border-t-[3px] border-dashed border-[#B45309]"
              aria-hidden="true"
            />
            Caution
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className="inline-block w-5 h-0 border-t-[3px] border-dotted border-[#B91C1C]"
              aria-hidden="true"
            />
            Blocked
          </span>
        </div>
        <div className="mt-1 pt-1 border-t border-slate-100 flex items-center gap-3 text-[10px] text-slate-500">
          <span className="whitespace-nowrap">S: SKCET</span>
          <span className="whitespace-nowrap">B: Kuniamuthur Stop</span>
          <span className="whitespace-nowrap">H: CMCH</span>
        </div>
      </div>
    </div>
  );
};
