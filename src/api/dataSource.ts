import type {
  AppSettings,
  AuthSession,
  BusTrip,
  DamageType,
  DefectRecord,
  DefectStatus,
  EdgeDevice,
  EventListFilters,
  ImportSummary,
  ReportSchedule,
  StoredState,
  SyncLogEntry,
  TeamMember,
  UserRole,
} from '../types/roadsense';

export interface UpdateEventPatch {
  status?: DefectStatus;
  notes?: string;
  damageType?: DamageType;
  inReviewQueue?: boolean;
  reviewedAt?: string;
  actorName: string;
  forceStatus?: boolean; // used for undo stack in Review Queue
}

export interface StatsSummaryResponse {
  total: number;
  high: number;
  medium: number;
  low: number;
  avgConfidence: number;
  repairedCount: number;
}

export interface DataSource {
  readonly mode: 'mock' | 'api';
  login(email: string, password: string): Promise<AuthSession>;
  listEvents(filters?: EventListFilters): Promise<DefectRecord[]>;
  getEvent(id: string): Promise<DefectRecord | null>;
  updateEvent(id: string, patch: UpdateEventPatch): Promise<DefectRecord>;
  bulkUpdate(
    ids: string[],
    status: DefectStatus,
    actorName: string
  ): Promise<{ updatedCount: number; skippedCount: number }>;
  ingestEvents(
    deviceId: string,
    events: DefectRecord[]
  ): Promise<{ accepted: DefectRecord[]; duplicateIds: string[] }>;
  importFileEvents(
    rawText: string,
    format: 'json' | 'csv',
    actorName: string
  ): Promise<{ accepted: DefectRecord[]; summary: ImportSummary }>;
  getStats(from?: string, to?: string): Promise<StatsSummaryResponse>;
  listDevices(): Promise<{ devices: EdgeDevice[]; syncLogs: SyncLogEntry[] }>;
  forceSyncDevice(deviceId: string): Promise<{ uploaded: DefectRecord[]; log: SyncLogEntry }>;
  toggleDeviceNetwork(deviceId: string): Promise<EdgeDevice>;
  updateDevicesState(devices: EdgeDevice[], newLog?: SyncLogEntry): Promise<void>;
  listTrips(): Promise<BusTrip[]>;
  getTrip(id: string): Promise<BusTrip | null>;
  addTrip(trip: BusTrip): Promise<BusTrip>;
  getSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings): Promise<AppSettings>;
  purgeOldDefects(retentionDays: number): Promise<number>;
  listUsers(): Promise<TeamMember[]>;
  inviteUser(name: string, email: string, role: UserRole): Promise<TeamMember>;
  updateUserRole(id: string, role: UserRole): Promise<TeamMember>;
  removeUser(id: string): Promise<void>;
  listSchedules(): Promise<ReportSchedule[]>;
  addSchedule(
    input: Omit<ReportSchedule, 'id' | 'createdAt' | 'nextRunAt'>
  ): Promise<ReportSchedule>;
  deleteSchedule(id: string): Promise<void>;
  getNotificationState(): Promise<{ readIds: string[]; dismissedIds: string[] }>;
  markNotificationRead(id: string): Promise<void>;
  markAllNotificationsRead(ids: string[]): Promise<void>;
  dismissNotification(id: string): Promise<void>;
  resetDemoData(): Promise<StoredState>;
  exportFullState(): Promise<StoredState>;
}
