import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  OBSTACLE_LABELS,
  OBSTACLE_ORDER,
  ObstacleReport,
  ObstacleType,
  ReportSource,
  ReportStatus,
  RouteScore,
  RouteSegment,
} from '../types/accessmap';
import { formatRelativeTime, getTierMeta } from '../lib/format';

interface AuthorityDashboardProps {
  segments: RouteSegment[];
  reports: ObstacleReport[];
  routeScores: RouteScore[];
  onVerifyReport: (reportId: string) => void;
  onResolveReport: (reportId: string) => void;
  onResetDemo: () => void;
}

type StatusFilter = 'all' | 'active' | 'verified' | 'resolved';
type HotspotMode = 'heatmap' | 'clusters';

export const AuthorityDashboard: React.FC<AuthorityDashboardProps> = ({
  segments,
  reports,
  routeScores,
  onVerifyReport,
  onResolveReport,
  onResetDemo,
}) => {
  const [typeFilter, setTypeFilter] = useState<ObstacleType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [hotspotMode, setHotspotMode] = useState<HotspotMode>('heatmap');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayRef = useRef<L.LayerGroup | null>(null);

  const segmentMap = useMemo(
    () => new Map(segments.map((s) => [s.id, s])),
    [segments],
  );

  const segmentScoreMap = useMemo(() => {
    const map = new Map<string, { passability: number; confidence: number; tier: 'passable' | 'caution' | 'blocked' }>();
    for (const r of routeScores) {
      for (const s of r.segments) {
        map.set(s.segment.id, {
          passability: s.passability,
          confidence: s.confidence,
          tier: s.tier,
        });
      }
    }
    return map;
  }, [routeScores]);

  const filteredReports = useMemo(() => {
    return [...reports]
      .filter((r) => (typeFilter === 'all' ? true : r.type === typeFilter))
      .filter((r) => {
        if (statusFilter === 'all') return true;
        if (statusFilter === 'active') return r.status === ReportStatus.Active;
        if (statusFilter === 'verified') {
          return (
            r.status === ReportStatus.Verified ||
            (r.source === ReportSource.Verified && r.status !== ReportStatus.Resolved)
          );
        }
        return r.status === ReportStatus.Resolved;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [reports, typeFilter, statusFilter]);

  // Most frequently reported segments table
  const segmentRankings = useMemo(() => {
    const counts = new Map<string, { total: number; active: number; verified: number }>();
    for (const seg of segments) {
      counts.set(seg.id, { total: 0, active: 0, verified: 0 });
    }
    for (const rep of filteredReports) {
      const entry = counts.get(rep.segmentId);
      if (!entry) continue;
      entry.total += 1;
      if (rep.status !== ReportStatus.Resolved) entry.active += 1;
      if (rep.source === ReportSource.Verified || rep.status === ReportStatus.Verified) {
        entry.verified += 1;
      }
    }

    return segments
      .map((seg) => ({
        segment: seg,
        ...(counts.get(seg.id) ?? { total: 0, active: 0, verified: 0 }),
        score: segmentScoreMap.get(seg.id),
      }))
      .filter((row) => (typeFilter === 'all' && statusFilter === 'all' ? true : row.total > 0))
      .sort((a, b) => b.active - a.active || b.total - a.total);
  }, [segments, filteredReports, segmentScoreMap, typeFilter, statusFilter]);

  // Summary metrics
  const openCount = reports.filter((r) => r.status !== ReportStatus.Resolved).length;
  const verifiedCount = reports.filter(
    (r) => r.source === ReportSource.Verified || r.status === ReportStatus.Verified,
  ).length;
  const resolvedCount = reports.filter((r) => r.status === ReportStatus.Resolved).length;
  const avgConfidence = Math.round(
    routeScores.reduce((sum, r) => sum + r.confidence, 0) / Math.max(1, routeScores.length),
  );

  // Initialize Authority Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [10.965, 76.958],
      zoom: 13,
      zoomControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const overlay = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayRef.current = overlay;

    const bounds = L.latLngBounds(segments.map((s) => [s.center.lat, s.center.lng]));
    map.fitBounds(bounds, { padding: [32, 32] });

    const timer = window.setTimeout(() => map.invalidateSize(), 150);
    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
  }, [segments]);

  // Render Heatmap or Clusters layer whenever filters or mode change
  useEffect(() => {
    const group = overlayRef.current;
    if (!group) return;
    group.clearLayers();

    // Subtle corridor context lines
    for (const seg of segments) {
      L.polyline(
        seg.path.map((p) => [p.lat, p.lng]),
        {
          color: '#64748B',
          weight: 2.5,
          opacity: 0.45,
          interactive: false,
        },
      ).addTo(group);
    }

    const bySegment = new Map<string, ObstacleReport[]>();
    for (const rep of filteredReports) {
      const list = bySegment.get(rep.segmentId) ?? [];
      list.push(rep);
      bySegment.set(rep.segmentId, list);
    }

    if (hotspotMode === 'heatmap') {
      for (const [segId, list] of bySegment.entries()) {
        const seg = segmentMap.get(segId);
        if (!seg) continue;
        const activeCount = list.filter((r) => r.status !== ReportStatus.Resolved).length;
        const intensity = Math.min(1, 0.35 + activeCount * 0.25);
        const color = activeCount >= 2 ? '#B91C1C' : activeCount === 1 ? '#D97706' : '#15803D';

        // Soft outer radial halo
        L.circle([seg.center.lat, seg.center.lng], {
          radius: 170 + list.length * 105,
          color: 'transparent',
          fillColor: color,
          fillOpacity: intensity * 0.24,
          interactive: false,
        }).addTo(group);

        // Inner hotspot core
        const core = L.circle([seg.center.lat, seg.center.lng], {
          radius: 75 + list.length * 40,
          color: color,
          weight: 1.5,
          fillColor: color,
          fillOpacity: Math.min(0.65, intensity * 0.55),
        });
        core.bindTooltip(
          `<strong>${seg.name}</strong><br/>${list.length} report(s) · ${activeCount} open`,
          { className: 'accessmap-tooltip', sticky: true },
        );
        core.addTo(group);
      }
    } else {
      // Zone cluster counts across 3 corridor bands (South / Kuniamuthur / North)
      const zones = [
        { name: 'SKCET / Sugunapuram', latMin: 0, latMax: 10.955 },
        { name: 'Kuniamuthur / Sundarapuram', latMin: 10.955, latMax: 10.974 },
        { name: 'Ukkadam / CMCH Zone', latMin: 10.974, latMax: 90 },
      ];

      for (const zone of zones) {
        const reps = filteredReports.filter(
          (r) => r.coords.lat >= zone.latMin && r.coords.lat < zone.latMax,
        );
        if (reps.length === 0) continue;
        const avgLat = reps.reduce((s, r) => s + r.coords.lat, 0) / reps.length;
        const avgLng = reps.reduce((s, r) => s + r.coords.lng, 0) / reps.length;
        const openInZone = reps.filter((r) => r.status !== ReportStatus.Resolved).length;
        const bg = openInZone >= 4 ? '#B91C1C' : openInZone >= 2 ? '#B45309' : '#0F5C5E';

        const icon = L.divIcon({
          className: 'accessmap-cluster-icon',
          html: `<div style="
            width:${40 + Math.min(20, reps.length * 2)}px;
            height:${40 + Math.min(20, reps.length * 2)}px;
            border-radius:9999px;
            background:${bg};
            color:#ffffff;
            border:3px solid #ffffff;
            box-shadow:0 4px 14px rgba(15,23,42,0.28);
            display:flex;align-items:center;justify-content:center;
            font-family:'IBM Plex Mono',monospace;font-weight:600;font-size:14px;
          ">${reps.length}</div>`,
          iconSize: [48, 48],
          iconAnchor: [24, 24],
        });

        L.marker([avgLat, avgLng], { icon })
          .bindTooltip(
            `<strong>${zone.name}</strong><br/>${reps.length} reports · ${openInZone} open`,
            { className: 'accessmap-tooltip' },
          )
          .addTo(group);
      }
    }
  }, [filteredReports, hotspotMode, segmentMap, segments]);

  return (
    <main id="main-content" className="max-w-7xl mx-auto px-4 lg:px-6 py-6 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Coimbatore civic operations · Authority view
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
            Accessibility dashboard
          </h1>
        </div>
        <button
          type="button"
          onClick={onResetDemo}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto min-h-[44px] px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset sample data
        </button>
      </div>

      {/* Flat Key Metrics Strip (single-level hairline grid, tabular numerals) */}
      <section
        aria-label="Corridor summary metrics"
        className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 tabular-nums"
      >
        <div className="p-4">
          <p className="text-xs text-slate-500">Open reports</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 mt-1">
            {openCount}
          </p>
        </div>
        <div className="p-4 border-l border-slate-200 lg:border-l-0">
          <p className="text-xs text-slate-500">Verified tier</p>
          <p className="font-mono text-2xl font-semibold text-[#0F5C5E] mt-1">
            {verifiedCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Resolved</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 mt-1">
            {resolvedCount}
          </p>
        </div>
        <div className="p-4 border-l border-slate-200 lg:border-l-0">
          <p className="text-xs text-slate-500">Avg confidence</p>
          <p className="font-mono text-2xl font-semibold text-slate-900 mt-1">
            {avgConfidence}%
          </p>
        </div>
      </section>

      {/* Filters Toolbar */}
      <section
        aria-label="Filter dashboard reports"
        className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3.5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="admin-type-filter" className="sr-only">
            Filter by obstacle type
          </label>
          <select
            id="admin-type-filter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as ObstacleType | 'all')}
            className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="all">All obstacle types</option>
            {OBSTACLE_ORDER.map((t) => (
              <option key={t} value={t}>
                {OBSTACLE_LABELS[t]}
              </option>
            ))}
          </select>

          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200"
            role="tablist"
            aria-label="Filter by report status"
          >
            {(['all', 'active', 'verified', 'resolved'] as StatusFilter[]).map((st) => (
              <button
                key={st}
                type="button"
                role="tab"
                aria-selected={statusFilter === st}
                onClick={() => setStatusFilter(st)}
                className={`min-h-[36px] px-3 rounded-md text-xs font-semibold capitalize whitespace-nowrap transition-colors ${
                  statusFilter === st
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Map View Mode Toggle */}
        <div
          className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200 self-start md:self-auto"
          role="group"
          aria-label="Hotspot map display mode"
        >
          <button
            type="button"
            onClick={() => setHotspotMode('heatmap')}
            className={`min-h-[36px] px-3 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              hotspotMode === 'heatmap'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Heatmap
          </button>
          <button
            type="button"
            onClick={() => setHotspotMode('clusters')}
            className={`min-h-[36px] px-3 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
              hotspotMode === 'clusters'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Zone clusters
          </button>
        </div>
      </section>

      {/* Main Split: Hotspot Map + Most Reported Segments Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section
          aria-label="Obstacle hotspot map"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col min-h-[340px]"
        >
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="font-display text-sm font-bold text-slate-900">
              {hotspotMode === 'heatmap'
                ? 'Obstacle density heatmap'
                : 'Corridor zone clusters'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Showing {filteredReports.length} matching{' '}
              {filteredReports.length === 1 ? 'report' : 'reports'}
            </p>
          </div>
          <div ref={mapContainerRef} className="flex-1 min-h-[280px] w-full" />
        </section>

        <section
          aria-label="Most frequently reported segments"
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
        >
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Most reported segments
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Prioritized by active unresolved reports
            </p>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Segment</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Open</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Score</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Conf</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {segmentRankings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                      No segments match the current filters.
                    </td>
                  </tr>
                ) : (
                  segmentRankings.slice(0, 10).map((row) => {
                    const meta = getTierMeta(row.score?.tier ?? 'passable');
                    return (
                      <tr key={row.segment.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900">
                            {row.segment.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Route {row.segment.routeShort} · {meta.label}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900">
                          {row.active}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                          {row.total}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-semibold ${meta.textClass}`}
                        >
                          {row.score?.passability ?? '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-700">
                          {row.score ? `${row.score.confidence}%` : '-'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Verification & Resolution Action Queue */}
      <section
        aria-label="Reports verification queue"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              Field reports queue
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Verifying raises source weight and freshness half-life; resolving restores segment passability immediately.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Obstacle &amp; note</th>
                <th className="py-2.5 px-3 font-semibold">Segment</th>
                <th className="py-2.5 px-3 font-semibold">Age</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredReports.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-slate-500">
                    No reports match these filters.
                  </td>
                </tr>
              ) : (
                filteredReports.map((rep) => {
                  const seg = segmentMap.get(rep.segmentId);
                  const isResolved = rep.status === ReportStatus.Resolved;
                  const isVerified =
                    rep.source === ReportSource.Verified ||
                    rep.status === ReportStatus.Verified;

                  return (
                    <tr key={rep.id} className="hover:bg-slate-50 align-top">
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-semibold text-slate-900">
                          {OBSTACLE_LABELS[rep.type]}
                        </div>
                        <div className="text-slate-600 mt-0.5 leading-snug">
                          {rep.note}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-medium text-slate-800">
                          {seg?.name ?? rep.segmentId}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Route {seg?.routeShort ?? '?'} · {rep.reporterLabel}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-slate-600 tabular-nums">
                        {formatRelativeTime(rep.createdAt)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-semibold">
                        {isResolved ? (
                          <span className="text-emerald-700">Resolved</span>
                        ) : isVerified ? (
                          <span className="text-[#0F5C5E]">Verified</span>
                        ) : (
                          <span className="text-amber-700">Pending</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {!isVerified && !isResolved && (
                            <button
                              type="button"
                              onClick={() => onVerifyReport(rep.id)}
                              className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-[#0F5C5E] text-[#0F5C5E] hover:bg-[#0F5C5E] hover:text-white text-xs font-semibold transition-colors"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              Verify
                            </button>
                          )}
                          {!isResolved && (
                            <button
                              type="button"
                              onClick={() => onResolveReport(rep.id)}
                              className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-emerald-700 text-emerald-800 hover:bg-emerald-700 hover:text-white text-xs font-semibold transition-colors"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Resolve
                            </button>
                          )}
                          {isResolved && (
                            <span className="text-[11px] text-slate-400">Closed</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
};
