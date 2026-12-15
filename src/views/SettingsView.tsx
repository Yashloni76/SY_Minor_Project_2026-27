import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Download,
  Map as MapIcon,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Sun,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { PageSkeleton } from '../components/LoadingSkeleton';
import { useAppContext } from '../providers/AppDataProvider';
import { useDefects, useSettings, useTeam } from '../hooks/useAppHooks';
import type {
  AppSettings,
  BasemapType,
  ThemePreference,
  UserRole,
} from '../types/roadsense';
import { roleRestrictionTooltip } from '../utils/rbac';
import { countSeverityChangesForThreshold } from '../utils/workflow';

type SettingsTab = 'detection' | 'map' | 'sync' | 'users' | 'notifications' | 'appearance';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const SettingsView: React.FC = () => {
  const { permissions, themePreference, setThemePreference } = useAppContext();
  const { defects } = useDefects();
  const {
    settings,
    isLoading,
    saveSettings,
    purgeOldDefects,
    resetDemoData,
    exportAllData,
    isSaving,
  } = useSettings();
  const { team, inviteUser, updateUserRole, removeUser } = useTeam();

  const [activeTab, setActiveTab] = useState<SettingsTab>('detection');
  const [draft, setDraft] = useState<AppSettings | null>(null);

  // User invite form
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('Engineer');
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Confirmation dialogs
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setDraft(settings);
    }
  }, [settings]);

  const isDirty = useMemo(() => {
    if (!settings || !draft) return false;
    return JSON.stringify(settings) !== JSON.stringify(draft);
  }, [settings, draft]);

  const severityPreviewCount = useMemo(() => {
    if (!draft) return 0;
    return countSeverityChangesForThreshold(defects, draft.highSeverityAreaM2);
  }, [defects, draft?.highSeverityAreaM2]);

  const adminCount = useMemo(() => team.filter((m) => m.role === 'Admin').length, [team]);

  const handleSave = async () => {
    if (!draft || !permissions.canManageSettings) return;
    await saveSettings(draft);
  };

  const handleDiscard = () => {
    if (settings) setDraft(settings);
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    if (!inviteName.trim()) {
      setInviteError('Full name is required.');
      return;
    }
    if (!EMAIL_REGEX.test(inviteEmail.trim())) {
      setInviteError('Please enter a valid municipal email address.');
      return;
    }
    try {
      await inviteUser({
        name: inviteName.trim(),
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setInviteName('');
      setInviteEmail('');
      setInviteRole('Engineer');
    } catch {
      // handled by mutation toast
    }
  };

  if (isLoading || !settings || !draft) {
    return <PageSkeleton cards={2} />;
  }

  const locked = !permissions.canManageSettings;

  const tabs: ReadonlyArray<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'detection', label: 'Detection', icon: <Sliders className="w-4 h-4" /> },
    { id: 'map', label: 'Map Defaults', icon: <MapIcon className="w-4 h-4" /> },
    { id: 'sync', label: 'Sync & Retention', icon: <RefreshCw className="w-4 h-4" /> },
    { id: 'users', label: 'Users & Roles', icon: <Users className="w-4 h-4" /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" /> },
    { id: 'appearance', label: 'Appearance & Data', icon: <Monitor className="w-4 h-4" /> },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1360px] mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-light-on-surface dark:text-dark-on-surface">
            System Settings
          </h1>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            Configure detection thresholds, map defaults, fleet sync policy, and municipal team access
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isDirty && (
            <button
              type="button"
              onClick={handleDiscard}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Discard
            </button>
          )}
          <button
            type="button"
            disabled={locked || !isDirty || isSaving}
            title={
              locked
                ? roleRestrictionTooltip('save system settings', 'Admin')
                : !isDirty
                ? 'No unsaved changes'
                : 'Save and apply settings across the workspace'
            }
            onClick={() => void handleSave()}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-light-primary text-light-on-primary hover:bg-light-primary-hover transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Unsaved Changes Banner */}
      {isDirty && (
        <div className="rounded-xl px-4 py-2.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            You have unsaved configuration changes. Click <strong>Save Changes</strong> to apply them.
          </span>
        </div>
      )}

      {/* Read-only notice for non-Admins */}
      {locked && (
        <div className="rounded-xl px-4 py-2.5 bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-2">
          <Shield className="w-4 h-4 shrink-0 text-light-primary dark:text-dark-primary" />
          System configuration and user management require an <strong>Admin</strong> role. You can still switch your local display theme under Appearance.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left Navigation Tabs */}
        <nav
          aria-label="Settings sections"
          className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-2 h-fit space-y-1"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Right Content Panel */}
        <div className="lg:col-span-3 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 space-y-6">
          {/* DETECTION TAB */}
          {activeTab === 'detection' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-base font-bold text-light-on-surface dark:text-dark-on-surface">
                  Detection &amp; Triage Thresholds
                </h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  Control how edge detections are deduplicated, prioritized, and routed to the review queue.
                </p>
              </div>

              {/* Minimum Confidence */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-min-conf"
                    className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface"
                  >
                    Minimum Confidence Threshold
                  </label>
                  <span className="font-mono text-xs font-bold text-light-primary dark:text-dark-primary tabular-nums">
                    {Math.round(draft.minConfidence * 100)}%
                  </span>
                </div>
                <input
                  id="setting-min-conf"
                  type="range"
                  min={0.5}
                  max={0.95}
                  step={0.05}
                  disabled={locked}
                  value={draft.minConfidence}
                  onChange={(e) =>
                    setDraft({ ...draft, minConfidence: Number(e.target.value) })
                  }
                  className="w-full accent-light-primary disabled:opacity-50"
                />
                <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Detections below this confidence automatically route into the Low-Confidence Review Queue.
                </p>
              </div>

              {/* High Severity Area Threshold with LIVE PREVIEW */}
              <div className="space-y-2 pt-3 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setting-area-threshold"
                    className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface"
                  >
                    High Severity Area Threshold (m²)
                  </label>
                  <span className="font-mono text-xs font-bold text-red-600 dark:text-red-400 tabular-nums">
                    ≥ {draft.highSeverityAreaM2.toFixed(2)} m²
                  </span>
                </div>
                <input
                  id="setting-area-threshold"
                  type="range"
                  min={0.1}
                  max={1.2}
                  step={0.05}
                  disabled={locked}
                  value={draft.highSeverityAreaM2}
                  onChange={(e) =>
                    setDraft({ ...draft, highSeverityAreaM2: Number(e.target.value) })
                  }
                  className="w-full accent-red-600 disabled:opacity-50"
                />
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-xs">
                  <span className="font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    Live preview: {severityPreviewCount} defect
                    {severityPreviewCount === 1 ? '' : 's'} would change severity
                  </span>
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    when saved
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                <div>
                  <label
                    htmlFor="setting-merge-radius"
                    className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1"
                  >
                    Spatial Deduplication Radius (meters)
                  </label>
                  <input
                    id="setting-merge-radius"
                    type="number"
                    min={0.5}
                    max={25}
                    step={0.5}
                    disabled={locked}
                    value={draft.mergeRadiusMeters}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        mergeRadiusMeters: Math.max(0.5, Number(e.target.value) || 2.5),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                  />
                  <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                    Used when importing files or merging repeated bus passes within 24 hours.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="setting-daily-goal"
                    className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1"
                  >
                    Daily Engineer Review Goal
                  </label>
                  <input
                    id="setting-daily-goal"
                    type="number"
                    min={5}
                    max={200}
                    disabled={locked}
                    value={draft.dailyReviewGoal}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        dailyReviewGoal: Math.max(1, Number(e.target.value) || 20),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                  />
                </div>
              </div>
            </div>
          )}

          {/* MAP DEFAULTS TAB */}
          {activeTab === 'map' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-bold text-light-on-surface dark:text-dark-on-surface">
                  GIS Map Defaults
                </h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  Applied across Overview preview, Live GIS Map, and inspection mini-maps.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                    Default Basemap
                  </label>
                  <select
                    disabled={locked}
                    value={draft.defaultBasemap}
                    onChange={(e) =>
                      setDraft({ ...draft, defaultBasemap: e.target.value as BasemapType })
                    }
                    className="w-full px-3 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                  >
                    <option value="Streets">OpenStreetMap Streets</option>
                    <option value="Satellite">Esri Satellite Imagery</option>
                    <option value="Light">CARTO Light</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                    Cluster Radius (px)
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={100}
                    disabled={locked}
                    value={draft.clusterRadiusPx}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        clusterRadiusPx: Math.min(100, Math.max(20, Number(e.target.value) || 48)),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                    Default Center Latitude
                  </label>
                  <input
                    type="number"
                    step={0.0001}
                    disabled={locked}
                    value={draft.mapCenterLat}
                    onChange={(e) =>
                      setDraft({ ...draft, mapCenterLat: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                    Default Center Longitude
                  </label>
                  <input
                    type="number"
                    step={0.0001}
                    disabled={locked}
                    value={draft.mapCenterLng}
                    onChange={(e) =>
                      setDraft({ ...draft, mapCenterLng: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                    Default Zoom Level ({draft.mapDefaultZoom})
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={18}
                    disabled={locked}
                    value={draft.mapDefaultZoom}
                    onChange={(e) =>
                      setDraft({ ...draft, mapDefaultZoom: Number(e.target.value) })
                    }
                    className="w-full accent-light-primary disabled:opacity-50"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={draft.autoCenterFleet}
                  onChange={(e) => setDraft({ ...draft, autoCenterFleet: e.target.checked })}
                  className="rounded border-light-outline"
                />
                <span className="text-light-on-surface dark:text-dark-on-surface">
                  Automatically center GIS viewport on active municipal bus fleet on load
                </span>
              </label>
            </div>
          )}

          {/* SYNC & RETENTION TAB */}
          {activeTab === 'sync' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-base font-bold text-light-on-surface dark:text-dark-on-surface">
                  Edge Sync &amp; Data Retention
                </h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  Sync interval and batch size directly govern the edge fleet uploader and Demo simulator.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                    Fleet Sync Interval
                  </label>
                  <select
                    disabled={locked}
                    value={draft.syncInterval}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        syncInterval: e.target.value as AppSettings['syncInterval'],
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                  >
                    <option value="Every 5 minutes">Every 5 minutes</option>
                    <option value="Every 15 minutes">Every 15 minutes</option>
                    <option value="Every 30 minutes">Every 30 minutes</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                    Upload Batch Size (events per sync)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={100}
                    disabled={locked}
                    value={draft.batchSize}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        batchSize: Math.min(100, Math.max(1, Number(e.target.value) || 15)),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={draft.wifiOnlyMediaUpload}
                  onChange={(e) =>
                    setDraft({ ...draft, wifiOnlyMediaUpload: e.target.checked })
                  }
                  className="rounded border-light-outline"
                />
                <span className="text-light-on-surface dark:text-dark-on-surface">
                  Restrict high-resolution frame uploads to depot Wi-Fi only
                </span>
              </label>

              {/* Retention Purge */}
              <div className="pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                      Retention Period (days)
                    </label>
                    <input
                      type="number"
                      min={7}
                      max={365}
                      disabled={locked}
                      value={draft.retentionDays}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          retentionDays: Math.min(365, Math.max(7, Number(e.target.value) || 90)),
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                    />
                  </div>

                  <div>
                    {!confirmPurge ? (
                      <button
                        type="button"
                        disabled={locked}
                        title={
                          locked
                            ? roleRestrictionTooltip('purge archived defects', 'Admin')
                            : `Remove records older than ${draft.retentionDays} days`
                        }
                        onClick={() => setConfirmPurge(true)}
                        className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                      >
                        Purge Records Older Than {draft.retentionDays} Days
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await purgeOldDefects(draft.retentionDays);
                            setConfirmPurge(false);
                          }}
                          className="px-3 py-2 rounded-lg text-xs font-semibold bg-red-600 text-white"
                        >
                          Confirm Purge
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmPurge(false)}
                          className="px-3 py-2 rounded-lg text-xs border border-light-outline-variant dark:border-dark-outline-variant"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* USERS & ROLES TAB */}
          {activeTab === 'users' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-base font-bold text-light-on-surface dark:text-dark-on-surface">
                  Team Members &amp; Role-Based Access
                </h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  Admin: full configuration &amp; user management · Engineer: triage, imports, sync · Viewer: read-only &amp; exports
                </p>
              </div>

              {/* Invite User Form */}
              <form
                onSubmit={handleInviteSubmit}
                className="p-4 rounded-xl bg-light-surface-container/60 dark:bg-dark-surface-container/60 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 space-y-3"
              >
                <div className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5" />
                  Invite Municipal Member
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    placeholder="Full name"
                    disabled={locked}
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    className="px-3 py-2 rounded-lg text-xs bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                  />
                  <input
                    type="email"
                    placeholder="name@roadsense.gov.in"
                    disabled={locked}
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="px-3 py-2 rounded-lg text-xs bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                  />
                  <select
                    disabled={locked}
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as UserRole)}
                    className="px-3 py-2 rounded-lg text-xs bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                  >
                    <option value="Admin">Admin</option>
                    <option value="Engineer">Engineer</option>
                    <option value="Viewer">Viewer</option>
                  </select>
                  <button
                    type="submit"
                    disabled={locked}
                    title={
                      locked ? roleRestrictionTooltip('invite users', 'Admin') : 'Invite user'
                    }
                    className="px-3 py-2 rounded-lg text-xs font-semibold bg-light-primary text-light-on-primary hover:bg-light-primary-hover disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Invite User
                  </button>
                </div>
                {inviteError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{inviteError}</p>
                )}
              </form>

              {/* Team Table */}
              <div className="overflow-x-auto border border-light-outline-variant dark:border-dark-outline-variant rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-light-surface-container/60 dark:bg-dark-surface-container/60 border-b border-light-outline-variant dark:border-dark-outline-variant text-[11px] uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      <th className="py-2.5 px-4 font-semibold">Name</th>
                      <th className="py-2.5 px-4 font-semibold">Email</th>
                      <th className="py-2.5 px-4 font-semibold">Role</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
                    {team.map((member) => {
                      const isLastAdmin = member.role === 'Admin' && adminCount <= 1;
                      return (
                        <tr key={member.id}>
                          <td className="py-2.5 px-4 font-semibold text-light-on-surface dark:text-dark-on-surface">
                            {member.name}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {member.email}
                          </td>
                          <td className="py-2.5 px-4">
                            <select
                              aria-label={`Role for ${member.name}`}
                              disabled={locked || isLastAdmin}
                              title={
                                isLastAdmin
                                  ? 'Cannot demote the last remaining Admin'
                                  : locked
                                  ? roleRestrictionTooltip('change user roles', 'Admin')
                                  : 'Change user role'
                              }
                              value={member.role}
                              onChange={(e) =>
                                void updateUserRole({
                                  id: member.id,
                                  role: e.target.value as UserRole,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
                            >
                              <option value="Admin">Admin</option>
                              <option value="Engineer">Engineer</option>
                              <option value="Viewer">Viewer</option>
                            </select>
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            {confirmRemoveId === member.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await removeUser(member.id);
                                    setConfirmRemoveId(null);
                                  }}
                                  className="px-2 py-1 rounded bg-red-600 text-white font-semibold"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveId(null)}
                                  className="px-2 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={locked || isLastAdmin}
                                title={
                                  isLastAdmin
                                    ? 'Cannot remove the last remaining Admin'
                                    : locked
                                    ? roleRestrictionTooltip('remove team members', 'Admin')
                                    : 'Remove member'
                                }
                                onClick={() => setConfirmRemoveId(member.id)}
                                className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-35 disabled:cursor-not-allowed"
                                aria-label={`Remove ${member.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* NOTIFICATIONS TAB */}
          {activeTab === 'notifications' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-light-on-surface dark:text-dark-on-surface">
                  Notification Preferences
                </h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  Control which live operational events surface in the top-bar alert bell.
                </p>
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-light-surface-container/60 dark:bg-dark-surface-container/60 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={draft.alertHighSeverity}
                  onChange={(e) =>
                    setDraft({ ...draft, alertHighSeverity: e.target.checked })
                  }
                  className="mt-0.5 rounded"
                />
                <div>
                  <div className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
                    High-Severity Road Defects
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Alert engineers when newly detected defects exceed the High Severity area threshold.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-light-surface-container/60 dark:bg-dark-surface-container/60 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={draft.alertDeviceOffline}
                  onChange={(e) =>
                    setDraft({ ...draft, alertDeviceOffline: e.target.checked })
                  }
                  className="mt-0.5 rounded"
                />
                <div>
                  <div className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Edge Unit Offline Alerts
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Trigger notifications whenever a bus-mounted Jetson device loses cellular connectivity.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-light-surface-container/60 dark:bg-dark-surface-container/60 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={draft.alertSyncFailed}
                  onChange={(e) =>
                    setDraft({ ...draft, alertSyncFailed: e.target.checked })
                  }
                  className="mt-0.5 rounded"
                />
                <div>
                  <div className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Failed Batch Sync Alerts
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Notify operators when a scheduled edge batch upload fails and enters retry backoff.
                  </div>
                </div>
              </label>
            </div>
          )}

          {/* APPEARANCE & DATA TAB */}
          {activeTab === 'appearance' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-base font-bold text-light-on-surface dark:text-dark-on-surface">
                  Display Theme &amp; Workspace Data
                </h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  Choose your interface theme or export / reset workspace storage.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {(
                  [
                    { id: 'light', label: 'Light', icon: <Sun className="w-4 h-4" /> },
                    { id: 'dark', label: 'Dark', icon: <Moon className="w-4 h-4" /> },
                    { id: 'system', label: 'System', icon: <Monitor className="w-4 h-4" /> },
                  ] as ReadonlyArray<{ id: ThemePreference; label: string; icon: React.ReactNode }>
                ).map((opt) => {
                  const selected = themePreference === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setThemePreference(opt.id);
                        setDraft({ ...draft, themePreference: opt.id });
                      }}
                      className={`p-3.5 rounded-xl border text-xs font-semibold flex flex-col items-center gap-2 transition-colors ${
                        selected
                          ? 'border-light-primary bg-light-primary-container/40 dark:bg-dark-primary-container/40 text-light-primary dark:text-dark-primary'
                          : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
                      }`}
                    >
                      {opt.icon}
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Workspace Backup &amp; Reset
                </h3>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void exportAllData()}
                    className="px-4 py-2 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export All Data (JSON)
                  </button>

                  {!confirmReset ? (
                    <button
                      type="button"
                      disabled={locked}
                      title={
                        locked
                          ? roleRestrictionTooltip('reset demo data', 'Admin')
                          : 'Restore default seed defects, devices, and settings'
                      }
                      onClick={() => setConfirmReset(true)}
                      className="px-4 py-2 rounded-lg text-xs font-semibold border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Demo Data
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await resetDemoData();
                          setConfirmReset(false);
                        }}
                        className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-red-600 text-white"
                      >
                        Confirm Full Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="px-3 py-2 rounded-lg text-xs border border-light-outline-variant dark:border-dark-outline-variant"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
