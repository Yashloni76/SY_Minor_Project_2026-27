import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Layers,
  Map as MapIcon,
  Radio,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Link, useNavigate } from 'react-router-dom';
import { PageSkeleton } from '../components/LoadingSkeleton';
import { RoadMap } from '../components/RoadMap';
import { SafeImage } from '../components/SafeImage';
import { useAppContext } from '../providers/AppDataProvider';
import {
  useDefects,
  useDevices,
  useGlobalFilters,
  useSettings,
} from '../hooks/useAppHooks';
import {
  countsByDay,
  countsByType,
  filterDefectsByGlobal,
  kpis,
  topRoads,
} from '../selectors/roadsenseSelectors';
import { getSeverityBadgeClasses, getStatusBadgeClasses } from '../utils/badges';
import { formatCompactTimestamp, formatRelativeTime } from '../utils/dates';
import { roleRestrictionTooltip } from '../utils/rbac';

export const OverviewView: React.FC = () => {
  const navigate = useNavigate();
  const { isDark, permissions, pulsingDefectIds } = useAppContext();
  const { filters } = useGlobalFilters();
  const { defects, isLoading: defectsLoading } = useDefects();
  const { devices, isLoading: devicesLoading } = useDevices();
  const { settings, isLoading: settingsLoading, toggleDemoMode } = useSettings();

  const filteredDefects = useMemo(
    () => filterDefectsByGlobal(defects, filters),
    [defects, filters]
  );

  const summary = useMemo(() => {
    if (!settings) return null;
    return kpis(defects, filters.dateRange, settings, devices);
  }, [defects, filters.dateRange, settings, devices]);

  const dailySeries = useMemo(
    () => countsByDay(filteredDefects, filters.dateRange),
    [filteredDefects, filters.dateRange]
  );

  const typeBreakdown = useMemo(
    () => countsByType(filteredDefects),
    [filteredDefects]
  );

  const topCorridors = useMemo(
    () => topRoads(filteredDefects, 4),
    [filteredDefects]
  );

  const recentDefects = useMemo(
    () =>
      [...filteredDefects]
        .sort((a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime())
        .slice(0, 5),
    [filteredDefects]
  );

  const onlineCount = useMemo(() => devices.filter((d) => d.online).length, [devices]);

  if (defectsLoading || devicesLoading || settingsLoading || !settings || !summary) {
    return <PageSkeleton cards={4} />;
  }

  const axisColor = isDark ? '#94A3B8' : '#64748B';
  const gridColor = isDark ? '#334155' : '#E2E8F0';
  const tooltipStyle = {
    backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
    borderColor: isDark ? '#334155' : '#E2E8F0',
    borderRadius: '8px',
    fontSize: '12px',
    color: isDark ? '#F1F5F9' : '#0F172A',
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 w-full max-w-[1600px] mx-auto min-w-0">
      {/* Fleet Sync Status Banner */}
      <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                onlineCount === devices.length
                  ? 'bg-emerald-500'
                  : onlineCount > 0
                  ? 'bg-amber-500'
                  : 'bg-red-500'
              }`}
            />
            <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
              {onlineCount} of {devices.length} edge units online
            </span>
          </div>
          <span className="text-light-outline-variant dark:text-dark-outline-variant">·</span>
          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            Last sync:{' '}
            <strong className="font-medium text-light-on-surface dark:text-dark-on-surface">
              {summary.lastSyncAt ? formatRelativeTime(summary.lastSyncAt) : 'No sync yet'}
            </strong>
          </span>
          <span className="text-light-outline-variant dark:text-dark-outline-variant">·</span>
          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Pending uploads:{' '}
            <strong className="font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {summary.totalPendingUploads}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!permissions.canControlDevices}
            title={
              permissions.canControlDevices
                ? 'Toggle simulated live edge bus detections and batch syncs'
                : roleRestrictionTooltip('toggle Demo mode', 'Engineer')
            }
            onClick={() => toggleDemoMode(!settings.demoMode)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${
              settings.demoMode
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
            }`}
          >
            <Radio className={`w-3.5 h-3.5 ${settings.demoMode ? 'animate-pulse' : ''}`} />
            {settings.demoMode ? 'Live Demo Active' : 'Start Live Demo'}
          </button>

          <Link
            to="/devices"
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-light-primary dark:text-dark-primary transition-colors flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Manage Sync
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Total Defects */}
        <button
          type="button"
          onClick={() => navigate('/defects')}
          className="text-left bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 hover:border-light-primary/50 dark:hover:border-dark-primary/50 transition-all group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Total Defects
            </span>
            <span className="p-2 rounded-lg bg-light-primary-container/60 dark:bg-dark-primary-container/40 text-light-primary dark:text-dark-primary">
              <Layers className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-3xl font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {filteredDefects.length}
            </span>
            {summary.totalDeltaPct !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                  summary.totalDeltaPct > 0
                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                }`}
              >
                {summary.totalDeltaPct >= 0 ? (
                  <TrendingUp className="w-3 h-3" />
                ) : (
                  <TrendingDown className="w-3 h-3" />
                )}
                {summary.totalDeltaPct > 0 ? '+' : ''}
                {summary.totalDeltaPct}%
              </span>
            )}
          </div>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-2 flex items-center justify-between">
            <span>Avg confidence {Math.round(summary.avgConfidence * 100)}%</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-light-primary dark:text-dark-primary" />
          </p>
        </button>

        {/* High Severity */}
        <button
          type="button"
          onClick={() => navigate('/defects?severity=High')}
          className="text-left bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 hover:border-red-500/50 transition-all group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
              High Severity
            </span>
            <span className="p-2 rounded-lg bg-light-severity-high-container dark:bg-dark-severity-high-container text-light-on-severity-high-container dark:text-dark-on-severity-high-container">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-3xl font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {filteredDefects.filter((d) => d.severity === 'High' && d.status !== 'Rejected').length}
            </span>
            {summary.highDeltaPct !== null && (
              <span
                className={`inline-flex items-center gap-0.5 text-xs font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                  summary.highDeltaPct > 0
                    ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {summary.highDeltaPct > 0 ? '+' : ''}
                {summary.highDeltaPct}%
              </span>
            )}
          </div>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-2 flex items-center justify-between">
            <span>Area ≥ {settings.highSeverityAreaM2.toFixed(2)} m² threshold</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-red-600" />
          </p>
        </button>

        {/* Detected Today */}
        <button
          type="button"
          onClick={() => navigate('/defects?preset=today')}
          className="text-left bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 hover:border-light-primary/50 dark:hover:border-dark-primary/50 transition-all group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Detected Today
            </span>
            <span className="p-2 rounded-lg bg-light-status-repaired-container dark:bg-dark-status-repaired-container text-light-on-status-repaired-container dark:text-dark-on-status-repaired-container">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-3xl font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {summary.detectedToday}
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {summary.repairRatePct}% repaired
            </span>
          </div>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-2 flex items-center justify-between">
            <span>UTC day detections across fleet</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-light-primary dark:text-dark-primary" />
          </p>
        </button>

        {/* Awaiting Review */}
        <button
          type="button"
          onClick={() => navigate('/review')}
          className="text-left bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 hover:border-amber-500/50 transition-all group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Awaiting Review
            </span>
            <span className="p-2 rounded-lg bg-light-status-review-container dark:bg-dark-status-review-container text-light-on-status-review-container dark:text-dark-on-status-review-container">
              <ClipboardCheck className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-3xl font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {summary.awaitingReview}
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 tabular-nums">
              &lt; {Math.round(settings.minConfidence * 100)}% or flagged
            </span>
          </div>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-2 flex items-center justify-between">
            <span>Open engineer triage queue</span>
            <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-amber-600" />
          </p>
        </button>
      </div>

      {/* Map Preview + Damage Type Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Live Leaflet Map Preview */}
        <div className="lg:col-span-2 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MapIcon className="w-4 h-4 text-light-primary dark:text-dark-primary" />
              <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                Spatial Distribution Preview
              </h2>
              <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                ({filteredDefects.length} plotted)
              </span>
            </div>
            <Link
              to="/map"
              className="text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline flex items-center gap-1"
            >
              Open Live GIS Map
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="h-[340px] w-full relative">
            <RoadMap
              defects={filteredDefects}
              liveDevices={devices}
              basemap={settings.defaultBasemap}
              center={[settings.mapCenterLat, settings.mapCenterLng]}
              zoom={settings.mapDefaultZoom}
              clusterRadiusPx={settings.clusterRadiusPx}
              pulsingDefectIds={pulsingDefectIds}
              onSelectDefect={(defect) => navigate(`/defects/${defect.id}`)}
              showScale={false}
            />
          </div>
        </div>

        {/* Damage Type Distribution (Recharts Donut) */}
        <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
              Damage Type Breakdown
            </h2>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Road surface defects in selected date window
            </p>
          </div>

          {filteredDefects.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-12">
              No defects match current filters.
            </div>
          ) : (
            <>
              <div className="h-[200px] w-full relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={typeBreakdown}
                      dataKey="count"
                      nameKey="type"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={82}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {typeBreakdown.map((entry) => (
                        <Cell key={entry.type} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value) => [`${value} defects`, 'Count']}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                    {filteredDefects.length}
                  </span>
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Events
                  </span>
                </div>
              </div>

              <div className="mt-3 space-y-2">
                {typeBreakdown.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => navigate(`/defects?type=${encodeURIComponent(item.type)}`)}
                    className="w-full flex items-center justify-between text-xs py-1 px-2 rounded-md hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                  >
                    <span className="flex items-center gap-2 text-light-on-surface dark:text-dark-on-surface">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.type}
                    </span>
                    <span className="font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                      {item.count}{' '}
                      <span className="font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        ({item.pct}%)
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Detection Trend Chart + Top Corridors */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Daily Detections Trend */}
        <div className="lg:col-span-2 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                Detections Over Time
              </h2>
              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Daily verified and queued road surface events
              </p>
            </div>
            <Link
              to="/reports"
              className="text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline"
            >
              Full Analytics
            </Link>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySeries} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="overviewTrendGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F4C81" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#0F4C81" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Area
                  type="monotone"
                  dataKey="count"
                  name="Total Defects"
                  stroke="#0F4C81"
                  strokeWidth={2.2}
                  fill="url(#overviewTrendGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="high"
                  name="High Severity"
                  stroke="#DC2626"
                  strokeWidth={1.8}
                  fill="none"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top 4 Affected Corridors */}
        <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                Top Affected Corridors
              </h2>
              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Ranked by open defect volume
              </p>
            </div>
          </div>

          {topCorridors.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              No road segments in range.
            </div>
          ) : (
            <div className="space-y-4 flex-1">
              {topCorridors.map((road) => {
                const maxTotal = Math.max(1, topCorridors[0].defects);
                const highW = (road.high / maxTotal) * 100;
                const medW = (road.medium / maxTotal) * 100;
                const lowW = (road.low / maxTotal) * 100;
                return (
                  <button
                    key={road.road}
                    type="button"
                    onClick={() => navigate(`/defects?q=${encodeURIComponent(road.road)}`)}
                    className="w-full text-left group"
                  >
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-medium text-light-on-surface dark:text-dark-on-surface group-hover:text-light-primary dark:group-hover:text-dark-primary truncate pr-2">
                        {road.road}
                      </span>
                      <span className="font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums shrink-0">
                        {road.defects} · Score {road.priorityScore}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden flex">
                      {highW > 0 && (
                        <div className="bg-severity-high-fill h-full" style={{ width: `${highW}%` }} />
                      )}
                      {medW > 0 && (
                        <div className="bg-severity-medium-fill h-full" style={{ width: `${medW}%` }} />
                      )}
                      {lowW > 0 && (
                        <div className="bg-severity-low-fill h-full" style={{ width: `${lowW}%` }} />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-4 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-4 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-severity-high-fill" /> High
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-severity-medium-fill" /> Medium
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-severity-low-fill" /> Low
            </span>
          </div>
        </div>
      </div>

      {/* Recent Detections Table */}
      <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
          <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
            Latest Detections
          </h2>
          <Link
            to="/defects"
            className="text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline flex items-center gap-1"
          >
            View All Defects
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container/60 dark:bg-dark-surface-container/60 border-b border-light-outline-variant dark:border-dark-outline-variant text-[11px] uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <th className="py-2.5 px-4 font-semibold">Defect</th>
                <th className="py-2.5 px-4 font-semibold">Type</th>
                <th className="py-2.5 px-4 font-semibold">Severity</th>
                <th className="py-2.5 px-4 font-semibold">Road Corridor</th>
                <th className="py-2.5 px-4 font-semibold">Confidence</th>
                <th className="py-2.5 px-4 font-semibold">Detected</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 text-sm">
              {recentDefects.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 text-center text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    No recent defects in this filter window.
                  </td>
                </tr>
              ) : (
                recentDefects.map((defect) => (
                  <tr
                    key={defect.id}
                    onClick={() => navigate(`/defects/${defect.id}`)}
                    className="hover:bg-light-surface-container/50 dark:hover:bg-dark-surface-container/50 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-3">
                        <SafeImage
                          src={defect.imageUrl}
                          alt={`${defect.damageType} on ${defect.roadName}`}
                          className="w-11 h-8 rounded object-cover border border-light-outline-variant dark:border-dark-outline-variant shrink-0"
                        />
                        <span className="font-mono text-xs font-semibold text-light-primary dark:text-dark-primary">
                          {defect.id}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-medium text-light-on-surface dark:text-dark-on-surface">
                      {defect.damageType}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${getSeverityBadgeClasses(
                          defect.severity
                        )}`}
                      >
                        {defect.severity}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {defect.roadName}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-light-on-surface dark:text-dark-on-surface tabular-nums">
                      {Math.round(defect.confidence * 100)}%
                    </td>
                    <td className="py-2.5 px-4 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {formatCompactTimestamp(defect.detectedAt)}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${getStatusBadgeClasses(
                          defect.status
                        )}`}
                      >
                        {defect.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
