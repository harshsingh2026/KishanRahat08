# Logistics Map / View Map — Fix Report

## ROOT CAUSE

`GET /api/navigation/tasks` (server/src/routes/navigation.js) returned the
**delivery (drop-off) coordinates in the wrong axis order**, which made the "View Map"
screen place the drop-off marker on the wrong continent and broke the OSRM route/ETA.

- `POST /api/orders` (orders.js:480-505) stores order coordinates as `[lat, lng]`
  (Leaflet order): `deliveryCoordinates = { type: "Point", coordinates: [28.7, 77.17] }`.
- The demo seed data (seedDemoData.js) stores order coords as proper GeoJSON `[lng, lat]`.
- `navigation.js` extraction used a **blind `[1], [0]` swap** for
  `order.deliveryCoordinates.coordinates`, assuming *always* GeoJSON. When a task
  resolved coords from the order (shipment has no/zero coords), a real `[lat, lng]`
  pair like `[28.7087, 77.1724]` (Delhi) was emitted as `[77.1724, 28.7087]`
  (Leaflet reads that as lat `77.17` → Arctic Ocean).

Result shown to the user on "View Map":
- Pickup marker correct (India), drop-off marker misplaced → `fitBounds` zoomed out
  across the planet, route absent or "Route Unavailable".

Secondary cleanup: `client/src/components/TripNavigator.jsx` was dead/duplicate
code — a second react-leaflet map navigator (with its own OSRM fetch + start form)
that was **never imported or mounted anywhere** in the app.

## FILES CHANGED

1. `server/src/routes/navigation.js` — dropoff extraction for
   `order.deliveryCoordinates` now uses `geoPointToLatLng()` from
   `server/src/utils/coords.js` (India-aware order detection). It correctly handles
   **both** `[lat, lng]` (runtime orders) **and** `[lng, lat]` (demo seed) and
   rejects `[0, 0]`/invalid instead of emitting a misplaced point.
   (Shipment `deliveryCoordinates`/`pickupCoordinates` and seller/buyer GeoJSON
   branches unchanged — they were already correct.)
2. `client/src/components/TripNavigator.jsx` — **deleted** (dead duplicate map system).

No changes to Login, Registration, Voice Agent/AI, Mandi, Product Listing, Orders
order-placement, or Forward Contracts code. No second map system was created.

## TEST RESULT

Server running at `localhost:3000`, MongoDB disconnected → verified the live
**dev-store** data path end-to-end:

- Login (demo logistics user) → `POST /api/orders` with pickup
  `[19.9975, 73.7898]`, delivery `[28.7087, 77.1724]` → `GET /api/navigation/tasks`
  now returns:
  - `pickupCoordinates:  [19.9975, 73.7898]`   (correct `[lat, lng]`)
  - `dropoffCoordinates: [28.7087, 77.1724]`  (correct `[lat, lng]` — previously swapped)
- Extraction-logic check (node): `[lat,lng]` order payload → `[28.7087,77.1724]`;
  GeoJSON `[lng,lat]` order payload → `[28.7087,77.1724]`; `[0,0]` → rejected (null).
- `node server/test_osrm_routing.mjs` → **43 passed, 0 failed** (live OSRM:
  Nashik→Delhi route ~1168.9 km / ~13.9 hr, valid polyline + turn-by-turn steps;
  unreachable-OSRM + invalid-coords guards OK).
- `node --test server/test_map_foundation.mjs` → **PASS** (coordinate validation,
  `toLeafletCoordinates`, OSM tile/attribution config).
- `npm run build` (client) → **PASS** after deleting TripNavigator (no dangling refs).
- Live HTTP: OSM tiles (`a.tile.openstreetmap.org`) → 200; OSRM
  (`router.project-osrm.org`) → `Ok` route.

## PASS / FAIL / NOT VERIFIED

| Check | Result |
|---|---|
| Pickup + drop-off coordinates served by `/api/navigation/tasks` in correct Leaflet `[lat,lng]` | **PASS** (live server, dev-store) |
| Drop-off orientation for both order storage shapes (`[lat,lng]` and GeoJSON `[lng,lat]`) | **PASS** (logic test) |
| OSRM route / distance / ETA source data valid for real Delhi–Nashik pair | **PASS** (43/43 OSRM tests) |
| Map foundation utils (validate/conversion/tiles) | **PASS** |
| Client build after deleting dead TripNavigator | **PASS** |
| Browser click-through: View Map → map loads → markers → route polyline → distance/ETA → Back | **NOT VERIFIED** (no browser automation available in this environment; all inputs to that screen are verified above) |
| MongoDB-connected path (seeded demo data) | **NOT VERIFIED** (MongoDB unreachable — TLS/Atlas whitelist; `geoPointToLatLng` also handles the seed's GeoJSON coords, so the path is covered by the logic test) |
| Full client suite `node --test "client/test/*.test.js"` | **153 pass / 1 fail** — the 1 failure is `e2eVoiceAssistant.test.js` (`/api/ai/mandi` & `/api/ai/chat` return 5xx, not in the test's allowed list; environmental/AI-key + DB-reconnect related, unrelated to the map changes) |

Manual check (optional, dev store currently has the test delivery task
`SH-MMGSU3` "Onion Delivery — 300 kg" and `SH-HPSL2M`):
1. Login → **Logistics** → **Navigation** card → task shows "GPS Available".
2. **View Map** → OSM map with green pickup (Nashik), red drop-off (Delhi).
3. Route polyline + "Road Distance" / "Estimated Duration" + turn-by-turn steps.
4. **← Back to Trips List** → trips list; **Back to Logistics Hub** → cards.

Note: dev-store orders/shipments are in-memory and vanish on server restart
(MongoDB must be reachable, or fresh orders placed, for tasks to appear). This is
pre-existing behaviour, unchanged by this fix.