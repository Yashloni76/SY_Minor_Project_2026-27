import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarClock,
  Download,
  Info,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useNavigate } from 'react-router-dom';
import { PageSkeleton } from '../components/LoadingSkeleton';
import { useAppContext } from '../providers/AppDataProvider';
import {
  useDefects,
  useDevices,
  useGlobalFilters,
  useSchedules,
  useSettings,
} from '../hooks/useAppHooks';
import {
  countsByDay,
  countsByType,
  filterDefectsByGlobal,
  kpis,
  priorityRanking,
  topRoads,
} from '../selectors/roadsenseSelectors';
import { formatDateRangeLabel, formatTimestamp } from '../utils/dates';
import { exportDefectsCsv } from '../utils/importExport';
import { roleRestrictionTooltip } from '../utils/rbac';

type PrioritySortField = 'road' | 'defects' | 'high' | 'repeatDetections' | 'priorityScore';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ReportsView: React.FC = () => {
  const navigate = useNavigate();
  const { isDark, permissions, addToast, scheduleModalOpen, setScheduleModalOpen } = useAppContext();
  const { filters } = useGlobalFilters();
  const { defects, isLoading: defectsLoading } = useDefects();
  const { devices } = useDevices();
  const { settings } = useSettings();
  const { schedules, addSchedule, deleteSchedule } = useSchedules();

  const [sortField, setSortField] = useState<PrioritySortField>('priorityScore');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Schedule modal form state
  const [frequency, setFrequency] = useState<'Daily' | 'Weekly' | 'Monthly'>('Weekly');
  const [dayOfPeriod, setDayOfPeriod] = useState('Monday');
  const [recipientsRaw, setRecipientsRaw] = useState('roads-dept@roadsense.gov.in');
  const [format, setFormat] = useState<'PDF' | 'CSV' | 'Both'>('PDF');
  const [formError, setFormError] = useState<string | null>(null);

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

  const typeData = useMemo(() => countsByType(filteredDefects), [filteredDefects]);
  const roadStackData = useMemo(() => topRoads(filteredDefects, 8), [filteredDefects]);
  const rankedRoads = useMemo(() => priorityRanking(filteredDefects), [filteredDefects]);
  const top10Priority = useMemo(() => rankedRoads.slice(0, 10), [rankedRoads]);

  const sortedPriorityRows = useMemo(() => {
    const arr = [...rankedRoads];
    arr.sort((a, b) => {
      const cmp =
        sortField === 'road'
          ? a.road.localeCompare(b.road)
          : a[sortField] - b[sortField];
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [rankedRoads, sortField, sortDir]);

  const toggleSort = (field: PrioritySortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'road' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (field: PrioritySortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3.5 h-3.5 opacity-40" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" />
    );
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const recipients = recipientsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (recipients.length === 0) {
      setFormError('Enter at least one recipient email address.');
      return;
    }
    const invalid = recipients.find((email) => !EMAIL_REGEX.test(email));
    if (invalid) {
      setFormError(`Invalid email address: "${invalid}"`);
      return;
    }

    await addSchedule({
      frequency,
      dayOfWeekOrMonth: frequency === 'Daily' ? 'Every day' : dayOfPeriod,
      recipients,
      format,
    });
    setScheduleModalOpen(false);
  };

  if (defectsLoading || !settings || !summary) {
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
    <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-light-on-surface dark:text-dark-on-surface">
            Municipal Inspection Reports
          </h1>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            Reporting Window: <strong>{formatDateRangeLabel(filters.dateRange)}</strong> ·{' '}
            {filteredDefects.length} road surface defects analyzed
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            disabled={!permissions.canScheduleReports}
            title={
              permissions.canScheduleReports
                ? 'Configure a recurring municipal report schedule'
                : roleRestrictionTooltip('schedule reports', 'Engineer')
            }
            onClick={() => setScheduleModalOpen(true)}
            className="px-3 py-2 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            Schedule Report
          </button>

          <button
            type="button"
            onClick={() => {
              exportDefectsCsv(filteredDefects, `roadsense-report-${filters.dateRange.to}.csv`);
              addToast('success', `Exported ${filteredDefects.length} report rows as CSV.`);
            }}
            className="px-3 py-2 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-2 rounded-lg text-xs font-semibold bg-light-primary text-light-on-primary hover:bg-light-primary-hover flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Period Comparison KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-4">
          <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Period Detections
          </div>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {filteredDefects.length}
            </span>
            {summary.totalDeltaPct !== null && (
              <span className="text-xs font-semibold text-light-primary dark:text-dark-primary tabular-nums">
                {summary.totalDeltaPct > 0 ? '+' : ''}
                {summary.totalDeltaPct}% vs prev
              </span>
            )}
          </div>
        </div>

        <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-4">
          <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            High-Severity Open
          </div>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-bold text-red-600 dark:text-red-400 tabular-nums">
              {filteredDefects.filter((d) => d.severity === 'High' && d.status !== 'Rejected').length}
            </span>
            {summary.highDeltaPct !== null && (
              <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                {summary.highDeltaPct > 0 ? '+' : ''}
                {summary.highDeltaPct}% vs prev
              </span>
            )}
          </div>
        </div>

        <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-4">
          <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Repair Completion Rate
          </div>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {summary.repairRatePct}%
            </span>
            {summary.repairRateDeltaPts !== null && (
              <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                {summary.repairRateDeltaPts > 0 ? '+' : ''}
                {summary.repairRateDeltaPts} pts
              </span>
            )}
          </div>
        </div>

        <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-4">
          <div className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Corridors Impacted
          </div>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {rankedRoads.length}
            </span>
            <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              Avg conf {Math.round(summary.avgConfidence * 100)}%
            </span>
          </div>
        </div>
      </div>

      {/* Charts Grid Row 1: Trend Line + Damage Type Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5">
          <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface mb-4">
            Defects Over Time
          </h2>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailySeries} margin={{ top: 5, right: 16, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="count"
                  name="Total"
                  stroke="#0F4C81"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="high"
                  name="High"
                  stroke="#DC2626"
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="medium"
                  name="Medium"
                  stroke="#F97316"
                  strokeWidth={1.8}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5">
          <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface mb-4">
            Distribution by Damage Type
          </h2>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={typeData}
                  dataKey="count"
                  nameKey="type"
                  cx="50%"
                  cy="45%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={2}
                  stroke="none"
                >
                  {typeData.map((entry) => (
                    <Cell key={entry.type} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Grid Row 2: Severity by Road Stacked Bar + Top-10 Worst Roads */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5">
          <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface mb-4">
            Severity Breakdown by Road
          </h2>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={roadStackData}
                margin={{ top: 5, right: 12, left: -18, bottom: 28 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="road"
                  tick={{ fill: axisColor, fontSize: 10 }}
                  angle={-20}
                  textAnchor="end"
                  interval={0}
                />
                <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 11 }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="high" name="High" stackId="sev" fill="#DC2626" />
                <Bar dataKey="medium" name="Medium" stackId="sev" fill="#F97316" />
                <Bar dataKey="low" name="Low" stackId="sev" fill="#FACC15" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5">
          <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface mb-4">
            Top 10 Worst Corridors (Repair Priority Index)
          </h2>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={top10Priority}
                layout="vertical"
                margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={{ fill: axisColor, fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="road"
                  width={120}
                  tick={{ fill: axisColor, fontSize: 10 }}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar
                  dataKey="priorityScore"
                  name="Priority Score"
                  fill="#0F4C81"
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Repair Priority Ranking Table */}
      <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
              Repair Priority Ranking
            </h2>
            <span
              className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-help"
              title="Formula: score = 100 × normalised(sum(severityWeight × confidence) + 0.5 × repeatDetections), where severityWeight is High=3, Medium=2, Low=1."
            >
              <Info className="w-3 h-3" />
              Score Formula
            </span>
          </div>
          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono">
            100 × norm(Σ(w·conf) + 0.5·repeats)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container/60 dark:bg-dark-surface-container/60 border-b border-light-outline-variant dark:border-dark-outline-variant text-[11px] uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <th className="py-2.5 px-4 font-semibold">#</th>
                <th
                  className="py-2.5 px-4 font-semibold"
                  aria-sort={sortField === 'road' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('road')}
                    className="inline-flex items-center gap-1"
                  >
                    Road Corridor {renderSortIcon('road')}
                  </button>
                </th>
                <th
                  className="py-2.5 px-4 font-semibold"
                  aria-sort={sortField === 'defects' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('defects')}
                    className="inline-flex items-center gap-1"
                  >
                    Open Defects {renderSortIcon('defects')}
                  </button>
                </th>
                <th
                  className="py-2.5 px-4 font-semibold"
                  aria-sort={sortField === 'high' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('high')}
                    className="inline-flex items-center gap-1"
                  >
                    High Severity {renderSortIcon('high')}
                  </button>
                </th>
                <th
                  className="py-2.5 px-4 font-semibold"
                  aria-sort={
                    sortField === 'repeatDetections'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('repeatDetections')}
                    className="inline-flex items-center gap-1"
                  >
                    Repeat Sightings {renderSortIcon('repeatDetections')}
                  </button>
                </th>
                <th
                  className="py-2.5 px-4 font-semibold"
                  aria-sort={
                    sortField === 'priorityScore'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort('priorityScore')}
                    className="inline-flex items-center gap-1"
                  >
                    Priority Score {renderSortIcon('priorityScore')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 text-sm">
              {sortedPriorityRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 text-center text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    No road defects in selected reporting window.
                  </td>
                </tr>
              ) : (
                sortedPriorityRows.map((row, idx) => (
                  <tr
                    key={row.road}
                    onClick={() => navigate(`/defects?q=${encodeURIComponent(row.road)}`)}
                    className="hover:bg-light-surface-container/50 dark:hover:bg-dark-surface-container/50 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-light-on-surface dark:text-dark-on-surface">
                      {row.road}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums">{row.defects}</td>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-red-600 dark:text-red-400 font-semibold">
                      {row.high}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums">
                      {row.repeatDetections}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-24 h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                          <div
                            className="h-full bg-light-primary dark:bg-dark-primary"
                            style={{ width: `${row.priorityScore}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-bold tabular-nums text-light-on-surface dark:text-dark-on-surface">
                          {row.priorityScore.toFixed(1)}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Upcoming Scheduled Reports */}
      <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
              Scheduled Municipal Reports ({schedules.length})
            </h2>
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">
              Simulated: email delivery needs a backend
            </p>
          </div>
          <button
            type="button"
            disabled={!permissions.canScheduleReports}
            onClick={() => setScheduleModalOpen(true)}
            className="text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline disabled:opacity-50"
          >
            + New Schedule
          </button>
        </div>

        {schedules.length === 0 ? (
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant py-3">
            No report schedules configured yet. Click "Schedule Report" to add a recurring export.
          </p>
        ) : (
          <div className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
            {schedules.map((sched) => (
              <div
                key={sched.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                    {sched.frequency} ({sched.dayOfWeekOrMonth}) · {sched.format}
                  </div>
                  <div className="text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                    Recipients: {sched.recipients.join(', ')} · Next run:{' '}
                    <span className="font-mono">{formatTimestamp(sched.nextRunAt)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!permissions.canScheduleReports}
                  title={
                    permissions.canScheduleReports
                      ? 'Delete schedule'
                      : roleRestrictionTooltip('delete report schedules', 'Engineer')
                  }
                  onClick={() => void deleteSchedule(sched.id)}
                  className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40"
                  aria-label="Delete scheduled report"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Schedule Report Modal */}
      {scheduleModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-modal-title"
        >
          <div className="w-full max-w-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
              <h2
                id="schedule-modal-title"
                className="text-base font-bold text-light-on-surface dark:text-dark-on-surface"
              >
                Schedule Recurring Report
              </h2>
              <button
                type="button"
                onClick={() => setScheduleModalOpen(false)}
                aria-label="Close modal"
                className="p-1 rounded-lg hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSchedule} className="p-5 space-y-4">
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs">
                Simulated: email delivery needs a backend. Schedules are saved locally and displayed in your Upcoming Reports list.
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                    Frequency
                  </label>
                  <select
                    value={frequency}
                    onChange={(e) => {
                      const val = e.target.value as 'Daily' | 'Weekly' | 'Monthly';
                      setFrequency(val);
                      if (val === 'Weekly') setDayOfPeriod('Monday');
                      if (val === 'Monthly') setDayOfPeriod('1st of month');
                    }}
                    className="w-full px-3 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
                  >
                    <option value="Daily">Daily</option>
                    <option value="Weekly">Weekly</option>
                    <option value="Monthly">Monthly</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                    Format
                  </label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as 'PDF' | 'CSV' | 'Both')}
                    className="w-full px-3 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
                  >
                    <option value="PDF">PDF</option>
                    <option value="CSV">CSV</option>
                    <option value="Both">Both (PDF + CSV)</option>
                  </select>
                </div>
              </div>

              {frequency !== 'Daily' && (
                <div>
                  <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                    Delivery Day
                  </label>
                  <input
                    type="text"
                    value={dayOfPeriod}
                    onChange={(e) => setDayOfPeriod(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface mb-1">
                  Recipient Emails (comma-separated)
                </label>
                <input
                  type="text"
                  value={recipientsRaw}
                  onChange={(e) => setRecipientsRaw(e.target.value)}
                  placeholder="engineer@city.gov, roads@city.gov"
                  className="w-full px-3 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
                />
              </div>

              {formError && <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setScheduleModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-light-primary text-light-on-primary hover:bg-light-primary-hover"
                >
                  Save Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
