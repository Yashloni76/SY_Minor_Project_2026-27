import { DefectRecordSchema } from '../schemas/roadsense';
import type { BusTrip, DefectRecord, GpsTrackPoint, ImportSummary, StoredState } from '../types/roadsense';
import { deduplicateDefects } from './workflow';

function triggerDownload(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportDefectsCsv(
  defects: ReadonlyArray<DefectRecord>,
  filename = 'roadsense-defects.csv'
): void {
  const headers = [
    'id',
    'damageType',
    'severity',
    'confidence',
    'roadName',
    'lat',
    'lng',
    'detectedAt',
    'busId',
    'deviceId',
    'status',
    'imageUrl',
    'bbox_x',
    'bbox_y',
    'bbox_w',
    'bbox_h',
    'mergedCount',
    'estimatedAreaM2',
    'notes',
    'inReviewQueue',
  ];

  const escapeCell = (val: string | number | boolean): string =>
    `"${String(val).replace(/"/g, '""')}"`;

  const rows = defects.map((d) => [
    d.id,
    d.damageType,
    d.severity,
    d.confidence.toFixed(2),
    d.roadName,
    d.lat.toFixed(6),
    d.lng.toFixed(6),
    d.detectedAt,
    d.busId,
    d.deviceId,
    d.status,
    d.imageUrl,
    d.bbox.x.toFixed(3),
    d.bbox.y.toFixed(3),
    d.bbox.w.toFixed(3),
    d.bbox.h.toFixed(3),
    d.mergedCount,
    d.estimatedAreaM2.toFixed(2),
    d.notes,
    d.inReviewQueue,
  ]);

  const csvContent = [headers, ...rows]
    .map((row) => row.map(escapeCell).join(','))
    .join('\n');

  triggerDownload(csvContent, filename, 'text/csv;charset=utf-8;');
}

export function exportDefectsJson(
  defects: ReadonlyArray<DefectRecord>,
  filename = 'roadsense-defects.json'
): void {
  triggerDownload(JSON.stringify(defects, null, 2), filename, 'application/json;charset=utf-8;');
}

export function exportAllDataJson(state: StoredState, filename = 'roadsense-backup.json'): void {
  triggerDownload(JSON.stringify(state, null, 2), filename, 'application/json;charset=utf-8;');
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export interface ParsedImportResult {
  mergedList: DefectRecord[];
  accepted: DefectRecord[];
  summary: ImportSummary;
}

export function parseAndValidateEvents(
  rawText: string,
  format: 'json' | 'csv',
  existingDefects: ReadonlyArray<DefectRecord>,
  mergeRadiusMeters: number,
  actorName: string
): ParsedImportResult {
  const invalidRows: ImportSummary['invalidRows'] = [];
  const validCandidates: DefectRecord[] = [];
  const fallbackImage = existingDefects[0]?.imageUrl ?? '/frames/pothole.svg';

  let rawRecords: unknown[] = [];

  if (format === 'json') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return {
        mergedList: [...existingDefects],
        accepted: [],
        summary: {
          importedCount: 0,
          duplicateCount: 0,
          invalidRows: [{ rowNumber: 1, reason: 'Invalid JSON syntax' }],
        },
      };
    }

    if (Array.isArray(parsed)) {
      rawRecords = parsed;
    } else if (
      parsed &&
      typeof parsed === 'object' &&
      'events' in parsed &&
      Array.isArray((parsed as { events: unknown }).events)
    ) {
      rawRecords = (parsed as { events: unknown[] }).events;
    } else {
      return {
        mergedList: [...existingDefects],
        accepted: [],
        summary: {
          importedCount: 0,
          duplicateCount: 0,
          invalidRows: [{ rowNumber: 1, reason: 'Expected a JSON array of DefectRecord items or { events: [...] }' }],
        },
      };
    }
  } else {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) {
      return {
        mergedList: [...existingDefects],
        accepted: [],
        summary: {
          importedCount: 0,
          duplicateCount: 0,
          invalidRows: [{ rowNumber: 1, reason: 'CSV must include header row and at least one data row' }],
        },
      };
    }
    const headers = parseCsvLine(lines[0]);
    for (let idx = 1; idx < lines.length; idx += 1) {
      const vals = parseCsvLine(lines[idx]);
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        obj[h] = vals[i] ?? '';
      });
      rawRecords.push({
        id: obj.id,
        damageType: obj.damageType,
        severity: obj.severity,
        confidence: Number(obj.confidence),
        roadName: obj.roadName,
        lat: Number(obj.lat),
        lng: Number(obj.lng),
        detectedAt: obj.detectedAt,
        busId: obj.busId || 'BUS-017',
        deviceId: obj.deviceId || 'DEV-01',
        status: obj.status || 'New',
        imageUrl: obj.imageUrl || fallbackImage,
        bbox: {
          x: Number(obj.bbox_x || 0.25),
          y: Number(obj.bbox_y || 0.35),
          w: Number(obj.bbox_w || 0.35),
          h: Number(obj.bbox_h || 0.3),
        },
        mergedCount: Number(obj.mergedCount || 1),
        estimatedAreaM2: Number(obj.estimatedAreaM2 || 0.25),
        notes: obj.notes ?? '',
        statusHistory: [
          {
            status: (obj.status || 'New') as DefectRecord['status'],
            at: obj.detectedAt || new Date().toISOString(),
            by: actorName,
          },
        ],
        inReviewQueue: obj.inReviewQueue === 'true' || Number(obj.confidence) < 0.6,
      });
    }
  }

  rawRecords.forEach((entry, index) => {
    const rowNumber = format === 'csv' ? index + 2 : index + 1;
    const obj = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
    const normalized = {
      ...obj,
      imageUrl: typeof obj.imageUrl === 'string' && obj.imageUrl.length > 0 ? obj.imageUrl : fallbackImage,
      notes: typeof obj.notes === 'string' ? obj.notes : '',
      statusHistory:
        Array.isArray(obj.statusHistory) && obj.statusHistory.length > 0
          ? obj.statusHistory
          : [
              {
                status: typeof obj.status === 'string' ? obj.status : 'New',
                at: typeof obj.detectedAt === 'string' ? obj.detectedAt : new Date().toISOString(),
                by: actorName,
              },
            ],
      inReviewQueue:
        typeof obj.inReviewQueue === 'boolean'
          ? obj.inReviewQueue
          : typeof obj.confidence === 'number'
          ? obj.confidence < 0.6
          : false,
    };

    const result = DefectRecordSchema.safeParse(normalized);
    if (!result.success) {
      const reason = result.error.issues
        .map((issue) => `${issue.path.join('.') || 'row'}: ${issue.message}`)
        .join('; ');
      invalidRows.push({
        rowNumber,
        id: typeof obj.id === 'string' ? obj.id : undefined,
        reason,
      });
    } else {
      validCandidates.push(result.data);
    }
  });

  const deduped = deduplicateDefects(existingDefects, validCandidates, mergeRadiusMeters);

  return {
    mergedList: deduped.mergedList,
    accepted: deduped.accepted,
    summary: {
      importedCount: deduped.accepted.length,
      duplicateCount: deduped.duplicateIds.length,
      invalidRows,
    },
  };
}

export function parseGpxToTrip(gpxText: string, filename = 'imported.gpx'): BusTrip {
  const parser = new DOMParser();
  const doc = parser.parseFromString(gpxText, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Invalid GPX XML file.');
  }

  const trkpts = Array.from(doc.querySelectorAll('trkpt'));
  if (trkpts.length < 2) {
    throw new Error('GPX track must contain at least 2 trackpoints (<trkpt>).');
  }

  const nameNode = doc.querySelector('trk > name, metadata > name');
  const trackName = nameNode?.textContent?.trim() || filename.replace(/\.gpx$/i, '');

  const baseTime = Date.now() - trkpts.length * 60000;
  const track: GpsTrackPoint[] = trkpts.map((pt, index) => {
    const lat = parseFloat(pt.getAttribute('lat') || '');
    const lng = parseFloat(pt.getAttribute('lon') || '');
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      throw new Error(`Trackpoint #${index + 1} is missing valid lat/lon attributes.`);
    }
    const timeText = pt.querySelector('time')?.textContent?.trim();
    const parsedTime = timeText ? new Date(timeText) : new Date(baseTime + index * 60000);
    const timestamp = Number.isNaN(parsedTime.getTime())
      ? new Date(baseTime + index * 60000).toISOString()
      : parsedTime.toISOString();
    return {
      lat,
      lng,
      timestamp,
      speedKmh: 28,
      roadName: trackName,
    };
  });

  return {
    id: `TRIP-GPX-${Date.now().toString().slice(-6)}`,
    busId: 'BUS-017',
    deviceId: 'DEV-01',
    routeLabel: trackName,
    corridorLabel: `${trackName} (GPX Import)`,
    startStop: 'GPX Start',
    endStop: 'GPX End',
    startedAt: track[0].timestamp,
    endedAt: track[track.length - 1].timestamp,
    track,
  };
}
