import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createDataSource } from '../api/httpSource';
import type { DataSource } from '../api/dataSource';
import { AuthSessionSchema } from '../schemas/roadsense';
import {
  attemptDeviceBatchUpload,
  fluctuateTelemetry,
  generateSimulatedDetection,
  syncIntervalToDemoMs,
} from '../sim/edgeSimulator';
import type { AuthSession, ThemePreference, ToastMessage } from '../types/roadsense';
import { getPermissions, type RolePermissions } from '../utils/rbac';

const AUTH_STORAGE_KEY = 'roadsense_auth_session_v2';
const THEME_STORAGE_KEY = 'roadsense-theme-pref';

function loadSession(): AuthSession | null {
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = AuthSessionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function loadThemePref(): ThemePreference {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
    const legacy = window.localStorage.getItem('roadsense-theme');
    if (legacy === 'dark') return 'dark';
    return 'light';
  } catch {
    return 'light';
  }
}

export interface AppContextValue {
  dataSource: DataSource;
  session: AuthSession | null;
  permissions: RolePermissions;
  signIn: (email: string, password: string, remember: boolean) => Promise<AuthSession>;
  signOut: () => void;
  themePreference: ThemePreference;
  isDark: boolean;
  setThemePreference: (pref: ThemePreference) => void;
  toggleTheme: () => void;
  toasts: ToastMessage[];
  addToast: (kind: ToastMessage['kind'], text: string) => void;
  dismissToast: (id: string) => void;
  pulsingDefectIds: string[];
  markDefectsPulsing: (ids: string[]) => void;
  importModalOpen: boolean;
  setImportModalOpen: (open: boolean) => void;
  scheduleModalOpen: boolean;
  setScheduleModalOpen: (open: boolean) => void;
}

const AppDataContext = createContext<AppContextValue | null>(null);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const InnerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const dataSource = useMemo(() => createDataSource(), []);
  const [session, setSession] = useState<AuthSession | null>(() => loadSession());
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(() =>
    loadThemePref()
  );
  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pulsingDefectIds, setPulsingDefectIds] = useState<string[]>([]);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);

  const isDark = themePreference === 'system' ? systemDark : themePreference === 'dark';

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themePreference);
      window.localStorage.setItem('roadsense-theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark, themePreference]);

  const addToast = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const markDefectsPulsing = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setPulsingDefectIds((prev) => Array.from(new Set([...prev, ...ids])));
    window.setTimeout(() => {
      setPulsingDefectIds((prev) => prev.filter((id) => !ids.includes(id)));
    }, 7000);
  }, []);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    setThemePreferenceState(pref);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemePreferenceState((prev) => {
      const currentlyDark = prev === 'system' ? systemDark : prev === 'dark';
      return currentlyDark ? 'light' : 'dark';
    });
  }, [systemDark]);

  const signIn = useCallback(
    async (email: string, password: string, remember: boolean): Promise<AuthSession> => {
      const nextSession = await dataSource.login(email, password);
      setSession(nextSession);
      try {
        if (remember) {
          window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextSession));
        } else {
          window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(nextSession));
        }
      } catch {
        // ignore storage errors
      }
      addToast('success', `Signed in as ${nextSession.user.name} (${nextSession.user.role}).`);
      return nextSession;
    },
    [dataSource, addToast]
  );

  const signOut = useCallback(() => {
    setSession(null);
    try {
      window.localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // ignore
    }
    addToast('info', 'Signed out of RoadSense.');
  }, [addToast]);

  // Background Edge Simulator when settings.demoMode is enabled in mock mode
  const lastSyncRunRef = useRef<number>(Date.now());
  useEffect(() => {
    if (!session || dataSource.mode !== 'mock') return;

    let cancelled = false;
    const tick = async () => {
      try {
        const settings = await dataSource.getSettings();
        if (!settings.demoMode || cancelled) return;

        const { devices } = await dataSource.listDevices();
        const now = new Date();
        const nowIso = now.toISOString();

        // Advance each bus and enqueue a simulated road detection
        let updatedDevices = devices.map((dev) => {
          const telemetry = fluctuateTelemetry(dev);
          const shouldDetect = Math.random() < 0.72;
          if (!shouldDetect) {
            return {
              ...dev,
              ...telemetry,
              lastSeenAt: dev.online ? nowIso : dev.lastSeenAt,
            };
          }
          const gen = generateSimulatedDetection(dev, settings, now);
          return {
            ...dev,
            ...telemetry,
            routeIndex: gen.nextRouteIndex,
            lastPosition: gen.nextPosition,
            lastSeenAt: dev.online ? nowIso : dev.lastSeenAt,
            localQueue: [...dev.localQueue, gen.defect],
            logs: [
              `[${nowIso.slice(11, 19)}] DET   ${gen.defect.id} ${gen.defect.damageType} conf=${gen.defect.confidence.toFixed(2)} (${dev.online ? 'queued' : 'saved offline'})`,
              ...dev.logs,
            ].slice(0, 40),
          };
        });

        // Attempt batch uploads according to syncInterval
        const uploadIntervalMs = syncIntervalToDemoMs(settings.syncInterval);
        const shouldAttemptSync = Date.now() - lastSyncRunRef.current >= uploadIntervalMs;
        let newLog = undefined;
        const newlyUploadedIds: string[] = [];

        if (shouldAttemptSync) {
          lastSyncRunRef.current = Date.now();
          const finalDevices = [];
          for (const dev of updatedDevices) {
            const outcome = attemptDeviceBatchUpload(dev, settings, now);
            if (!outcome) {
              finalDevices.push(dev);
              continue;
            }
            newLog = outcome.logEntry;
            finalDevices.push(outcome.updatedDevice);
            if (outcome.succeeded && outcome.uploadedBatch.length > 0) {
              const ingested = await dataSource.ingestEvents(dev.id, outcome.uploadedBatch);
              ingested.accepted.forEach((ev) => newlyUploadedIds.push(ev.id));
            }
          }
          updatedDevices = finalDevices;
        }

        await dataSource.updateDevicesState(updatedDevices, newLog);
        queryClient.invalidateQueries({ queryKey: ['devices'] });

        if (newlyUploadedIds.length > 0) {
          queryClient.invalidateQueries({ queryKey: ['defects'] });
          markDefectsPulsing(newlyUploadedIds);
          addToast(
            'info',
            `Live feed: ${newlyUploadedIds.length} new road ${
              newlyUploadedIds.length === 1 ? 'defect' : 'defects'
            } synced from fleet.`
          );
        }
      } catch {
        // Simulator errors should never crash the UI
      }
    };

    const timer = window.setInterval(tick, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [session, dataSource, addToast, markDefectsPulsing]);

  const permissions = useMemo(() => getPermissions(session?.user.role), [session?.user.role]);

  const value = useMemo<AppContextValue>(
    () => ({
      dataSource,
      session,
      permissions,
      signIn,
      signOut,
      themePreference,
      isDark,
      setThemePreference,
      toggleTheme,
      toasts,
      addToast,
      dismissToast,
      pulsingDefectIds,
      markDefectsPulsing,
      importModalOpen,
      setImportModalOpen,
      scheduleModalOpen,
      setScheduleModalOpen,
    }),
    [
      dataSource,
      session,
      permissions,
      signIn,
      signOut,
      themePreference,
      isDark,
      setThemePreference,
      toggleTheme,
      toasts,
      addToast,
      dismissToast,
      pulsingDefectIds,
      markDefectsPulsing,
      importModalOpen,
      scheduleModalOpen,
    ]
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
};

export const AppDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <QueryClientProvider client={queryClient}>
    <InnerProvider>{children}</InnerProvider>
  </QueryClientProvider>
);

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppDataProvider');
  }
  return ctx;
}
