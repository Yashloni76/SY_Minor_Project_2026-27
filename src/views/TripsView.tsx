import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Upload } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { EmptyStateCard, PageSkeleton } from '../components/LoadingSkeleton';
import { RoadMap, type CustomPinSpec, type RoadMapHandle, type RouteLineSpec } from '../components/RoadMap';
import { SafeImage } from '../components/SafeImage';
import {
  useDefects,
  useGlobalFilters,
  useSettings,
  useTrips,
} from '../hooks/useAppHooks';
import { useAppContext } from '../providers/AppDataProvider';
import { tripMetrics } from '../selectors/roadsenseSelectors';
import { getSeverityBadgeClasses } from '../utils/badges';
import { formatShortDate, formatTimeOnly, isWithinDateRange } from '../utils/dates';
import { interpolateTrackPoint } from '../utils/geo';
import { parseGpxToTrip } from '../utils/importExport';
import { roleRestrictionTooltip } from '../utils/rbac';

export const TripsView: React.FC = () => {
  const { permissions, addToast } = useAppContext();
  const { trips, isLoading, addTrip } = useTrips();
  const { defects } = useDefects();
  const { settings } = useSettings();
  const { filters } = useGlobalFilters();
  const navigate = useNavigate();
  const location = useLocation();

  const mapRef = useRef<RoadMapHandle | null>(null);
  const gpxInputRef = useRef<HTMLInputElement | null>(null);

  const visibleTrips = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return trips.filter((t) => {
      if (!isWithinDateRange(t.startedAt, filters.dateRange)) return false;
      if (
        q &&
        !t.busId.toLowerCase().includes(q) &&
        !t.routeLabel.toLowerCase().includes(q) &&
        !t.corridorLabel.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [trips, filters]);

  const [selectedTripId, setSelectedTripId] = useState<string>('');
  const [playbackProgress, setPlaybackProgress] = useState(40);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 2 | 4>(2);

  const activeTrip = useMemo(() => {
    if (visibleTrips.length === 0) return null;
    return visibleTrips.find((t) => t.id === selectedTripId) || visibleTrips[0];
  }, [visibleTrips, selectedTripId]);

  useEffect(() => {
    if (activeTrip && activeTrip.track.length > 0) {
      window.setTimeout(() => {
        mapRef.current?.fitBounds(activeTrip.track.map((pt) => [pt.lat, pt.lng]));
      }, 150);
    }
  }, [activeTrip?.id]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setPlaybackProgress((prev) => {
        const next = prev + 0.8 * speedMultiplier;
        if (next >= 100) {
          setIsPlaying(false);
          return 100;
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [isPlaying, speedMultiplier]);

  const computed = useMemo(
    () => (activeTrip ? tripMetrics(activeTrip, defects) : null),
    [activeTrip, defects]
  );

  const cursorPos = useMemo(
    () => (activeTrip ? interpolateTrackPoint(activeTrip.track, playbackProgress) : null),
    [activeTrip, playbackProgress]
  );

  const routes: RouteLineSpec[] = useMemo(() => {
    if (!activeTrip || !cursorPos) return [];
    const driven: Array<[number, number]> = activeTrip.track
      .slice(0, cursorPos.splitIndex + 1)
      .map((p) => [p.lat, p.lng]);
    driven.push([cursorPos.lat, cursorPos.lng]);

    const ahead: Array<[number, number]> = [
      [cursorPos.lat, cursorPos.lng],
      ...activeTrip.track.slice(cursorPos.splitIndex + 1).map((p) => [p.lat, p.lng] as [number, number]),
    ];

    return [
      { id: 'driven', points: driven, color: '#0F4C81', weight: 5 },
      { id: 'ahead', points: ahead, color: '#14B8A6', weight: 4, dashArray: '8 6' },
    ];
  }, [activeTrip, cursorPos]);

  const customPins: CustomPinSpec[] = useMemo(() => {
    if (!activeTrip || !cursorPos || activeTrip.track.length === 0) return [];
    const start = activeTrip.track[0];
    const end = activeTrip.track[activeTrip.track.length - 1];
    return [
      {
        id: 'start-stop',
        lat: start.lat,
        lng: start.lng,
        label: 'A · Start',
        subLabel: activeTrip.startStop,
        bgColor: '#0F4C81',
      },
      {
        id: 'end-stop',
        lat: end.lat,
        lng: end.lng,
        label: 'B · End',
        subLabel: activeTrip.endStop,
        bgColor: '#006B5F',
      },
      {
        id: 'bus-cursor',
        lat: cursorPos.lat,
        lng: cursorPos.lng,
        label: activeTrip.busId,
        subLabel: `${cursorPos.speedKmh} km/h`,
        bgColor: '#DC2626',
      },
    ];
  }, [activeTrip, cursorPos]);

  const nearestDetection = useMemo(() => {
    if (!computed || computed.defects.length === 0) return null;
    return computed.defects.reduce((best, cur) =>
      Math.abs(cur.progressPct - playbackProgress) < Math.abs(best.progressPct - playbackProgress)
        ? cur
        : best
    );
  }, [computed, playbackProgress]);

  const handleGpxUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsedTrip = parseGpxToTrip(text, file.name);
      await addTrip(parsedTrip);
      setSelectedTripId(parsedTrip.id);
      setPlaybackProgress(0);
      setIsPlaying(false);
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Invalid GPX file.');
    } finally {
      if (gpxInputRef.current) gpxInputRef.current.value = '';
    }
  };

  if (isLoading) {
    return <PageSkeleton cards={4} />;
  }

  return (
    <main className="flex-1 p-4 lg:p-6 space-y-4 max-w-[1600px] w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-[24px] leading-[32px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            Bus inspection trips
          </h1>
          <p className="font-body text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            GPS playback and corridor defect density computed from onboard trackpoints
          </p>
        </div>
        <div>
          <input
            ref={gpxInputRef}
            id="gpx-upload-input"
            type="file"
            accept=".gpx,application/gpx+xml,text/xml"
            onChange={handleGpxUpload}
            className="sr-only"
          />
          <button
            type="button"
            disabled={!permissions.canImportData}
            title={
              permissions.canImportData
                ? 'Import a .gpx GPS track as a bus inspection trip'
                : roleRestrictionTooltip('Engineer')
            }
            onClick={() => gpxInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-bright dark:bg-dark-surface-bright font-label text-[12px] font-medium hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            Import GPX
          </button>
        </div>
      </div>

      {!activeTrip || !computed || !cursorPos ? (
        <EmptyStateCard
          title="No bus trips in selected date range"
          description="Expand the date range in the top bar or import a GPX track to inspect transit corridors."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left List of Bus Trips */}
          <section
            aria-label="Bus trips list"
            className="lg:col-span-4 bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md shadow-sm overflow-hidden flex flex-col"
          >
            <header className="p-4 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
              <h2 className="font-title text-[16px] font-semibold">Recent trips</h2>
              <span className="font-mono text-[12px] text-light-on-surface-variant tabular-nums">
                {visibleTrips.length} trips
              </span>
            </header>
            <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant flex-1">
              {visibleTrips.map((trip) => {
                const stats = tripMetrics(trip, defects);
                const isSelected = trip.id === activeTrip.id;
                const badgeSeverity =
                  stats.severitySplit.high >= 2
                    ? 'High'
                    : stats.defects.length >= 2
                    ? 'Medium'
                    : 'Low';
                return (
                  <button
                    key={trip.id}
                    type="button"
                    onClick={() => {
                      setSelectedTripId(trip.id);
                      setPlaybackProgress(25);
                      setIsPlaying(false);
                    }}
                    className={`w-full text-left p-4 space-y-1 transition-colors ${
                      isSelected
                        ? 'bg-light-primary-container/25 dark:bg-dark-primary-container/25'
                        : 'hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container-low/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-[13px] font-semibold ${
                          isSelected
                            ? 'text-light-primary dark:text-dark-primary'
                            : 'text-light-on-surface dark:text-dark-on-surface'
                        }`}
                      >
                        {trip.busId} · {trip.routeLabel}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-mono text-[12px] tabular-nums ${getSeverityBadgeClasses(
                          badgeSeverity
                        )}`}
                      >
                        {stats.defects.length} defects
                      </span>
                    </div>
                    <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono tabular-nums">
                      {formatShortDate(trip.startedAt)}, {formatTimeOnly(trip.startedAt)}–
                      {formatTimeOnly(trip.endedAt)} · {stats.distanceKm.toFixed(1)} km
                    </p>
                    <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {trip.corridorLabel}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right: Summary Strip + Leaflet Map + Playback Bar */}
          <section className="lg:col-span-8 flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-3 shadow-sm">
                <span className="text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Distance (haversine)
                </span>
                <p className="font-mono text-[18px] font-semibold tabular-nums">
                  {computed.distanceKm.toFixed(2)} km
                </p>
              </div>
              <div className="bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-3 shadow-sm">
                <span className="text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Duration
                </span>
                <p className="font-mono text-[18px] font-semibold tabular-nums">
                  {computed.durationLabel}
                </p>
              </div>
              <div className="bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-3 shadow-sm">
                <span className="text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Defects / km
                </span>
                <p className="font-mono text-[18px] font-semibold tabular-nums">
                  {computed.defectsPerKm.toFixed(2)}
                </p>
              </div>
              <div className="bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-3 shadow-sm">
                <span className="text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Severity split
                </span>
                <p className="font-mono text-[13px] font-semibold tabular-nums mt-1">
                  {computed.severitySplit.high}H · {computed.severitySplit.medium}M ·{' '}
                  {computed.severitySplit.low}L
                </p>
              </div>
            </div>

            <div className="bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md shadow-sm overflow-hidden flex-1 flex flex-col">
              <header className="px-4 py-2.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-accent-teal" aria-hidden="true" />
                  <span className="font-title text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                    {activeTrip.busId} · {activeTrip.routeLabel} GPS Trace
                  </span>
                </div>
                <span className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {computed.defects.length} corridor detections · {formatShortDate(activeTrip.startedAt)}
                </span>
              </header>

              <div className="relative flex-1 min-h-[380px]">
                <RoadMap
                  ref={mapRef}
                  defects={computed.defects.map((m) => m.defect)}
                  center={[cursorPos.lat, cursorPos.lng]}
                  zoom={13}
                  basemap={settings?.defaultBasemap ?? 'Streets'}
                  className="w-full h-[380px]"
                  enableClustering={false}
                  routes={routes}
                  customPins={customPins}
                  selectedDefectId={nearestDetection?.defect.id ?? null}
                  onSelectDefect={(d) => navigate(`/defects/${d.id}${location.search}`)}
                />

                {nearestDetection && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/defects/${nearestDetection.defect.id}${location.search}`)
                    }
                    className="hidden sm:flex items-center gap-3 p-2.5 rounded-md bg-light-surface-bright/95 dark:bg-dark-surface-bright/95 border border-light-outline-variant dark:border-dark-outline-variant shadow-md absolute top-3 right-3 z-[450] max-w-xs text-left hover:border-light-primary transition-colors"
                  >
                    <SafeImage
                      src={nearestDetection.defect.imageUrl}
                      alt={`${nearestDetection.defect.damageType} ${nearestDetection.defect.id}`}
                      className="w-16 h-12 rounded object-cover shrink-0 border border-light-outline-variant dark:border-dark-outline-variant"
                      fallbackLabel={nearestDetection.defect.id}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[12px] font-semibold text-light-primary dark:text-dark-primary">
                          {nearestDetection.defect.id}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full font-label text-[11px] font-medium ${getSeverityBadgeClasses(
                            nearestDetection.defect.severity
                          )}`}
                        >
                          {nearestDetection.defect.severity}
                        </span>
                      </div>
                      <p className="font-body text-[13px] text-light-on-surface dark:text-dark-on-surface truncate">
                        {nearestDetection.defect.damageType} · {nearestDetection.defect.roadName}
                      </p>
                      <p className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        km {nearestDetection.km.toFixed(1)} · Conf{' '}
                        {nearestDetection.defect.confidence.toFixed(2)}
                      </p>
                    </div>
                  </button>
                )}
              </div>

              {/* Playback Bar with Annotated Defect Ticks */}
              <div className="p-4 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-bright dark:bg-dark-surface-bright space-y-2">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (playbackProgress >= 100) setPlaybackProgress(0);
                      setIsPlaying((p) => !p);
                    }}
                    aria-label={isPlaying ? 'Pause trip playback' : 'Play trip playback'}
                    className="w-9 h-9 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary inline-flex items-center justify-center shrink-0 hover:opacity-95"
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Play className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>

                  <div className="flex-1 min-w-[180px] space-y-1">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="0.5"
                      value={playbackProgress}
                      onChange={(e) => {
                        setIsPlaying(false);
                        setPlaybackProgress(parseFloat(e.target.value));
                      }}
                      aria-label="Trip timeline scrubber"
                      className="w-full accent-brand-blue"
                    />
                    <div
                      className="relative h-2.5 w-full"
                      aria-label="Defect detection timestamps along trip"
                    >
                      {computed.defects.map((entry) => {
                        const bgClass =
                          entry.defect.severity === 'High'
                            ? 'bg-severity-high-fill'
                            : entry.defect.severity === 'Medium'
                            ? 'bg-severity-medium-fill'
                            : 'bg-severity-low-fill';
                        return (
                          <button
                            key={entry.defect.id}
                            type="button"
                            onClick={() => {
                              setIsPlaying(false);
                              setPlaybackProgress(entry.progressPct);
                            }}
                            title={`${entry.defect.id} · ${entry.defect.damageType} (${entry.defect.severity}) at km ${entry.km}`}
                            aria-label={`Jump to ${entry.defect.id} at km ${entry.km}`}
                            style={{ left: `${entry.progressPct}%` }}
                            className={`absolute w-1.5 h-2.5 rounded-full -translate-x-1/2 ${bgClass}`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <select
                    aria-label="Playback speed"
                    value={speedMultiplier}
                    onChange={(e) => setSpeedMultiplier(Number(e.target.value) as 1 | 2 | 4)}
                    className="px-2 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[12px] bg-light-surface-container-low dark:bg-dark-surface-container-low"
                  >
                    <option value={1}>1x</option>
                    <option value={2}>2x</option>
                    <option value={4}>4x</option>
                  </select>

                  <span className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    {formatTimeOnly(cursorPos.timestamp)} / {formatTimeOnly(activeTrip.endedAt)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span>
                    Ticks mark road defects detected along {computed.distanceKm.toFixed(2)} km
                  </span>
                  <span className="font-mono text-[12px] tabular-nums">
                    At km {cursorPos.km.toFixed(1)} · {cursorPos.speedKmh} km/h
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
};
