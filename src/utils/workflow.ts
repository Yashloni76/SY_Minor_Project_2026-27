import type { DefectRecord, DefectStatus, Severity } from '../types/roadsense';
import { haversineMeters } from './geo';

/**
 * Allowed status transitions:
 * New -> Under review -> Confirmed -> Repaired
 * Rejected is allowed from any open state (New, Under review, Confirmed).
 */
export const ALLOWED_TRANSITIONS: Record<DefectStatus, ReadonlyArray<DefectStatus>> = {
  New: ['Under review', 'Rejected'],
  'Under review': ['Confirmed', 'Rejected'],
  Confirmed: ['Repaired', 'Rejected'],
  Repaired: [],
  Rejected: [],
};

export function canTransitionStatus(from: DefectStatus, to: DefectStatus): boolean {
  if (from === to) return false;
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function getAllowedNextStatuses(current: DefectStatus): DefectStatus[] {
  return [...ALLOWED_TRANSITIONS[current]];
}

export function computeSeverityFromArea(
  estimatedAreaM2: number,
  highSeverityAreaM2: number
): Severity {
  if (estimatedAreaM2 >= highSeverityAreaM2) {
    return 'High';
  }
  if (estimatedAreaM2 >= highSeverityAreaM2 * 0.45) {
    return 'Medium';
  }
  return 'Low';
}

export function countSeverityChangesForThreshold(
  defects: ReadonlyArray<DefectRecord>,
  nextHighSeverityAreaM2: number
): number {
  return defects.reduce((acc, defect) => {
    const recomputed = computeSeverityFromArea(
      defect.estimatedAreaM2,
      nextHighSeverityAreaM2
    );
    return recomputed !== defect.severity ? acc + 1 : acc;
  }, 0);
}

export function applySeverityThreshold(
  defects: ReadonlyArray<DefectRecord>,
  highSeverityAreaM2: number
): DefectRecord[] {
  return defects.map((defect) => ({
    ...defect,
    severity: computeSeverityFromArea(defect.estimatedAreaM2, highSeverityAreaM2),
  }));
}

export interface DeduplicationResult {
  mergedList: DefectRecord[];
  accepted: DefectRecord[];
  duplicateIds: string[];
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

/**
 * Deduplicate incoming defects against existing ones:
 * A defect is a duplicate if:
 *  - same id, OR
 *  - same damageType within mergeRadiusMeters AND detectedAt within 24 hours.
 * When matched spatially, increments mergedCount on the existing record.
 */
export function deduplicateDefects(
  existing: ReadonlyArray<DefectRecord>,
  incoming: ReadonlyArray<DefectRecord>,
  mergeRadiusMeters: number
): DeduplicationResult {
  const working: DefectRecord[] = existing.map((item) => ({ ...item }));
  const accepted: DefectRecord[] = [];
  const duplicateIds: string[] = [];

  for (const candidate of incoming) {
    const byId = working.find((e) => e.id === candidate.id);
    if (byId) {
      duplicateIds.push(candidate.id);
      continue;
    }

    const candidateTs = new Date(candidate.detectedAt).getTime();
    const spatialIdx = working.findIndex((e) => {
      if (e.damageType !== candidate.damageType) return false;
      const dist = haversineMeters(e.lat, e.lng, candidate.lat, candidate.lng);
      if (dist > mergeRadiusMeters) return false;
      const dt = Math.abs(new Date(e.detectedAt).getTime() - candidateTs);
      return dt <= TWENTY_FOUR_HOURS_MS;
    });

    if (spatialIdx >= 0) {
      const target = working[spatialIdx];
      working[spatialIdx] = {
        ...target,
        mergedCount: target.mergedCount + candidate.mergedCount,
        confidence: Math.max(target.confidence, candidate.confidence),
      };
      duplicateIds.push(candidate.id);
    } else {
      working.unshift(candidate);
      accepted.push(candidate);
    }
  }

  return {
    mergedList: working,
    accepted,
    duplicateIds,
  };
}
