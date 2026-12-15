import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns,
  Download,
  ExternalLink,
  Filter,
  MapPin,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageSkeleton } from '../components/LoadingSkeleton';
import { SafeImage } from '../components/SafeImage';
import { useAppContext } from '../providers/AppDataProvider';
import { useDefects, useGlobalFilters, useSettings } from '../hooks/useAppHooks';
import { filterDefectsByGlobal } from '../selectors/roadsenseSelectors';
import type {
  DamageType,
  DefectRecord,
  DefectStatus,
  Severity,
} from '../types/roadsense';
import { getSeverityBadgeClasses, getStatusBadgeClasses } from '../utils/badges';
import { formatCompactTimestamp } from '../utils/dates';
import { exportDefectsCsv, exportDefectsJson } from '../utils/importExport';
import { roleRestrictionTooltip } from '../utils/rbac';
import { getAllowedNextStatuses } from '../utils/workflow';

type SortField =
  | 'id'
  | 'damageType'
  | 'severity'
  | 'confidence'
  | 'roadName'
  | 'busId'
  | 'detectedAt'
  | 'status';

type ColumnKey =
  | 'thumb'
  | 'id'
  | 'damageType'
  | 'severity'
  | 'confidence'
  | 'roadName'
  | 'busId'
  | 'detectedAt'
  | 'status'
  | 'actions';

const COLUMN_STORAGE_KEY = 'roadsense_defects_columns_v2';

const DEFAULT_COLUMNS: Record<ColumnKey, boolean> = {
  thumb: true,
  id: true,
  damageType: true,
  severity: true,
  confidence: true,
  roadName: true,
  busId: true,
  detectedAt: true,
  status: true,
  actions: true,
};

const COLUMN_LABELS: Record<ColumnKey, string> = {
  thumb: 'Frame',
  id: 'Defect ID',
  damageType: 'Damage Type',
  severity: 'Severity',
  confidence: 'Confidence',
  roadName: 'Road Name',
  busId: 'Bus Unit',
  detectedAt: 'Detected At',
  status: 'Status',
  actions: 'Actions',
};

const SEVERITY_ORDER: Record<Severity, number> = { High: 3, Medium: 2, Low: 1 };

function loadVisibleColumns(): Record<ColumnKey, boolean> {
  try {
    const raw = window.localStorage.getItem(COLUMN_STORAGE_KEY);
    if (!raw) return DEFAULT_COLUMNS;
    const parsed = JSON.parse(raw) as Partial<Record<ColumnKey, boolean>>;
    return { ...DEFAULT_COLUMNS, ...parsed, id: true, actions: true };
  } catch {
    return DEFAULT_COLUMNS;
  }
}

export const DefectsView: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { permissions, setImportModalOpen, addToast } = useAppContext();
  const { filters } = useGlobalFilters();
  const { defects, isLoading, updateDefect, bulkUpdateDefects } = useDefects();
  const { settings } = useSettings();

  const [typeFilter, setTypeFilter] = useState<string>(searchParams.get('type') || 'All');
  const [severityFilter, setSeverityFilter] = useState<string>(
    searchParams.get('severity') || 'All'
  );
  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') || 'All');
  const [busFilter, setBusFilter] = useState<string>(searchParams.get('bus') || 'All');
  const [minConfidence, setMinConfidence] = useState<number>(0);
  const [confInitialized, setConfInitialized] = useState(false);

  const [sortField, setSortField] = useState<SortField>('detectedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<10 | 25 | 50>(10);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [columnMenuOpen, setColumnMenuOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState<Record<ColumnKey, boolean>>(() =>
    loadVisibleColumns()
  );

  // Sync URL query params into local filters when navigated from Overview/Map
  useEffect(() => {
    const sev = searchParams.get('severity');
    const typ = searchParams.get('type');
    const st = searchParams.get('status');
    const bus = searchParams.get('bus');
    if (sev) setSeverityFilter(sev);
    if (typ) setTypeFilter(typ);
    if (st) setStatusFilter(st);
    if (bus) setBusFilter(bus);
  }, [searchParams]);

  // Initialize confidence slider from Settings.minConfidence once loaded (starts at 0 or settings if user wants)
  useEffect(() => {
    if (settings && !confInitialized) {
      // Allow viewing all by default unless user drags slider, or show threshold hint
      setMinConfidence(0);
      setConfInitialized(true);
    }
  }, [settings, confInitialized]);

  const toggleColumn = (key: ColumnKey) => {
    if (key === 'id' || key === 'actions') return;
    setVisibleCols((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(COLUMN_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const uniqueBuses = useMemo(
    () => Array.from(new Set(defects.map((d) => d.busId))).sort(),
    [defects]
  );

  const globallyFiltered = useMemo(
    () => filterDefectsByGlobal(defects, filters),
    [defects, filters]
  );

  const filteredDefects = useMemo(() => {
    return globallyFiltered.filter((d) => {
      if (typeFilter !== 'All' && d.damageType !== typeFilter) return false;
      if (severityFilter !== 'All' && d.severity !== severityFilter) return false;
      if (statusFilter !== 'All' && d.status !== statusFilter) return false;
      if (busFilter !== 'All' && d.busId !== busFilter) return false;
      if (d.confidence < minConfidence) return false;
      return true;
    });
  }, [globallyFiltered, typeFilter, severityFilter, statusFilter, busFilter, minConfidence]);

  const sortedDefects = useMemo(() => {
    const arr = [...filteredDefects];
    arr.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'id':
          cmp = a.id.localeCompare(b.id);
          break;
        case 'damageType':
          cmp = a.damageType.localeCompare(b.damageType);
          break;
        case 'severity':
          cmp = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
          break;
        case 'confidence':
          cmp = a.confidence - b.confidence;
          break;
        case 'roadName':
          cmp = a.roadName.localeCompare(b.roadName);
          break;
        case 'busId':
          cmp = a.busId.localeCompare(b.busId);
          break;
        case 'detectedAt':
          cmp = new Date(a.detectedAt).getTime() - new Date(b.detectedAt).getTime();
          break;
        case 'status':
          cmp = a.status.localeCompare(b.status);
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [filteredDefects, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedDefects.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedDefects.slice(start, start + pageSize);
  }, [sortedDefects, safePage, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [typeFilter, severityFilter, statusFilter, busFilter, minConfidence, pageSize, filters]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'detectedAt' || field === 'confidence' ? 'desc' : 'asc');
    }
  };

  const getAriaSort = (field: SortField): 'ascending' | 'descending' | 'none' => {
    if (sortField !== field) return 'none';
    return sortDir === 'asc' ? 'ascending' : 'descending';
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 opacity-40" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" />
    );
  };

  const allOnPageSelected =
    pageItems.length > 0 && pageItems.every((d) => selectedIds.includes(d.id));
  const allFilteredSelected =
    sortedDefects.length > 0 && sortedDefects.every((d) => selectedIds.includes(d.id));

  const toggleSelectPage = () => {
    if (allOnPageSelected) {
      const pageSet = new Set(pageItems.map((d) => d.id));
      setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageItems.map((d) => d.id)])));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedRecords = useMemo(
    () => defects.filter((d) => selectedIds.includes(d.id)),
    [defects, selectedIds]
  );

  const handleBulkStatus = async (status: DefectStatus) => {
    if (selectedIds.length === 0) return;
    await bulkUpdateDefects({ ids: selectedIds, status });
    setSelectedIds([]);
  };

  const resetTableFilters = () => {
    setTypeFilter('All');
    setSeverityFilter('All');
    setStatusFilter('All');
    setBusFilter('All');
    setMinConfidence(0);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('type');
      next.delete('severity');
      next.delete('status');
      next.delete('bus');
      return next;
    });
  };

  const hasLocalFilters =
    typeFilter !== 'All' ||
    severityFilter !== 'All' ||
    statusFilter !== 'All' ||
    busFilter !== 'All' ||
    minConfidence > 0;

  if (isLoading) {
    return (
      <div className="p-6 max-w-[1600px] mx-auto">
        <PageSkeleton cards={2} />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1600px] mx-auto">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-light-on-surface dark:text-dark-on-surface">
            Road Defects Registry
          </h1>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 tabular-nums">
            Showing {sortedDefects.length} of {defects.length} total road surface records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!permissions.canImportData}
            title={
              permissions.canImportData
                ? 'Import road defect detections from JSON or CSV'
                : roleRestrictionTooltip('import detection files', 'Engineer')
            }
            onClick={() => setImportModalOpen(true)}
            className="px-3 py-2 rounded-lg text-xs font-semibold bg-light-primary text-light-on-primary hover:bg-light-primary-hover transition-colors flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Events
          </button>

          <button
            type="button"
            onClick={() => {
              exportDefectsCsv(sortedDefects, 'roadsense-defects-filtered.csv');
              addToast('success', `Exported ${sortedDefects.length} defects to CSV.`);
            }}
            className="px-3 py-2 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          {/* Column Visibility Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setColumnMenuOpen((o) => !o)}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors flex items-center gap-1.5"
            >
              <Columns className="w-3.5 h-3.5" />
              Columns
            </button>

            {columnMenuOpen && (
              <div className="absolute right-0 mt-2 w-48 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-lg z-30 p-2 space-y-1">
                <div className="flex items-center justify-between px-2 py-1 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 mb-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Visible Columns
                  </span>
                  <button
                    type="button"
                    onClick={() => setColumnMenuOpen(false)}
                    aria-label="Close column menu"
                    className="text-light-on-surface-variant hover:text-light-on-surface"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {(Object.keys(COLUMN_LABELS) as ColumnKey[]).map((key) => {
                  const locked = key === 'id' || key === 'actions';
                  return (
                    <label
                      key={key}
                      className={`flex items-center gap-2 px-2 py-1 rounded text-xs ${
                        locked
                          ? 'opacity-50 cursor-not-allowed'
                          : 'cursor-pointer hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={visibleCols[key]}
                        disabled={locked}
                        onChange={() => toggleColumn(key)}
                        className="rounded border-light-outline"
                      />
                      <span className="text-light-on-surface dark:text-dark-on-surface">
                        {COLUMN_LABELS[key]}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
              Damage Type
            </label>
            <select
              aria-label="Filter by damage type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="All">All Types</option>
              <option value="Pothole">Pothole</option>
              <option value="Longitudinal crack">Longitudinal crack</option>
              <option value="Transverse crack">Transverse crack</option>
              <option value="Alligator crack">Alligator crack</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
              Severity
            </label>
            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="All">All Severities</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
              Workflow Status
            </label>
            <select
              aria-label="Filter by workflow status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="All">All Statuses</option>
              <option value="New">New</option>
              <option value="Under review">Under review</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Repaired">Repaired</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
              Bus Unit
            </label>
            <select
              aria-label="Filter by bus unit"
              value={busFilter}
              onChange={(e) => setBusFilter(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="All">All Buses</option>
              {uniqueBuses.map((bus) => (
                <option key={bus} value={bus}>
                  {bus}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="defects-conf-slider"
                className="text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                Min Confidence
              </label>
              <span className="text-xs font-mono font-semibold text-light-primary dark:text-dark-primary tabular-nums">
                {Math.round(minConfidence * 100)}%
              </span>
            </div>
            <input
              id="defects-conf-slider"
              type="range"
              min={0}
              max={0.95}
              step={0.05}
              value={minConfidence}
              onChange={(e) => setMinConfidence(Number(e.target.value))}
              className="w-full accent-light-primary"
            />
          </div>

          <div className="flex items-center gap-2">
            {settings && (
              <button
                type="button"
                onClick={() => setMinConfidence(settings.minConfidence)}
                className="flex-1 px-2.5 py-2 rounded-lg text-xs font-medium border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors"
                title="Apply system minimum confidence threshold from Settings"
              >
                ≥ {Math.round(settings.minConfidence * 100)}%
              </button>
            )}
            {hasLocalFilters && (
              <button
                type="button"
                onClick={resetTableFilters}
                className="px-2.5 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Removable active filter chips */}
        {hasLocalFilters && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
            <span className="text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-1">
              <Filter className="w-3 h-3" /> Active:
            </span>
            {typeFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setTypeFilter('All')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs bg-light-primary-container/60 dark:bg-dark-primary-container/60 text-light-on-primary-container dark:text-dark-on-primary-container"
              >
                Type: {typeFilter} <X className="w-3 h-3" />
              </button>
            )}
            {severityFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setSeverityFilter('All')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs bg-light-primary-container/60 dark:bg-dark-primary-container/60 text-light-on-primary-container dark:text-dark-on-primary-container"
              >
                Severity: {severityFilter} <X className="w-3 h-3" />
              </button>
            )}
            {statusFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setStatusFilter('All')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs bg-light-primary-container/60 dark:bg-dark-primary-container/60 text-light-on-primary-container dark:text-dark-on-primary-container"
              >
                Status: {statusFilter} <X className="w-3 h-3" />
              </button>
            )}
            {busFilter !== 'All' && (
              <button
                type="button"
                onClick={() => setBusFilter('All')}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs bg-light-primary-container/60 dark:bg-dark-primary-container/60 text-light-on-primary-container dark:text-dark-on-primary-container"
              >
                Bus: {busFilter} <X className="w-3 h-3" />
              </button>
            )}
            {minConfidence > 0 && (
              <button
                type="button"
                onClick={() => setMinConfidence(0)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs bg-light-primary-container/60 dark:bg-dark-primary-container/60 text-light-on-primary-container dark:text-dark-on-primary-container"
              >
                Confidence ≥ {Math.round(minConfidence * 100)}% <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-light-primary-container/50 dark:bg-dark-primary-container/40 border border-light-primary/30 dark:border-dark-primary/40 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {selectedIds.length} defect{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            {allOnPageSelected && !allFilteredSelected && sortedDefects.length > pageItems.length && (
              <button
                type="button"
                onClick={() => setSelectedIds(sortedDefects.map((d) => d.id))}
                className="font-semibold text-light-primary dark:text-dark-primary underline"
              >
                Select all {sortedDefects.length} matching defects
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-light-on-surface-variant dark:text-dark-on-surface-variant hover:underline"
            >
              Clear selection
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!permissions.canEditDefects}
              title={
                permissions.canEditDefects
                  ? 'Confirm selected defects'
                  : roleRestrictionTooltip('bulk update defect statuses', 'Engineer')
              }
              onClick={() => handleBulkStatus('Confirmed')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Mark Confirmed
            </button>
            <button
              type="button"
              disabled={!permissions.canEditDefects}
              title={
                permissions.canEditDefects
                  ? 'Mark selected confirmed defects as Repaired'
                  : roleRestrictionTooltip('bulk update defect statuses', 'Engineer')
              }
              onClick={() => handleBulkStatus('Repaired')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-light-primary text-light-on-primary hover:bg-light-primary-hover disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Mark Repaired
            </button>
            <button
              type="button"
              disabled={!permissions.canEditDefects}
              title={
                permissions.canEditDefects
                  ? 'Reject selected defects'
                  : roleRestrictionTooltip('bulk update defect statuses', 'Engineer')
              }
              onClick={() => handleBulkStatus('Rejected')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={() => {
                exportDefectsCsv(selectedRecords, 'roadsense-selected-defects.csv');
                addToast('success', `Exported ${selectedRecords.length} selected defects to CSV.`);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => {
                exportDefectsJson(selectedRecords, 'roadsense-selected-defects.json');
                addToast('success', `Exported ${selectedRecords.length} selected defects to JSON.`);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface"
            >
              Export JSON
            </button>
          </div>
        </div>
      )}

      {/* Main Data Table */}
      <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container/70 dark:bg-dark-surface-container/70 border-b border-light-outline-variant dark:border-dark-outline-variant text-[11px] uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all defects on this page"
                    checked={allOnPageSelected}
                    onChange={toggleSelectPage}
                    className="rounded border-light-outline"
                  />
                </th>
                {visibleCols.thumb && <th className="py-3 px-3 font-semibold">Frame</th>}
                <th className="py-3 px-3 font-semibold" aria-sort={getAriaSort('id')}>
                  <button
                    type="button"
                    onClick={() => handleSort('id')}
                    className="inline-flex items-center gap-1 hover:text-light-on-surface dark:hover:text-dark-on-surface"
                  >
                    ID {renderSortIcon('id')}
                  </button>
                </th>
                {visibleCols.damageType && (
                  <th className="py-3 px-3 font-semibold" aria-sort={getAriaSort('damageType')}>
                    <button
                      type="button"
                      onClick={() => handleSort('damageType')}
                      className="inline-flex items-center gap-1 hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    >
                      Damage Type {renderSortIcon('damageType')}
                    </button>
                  </th>
                )}
                {visibleCols.severity && (
                  <th className="py-3 px-3 font-semibold" aria-sort={getAriaSort('severity')}>
                    <button
                      type="button"
                      onClick={() => handleSort('severity')}
                      className="inline-flex items-center gap-1 hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    >
                      Severity {renderSortIcon('severity')}
                    </button>
                  </th>
                )}
                {visibleCols.confidence && (
                  <th className="py-3 px-3 font-semibold" aria-sort={getAriaSort('confidence')}>
                    <button
                      type="button"
                      onClick={() => handleSort('confidence')}
                      className="inline-flex items-center gap-1 hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    >
                      Conf. {renderSortIcon('confidence')}
                    </button>
                  </th>
                )}
                {visibleCols.roadName && (
                  <th className="py-3 px-3 font-semibold" aria-sort={getAriaSort('roadName')}>
                    <button
                      type="button"
                      onClick={() => handleSort('roadName')}
                      className="inline-flex items-center gap-1 hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    >
                      Road Name {renderSortIcon('roadName')}
                    </button>
                  </th>
                )}
                {visibleCols.busId && (
                  <th className="py-3 px-3 font-semibold" aria-sort={getAriaSort('busId')}>
                    <button
                      type="button"
                      onClick={() => handleSort('busId')}
                      className="inline-flex items-center gap-1 hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    >
                      Bus {renderSortIcon('busId')}
                    </button>
                  </th>
                )}
                {visibleCols.detectedAt && (
                  <th className="py-3 px-3 font-semibold" aria-sort={getAriaSort('detectedAt')}>
                    <button
                      type="button"
                      onClick={() => handleSort('detectedAt')}
                      className="inline-flex items-center gap-1 hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    >
                      Detected {renderSortIcon('detectedAt')}
                    </button>
                  </th>
                )}
                {visibleCols.status && (
                  <th className="py-3 px-3 font-semibold" aria-sort={getAriaSort('status')}>
                    <button
                      type="button"
                      onClick={() => handleSort('status')}
                      className="inline-flex items-center gap-1 hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    >
                      Status {renderSortIcon('status')}
                    </button>
                  </th>
                )}
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 text-sm">
              {pageItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="py-14 text-center text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    <p className="font-medium text-light-on-surface dark:text-dark-on-surface mb-1">
                      No defects match your active filters.
                    </p>
                    <p className="text-xs mb-3">
                      Try expanding the date range in the top bar or clearing table filters.
                    </p>
                    {hasLocalFilters && (
                      <button
                        type="button"
                        onClick={resetTableFilters}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-light-primary text-light-on-primary"
                      >
                        Reset Table Filters
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                pageItems.map((defect: DefectRecord) => {
                  const isSelected = selectedIds.includes(defect.id);
                  const allowedNext = getAllowedNextStatuses(defect.status);
                  const canChangeInline = permissions.canEditDefects && allowedNext.length > 0;
                  return (
                    <tr
                      key={defect.id}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-light-primary-container/25 dark:bg-dark-primary-container/20'
                          : 'hover:bg-light-surface-container/50 dark:hover:bg-dark-surface-container/50'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <input
                          type="checkbox"
                          aria-label={`Select defect ${defect.id}`}
                          checked={isSelected}
                          onChange={() => toggleRow(defect.id)}
                          className="rounded border-light-outline"
                        />
                      </td>
                      {visibleCols.thumb && (
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => navigate(`/defects/${defect.id}`)}
                            className="block rounded overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant"
                          >
                            <SafeImage
                              src={defect.imageUrl}
                              alt={`${defect.damageType} thumbnail`}
                              className="w-12 h-8 object-cover"
                            />
                          </button>
                        </td>
                      )}
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/defects/${defect.id}`)}
                          className="font-mono text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline"
                        >
                          {defect.id}
                        </button>
                      </td>
                      {visibleCols.damageType && (
                        <td className="py-2.5 px-3 font-medium text-light-on-surface dark:text-dark-on-surface">
                          {defect.damageType}
                        </td>
                      )}
                      {visibleCols.severity && (
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${getSeverityBadgeClasses(
                              defect.severity
                            )}`}
                          >
                            {defect.severity}
                          </span>
                        </td>
                      )}
                      {visibleCols.confidence && (
                        <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-light-on-surface dark:text-dark-on-surface">
                          {Math.round(defect.confidence * 100)}%
                        </td>
                      )}
                      {visibleCols.roadName && (
                        <td className="py-2.5 px-3 text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-[200px] truncate">
                          {defect.roadName}
                        </td>
                      )}
                      {visibleCols.busId && (
                        <td className="py-2.5 px-3 font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {defect.busId}
                        </td>
                      )}
                      {visibleCols.detectedAt && (
                        <td className="py-2.5 px-3 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap">
                          {formatCompactTimestamp(defect.detectedAt)}
                        </td>
                      )}
                      {visibleCols.status && (
                        <td className="py-2.5 px-3">
                          {canChangeInline ? (
                            <select
                              aria-label={`Change status for ${defect.id}`}
                              value={defect.status}
                              onChange={(e) => {
                                const nextStatus = e.target.value as DefectStatus;
                                if (nextStatus !== defect.status) {
                                  updateDefect({ id: defect.id, status: nextStatus });
                                }
                              }}
                              className={`text-xs font-semibold rounded-full px-2.5 py-1 border-0 cursor-pointer ${getStatusBadgeClasses(
                                defect.status
                              )}`}
                            >
                              <option value={defect.status}>{defect.status}</option>
                              {allowedNext.map((st) => (
                                <option key={st} value={st}>
                                  → {st}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              title={
                                !permissions.canEditDefects
                                  ? roleRestrictionTooltip('change defect status', 'Engineer')
                                  : `Status "${defect.status}" is terminal`
                              }
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${getStatusBadgeClasses(
                                defect.status
                              )}`}
                            >
                              {defect.status}
                            </span>
                          )}
                        </td>
                      )}
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => navigate(`/map?focus=${encodeURIComponent(defect.id)}`)}
                            title="View on Live GIS Map"
                            aria-label={`View ${defect.id} on map`}
                            className="p-1.5 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                          >
                            <MapPin className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(`/defects/${defect.id}`)}
                            title="Open defect detail"
                            aria-label={`Inspect ${defect.id}`}
                            className="p-1.5 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 py-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-3 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value) as 10 | 25 | 50)}
              className="px-2 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
            <span className="tabular-nums ml-2">
              {sortedDefects.length === 0
                ? '0 results'
                : `${(safePage - 1) * pageSize + 1}–${Math.min(
                    safePage * pageSize,
                    sortedDefects.length
                  )} of ${sortedDefects.length}`}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-40 hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 font-medium text-light-on-surface dark:text-dark-on-surface tabular-nums">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-40 hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
