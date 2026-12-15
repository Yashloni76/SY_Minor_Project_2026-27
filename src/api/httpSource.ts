import { z } from 'zod';
import {
  ApiEventsResponseSchema,
  ApiIngestResponseSchema,
  ApiLoginResponseSchema,
  AppSettingsSchema,
  BusTripSchema,
  DefectRecordSchema,
  EdgeDeviceSchema,
  TeamMemberSchema,
} from '../schemas/roadsense';
import type {
  AppSettings,
  AuthSession,
  BusTrip,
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
import { parseAndValidateEvents } from '../utils/importExport';
import type { DataSource, StatsSummaryResponse, UpdateEventPatch } from './dataSource';
import { MockDataSource } from './mockSource';

const AUTH_STORAGE_KEY = 'roadsense_auth_session_v2';

function getAuthToken(): string | null {
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string };
    return parsed.token ?? null;
  } catch {
    return null;
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => window.setTimeout(resolve, ms));
}

export class HttpDataSource implements DataSource {
  public readonly mode = 'api' as const;
  private readonly baseUrl: string;
  private readonly localPrefs = new MockDataSource();

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async request<T>(
    path: string,
    schema: z.ZodType<T>,
    init: RequestInit = {},
    retries = 0
  ): Promise<T> {
    const token = getAuthToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let attempt = 0;
    let lastError: Error = new Error('Network request failed.');

    while (attempt <= retries) {
      try {
        const res = await fetch(`${this.baseUrl}${path}`, { ...init, headers });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          let message = `API request failed (${res.status})`;
          try {
            const errJson = JSON.parse(text) as { message?: string; detail?: string };
            if (errJson.message) message = errJson.message;
            else if (errJson.detail) message = errJson.detail;
          } catch {
            if (text) message = text.slice(0, 180);
          }
          // Only retry 5xx on GET
          if (res.status >= 500 && attempt < retries) {
            lastError = new Error(message);
            attempt += 1;
            await sleep(300 * Math.pow(2, attempt - 1));
            continue;
          }
          throw new Error(message);
        }

        const json: unknown = res.status === 204 ? undefined : await res.json();
        const parsed = schema.safeParse(json);
        if (!parsed.success) {
          throw new Error(
            `Invalid API response format for ${path}: ${parsed.error.issues
              .map((i) => i.message)
              .join(', ')}`
          );
        }
        return parsed.data;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error('Unknown network error');
        if (attempt < retries) {
          attempt += 1;
          await sleep(300 * Math.pow(2, attempt - 1));
          continue;
        }
        throw lastError;
      }
    }
    throw lastError;
  }

  async login(email: string, password: string): Promise<AuthSession> {
    const data = await this.request('/api/auth/login', ApiLoginResponseSchema, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return {
      token: data.token,
      user: data.user,
      issuedAt: new Date().toISOString(),
    };
  }

  async listEvents(filters?: EventListFilters): Promise<DefectRecord[]> {
    const params = new URLSearchParams();
    if (filters?.types?.length) params.set('type', filters.types.join(','));
    if (filters?.severities?.length) params.set('severity', filters.severities.join(','));
    if (filters?.statuses?.length) params.set('status', filters.statuses.join(','));
    if (filters?.minConfidence !== undefined) params.set('min_conf', String(filters.minConfidence));
    if (filters?.from) params.set('from', filters.from);
    if (filters?.to) params.set('to', filters.to);
    if (filters?.bbox) params.set('bbox', filters.bbox.join(','));
    if (filters?.q) params.set('q', filters.q);
    if (filters?.limit) params.set('limit', String(filters.limit));
    if (filters?.cursor) params.set('cursor', filters.cursor);

    const qs = params.toString();
    const res = await this.request(
      `/api/events${qs ? `?${qs}` : ''}`,
      ApiEventsResponseSchema,
      { method: 'GET' },
      2
    );
    return res.items;
  }

  async getEvent(id: string): Promise<DefectRecord | null> {
    try {
      return await this.request(`/api/events/${encodeURIComponent(id)}`, DefectRecordSchema, { method: 'GET' }, 2);
    } catch {
      return null;
    }
  }

  async updateEvent(id: string, patch: UpdateEventPatch): Promise<DefectRecord> {
    return this.request(`/api/events/${encodeURIComponent(id)}`, DefectRecordSchema, {
      method: 'PATCH',
      body: JSON.stringify({
        status: patch.status,
        notes: patch.notes,
        damageType: patch.damageType,
      }),
    });
  }

  async bulkUpdate(
    ids: string[],
    status: DefectStatus,
    actorName: string
  ): Promise<{ updatedCount: number; skippedCount: number }> {
    let updatedCount = 0;
    let skippedCount = 0;
    for (const id of ids) {
      try {
        await this.updateEvent(id, { status, actorName });
        updatedCount += 1;
      } catch {
        skippedCount += 1;
      }
    }
    return { updatedCount, skippedCount };
  }

  async ingestEvents(
    deviceId: string,
    events: DefectRecord[]
  ): Promise<{ accepted: DefectRecord[]; duplicateIds: string[] }> {
    const res = await this.request('/api/events', ApiIngestResponseSchema, {
      method: 'POST',
      body: JSON.stringify({ device_id: deviceId, events }),
    });
    const acceptedSet = new Set(res.accepted);
    return {
      accepted: events.filter((e) => acceptedSet.has(e.id)),
      duplicateIds: res.rejected.map((r) => r.id),
    };
  }

  async importFileEvents(
    rawText: string,
    format: 'json' | 'csv',
    actorName: string
  ): Promise<{ accepted: DefectRecord[]; summary: ImportSummary }> {
    const existing = await this.listEvents();
    const settings = await this.getSettings();
    const parsed = parseAndValidateEvents(
      rawText,
      format,
      existing,
      settings.mergeRadiusMeters,
      actorName
    );
    if (parsed.accepted.length > 0) {
      await this.ingestEvents('IMPORT-UI', parsed.accepted);
    }
    return { accepted: parsed.accepted, summary: parsed.summary };
  }

  async getStats(from?: string, to?: string): Promise<StatsSummaryResponse> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString();
    const schema = z.object({
      total: z.number(),
      high: z.number(),
      medium: z.number(),
      low: z.number(),
      avgConfidence: z.number(),
      repairedCount: z.number(),
    });
    return this.request(`/api/stats${qs ? `?${qs}` : ''}`, schema, { method: 'GET' }, 2);
  }

  async listDevices(): Promise<{ devices: EdgeDevice[]; syncLogs: SyncLogEntry[] }> {
    const devices = await this.request(
      '/api/devices',
      z.array(EdgeDeviceSchema),
      { method: 'GET' },
      2
    );
    return { devices, syncLogs: [] };
  }

  async forceSyncDevice(
    deviceId: string
  ): Promise<{ uploaded: DefectRecord[]; log: SyncLogEntry }> {
    await this.request(
      `/api/devices/${encodeURIComponent(deviceId)}/commands/sync`,
      z.unknown(),
      { method: 'POST' }
    );
    return {
      uploaded: [],
      log: {
        id: `SL-${Date.now()}`,
        timestamp: new Date().toISOString(),
        deviceId,
        deviceLabel: deviceId,
        batchSize: 0,
        result: 'Success',
        message: 'Sync command dispatched to edge device',
      },
    };
  }

  async toggleDeviceNetwork(deviceId: string): Promise<EdgeDevice> {
    return this.localPrefs.toggleDeviceNetwork(deviceId);
  }

  async updateDevicesState(devices: EdgeDevice[], newLog?: SyncLogEntry): Promise<void> {
    await this.localPrefs.updateDevicesState(devices, newLog);
  }

  async listTrips(): Promise<BusTrip[]> {
    return this.request('/api/trips', z.array(BusTripSchema), { method: 'GET' }, 2);
  }

  async getTrip(id: string): Promise<BusTrip | null> {
    try {
      return await this.request(`/api/trips/${encodeURIComponent(id)}`, BusTripSchema, { method: 'GET' }, 2);
    } catch {
      return null;
    }
  }

  async addTrip(trip: BusTrip): Promise<BusTrip> {
    return this.localPrefs.addTrip(trip);
  }

  async getSettings(): Promise<AppSettings> {
    return this.request('/api/settings', AppSettingsSchema, { method: 'GET' }, 2);
  }

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    return this.request('/api/settings', AppSettingsSchema, {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  }

  async purgeOldDefects(retentionDays: number): Promise<number> {
    return this.localPrefs.purgeOldDefects(retentionDays);
  }

  async listUsers(): Promise<TeamMember[]> {
    return this.request('/api/users', z.array(TeamMemberSchema), { method: 'GET' }, 2);
  }

  async inviteUser(name: string, email: string, role: UserRole): Promise<TeamMember> {
    return this.request('/api/users', TeamMemberSchema, {
      method: 'POST',
      body: JSON.stringify({ name, email, role }),
    });
  }

  async updateUserRole(id: string, role: UserRole): Promise<TeamMember> {
    return this.request(`/api/users/${encodeURIComponent(id)}`, TeamMemberSchema, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  }

  async removeUser(id: string): Promise<void> {
    await this.request(`/api/users/${encodeURIComponent(id)}`, z.unknown(), {
      method: 'DELETE',
    });
  }

  async listSchedules(): Promise<ReportSchedule[]> {
    return this.localPrefs.listSchedules();
  }

  async addSchedule(
    input: Omit<ReportSchedule, 'id' | 'createdAt' | 'nextRunAt'>
  ): Promise<ReportSchedule> {
    return this.localPrefs.addSchedule(input);
  }

  async deleteSchedule(id: string): Promise<void> {
    return this.localPrefs.deleteSchedule(id);
  }

  async getNotificationState(): Promise<{ readIds: string[]; dismissedIds: string[] }> {
    return this.localPrefs.getNotificationState();
  }

  async markNotificationRead(id: string): Promise<void> {
    return this.localPrefs.markNotificationRead(id);
  }

  async markAllNotificationsRead(ids: string[]): Promise<void> {
    return this.localPrefs.markAllNotificationsRead(ids);
  }

  async dismissNotification(id: string): Promise<void> {
    return this.localPrefs.dismissNotification(id);
  }

  async resetDemoData(): Promise<StoredState> {
    return this.localPrefs.resetDemoData();
  }

  async exportFullState(): Promise<StoredState> {
    return this.localPrefs.exportFullState();
  }
}

export function createDataSource(): DataSource {
  const mode = (import.meta.env.VITE_DATA_MODE || 'mock').toLowerCase();
  const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
  if (mode === 'api') {
    return new HttpDataSource(apiBase);
  }
  return new MockDataSource();
}
