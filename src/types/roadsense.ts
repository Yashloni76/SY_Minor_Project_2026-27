export type {
  AppSettings,
  AuthSession,
  AuthUser,
  BasemapType,
  BBox,
  BusTrip,
  DamageType,
  DefectRecord,
  DefectStatus,
  EdgeDevice,
  GpsTrackPoint,
  ReportSchedule,
  Severity,
  StatusHistoryEntry,
  StoredState,
  SyncLogEntry,
  TeamMember,
  ThemePreference,
  UserRole,
} from '../schemas/roadsense';

export type DatePreset = 'today' | '7d' | '14d' | '30d' | 'custom';

export interface DateRangeFilter {
  preset: DatePreset;
  from: string; // YYYY-MM-DD (UTC)
  to: string;   // YYYY-MM-DD (UTC)
}

export interface GlobalFilters {
  dateRange: DateRangeFilter;
  q: string;
}

export interface NotificationItem {
  id: string;
  kind: 'high-severity' | 'device-offline' | 'sync-failed';
  title: string;
  subtitle: string;
  timestamp: string; // ISO UTC
  read: boolean;
  targetPath: string;
}

export interface ToastMessage {
  id: string;
  kind: 'success' | 'error' | 'info';
  text: string;
}

export interface ImportSummary {
  importedCount: number;
  duplicateCount: number;
  invalidRows: Array<{ rowNumber: number; id?: string; reason: string }>;
}

export interface EventListFilters {
  types?: string[];
  severities?: string[];
  statuses?: string[];
  minConfidence?: number;
  busId?: string;
  from?: string;
  to?: string;
  q?: string;
  bbox?: [number, number, number, number]; // [south, west, north, east]
  limit?: number;
  cursor?: string;
}
