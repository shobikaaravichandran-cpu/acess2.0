import React from 'react';
import {
  AlertTriangle,
  ChevronRight,
  RotateCcw,
  ShieldCheck,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  MobilityProfile,
  OBSTACLE_LABELS,
  PROFILE_LABELS,
  RouteScore,
} from '../types/accessmap';
import { formatDistanceKm, formatRelativeTime, getTierMeta } from '../lib/format';

interface RoutePanelProps {
  routeScores: RouteScore[];
  profile: MobilityProfile;
  onChangeProfile: (profile: MobilityProfile) => void;
  selectedRouteId: string | null;
  onSelectRoute: (routeId: string | null) => void;
  onSelectSegment: (segmentId: string) => void;
  onTriggerDemo: () => void;
  onResetDemo: () => void;
  hasDemoChanges: boolean;
}

const PROFILES: MobilityProfile[] = [
  MobilityProfile.Wheelchair,
  MobilityProfile.WalkingStick,
  MobilityProfile.LowVision,
];

export const RoutePanel: React.FC<RoutePanelProps> = ({
  routeScores,
  profile,
  onChangeProfile,
  selectedRouteId,
  onSelectRoute,
  onSelectSegment,
  onTriggerDemo,
  onResetDemo,
  hasDemoChanges,
}) => {
  const recommended = routeScores.find((r) => r.isRecommended) ?? routeScores[0];

  // Display recommended route first so commuters see the best option at the top
  const orderedRoutes = [...routeScores].sort((a, b) => {
    if (a.isRecommended && !b.isRecommended) return -1;
    if (!a.isRecommended && b.isRecommended) return 1;
    return b.passability - a.passability;
  });

  return (
    <div className="flex flex-col gap-5 p-4 lg:p-5">
      {/* Corridor Heading + Demo Trigger */}
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium text-slate-500">
          Coimbatore pilot corridor
        </p>
        <h1 className="font-display text-xl lg:text-[22px] font-bold tracking-tight text-slate-900 leading-snug text-balance">
          SKCET to CMCH via Kuniamuthur
        </h1>
      </div>

      {/* Screen-reader / Plain-text Journey Summary */}
      {recommended && (
        <section
          aria-label="Recommended route plain-text summary"
          className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-3"
        >
          <div className="flex items-start gap-2.5">
            <Volume2
              className="w-4 h-4 text-[#0F5C5E] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-800">
                Voice &amp; screen-reader summary
              </p>
              <p className="text-sm text-slate-700 leading-relaxed mt-0.5">
                {recommended.screenReaderSummary}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Mobility Profile Switcher */}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-xs font-semibold text-slate-700">
          Mobility profile
        </legend>
        <div
          className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200"
          role="radiogroup"
          aria-label="Select mobility profile"
        >
          {PROFILES.map((p) => {
            const active = p === profile;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChangeProfile(p)}
                className={`min-h-[44px] px-2 py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-all ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {PROFILE_LABELS[p].short}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-slate-500 leading-snug">
          {PROFILE_LABELS[profile].focus}.
        </p>
      </fieldset>

      {/* Demo Mode Trigger */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onTriggerDemo}
          className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-semibold transition-all whitespace-nowrap"
        >
          <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Demo: block ramp on Route {recommended?.route.shortLabel}</span>
        </button>
        {hasDemoChanges && (
          <button
            type="button"
            onClick={onResetDemo}
            aria-label="Reset sample corridor data"
            title="Reset sample data"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors shrink-0"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Route Comparison List */}
      <section aria-label="Alternative routes comparison" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-700">
            Alternative routes
          </h2>
          {selectedRouteId && (
            <button
              type="button"
              onClick={() => onSelectRoute(null)}
              className="text-xs font-semibold text-[#0F5C5E] hover:underline min-h-[32px] px-1"
            >
              Show all 3
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          {orderedRoutes.map((rs) => {
            const tierMeta = getTierMeta(rs.tier);
            const isSelected = selectedRouteId === rs.route.id;

            return (
              <div
                key={rs.route.id}
                className={`rounded-xl border bg-white transition-all overflow-hidden ${
                  isSelected
                    ? 'border-[#0F5C5E] ring-1 ring-[#0F5C5E]'
                    : rs.isRecommended
                    ? 'border-emerald-300'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    onSelectRoute(isSelected ? null : rs.route.id)
                  }
                  aria-expanded={isSelected}
                  className="w-full text-left p-3.5 min-h-[44px] focus-visible:outline-offset-[-2px]"
                >
                  {/* Top row: Route name + Recommended text marker */}
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-sm font-bold text-slate-900 leading-snug">
                      {rs.route.name}
                    </h3>
                    {rs.isRecommended && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 whitespace-nowrap shrink-0">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        Recommended
                      </span>
                    )}
                  </div>

                  {/* Clean unboxed metadata row */}
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                    <span className={`font-semibold ${tierMeta.textClass}`}>
                      {tierMeta.label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{rs.estimatedMinutes} min</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDistanceKm(rs.totalMeters)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {rs.activeObstacleCount}{' '}
                      {rs.activeObstacleCount === 1 ? 'report' : 'reports'}
                    </span>
                  </div>

                  {/* Quantitative Score Strip */}
                  <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-2 gap-3 tabular-nums">
                    <div>
                      <div className="text-[11px] text-slate-500">Passability</div>
                      <div className="flex items-baseline gap-1.5 mt-0.5">
                        <span className="font-mono text-lg font-semibold text-slate-900 leading-none">
                          {rs.passability}
                        </span>
                        <span className="text-[11px] text-slate-500">/ 100</span>
                      </div>
                      <div
                        className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${rs.passability}%`,
                            backgroundColor: tierMeta.stroke,
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-500">Confidence</div>
                      <div className="flex items-baseline gap-1.5 mt-0.5">
                        <span className="font-mono text-lg font-semibold text-slate-900 leading-none">
                          {rs.confidence}%
                        </span>
                        <span className="text-[11px] text-slate-500 truncate">
                          {rs.lastVerifiedAt
                            ? `ver. ${formatRelativeTime(rs.lastVerifiedAt)}`
                            : 'community'}
                        </span>
                      </div>
                      <div
                        className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full bg-[#0F5C5E] transition-all duration-300"
                          style={{ width: `${rs.confidence}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </button>

                {/* Expanded segment list when a route card is selected */}
                {isSelected && (
                  <div className="border-t border-slate-100 bg-slate-50/70 divide-y divide-slate-200/70">
                    {rs.segments.map((segScore) => {
                      const sm = getTierMeta(segScore.tier);
                      return (
                        <button
                          key={segScore.segment.id}
                          type="button"
                          onClick={() => onSelectSegment(segScore.segment.id)}
                          className="w-full px-3.5 py-2.5 min-h-[44px] flex items-center justify-between gap-2 text-left hover:bg-white transition-colors"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-slate-800 truncate">
                              {segScore.segment.order}. {segScore.segment.name}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              <span className={`font-semibold ${sm.textClass}`}>
                                {sm.label} ({segScore.passability})
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>Conf {segScore.confidence}%</span>
                              {segScore.topObstacle && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-0.5 text-slate-700 truncate">
                                    <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    {OBSTACLE_LABELS[segScore.topObstacle]}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Quiet transparency note on freshness decay */}
      <footer className="pt-2 border-t border-slate-200 text-[11px] text-slate-500 leading-relaxed">
        Scores update live as reports arrive. Unverified community reports lose most weight after 48 hours; verified inspections stay authoritative longer. Tap any route line on the map to inspect evidence.
      </footer>
    </div>
  );
};
