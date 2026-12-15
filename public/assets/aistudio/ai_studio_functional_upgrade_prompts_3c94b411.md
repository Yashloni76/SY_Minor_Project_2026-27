# RoadSense: AI Studio prompt pack to make the frontend functional

## What your current zip actually is (so you know what the prompts fix)

- **Stack:** Vite, React 19, TypeScript, Tailwind v4. All state lives in `App.tsx`. No router, no backend, no `fetch`.
- **The map is fake.** It is hand-drawn SVG that uses `mapX` and `mapY` pixel positions, not real latitude and longitude. There is no Leaflet.
- **Nothing persists** except the theme. Reload the page and every status change, note, setting and invited user is lost.
- **Several numbers are hard-coded:** Overview totals use `214 + delta`, the review badge starts at 86, "34 reviewed today", the notifications, and the sync-log timestamps (`'15 Dec, 09:00'`). Reports multiply a fixed corridor list by a number. There are only 12 mock defects.
- **Settings are mostly ignored.** Only `defaultBasemap` reaches another screen.
- **Login accepts any email**, and `isAuthenticated` starts as `true`.
- **Dead buttons:** "Schedule report" confirm does nothing (`onConfirmSchedule={() => {}}`), and "Export PDF" is only `window.print()`.
- **Unused dependencies:** `@google/genai`, `express` and `dotenv`.

## How to use this pack

1. Open your project in AI Studio and paste the **Master prompt** first, as the first message.
2. Then paste **Phase 1 to 6 one at a time**. After each phase run `npm run lint` and `npm run build`, test the acceptance checks, and only then paste the next phase. Pasting everything at once usually breaks the app.
3. If a phase breaks something, reply: "Fix the regression without changing the design, then re-run lint and build."

---

## MASTER PROMPT (paste first)

```text
You are upgrading an existing React 19 + Vite + TypeScript + Tailwind v4 app called "RoadSense" from a static mock UI into a fully functional frontend. Read the whole repo before changing anything.

PRODUCT CONTEXT
RoadSense is a GIS dashboard for municipal road engineers. Public buses carry a camera and an onboard laptop (the "edge device") that runs AI to detect ROAD DAMAGE ONLY: potholes, longitudinal cracks, transverse cracks and alligator cracks. Each detection gets GPS and time, is merged with duplicates, stored offline on the laptop, and uploaded when internet is available. This dashboard shows what the buses found, lets engineers verify detections and rank repairs, and monitors device sync.

HARD SCOPE RULES
- Road damage only. Do NOT add traffic density, vehicle counting, number plates, accident detection, driver monitoring, live video streaming, payments, a mobile app or a chatbot.
- Keep the existing Stitch design: colours, fonts, spacing, layout and the Tailwind tokens in src/index.css. Do not restyle screens. New UI must reuse the same tokens and components.
- Keep the folder /design untouched.

ENGINEERING RULES
- TypeScript strict. No `any`. No hard-coded numbers or counts anywhere: every KPI, badge, chart and list must be derived from data.
- All timestamps are ISO 8601 strings in UTC; format them only at render time. Seed mock data with dates relative to today so date filters always work.
- Split App.tsx: no more than 120 lines. Move state into a data provider, hooks and selectors under src/.
- Allowed new dependencies only: react-router-dom, leaflet, react-leaflet, react-leaflet-cluster, leaflet.heat, recharts, zod, @tanstack/react-query, date-fns, vitest. Remove @google/genai, express and dotenv unless a phase asks for them.
- Every screen needs loading, empty and error states, and must work at 360 px, 768 px and 1280 px widths.
- After each phase: `npm run lint` and `npm run build` must pass with zero errors. Summarise what changed and list any limitation.

I will give you the work in phases. Do ONLY the phase I paste. Do not start the next one.
```

---

## PHASE 1: Data foundation, persistence and derived stats

```text
PHASE 1: data foundation.

1. EVENT SCHEMA. Replace DefectRecord with a v2 schema (keep the type name DefectRecord):
   id, damageType, severity, confidence (0..1), roadName, lat, lng, detectedAt (ISO UTC), busId, deviceId, status, imageUrl, bbox {x,y,w,h} as numbers 0..1, mergedCount, estimatedAreaM2 (number), notes, statusHistory[] ({status, at, by}), reviewedAt?, inReviewQueue.
   Remove mapX and mapY. Add a zod schema for it in src/schemas/ and derive the TS type from zod.
2. DATA SOURCE LAYER. Create src/api/ with a DataSource interface (listEvents with filters, getEvent, updateEvent, bulkUpdate, getStats, listDevices, listTrips, getSettings/saveSettings, listUsers/inviteUser/updateUser/removeUser, login).
   - mockSource: seeded from mockData with ISO dates relative to now, and persisted in localStorage under a versioned key. Include a resetDemoData().
   - httpSource: fetch against import.meta.env.VITE_API_BASE_URL with zod response validation, error normalisation and retry with backoff for GET requests.
   - Choose with VITE_DATA_MODE=mock|api (default mock). Update .env.example.
3. STATE. Add TanStack Query. In api mode poll events and devices every 10 s; use optimistic updates for status and notes changes with rollback on error. Create an AppDataProvider and hooks (useDefects, useDevices, useSettings, useTeam, useNotifications).
4. SELECTORS (pure functions in src/selectors/, unit-testable): kpis(defects, range), countsByDay, countsByType, countsBySeverity, topRoads(n), priorityRanking, reviewQueue(settings), pendingByDevice, reviewedToday(history, dailyGoal).
5. Replace every hard-coded number in Overview, Reports, AppShell badges and Devices with selectors. Remove the "214 + delta" logic and the CORRIDOR_RANKINGS multiplier.
6. Persist: defect edits, notes, settings, team members, notification read state, report schedules and theme.

ACCEPTANCE: change a defect status, reload the page, and the change and all KPI/badge numbers are still correct and consistent across Overview, Defects, Reports and the sidebar badge. No view imports mockData directly.
```

---

## PHASE 2: Routing, authentication, roles, global filters, notifications

```text
PHASE 2: routing, auth, roles, global filters.

1. ROUTING with react-router-dom HashRouter (so it deploys anywhere): /login, /overview, /map, /defects, /defects/:id, /review, /trips, /devices, /reports, /settings, and a 404 page. Replace activeRoute/selectedDefectId state. Refresh and the back button must work, and deep links like #/defects/D-10482 must open the right record.
2. AUTH. The login form must validate email format and password and check against users from the data source. Wrong credentials show an inline error. Store a session in localStorage; protect all routes except /login; sign out clears it. isAuthenticated must NOT default to true. Show demo credentials on the login page in a small note.
3. ROLES: Admin (everything, including users and settings), Engineer (change status, notes, review, import, export), Viewer (read only). Disable restricted buttons with a tooltip explaining why; also block the action in code.
4. GLOBAL FILTERS. Make the top-bar date range picker real: presets (Today, 7 days, 14 days, 30 days) plus custom start/end. Make the top-bar search real (road name, defect ID, damage type). Both apply to Overview, Map, Defects, Reports and Trips, are stored in the URL query string, and show as removable chips when active.
5. NOTIFICATIONS derived from data: new High severity defect, device went offline, sync failed. Each has read/unread state, a bell badge count, "mark all read", and clicking one navigates to the defect or device. Respect the notification toggles in Settings.
6. TOASTS for every user action (success and error) with aria-live.

ACCEPTANCE: wrong password is rejected; a Viewer cannot change status; a copied #/defects/D-10482 link opens the same record in a new tab; the date range changes every number on Overview and Reports.
```

---

## PHASE 3: Real GIS map with Leaflet

```text
PHASE 3: real GIS map.

Create one reusable <RoadMap> component (react-leaflet) and use it in Live Map, the Overview map preview, the Defect Detail mini-map, the Review Queue location card and Trips. Delete the hand-drawn SVG maps and every use of mapX/mapY.

TILES: OpenStreetMap (Streets), Esri World Imagery (Satellite) and CARTO Light (Light), with correct attribution. The basemap switcher must work and remember the last choice; default comes from Settings. If tiles fail to load (offline), show a small non-blocking banner "Map tiles unavailable offline; markers still shown" and keep markers working.

LIVE MAP FEATURES (all functional, all driven by real lat/lng):
- Markers as Leaflet DivIcons coloured by severity with an icon per damage type; clustering with react-leaflet-cluster, cluster colour set by the worst severity inside.
- Marker click opens the existing popup design (photo with correctly scaled bounding box, ID, severity, confidence, coordinates, bus, buttons "Open details" and "Mark reviewed" that really work and respect roles).
- Selected defect highlighted; hovering a row in the right-hand "In map view" list highlights its marker; clicking a marker scrolls to its row. The list and the severity counts update as the map moves or zooms (only defects inside the current bounds).
- Hotspot heatmap toggle (leaflet.heat), weighted by severity weight x confidence.
- Layer panel toggles: Defects, Hotspots, Bus routes, Live bus positions (marker plus "last seen" label), Area boundaries (add a small sample GeoJSON of ward polygons in src/data).
- Draw tool: click-drag rectangle selection. Show the selected count by severity and make "Export CSV" export exactly the selection. Add a clear button.
- Controls: zoom, locate me (browser geolocation with a permission-denied message), fit to results, scale bar, live cursor coordinates.
- Time slider at the bottom filters detections by date, with a play button that animates through days.
- Address search via Nominatim with a 600 ms debounce and a clear message when offline or rate-limited (optional; must fail gracefully).
- Left filter panel (road, damage type, severity, status, min confidence, bus, reset) all functional and combined with global filters.
- Handle 5,000 markers smoothly (clustering plus canvas renderer for polylines).

ACCEPTANCE: panning to another area updates the list; drawing a rectangle exports only those rows; turning Wi-Fi off keeps markers visible with the banner; no SVG map remains in the codebase.
```

---

## PHASE 4: Edge simulator, offline-first behaviour, import and export, real trips

```text
PHASE 4: offline-first simulation, import/export, trips.

1. EDGE SIMULATOR (src/sim/edgeSimulator.ts). A "Demo mode" switch in Devices and Settings. When on, each edge device follows a real lat/lng route polyline and generates detections at random intervals (random damage type weighted towards potholes, severity, confidence 0.5 to 0.98, bbox, area). Detections enter the device's LOCAL QUEUE (pending). A network flag per device controls upload.
   - If offline: events stay queued and the Devices card shows Offline with the amber banner and a growing pending count.
   - If online: batches upload every settings.syncInterval with settings.batchSize; each upload writes a real sync-log row (real timestamp, batch size, Success/Retry/Failed; about 10% random failure with exponential backoff retry). Events appear on the map only after upload.
   - Buttons: "Simulate network drop / restore" per device and "Force sync" (disabled while offline).
   - pendingEvents, uploadPercent, lastSync and "x min ago" are computed from the queue and real timestamps, never stored strings. CPU/GPU load and FPS fluctuate realistically.
2. LIVE FEED. When new events arrive: toast, short marker pulse on the map, KPI and badge updates, notification entry.
3. IMPORT / EXPORT (important for connecting the real edge pipeline before a backend exists):
   - "Import events" accepting JSON or CSV matching the v2 schema, validated with zod, with a result dialog: imported, duplicates skipped (same id, or same type within settings.mergeRadiusMeters and 24 h), and invalid rows with reasons.
   - Export filtered events as CSV and JSON.
   - Ship /public/sample-events.json (30 records) and document the schema in the README.
4. TRIPS FROM DATA. Build trips from device GPS track points instead of fixed SVG paths. Draw the route polyline on the Leaflet map, move the bus marker along it during playback (play/pause, 1x/2x/4x, scrubber), show detection ticks on the timeline, and compute distance (haversine), duration and defects per km from the data. Add "Import GPX" that creates a trip.

ACCEPTANCE: with Demo mode on, drop the network for Edge Device 02, wait, see pending climb; restore it and watch the batches upload, the sync log fill and markers appear. Importing the sample file adds records to the map and reports duplicates on a second import.
```

---

## PHASE 5: Defects, Detail, Review Queue, Reports, Settings fully functional

```text
PHASE 5: make every remaining screen fully functional.

DEFECTS TABLE
- Sort by every column (click header, asc/desc indicator), pagination with page size 10/25/50, column visibility menu persisted, editable filter chips (type, severity, status, confidence, bus, date), select-all across the filtered set, bulk actions (set status, export selected) that respect roles, inline status dropdown, "View on map" flies the map to the record.

DEFECT DETAIL
- Status workflow with allowed transitions only (New -> Under review -> Confirmed -> Repaired, Rejected from any open state) and an audit history list (who, when, from, to) stored in statusHistory.
- Notes autosave (debounced) with a "Saved" indicator.
- Image viewer with zoom and pan and a bounding box overlay that scales with the image.
- Mini-map and "Nearby defects" computed with the haversine distance within 100 m, showing the real count.
- Previous/Next buttons moving through the currently filtered list; copy link button.

REVIEW QUEUE
- Queue = defects flagged for review or below settings.minConfidence, sorted by lowest confidence first.
- Keyboard shortcuts that really work: C confirm, R reject, S skip, Z undo (undo stack of the last 20 actions), plus the on-screen hints. Change-type select is applied on Confirm.
- Progress "x of daily goal reviewed today" computed from reviewedAt timestamps and settings.dailyReviewGoal (add this setting). Show a completion summary when the queue is empty.

REPORTS
- Everything computed from data for the chosen date range, with comparison against the previous period of equal length and real deltas.
- Replace div-bars with Recharts: line chart (defects over time), donut (by type), stacked bar (severity by road), top-10 roads bar chart.
- Repair priority table sortable, with a documented formula shown in a tooltip: score = 100 x normalised( sum over defects of severityWeight x confidence + 0.5 x repeatDetections ), severityWeight High 3, Medium 2, Low 1.
- Export CSV (current range) and Export PDF via a proper @media print stylesheet (hide sidebar and top bar, page breaks between sections).
- Schedule report: working modal (frequency, day, recipients, format) with validation; save to localStorage; list upcoming schedules with Next run and Delete. Label it "Simulated: email delivery needs a backend".

SETTINGS (every field must have an effect)
- minConfidence: default for Map/Defects filters and the review queue threshold.
- mergeRadiusMeters: used by import deduplication and the simulator.
- highSeverityAreaM2: severity is recomputed from estimatedAreaM2 (show a preview "n defects would change severity" before saving).
- syncInterval and batchSize: used by the simulator. retentionDays: a purge action with a confirmation dialog.
- defaultBasemap, map centre/zoom and autoCenterFleet: applied to the map.
- Notification toggles gate notification creation.
- Users (Admin only): invite with validation, change role, remove with confirmation; cannot remove the last Admin.
- Appearance: Light, Dark or System. Add "Reset demo data" and "Export all data" (JSON).
- Save with explicit Save / Discard buttons and an "unsaved changes" warning.

ACCEPTANCE: set minConfidence to 0.8 and see Map, Defects and Review Queue all change; undo a review with Z; scheduled report survives a reload; changing highSeverityAreaM2 changes severities and the Reports numbers.
```

---

## PHASE 6: Quality, tests, docs and backend readiness

```text
PHASE 6: quality and handoff.

1. Add an ErrorBoundary around each route, skeleton loaders, empty states with a clear next action, and form validation messages everywhere.
2. Accessibility: visible focus rings, labels for all inputs, aria-live for toasts, aria-sort on sortable headers, keyboard-operable menus and dialogs with focus trapping, prefers-reduced-motion respected.
3. Tests with vitest for: haversine distance, deduplication by radius, priority score, selectors, CSV and JSON import validation, status transition rules. Add "test" to package.json scripts.
4. Remove unused dependencies and dead code. `npm run lint`, `npm run build` and `npm test` must all pass.
5. Rewrite README.md: how to run, env variables (VITE_DATA_MODE, VITE_API_BASE_URL), the folder structure, the data modes, the event JSON schema with an example, the Demo mode explanation, and the API contract below.
6. Optional: add server/index.ts (Express) implementing the contract with JSON-file persistence and CORS, and a script "dev:full" to run both. Keep it separate from the frontend code.

API CONTRACT the frontend httpSource must call (a Flask or Django backend will implement it):
- POST /api/auth/login {email, password} -> {token, user}
- POST /api/events (sent by the edge laptop) {device_id, events: [DefectRecord...]} -> {accepted: [ids], rejected: [{id, reason}]}
- GET /api/events?type=&severity=&status=&min_conf=&from=&to=&bbox=&q=&limit=&cursor= -> {items, next_cursor}
- GET /api/events/{id}; PATCH /api/events/{id} {status?, notes?, damageType?}
- GET /api/stats?from=&to=
- GET /api/devices; POST /api/devices/{id}/commands/sync
- GET /api/trips; GET /api/trips/{id}
- GET and PUT /api/settings; GET, POST, PATCH, DELETE /api/users

FINAL ACCEPTANCE CHECKLIST: reload keeps all data; every button on every screen does something real or is clearly marked "Simulated"; no hard-coded counts; the map is a real Leaflet map; the offline demo (drop network, queue grows, restore, batches upload) works end to end; switching VITE_DATA_MODE to api with a backend that follows the contract needs no UI changes.
```

---

## What is NOT included on purpose
Traffic density, vehicle counting, number plates, accident detection, live video, real email delivery, payments and a mobile app. If your guide asks for any of these, add them as "future scope" in the report instead of the frontend.
