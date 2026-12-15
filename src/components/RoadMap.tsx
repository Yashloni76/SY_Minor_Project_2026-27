import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { createCanvasHeatLayer, type HeatPointTuple } from './CanvasHeatLayer';
import {
  Circle,
  GeoJSON,
  MapContainer,
  Marker,
  Polyline,
  Rectangle,
  ScaleControl,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import { WifiOff } from 'lucide-react';
import { MUNICIPAL_WARDS_GEOJSON } from '../data/wardsGeoJson';
import type { BasemapType, DamageType, DefectRecord, EdgeDevice, Severity } from '../types/roadsense';
import { getSeverityColorHex } from '../utils/badges';
import { formatRelativeTime } from '../utils/dates';
import type { LatLngBoundsBox } from '../utils/geo';

export interface RoadMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  flyTo: (lat: number, lng: number, zoom?: number) => void;
  fitBounds: (points: Array<[number, number]>) => void;
}

export interface RouteLineSpec {
  id: string;
  points: Array<[number, number]>;
  color: string;
  weight?: number;
  dashArray?: string;
  label?: string;
}

export interface CustomPinSpec {
  id: string;
  lat: number;
  lng: number;
  label: string;
  bgColor?: string;
  subLabel?: string;
}

export interface RoadMapProps {
  defects: DefectRecord[];
  center?: [number, number];
  zoom?: number;
  basemap?: BasemapType;
  className?: string;
  interactive?: boolean;
  showDefects?: boolean;
  enableClustering?: boolean;
  clusterRadiusPx?: number;
  showHeatmap?: boolean;
  showBoundaries?: boolean;
  routes?: RouteLineSpec[];
  liveDevices?: EdgeDevice[];
  customPins?: CustomPinSpec[];
  radiusCircle?: { lat: number; lng: number; radiusMeters: number };
  selectedDefectId?: string | null;
  hoveredDefectId?: string | null;
  pulsingDefectIds?: string[];
  drawMode?: boolean;
  drawnBounds?: LatLngBoundsBox | null;
  onDrawnBoundsChange?: (bounds: LatLngBoundsBox | null) => void;
  onSelectDefect?: (defect: DefectRecord) => void;
  onBoundsChange?: (bounds: LatLngBoundsBox) => void;
  onCursorMove?: (coords: { lat: number; lng: number }) => void;
  showScale?: boolean;
}

const TILE_CONFIG: Record<BasemapType, { url: string; attribution: string }> = {
  Streets: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  },
  Satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
  },
  Light: {
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
  },
};

function damageGlyphSvg(type: DamageType): string {
  switch (type) {
    case 'Pothole':
      return '<circle cx="8" cy="8" r="3" fill="white" />';
    case 'Alligator crack':
      return '<path d="M4 5 L8 8 L12 5 M8 8 L5 12 M8 8 L11 12" stroke="white" stroke-width="1.6" fill="none" stroke-linecap="round"/>';
    case 'Longitudinal crack':
      return '<path d="M8 3 L7 8 L9 13" stroke="white" stroke-width="1.8" fill="none" stroke-linecap="round"/>';
    case 'Transverse crack':
      return '<path d="M3 8 L8 7 L13 9" stroke="white" stroke-width="1.8" fill="none" stroke-linecap="round"/>';
  }
}

function createDefectDivIcon(
  severity: Severity,
  damageType: DamageType,
  isSelected: boolean,
  isHovered: boolean,
  isPulsing: boolean
): L.DivIcon {
  const fill = getSeverityColorHex(severity);
  const size = isSelected ? 26 : isHovered ? 24 : 20;
  const ring = isSelected
    ? 'box-shadow: 0 0 0 4px rgba(15,76,129,0.35), 0 2px 6px rgba(15,23,42,0.35);'
    : isHovered
    ? 'box-shadow: 0 0 0 4px rgba(20,184,166,0.45), 0 2px 6px rgba(15,23,42,0.35);'
    : 'box-shadow: 0 1px 4px rgba(15,23,42,0.35);';
  const pulseClass = isPulsing ? 'roadsense-marker-pulse' : '';
  const sevRank = severity === 'High' ? 3 : severity === 'Medium' ? 2 : 1;

  return L.divIcon({
    className: 'roadsense-div-icon',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div data-sev-rank="${sevRank}" class="${pulseClass}" style="width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:2px solid #ffffff;display:flex;align-items:center;justify-content:center;${ring}">
      <svg width="${Math.round(size * 0.65)}" height="${Math.round(size * 0.65)}" viewBox="0 0 16 16">${damageGlyphSvg(damageType)}</svg>
    </div>`,
  });
}

function createBusDivIcon(label: string, subLabel: string, bgColor = '#0F4C81'): L.DivIcon {
  return L.divIcon({
    className: 'roadsense-div-icon',
    iconSize: [110, 40],
    iconAnchor: [55, 16],
    html: `<div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
      <div style="padding:3px 9px;border-radius:9999px;background:${bgColor};color:#ffffff;border:2px solid #ffffff;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(15,23,42,0.35);">${label}</div>
      ${
        subLabel
          ? `<div style="margin-top:2px;padding:1px 6px;border-radius:4px;background:rgba(15,23,42,0.82);color:#f8fafc;font-size:9px;font-weight:500;white-space:nowrap;">${subLabel}</div>`
          : ''
      }
    </div>`,
  });
}

interface LeafletClusterLike {
  getChildCount(): number;
  getAllChildMarkers(): L.Marker[];
}

function createClusterIcon(cluster: LeafletClusterLike): L.DivIcon {
  const count = cluster.getChildCount();
  let worstRank = 1;
  for (const m of cluster.getAllChildMarkers()) {
    const html = (m.options.icon as L.DivIcon | undefined)?.options?.html;
    if (typeof html === 'string') {
      if (html.includes('data-sev-rank="3"')) {
        worstRank = 3;
        break;
      }
      if (html.includes('data-sev-rank="2"')) {
        worstRank = Math.max(worstRank, 2);
      }
    }
  }
  const color = worstRank === 3 ? '#DC2626' : worstRank === 2 ? '#F97316' : '#0F4C81';
  const dim = count >= 50 ? 38 : count >= 10 ? 34 : 30;
  return L.divIcon({
    className: 'roadsense-div-icon',
    iconSize: [dim, dim],
    iconAnchor: [dim / 2, dim / 2],
    html: `<div style="width:${dim}px;height:${dim}px;border-radius:9999px;background:${color};color:#ffffff;border:2.5px solid #ffffff;display:flex;align-items:center;justify-content:center;font-family:'JetBrains Mono',monospace;font-size:11px;font-weight:700;box-shadow:0 2px 8px rgba(15,23,42,0.35);">${count}</div>`,
  });
}

const HeatmapOverlay: React.FC<{ defects: DefectRecord[]; visible: boolean }> = ({
  defects,
  visible,
}) => {
  const map = useMap();

  useEffect(() => {
    if (!visible || defects.length === 0) return;
    const points: HeatPointTuple[] = defects.map((d) => {
      const sevWeight = d.severity === 'High' ? 1.0 : d.severity === 'Medium' ? 0.68 : 0.4;
      const intensity = Math.min(1, sevWeight * d.confidence);
      return [d.lat, d.lng, intensity];
    });

    const layer = createCanvasHeatLayer(points, {
      radius: 30,
      blur: 22,
      minOpacity: 0.35,
      gradient: { 0.2: '#FACC15', 0.55: '#F97316', 0.85: '#DC2626', 1.0: '#991B1B' },
    });
    layer.addTo(map);
    return () => {
      map.removeLayer(layer);
    };
  }, [map, defects, visible]);

  return null;
};

const MapBridge: React.FC<{
  mapRef: React.MutableRefObject<L.Map | null>;
  center: [number, number];
  zoom: number;
  drawMode: boolean;
  onBoundsChange?: (bounds: LatLngBoundsBox) => void;
  onCursorMove?: (coords: { lat: number; lng: number }) => void;
  onDrawnBoundsChange?: (bounds: LatLngBoundsBox | null) => void;
}> = ({
  mapRef,
  center,
  zoom,
  drawMode,
  onBoundsChange,
  onCursorMove,
  onDrawnBoundsChange,
}) => {
  const map = useMap();
  const dragStartRef = useRef<L.LatLng | null>(null);
  const [previewBounds, setPreviewBounds] = useState<LatLngBoundsBox | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    mapRef.current = map;
    const emitBounds = () => {
      if (!onBoundsChange) return;
      const b = map.getBounds();
      onBoundsChange({
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
      });
    };
    const timer = window.setTimeout(() => {
      map.invalidateSize();
      emitBounds();
    }, 120);
    return () => {
      window.clearTimeout(timer);
      if (mapRef.current === map) mapRef.current = null;
    };
  }, [map, mapRef, onBoundsChange]);

  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      return;
    }
    map.setView(center, zoom, { animate: true });
  }, [map, center[0], center[1], zoom]);

  useEffect(() => {
    const container = map.getContainer();
    if (drawMode) {
      map.dragging.disable();
      container.style.cursor = 'crosshair';
    } else {
      map.dragging.enable();
      container.style.cursor = '';
      dragStartRef.current = null;
      setPreviewBounds(null);
    }
    return () => {
      map.dragging.enable();
      container.style.cursor = '';
    };
  }, [map, drawMode]);

  useMapEvents({
    moveend() {
      if (!onBoundsChange) return;
      const b = map.getBounds();
      onBoundsChange({
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
      });
    },
    zoomend() {
      if (!onBoundsChange) return;
      const b = map.getBounds();
      onBoundsChange({
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
      });
    },
    mousemove(e) {
      onCursorMove?.({
        lat: Number(e.latlng.lat.toFixed(5)),
        lng: Number(e.latlng.lng.toFixed(5)),
      });
      if (drawMode && dragStartRef.current) {
        const s = dragStartRef.current;
        setPreviewBounds({
          south: Math.min(s.lat, e.latlng.lat),
          west: Math.min(s.lng, e.latlng.lng),
          north: Math.max(s.lat, e.latlng.lat),
          east: Math.max(s.lng, e.latlng.lng),
        });
      }
    },
    mousedown(e) {
      if (!drawMode) return;
      dragStartRef.current = e.latlng;
      setPreviewBounds({
        south: e.latlng.lat,
        west: e.latlng.lng,
        north: e.latlng.lat,
        east: e.latlng.lng,
      });
    },
    mouseup(e) {
      if (!drawMode || !dragStartRef.current) return;
      const s = dragStartRef.current;
      dragStartRef.current = null;
      const box: LatLngBoundsBox = {
        south: Math.min(s.lat, e.latlng.lat),
        west: Math.min(s.lng, e.latlng.lng),
        north: Math.max(s.lat, e.latlng.lat),
        east: Math.max(s.lng, e.latlng.lng),
      };
      setPreviewBounds(null);
      if (Math.abs(box.north - box.south) > 0.0002 && Math.abs(box.east - box.west) > 0.0002) {
        onDrawnBoundsChange?.(box);
      }
    },
  });

  if (!previewBounds) return null;
  return (
    <Rectangle
      bounds={[
        [previewBounds.south, previewBounds.west],
        [previewBounds.north, previewBounds.east],
      ]}
      pathOptions={{
        color: '#0F4C81',
        weight: 2,
        dashArray: '6 4',
        fillColor: '#0F4C81',
        fillOpacity: 0.14,
      }}
    />
  );
};

export const RoadMap = React.forwardRef<RoadMapHandle, RoadMapProps>(
  (
    {
      defects,
      center = [18.605, 73.855],
      zoom = 11,
      basemap = 'Streets',
      className = 'w-full h-full min-h-[320px]',
      interactive = true,
      showDefects = true,
      enableClustering = true,
      clusterRadiusPx = 48,
      showHeatmap = false,
      showBoundaries = false,
      routes = [],
      liveDevices = [],
      customPins = [],
      radiusCircle,
      selectedDefectId = null,
      hoveredDefectId = null,
      pulsingDefectIds = [],
      drawMode = false,
      drawnBounds = null,
      onDrawnBoundsChange,
      onSelectDefect,
      onBoundsChange,
      onCursorMove,
      showScale = true,
    },
    ref
  ) => {
    const mapInstanceRef = useRef<L.Map | null>(null);
    const [tilesOffline, setTilesOffline] = useState(false);

    useImperativeHandle(
      ref,
      () => ({
        zoomIn: () => mapInstanceRef.current?.zoomIn(),
        zoomOut: () => mapInstanceRef.current?.zoomOut(),
        flyTo: (lat, lng, targetZoom) => {
          const map = mapInstanceRef.current;
          if (!map) return;
          map.flyTo([lat, lng], targetZoom ?? Math.max(map.getZoom(), 15), { duration: 0.6 });
        },
        fitBounds: (points) => {
          const map = mapInstanceRef.current;
          if (!map || points.length === 0) return;
          if (points.length === 1) {
            map.setView(points[0], 15);
            return;
          }
          const bounds = L.latLngBounds(points);
          map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
        },
      }),
      []
    );

    const tileSpec = TILE_CONFIG[basemap];

    const markerElements = useMemo(
      () =>
        defects.map((defect) => (
          <Marker
            key={defect.id}
            position={[defect.lat, defect.lng]}
            icon={createDefectDivIcon(
              defect.severity,
              defect.damageType,
              selectedDefectId === defect.id,
              hoveredDefectId === defect.id,
              pulsingDefectIds.includes(defect.id)
            )}
            eventHandlers={{
              click: () => onSelectDefect?.(defect),
            }}
          >
            <Tooltip direction="top" offset={[0, -10]}>
              <span className="font-mono text-[11px] font-semibold">{defect.id}</span> ·{' '}
              {defect.damageType} ({defect.severity})
            </Tooltip>
          </Marker>
        )),
      [defects, selectedDefectId, hoveredDefectId, pulsingDefectIds, onSelectDefect]
    );

    return (
      <div className={`relative ${className}`} data-testid="roadsense-leaflet-map">
        {tilesOffline && (
          <div
            role="status"
            className="absolute top-2 left-1/2 -translate-x-1/2 z-[500] px-3 py-1.5 rounded bg-light-status-confirmed-container dark:bg-dark-status-confirmed-container text-light-on-status-confirmed-container dark:text-dark-on-status-confirmed-container border border-light-status-confirmed/40 shadow text-[12px] font-label font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Map tiles unavailable offline; markers still shown</span>
          </div>
        )}

        <MapContainer
          center={center}
          zoom={zoom}
          preferCanvas
          zoomControl={false}
          dragging={interactive}
          scrollWheelZoom={interactive}
          doubleClickZoom={interactive}
          boxZoom={interactive}
          keyboard={interactive}
          className="w-full h-full min-h-[inherit] bg-light-surface-container-low dark:bg-dark-surface-container"
        >
          <TileLayer
            key={basemap}
            url={tileSpec.url}
            attribution={tileSpec.attribution}
            eventHandlers={{
              tileerror: () => setTilesOffline(true),
              tileload: () => setTilesOffline(false),
            }}
          />

          {showScale && <ScaleControl position="bottomright" imperial={false} />}

          <MapBridge
            mapRef={mapInstanceRef}
            center={center}
            zoom={zoom}
            drawMode={drawMode}
            onBoundsChange={onBoundsChange}
            onCursorMove={onCursorMove}
            onDrawnBoundsChange={onDrawnBoundsChange}
          />

          {showBoundaries && (
            <GeoJSON
              data={MUNICIPAL_WARDS_GEOJSON}
              style={{
                color: '#64748B',
                weight: 1.5,
                dashArray: '6 4',
                fillColor: '#0F4C81',
                fillOpacity: 0.06,
              }}
              onEachFeature={(feature, layer) => {
                const props = feature.properties as { name?: string; corridors?: string } | undefined;
                if (props?.name) {
                  layer.bindTooltip(`${props.name} (${props.corridors || ''})`, {
                    sticky: true,
                  });
                }
              }}
            />
          )}

          {routes.map((route) => (
            <Polyline
              key={route.id}
              positions={route.points}
              pathOptions={{
                color: route.color,
                weight: route.weight ?? 4,
                dashArray: route.dashArray,
                opacity: 0.9,
              }}
            />
          ))}

          {radiusCircle && (
            <Circle
              center={[radiusCircle.lat, radiusCircle.lng]}
              radius={radiusCircle.radiusMeters}
              pathOptions={{
                color: '#0F4C81',
                weight: 1.5,
                dashArray: '5 4',
                fillColor: '#0F4C81',
                fillOpacity: 0.08,
              }}
            />
          )}

          {drawnBounds && (
            <Rectangle
              bounds={[
                [drawnBounds.south, drawnBounds.west],
                [drawnBounds.north, drawnBounds.east],
              ]}
              pathOptions={{
                color: '#0F4C81',
                weight: 2,
                dashArray: '6 4',
                fillColor: '#0F4C81',
                fillOpacity: 0.14,
              }}
            />
          )}

          <HeatmapOverlay defects={defects} visible={showDefects && showHeatmap} />

          {showDefects &&
            (enableClustering ? (
              <MarkerClusterGroup
                chunkedLoading
                maxClusterRadius={clusterRadiusPx}
                iconCreateFunction={createClusterIcon}
              >
                {markerElements}
              </MarkerClusterGroup>
            ) : (
              markerElements
            ))}

          {liveDevices.map((dev) => (
            <Marker
              key={dev.id}
              position={[dev.lastPosition.lat, dev.lastPosition.lng]}
              icon={createBusDivIcon(
                dev.busId,
                `Last seen ${formatRelativeTime(dev.lastSeenAt)}`,
                dev.online ? '#0F4C81' : '#904D00'
              )}
              zIndexOffset={400}
            />
          ))}

          {customPins.map((pin) => (
            <Marker
              key={pin.id}
              position={[pin.lat, pin.lng]}
              icon={createBusDivIcon(pin.label, pin.subLabel || '', pin.bgColor || '#0F4C81')}
              zIndexOffset={500}
            />
          ))}
        </MapContainer>
      </div>
    );
  }
);

RoadMap.displayName = 'RoadMap';
