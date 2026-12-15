import { BUS_ROUTE_POLYLINES } from '../data/constants';
import type {
  AppSettings,
  DamageType,
  DefectRecord,
  EdgeDevice,
  SyncLogEntry,
} from '../types/roadsense';
import { imageForDamageType } from '../utils/assets';
import { computeSeverityFromArea } from '../utils/workflow';

const WEIGHTED_TYPES: ReadonlyArray<DamageType> = [
  'Pothole',
  'Pothole',
  'Pothole',
  'Alligator crack',
  'Alligator crack',
  'Longitudinal crack',
  'Longitudinal crack',
  'Transverse crack',
];

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function syncIntervalToDemoMs(interval: AppSettings['syncInterval']): number {
  switch (interval) {
    case 'Every 5 minutes':
      return 6000;
    case 'Every 15 minutes':
      return 10000;
    case 'Every 30 minutes':
      return 15000;
  }
}

export function generateSimulatedDetection(
  device: EdgeDevice,
  settings: AppSettings,
  now: Date = new Date()
): { defect: DefectRecord; nextRouteIndex: number; nextPosition: { lat: number; lng: number } } {
  const route = BUS_ROUTE_POLYLINES[device.id] ?? BUS_ROUTE_POLYLINES['DEV-01'];
  const nextRouteIndex = (device.routeIndex + 1) % route.length;
  const stop = route[nextRouteIndex];
  const jitterLat = randRange(-0.00045, 0.00045);
  const jitterLng = randRange(-0.00045, 0.00045);
  const lat = Number((stop.lat + jitterLat).toFixed(6));
  const lng = Number((stop.lng + jitterLng).toFixed(6));

  const damageType = WEIGHTED_TYPES[Math.floor(Math.random() * WEIGHTED_TYPES.length)];
  const confidence = Number(randRange(0.5, 0.98).toFixed(2));
  const estimatedAreaM2 = Number(
    (damageType === 'Pothole'
      ? randRange(0.14, 0.52)
      : damageType === 'Alligator crack'
      ? randRange(0.18, 0.72)
      : randRange(0.06, 0.28)
    ).toFixed(2)
  );
  const severity = computeSeverityFromArea(estimatedAreaM2, settings.highSeverityAreaM2);
  const id = `D-${Math.floor(11000 + Math.random() * 88000)}`;
  const nowIso = now.toISOString();

  const defect: DefectRecord = {
    id,
    damageType,
    severity,
    confidence,
    roadName: stop.roadName,
    lat,
    lng,
    detectedAt: nowIso,
    busId: device.busId,
    deviceId: device.id,
    status: confidence < settings.minConfidence ? 'Under review' : 'New',
    imageUrl: imageForDamageType(damageType),
    bbox: {
      x: Number(randRange(0.18, 0.36).toFixed(2)),
      y: Number(randRange(0.28, 0.48).toFixed(2)),
      w: Number(randRange(0.24, 0.44).toFixed(2)),
      h: Number(randRange(0.2, 0.36).toFixed(2)),
    },
    mergedCount: 1,
    estimatedAreaM2,
    notes: `Edge AI detection (${device.model}) on ${stop.roadName}.`,
    statusHistory: [{ status: 'New', at: nowIso, by: `${device.id} (${device.busId})` }],
    inReviewQueue: confidence < settings.minConfidence,
  };

  return {
    defect,
    nextRouteIndex,
    nextPosition: { lat: stop.lat, lng: stop.lng },
  };
}

export function fluctuateTelemetry(device: EdgeDevice): Pick<
  EdgeDevice,
  'cpuLoadPct' | 'gpuLoadPct' | 'inferenceFps'
> {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  return {
    cpuLoadPct: Math.round(clamp(device.cpuLoadPct + randRange(-4, 4), 28, 86)),
    gpuLoadPct: Math.round(clamp(device.gpuLoadPct + randRange(-5, 5), 42, 94)),
    inferenceFps: Number(clamp(device.inferenceFps + randRange(-1.2, 1.2), 21.5, 31.8).toFixed(1)),
  };
}

export interface BatchUploadOutcome {
  updatedDevice: EdgeDevice;
  uploadedBatch: DefectRecord[];
  logEntry: SyncLogEntry;
  succeeded: boolean;
}

/**
 * Simulates uploading up to settings.batchSize events from a device's localQueue.
 * About 10% random network failure triggers exponential backoff retry.
 */
export function attemptDeviceBatchUpload(
  device: EdgeDevice,
  settings: AppSettings,
  now: Date = new Date(),
  failureRoll: number = Math.random()
): BatchUploadOutcome | null {
  if (!device.online || device.localQueue.length === 0) return null;
  if (device.nextRetryAt && new Date(device.nextRetryAt).getTime() > now.getTime()) {
    return null;
  }

  const nowIso = now.toISOString();
  const batch = device.localQueue.slice(0, settings.batchSize);

  // ~10% random failure with exponential backoff retry
  if (failureRoll < 0.1) {
    const nextAttempt = device.retryAttempt + 1;
    const backoffSeconds = Math.min(60, 4 * Math.pow(2, nextAttempt - 1));
    const retryAt = new Date(now.getTime() + backoffSeconds * 1000).toISOString();
    const isHardFail = nextAttempt >= 3;
    const logEntry: SyncLogEntry = {
      id: `SL-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
      timestamp: nowIso,
      deviceId: device.id,
      deviceLabel: `${device.name} (${device.busId})`,
      batchSize: batch.length,
      result: isHardFail ? 'Failed' : 'Retry',
      message: isHardFail
        ? `Upload failed after ${nextAttempt} attempts (backoff ${backoffSeconds}s)`
        : `Transient uplink jitter — retry #${nextAttempt} in ${backoffSeconds}s`,
    };

    return {
      succeeded: false,
      uploadedBatch: [],
      logEntry,
      updatedDevice: {
        ...device,
        syncing: false,
        retryAttempt: nextAttempt,
        nextRetryAt: retryAt,
        logs: [
          `[${nowIso.slice(11, 19)}] WARN  Batch (${batch.length}) retry #${nextAttempt} in ${backoffSeconds}s`,
          ...device.logs,
        ].slice(0, 40),
      },
    };
  }

  const remaining = device.localQueue.slice(settings.batchSize);
  const logEntry: SyncLogEntry = {
    id: `SL-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
    timestamp: nowIso,
    deviceId: device.id,
    deviceLabel: `${device.name} (${device.busId})`,
    batchSize: batch.length,
    result: 'Success',
    message: `Uploaded ${batch.length} edge detections`,
  };

  return {
    succeeded: true,
    uploadedBatch: batch,
    logEntry,
    updatedDevice: {
      ...device,
      syncing: remaining.length > 0,
      localQueue: remaining,
      lastSyncAt: nowIso,
      lastSeenAt: nowIso,
      retryAttempt: 0,
      nextRetryAt: undefined,
      storageUsedGb: Number(
        Math.min(device.storageTotalGb - 5, device.storageUsedGb + batch.length * 0.04).toFixed(1)
      ),
      logs: [
        `[${nowIso.slice(11, 19)}] INFO  Batch uploaded ${batch.length} events (${Math.round(
          randRange(140, 390)
        )} ms)`,
        ...device.logs,
      ].slice(0, 40),
    },
  };
}
