import { z } from 'zod';

export const DamageTypeSchema = z.enum([
  'Pothole',
  'Alligator crack',
  'Longitudinal crack',
  'Transverse crack',
]);

export const SeveritySchema = z.enum(['High', 'Medium', 'Low']);

export const DefectStatusSchema = z.enum([
  'New',
  'Under review',
  'Confirmed',
  'Repaired',
  'Rejected',
]);

export const UserRoleSchema = z.enum(['Admin', 'Engineer', 'Viewer']);

export const BasemapSchema = z.enum(['Streets', 'Satellite', 'Light']);

export const ThemePreferenceSchema = z.enum(['light', 'dark', 'system']);

export const BBoxSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
});

export const StatusHistoryEntrySchema = z.object({
  status: DefectStatusSchema,
  fromStatus: DefectStatusSchema.optional(),
  at: z.string().datetime({ offset: true }),
  by: z.string().min(1),
});

export const DefectRecordSchema = z.object({
  id: z.string().min(1),
  damageType: DamageTypeSchema,
  severity: SeveritySchema,
  confidence: z.number().min(0).max(1),
  roadName: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  detectedAt: z.string().datetime({ offset: true }),
  busId: z.string().min(1),
  deviceId: z.string().min(1),
  status: DefectStatusSchema,
  imageUrl: z.string().min(1),
  bbox: BBoxSchema,
  mergedCount: z.number().int().min(1),
  estimatedAreaM2: z.number().min(0),
  notes: z.string(),
  statusHistory: z.array(StatusHistoryEntrySchema),
  reviewedAt: z.string().datetime({ offset: true }).optional(),
  inReviewQueue: z.boolean(),
});

export const GpsTrackPointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  timestamp: z.string().datetime({ offset: true }),
  speedKmh: z.number().min(0),
  roadName: z.string().optional(),
});

export const BusTripSchema = z.object({
  id: z.string().min(1),
  busId: z.string().min(1),
  deviceId: z.string().min(1),
  routeLabel: z.string().min(1),
  corridorLabel: z.string().min(1),
  startStop: z.string().min(1),
  endStop: z.string().min(1),
  startedAt: z.string().datetime({ offset: true }),
  endedAt: z.string().datetime({ offset: true }),
  track: z.array(GpsTrackPointSchema).min(2),
});

export const EdgeDeviceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  busId: z.string().min(1),
  model: z.string().min(1),
  online: z.boolean(),
  syncing: z.boolean(),
  localQueue: z.array(DefectRecordSchema),
  lastSyncAt: z.string().datetime({ offset: true }),
  lastSeenAt: z.string().datetime({ offset: true }),
  lastPosition: z.object({
    lat: z.number(),
    lng: z.number(),
  }),
  routeIndex: z.number().int().min(0).default(0),
  gpsFix: z.string(),
  cameraStatus: z.string(),
  storageUsedGb: z.number().min(0),
  storageTotalGb: z.number().positive(),
  cpuLoadPct: z.number().min(0).max(100),
  gpuLoadPct: z.number().min(0).max(100),
  inferenceFps: z.number().min(0),
  logs: z.array(z.string()),
  retryAttempt: z.number().int().min(0).default(0),
  nextRetryAt: z.string().datetime({ offset: true }).optional(),
});

export const SyncLogEntrySchema = z.object({
  id: z.string().min(1),
  timestamp: z.string().datetime({ offset: true }),
  deviceId: z.string().min(1),
  deviceLabel: z.string().min(1),
  batchSize: z.number().int().min(0),
  result: z.enum(['Success', 'Retry', 'Failed']),
  message: z.string().optional(),
});

export const TeamMemberSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string().email(),
  role: UserRoleSchema,
  passwordHash: z.string().optional(),
});

export const AuthUserSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string().email(),
  role: UserRoleSchema,
});

export const AuthSessionSchema = z.object({
  token: z.string().min(1),
  user: AuthUserSchema,
  issuedAt: z.string().datetime({ offset: true }),
});

export const ReportScheduleSchema = z.object({
  id: z.string().min(1),
  frequency: z.enum(['Daily', 'Weekly', 'Monthly']),
  dayOfWeekOrMonth: z.string().min(1),
  recipients: z.array(z.string().email()).min(1),
  format: z.enum(['PDF', 'CSV', 'Both']),
  createdAt: z.string().datetime({ offset: true }),
  nextRunAt: z.string().datetime({ offset: true }),
  createdBy: z.string().min(1),
});

export const AppSettingsSchema = z.object({
  minConfidence: z.number().min(0.5).max(0.95),
  mergeRadiusMeters: z.number().min(0.5).max(50),
  highSeverityAreaM2: z.number().min(0.05).max(5),
  dailyReviewGoal: z.number().int().min(1).max(500),
  syncInterval: z.enum(['Every 5 minutes', 'Every 15 minutes', 'Every 30 minutes']),
  batchSize: z.number().int().min(1).max(500),
  alertHighSeverity: z.boolean(),
  alertDeviceOffline: z.boolean(),
  alertSyncFailed: z.boolean(),
  defaultBasemap: BasemapSchema,
  mapCenterLat: z.number().min(-90).max(90),
  mapCenterLng: z.number().min(-180).max(180),
  mapDefaultZoom: z.number().int().min(8).max(18),
  clusterRadiusPx: z.number().int().min(15).max(120),
  autoCenterFleet: z.boolean(),
  wifiOnlyMediaUpload: z.boolean(),
  retentionDays: z.number().int().min(7).max(365),
  demoMode: z.boolean(),
  themePreference: ThemePreferenceSchema,
});

export const ApiEventsResponseSchema = z.object({
  items: z.array(DefectRecordSchema),
  next_cursor: z.string().nullable().optional(),
});

export const ApiLoginResponseSchema = z.object({
  token: z.string().min(1),
  user: AuthUserSchema,
});

export const ApiIngestResponseSchema = z.object({
  accepted: z.array(z.string()),
  rejected: z.array(
    z.object({
      id: z.string(),
      reason: z.string(),
    })
  ),
});

export const StoredStateSchema = z.object({
  version: z.literal(2),
  defects: z.array(DefectRecordSchema),
  devices: z.array(EdgeDeviceSchema),
  syncLogs: z.array(SyncLogEntrySchema),
  trips: z.array(BusTripSchema),
  team: z.array(TeamMemberSchema),
  settings: AppSettingsSchema,
  schedules: z.array(ReportScheduleSchema),
  readNotificationIds: z.array(z.string()),
  dismissedNotificationIds: z.array(z.string()),
});

export type DamageType = z.infer<typeof DamageTypeSchema>;
export type Severity = z.infer<typeof SeveritySchema>;
export type DefectStatus = z.infer<typeof DefectStatusSchema>;
export type UserRole = z.infer<typeof UserRoleSchema>;
export type BasemapType = z.infer<typeof BasemapSchema>;
export type ThemePreference = z.infer<typeof ThemePreferenceSchema>;
export type BBox = z.infer<typeof BBoxSchema>;
export type StatusHistoryEntry = z.infer<typeof StatusHistoryEntrySchema>;
export type DefectRecord = z.infer<typeof DefectRecordSchema>;
export type GpsTrackPoint = z.infer<typeof GpsTrackPointSchema>;
export type BusTrip = z.infer<typeof BusTripSchema>;
export type EdgeDevice = z.infer<typeof EdgeDeviceSchema>;
export type SyncLogEntry = z.infer<typeof SyncLogEntrySchema>;
export type TeamMember = z.infer<typeof TeamMemberSchema>;
export type AuthUser = z.infer<typeof AuthUserSchema>;
export type AuthSession = z.infer<typeof AuthSessionSchema>;
export type ReportSchedule = z.infer<typeof ReportScheduleSchema>;
export type AppSettings = z.infer<typeof AppSettingsSchema>;
export type StoredState = z.infer<typeof StoredStateSchema>;
