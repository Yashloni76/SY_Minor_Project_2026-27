# RoadSense — Municipal GIS Road Damage Inspection Platform

RoadSense is a municipal road-damage inspection and fleet-sync dashboard designed for city public works departments. Transit buses equipped with edge AI vision devices (Jetson Orin Nano) continuously detect four pavement damage classes—**Pothole**, **Longitudinal crack**, **Transverse crack**, and **Alligator crack**—and sync geotagged detection batches into an interactive GIS workflow.

## Quick Start

```bash
npm install
npm run dev
```

Run verification checks:

```bash
npm test         # Vitest unit tests (geo, deduplication, priority score, selectors, import/workflow)
npm run lint     # Strict TypeScript check (tsc --noEmit)
npm run build    # Production Vite bundle
```

## Environment Variables

Copy `.env.example` to `.env` to configure data mode:

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_DATA_MODE` | `mock` | `mock` persists all workspace data in `localStorage` (`roadsense_state_v3_pune`); `api` talks to a live REST backend. |
| `VITE_API_BASE_URL` | `http://localhost:8000` | Base URL for the FastAPI / PostGIS backend when `VITE_DATA_MODE=api`. |

## Demo Accounts & Role-Based Access Control (RBAC)

Authentication is required before entering the dashboard. In `mock` mode, three role presets are built in:

| Role | Email | Password | Capabilities |
| --- | --- | --- | --- |
| **Admin** | `arjun.mehta@roadsense.gov.in` | `roadsense-admin` | Full access: Settings, Users CRUD, data reset, purge, triage, sync, imports |
| **Engineer** | `priya.nair@roadsense.gov.in` | `roadsense-engineer` | Defect status updates, review queue, notes, imports, device sync, report schedules |
| **Viewer** | `vikram.rao@roadsense.gov.in` | `roadsense-viewer` | Read-only inspection, map exploration, CSV/JSON/PDF exports |

## Folder Structure

```text
public/
  sample-events.json         # 30 valid v2 DefectRecord events for testing JSON import & dedup
src/
  api/                       # DataSource interface, localStorage mockSource, REST httpSource
  components/                # AppShell, RoadMap (Leaflet), ImportEventsModal, ErrorBoundary, Toasts
  data/                      # Seed dataset, municipal ward GeoJSON polygons, route constants
  hooks/                     # TanStack Query + URL global filter hooks
  providers/                 # AppDataProvider (QueryClient, auth session, theme, live Demo simulator)
  schemas/                   # Strict Zod v2 schemas for defects, devices, trips, settings, schedules
  selectors/                 # Pure analytics, KPIs, priority score, review queue, notifications
  sim/                       # Edge simulator (route detections, telemetry, batch upload + backoff)
  tests/                     # Vitest unit test suite
  types/                     # TypeScript types derived from Zod schemas
  utils/                     # Haversine geo, UTC date formatting, workflow rules, import/export, RBAC
  views/                     # Routed pages (Login, Overview, LiveMap, Defects, Detail, Review, Trips, Devices, Reports, Settings)
```

## Demo Mode (Edge Bus Simulator)

Toggle **Demo mode** from the **Devices & Sync** page or **Overview** banner to simulate active transit buses moving along Pune & Chakan MIDC corridors:
- Online devices generate realistic detections into their local buffer queues every 4–8 seconds while fluctuating CPU, GPU, and inference FPS telemetry.
- Batches upload automatically according to the configured **Sync interval** and **Batch size**, with ~10% transient upload failure and exponential backoff retries logged in **Batch Sync History**.
- Toggle **Simulate network drop** on any device to queue detections locally offline, then click **Restore network** or **Force sync** to watch the batch flush into the live map and KPIs.

## Data Schema (`DefectRecord` v2)

All timestamps are stored as ISO 8601 UTC strings and formatted at render time. Bounding boxes are normalized `[0..1]`.

```json
{
  "id": "D-10482",
  "damageType": "Pothole",
  "severity": "High",
  "confidence": 0.94,
  "roadName": "Chakan MIDC Phase II Rd",
  "lat": 18.7565,
  "lng": 73.8520,
  "detectedAt": "2026-12-14T08:12:00.000Z",
  "busId": "BUS-017",
  "deviceId": "DEV-01",
  "status": "New",
  "imageUrl": "/frames/pothole.svg",
  "bbox": { "x": 0.24, "y": 0.42, "w": 0.34, "h": 0.28 },
  "mergedCount": 3,
  "estimatedAreaM2": 0.48,
  "notes": "Deep asphalt crater in left bus lane.",
  "statusHistory": [
    { "status": "New", "at": "2026-12-14T08:12:00.000Z", "by": "DEV-01 Edge Sync" }
  ],
  "inReviewQueue": false
}
```

## Backend REST API Contract (`VITE_DATA_MODE=api`)

When pointed at a FastAPI + PostGIS backend (`VITE_API_BASE_URL`), `src/api/httpSource.ts` calls and Zod-validates the following endpoints:

| Method & Path | Purpose |
| --- | --- |
| `POST /api/auth/login` | Authenticate `{ email, password }`, returning `{ token, user, issuedAt }` |
| `GET /api/events` | List `DefectRecord[]` (supports optional `from`, `to`, `q`, `type`, `severity`, `status`, `busId`) |
| `POST /api/events/batch` | Ingest a batch of edge detections with server-side spatial deduplication |
| `PATCH /api/events/:id` | Update defect `status`, `notes`, `damageType`, `inReviewQueue`, or `reviewedAt` |
| `POST /api/events/bulk` | Bulk update workflow status for `{ ids, status, actorName }` |
| `GET /api/devices` | Fetch `{ devices: EdgeDevice[], syncLogs: SyncLogEntry[] }` |
| `POST /api/devices/:id/sync` | Trigger immediate batch upload on an online edge device |
| `GET /api/trips` | List GPS-tracked `BusTrip[]` corridors |
| `POST /api/trips` | Upload a parsed GPX trip corridor |
| `GET /api/settings` / `PUT /api/settings` | Read and persist `AppSettings` |
| `GET /api/users` / `POST /api/users` / `PATCH /api/users/:id` / `DELETE /api/users/:id` | Admin team management |
| `GET /api/schedules` / `POST /api/schedules` / `DELETE /api/schedules/:id` | Manage recurring report schedules |
