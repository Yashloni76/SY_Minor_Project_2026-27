import type { GpsTrackPoint } from '../types/roadsense';

const EARTH_RADIUS_METERS = 6371000;

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export function trackDistanceKm(track: ReadonlyArray<{ lat: number; lng: number }>): number {
  if (track.length < 2) return 0;
  let meters = 0;
  for (let i = 1; i < track.length; i += 1) {
    meters += haversineMeters(
      track[i - 1].lat,
      track[i - 1].lng,
      track[i].lat,
      track[i].lng
    );
  }
  return meters / 1000;
}

export interface InterpolatedTrackResult {
  lat: number;
  lng: number;
  speedKmh: number;
  timestamp: string;
  km: number;
  splitIndex: number;
}

export function interpolateTrackPoint(
  track: ReadonlyArray<GpsTrackPoint>,
  progressPct: number
): InterpolatedTrackResult {
  if (track.length === 0) {
    return {
      lat: 18.605,
      lng: 73.855,
      speedKmh: 0,
      timestamp: new Date().toISOString(),
      km: 0,
      splitIndex: 0,
    };
  }
  if (track.length === 1) {
    return {
      lat: track[0].lat,
      lng: track[0].lng,
      speedKmh: track[0].speedKmh,
      timestamp: track[0].timestamp,
      km: 0,
      splitIndex: 0,
    };
  }

  const clamped = Math.max(0, Math.min(100, progressPct)) / 100;
  const cumDistances: number[] = [0];
  for (let i = 1; i < track.length; i += 1) {
    const seg = haversineMeters(
      track[i - 1].lat,
      track[i - 1].lng,
      track[i].lat,
      track[i].lng
    );
    cumDistances.push(cumDistances[i - 1] + seg);
  }

  const totalMeters = cumDistances[cumDistances.length - 1];
  const targetMeters = clamped * totalMeters;

  if (totalMeters === 0) {
    return {
      lat: track[0].lat,
      lng: track[0].lng,
      speedKmh: track[0].speedKmh,
      timestamp: track[0].timestamp,
      km: 0,
      splitIndex: 0,
    };
  }

  let idx = 0;
  while (idx < track.length - 2 && cumDistances[idx + 1] < targetMeters) {
    idx += 1;
  }

  const segStart = cumDistances[idx];
  const segLen = Math.max(0.0001, cumDistances[idx + 1] - segStart);
  const localT = Math.max(0, Math.min(1, (targetMeters - segStart) / segLen));

  const p0 = track[idx];
  const p1 = track[idx + 1];
  const t0 = new Date(p0.timestamp).getTime();
  const t1 = new Date(p1.timestamp).getTime();

  return {
    lat: p0.lat + (p1.lat - p0.lat) * localT,
    lng: p0.lng + (p1.lng - p0.lng) * localT,
    speedKmh: Math.round(p0.speedKmh + (p1.speedKmh - p0.speedKmh) * localT),
    timestamp: new Date(t0 + (t1 - t0) * localT).toISOString(),
    km: targetMeters / 1000,
    splitIndex: idx,
  };
}

export interface LatLngBoundsBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export function isPointInBounds(
  lat: number,
  lng: number,
  bounds: LatLngBoundsBox
): boolean {
  return (
    lat >= bounds.south &&
    lat <= bounds.north &&
    lng >= bounds.west &&
    lng <= bounds.east
  );
}
