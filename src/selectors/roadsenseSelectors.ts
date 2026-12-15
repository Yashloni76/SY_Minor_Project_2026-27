import { eachDayOfInterval, parseISO } from 'date-fns';
import type {
  AppSettings,
  BusTrip,
  DamageType,
  DateRangeFilter,
  DefectRecord,
  EdgeDevice,
  GlobalFilters,
  NotificationItem,
  Severity,
  SyncLogEntry,
} from '../types/roadsense';
import {
  formatDurationMinutes,
  formatShortDate,
  getPreviousDateRange,
  isSameUtcDay,
  isWithinDateRange,
  toUtcDateString,
} from '../utils/dates';
import { haversineMeters, trackDistanceKm } from '../utils/geo';

export function filterDefectsByGlobal(
  defects: ReadonlyArray<DefectRecord>,
  filters: GlobalFilters
): DefectRecord[] {
  const q = filters.q.trim().toLowerCase();
  return defects.filter((d) => {
    if (!isWithinDateRange(d.detectedAt, filters.dateRange)) return false;
    if (
      q &&
      !d.id.toLowerCase().includes(q) &&
      !d.roadName.toLowerCase().includes(q) &&
      !d.damageType.toLowerCase().includes(q) &&
      !d.busId.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });
}

export interface KpiSummary {
  totalDefects: number;
  totalDeltaPct: number | null;
  highSeverity: number;
  highDeltaPct: number | null;
  detectedToday: number;
  awaitingReview: number;
  avgConfidence: number;
  repairRatePct: number;
  repairRateDeltaPts: number | null;
  lastSyncAt: string | null;
  totalPendingUploads: number;
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

export function kpis(
  allDefects: ReadonlyArray<DefectRecord>,
  range: DateRangeFilter,
  settings: AppSettings,
  devices: ReadonlyArray<EdgeDevice>,
  now: Date = new Date()
): KpiSummary {
  const current = allDefects.filter((d) => isWithinDateRange(d.detectedAt, range));
  const prevRange = getPreviousDateRange(range);
  const previous = allDefects.filter((d) => isWithinDateRange(d.detectedAt, prevRange));

  const activeCurrent = current.filter((d) => d.status !== 'Rejected');
  const activePrevious = previous.filter((d) => d.status !== 'Rejected');

  const highCurrent = activeCurrent.filter((d) => d.severity === 'High').length;
  const highPrevious = activePrevious.filter((d) => d.severity === 'High').length;

  const detectedToday = allDefects.filter((d) => isSameUtcDay(d.detectedAt, now)).length;
  const awaitingReview = reviewQueue(allDefects, settings).length;

  const avgConfidence =
    current.length > 0
      ? Number((current.reduce((sum, d) => sum + d.confidence, 0) / current.length).toFixed(2))
      : 0;

  const repairedCurrent = activeCurrent.filter((d) => d.status === 'Repaired').length;
  const repairRatePct =
    activeCurrent.length > 0
      ? Number(((repairedCurrent / activeCurrent.length) * 100).toFixed(1))
      : 0;

  const repairedPrev = activePrevious.filter((d) => d.status === 'Repaired').length;
  const prevRepairRatePct =
    activePrevious.length > 0 ? (repairedPrev / activePrevious.length) * 100 : 0;
  const repairRateDeltaPts =
    activePrevious.length > 0
      ? Number((repairRatePct - prevRepairRatePct).toFixed(1))
      : null;

  const latestSyncMs = devices.reduce((max, dev) => {
    const ms = new Date(dev.lastSyncAt).getTime();
    return ms > max ? ms : max;
  }, 0);

  const totalPendingUploads = devices.reduce((sum, d) => sum + d.localQueue.length, 0);

  return {
    totalDefects: current.length,
    totalDeltaPct: computeDeltaPct(current.length, previous.length),
    highSeverity: highCurrent,
    highDeltaPct: computeDeltaPct(highCurrent, highPrevious),
    detectedToday,
    awaitingReview,
    avgConfidence,
    repairRatePct,
    repairRateDeltaPts,
    lastSyncAt: latestSyncMs > 0 ? new Date(latestSyncMs).toISOString() : null,
    totalPendingUploads,
  };
}

export interface DayCountPoint {
  date: string; // YYYY-MM-DD
  label: string; // dd MMM
  count: number;
  high: number;
  medium: number;
  low: number;
}

export function countsByDay(
  defects: ReadonlyArray<DefectRecord>,
  range: DateRangeFilter
): DayCountPoint[] {
  const start = parseISO(`${range.from}T00:00:00.000Z`);
  const end = parseISO(`${range.to}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [];
  }

  const days = eachDayOfInterval({ start, end });
  const map = new Map<string, DayCountPoint>();
  for (const day of days) {
    const key = toUtcDateString(day);
    map.set(key, {
      date: key,
      label: formatShortDate(key),
      count: 0,
      high: 0,
      medium: 0,
      low: 0,
    });
  }

  for (const defect of defects) {
    const key = defect.detectedAt.slice(0, 10);
    const bucket = map.get(key);
    if (!bucket) continue;
    bucket.count += 1;
    if (defect.severity === 'High') bucket.high += 1;
    else if (defect.severity === 'Medium') bucket.medium += 1;
    else bucket.low += 1;
  }

  return Array.from(map.values());
}

export interface TypeCountItem {
  type: DamageType;
  shortLabel: string;
  count: number;
  pct: number;
  color: string;
}

const TYPE_META: ReadonlyArray<{ type: DamageType; shortLabel: string; color: string }> = [
  { type: 'Pothole', shortLabel: 'Pothole', color: '#0F4C81' },
  { type: 'Longitudinal crack', shortLabel: 'Longitudinal', color: '#14B8A6' },
  { type: 'Alligator crack', shortLabel: 'Alligator', color: '#F97316' },
  { type: 'Transverse crack', shortLabel: 'Transverse', color: '#FACC15' },
];

export function countsByType(defects: ReadonlyArray<DefectRecord>): TypeCountItem[] {
  const total = defects.length;
  return TYPE_META.map((meta) => {
    const count = defects.filter((d) => d.damageType === meta.type).length;
    return {
      ...meta,
      count,
      pct: total > 0 ? Math.round((count / total) * 100) : 0,
    };
  });
}

export function countsBySeverity(
  defects: ReadonlyArray<DefectRecord>
): Record<Severity, number> {
  return defects.reduce<Record<Severity, number>>(
    (acc, d) => {
      acc[d.severity] += 1;
      return acc;
    },
    { High: 0, Medium: 0, Low: 0 }
  );
}

export interface RoadSummary {
  road: string;
  defects: number;
  high: number;
  medium: number;
  low: number;
  repeatDetections: number;
  rawScore: number;
  priorityScore: number;
}

const SEVERITY_WEIGHT: Record<Severity, number> = {
  High: 3,
  Medium: 2,
  Low: 1,
};

/**
 * Repair priority formula:
 * rawScore = sum(severityWeight * confidence) + 0.5 * repeatDetections
 * where severityWeight: High=3, Medium=2, Low=1, and repeatDetections = sum(mergedCount - 1).
 * priorityScore = 100 * (rawScore / maxRawScore) across roads.
 */
export function priorityRanking(defects: ReadonlyArray<DefectRecord>): RoadSummary[] {
  const active = defects.filter((d) => d.status !== 'Rejected');
  const byRoad = new Map<
    string,
    {
      defects: number;
      high: number;
      medium: number;
      low: number;
      repeatDetections: number;
      weightedSum: number;
    }
  >();

  for (const d of active) {
    const existing = byRoad.get(d.roadName) ?? {
      defects: 0,
      high: 0,
      medium: 0,
      low: 0,
      repeatDetections: 0,
      weightedSum: 0,
    };
    existing.defects += 1;
    if (d.severity === 'High') existing.high += 1;
    else if (d.severity === 'Medium') existing.medium += 1;
    else existing.low += 1;
    existing.repeatDetections += Math.max(0, d.mergedCount - 1);
    existing.weightedSum += SEVERITY_WEIGHT[d.severity] * d.confidence;
    byRoad.set(d.roadName, existing);
  }

  const rows: RoadSummary[] = Array.from(byRoad.entries()).map(([road, data]) => {
    const rawScore = data.weightedSum + 0.5 * data.repeatDetections;
    return {
      road,
      defects: data.defects,
      high: data.high,
      medium: data.medium,
      low: data.low,
      repeatDetections: data.repeatDetections,
      rawScore,
      priorityScore: 0,
    };
  });

  const maxRaw = rows.reduce((max, r) => (r.rawScore > max ? r.rawScore : max), 0);
  for (const row of rows) {
    row.priorityScore =
      maxRaw > 0 ? Number(((row.rawScore / maxRaw) * 100).toFixed(1)) : 0;
  }

  return rows.sort((a, b) => b.priorityScore - a.priorityScore || b.defects - a.defects);
}

export function topRoads(defects: ReadonlyArray<DefectRecord>, n: number): RoadSummary[] {
  return [...priorityRanking(defects)]
    .sort((a, b) => b.defects - a.defects || b.priorityScore - a.priorityScore)
    .slice(0, n);
}

export function reviewQueue(
  defects: ReadonlyArray<DefectRecord>,
  settings: Pick<AppSettings, 'minConfidence'>
): DefectRecord[] {
  return defects
    .filter((d) => {
      if (d.status === 'Confirmed' || d.status === 'Repaired' || d.status === 'Rejected') {
        return false;
      }
      return d.inReviewQueue || d.status === 'Under review' || d.confidence < settings.minConfidence;
    })
    .sort((a, b) => a.confidence - b.confidence);
}

export function pendingByDevice(
  devices: ReadonlyArray<EdgeDevice>
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const dev of devices) {
    result[dev.id] = dev.localQueue.length;
  }
  return result;
}

export interface ReviewedTodayProgress {
  count: number;
  goal: number;
  pct: number;
}

export function reviewedToday(
  defects: ReadonlyArray<DefectRecord>,
  dailyGoal: number,
  now: Date = new Date()
): ReviewedTodayProgress {
  const count = defects.filter((d) => d.reviewedAt && isSameUtcDay(d.reviewedAt, now)).length;
  const safeGoal = Math.max(1, dailyGoal);
  return {
    count,
    goal: safeGoal,
    pct: Math.min(100, Math.round((count / safeGoal) * 100)),
  };
}

export function nearbyDefects(
  target: DefectRecord,
  allDefects: ReadonlyArray<DefectRecord>,
  radiusMeters = 100
): Array<{ defect: DefectRecord; distanceMeters: number }> {
  return allDefects
    .filter((d) => d.id !== target.id)
    .map((d) => ({
      defect: d,
      distanceMeters: haversineMeters(target.lat, target.lng, d.lat, d.lng),
    }))
    .filter((entry) => entry.distanceMeters <= radiusMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export function deriveNotifications(
  defects: ReadonlyArray<DefectRecord>,
  devices: ReadonlyArray<EdgeDevice>,
  syncLogs: ReadonlyArray<SyncLogEntry>,
  settings: AppSettings,
  readIds: ReadonlyArray<string>,
  dismissedIds: ReadonlyArray<string>
): NotificationItem[] {
  const items: NotificationItem[] = [];

  if (settings.alertHighSeverity) {
    const openHigh = defects
      .filter((d) => d.severity === 'High' && (d.status === 'New' || d.status === 'Under review'))
      .sort((a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime())
      .slice(0, 5);

    for (const d of openHigh) {
      const id = `notif-high-${d.id}`;
      if (dismissedIds.includes(id)) continue;
      items.push({
        id,
        kind: 'high-severity',
        title: `High severity ${d.damageType.toLowerCase()} detected`,
        subtitle: `${d.id} · ${d.roadName} (${d.busId})`,
        timestamp: d.detectedAt,
        read: readIds.includes(id),
        targetPath: `/defects/${d.id}`,
      });
    }
  }

  if (settings.alertDeviceOffline) {
    for (const dev of devices) {
      if (dev.online) continue;
      const id = `notif-offline-${dev.id}`;
      if (dismissedIds.includes(id)) continue;
      items.push({
        id,
        kind: 'device-offline',
        title: `${dev.name} offline`,
        subtitle: `${dev.busId} · ${dev.localQueue.length} events queued locally`,
        timestamp: dev.lastSeenAt,
        read: readIds.includes(id),
        targetPath: '/devices',
      });
    }
  }

  if (settings.alertSyncFailed) {
    const failedLogs = syncLogs.filter((l) => l.result === 'Failed').slice(0, 3);
    for (const log of failedLogs) {
      const id = `notif-sync-${log.id}`;
      if (dismissedIds.includes(id)) continue;
      items.push({
        id,
        kind: 'sync-failed',
        title: `Batch upload failed on ${log.deviceLabel}`,
        subtitle: `${log.batchSize} events · ${log.message || 'Retry scheduled'}`,
        timestamp: log.timestamp,
        read: readIds.includes(id),
        targetPath: '/devices',
      });
    }
  }

  return items.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

export interface TripComputedMetrics {
  distanceKm: number;
  durationLabel: string;
  defects: Array<{ defect: DefectRecord; progressPct: number; km: number }>;
  defectsPerKm: number;
  severitySplit: { high: number; medium: number; low: number };
}

export function tripMetrics(
  trip: BusTrip,
  allDefects: ReadonlyArray<DefectRecord>
): TripComputedMetrics {
  const distanceKm = Number(trackDistanceKm(trip.track).toFixed(2));
  const durationLabel = formatDurationMinutes(trip.startedAt, trip.endedAt);

  // Match defects from the same bus that fall near the trip corridor (within 400m of any trackpoint)
  const matched: Array<{ defect: DefectRecord; progressPct: number; km: number }> = [];
  const cumKm: number[] = [0];
  for (let i = 1; i < trip.track.length; i += 1) {
    cumKm.push(
      cumKm[i - 1] +
        haversineMeters(
          trip.track[i - 1].lat,
          trip.track[i - 1].lng,
          trip.track[i].lat,
          trip.track[i].lng
        ) /
          1000
    );
  }
  const totalKm = Math.max(0.01, cumKm[cumKm.length - 1]);

  for (const defect of allDefects) {
    if (defect.busId !== trip.busId) continue;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < trip.track.length; i += 1) {
      const dist = haversineMeters(defect.lat, defect.lng, trip.track[i].lat, trip.track[i].lng);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && bestDist <= 650) {
      const km = cumKm[bestIdx];
      const progressPct = Math.round((km / totalKm) * 100);
      matched.push({ defect, progressPct, km: Number(km.toFixed(1)) });
    }
  }

  matched.sort((a, b) => a.progressPct - b.progressPct);

  const severitySplit = matched.reduce(
    (acc, m) => {
      if (m.defect.severity === 'High') acc.high += 1;
      else if (m.defect.severity === 'Medium') acc.medium += 1;
      else acc.low += 1;
      return acc;
    },
    { high: 0, medium: 0, low: 0 }
  );

  return {
    distanceKm,
    durationLabel,
    defects: matched,
    defectsPerKm: distanceKm > 0 ? Number((matched.length / distanceKm).toFixed(2)) : 0,
    severitySplit,
  };
}
