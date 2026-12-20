import {
  ConfidenceLevel,
  MobilityProfile,
  OBSTACLE_LABELS,
  ObstacleReport,
  ObstacleType,
  PassabilityTier,
  ReportSource,
  ReportStatus,
  RouteDefinition,
  RouteScore,
  RouteSegment,
  SegmentScore,
} from '../types/accessmap';
import { formatShortRelative } from './format';

/**
 * Mobility profile penalty matrix (points deducted at full fresh weight = 1.0).
 * Switching profiles immediately shifts segment passability and route rankings:
 * - Wheelchair penalizes blocked ramps & steep slopes most severely.
 * - Walking stick penalizes broken footpaths, waterlogging & uneven surfaces.
 * - Low vision penalizes missing footpaths, construction barriers & narrow passages.
 */
export const PROFILE_PENALTIES: Record<MobilityProfile, Record<ObstacleType, number>> = {
  [MobilityProfile.Wheelchair]: {
    [ObstacleType.BlockedRamp]: 58,
    [ObstacleType.SteepSlope]: 42,
    [ObstacleType.Construction]: 46,
    [ObstacleType.NoFootpath]: 44,
    [ObstacleType.NarrowPassage]: 34,
    [ObstacleType.BrokenFootpath]: 28,
    [ObstacleType.Waterlogging]: 24,
  },
  [MobilityProfile.WalkingStick]: {
    [ObstacleType.BrokenFootpath]: 48,
    [ObstacleType.Waterlogging]: 42,
    [ObstacleType.Construction]: 40,
    [ObstacleType.NoFootpath]: 34,
    [ObstacleType.SteepSlope]: 26,
    [ObstacleType.BlockedRamp]: 18,
    [ObstacleType.NarrowPassage]: 20,
  },
  [MobilityProfile.LowVision]: {
    [ObstacleType.Construction]: 54,
    [ObstacleType.NoFootpath]: 52,
    [ObstacleType.Waterlogging]: 36,
    [ObstacleType.NarrowPassage]: 38,
    [ObstacleType.BrokenFootpath]: 34,
    [ObstacleType.BlockedRamp]: 24,
    [ObstacleType.SteepSlope]: 16,
  },
};

const SEVERITY_MULTIPLIER: Record<'low' | 'medium' | 'high', number> = {
  low: 0.55,
  medium: 0.9,
  high: 1.2,
};

/**
 * CONFIDENCE SCORE FORMULA (0–100)
 * --------------------------------
 * Each segment's confidence reflects how trustworthy and fresh its current reports are:
 *
 *   1. Exponential Time Decay (per report):
 *        decay = exp(-ln(2) * ageHours / halfLifeHours)
 *      - Community (unverified) reports: halfLife = 18h
 *        -> loses ~60% weight after 24h and ~84% weight after 48h.
 *      - Verified tier reports (inspector/NGO/authority): halfLife = 120h (5 days)
 *        -> remains trustworthy much longer between audits.
 *
 *   2. Source Tier Weight:
 *        tierWeight = 2.6 (if Verified source or status === 'verified') else 1.0 (Community)
 *        effectiveWeight = tierWeight * decay
 *
 *   3. Volume / Freshness Saturation (0–1):
 *        volumeScore = 1 - exp(-totalEffectiveWeight / 1.55)
 *      - A single fresh community report yields ~0.48;
 *      - One fresh verified audit yields ~0.81;
 *      - Two corroborating reports push past 0.90.
 *
 *   4. Agreement Ratio (0–1):
 *        agreement = (count of reports sharing the dominant obstacle type) / (total active reports)
 *      - Conflicting obstacle types slightly reduce confidence to surface uncertainty.
 *
 *   5. Final Confidence (0–100):
 *        confidence = clamp(18 + 52 * volumeScore + 18 * agreement + 12 * hasVerifiedRecent, 0, 100)
 *      - Resolved audits still contribute a freshness floor ("confirmed clear today").
 */
export const COMMUNITY_HALF_LIFE_HOURS = 18;
export const VERIFIED_HALF_LIFE_HOURS = 120;
export const VERIFIED_WEIGHT_MULTIPLIER = 2.6;

export function getReportDecayWeight(report: ObstacleReport, nowMs: number): {
  decay: number;
  effectiveWeight: number;
  ageHours: number;
  isVerifiedTier: boolean;
} {
  const createdMs = new Date(report.createdAt).getTime();
  const ageHours = Math.max(0, (nowMs - createdMs) / (1000 * 60 * 60));
  const isVerifiedTier =
    report.source === ReportSource.Verified || report.status === ReportStatus.Verified;
  const halfLife = isVerifiedTier ? VERIFIED_HALF_LIFE_HOURS : COMMUNITY_HALF_LIFE_HOURS;
  const decay = Math.exp((-Math.LN2 * ageHours) / halfLife);
  const tierWeight = isVerifiedTier ? VERIFIED_WEIGHT_MULTIPLIER : 1.0;

  return {
    decay,
    effectiveWeight: tierWeight * decay,
    ageHours,
    isVerifiedTier,
  };
}

export function getConfidenceLevel(confidence: number): ConfidenceLevel {
  if (confidence >= 76) return 'High';
  if (confidence >= 52) return 'Moderate';
  if (confidence >= 34) return 'Low';
  return 'Stale';
}

export function getPassabilityTier(passability: number): PassabilityTier {
  if (passability >= 74) return 'passable';
  if (passability >= 48) return 'caution';
  return 'blocked';
}

export function scoreSegment(
  segment: RouteSegment,
  allReports: ObstacleReport[],
  profile: MobilityProfile,
  nowMs: number = Date.now(),
): SegmentScore {
  const segmentReports = allReports
    .filter((r) => r.segmentId === segment.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const activeReports = segmentReports.filter((r) => r.status !== ReportStatus.Resolved);
  const resolvedReports = segmentReports.filter((r) => r.status === ReportStatus.Resolved);
  const recentCutoffHours = 72;

  const activeWeighted = activeReports.map((report) => ({
    report,
    ...getReportDecayWeight(report, nowMs),
  }));

  const resolvedWeighted = resolvedReports.map((report) => ({
    report,
    ...getReportDecayWeight(report, nowMs),
  }));

  const totalEffectiveWeight =
    activeWeighted.reduce((sum, x) => sum + x.effectiveWeight, 0) +
    resolvedWeighted.reduce((sum, x) => sum + x.effectiveWeight * 0.85, 0);

  const hasVerifiedRecent = [...activeWeighted, ...resolvedWeighted].some(
    (x) => x.isVerifiedTier && x.ageHours <= 120,
  );
  const hasCommunityActive = activeWeighted.some((x) => !x.isVerifiedTier);

  // Agreement ratio across active reports
  let agreementRatio = 1;
  let topObstacle: ObstacleType | null = null;
  let topObstacleNote: string | null = null;

  if (activeWeighted.length > 0) {
    const typeCounts = new Map<ObstacleType, number>();
    const typeWeights = new Map<ObstacleType, number>();
    let bestWeight = -1;
    let bestReport: ObstacleReport | null = null;

    for (const item of activeWeighted) {
      const t = item.report.type;
      typeCounts.set(t, (typeCounts.get(t) ?? 0) + 1);
      const sevMult = SEVERITY_MULTIPLIER[item.report.severity ?? 'medium'];
      const w = item.effectiveWeight * sevMult;
      typeWeights.set(t, (typeWeights.get(t) ?? 0) + w);
      if (w > bestWeight) {
        bestWeight = w;
        bestReport = item.report;
      }
    }

    let maxCount = 0;
    for (const [type, count] of typeCounts.entries()) {
      if (count > maxCount) {
        maxCount = count;
        topObstacle = type;
      }
    }
    agreementRatio = maxCount / activeWeighted.length;
    topObstacleNote = bestReport?.note ?? null;
  }

  // Freshness average across all evidence
  const allEvidence = [...activeWeighted, ...resolvedWeighted];
  const freshnessRatio =
    allEvidence.length > 0
      ? Math.max(...allEvidence.map((x) => x.decay))
      : 0.15;

  // Confidence calculation (0–100)
  const volumeScore = 1 - Math.exp(-totalEffectiveWeight / 1.55);
  const rawConfidence =
    allEvidence.length === 0
      ? 22
      : 18 + 52 * volumeScore + 18 * agreementRatio + (hasVerifiedRecent ? 12 : 0);
  const confidence = Math.round(Math.min(100, Math.max(12, rawConfidence)));

  // Confidence-adjusted obstacle penalty for the selected mobility profile
  const penalties = PROFILE_PENALTIES[profile];
  let totalPenalty = 0;

  if (activeWeighted.length > 0) {
    // Group by obstacle type so corroborating reports strengthen certainty without double-penalizing wildly
    const byType = new Map<ObstacleType, typeof activeWeighted>();
    for (const item of activeWeighted) {
      const arr = byType.get(item.report.type) ?? [];
      arr.push(item);
      byType.set(item.report.type, arr);
    }

    for (const [type, items] of byType.entries()) {
      const basePenalty = penalties[type];
      const maxDecayWeight = Math.max(
        ...items.map((x) => {
          const sev = SEVERITY_MULTIPLIER[x.report.severity ?? 'medium'];
          const sourceFactor = x.isVerifiedTier ? 1.15 : 0.92;
          return Math.min(1.25, x.decay * sev * sourceFactor);
        }),
      );
      const consensusBoost = 1 + Math.min(0.28, (items.length - 1) * 0.14);
      totalPenalty += basePenalty * maxDecayWeight * consensusBoost;
    }
  }

  // Small freshness bonus if segment was recently verified clear
  const recentClearBonus =
    activeWeighted.length === 0 && resolvedWeighted.some((x) => x.ageHours <= 72) ? 4 : 0;

  const passability = Math.round(
    Math.min(100, Math.max(4, segment.baseAccessibility - totalPenalty + recentClearBonus)),
  );

  // Determine dominant source tier label
  let sourceTier: SegmentScore['sourceTier'] = 'Unverified baseline';
  if (hasVerifiedRecent && hasCommunityActive) sourceTier = 'Verified + Community';
  else if (hasVerifiedRecent || resolvedWeighted.some((x) => x.isVerifiedTier)) sourceTier = 'Verified';
  else if (activeWeighted.length > 0 || resolvedWeighted.length > 0) sourceTier = 'Community';

  // Latest verified timestamp (includes resolved audits)
  const verifiedDates = segmentReports
    .filter((r) => r.source === ReportSource.Verified || r.status === ReportStatus.Verified)
    .map((r) => new Date(r.createdAt).getTime());
  const lastVerifiedAt =
    verifiedDates.length > 0 ? new Date(Math.max(...verifiedDates)).toISOString() : null;

  const recentReportCount = segmentReports.filter((r) => {
    const ageHours = (nowMs - new Date(r.createdAt).getTime()) / (1000 * 60 * 60);
    return ageHours <= recentCutoffHours && r.status !== ReportStatus.Resolved;
  }).length;

  const photos = segmentReports
    .filter((r) => Boolean(r.photoUrl))
    .map((r) => ({
      reportId: r.id,
      url: r.photoUrl!,
      caption: r.photoCaption || r.note || OBSTACLE_LABELS[r.type],
      type: r.type,
      createdAt: r.createdAt,
      source: r.source,
    }));

  // Only surface topObstacle as warning if its penalty is meaningful
  const displayObstacle = passability < 86 && topObstacle ? topObstacle : null;

  return {
    segment,
    passability,
    confidence,
    confidenceLevel: getConfidenceLevel(confidence),
    tier: getPassabilityTier(passability),
    activeReports,
    recentReportCount,
    agreementRatio,
    topObstacle: displayObstacle,
    topObstacleNote: displayObstacle ? topObstacleNote : null,
    freshnessRatio,
    lastVerifiedAt,
    sourceTier,
    photos,
  };
}

export function scoreRoutes(
  routes: RouteDefinition[],
  segments: RouteSegment[],
  reports: ObstacleReport[],
  profile: MobilityProfile,
  nowMs: number = Date.now(),
): RouteScore[] {
  const segmentMap = new Map<string, SegmentScore>();
  for (const seg of segments) {
    segmentMap.set(seg.id, scoreSegment(seg, reports, profile, nowMs));
  }

  const scored: RouteScore[] = routes.map((route) => {
    const segScores = route.segmentIds
      .map((id) => segmentMap.get(id))
      .filter((s): s is SegmentScore => Boolean(s));

    const totalMeters = segScores.reduce((sum, s) => sum + s.segment.lengthMeters, 0);
    const baseMinutes = segScores.reduce((sum, s) => sum + s.segment.durationMinutes, 0);

    // Weighted average passability + bottleneck penalty (a single blocked ramp ruins the journey)
    const avgPassability =
      segScores.reduce((sum, s) => sum + s.passability * s.segment.lengthMeters, 0) /
      Math.max(1, totalMeters);
    const minPassability = segScores.reduce((min, s) => Math.min(min, s.passability), 100);
    const blockedCount = segScores.filter((s) => s.tier === 'blocked').length;

    const passability = Math.round(
      Math.min(
        100,
        Math.max(
          12,
          avgPassability * 0.72 + minPassability * 0.28 - Math.min(12, blockedCount * 3),
        ),
      ),
    );

    const confidence = Math.round(
      segScores.reduce((sum, s) => sum + s.confidence * s.segment.lengthMeters, 0) /
        Math.max(1, totalMeters),
    );

    // Active obstacles weighted by freshness (don't over-count resolved or very stale minor items)
    const activeObstacleCount = segScores.reduce(
      (sum, s) => sum + s.activeReports.length,
      0,
    );

    // Minor time detour adjustment for caution/blocked segments
    const estimatedMinutes = Math.round(
      baseMinutes +
        segScores.filter((s) => s.tier === 'caution').length * 1.5 +
        blockedCount * 3.5,
    );

    // Find worst caution/blocked segment for screen-reader summary
    const worstSeg = [...segScores].sort((a, b) => a.passability - b.passability)[0];
    const topCaution =
      worstSeg && worstSeg.topObstacle && worstSeg.passability < 82
        ? {
            segmentName: worstSeg.segment.name,
            landmarkHint: worstSeg.segment.landmarkHint,
            obstacleType: worstSeg.topObstacle,
            note: worstSeg.topObstacleNote ?? OBSTACLE_LABELS[worstSeg.topObstacle],
          }
        : null;

    const verifiedTimestamps = segScores
      .map((s) => (s.lastVerifiedAt ? new Date(s.lastVerifiedAt).getTime() : 0))
      .filter((t) => t > 0);
    const lastVerifiedAt =
      verifiedTimestamps.length > 0
        ? new Date(Math.max(...verifiedTimestamps)).toISOString()
        : null;

    const tier = getPassabilityTier(passability);

    const cautionPhrase = topCaution
      ? `1 top caution: ${OBSTACLE_LABELS[topCaution.obstacleType].toLowerCase()} near ${topCaution.landmarkHint.toLowerCase()}`
      : 'no major obstacles reported';

    const verifiedPhrase = lastVerifiedAt
      ? `last verified ${formatShortRelative(lastVerifiedAt)}`
      : 'community reports only';

    const screenReaderSummary = `Route ${route.shortLabel}, ${estimatedMinutes} minutes, ${cautionPhrase}, confidence ${confidence}%, ${verifiedPhrase}.`;

    return {
      route,
      segments: segScores,
      passability,
      confidence,
      estimatedMinutes,
      totalMeters,
      activeObstacleCount,
      tier,
      isRecommended: false,
      topCaution,
      lastVerifiedAt,
      screenReaderSummary,
    };
  });

  // Sort by passability primarily, breaking close ties with confidence & shorter time
  const sorted = [...scored].sort((a, b) => {
    const scoreA = a.passability + a.confidence * 0.12 - a.estimatedMinutes * 0.15;
    const scoreB = b.passability + b.confidence * 0.12 - b.estimatedMinutes * 0.15;
    return scoreB - scoreA;
  });

  const bestId = sorted[0]?.route.id;
  return scored.map((r) => ({
    ...r,
    isRecommended: r.route.id === bestId,
  }));
}
