import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  History,
  MapPin,
  Maximize2,
  RotateCcw,
  Save,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageSkeleton } from '../components/LoadingSkeleton';
import { RoadMap } from '../components/RoadMap';
import { SafeImage } from '../components/SafeImage';
import { useAppContext } from '../providers/AppDataProvider';
import { useDefects, useGlobalFilters, useSettings } from '../hooks/useAppHooks';
import { filterDefectsByGlobal, nearbyDefects } from '../selectors/roadsenseSelectors';
import type { DefectStatus } from '../types/roadsense';
import { getSeverityBadgeClasses, getStatusBadgeClasses } from '../utils/badges';
import { formatTimestamp } from '../utils/dates';
import { roleRestrictionTooltip } from '../utils/rbac';
import { getAllowedNextStatuses } from '../utils/workflow';

export const DefectDetailView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { permissions, addToast } = useAppContext();
  const { filters } = useGlobalFilters();
  const { defects, isLoading, updateDefect } = useDefects();
  const { settings } = useSettings();

  const defect = useMemo(() => defects.find((d) => d.id === id) ?? null, [defects, id]);

  const navList = useMemo(() => {
    const filtered = filterDefectsByGlobal(defects, filters);
    if (defect && !filtered.some((d) => d.id === defect.id)) {
      return defects;
    }
    return filtered;
  }, [defects, filters, defect]);

  const currentIdx = useMemo(
    () => (defect ? navList.findIndex((d) => d.id === defect.id) : -1),
    [navList, defect]
  );

  const prevDefect = currentIdx > 0 ? navList[currentIdx - 1] : null;
  const nextDefect =
    currentIdx >= 0 && currentIdx < navList.length - 1 ? navList[currentIdx + 1] : null;

  const nearby = useMemo(
    () => (defect ? nearbyDefects(defect, defects, 100) : []),
    [defect, defects]
  );

  // Interactive image viewer state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const [showBbox, setShowBbox] = useState(true);

  // Debounced notes autosave
  const [notesDraft, setNotesDraft] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const lastSavedRef = useRef('');

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    if (defect) {
      setNotesDraft(defect.notes);
      lastSavedRef.current = defect.notes;
      setSaveState('idle');
    }
  }, [defect?.id]);

  useEffect(() => {
    if (!defect || !permissions.canEditDefects) return;
    if (notesDraft === lastSavedRef.current || notesDraft === defect.notes) return;

    setSaveState('saving');
    const timer = window.setTimeout(async () => {
      try {
        await updateDefect({ id: defect.id, notes: notesDraft, silent: true });
        lastSavedRef.current = notesDraft;
        setSaveState('saved');
      } catch {
        setSaveState('idle');
      }
    }, 650);

    return () => window.clearTimeout(timer);
  }, [notesDraft, defect, permissions.canEditDefects, updateDefect]);

  const handleCopyLink = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      addToast('success', 'Copied direct link to clipboard.');
    } catch {
      addToast('info', `Direct URL: ${url}`);
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy });
  };

  const handleMouseUp = () => setIsDragging(false);

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoom((prev) => {
      const next = Math.min(3.5, Math.max(1, Number((prev + delta).toFixed(2))));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  if (isLoading) {
    return <PageSkeleton cards={2} />;
  }

  if (!defect) {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center space-y-4">
        <h1 className="text-xl font-bold text-light-on-surface dark:text-dark-on-surface">
          Defect Not Found
        </h1>
        <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          No road defect record exists with ID <span className="font-mono">{id}</span>.
        </p>
        <Link
          to="/defects"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-light-primary text-light-on-primary"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Defects Registry
        </Link>
      </div>
    );
  }

  const allowedTransitions = getAllowedNextStatuses(defect.status);

  const transitionButtonStyle = (target: DefectStatus): string => {
    switch (target) {
      case 'Confirmed':
        return 'bg-emerald-600 hover:bg-emerald-700 text-white';
      case 'Repaired':
        return 'bg-light-primary hover:bg-light-primary-hover text-light-on-primary';
      case 'Rejected':
        return 'bg-red-600 hover:bg-red-700 text-white';
      case 'Under review':
        return 'bg-amber-500 hover:bg-amber-600 text-white';
      default:
        return 'bg-light-surface-container text-light-on-surface';
    }
  };

  const miniMapDefects = [defect, ...nearby.map((n) => n.defect)];

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1600px] mx-auto">
      {/* Top Breadcrumb & Prev/Next Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/defects')}
            className="p-2 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface"
            aria-label="Back to defects list"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold font-mono text-light-on-surface dark:text-dark-on-surface">
                {defect.id}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${getSeverityBadgeClasses(
                  defect.severity
                )}`}
              >
                {defect.severity} Severity
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${getStatusBadgeClasses(
                  defect.status
                )}`}
              >
                {defect.status}
              </span>
            </div>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              {defect.damageType} · {defect.roadName} · Captured by {defect.busId} ({defect.deviceId})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="px-3 py-2 rounded-lg text-xs font-semibold border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy Link
          </button>
          <div className="inline-flex rounded-lg border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
            <button
              type="button"
              disabled={!prevDefect}
              onClick={() => prevDefect && navigate(`/defects/${prevDefect.id}`)}
              className="px-2.5 py-2 text-xs font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-40 flex items-center gap-1 border-r border-light-outline-variant dark:border-dark-outline-variant"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={!nextDefect}
              onClick={() => nextDefect && navigate(`/defects/${nextDefect.id}`)}
              className="px-2.5 py-2 text-xs font-medium text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-40 flex items-center gap-1"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left 2 Columns: Interactive Image Viewer + Audit History */}
        <div className="xl:col-span-2 space-y-6">
          {/* Interactive Evidence Frame with Zoom/Pan & Normalized BBox */}
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
                <span>Edge Detection Frame</span>
                <span className="font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  ({Math.round(zoom * 100)}%)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowBbox((s) => !s)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface flex items-center gap-1"
                >
                  {showBbox ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  {showBbox ? 'Hide Box' : 'Show Box'}
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
                  disabled={zoom <= 1}
                  aria-label="Zoom out image"
                  className="p-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-40 hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.5).toFixed(2))))}
                  disabled={zoom >= 3.5}
                  aria-label="Zoom in image"
                  className="p-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-40 hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  aria-label="Reset zoom"
                  className="p-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div
              className={`relative h-[380px] sm:h-[440px] bg-slate-950 overflow-hidden select-none flex items-center justify-center ${
                zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
              }`}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onWheel={handleWheelZoom}
            >
              <div
                className="relative w-full h-full flex items-center justify-center transition-transform duration-75"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                }}
              >
                <div className="relative aspect-video w-full max-w-[780px] overflow-hidden">
                  <SafeImage
                    src={defect.imageUrl}
                    alt={`${defect.damageType} frame for ${defect.id}`}
                    className="w-full h-full object-cover block pointer-events-none"
                  />
                  {showBbox && (
                    <div
                      aria-label="Detection bounding box"
                      className="absolute border-2 border-red-500 bg-red-500/15 pointer-events-none"
                      style={{
                        left: `${defect.bbox.x * 100}%`,
                        top: `${defect.bbox.y * 100}%`,
                        width: `${defect.bbox.w * 100}%`,
                        height: `${defect.bbox.h * 100}%`,
                      }}
                    >
                      <span className="absolute -top-6 left-0 bg-red-600 text-white text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded whitespace-nowrap shadow">
                        {defect.damageType} {Math.round(defect.confidence * 100)}%
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {zoom > 1 && (
                <div className="absolute bottom-3 left-3 bg-black/70 text-white text-[11px] px-2.5 py-1 rounded-md pointer-events-none">
                  Drag to pan · Scroll to zoom
                </div>
              )}
            </div>

            {/* Metadata Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-light-outline-variant dark:divide-dark-outline-variant bg-light-surface-container/40 dark:bg-dark-surface-container/40 text-xs">
              <div className="p-3">
                <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Confidence Score
                </div>
                <div className="font-mono font-bold text-sm text-light-on-surface dark:text-dark-on-surface mt-0.5 tabular-nums">
                  {Math.round(defect.confidence * 100)}%
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Estimated Area
                </div>
                <div className="font-mono font-bold text-sm text-light-on-surface dark:text-dark-on-surface mt-0.5 tabular-nums">
                  {defect.estimatedAreaM2.toFixed(2)} m²
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Merged Sightings
                </div>
                <div className="font-mono font-bold text-sm text-light-on-surface dark:text-dark-on-surface mt-0.5 tabular-nums">
                  {defect.mergedCount} pass{defect.mergedCount === 1 ? '' : 'es'}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  GPS Coordinates
                </div>
                <div className="font-mono font-semibold text-xs text-light-on-surface dark:text-dark-on-surface mt-0.5 tabular-nums">
                  {defect.lat.toFixed(5)}, {defect.lng.toFixed(5)}
                </div>
              </div>
            </div>
          </div>

          {/* Workflow Status Audit History */}
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5">
            <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface flex items-center gap-2 mb-4">
              <History className="w-4 h-4 text-light-primary dark:text-dark-primary" />
              Status Audit History
            </h2>

            {defect.statusHistory.length === 0 ? (
              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No workflow transitions recorded yet. Detected on {formatTimestamp(defect.detectedAt)}.
              </p>
            ) : (
              <ol className="space-y-3 border-l-2 border-light-outline-variant dark:border-dark-outline-variant ml-2 pl-4">
                {defect.statusHistory.map((entry, idx) => (
                  <li key={`${entry.at}-${idx}`} className="relative text-xs">
                    <span className="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary absolute -left-[21px] top-1 ring-4 ring-light-surface-container-lowest dark:ring-dark-surface-container-low" />
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                        {entry.by}
                      </span>
                      <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        changed status
                      </span>
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface">
                        {entry.fromStatus ? `${entry.fromStatus} → ${entry.status}` : entry.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatTimestamp(entry.at)}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        {/* Right Column: Actions, Notes, Nearby 100m Mini-Map */}
        <div className="space-y-6">
          {/* Workflow Actions Card */}
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
              Engineering Workflow Actions
            </h2>

            <div className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant space-y-1">
              <div className="flex justify-between">
                <span>Detected Timestamp</span>
                <span className="font-medium text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {formatTimestamp(defect.detectedAt)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Edge Device</span>
                <span className="font-mono font-medium text-light-on-surface dark:text-dark-on-surface">
                  {defect.deviceId} ({defect.busId})
                </span>
              </div>
            </div>

            {allowedTransitions.length > 0 ? (
              <div className="space-y-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Allowed Next Transitions
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {allowedTransitions.map((target) => (
                    <button
                      key={target}
                      type="button"
                      disabled={!permissions.canEditDefects}
                      title={
                        permissions.canEditDefects
                          ? `Transition status from ${defect.status} to ${target}`
                          : roleRestrictionTooltip('update defect status', 'Engineer')
                      }
                      onClick={() => updateDefect({ id: defect.id, status: target })}
                      className={`w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${transitionButtonStyle(
                        target
                      )}`}
                    >
                      Mark as {target}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Status <strong>{defect.status}</strong> is terminal in the municipal workflow.
              </div>
            )}
          </div>

          {/* Engineer Notes (Debounced Autosave) */}
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="defect-notes-textarea"
                className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface"
              >
                Inspection Notes
              </label>
              <span className="text-[11px] flex items-center gap-1 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {saveState === 'saving' && (
                  <>
                    <Save className="w-3 h-3 animate-pulse" /> Saving...
                  </>
                )}
                {saveState === 'saved' && (
                  <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                    <Check className="w-3 h-3" /> Saved
                  </span>
                )}
              </span>
            </div>
            <textarea
              id="defect-notes-textarea"
              rows={4}
              value={notesDraft}
              disabled={!permissions.canEditDefects}
              title={
                permissions.canEditDefects
                  ? 'Notes autosave automatically'
                  : roleRestrictionTooltip('edit inspection notes', 'Engineer')
              }
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Add repair crew dispatch notes, curb clearance observations, or patch estimates..."
              className="w-full rounded-lg p-3 text-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface disabled:opacity-60 resize-y"
            />
          </div>

          {/* 100m Radius Mini-Map + Nearby Defects */}
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-light-primary dark:text-dark-primary" />
                <h2 className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                  Location &amp; 100m Radius
                </h2>
              </div>
              <Link
                to={`/map?focus=${encodeURIComponent(defect.id)}`}
                className="text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline flex items-center gap-1"
              >
                <Maximize2 className="w-3 h-3" />
                Live Map
              </Link>
            </div>

            <div className="h-[220px] w-full relative">
              <RoadMap
                defects={miniMapDefects}
                center={[defect.lat, defect.lng]}
                zoom={16}
                basemap={settings?.defaultBasemap ?? 'Streets'}
                enableClustering={false}
                selectedDefectId={defect.id}
                radiusCircle={{ lat: defect.lat, lng: defect.lng, radiusMeters: 100 }}
                onSelectDefect={(clicked) => {
                  if (clicked.id !== defect.id) navigate(`/defects/${clicked.id}`);
                }}
                showScale={false}
              />
            </div>

            <div className="p-4 border-t border-light-outline-variant dark:border-dark-outline-variant space-y-2">
              <div className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
                {nearby.length} nearby defect{nearby.length === 1 ? '' : 's'} within 100m
              </div>
              {nearby.length === 0 ? (
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No other recorded defects within 100 meters of this coordinate.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {nearby.map(({ defect: near, distanceMeters }) => (
                    <button
                      key={near.id}
                      type="button"
                      onClick={() => navigate(`/defects/${near.id}`)}
                      className="w-full flex items-center justify-between text-xs p-2 rounded-lg bg-light-surface-container/60 dark:bg-dark-surface-container/60 hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span className="font-mono font-semibold text-light-primary dark:text-dark-primary">
                          {near.id}
                        </span>
                        <span className="text-light-on-surface dark:text-dark-on-surface truncate">
                          {near.damageType}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0 ml-2 tabular-nums">
                        {Math.round(distanceMeters)}m
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
