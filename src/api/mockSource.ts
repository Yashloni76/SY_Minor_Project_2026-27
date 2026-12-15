import { subDays } from 'date-fns';
import { createSeedState, DEMO_CREDENTIALS } from '../data/mockData';
import { StoredStateSchema } from '../schemas/roadsense';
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
import { computeNextRunAt } from '../utils/dates';
import { parseAndValidateEvents } from '../utils/importExport';
import {
  applySeverityThreshold,
  canTransitionStatus,
  deduplicateDefects,
} from '../utils/workflow';
import type { DataSource, StatsSummaryResponse, UpdateEventPatch } from './dataSource';

export const STORAGE_KEY = 'roadsense_state_v3_pune';

function loadState(): StoredState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const validated = StoredStateSchema.safeParse(parsed);
      if (validated.success) {
        return validated.data;
      }
    }
  } catch {
    // Corrupted or unavailable storage falls back to fresh seed
  }
  const seed = createSeedState();
  saveState(seed);
  return seed;
}

function saveState(state: StoredState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors in restricted sandboxes
  }
}

export class MockDataSource implements DataSource {
  public readonly mode = 'mock' as const;

  private getState(): StoredState {
    return loadState();
  }

  private setState(next: StoredState): void {
    saveState(next);
  }

  async login(email: string, password: string): Promise<AuthSession> {
    const state = this.getState();
    const normalized = email.trim().toLowerCase();
    const member = state.team.find((u) => u.email.toLowerCase() === normalized);
    if (!member) {
      throw new Error('No municipal account found for that email address.');
    }
    const demoEntry = DEMO_CREDENTIALS.find((c) => c.email.toLowerCase() === normalized);
    const expectedPassword = member.passwordHash || demoEntry?.password || 'roadsense-demo';
    if (password !== expectedPassword) {
      throw new Error('Incorrect password. Check the demo credentials below.');
    }
    return {
      token: `mock-jwt-${member.id}-${Date.now()}`,
      user: {
        id: member.id,
        name: member.name,
        email: member.email,
        role: member.role,
      },
      issuedAt: new Date().toISOString(),
    };
  }

  async listEvents(filters?: EventListFilters): Promise<DefectRecord[]> {
    const state = this.getState();
    let list = [...state.defects];
    if (filters) {
      if (filters.types && filters.types.length > 0) {
        list = list.filter((d) => filters.types!.includes(d.damageType));
      }
      if (filters.severities && filters.severities.length > 0) {
        list = list.filter((d) => filters.severities!.includes(d.severity));
      }
      if (filters.statuses && filters.statuses.length > 0) {
        list = list.filter((d) => filters.statuses!.includes(d.status));
      }
      if (typeof filters.minConfidence === 'number') {
        list = list.filter((d) => d.confidence >= filters.minConfidence!);
      }
      if (filters.busId && filters.busId !== 'All') {
        list = list.filter((d) => d.busId === filters.busId);
      }
      if (filters.from) {
        const fromMs = new Date(`${filters.from}T00:00:00.000Z`).getTime();
        list = list.filter((d) => new Date(d.detectedAt).getTime() >= fromMs);
      }
      if (filters.to) {
        const toMs = new Date(`${filters.to}T23:59:59.999Z`).getTime();
        list = list.filter((d) => new Date(d.detectedAt).getTime() <= toMs);
      }
      if (filters.q) {
        const q = filters.q.trim().toLowerCase();
        list = list.filter(
          (d) =>
            d.id.toLowerCase().includes(q) ||
            d.roadName.toLowerCase().includes(q) ||
            d.damageType.toLowerCase().includes(q)
        );
      }
      if (filters.bbox) {
        const [south, west, north, east] = filters.bbox;
        list = list.filter(
          (d) => d.lat >= south && d.lat <= north && d.lng >= west && d.lng <= east
        );
      }
    }
    return list.sort(
      (a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime()
    );
  }

  async getEvent(id: string): Promise<DefectRecord | null> {
    const state = this.getState();
    return state.defects.find((d) => d.id === id) ?? null;
  }

  async updateEvent(id: string, patch: UpdateEventPatch): Promise<DefectRecord> {
    const state = this.getState();
    const index = state.defects.findIndex((d) => d.id === id);
    if (index < 0) {
      throw new Error(`Defect ${id} not found.`);
    }
    const existing = state.defects[index];
    const nowIso = new Date().toISOString();
    let nextStatus = existing.status;
    let nextHistory = [...existing.statusHistory];
    let nextReviewedAt = existing.reviewedAt;
    let nextInReviewQueue =
      patch.inReviewQueue !== undefined ? patch.inReviewQueue : existing.inReviewQueue;

    if (patch.status && patch.status !== existing.status) {
      if (!patch.forceStatus && !canTransitionStatus(existing.status, patch.status)) {
        throw new Error(
          `Transition from "${existing.status}" to "${patch.status}" is not allowed.`
        );
      }
      nextStatus = patch.status;
      nextHistory = [
        ...nextHistory,
        {
          status: patch.status,
          fromStatus: existing.status,
          at: nowIso,
          by: patch.actorName,
        },
      ];
      if (patch.status === 'Confirmed' || patch.status === 'Rejected' || patch.status === 'Repaired') {
        nextInReviewQueue = false;
        nextReviewedAt = patch.reviewedAt ?? nowIso;
      } else if (patch.status === 'Under review') {
        nextInReviewQueue = true;
      }
    }

    if (patch.reviewedAt !== undefined) {
      nextReviewedAt = patch.reviewedAt;
    }

    const updated: DefectRecord = {
      ...existing,
      status: nextStatus,
      damageType: patch.damageType ?? existing.damageType,
      notes: patch.notes !== undefined ? patch.notes : existing.notes,
      statusHistory: nextHistory,
      reviewedAt: nextReviewedAt,
      inReviewQueue: nextInReviewQueue,
    };

    const nextDefects = [...state.defects];
    nextDefects[index] = updated;
    this.setState({ ...state, defects: nextDefects });
    return updated;
  }

  async bulkUpdate(
    ids: string[],
    status: DefectStatus,
    actorName: string
  ): Promise<{ updatedCount: number; skippedCount: number }> {
    const state = this.getState();
    const nowIso = new Date().toISOString();
    let updatedCount = 0;
    let skippedCount = 0;

    const nextDefects = state.defects.map((d) => {
      if (!ids.includes(d.id)) return d;
      if (!canTransitionStatus(d.status, status)) {
        skippedCount += 1;
        return d;
      }
      updatedCount += 1;
      const isTerminalReview =
        status === 'Confirmed' || status === 'Rejected' || status === 'Repaired';
      return {
        ...d,
        status,
        inReviewQueue: isTerminalReview ? false : status === 'Under review',
        reviewedAt: isTerminalReview ? nowIso : d.reviewedAt,
        statusHistory: [
          ...d.statusHistory,
          { status, fromStatus: d.status, at: nowIso, by: actorName },
        ],
      };
    });

    this.setState({ ...state, defects: nextDefects });
    return { updatedCount, skippedCount };
  }

  async ingestEvents(
    deviceId: string,
    events: DefectRecord[]
  ): Promise<{ accepted: DefectRecord[]; duplicateIds: string[] }> {
    const state = this.getState();
    const normalized = events.map((ev) => ({ ...ev, deviceId: ev.deviceId || deviceId }));
    const deduped = deduplicateDefects(
      state.defects,
      normalized,
      state.settings.mergeRadiusMeters
    );
    this.setState({ ...state, defects: deduped.mergedList });
    return { accepted: deduped.accepted, duplicateIds: deduped.duplicateIds };
  }

  async importFileEvents(
    rawText: string,
    format: 'json' | 'csv',
    actorName: string
  ): Promise<{ accepted: DefectRecord[]; summary: ImportSummary }> {
    const state = this.getState();
    const parsed = parseAndValidateEvents(
      rawText,
      format,
      state.defects,
      state.settings.mergeRadiusMeters,
      actorName
    );
    this.setState({ ...state, defects: parsed.mergedList });
    return { accepted: parsed.accepted, summary: parsed.summary };
  }

  async getStats(from?: string, to?: string): Promise<StatsSummaryResponse> {
    const items = await this.listEvents({ from, to });
    const active = items.filter((d) => d.status !== 'Rejected');
    return {
      total: items.length,
      high: active.filter((d) => d.severity === 'High').length,
      medium: active.filter((d) => d.severity === 'Medium').length,
      low: active.filter((d) => d.severity === 'Low').length,
      avgConfidence:
        items.length > 0
          ? Number((items.reduce((s, d) => s + d.confidence, 0) / items.length).toFixed(2))
          : 0,
      repairedCount: active.filter((d) => d.status === 'Repaired').length,
    };
  }

  async listDevices(): Promise<{ devices: EdgeDevice[]; syncLogs: SyncLogEntry[] }> {
    const state = this.getState();
    return { devices: state.devices, syncLogs: state.syncLogs };
  }

  async forceSyncDevice(
    deviceId: string
  ): Promise<{ uploaded: DefectRecord[]; log: SyncLogEntry }> {
    const state = this.getState();
    const dev = state.devices.find((d) => d.id === deviceId);
    if (!dev) throw new Error(`Device ${deviceId} not found.`);
    if (!dev.online) {
      throw new Error(`${dev.name} is offline. Restore network connectivity before syncing.`);
    }
    const batch = dev.localQueue.slice(0, state.settings.batchSize);
    const remaining = dev.localQueue.slice(state.settings.batchSize);
    const nowIso = new Date().toISOString();

    const deduped = deduplicateDefects(state.defects, batch, state.settings.mergeRadiusMeters);
    const log: SyncLogEntry = {
      id: `SL-${Date.now().toString().slice(-6)}`,
      timestamp: nowIso,
      deviceId: dev.id,
      deviceLabel: `${dev.name} (${dev.busId})`,
      batchSize: batch.length,
      result: 'Success',
      message:
        batch.length > 0
          ? `Manual sync uploaded ${batch.length} events (${deduped.accepted.length} new, ${deduped.duplicateIds.length} merged)`
          : 'Manual heartbeat sync — queue already clear',
    };

    const nextDevices = state.devices.map((d) =>
      d.id === deviceId
        ? {
            ...d,
            syncing: false,
            localQueue: remaining,
            lastSyncAt: nowIso,
            lastSeenAt: nowIso,
            retryAttempt: 0,
            nextRetryAt: undefined,
            logs: [
              `[${nowIso.slice(11, 19)}] INFO  Manual sync uploaded ${batch.length} events`,
              ...d.logs,
            ].slice(0, 40),
          }
        : d
    );

    this.setState({
      ...state,
      defects: deduped.mergedList,
      devices: nextDevices,
      syncLogs: [log, ...state.syncLogs].slice(0, 50),
    });

    return { uploaded: deduped.accepted, log };
  }

  async toggleDeviceNetwork(deviceId: string): Promise<EdgeDevice> {
    const state = this.getState();
    const nowIso = new Date().toISOString();
    let updated: EdgeDevice | undefined;

    const nextDevices = state.devices.map((d) => {
      if (d.id !== deviceId) return d;
      const nextOnline = !d.online;
      updated = {
        ...d,
        online: nextOnline,
        syncing: false,
        lastSeenAt: nextOnline ? nowIso : d.lastSeenAt,
        retryAttempt: nextOnline ? 0 : d.retryAttempt,
        nextRetryAt: undefined,
        logs: [
          `[${nowIso.slice(11, 19)}] ${
            nextOnline
              ? 'INFO  Cellular uplink restored — resuming batch sync'
              : 'WARN  Cellular uplink lost — switching to local queue storage'
          }`,
          ...d.logs,
        ].slice(0, 40),
      };
      return updated;
    });

    if (!updated) throw new Error(`Device ${deviceId} not found.`);
    this.setState({ ...state, devices: nextDevices });
    return updated;
  }

  async updateDevicesState(devices: EdgeDevice[], newLog?: SyncLogEntry): Promise<void> {
    const state = this.getState();
    const nextLogs = newLog ? [newLog, ...state.syncLogs].slice(0, 50) : state.syncLogs;
    this.setState({ ...state, devices, syncLogs: nextLogs });
  }

  async listTrips(): Promise<BusTrip[]> {
    return this.getState().trips;
  }

  async getTrip(id: string): Promise<BusTrip | null> {
    return this.getState().trips.find((t) => t.id === id) ?? null;
  }

  async addTrip(trip: BusTrip): Promise<BusTrip> {
    const state = this.getState();
    this.setState({ ...state, trips: [trip, ...state.trips] });
    return trip;
  }

  async getSettings(): Promise<AppSettings> {
    return this.getState().settings;
  }

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    const state = this.getState();
    let nextDefects = state.defects;
    if (settings.highSeverityAreaM2 !== state.settings.highSeverityAreaM2) {
      nextDefects = applySeverityThreshold(state.defects, settings.highSeverityAreaM2);
    }
    this.setState({ ...state, settings, defects: nextDefects });
    return settings;
  }

  async purgeOldDefects(retentionDays: number): Promise<number> {
    const state = this.getState();
    const cutoffMs = subDays(new Date(), retentionDays).getTime();
    const kept = state.defects.filter((d) => new Date(d.detectedAt).getTime() >= cutoffMs);
    const removedCount = state.defects.length - kept.length;
    this.setState({ ...state, defects: kept });
    return removedCount;
  }

  async listUsers(): Promise<TeamMember[]> {
    return this.getState().team;
  }

  async inviteUser(name: string, email: string, role: UserRole): Promise<TeamMember> {
    const state = this.getState();
    const normalized = email.trim().toLowerCase();
    if (state.team.some((u) => u.email.toLowerCase() === normalized)) {
      throw new Error('A user with this email address already exists.');
    }
    const created: TeamMember = {
      id: `USR-${Date.now().toString().slice(-5)}`,
      name: name.trim(),
      email: normalized,
      role,
      passwordHash: `roadsense-${role.toLowerCase()}`,
    };
    this.setState({ ...state, team: [...state.team, created] });
    return created;
  }

  async updateUserRole(id: string, role: UserRole): Promise<TeamMember> {
    const state = this.getState();
    const target = state.team.find((u) => u.id === id);
    if (!target) throw new Error('User not found.');
    if (target.role === 'Admin' && role !== 'Admin') {
      const adminCount = state.team.filter((u) => u.role === 'Admin').length;
      if (adminCount <= 1) {
        throw new Error('Cannot demote the last Admin account.');
      }
    }
    const updated: TeamMember = { ...target, role };
    const nextTeam = state.team.map((u) => (u.id === id ? updated : u));
    this.setState({ ...state, team: nextTeam });
    return updated;
  }

  async removeUser(id: string): Promise<void> {
    const state = this.getState();
    const target = state.team.find((u) => u.id === id);
    if (!target) throw new Error('User not found.');
    if (target.role === 'Admin') {
      const adminCount = state.team.filter((u) => u.role === 'Admin').length;
      if (adminCount <= 1) {
        throw new Error('Cannot remove the last Admin account.');
      }
    }
    this.setState({ ...state, team: state.team.filter((u) => u.id !== id) });
  }

  async listSchedules(): Promise<ReportSchedule[]> {
    return this.getState().schedules;
  }

  async addSchedule(
    input: Omit<ReportSchedule, 'id' | 'createdAt' | 'nextRunAt'>
  ): Promise<ReportSchedule> {
    const state = this.getState();
    const now = new Date();
    const created: ReportSchedule = {
      ...input,
      id: `SCH-${Date.now().toString().slice(-6)}`,
      createdAt: now.toISOString(),
      nextRunAt: computeNextRunAt(input.frequency, now),
    };
    this.setState({ ...state, schedules: [created, ...state.schedules] });
    return created;
  }

  async deleteSchedule(id: string): Promise<void> {
    const state = this.getState();
    this.setState({
      ...state,
      schedules: state.schedules.filter((s) => s.id !== id),
    });
  }

  async getNotificationState(): Promise<{ readIds: string[]; dismissedIds: string[] }> {
    const state = this.getState();
    return {
      readIds: state.readNotificationIds,
      dismissedIds: state.dismissedNotificationIds,
    };
  }

  async markNotificationRead(id: string): Promise<void> {
    const state = this.getState();
    if (state.readNotificationIds.includes(id)) return;
    this.setState({
      ...state,
      readNotificationIds: [...state.readNotificationIds, id],
    });
  }

  async markAllNotificationsRead(ids: string[]): Promise<void> {
    const state = this.getState();
    const merged = Array.from(new Set([...state.readNotificationIds, ...ids]));
    this.setState({ ...state, readNotificationIds: merged });
  }

  async dismissNotification(id: string): Promise<void> {
    const state = this.getState();
    const dismissed = Array.from(new Set([...state.dismissedNotificationIds, id]));
    this.setState({ ...state, dismissedNotificationIds: dismissed });
  }

  async resetDemoData(): Promise<StoredState> {
    const fresh = createSeedState();
    this.setState(fresh);
    return fresh;
  }

  async exportFullState(): Promise<StoredState> {
    return this.getState();
  }
}
