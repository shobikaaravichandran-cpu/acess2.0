import React, { useEffect } from 'react';
import {
  Camera,
  CheckCircle2,
  MapPin,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  OBSTACLE_LABELS,
  ObstacleReport,
  ReportSource,
  ReportStatus,
  SegmentScore,
} from '../types/accessmap';
import {
  formatDistanceKm,
  formatExactTimestamp,
  formatRelativeTime,
  getTierMeta,
} from '../lib/format';
import { SafeImage } from './SafeImage';

interface SegmentSheetProps {
  segmentScore: SegmentScore;
  allSegmentReports: ObstacleReport[];
  onClose: () => void;
  onReportHere: (segmentId: string) => void;
}

export const SegmentSheet: React.FC<SegmentSheetProps> = ({
  segmentScore,
  allSegmentReports,
  onClose,
  onReportHere,
}) => {
  const { segment } = segmentScore;
  const tierMeta = getTierMeta(segmentScore.tier);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end lg:items-center justify-center lg:justify-end bg-slate-900/40 backdrop-blur-[1px] lg:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="segment-sheet-title"
      onClick={onClose}
    >
      <div
        className="animate-sheet-in w-full max-w-lg max-h-[86vh] lg:max-h-[calc(100vh-2rem)] bg-white rounded-t-2xl lg:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag affordance */}
        <div className="pt-2.5 lg:hidden flex justify-center" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-slate-300" />
        </div>

        {/* Sheet Header */}
        <div className="px-5 pt-3 pb-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">
              Route {segment.routeShort} · Segment {segment.order} ·{' '}
              {formatDistanceKm(segment.lengthMeters)}
            </p>
            <h2
              id="segment-sheet-title"
              className="font-display text-lg font-bold text-slate-900 leading-snug mt-0.5"
            >
              {segment.name}
            </h2>
            <p className="text-xs text-slate-600 mt-1 inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              {segment.landmarkHint}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close segment details"
            className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Evidence Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Passability & Confidence Readout */}
          <div className="grid grid-cols-2 gap-4 pb-4 border-b border-slate-200 tabular-nums">
            <div>
              <p className="text-xs text-slate-500">Passability score</p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono text-3xl font-semibold text-slate-900">
                  {segmentScore.passability}
                </span>
                <span className={`text-sm font-semibold ${tierMeta.textClass}`}>
                  {tierMeta.label}
                </span>
              </div>
              {segmentScore.topObstacle && (
                <p className="text-xs text-slate-600 mt-1">
                  Primary issue: {OBSTACLE_LABELS[segmentScore.topObstacle]}
                </p>
              )}
            </div>

            <div>
              <p className="text-xs text-slate-500">Confidence score</p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="font-mono text-3xl font-semibold text-[#0F5C5E]">
                  {segmentScore.confidence}
                </span>
                <span className="text-sm font-semibold text-slate-700">
                  {segmentScore.confidenceLevel}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Source: {segmentScore.sourceTier}
              </p>
            </div>
          </div>

          {/* Transparent Confidence Evidence Grid */}
          <section aria-label="Confidence breakdown">
            <h3 className="text-xs font-semibold text-slate-700 mb-2.5">
              Evidence &amp; freshness
            </h3>
            <dl className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs tabular-nums">
              <div>
                <dt className="text-slate-500">Last verified</dt>
                <dd className="text-slate-900 font-semibold mt-0.5">
                  {segmentScore.lastVerifiedAt
                    ? formatRelativeTime(segmentScore.lastVerifiedAt)
                    : 'Not yet verified'}
                </dd>
                {segmentScore.lastVerifiedAt && (
                  <dd className="text-[11px] text-slate-500">
                    {formatExactTimestamp(segmentScore.lastVerifiedAt)}
                  </dd>
                )}
              </div>
              <div>
                <dt className="text-slate-500">Recent reports (72h)</dt>
                <dd className="text-slate-900 font-semibold mt-0.5">
                  {segmentScore.recentReportCount}{' '}
                  {segmentScore.recentReportCount === 1 ? 'active report' : 'active reports'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Report agreement</dt>
                <dd className="text-slate-900 font-semibold mt-0.5">
                  {Math.round(segmentScore.agreementRatio * 100)}% consensus
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Freshness weight</dt>
                <dd className="text-slate-900 font-semibold mt-0.5">
                  {Math.round(segmentScore.freshnessRatio * 100)}% remaining
                </dd>
              </div>
            </dl>
          </section>

          {/* Attached Photos */}
          {segmentScore.photos.length > 0 && (
            <section aria-label="Submitted obstacle photos">
              <div className="flex items-center gap-1.5 mb-2.5">
                <Camera className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-slate-700">
                  Photos ({segmentScore.photos.length})
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {segmentScore.photos.map((photo) => (
                  <figure
                    key={photo.reportId}
                    className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50"
                  >
                    <SafeImage
                      src={photo.url}
                      alt={`${OBSTACLE_LABELS[photo.type]} at ${segment.name}`}
                      className="w-full aspect-[4/3] object-cover"
                    />
                    <figcaption className="p-2.5 text-[11px] text-slate-600 leading-snug">
                      <span className="font-semibold text-slate-800">
                        {OBSTACLE_LABELS[photo.type]}
                      </span>
                      {' · '}
                      <span>{formatRelativeTime(photo.createdAt)}</span>
                      <p className="mt-0.5 text-slate-600">{photo.caption}</p>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}

          {/* Chronological Report Log */}
          <section aria-label="Reports for this segment">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">
              Report history ({allSegmentReports.length})
            </h3>
            {allSegmentReports.length === 0 ? (
              <p className="text-sm text-slate-500 py-3">
                No reports submitted on this segment yet. Confidence relies on baseline street data.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 border-t border-slate-200">
                {allSegmentReports.map((rep) => {
                  const isVerified =
                    rep.source === ReportSource.Verified ||
                    rep.status === ReportStatus.Verified;
                  const isResolved = rep.status === ReportStatus.Resolved;

                  return (
                    <li key={rep.id} className="py-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {OBSTACLE_LABELS[rep.type]}
                        </span>
                        <span className="text-slate-500 tabular-nums whitespace-nowrap">
                          {formatRelativeTime(rep.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-700 leading-relaxed">{rep.note}</p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                        {isResolved ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            Resolved
                          </span>
                        ) : isVerified ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#0F5C5E]">
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            Verified
                          </span>
                        ) : (
                          <span>Community report</span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{rep.reporterLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {rep.coords.lat.toFixed(4)}, {rep.coords.lng.toFixed(4)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Sticky Bottom CTA */}
        <div className="p-4 border-t border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => onReportHere(segment.id)}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F5C5E] hover:bg-[#0B4749] active:scale-[0.99] text-white text-sm font-semibold transition-all"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Report obstacle on this segment</span>
          </button>
        </div>
      </div>
    </div>
  );
};
