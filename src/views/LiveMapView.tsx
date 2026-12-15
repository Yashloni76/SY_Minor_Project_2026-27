import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Download,
  Flame,
  MapPin,
  Maximize,
  Minus,
  Pause,
  Play,
  Plus,
  Scan,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { eachDayOfInterval, parseISO } from 'date-fns';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { RoadMap, type RoadMapHandle, type RouteLineSpec } from '../components/RoadMap';
import { SafeImage } from '../components/SafeImage';
import { PageSkeleton } from '../components/LoadingSkeleton';
import { BUS_ROUTE_POLYLINES } from '../data/constants';
import {
  useDefects,
  useDevices,
  useGlobalFilters,
  useSettings,
} from '../hooks/useAppHooks';
import { useAppContext } from '../providers/AppDataProvider';
import { countsBySeverity, filterDefectsByGlobal } from '../selectors/roadsenseSelectors';
import type {
  BasemapType,
  DamageType,
  DefectRecord,
  DefectStatus,
  Severity,
} from '../types/roadsense';
import { getSeverityBadgeClasses } from '../utils/badges';
import { formatShortDate, toUtcDateString } from '../utils/dates';
import { isPointInBounds, type LatLngBoundsBox } from '../utils/geo';
import { exportDefectsCsv } from '../utils/importExport';
import { roleRestrictionTooltip } from '../utils/rbac';

const ALL_DAMAGE_TYPES: DamageType[] = [
  'Pothole',
  'Longitudinal crack',
  'Transverse crack',
  'Alligator crack',
];

const BASEMAP_STORAGE_KEY = 'roadsense_last_basemap';

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

export const LiveMapView: React.FC = () => {
  const { permissions, pulsingDefectIds, addToast } = useAppContext();
  const { defects, isLoading, updateDefect } = useDefects();
  const { devices } = useDevices();
  const { settings } = useSettings();
  const { filters } = useGlobalFilters();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const mapRef = useRef<RoadMapHandle | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Local map filters
  const [roadFilter, setRoadFilter] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<DamageType[]>(ALL_DAMAGE_TYPES);
  const [selectedSeverities, setSelectedSeverities] = useState<Severity[]>([
    'High',
    'Medium',
    'Low',
  ]);
  const [selectedStatuses, setSelectedStatuses] = useState<DefectStatus[]>([
    'New',
    'Under review',
    'Confirmed',
    'Repaired',
  ]);
  const [minConfidence, setMinConfidence] = useState<number>(settings?.minConfidence ?? 0.55);
  const [busFilter, setBusFilter] = useState<string>('All');

  // Sync default minConfidence when settings load or change
  useEffect(() => {
    if (settings) {
      setMinConfidence(settings.minConfidence);
    }
  }, [settings?.minConfidence]);

  // Basemap choice persisted in localStorage, defaulting to settings.defaultBasemap
  const [basemap, setBasemap] = useState<BasemapType>(() => {
    try {
      const saved = window.localStorage.getItem(BASEMAP_STORAGE_KEY);
      if (saved === 'Streets' || saved === 'Satellite' || saved === 'Light') return saved;
    } catch {
      // ignore
    }
    return settings?.defaultBasemap ?? 'Streets';
  });

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(BASEMAP_STORAGE_KEY);
      if (!saved && settings?.defaultBasemap) {
        setBasemap(settings.defaultBasemap);
      }
    } catch {
      // ignore
    }
  }, [settings?.defaultBasemap]);

  const handleSelectBasemap = (next: BasemapType) => {
    setBasemap(next);
    try {
      window.localStorage.setItem(BASEMAP_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  // Map UI states
  const [drawMode, setDrawMode] = useState(false);
  const [drawnBounds, setDrawnBounds] = useState<LatLngBoundsBox | null>(null);
  const [showDefectsLayer, setShowDefectsLayer] = useState(true);
  const [showHeatmapLayer, setShowHeatmapLayer] = useState(false);
  const [showRoutesLayer, setShowRoutesLayer] = useState(true);
  const [showLiveBusesLayer, setShowLiveBusesLayer] = useState(true);
  const [showBoundariesLayer, setShowBoundariesLayer] = useState(true);

  const [mapBounds, setMapBounds] = useState<LatLngBoundsBox | null>(null);
  const [cursorCoords, setCursorCoords] = useState({
    lat: settings?.mapCenterLat ?? 18.605,
    lng: settings?.mapCenterLng ?? 73.855,
  });

  const [selectedDefectId, setSelectedDefectId] = useState<string | null>(null);
  const [hoveredDefectId, setHoveredDefectId] = useState<string | null>(null);

  // Address geocode search (Nominatim, 600ms debounce)
  const [addressQuery, setAddressQuery] = useState('');
  const [addressResults, setAddressResults] = useState<NominatimResult[]>([]);
  const [addressStatus, setAddressStatus] = useState<string>('');
  const [addressLoading, setAddressLoading] = useState(false);

  useEffect(() => {
    const q = addressQuery.trim();
    if (q.length < 3) {
      setAddressResults([]);
      setAddressStatus('');
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      if (!navigator.onLine) {
        setAddressResults([]);
        setAddressStatus('Offline: address lookup unavailable.');
        return;
      }
      setAddressLoading(true);
      setAddressStatus('');
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=4&q=${encodeURIComponent(
            `${q}, Pune, Maharashtra`
          )}`,
          {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          }
        );
        if (res.status === 429) {
          setAddressStatus('Address search rate-limited; try again in a moment.');
          setAddressResults([]);
          return;
        }
        if (!res.ok) {
          throw new Error('Geocoder unavailable');
        }
        const data = (await res.json()) as NominatimResult[];
        setAddressResults(data);
        if (data.length === 0) {
          setAddressStatus('No matching places found.');
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setAddressResults([]);
          setAddressStatus('Address lookup unavailable offline or blocked.');
        }
      } finally {
        setAddressLoading(false);
      }
    }, 600);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [addressQuery]);

  // Date timeline slider across active dateRange
  const timelineDays = useMemo(() => {
    const start = parseISO(`${filters.dateRange.from}T00:00:00.000Z`);
    const end = parseISO(`${filters.dateRange.to}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
      return [toUtcDateString(new Date())];
    }
    return eachDayOfInterval({ start, end }).map(toUtcDateString);
  }, [filters.dateRange.from, filters.dateRange.to]);

  const [timelineIndex, setTimelineIndex] = useState(Math.max(0, timelineDays.length - 1));
  const [timelinePlaying, setTimelinePlaying] = useState(false);

  useEffect(() => {
    setTimelineIndex(Math.max(0, timelineDays.length - 1));
    setTimelinePlaying(false);
  }, [timelineDays.length, filters.dateRange.from, filters.dateRange.to]);

  useEffect(() => {
    if (!timelinePlaying) return;
    const timer = window.setInterval(() => {
      setTimelineIndex((prev) => {
        if (prev >= timelineDays.length - 1) {
          setTimelinePlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 850);
    return () => window.clearInterval(timer);
  }, [timelinePlaying, timelineDays.length]);

  const activeTimelineCutoff = timelineDays[Math.min(timelineIndex, timelineDays.length - 1)];

  // Combine global + local filters
  const filteredDefects = useMemo(() => {
    const globalList = filterDefectsByGlobal(defects, filters);
    const localRoad = roadFilter.trim().toLowerCase();
    return globalList.filter((d) => {
      if (!selectedTypes.includes(d.damageType)) return false;
      if (selectedSeverities.length > 0 && !selectedSeverities.includes(d.severity)) return false;
      if (selectedStatuses.length > 0 && !selectedStatuses.includes(d.status)) return false;
      if (d.confidence < minConfidence) return false;
      if (busFilter !== 'All' && d.busId !== busFilter) return false;
      if (activeTimelineCutoff && d.detectedAt.slice(0, 10) > activeTimelineCutoff) return false;
      if (localRoad && !d.roadName.toLowerCase().includes(localRoad)) return false;
      return true;
    });
  }, [
    defects,
    filters,
    roadFilter,
    selectedTypes,
    selectedSeverities,
    selectedStatuses,
    minConfidence,
    busFilter,
    activeTimelineCutoff,
  ]);

  // Handle ?focus=D-10482 deep link from Defects table "View on map"
  const focusParam = searchParams.get('focus');
  useEffect(() => {
    if (!focusParam || defects.length === 0) return;
    const found = defects.find((d) => d.id === focusParam);
    if (found) {
      setSelectedDefectId(found.id);
      window.setTimeout(() => {
        mapRef.current?.flyTo(found.lat, found.lng, 16);
      }, 200);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('focus');
          return next;
        },
        { replace: true }
      );
    }
  }, [focusParam, defects, setSearchParams]);

  // In map view = filtered defects inside current Leaflet bounds
  const visibleInMap = useMemo(() => {
    if (!mapBounds) return filteredDefects;
    return filteredDefects.filter((d) => isPointInBounds(d.lat, d.lng, mapBounds));
  }, [filteredDefects, mapBounds]);

  const visibleSeverityCounts = useMemo(
    () => countsBySeverity(visibleInMap),
    [visibleInMap]
  );

  // Drawn rectangle selection
  const drawnDefects = useMemo(() => {
    if (!drawnBounds) return [];
    return filteredDefects.filter((d) => isPointInBounds(d.lat, d.lng, drawnBounds));
  }, [filteredDefects, drawnBounds]);

  const drawnSeverityCounts = useMemo(
    () => countsBySeverity(drawnDefects),
    [drawnDefects]
  );

  const activeDefect = useMemo(
    () => defects.find((d) => d.id === selectedDefectId) || null,
    [defects, selectedDefectId]
  );

  const busRoutes: RouteLineSpec[] = useMemo(() => {
    if (!showRoutesLayer) return [];
    return Object.entries(BUS_ROUTE_POLYLINES)
      .filter(([devId]) => {
        if (busFilter === 'All') return true;
        const dev = devices.find((d) => d.id === devId);
        return dev?.busId === busFilter;
      })
      .map(([devId, stops], idx) => ({
        id: devId,
        points: stops.map((s) => [s.lat, s.lng] as [number, number]),
        color: idx === 0 ? '#14B8A6' : '#0F4C81',
        weight: 4,
        dashArray: '8 6',
      }));
  }, [showRoutesLayer, busFilter, devices]);

  const visibleLiveDevices = useMemo(() => {
    if (!showLiveBusesLayer) return [];
    return devices.filter((d) => busFilter === 'All' || d.busId === busFilter);
  }, [showLiveBusesLayer, devices, busFilter]);

  const handleMarkerSelect = useCallback((defect: DefectRecord) => {
    setSelectedDefectId(defect.id);
    const row = rowRefs.current[defect.id];
    row?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      addToast('error', 'Geolocation is not supported by this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        mapRef.current?.flyTo(pos.coords.latitude, pos.coords.longitude, 15);
        addToast('success', 'Centered map on your current location.');
      },
      () => {
        addToast('error', 'Location permission denied or unavailable.');
      },
      { timeout: 6000 }
    );
  };

  const handleFitResults = () => {
    const target = filteredDefects.length > 0 ? filteredDefects : defects;
    mapRef.current?.fitBounds(target.map((d) => [d.lat, d.lng]));
  };

  const handleReset = () => {
    setRoadFilter('');
    setSelectedTypes(ALL_DAMAGE_TYPES);
    setSelectedSeverities(['High', 'Medium', 'Low']);
    setSelectedStatuses(['New', 'Under review', 'Confirmed', 'Repaired']);
    setMinConfidence(settings?.minConfidence ?? 0.55);
    setBusFilter('All');
    setDrawnBounds(null);
    setDrawMode(false);
    setTimelineIndex(Math.max(0, timelineDays.length - 1));
    setTimelinePlaying(false);
    handleFitResults();
  };

  const toggleType = (type: DamageType) => {
    setSelectedTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const toggleSeverity = (sev: Severity) => {
    setSelectedSeverities((prev) =>
      prev.includes(sev) ? prev.filter((s) => s !== sev) : [...prev, sev]
    );
  };

  const toggleStatus = (st: DefectStatus) => {
    setSelectedStatuses((prev) =>
      prev.includes(st) ? prev.filter((s) => s !== st) : [...prev, st]
    );
  };

  const handleMarkReviewed = async (defect: DefectRecord) => {
    const targetStatus: DefectStatus =
      defect.status === 'New' ? 'Under review' : 'Confirmed';
    await updateDefect({ id: defect.id, status: targetStatus });
  };

  if (isLoading || !settings) {
    return <PageSkeleton cards={3} />;
  }

  const mapCenter: [number, number] =
    settings.autoCenterFleet && devices.length > 0
      ? [devices[0].lastPosition.lat, devices[0].lastPosition.lng]
      : [settings.mapCenterLat, settings.mapCenterLng];

  const distinctBuses = Array.from(new Set(devices.map((d) => d.busId)));

  return (
    <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-[760px]">
      {/* Left Filter Panel */}
      <section
        aria-label="GIS Filters"
        className="lg:col-span-3 bg-light-surface-bright dark:bg-dark-surface border-b lg:border-b-0 lg:border-r border-light-outline-variant dark:border-dark-outline-variant p-4 space-y-4 overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h1 className="font-title text-[16px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            Map filters
          </h1>
          <button
            type="button"
            onClick={handleReset}
            className="font-label text-[12px] font-medium text-light-primary dark:text-dark-primary hover:underline"
          >
            Reset
          </button>
        </div>

        {/* Address Search (Nominatim 600ms debounce) */}
        <div className="space-y-1.5 relative">
          <label
            htmlFor="nominatim-search"
            className="block font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant"
          >
            Jump to address
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-2.5 flex items-center text-light-outline pointer-events-none">
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <input
              id="nominatim-search"
              type="text"
              value={addressQuery}
              onChange={(e) => setAddressQuery(e.target.value)}
              placeholder="Find street or landmark..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface text-[13px]"
            />
          </div>
          {addressLoading && (
            <p className="text-[11px] text-light-on-surface-variant">Searching OpenStreetMap...</p>
          )}
          {addressStatus && (
            <p className="text-[11px] text-light-on-surface-variant">{addressStatus}</p>
          )}
          {addressResults.length > 0 && (
            <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-bright dark:bg-dark-surface-bright divide-y divide-light-outline-variant dark:divide-dark-outline-variant shadow-sm">
              {addressResults.map((item) => (
                <button
                  key={item.place_id}
                  type="button"
                  onClick={() => {
                    mapRef.current?.flyTo(parseFloat(item.lat), parseFloat(item.lon), 15);
                    setAddressResults([]);
                    setAddressQuery('');
                  }}
                  className="w-full text-left px-2.5 py-1.5 text-[12px] hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low flex items-start gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-light-primary" aria-hidden="true" />
                  <span className="line-clamp-2">{item.display_name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="road-filter"
            className="block font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant"
          >
            Road name
          </label>
          <input
            id="road-filter"
            type="text"
            value={roadFilter}
            onChange={(e) => setRoadFilter(e.target.value)}
            placeholder="Filter by road (e.g. Chakan MIDC, FC Rd)"
            className="w-full px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface text-[13px]"
          />
        </div>

        <div className="space-y-2">
          <p className="font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Damage type
          </p>
          <div className="space-y-1.5 text-[13px]">
            {ALL_DAMAGE_TYPES.map((type) => (
              <label key={type} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedTypes.includes(type)}
                  onChange={() => toggleType(type)}
                  className="rounded border-light-outline text-light-primary"
                />
                <span>{type}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Severity
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(['High', 'Medium', 'Low'] as Severity[]).map((sev) => {
              const active = selectedSeverities.includes(sev);
              return (
                <button
                  key={sev}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleSeverity(sev)}
                  className={`px-2.5 py-1 rounded-full font-label text-[12px] font-medium transition-colors ${
                    active
                      ? getSeverityBadgeClasses(sev)
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {sev}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p className="font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Status
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(['New', 'Under review', 'Confirmed', 'Repaired', 'Rejected'] as DefectStatus[]).map(
              (st) => {
                const active = selectedStatuses.includes(st);
                return (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleStatus(st)}
                    className={`px-2.5 py-1 rounded-full font-label text-[12px] font-medium transition-colors ${
                      active
                        ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    }`}
                  >
                    {st}
                  </button>
                );
              }
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="conf-slider"
              className="font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              Min confidence
            </label>
            <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary tabular-nums">
              {minConfidence.toFixed(2)}
            </span>
          </div>
          <input
            id="conf-slider"
            type="range"
            min="0.5"
            max="0.95"
            step="0.01"
            value={minConfidence}
            onChange={(e) => setMinConfidence(parseFloat(e.target.value))}
            className="w-full accent-brand-blue"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="bus-select"
            className="block font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant"
          >
            Bus
          </label>
          <select
            id="bus-select"
            value={busFilter}
            onChange={(e) => setBusFilter(e.target.value)}
            className="w-full px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface text-[13px]"
          >
            <option value="All">All buses ({distinctBuses.join(', ')})</option>
            {distinctBuses.map((bus) => (
              <option key={bus} value={bus}>
                {bus}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Center Real Leaflet GIS Map Canvas */}
      <section
        aria-label="Interactive GIS Map"
        className="lg:col-span-6 relative bg-light-surface-container-low dark:bg-dark-surface-container min-h-[560px] flex flex-col justify-between overflow-hidden"
      >
        <div className="absolute inset-0">
          <RoadMap
            ref={mapRef}
            defects={filteredDefects}
            center={mapCenter}
            zoom={settings.mapDefaultZoom}
            basemap={basemap}
            className="w-full h-full"
            showDefects={showDefectsLayer}
            enableClustering
            clusterRadiusPx={settings.clusterRadiusPx}
            showHeatmap={showHeatmapLayer}
            showBoundaries={showBoundariesLayer}
            routes={busRoutes}
            liveDevices={visibleLiveDevices}
            selectedDefectId={selectedDefectId}
            hoveredDefectId={hoveredDefectId}
            pulsingDefectIds={pulsingDefectIds}
            drawMode={drawMode}
            drawnBounds={drawnBounds}
            onDrawnBoundsChange={(box) => {
              setDrawnBounds(box);
              setDrawMode(false);
            }}
            onSelectDefect={handleMarkerSelect}
            onBoundsChange={setMapBounds}
            onCursorMove={setCursorCoords}
            showScale
          />
        </div>

        {/* Top Map Controls */}
        <div className="relative z-[450] p-3 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
          <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
            <div className="inline-flex p-0.5 rounded bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant shadow-sm">
              {(['Streets', 'Satellite', 'Light'] as const).map((bm) => (
                <button
                  key={bm}
                  type="button"
                  onClick={() => handleSelectBasemap(bm)}
                  className={`px-2.5 py-1 rounded-sm font-label text-[12px] font-medium transition-colors ${
                    basemap === bm
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {bm}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setDrawMode((v) => !v)}
              aria-pressed={drawMode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border font-label text-[12px] font-medium shadow-sm transition-colors ${
                drawMode
                  ? 'bg-light-primary-container dark:bg-dark-primary-container border-light-primary/40 text-light-on-primary-container dark:text-dark-on-primary-container'
                  : 'bg-light-surface-bright dark:bg-dark-surface-bright border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface'
              }`}
            >
              <Scan className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{drawMode ? 'Drag on map...' : 'Draw area'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowHeatmapLayer((v) => !v)}
              aria-pressed={showHeatmapLayer}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border font-label text-[12px] font-medium shadow-sm transition-colors ${
                showHeatmapLayer
                  ? 'bg-light-severity-medium-container dark:bg-dark-severity-medium-container border-light-severity-medium/40 text-light-on-severity-medium-container dark:text-dark-on-severity-medium-container'
                  : 'bg-light-surface-bright dark:bg-dark-surface-bright border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-severity-medium-fill" aria-hidden="true" />
              <span>Heatmap</span>
            </button>
          </div>

          {/* Zoom, Locate & Fit Controls */}
          <div className="flex flex-col gap-1.5 pointer-events-auto">
            <div className="flex flex-col rounded bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant shadow-sm overflow-hidden">
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => mapRef.current?.zoomIn()}
                className="w-8 h-8 inline-flex items-center justify-center hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => mapRef.current?.zoomOut()}
                className="w-8 h-8 inline-flex items-center justify-center hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant"
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Locate me"
                onClick={handleLocateMe}
                className="w-8 h-8 inline-flex items-center justify-center hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant"
              >
                <Crosshair className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Fit to results"
                onClick={handleFitResults}
                className="w-8 h-8 inline-flex items-center justify-center hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                <Maximize className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Active Marker Popup Card + Selected Area & Layers Cards */}
        <div className="relative z-[450] px-3 flex flex-wrap items-end justify-between gap-3 pointer-events-none">
          {activeDefect ? (
            <div className="w-72 bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md shadow-lg overflow-hidden pointer-events-auto">
              <div className="relative h-28">
                <SafeImage
                  src={activeDefect.imageUrl}
                  alt={`${activeDefect.damageType} ${activeDefect.id} on ${activeDefect.roadName}`}
                  className="w-full h-full object-cover"
                  fallbackLabel={activeDefect.id}
                />
                <div
                  className="absolute border-2 border-severity-high-fill rounded-sm"
                  style={{
                    left: `${activeDefect.bbox.x * 100}%`,
                    top: `${activeDefect.bbox.y * 100}%`,
                    width: `${activeDefect.bbox.w * 100}%`,
                    height: `${activeDefect.bbox.h * 100}%`,
                  }}
                >
                  <span className="absolute -top-5 left-0 px-1.5 py-0.5 bg-severity-high-fill text-light-on-primary font-mono text-[11px] rounded-sm whitespace-nowrap">
                    {activeDefect.damageType.split(' ')[0]} {activeDefect.confidence.toFixed(2)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDefectId(null)}
                  aria-label="Close popup"
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-slate-900/70 text-white inline-flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[13px] text-light-primary dark:text-dark-primary font-semibold">
                    {activeDefect.id}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-label text-[12px] font-medium ${getSeverityBadgeClasses(
                      activeDefect.severity
                    )}`}
                  >
                    {activeDefect.severity}
                  </span>
                </div>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono tabular-nums">
                  {activeDefect.lat.toFixed(4)}° N, {activeDefect.lng.toFixed(4)}° E ·{' '}
                  {activeDefect.busId}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate(`/defects/${activeDefect.id}${location.search}`)}
                    className="flex-1 text-center px-2.5 py-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[12px] font-medium hover:opacity-95"
                  >
                    Open details
                  </button>
                  <button
                    type="button"
                    disabled={
                      !permissions.canEditDefects ||
                      activeDefect.status === 'Confirmed' ||
                      activeDefect.status === 'Repaired' ||
                      activeDefect.status === 'Rejected'
                    }
                    title={
                      !permissions.canEditDefects
                        ? roleRestrictionTooltip('Engineer')
                        : activeDefect.status === 'New'
                        ? 'Move to Under review'
                        : 'Mark Confirmed'
                    }
                    onClick={() => void handleMarkReviewed(activeDefect)}
                    className="flex-1 px-2.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-[12px] font-medium hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {activeDefect.status === 'Confirmed' || activeDefect.status === 'Repaired'
                      ? activeDefect.status
                      : 'Mark reviewed'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div />
          )}

          {/* Layer Panel & Drawn Rectangle Selection Card */}
          <div className="space-y-2 pointer-events-auto">
            {drawnBounds && (
              <div className="bg-light-surface-bright dark:bg-dark-surface-bright border border-light-primary/40 rounded-md p-2.5 shadow-sm text-[12px] space-y-1.5 w-52">
                <div className="flex items-center justify-between">
                  <p className="font-label font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Area selection ({drawnDefects.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => setDrawnBounds(null)}
                    aria-label="Clear drawn area"
                    className="p-0.5 text-light-outline hover:text-light-error"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
                <p className="font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  High: {drawnSeverityCounts.High} · Med: {drawnSeverityCounts.Medium} · Low:{' '}
                  {drawnSeverityCounts.Low}
                </p>
                <button
                  type="button"
                  disabled={drawnDefects.length === 0}
                  onClick={() => {
                    exportDefectsCsv(drawnDefects, 'roadsense-area-selection.csv');
                    addToast('success', `Exported ${drawnDefects.length} defects from drawn area.`);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-[12px] font-medium disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Export CSV ({drawnDefects.length})
                </button>
              </div>
            )}

            <div className="bg-light-surface-bright dark:bg-dark-surface-bright border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-2.5 shadow-sm text-[12px] space-y-1">
              <p className="font-label font-semibold text-light-on-surface dark:text-dark-on-surface">
                Layers
              </p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDefectsLayer}
                  onChange={(e) => setShowDefectsLayer(e.target.checked)}
                  className="rounded text-light-primary"
                />
                <span>Defects</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showHeatmapLayer}
                  onChange={(e) => setShowHeatmapLayer(e.target.checked)}
                  className="rounded text-light-primary"
                />
                <span>Hotspots</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showRoutesLayer}
                  onChange={(e) => setShowRoutesLayer(e.target.checked)}
                  className="rounded text-light-primary"
                />
                <span>Bus routes</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showLiveBusesLayer}
                  onChange={(e) => setShowLiveBusesLayer(e.target.checked)}
                  className="rounded text-light-primary"
                />
                <span>Live bus positions</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBoundariesLayer}
                  onChange={(e) => setShowBoundariesLayer(e.target.checked)}
                  className="rounded text-light-primary"
                />
                <span>Area boundaries</span>
              </label>
            </div>
          </div>
        </div>

        {/* Bottom Time Slider & Live Coordinates Bar */}
        <div className="relative z-[450] m-3 p-2.5 rounded-md bg-light-surface-bright/95 dark:bg-dark-surface-bright/95 border border-light-outline-variant dark:border-dark-outline-variant shadow-sm space-y-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (timelineIndex >= timelineDays.length - 1) {
                  setTimelineIndex(0);
                }
                setTimelinePlaying((p) => !p);
              }}
              aria-label={timelinePlaying ? 'Pause date animation' : 'Play date animation'}
              className="w-7 h-7 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary inline-flex items-center justify-center shrink-0"
            >
              {timelinePlaying ? (
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
            <span className="font-label text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
              Timeline
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(0, timelineDays.length - 1)}
              value={Math.min(timelineIndex, Math.max(0, timelineDays.length - 1))}
              onChange={(e) => {
                setTimelinePlaying(false);
                setTimelineIndex(parseInt(e.target.value, 10));
              }}
              aria-label="Filter detections by date"
              className="flex-1 accent-brand-blue"
            />
            <span className="font-mono text-[12px] text-light-on-surface dark:text-dark-on-surface tabular-nums shrink-0">
              Up to {formatShortDate(activeTimelineCutoff)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono tabular-nums">
            <span>
              Cursor: {cursorCoords.lat.toFixed(4)}° N, {cursorCoords.lng.toFixed(4)}° E
            </span>
            <span>{filteredDefects.length} matching filter</span>
          </div>
        </div>
      </section>

      {/* Right Panel: Live List in Current Map View */}
      <aside
        aria-label="Defects in current map view"
        className="lg:col-span-3 bg-light-surface-bright dark:bg-dark-surface border-t lg:border-t-0 lg:border-l border-light-outline-variant dark:border-dark-outline-variant flex flex-col max-h-[760px]"
      >
        <header className="p-4 border-b border-light-outline-variant dark:border-dark-outline-variant space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-[16px] font-semibold text-light-on-surface dark:text-dark-on-surface">
              In map view
            </h2>
            <span
              data-testid="in-map-count"
              className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums"
            >
              {visibleInMap.length} defects
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="px-2 py-1 rounded bg-light-severity-high-container dark:bg-dark-severity-high-container text-light-on-severity-high-container dark:text-dark-on-severity-high-container font-mono text-[12px] tabular-nums">
              {visibleSeverityCounts.High} High
            </div>
            <div className="px-2 py-1 rounded bg-light-severity-medium-container dark:bg-dark-severity-medium-container text-light-on-severity-medium-container dark:text-dark-on-severity-medium-container font-mono text-[12px] tabular-nums">
              {visibleSeverityCounts.Medium} Med
            </div>
            <div className="px-2 py-1 rounded bg-light-severity-low-container dark:bg-dark-severity-low-container text-light-on-severity-low-container dark:text-dark-on-severity-low-container font-mono text-[12px] tabular-nums">
              {visibleSeverityCounts.Low} Low
            </div>
          </div>
        </header>

        <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant overflow-y-auto flex-1">
          {visibleInMap.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No defects inside the current map bounds.
              </p>
              <button
                type="button"
                onClick={handleFitResults}
                className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary text-[12px] font-medium"
              >
                Fit map to results
              </button>
            </div>
          ) : (
            visibleInMap.map((defect) => {
              const isSelected = selectedDefectId === defect.id;
              return (
                <div
                  key={defect.id}
                  ref={(el) => {
                    rowRefs.current[defect.id] = el;
                  }}
                  onMouseEnter={() => setHoveredDefectId(defect.id)}
                  onMouseLeave={() => setHoveredDefectId(null)}
                  className={`p-3 transition-colors ${
                    isSelected
                      ? 'bg-light-primary-container/25 dark:bg-dark-primary-container/30'
                      : 'hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container-low/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDefectId(defect.id);
                        mapRef.current?.flyTo(defect.lat, defect.lng, 15);
                      }}
                      className="font-mono text-[13px] text-light-primary dark:text-dark-primary font-semibold hover:underline"
                    >
                      {defect.id}
                    </button>
                    <span
                      className={`px-2 py-0.5 rounded-full font-label text-[12px] font-medium ${getSeverityBadgeClasses(
                        defect.severity
                      )}`}
                    >
                      {defect.severity}
                    </span>
                  </div>
                  <p className="text-[13px] text-light-on-surface dark:text-dark-on-surface mt-0.5">
                    {defect.damageType} · {defect.roadName}
                  </p>
                  <div className="flex items-center justify-between mt-1">
                    <span className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      Conf {defect.confidence.toFixed(2)} · {defect.busId}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/defects/${defect.id}${location.search}`)}
                      className="font-label text-[11px] font-medium text-light-primary dark:text-dark-primary hover:underline"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </main>
  );
};
