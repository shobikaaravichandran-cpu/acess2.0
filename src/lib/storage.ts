import { buildSeedReports } from '../data/coimbatoreSeed';
import { MobilityProfile, ObstacleReport } from '../types/accessmap';

const REPORTS_KEY = 'accessmap_v2_reports_coimbatore_1';
const PROFILE_KEY = 'accessmap_v2_profile_1';

export function loadReports(): ObstacleReport[] {
  try {
    const raw = window.localStorage.getItem(REPORTS_KEY);
    if (!raw) return buildSeedReports();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as ObstacleReport[];
    }
    return buildSeedReports();
  } catch {
    return buildSeedReports();
  }
}

export function saveReports(reports: ObstacleReport[]): void {
  try {
    window.localStorage.setItem(REPORTS_KEY, JSON.stringify(reports));
  } catch {
    // Ignore quota errors (e.g. if user uploads very large photo data URLs)
    try {
      const stripped = reports.map((r, idx) =>
        idx > 10 && r.photoUrl?.startsWith('data:')
          ? { ...r, photoUrl: undefined }
          : r,
      );
      window.localStorage.setItem(REPORTS_KEY, JSON.stringify(stripped));
    } catch {
      // Storage unavailable
    }
  }
}

export function resetReportsToSeed(): ObstacleReport[] {
  const seed = buildSeedReports();
  saveReports(seed);
  return seed;
}

export function loadProfile(): MobilityProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (
      raw === MobilityProfile.Wheelchair ||
      raw === MobilityProfile.WalkingStick ||
      raw === MobilityProfile.LowVision
    ) {
      return raw;
    }
    return MobilityProfile.Wheelchair;
  } catch {
    return MobilityProfile.Wheelchair;
  }
}

export function saveProfile(profile: MobilityProfile): void {
  try {
    window.localStorage.setItem(PROFILE_KEY, profile);
  } catch {
    // Ignore storage errors
  }
}
