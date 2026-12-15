import { describe, expect, it } from 'vitest';
import { createSeedState } from '../data/mockData';
import {
  countsByDay,
  countsByType,
  kpis,
  nearbyDefects,
  priorityRanking,
  reviewQueue,
  reviewedToday,
} from '../selectors/roadsenseSelectors';
import type { DefectRecord } from '../types/roadsense';
import { haversineMeters, trackDistanceKm } from '../utils/geo';
import { parseAndValidateEvents } from '../utils/importExport';
import {
  canTransitionStatus,
  computeSeverityFromArea,
  deduplicateDefects,
  getAllowedNextStatuses,
} from '../utils/workflow';

function makeDefect(overrides: Partial<DefectRecord> = {}): DefectRecord {
  return {
    id: 'TEST-001',
    damageType: 'Pothole',
    severity: 'High',
    confidence: 0.9,
    roadName: 'Chakan MIDC Phase II Rd',
    lat: 18.7565,
    lng: 73.852,
    detectedAt: '2026-12-14T08:00:00.000Z',
    busId: 'BUS-017',
    deviceId: 'DEV-01',
    status: 'New',
    imageUrl: '/frames/pothole.svg',
    bbox: { x: 0.2, y: 0.3, w: 0.3, h: 0.25 },
    mergedCount: 1,
    estimatedAreaM2: 0.42,
    notes: '',
    statusHistory: [{ status: 'New', at: '2026-12-14T08:00:00.000Z', by: 'System' }],
    inReviewQueue: false,
    ...overrides,
  };
}

describe('Geospatial calculations (haversineMeters & trackDistanceKm)', () => {
  it('returns 0 for identical coordinates', () => {
    expect(haversineMeters(18.7565, 73.852, 18.7565, 73.852)).toBe(0);
  });

  it('computes accurate meter distance between two nearby coordinates', () => {
    // ~111.19 meters per 0.001 deg latitude
    const dist = haversineMeters(18.7565, 73.852, 18.7575, 73.852);
    expect(dist).toBeGreaterThan(108);
    expect(dist).toBeLessThan(114);
  });

  it('computes cumulative kilometer distance for GPS tracks', () => {
    const km = trackDistanceKm([
      { lat: 18.7565, lng: 73.852 },
      { lat: 18.7655, lng: 73.852 },
    ]);
    expect(km).toBeGreaterThan(0.95);
    expect(km).toBeLessThan(1.05);
  });
});

describe('Workflow transitions & severity threshold rules', () => {
  it('enforces allowed status transitions and blocks terminal transitions', () => {
    expect(canTransitionStatus('New', 'Under review')).toBe(true);
    expect(canTransitionStatus('New', 'Confirmed')).toBe(false);
    expect(canTransitionStatus('Under review', 'Confirmed')).toBe(true);
    expect(canTransitionStatus('New', 'Repaired')).toBe(false);
    expect(canTransitionStatus('Confirmed', 'Repaired')).toBe(true);
    expect(canTransitionStatus('Repaired', 'New')).toBe(false);
    expect(canTransitionStatus('Rejected', 'Confirmed')).toBe(false);
    expect(getAllowedNextStatuses('Repaired')).toEqual([]);
  });

  it('derives severity cleanly from estimated area threshold', () => {
    expect(computeSeverityFromArea(0.35, 0.3)).toBe('High');
    expect(computeSeverityFromArea(0.2, 0.3)).toBe('Medium');
    expect(computeSeverityFromArea(0.1, 0.3)).toBe('Low');
  });
});

describe('Spatial & ID deduplication', () => {
  it('merges duplicate IDs and nearby same-type detections within 24h', () => {
    const base = makeDefect({ id: 'D-1', lat: 18.7565, lng: 73.852, mergedCount: 1 });
    const sameId = makeDefect({ id: 'D-1', lat: 18.77, lng: 73.86 });
    // ~1.1 meters north, same type, 1 hour later
    const spatialDup = makeDefect({
      id: 'D-2',
      lat: 18.75651,
      lng: 73.852,
      detectedAt: '2026-12-14T09:00:00.000Z',
    });
    // Distinct location ~500m away
    const distinct = makeDefect({
      id: 'D-3',
      lat: 18.7614,
      lng: 73.852,
      detectedAt: '2026-12-14T09:00:00.000Z',
    });

    const res = deduplicateDefects([base], [sameId, spatialDup, distinct], 2.5);
    expect(res.accepted).toHaveLength(1);
    expect(res.accepted[0].id).toBe('D-3');
    expect(res.duplicateIds).toHaveLength(2);
    const updatedBase = res.mergedList.find((d) => d.id === 'D-1');
    expect(updatedBase?.mergedCount).toBe(2);
  });

  it('does not merge same-type detections outside the 24-hour window', () => {
    const base = makeDefect({
      id: 'D-1',
      lat: 18.7565,
      lng: 73.852,
      detectedAt: '2026-12-10T08:00:00.000Z',
    });
    const later = makeDefect({
      id: 'D-4',
      lat: 18.7565,
      lng: 73.852,
      detectedAt: '2026-12-14T08:00:00.000Z',
    });
    const res = deduplicateDefects([base], [later], 5);
    expect(res.accepted).toHaveLength(1);
    expect(res.duplicateIds).toHaveLength(0);
  });
});

describe('Repair priority score & pure selectors', () => {
  it('computes normalized priority score using severityWeight*confidence + 0.5*repeatDetections', () => {
    const records: DefectRecord[] = [
      // Road A: High(3)*0.9 + 0.5*(3-1) = 2.7 + 1.0 = 3.7
      makeDefect({ id: 'A1', roadName: 'Road A', severity: 'High', confidence: 0.9, mergedCount: 3 }),
      // Road B: Low(1)*0.8 + 0.5*(1-1) = 0.8
      makeDefect({ id: 'B1', roadName: 'Road B', severity: 'Low', confidence: 0.8, mergedCount: 1 }),
      // Rejected defects must be excluded
      makeDefect({
        id: 'B2',
        roadName: 'Road B',
        severity: 'High',
        confidence: 0.99,
        status: 'Rejected',
      }),
    ];

    const ranked = priorityRanking(records);
    expect(ranked).toHaveLength(2);
    expect(ranked[0].road).toBe('Road A');
    expect(ranked[0].priorityScore).toBe(100);
    expect(ranked[1].road).toBe('Road B');
    expect(ranked[1].priorityScore).toBeCloseTo((0.8 / 3.7) * 100, 1);
  });

  it('computes KPIs, daily counts, type breakdown, review queue, reviewedToday, and nearbyDefects', () => {
    const fixedNow = new Date('2026-12-14T12:00:00.000Z');
    const seed = createSeedState(fixedNow);
    const range = { preset: '14d' as const, from: '2026-12-01', to: '2026-12-14' };

    const kpi = kpis(seed.defects, range, seed.settings, seed.devices, fixedNow);
    expect(kpi.totalDefects).toBeGreaterThan(0);
    expect(kpi.totalPendingUploads).toBe(
      seed.devices.reduce((sum, d) => sum + d.localQueue.length, 0)
    );

    const days = countsByDay(seed.defects, range);
    expect(days).toHaveLength(14);

    const byType = countsByType(seed.defects);
    expect(byType).toHaveLength(4);
    expect(byType.reduce((s, item) => s + item.count, 0)).toBe(seed.defects.length);

    const queue = reviewQueue(seed.defects, seed.settings);
    for (let i = 1; i < queue.length; i += 1) {
      expect(queue[i].confidence).toBeGreaterThanOrEqual(queue[i - 1].confidence);
    }

    const progress = reviewedToday(
      [makeDefect({ reviewedAt: '2026-12-14T09:00:00.000Z' })],
      10,
      fixedNow
    );
    expect(progress.count).toBe(1);
    expect(progress.pct).toBe(10);

    const target = seed.defects.find((d) => d.id === 'D-10482');
    expect(target).toBeDefined();
    if (target) {
      const near = nearbyDefects(target, seed.defects, 100);
      expect(near.length).toBeGreaterThan(0);
      expect(near.every((n) => n.distanceMeters <= 100)).toBe(true);
    }
  });
});

describe('JSON & CSV event import validation', () => {
  it('validates JSON records, flags invalid rows, and deduplicates repeat imports', () => {
    const existing = [makeDefect({ id: 'EXIST-1', lat: 18.52, lng: 73.85 })];
    const payload = JSON.stringify([
      makeDefect({ id: 'NEW-1', lat: 18.758, lng: 73.854 }),
      { id: 'BAD-1', damageType: 'Traffic jam', confidence: 5 },
    ]);

    const first = parseAndValidateEvents(payload, 'json', existing, 2.5, 'Tester');
    expect(first.summary.importedCount).toBe(1);
    expect(first.summary.invalidRows).toHaveLength(1);
    expect(first.summary.duplicateCount).toBe(0);

    const second = parseAndValidateEvents(payload, 'json', first.mergedList, 2.5, 'Tester');
    expect(second.summary.importedCount).toBe(0);
    expect(second.summary.duplicateCount).toBe(1);
  });

  it('parses valid CSV rows and rejects malformed ones', () => {
    const csv = [
      'id,damageType,severity,confidence,roadName,lat,lng,detectedAt,busId,deviceId,status,estimatedAreaM2',
      'CSV-1,Pothole,High,0.91,Chakan MIDC Phase II Rd,18.7565,73.852,2026-12-14T08:00:00.000Z,BUS-017,DEV-01,New,0.45',
      'CSV-BAD,UnknownType,High,0.91,Chakan MIDC Phase II Rd,18.7565,73.852,not-a-date,BUS-017,DEV-01,New,0.45',
    ].join('\n');

    const result = parseAndValidateEvents(csv, 'csv', [], 2.5, 'Tester');
    expect(result.summary.importedCount).toBe(1);
    expect(result.summary.invalidRows).toHaveLength(1);
    expect(result.accepted[0].id).toBe('CSV-1');
  });
});
