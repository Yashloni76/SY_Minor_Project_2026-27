import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  MapPin,
  RotateCcw,
  SkipForward,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageSkeleton } from '../components/LoadingSkeleton';
import { RoadMap } from '../components/RoadMap';
import { SafeImage } from '../components/SafeImage';
import { useAppContext } from '../providers/AppDataProvider';
import { useDefects, useSettings } from '../hooks/useAppHooks';
import { reviewQueue, reviewedToday } from '../selectors/roadsenseSelectors';
import type { DamageType, DefectStatus } from '../types/roadsense';
import { getSeverityBadgeClasses } from '../utils/badges';
import { formatTimestamp } from '../utils/dates';
import { roleRestrictionTooltip } from '../utils/rbac';

interface UndoEntry {
  kind: 'status' | 'skip';
  defectId: string;
  previousStatus?: DefectStatus;
  previousDamageType?: DamageType;
  previousInReviewQueue?: boolean;
  previousReviewedAt?: string;
}

const DAMAGE_TYPES: ReadonlyArray<DamageType> = [
  'Pothole',
  'Longitudinal crack',
  'Transverse crack',
  'Alligator crack',
];

export const ReviewQueueView: React.FC = () => {
  const { permissions, addToast } = useAppContext();
  const { defects, isLoading, updateDefect } = useDefects();
  const { settings } = useSettings();

  const [skippedIds, setSkippedIds] = useState<string[]>([]);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [selectedDamageType, setSelectedDamageType] = useState<DamageType>('Pothole');

  const rawQueue = useMemo(() => {
    if (!settings) return [];
    return reviewQueue(defects, settings);
  }, [defects, settings]);

  const orderedQueue = useMemo(() => {
    const skippedSet = new Set(skippedIds);
    const front = rawQueue.filter((d) => !skippedSet.has(d.id));
    const back = rawQueue.filter((d) => skippedSet.has(d.id));
    return [...front, ...back];
  }, [rawQueue, skippedIds]);

  const current = orderedQueue[0] ?? null;

  useEffect(() => {
    if (current) {
      setSelectedDamageType(current.damageType);
    }
  }, [current?.id, current?.damageType]);

  const dailyProgress = useMemo(() => {
    if (!settings) return { count: 0, goal: 20, pct: 0 };
    return reviewedToday(defects, settings.dailyReviewGoal);
  }, [defects, settings]);

  const pushUndo = useCallback((entry: UndoEntry) => {
    setUndoStack((prev) => [...prev.slice(-19), entry]);
  }, []);

  const handleConfirm = useCallback(async () => {
    if (!current || !permissions.canEditDefects) return;
    pushUndo({
      kind: 'status',
      defectId: current.id,
      previousStatus: current.status,
      previousDamageType: current.damageType,
      previousInReviewQueue: current.inReviewQueue,
      previousReviewedAt: current.reviewedAt,
    });
    await updateDefect({
      id: current.id,
      status: 'Confirmed',
      damageType: selectedDamageType,
      inReviewQueue: false,
      reviewedAt: new Date().toISOString(),
      forceStatus: true,
    });
    setSkippedIds((prev) => prev.filter((id) => id !== current.id));
  }, [current, permissions.canEditDefects, pushUndo, selectedDamageType, updateDefect]);

  const handleReject = useCallback(async () => {
    if (!current || !permissions.canEditDefects) return;
    pushUndo({
      kind: 'status',
      defectId: current.id,
      previousStatus: current.status,
      previousDamageType: current.damageType,
      previousInReviewQueue: current.inReviewQueue,
      previousReviewedAt: current.reviewedAt,
    });
    await updateDefect({
      id: current.id,
      status: 'Rejected',
      inReviewQueue: false,
      reviewedAt: new Date().toISOString(),
    });
    setSkippedIds((prev) => prev.filter((id) => id !== current.id));
  }, [current, permissions.canEditDefects, pushUndo, updateDefect]);

  const handleSkip = useCallback(() => {
    if (!current) return;
    pushUndo({ kind: 'skip', defectId: current.id });
    setSkippedIds((prev) => [...prev.filter((id) => id !== current.id), current.id]);
    addToast('info', `Skipped ${current.id} to end of queue.`);
  }, [current, pushUndo, addToast]);

  const handleUndo = useCallback(async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((prev) => prev.slice(0, -1));
    if (last.kind === 'skip') {
      setSkippedIds((prev) => prev.filter((id) => id !== last.defectId));
      addToast('info', `Restored skipped item ${last.defectId} to front.`);
      return;
    }
    if (!permissions.canEditDefects) return;
    await updateDefect({
      id: last.defectId,
      status: last.previousStatus,
      damageType: last.previousDamageType,
      inReviewQueue: last.previousInReviewQueue ?? true,
      reviewedAt: last.previousReviewedAt,
      forceStatus: true,
      silent: true,
    });
    addToast('info', `Undid review decision for ${last.defectId}.`);
  }, [undoStack, permissions.canEditDefects, updateDefect, addToast]);

  // Keyboard triage shortcuts: C = confirm, R = reject, S = skip, Z = undo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'c') {
        e.preventDefault();
        void handleConfirm();
      } else if (key === 'r') {
        e.preventDefault();
        void handleReject();
      } else if (key === 's') {
        e.preventDefault();
        handleSkip();
      } else if (key === 'z') {
        e.preventDefault();
        void handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleConfirm, handleReject, handleSkip, handleUndo]);

  if (isLoading || !settings) {
    return <PageSkeleton cards={2} />;
  }

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1440px] mx-auto">
      {/* Header + Daily Goal Progress */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-light-on-surface dark:text-dark-on-surface">
            Low-Confidence Review Queue
          </h1>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            Sorted lowest confidence first (&lt; {Math.round(settings.minConfidence * 100)}% or flagged) ·{' '}
            <strong className="text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {orderedQueue.length}
            </strong>{' '}
            remaining
          </p>
        </div>

        <div className="flex items-center gap-4 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl px-4 py-2.5">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Daily Review Goal
            </div>
            <div className="text-sm font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {dailyProgress.count} / {dailyProgress.goal} reviewed today
            </div>
          </div>
          <div className="w-28 h-2.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
            <div
              className="h-full bg-light-primary dark:bg-dark-primary transition-all duration-300"
              style={{ width: `${dailyProgress.pct}%` }}
            />
          </div>
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={() => void handleUndo()}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-40 flex items-center gap-1"
            title="Undo last triage action (Shortcut: Z)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Undo ({undoStack.length})
          </button>
        </div>
      </div>

      {/* Read-only notice for Viewer role */}
      {!permissions.canEditDefects && (
        <div className="rounded-xl px-4 py-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          You are signed in with a read-only Viewer account. Confirm and Reject actions require an Engineer or Admin role.
        </div>
      )}

      {/* Queue Empty State */}
      {!current ? (
        <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-2xl p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-light-on-surface dark:text-dark-on-surface">
              Review Queue Cleared
            </h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              You have reviewed <strong>{dailyProgress.count}</strong> of your{' '}
              <strong>{dailyProgress.goal}</strong> daily target detections.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Link
              to="/defects"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-light-primary text-light-on-primary"
            >
              Browse All Defects
            </Link>
            <Link
              to="/map"
              className="px-4 py-2 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface"
            >
              Open Live Map
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Columns: Inspection Card */}
          <div className="lg:col-span-2 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-sm font-bold text-light-primary dark:text-dark-primary">
                  {current.id}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-semibold ${getSeverityBadgeClasses(
                    current.severity
                  )}`}
                >
                  {current.severity}
                </span>
                <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 tabular-nums">
                  {Math.round(current.confidence * 100)}% confidence
                </span>
              </div>
              <Link
                to={`/defects/${current.id}`}
                className="text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline"
              >
                Open Full Detail
              </Link>
            </div>

            {/* Frame + BBox */}
            <div className="relative bg-slate-950 flex items-center justify-center p-2 overflow-hidden">
              <div className="relative aspect-video w-full max-w-[760px] overflow-hidden rounded">
                <SafeImage
                  src={current.imageUrl}
                  alt={`${current.damageType} review image`}
                  className="w-full h-full object-cover block"
                />
                <div
                  className="absolute border-2 border-amber-400 bg-amber-400/15 pointer-events-none"
                  style={{
                    left: `${current.bbox.x * 100}%`,
                    top: `${current.bbox.y * 100}%`,
                    width: `${current.bbox.w * 100}%`,
                    height: `${current.bbox.h * 100}%`,
                  }}
                >
                  <span className="absolute -top-6 left-0 bg-amber-500 text-slate-950 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded whitespace-nowrap">
                    {selectedDamageType} ({Math.round(current.confidence * 100)}%)
                  </span>
                </div>
              </div>
            </div>

            {/* Triage Controls */}
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label
                    htmlFor="review-damage-type"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1"
                  >
                    Reclassify Damage Type (Applied on Confirm)
                  </label>
                  <select
                    id="review-damage-type"
                    value={selectedDamageType}
                    disabled={!permissions.canEditDefects}
                    onChange={(e) => setSelectedDamageType(e.target.value as DamageType)}
                    className="w-full px-3 py-2 rounded-lg text-sm bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface disabled:opacity-50"
                  >
                    {DAMAGE_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant space-y-0.5">
                  <div>
                    Road: <strong className="text-light-on-surface dark:text-dark-on-surface">{current.roadName}</strong>
                  </div>
                  <div>
                    Detected:{' '}
                    <span className="tabular-nums">{formatTimestamp(current.detectedAt)}</span> ·{' '}
                    Area <span className="font-mono">{current.estimatedAreaM2.toFixed(2)} m²</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2">
                <button
                  type="button"
                  disabled={!permissions.canEditDefects}
                  title={
                    permissions.canEditDefects
                      ? 'Confirm defect (Shortcut: C)'
                      : roleRestrictionTooltip('confirm detections', 'Engineer')
                  }
                  onClick={() => void handleConfirm()}
                  className="py-3 px-4 rounded-xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Check className="w-4 h-4" />
                  Confirm
                  <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-white/20 font-mono">C</kbd>
                </button>

                <button
                  type="button"
                  disabled={!permissions.canEditDefects}
                  title={
                    permissions.canEditDefects
                      ? 'Reject false positive (Shortcut: R)'
                      : roleRestrictionTooltip('reject detections', 'Engineer')
                  }
                  onClick={() => void handleReject()}
                  className="py-3 px-4 rounded-xl text-sm font-semibold bg-red-600 hover:bg-red-700 text-white transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <X className="w-4 h-4" />
                  Reject
                  <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-white/20 font-mono">R</kbd>
                </button>

                <button
                  type="button"
                  onClick={handleSkip}
                  className="py-3 px-4 rounded-xl text-sm font-semibold border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface transition-colors flex items-center justify-center gap-2"
                >
                  <SkipForward className="w-4 h-4" />
                  Skip
                  <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-light-outline-variant/40 dark:bg-dark-outline-variant/40 font-mono">
                    S
                  </kbd>
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Leaflet Mini-Map + Up Next */}
          <div className="space-y-5">
            <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
                <span className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" />
                  Capture Location
                </span>
                <span className="text-[11px] font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {current.lat.toFixed(4)}, {current.lng.toFixed(4)}
                </span>
              </div>
              <div className="h-[220px] w-full relative">
                <RoadMap
                  defects={[current]}
                  center={[current.lat, current.lng]}
                  zoom={15}
                  basemap={settings.defaultBasemap}
                  enableClustering={false}
                  selectedDefectId={current.id}
                  showScale={false}
                />
              </div>
            </div>

            <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-4 space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Up Next in Queue ({Math.max(0, orderedQueue.length - 1)})
              </h2>
              {orderedQueue.length <= 1 ? (
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  This is the last item in the queue.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {orderedQueue.slice(1, 6).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 p-2 rounded-lg bg-light-surface-container/60 dark:bg-dark-surface-container/60 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <SafeImage
                          src={item.imageUrl}
                          alt={item.damageType}
                          className="w-10 h-7 rounded object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-light-on-surface dark:text-dark-on-surface">
                            {item.id}
                          </div>
                          <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                            {item.damageType} · {item.roadName}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300 shrink-0 tabular-nums">
                        {Math.round(item.confidence * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Keyboard shortcuts: <kbd className="font-mono font-semibold">C</kbd> Confirm ·{' '}
                <kbd className="font-mono font-semibold">R</kbd> Reject ·{' '}
                <kbd className="font-mono font-semibold">S</kbd> Skip ·{' '}
                <kbd className="font-mono font-semibold">Z</kbd> Undo
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
