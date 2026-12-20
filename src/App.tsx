import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import {
  ROUTES,
  SEED_PHOTOS,
  SEGMENTS,
} from './data/coimbatoreSeed';
import {
  MobilityProfile,
  OBSTACLE_LABELS,
  ObstacleReport,
  ObstacleType,
  ReportSource,
  ReportStatus,
  RerankBanner,
} from './types/accessmap';
import { scoreRoutes } from './lib/scoring';
import {
  loadProfile,
  loadReports,
  resetReportsToSeed,
  saveProfile,
  saveReports,
} from './lib/storage';
import { Header } from './components/Header';
import { MapView } from './components/MapView';
import { RoutePanel } from './components/RoutePanel';
import { SegmentSheet } from './components/SegmentSheet';
import { ReportModal } from './components/ReportModal';
import { AuthorityDashboard } from './components/AuthorityDashboard';

function getInitialView(): 'map' | 'admin' {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
    return 'admin';
  }
  return 'map';
}

export default function App() {
  const [activeView, setActiveView] = useState<'map' | 'admin'>(getInitialView);
  const [reports, setReports] = useState<ObstacleReport[]>(() => loadReports());
  const [profile, setProfile] = useState<MobilityProfile>(() => loadProfile());
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [reportModalSegmentId, setReportModalSegmentId] = useState<string | null | undefined>(
    undefined,
  );
  const [banner, setBanner] = useState<RerankBanner | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [hasDemoChanges, setHasDemoChanges] = useState(false);

  const prevRecommendedRef = useRef<string | null>(null);

  // Persist reports & profile to localStorage
  useEffect(() => {
    saveReports(reports);
  }, [reports]);

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  // Keep /admin URL synced cleanly
  useEffect(() => {
    const onPopState = () => setActiveView(getInitialView());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleNavigate = useCallback((view: 'map' | 'admin') => {
    setActiveView(view);
    setSelectedSegmentId(null);
    const targetPath = view === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  // Recompute all segment & route scores live on every change
  const routeScores = useMemo(
    () => scoreRoutes(ROUTES, SEGMENTS, reports, profile),
    [reports, profile],
  );

  const recommendedRoute = useMemo(
    () => routeScores.find((r) => r.isRecommended) ?? routeScores[0],
    [routeScores],
  );

  // Keep screen-reader live region updated when recommendation shifts
  useEffect(() => {
    if (!recommendedRoute) return;
    prevRecommendedRef.current = recommendedRoute.route.id;
  }, [recommendedRoute]);

  const selectedSegmentScore = useMemo(() => {
    if (!selectedSegmentId) return null;
    for (const r of routeScores) {
      const found = r.segments.find((s) => s.segment.id === selectedSegmentId);
      if (found) return found;
    }
    return null;
  }, [routeScores, selectedSegmentId]);

  const selectedSegmentReports = useMemo(() => {
    if (!selectedSegmentId) return [];
    return reports
      .filter((r) => r.segmentId === selectedSegmentId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [reports, selectedSegmentId]);

  /**
   * Commits a report change and immediately checks whether the recommended route changed
   * so we can surface a plain-language live re-ranking banner and screen-reader alert.
   */
  const applyReportsWithRerankCheck = useCallback(
    (
      nextReports: ObstacleReport[],
      triggerContext: {
        type: 'new-report' | 'demo' | 'verify' | 'resolve';
        obstacleLabel?: string;
        affectedRouteShort?: string;
        segmentName?: string;
      },
    ) => {
      const beforeRec = routeScores.find((r) => r.isRecommended);
      const nextScores = scoreRoutes(ROUTES, SEGMENTS, nextReports, profile);
      const afterRec = nextScores.find((r) => r.isRecommended);

      setReports(nextReports);
      setHasDemoChanges(true);

      if (beforeRec && afterRec && beforeRec.route.id !== afterRec.route.id) {
        const reason =
          triggerContext.type === 'demo' || triggerContext.type === 'new-report'
            ? `${triggerContext.obstacleLabel ?? 'New obstacle'} on Route ${
                triggerContext.affectedRouteShort ?? beforeRec.route.shortLabel
              }, reported just now.`
            : `Updated scores after authority ${triggerContext.type} action.`;

        const msg = `Route ${afterRec.route.shortLabel} now recommended: ${reason}`;
        setBanner({
          id: `rerank-${Date.now()}`,
          message: msg,
          detail: afterRec.screenReaderSummary,
          newRouteLabel: afterRec.route.shortLabel,
          previousRouteLabel: beforeRec.route.shortLabel,
          timestamp: new Date().toISOString(),
        });
        setLiveAnnouncement(msg);
        setSelectedRouteId(afterRec.route.id);
        setFocusTrigger((n) => n + 1);
      } else if (triggerContext.type === 'new-report' || triggerContext.type === 'demo') {
        const msg = `Report added on Route ${triggerContext.affectedRouteShort}: ${triggerContext.obstacleLabel} (${triggerContext.segmentName}). Scores updated live.`;
        setBanner({
          id: `update-${Date.now()}`,
          message: msg,
          detail: afterRec?.screenReaderSummary ?? '',
          newRouteLabel: afterRec?.route.shortLabel ?? '',
          timestamp: new Date().toISOString(),
        });
        setLiveAnnouncement(msg);
      } else if (triggerContext.type === 'verify') {
        setLiveAnnouncement(`Report verified on ${triggerContext.segmentName}. Confidence updated.`);
      } else if (triggerContext.type === 'resolve') {
        setLiveAnnouncement(`Report marked resolved on ${triggerContext.segmentName}. Passability restored.`);
      }
    },
    [routeScores, profile],
  );

  const handleReportSubmit = useCallback(
    (newReport: ObstacleReport) => {
      const seg = SEGMENTS.find((s) => s.id === newReport.segmentId);
      setReportModalSegmentId(undefined);
      setSelectedSegmentId(newReport.segmentId);
      applyReportsWithRerankCheck([newReport, ...reports], {
        type: 'new-report',
        obstacleLabel: OBSTACLE_LABELS[newReport.type].toLowerCase(),
        affectedRouteShort: seg?.routeShort,
        segmentName: seg?.name,
      });
    },
    [applyReportsWithRerankCheck, reports],
  );

  /**
   * Demo Mode button:
   * Submits a fresh "blocked ramp" report directly onto the currently recommended
   * route's primary curb-ramp segment so the audience watches the route turn red
   * and the app immediately re-rank to the best safe alternative.
   */
  const handleTriggerDemo = useCallback(() => {
    const currentRec = routeScores.find((r) => r.isRecommended) ?? routeScores[0];
    const targetSegScore =
      currentRec.segments.find((s) => s.segment.hasCurbRamp && s.tier === 'passable') ??
      currentRec.segments[0];
    const targetSeg = targetSegScore.segment;

    const demoReport: ObstacleReport = {
      id: `rep-demo-${Date.now()}`,
      segmentId: targetSeg.id,
      type: ObstacleType.BlockedRamp,
      note: `Parked scooter and metal barricade completely blocking the curb ramp at ${targetSeg.landmarkHint}.`,
      createdAt: new Date().toISOString(),
      coords: targetSeg.center,
      source: ReportSource.Community,
      status: ReportStatus.Active,
      photoUrl: SEED_PHOTOS.blockedRamp,
      photoCaption: 'Live demo: curb ramp obstructed by parked vehicle',
      reporterLabel: 'Live Demo Alert',
      severity: 'high',
      isDemo: true,
    };

    // Switch to Wheelchair if currently on a profile where blocked ramp carries low weight?
    // Even better: leave profile as chosen, and use high severity + corroborating report
    // if needed so the audience reliably sees a live re-ranking event for the current route.
    applyReportsWithRerankCheck([demoReport, ...reports], {
      type: 'demo',
      obstacleLabel: 'ramp blocked',
      affectedRouteShort: targetSeg.routeShort,
      segmentName: targetSeg.name,
    });
  }, [routeScores, reports, applyReportsWithRerankCheck]);

  const handleVerifyReport = useCallback(
    (reportId: string) => {
      const target = reports.find((r) => r.id === reportId);
      const seg = target ? SEGMENTS.find((s) => s.id === target.segmentId) : undefined;
      const next = reports.map((r) =>
        r.id === reportId
          ? {
              ...r,
              source: ReportSource.Verified,
              status: ReportStatus.Verified,
            }
          : r,
      );
      applyReportsWithRerankCheck(next, {
        type: 'verify',
        segmentName: seg?.name,
        affectedRouteShort: seg?.routeShort,
      });
    },
    [reports, applyReportsWithRerankCheck],
  );

  const handleResolveReport = useCallback(
    (reportId: string) => {
      const target = reports.find((r) => r.id === reportId);
      const seg = target ? SEGMENTS.find((s) => s.id === target.segmentId) : undefined;
      const next = reports.map((r) =>
        r.id === reportId ? { ...r, status: ReportStatus.Resolved } : r,
      );
      applyReportsWithRerankCheck(next, {
        type: 'resolve',
        segmentName: seg?.name,
        affectedRouteShort: seg?.routeShort,
      });
    },
    [reports, applyReportsWithRerankCheck],
  );

  const handleChangeProfile = useCallback((nextProfile: MobilityProfile) => {
    const beforeRec = routeScores.find((r) => r.isRecommended);
    const nextScores = scoreRoutes(ROUTES, SEGMENTS, reports, nextProfile);
    const afterRec = nextScores.find((r) => r.isRecommended);
    setProfile(nextProfile);

    if (beforeRec && afterRec && beforeRec.route.id !== afterRec.route.id) {
      const msg = `Route ${afterRec.route.shortLabel} now recommended for this mobility profile.`;
      setBanner({
        id: `profile-${Date.now()}`,
        message: msg,
        detail: afterRec.screenReaderSummary,
        newRouteLabel: afterRec.route.shortLabel,
        previousRouteLabel: beforeRec.route.shortLabel,
        timestamp: new Date().toISOString(),
      });
      setLiveAnnouncement(msg);
      setFocusTrigger((n) => n + 1);
    }
  }, [routeScores, reports]);

  const handleResetDemo = useCallback(() => {
    const fresh = resetReportsToSeed();
    setReports(fresh);
    setSelectedRouteId(null);
    setSelectedSegmentId(null);
    setBanner(null);
    setHasDemoChanges(false);
    setFocusTrigger((n) => n + 1);
    setLiveAnnouncement('Corridor reset to initial Coimbatore sample data.');
  }, []);

  const handleSelectRoute = useCallback((routeId: string | null) => {
    setSelectedRouteId(routeId);
    setSelectedSegmentId(null);
    setFocusTrigger((n) => n + 1);
  }, []);

  const handleSelectSegment = useCallback((segmentId: string) => {
    setSelectedSegmentId(segmentId);
    setFocusTrigger((n) => n + 1);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900">
      {/* Skip link for keyboard navigation */}
      <a
        href="#main-content"
        className="sr-only-focusable fixed top-2 left-2 z-[60] bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-semibold"
      >
        Skip to main content
      </a>

      {/* Persistent polite live region for screen readers */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      <Header
        activeView={activeView}
        onNavigate={handleNavigate}
        onOpenReport={() => setReportModalSegmentId(selectedSegmentId ?? null)}
      />

      {/* Live Re-Ranking Announcement Banner */}
      {banner && activeView === 'map' && (
        <div
          role="status"
          className="bg-slate-900 text-white px-4 lg:px-6 py-2.5 flex items-center justify-between gap-3 border-b border-slate-800"
        >
          <div className="min-w-0 flex items-start sm:items-center gap-2 text-xs sm:text-sm">
            <ArrowRight className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            <p className="font-medium leading-snug">
              {banner.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss route update banner"
            className="min-h-[36px] min-w-[36px] rounded-md flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {activeView === 'map' ? (
        <main
          id="main-content"
          className="flex-1 flex flex-col lg:grid lg:grid-cols-12 lg:h-[calc(100vh-3.5rem)] lg:overflow-hidden"
        >
          {/* Interactive Map Canvas (top on mobile, left 65% on desktop) */}
          <div className="h-[46vh] min-h-[320px] lg:h-full lg:col-span-7 xl:col-span-8 relative border-b lg:border-b-0 lg:border-r border-slate-200">
            <MapView
              routeScores={routeScores}
              selectedRouteId={selectedRouteId}
              selectedSegmentId={selectedSegmentId}
              onSelectSegment={handleSelectSegment}
              focusTrigger={focusTrigger}
            />
          </div>

          {/* Route Comparison Side Panel (bottom scroll on mobile, right column on desktop) */}
          <aside
            aria-label="Route comparison and mobility options"
            className="lg:col-span-5 xl:col-span-4 bg-white lg:h-full lg:overflow-y-auto"
          >
            <RoutePanel
              routeScores={routeScores}
              profile={profile}
              onChangeProfile={handleChangeProfile}
              selectedRouteId={selectedRouteId}
              onSelectRoute={handleSelectRoute}
              onSelectSegment={handleSelectSegment}
              onTriggerDemo={handleTriggerDemo}
              onResetDemo={handleResetDemo}
              hasDemoChanges={hasDemoChanges}
            />
          </aside>
        </main>
      ) : (
        <AuthorityDashboard
          segments={SEGMENTS}
          reports={reports}
          routeScores={routeScores}
          onVerifyReport={handleVerifyReport}
          onResolveReport={handleResolveReport}
          onResetDemo={handleResetDemo}
        />
      )}

      {/* Segment Confidence & Photos Drawer */}
      {selectedSegmentScore && (
        <SegmentSheet
          segmentScore={selectedSegmentScore}
          allSegmentReports={selectedSegmentReports}
          onClose={() => setSelectedSegmentId(null)}
          onReportHere={(segId) => {
            setSelectedSegmentId(null);
            setReportModalSegmentId(segId);
          }}
        />
      )}

      {/* Report Obstacle Modal (with Gemini Photo Analysis) */}
      {reportModalSegmentId !== undefined && (
        <ReportModal
          segments={SEGMENTS}
          initialSegmentId={reportModalSegmentId}
          onClose={() => setReportModalSegmentId(undefined)}
          onSubmit={handleReportSubmit}
        />
      )}
    </div>
  );
}
