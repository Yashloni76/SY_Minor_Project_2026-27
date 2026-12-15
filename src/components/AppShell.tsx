import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bell,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  Cpu,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  Moon,
  Radar,
  Route as RouteIcon,
  Search,
  Settings,
  Sun,
  Upload,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  useDefects,
  useDevices,
  useGlobalFilters,
  useNotifications,
  useSettings,
} from '../hooks/useAppHooks';
import { useAppContext } from '../providers/AppDataProvider';
import {
  filterDefectsByGlobal,
  reviewedToday,
  reviewQueue,
} from '../selectors/roadsenseSelectors';
import type { DatePreset } from '../types/roadsense';
import { ASSETS } from '../utils/assets';
import { getSeverityBadgeClasses } from '../utils/badges';
import { formatDateRangeLabel, formatRelativeTime } from '../utils/dates';
import { exportDefectsCsv } from '../utils/importExport';
import { roleRestrictionTooltip } from '../utils/rbac';
import { ImportEventsModal } from './ImportEventsModal';
import { SafeImage } from './SafeImage';
import { ToastContainer } from './ToastContainer';

const DATE_PRESETS: ReadonlyArray<{ id: DatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 days' },
  { id: '14d', label: 'Last 14 days' },
  { id: '30d', label: 'Last 30 days' },
];

export const AppShell: React.FC = () => {
  const {
    session,
    permissions,
    signOut,
    isDark,
    toggleTheme,
    setImportModalOpen,
    setScheduleModalOpen,
    addToast,
  } = useAppContext();
  const { defects } = useDefects();
  const { devices } = useDevices();
  const { settings } = useSettings();
  const { notifications, unreadCount, markRead, markAllRead, dismiss } = useNotifications();
  const {
    filters,
    setPreset,
    setCustomRange,
    setSearchQuery,
    clearSearch,
    resetGlobalFilters,
    hasActiveCustomFilter,
  } = useGlobalFilters();

  const location = useLocation();
  const navigate = useNavigate();
  const params = useParams<{ id?: string }>();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState(filters.dateRange.from);
  const [customTo, setCustomTo] = useState(filters.dateRange.to);

  const headerControlsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCustomFrom(filters.dateRange.from);
    setCustomTo(filters.dateRange.to);
  }, [filters.dateRange.from, filters.dateRange.to]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDateMenuOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
        setMobileMenuOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (
        headerControlsRef.current &&
        !headerControlsRef.current.contains(e.target as Node)
      ) {
        setDateMenuOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const path = location.pathname;
  const searchSuffix = location.search;

  const isDetailRoute = path.startsWith('/defects/') && Boolean(params.id);
  const selectedDefect = useMemo(
    () => (params.id ? defects.find((d) => d.id === params.id) : undefined),
    [defects, params.id]
  );

  const reviewBadgeCount = useMemo(
    () => (settings ? reviewQueue(defects, settings).length : 0),
    [defects, settings]
  );

  const reviewProgress = useMemo(
    () => reviewedToday(defects, settings?.dailyReviewGoal ?? 20),
    [defects, settings?.dailyReviewGoal]
  );

  const onlineDevicesCount = useMemo(
    () => devices.filter((d) => d.online).length,
    [devices]
  );

  const latestSyncAt = useMemo(() => {
    if (devices.length === 0) return null;
    const maxMs = Math.max(...devices.map((d) => new Date(d.lastSyncAt).getTime()));
    return Number.isFinite(maxMs) ? new Date(maxMs).toISOString() : null;
  }, [devices]);

  const navItems = [
    {
      to: '/overview',
      label: 'Overview',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      to: '/map',
      label: 'Live Map',
      icon: <MapIcon className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      to: '/defects',
      label: 'Defects',
      icon: <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      to: '/review',
      label: 'Review Queue',
      icon: <CheckSquare className="w-4 h-4 shrink-0" aria-hidden="true" />,
      badge: reviewBadgeCount,
    },
    {
      to: '/trips',
      label: 'Trips',
      icon: <RouteIcon className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      to: '/devices',
      label: 'Devices',
      icon: <Cpu className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      to: '/reports',
      label: 'Reports',
      icon: <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      to: '/settings',
      label: 'Settings',
      icon: <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
  ];

  const showGlobalFiltersBar =
    path === '/overview' ||
    path === '/map' ||
    path === '/defects' ||
    path === '/reports' ||
    path === '/trips';

  const showSearchInput =
    path === '/overview' ||
    path === '/map' ||
    path === '/defects' ||
    path === '/reports' ||
    path === '/trips';

  const handleExportReportCsv = () => {
    const filtered = filterDefectsByGlobal(defects, filters);
    exportDefectsCsv(filtered, `roadsense-report-${filters.dateRange.from}-to-${filters.dateRange.to}.csv`);
    addToast('success', `Exported ${filtered.length} defects to CSV.`);
  };

  const userInitials = (session?.user.name || 'RS')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen flex bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar */}
      <aside
        id="sidebar"
        className={`${
          mobileMenuOpen ? 'flex fixed inset-y-0 left-0 z-40 w-60 shadow-xl' : 'hidden'
        } lg:flex lg:w-60 shrink-0 min-h-screen flex-col bg-light-surface-bright dark:bg-dark-surface border-r border-light-outline-variant dark:border-dark-outline-variant`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant">
          <NavLink
            to={`/overview${searchSuffix}`}
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5 text-left rounded"
          >
            <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-light-primary text-light-on-primary">
              <Radar className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="font-title text-[16px] font-semibold text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
              RoadSense
            </span>
          </NavLink>
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[12px] font-medium px-1.5 py-0.5 rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container">
              GIS
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="lg:hidden inline-flex items-center justify-center w-7 h-7 rounded text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 p-2 space-y-1">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={`${item.to}${searchSuffix}`}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) => {
                const active = isActive || (item.to === '/defects' && isDetailRoute);
                return `w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded font-label text-[14px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                }`;
              }}
            >
              <span className="flex items-center gap-3">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {typeof item.badge === 'number' && (
                <span
                  data-testid="review-queue-badge"
                  className="font-mono text-[12px] font-medium px-1.5 py-0.5 rounded-full bg-light-status-review-container dark:bg-dark-status-review-container text-light-on-status-review-container dark:text-dark-on-status-review-container tabular-nums"
                >
                  {item.badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-light-outline-variant dark:border-dark-outline-variant space-y-2">
          <button
            type="button"
            disabled={!permissions.canImportData}
            title={
              permissions.canImportData
                ? 'Import JSON or CSV road detections'
                : roleRestrictionTooltip('Engineer')
            }
            onClick={() => {
              setMobileMenuOpen(false);
              setImportModalOpen(true);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-[12px] font-medium hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Import events</span>
          </button>

          <div className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 space-y-1">
            <p className="font-label text-[12px] font-medium text-light-on-surface dark:text-dark-on-surface">
              Pune Municipal Corp (PMC/PCMC)
            </p>
            <p className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Pune & Chakan MIDC · {settings?.demoMode ? 'Demo Sim Active' : 'Edge Sync Ready'}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col overflow-x-hidden">
        {/* Top Bar */}
        <header
          data-app-topbar="true"
          className="h-16 bg-light-surface-bright dark:bg-dark-surface border-b border-light-outline-variant dark:border-dark-outline-variant px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-20"
        >
          {/* Left Header Zone */}
          <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface shrink-0"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>

            {showSearchInput && (
              <div className="relative flex-1 max-w-md">
                <label htmlFor="global-search-input" className="sr-only">
                  Search road name, defect ID, or damage type
                </label>
                <span className="absolute inset-y-0 left-3 flex items-center text-light-outline dark:text-dark-outline pointer-events-none">
                  <Search className="w-4 h-4" aria-hidden="true" />
                </span>
                <input
                  id="global-search-input"
                  type="search"
                  value={filters.q}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    path === '/map'
                      ? 'Filter road, defect ID, or damage type...'
                      : 'Search road, defect ID, or damage type (e.g. Chakan MIDC, D-10482)'
                  }
                  className="w-full pl-9 pr-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-[13px] focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                />
              </div>
            )}

            {isDetailRoute && (
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => navigate(`/map${searchSuffix}`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-[12px] font-medium hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  <span>Back to map</span>
                </button>
                <h1 className="font-mono text-[18px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                  {selectedDefect?.id || params.id}
                </h1>
                {selectedDefect && (
                  <span
                    className={`hidden sm:inline-flex px-2.5 py-0.5 rounded-full font-label text-[12px] font-medium whitespace-nowrap ${getSeverityBadgeClasses(
                      selectedDefect.severity
                    )}`}
                  >
                    {selectedDefect.severity} severity
                  </span>
                )}
              </div>
            )}

            {path === '/review' && (
              <h1 className="font-title text-[18px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                Verification queue
              </h1>
            )}
            {path === '/devices' && (
              <h1 className="font-title text-[18px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                Onboard edge devices &amp; sync
              </h1>
            )}
            {path === '/settings' && (
              <h1 className="font-title text-[18px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                System settings
              </h1>
            )}
          </div>

          {/* Right Header Zone */}
          <div ref={headerControlsRef} className="flex items-center gap-2 shrink-0">
            {path === '/review' && (
              <div className="hidden md:flex items-center gap-3 mr-2">
                <span className="font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap">
                  {reviewProgress.count} of {reviewProgress.goal} reviewed today
                </span>
                <div className="w-28 h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                  <div
                    className="h-full bg-accent-teal transition-all duration-200"
                    style={{ width: `${reviewProgress.pct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Report export and schedule actions live in ReportsView header */}

            {/* Real Global Date Range Picker */}
            {showGlobalFiltersBar && (
              <div className="relative">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={dateMenuOpen}
                  onClick={() => {
                    setDateMenuOpen((v) => !v);
                    setNotifOpen(false);
                    setProfileOpen(false);
                  }}
                  className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-bright dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-label text-[12px] font-medium hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container whitespace-nowrap"
                >
                  <Calendar
                    className="w-3.5 h-3.5 text-light-outline dark:text-dark-outline"
                    aria-hidden="true"
                  />
                  <span className="tabular-nums hidden sm:inline">
                    {formatDateRangeLabel(filters.dateRange)}
                  </span>
                </button>
                {dateMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-64 rounded-md bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant shadow-lg p-2 z-30 space-y-2">
                    <div className="space-y-0.5">
                      {DATE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setPreset(preset.id);
                            setDateMenuOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded text-left text-[13px] font-label flex items-center justify-between hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                        >
                          <span>{preset.label}</span>
                          {filters.dateRange.preset === preset.id && (
                            <Check className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" />
                          )}
                        </button>
                      ))}
                    </div>
                    <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2 space-y-2">
                      <p className="font-label text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Custom UTC range
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label htmlFor="custom-date-from" className="block text-[11px] mb-0.5">
                            Start
                          </label>
                          <input
                            id="custom-date-from"
                            type="date"
                            value={customFrom}
                            onChange={(e) => setCustomFrom(e.target.value)}
                            className="w-full px-1.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-[11px] font-mono"
                          />
                        </div>
                        <div>
                          <label htmlFor="custom-date-to" className="block text-[11px] mb-0.5">
                            End
                          </label>
                          <input
                            id="custom-date-to"
                            type="date"
                            value={customTo}
                            onChange={(e) => setCustomTo(e.target.value)}
                            className="w-full px-1.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-[11px] font-mono"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!customFrom || !customTo || customFrom > customTo}
                        onClick={() => {
                          setCustomRange(customFrom, customTo);
                          setDateMenuOpen(false);
                        }}
                        className="w-full py-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[12px] font-medium disabled:opacity-40"
                      >
                        Apply custom range
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Dynamic Fleet Sync Chip */}
            <button
              type="button"
              onClick={() => navigate(`/devices${searchSuffix}`)}
              className={`hidden xl:inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label text-[12px] font-medium whitespace-nowrap hover:opacity-90 ${
                onlineDevicesCount === devices.length && devices.length > 0
                  ? 'bg-light-status-repaired-container dark:bg-dark-status-repaired-container text-light-on-status-repaired-container dark:text-dark-on-status-repaired-container'
                  : 'bg-light-status-confirmed-container dark:bg-dark-status-confirmed-container text-light-on-status-confirmed-container dark:text-dark-on-status-confirmed-container'
              }`}
              title="View fleet sync status"
            >
              {onlineDevicesCount > 0 ? (
                <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span className="tabular-nums">
                {onlineDevicesCount}/{devices.length} online ·{' '}
                {latestSyncAt ? formatRelativeTime(latestSyncAt) : 'No sync'}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              className="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
            >
              {isDark ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            {/* Derived Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setDateMenuOpen(false);
                  setProfileOpen(false);
                }}
                aria-label={`Notifications (${unreadCount} unread)`}
                className="relative inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span
                    data-testid="notif-badge"
                    className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-severity-high-fill text-white font-mono text-[10px] font-bold inline-flex items-center justify-center tabular-nums"
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-1.5 w-80 rounded-md bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant shadow-lg z-30 overflow-hidden">
                  <div className="px-3 py-2.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2">
                    <span className="font-title text-[14px] font-semibold">Alerts</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        {unreadCount} unread
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markAllRead()}
                          className="font-label text-[11px] font-medium text-light-primary dark:text-dark-primary hover:underline"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="p-4 text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant text-center">
                      No active fleet alerts under your notification rules.
                    </p>
                  ) : (
                    <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant max-h-80 overflow-y-auto">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-3 flex items-start justify-between gap-2 transition-colors ${
                            n.read
                              ? 'opacity-70 hover:bg-light-surface-container-low/40 dark:hover:bg-dark-surface-container-low/40'
                              : 'bg-light-primary-container/15 dark:bg-dark-primary-container/15 hover:bg-light-primary-container/25'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              void markRead(n.id);
                              setNotifOpen(false);
                              navigate(`${n.targetPath}${searchSuffix}`);
                            }}
                            className="text-left flex-1 min-w-0"
                          >
                            <p className="text-[13px] font-medium text-light-on-surface dark:text-dark-on-surface flex items-center gap-1.5">
                              {!n.read && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-severity-high-fill shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="truncate">{n.title}</span>
                            </p>
                            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                              {n.subtitle} · {formatRelativeTime(n.timestamp)}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => void dismiss(n.id)}
                            aria-label={`Dismiss alert ${n.title}`}
                            className="p-1 text-light-outline hover:text-light-on-surface dark:hover:text-dark-on-surface"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative pl-1">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label="Account menu"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setDateMenuOpen(false);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded"
              >
                <SafeImage
                  src={ASSETS.engineerAvatar}
                  alt={session?.user.name || 'User'}
                  className="w-8 h-8 rounded-full object-cover border border-light-outline-variant dark:border-dark-outline-variant"
                  fallbackLabel={userInitials}
                />
                <span className="hidden xl:flex flex-col text-left leading-tight">
                  <span className="font-label text-[12px] font-medium text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                    {session?.user.name}
                  </span>
                  <span className="font-mono text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {session?.user.role}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-light-outline hidden sm:block" aria-hidden="true" />
              </button>
              {profileOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-56 rounded-md bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant shadow-lg py-1 z-30"
                >
                  <div className="px-3 py-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[13px] font-semibold truncate">{session?.user.name}</p>
                      <span className="px-1.5 py-0.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-mono text-[10px] font-medium">
                        {session?.user.role}
                      </span>
                    </div>
                    <p className="text-[12px] font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {session?.user.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      navigate(`/settings${searchSuffix}`);
                    }}
                    className="w-full px-3 py-2 text-left text-[13px] flex items-center gap-2 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                  >
                    <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>System settings</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      signOut();
                      navigate('/login');
                    }}
                    className="w-full px-3 py-2 text-left text-[13px] text-light-error dark:text-dark-error flex items-center gap-2 hover:bg-light-error-container/40 dark:hover:bg-dark-error-container/40"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active Global Filter Chips Strip */}
        {showGlobalFiltersBar && hasActiveCustomFilter && (
          <div className="px-4 lg:px-6 py-2 bg-light-surface-container-low/70 dark:bg-dark-surface-container-low/70 border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center gap-2 text-[12px] no-print">
            <span className="font-label font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Active filters:
            </span>
            {filters.dateRange.preset !== '14d' && (
              <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label font-medium">
                <span>Date: {formatDateRangeLabel(filters.dateRange)}</span>
                <button
                  type="button"
                  onClick={() => setPreset('14d')}
                  aria-label="Reset date range to 14 days"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}
            {filters.q.trim() && (
              <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label font-medium">
                <span>Search: &ldquo;{filters.q.trim()}&rdquo;</span>
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Clear search query"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={resetGlobalFilters}
              className="font-label text-light-primary dark:text-dark-primary hover:underline ml-1"
            >
              Clear all
            </button>
          </div>
        )}

        {/* Routed Page Content */}
        <Outlet />
      </div>

      <ImportEventsModal />
      <ToastContainer />
    </div>
  );
};
