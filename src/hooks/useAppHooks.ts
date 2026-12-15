import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useAppContext } from '../providers/AppDataProvider';
import { deriveNotifications } from '../selectors/roadsenseSelectors';
import type {
  AppSettings,
  BusTrip,
  DamageType,
  DatePreset,
  DateRangeFilter,
  DefectRecord,
  DefectStatus,
  GlobalFilters,
  ReportSchedule,
  UserRole,
} from '../types/roadsense';
import { getPresetDateRange } from '../utils/dates';
import { exportAllDataJson } from '../utils/importExport';

export function useGlobalFilters(): {
  filters: GlobalFilters;
  setPreset: (preset: DatePreset) => void;
  setCustomRange: (from: string, to: string) => void;
  setSearchQuery: (q: string) => void;
  clearSearch: () => void;
  resetGlobalFilters: () => void;
  hasActiveCustomFilter: boolean;
} {
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo<GlobalFilters>(() => {
    const presetParam = searchParams.get('preset') as DatePreset | null;
    const fromParam = searchParams.get('from');
    const toParam = searchParams.get('to');
    const q = searchParams.get('q') ?? '';

    const defaultRange = getPresetDateRange('14d');

    if (presetParam === 'custom' && fromParam && toParam) {
      return {
        dateRange: { preset: 'custom', from: fromParam, to: toParam },
        q,
      };
    }

    if (
      presetParam === 'today' ||
      presetParam === '7d' ||
      presetParam === '14d' ||
      presetParam === '30d'
    ) {
      return {
        dateRange: getPresetDateRange(presetParam),
        q,
      };
    }

    return {
      dateRange: defaultRange,
      q,
    };
  }, [searchParams]);

  const updateParams = useCallback(
    (updater: (next: URLSearchParams) => void) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          updater(next);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setPreset = useCallback(
    (preset: DatePreset) => {
      const range: DateRangeFilter = getPresetDateRange(preset);
      updateParams((next) => {
        next.set('preset', preset);
        next.set('from', range.from);
        next.set('to', range.to);
      });
    },
    [updateParams]
  );

  const setCustomRange = useCallback(
    (from: string, to: string) => {
      if (!from || !to || from > to) return;
      updateParams((next) => {
        next.set('preset', 'custom');
        next.set('from', from);
        next.set('to', to);
      });
    },
    [updateParams]
  );

  const setSearchQuery = useCallback(
    (q: string) => {
      updateParams((next) => {
        if (q.trim()) next.set('q', q);
        else next.delete('q');
      });
    },
    [updateParams]
  );

  const clearSearch = useCallback(() => {
    updateParams((next) => {
      next.delete('q');
    });
  }, [updateParams]);

  const resetGlobalFilters = useCallback(() => {
    updateParams((next) => {
      next.delete('preset');
      next.delete('from');
      next.delete('to');
      next.delete('q');
    });
  }, [updateParams]);

  const hasActiveCustomFilter =
    filters.q.trim().length > 0 || filters.dateRange.preset !== '14d';

  return {
    filters,
    setPreset,
    setCustomRange,
    setSearchQuery,
    clearSearch,
    resetGlobalFilters,
    hasActiveCustomFilter,
  };
}

export function useDefects() {
  const { dataSource, session, permissions, addToast, markDefectsPulsing } = useAppContext();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['defects'],
    queryFn: () => dataSource.listEvents(),
    refetchInterval: dataSource.mode === 'api' ? 10000 : false,
  });

  const updateMutation = useMutation({
    mutationFn: async (vars: {
      id: string;
      status?: DefectStatus;
      notes?: string;
      damageType?: DamageType;
      inReviewQueue?: boolean;
      reviewedAt?: string;
      forceStatus?: boolean;
      silent?: boolean;
    }) => {
      if (!permissions.canEditDefects) {
        throw new Error('Viewer accounts cannot modify defects.');
      }
      return dataSource.updateEvent(vars.id, {
        status: vars.status,
        notes: vars.notes,
        damageType: vars.damageType,
        inReviewQueue: vars.inReviewQueue,
        reviewedAt: vars.reviewedAt,
        forceStatus: vars.forceStatus,
        actorName: session?.user.name || 'Engineer',
      });
    },
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: ['defects'] });
      const previous = queryClient.getQueryData<DefectRecord[]>(['defects']);
      if (previous) {
        queryClient.setQueryData<DefectRecord[]>(
          ['defects'],
          previous.map((item) =>
            item.id === vars.id
              ? {
                  ...item,
                  status: vars.status ?? item.status,
                  notes: vars.notes !== undefined ? vars.notes : item.notes,
                  damageType: vars.damageType ?? item.damageType,
                  inReviewQueue:
                    vars.inReviewQueue !== undefined
                      ? vars.inReviewQueue
                      : vars.status === 'Confirmed' ||
                        vars.status === 'Rejected' ||
                        vars.status === 'Repaired'
                      ? false
                      : item.inReviewQueue,
                }
              : item
          )
        );
      }
      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(['defects'], ctx.previous);
      }
      addToast('error', err instanceof Error ? err.message : 'Failed to update defect.');
    },
    onSuccess: (updated, vars) => {
      if (!vars.silent) {
        addToast('success', `Updated ${updated.id} (${updated.status}).`);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['defects'] });
    },
  });

  const bulkMutation = useMutation({
    mutationFn: async (vars: { ids: string[]; status: DefectStatus }) => {
      if (!permissions.canEditDefects) {
        throw new Error('Viewer accounts cannot bulk-edit defects.');
      }
      return dataSource.bulkUpdate(vars.ids, vars.status, session?.user.name || 'Engineer');
    },
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['defects'] });
      const skippedText = res.skippedCount > 0 ? ` (${res.skippedCount} skipped by workflow rules)` : '';
      addToast('success', `Marked ${res.updatedCount} defects as ${vars.status}${skippedText}.`);
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Bulk update failed.');
    },
  });

  const importMutation = useMutation({
    mutationFn: async (vars: { rawText: string; format: 'json' | 'csv' }) => {
      if (!permissions.canImportData) {
        throw new Error('Only Engineers or Admins can import detection files.');
      }
      return dataSource.importFileEvents(
        vars.rawText,
        vars.format,
        session?.user.name || 'Engineer'
      );
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['defects'] });
      if (res.accepted.length > 0) {
        markDefectsPulsing(res.accepted.map((d) => d.id));
        addToast(
          'success',
          `Imported ${res.summary.importedCount} defects (${res.summary.duplicateCount} duplicates merged/skipped).`
        );
      } else {
        addToast(
          'info',
          `Import finished: 0 new events (${res.summary.duplicateCount} duplicates, ${res.summary.invalidRows.length} invalid).`
        );
      }
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Failed to import events.');
    },
  });

  return {
    defects: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    updateDefect: updateMutation.mutateAsync,
    bulkUpdateDefects: bulkMutation.mutateAsync,
    importEvents: importMutation.mutateAsync,
    isImporting: importMutation.isPending,
  };
}

export function useDevices() {
  const { dataSource, permissions, addToast, markDefectsPulsing } = useAppContext();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['devices'],
    queryFn: () => dataSource.listDevices(),
    refetchInterval: dataSource.mode === 'api' ? 10000 : false,
  });

  const forceSyncMutation = useMutation({
    mutationFn: async (deviceId: string) => {
      if (!permissions.canControlDevices) {
        throw new Error('Viewer accounts cannot trigger device sync.');
      }
      return dataSource.forceSyncDevice(deviceId);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      queryClient.invalidateQueries({ queryKey: ['defects'] });
      if (res.uploaded.length > 0) {
        markDefectsPulsing(res.uploaded.map((d) => d.id));
      }
      addToast('success', res.log.message || 'Device batch synced.');
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Manual sync failed.');
    },
  });

  const toggleNetworkMutation = useMutation({
    mutationFn: async (deviceId: string) => {
      if (!permissions.canControlDevices) {
        throw new Error('Viewer accounts cannot change simulated network state.');
      }
      return dataSource.toggleDeviceNetwork(deviceId);
    },
    onSuccess: (dev) => {
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      addToast(
        dev.online ? 'success' : 'info',
        `${dev.name} (${dev.busId}) is now ${dev.online ? 'online' : 'offline'}.`
      );
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Failed to toggle network.');
    },
  });

  return {
    devices: query.data?.devices ?? [],
    syncLogs: query.data?.syncLogs ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    forceSync: forceSyncMutation.mutateAsync,
    toggleNetwork: toggleNetworkMutation.mutateAsync,
    isSyncing: forceSyncMutation.isPending,
  };
}

export function useTrips() {
  const { dataSource, permissions, addToast } = useAppContext();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['trips'],
    queryFn: () => dataSource.listTrips(),
  });

  const addTripMutation = useMutation({
    mutationFn: async (trip: BusTrip) => {
      if (!permissions.canImportData) {
        throw new Error('Only Engineers or Admins can import GPX trips.');
      }
      return dataSource.addTrip(trip);
    },
    onSuccess: (trip) => {
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      addToast('success', `Imported GPX trip "${trip.routeLabel}" (${trip.track.length} trackpoints).`);
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'GPX import failed.');
    },
  });

  return {
    trips: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    addTrip: addTripMutation.mutateAsync,
  };
}

export function useSettings() {
  const { dataSource, permissions, addToast, setThemePreference } = useAppContext();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['settings'],
    queryFn: () => dataSource.getSettings(),
  });

  const saveMutation = useMutation({
    mutationFn: async (next: AppSettings) => {
      if (!permissions.canManageSettings) {
        throw new Error('Only Admins can save system settings.');
      }
      return dataSource.saveSettings(next);
    },
    onSuccess: (saved) => {
      setThemePreference(saved.themePreference);
      queryClient.setQueryData(['settings'], saved);
      queryClient.invalidateQueries({ queryKey: ['defects'] });
      queryClient.invalidateQueries({ queryKey: ['devices'] });
      addToast('success', 'System settings saved and applied.');
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Failed to save settings.');
    },
  });

  const toggleDemoModeMutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      if (!permissions.canControlDevices) {
        throw new Error('Viewer accounts cannot toggle edge simulation.');
      }
      const current = await dataSource.getSettings();
      return dataSource.saveSettings({ ...current, demoMode: enabled });
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(['settings'], saved);
      addToast(
        'info',
        saved.demoMode
          ? 'Demo mode enabled: edge devices are generating and syncing live detections.'
          : 'Demo mode paused.'
      );
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Failed to toggle demo mode.');
    },
  });

  const purgeMutation = useMutation({
    mutationFn: async (retentionDays: number) => {
      if (!permissions.canManageSettings) {
        throw new Error('Only Admins can purge archived defects.');
      }
      return dataSource.purgeOldDefects(retentionDays);
    },
    onSuccess: (removedCount) => {
      queryClient.invalidateQueries({ queryKey: ['defects'] });
      addToast('success', `Purged ${removedCount} records older than retention policy.`);
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Purge failed.');
    },
  });

  const resetDemoMutation = useMutation({
    mutationFn: async () => {
      if (!permissions.canManageSettings) {
        throw new Error('Only Admins can reset demo data.');
      }
      return dataSource.resetDemoData();
    },
    onSuccess: () => {
      queryClient.invalidateQueries();
      addToast('success', 'Demo dataset reset to fresh defaults.');
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Reset failed.');
    },
  });

  const exportAllData = useCallback(async () => {
    const state = await dataSource.exportFullState();
    exportAllDataJson(state, `roadsense-export-${new Date().toISOString().slice(0, 10)}.json`);
    addToast('success', 'Exported complete workspace JSON snapshot.');
  }, [dataSource, addToast]);

  return {
    settings: query.data,
    isLoading: query.isLoading,
    saveSettings: saveMutation.mutateAsync,
    toggleDemoMode: toggleDemoModeMutation.mutateAsync,
    purgeOldDefects: purgeMutation.mutateAsync,
    resetDemoData: resetDemoMutation.mutateAsync,
    exportAllData,
    isSaving: saveMutation.isPending,
  };
}

export function useTeam() {
  const { dataSource, permissions, addToast } = useAppContext();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['team'],
    queryFn: () => dataSource.listUsers(),
  });

  const inviteMutation = useMutation({
    mutationFn: async (vars: { name: string; email: string; role: UserRole }) => {
      if (!permissions.canManageUsers) {
        throw new Error('Admin role required to invite users.');
      }
      return dataSource.inviteUser(vars.name, vars.email, vars.role);
    },
    onSuccess: (member) => {
      queryClient.invalidateQueries({ queryKey: ['team'] });
      addToast('success', `Invited ${member.name} (${member.role}).`);
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Failed to invite user.');
    },
  });

  const roleMutation = useMutation({
    mutationFn: async (vars: { id: string; role: UserRole }) => {
      if (!permissions.canManageUsers) {
        throw new Error('Admin role required to change roles.');
      }
      return dataSource.updateUserRole(vars.id, vars.role);
    },
    onSuccess: (member) => {
      queryClient.invalidateQueries({ queryKey: ['team'] });
      addToast('success', `Updated ${member.name} to ${member.role}.`);
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Failed to update role.');
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!permissions.canManageUsers) {
        throw new Error('Admin role required to remove users.');
      }
      return dataSource.removeUser(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team'] });
      addToast('success', 'Removed user from municipal workspace.');
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Failed to remove user.');
    },
  });

  return {
    team: query.data ?? [],
    isLoading: query.isLoading,
    inviteUser: inviteMutation.mutateAsync,
    updateUserRole: roleMutation.mutateAsync,
    removeUser: removeMutation.mutateAsync,
  };
}

export function useSchedules() {
  const { dataSource, permissions, session, addToast } = useAppContext();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['schedules'],
    queryFn: () => dataSource.listSchedules(),
  });

  const addMutation = useMutation({
    mutationFn: async (
      input: Omit<ReportSchedule, 'id' | 'createdAt' | 'nextRunAt' | 'createdBy'>
    ) => {
      if (!permissions.canScheduleReports) {
        throw new Error('Viewer accounts cannot schedule reports.');
      }
      return dataSource.addSchedule({
        ...input,
        createdBy: session?.user.name || 'Engineer',
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['schedules'] });
      addToast('success', 'Report schedule saved (simulated delivery).');
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Failed to save schedule.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!permissions.canScheduleReports) {
        throw new Error('Viewer accounts cannot delete report schedules.');
      }
      return dataSource.deleteSchedule(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['schedules'] });
      addToast('info', 'Removed scheduled report.');
    },
    onError: (err) => {
      addToast('error', err instanceof Error ? err.message : 'Failed to delete schedule.');
    },
  });

  return {
    schedules: query.data ?? [],
    isLoading: query.isLoading,
    addSchedule: addMutation.mutateAsync,
    deleteSchedule: deleteMutation.mutateAsync,
  };
}

export function useNotifications() {
  const { dataSource } = useAppContext();
  const queryClient = useQueryClient();
  const { defects } = useDefects();
  const { devices, syncLogs } = useDevices();
  const { settings } = useSettings();

  const stateQuery = useQuery({
    queryKey: ['notification-state'],
    queryFn: () => dataSource.getNotificationState(),
  });

  const notifications = useMemo(() => {
    if (!settings) return [];
    return deriveNotifications(
      defects,
      devices,
      syncLogs,
      settings,
      stateQuery.data?.readIds ?? [],
      stateQuery.data?.dismissedIds ?? []
    );
  }, [defects, devices, syncLogs, settings, stateQuery.data]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const markRead = useCallback(
    async (id: string) => {
      await dataSource.markNotificationRead(id);
      queryClient.invalidateQueries({ queryKey: ['notification-state'] });
    },
    [dataSource, queryClient]
  );

  const markAllRead = useCallback(async () => {
    await dataSource.markAllNotificationsRead(notifications.map((n) => n.id));
    queryClient.invalidateQueries({ queryKey: ['notification-state'] });
  }, [dataSource, notifications, queryClient]);

  const dismiss = useCallback(
    async (id: string) => {
      await dataSource.dismissNotification(id);
      queryClient.invalidateQueries({ queryKey: ['notification-state'] });
    },
    [dataSource, queryClient]
  );

  return {
    notifications,
    unreadCount,
    markRead,
    markAllRead,
    dismiss,
  };
}
