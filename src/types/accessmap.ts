export enum ObstacleType {
  BrokenFootpath = 'broken_footpath',
  BlockedRamp = 'blocked_ramp',
  Construction = 'construction',
  NoFootpath = 'no_footpath',
  SteepSlope = 'steep_slope',
  Waterlogging = 'waterlogging',
  NarrowPassage = 'narrow_passage',
}

export enum MobilityProfile {
  Wheelchair = 'wheelchair',
  WalkingStick = 'walking_stick',
  LowVision = 'low_vision',
}

export enum ReportSource {
  Community = 'community',
  Verified = 'verified',
}

export enum ReportStatus {
  Active = 'active',
  Verified = 'verified',
  Resolved = 'resolved',
}

export type PassabilityTier = 'passable' | 'caution' | 'blocked';

export type ConfidenceLevel = 'High' | 'Moderate' | 'Low' | 'Stale';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Landmark {
  id: string;
  label: string;
  subtitle: string;
  kind: 'start' | 'transit' | 'destination';
  coords: LatLng;
}

export interface RouteSegment {
  id: string;
  routeId: 'route-a' | 'route-b' | 'route-c';
  routeShort: 'A' | 'B' | 'C';
  order: number;
  name: string;
  landmarkHint: string;
  lengthMeters: number;
  durationMinutes: number;
  /** Baseline surface quality before active obstacles (0–100) */
  baseAccessibility: number;
  /** Coordinates forming this segment's polyline */
  path: LatLng[];
  /** Midpoint for pins/labels/auto-captured report location */
  center: LatLng;
  /** Whether a curb ramp exists here (helps Demo Mode target a realistic ramp segment) */
  hasCurbRamp?: boolean;
}

export interface RouteDefinition {
  id: 'route-a' | 'route-b' | 'route-c';
  shortLabel: 'A' | 'B' | 'C';
  name: string;
  summaryTag: string;
  segmentIds: string[];
}

export interface ObstacleReport {
  id: string;
  segmentId: string;
  type: ObstacleType;
  note: string;
  createdAt: string; // ISO string
  coords: LatLng;
  source: ReportSource;
  status: ReportStatus;
  photoUrl?: string;
  photoCaption?: string;
  reporterLabel: string;
  /** Optional severity hint from photo analysis or authority review */
  severity?: 'low' | 'medium' | 'high';
  /** True when user tapped "Simulate blocked ramp" */
  isDemo?: boolean;
}

export interface SegmentScore {
  segment: RouteSegment;
  /** Overall confidence-adjusted passability (0–100) */
  passability: number;
  /** Raw trust/freshness confidence score (0–100) */
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  tier: PassabilityTier;
  activeReports: ObstacleReport[];
  recentReportCount: number;
  /** 0–1 agreement ratio among active reports */
  agreementRatio: number;
  /** Dominant obstacle type if any active obstacle penalizes this segment */
  topObstacle: ObstacleType | null;
  topObstacleNote: string | null;
  /** Weighted age freshness index (0–1) */
  freshnessRatio: number;
  /** ISO date of latest verified report or audit, if any */
  lastVerifiedAt: string | null;
  /** Dominant source label for display */
  sourceTier: 'Verified + Community' | 'Verified' | 'Community' | 'Unverified baseline';
  /** Photos attached to active or verified reports on this segment */
  photos: Array<{
    reportId: string;
    url: string;
    caption: string;
    type: ObstacleType;
    createdAt: string;
    source: ReportSource;
  }>;
}

export interface RouteScore {
  route: RouteDefinition;
  segments: SegmentScore[];
  passability: number;
  confidence: number;
  estimatedMinutes: number;
  totalMeters: number;
  activeObstacleCount: number;
  tier: PassabilityTier;
  isRecommended: boolean;
  topCaution: {
    segmentName: string;
    landmarkHint: string;
    obstacleType: ObstacleType;
    note: string;
  } | null;
  lastVerifiedAt: string | null;
  screenReaderSummary: string;
}

export interface RerankBanner {
  id: string;
  message: string;
  detail: string;
  newRouteLabel: string;
  previousRouteLabel?: string;
  timestamp: string;
}

export interface PhotoAnalysisResult {
  obstacleType: ObstacleType;
  description: string;
  severity: 'low' | 'medium' | 'high';
  confidence: number;
}

export const OBSTACLE_LABELS: Record<ObstacleType, string> = {
  [ObstacleType.BrokenFootpath]: 'Broken footpath',
  [ObstacleType.BlockedRamp]: 'Blocked ramp',
  [ObstacleType.Construction]: 'Construction',
  [ObstacleType.NoFootpath]: 'No footpath',
  [ObstacleType.SteepSlope]: 'Steep slope',
  [ObstacleType.Waterlogging]: 'Waterlogging',
  [ObstacleType.NarrowPassage]: 'Narrow passage',
};

export const OBSTACLE_ORDER: ObstacleType[] = [
  ObstacleType.BlockedRamp,
  ObstacleType.BrokenFootpath,
  ObstacleType.Construction,
  ObstacleType.NoFootpath,
  ObstacleType.SteepSlope,
  ObstacleType.Waterlogging,
  ObstacleType.NarrowPassage,
];

export const PROFILE_LABELS: Record<
  MobilityProfile,
  { label: string; short: string; focus: string }
> = {
  [MobilityProfile.Wheelchair]: {
    label: 'Wheelchair',
    short: 'Wheelchair',
    focus: 'Prioritizes clear curb ramps, gentle slopes, and wide smooth paths',
  },
  [MobilityProfile.WalkingStick]: {
    label: 'Walking stick',
    short: 'Stick',
    focus: 'Prioritizes even pavement, firm footing, and drained crossings',
  },
  [MobilityProfile.LowVision]: {
    label: 'Low vision',
    short: 'Low vision',
    focus: 'Prioritizes continuous footpaths, unobstructed tactile edges, and safe widths',
  },
};
