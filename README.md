# Interactive US Retail Locations Map

Production-minded demo app for visualizing a large retail location dataset on Google Maps with viewport-based fetching and zoom-aware rendering.

## Overview

This project renders retail locations from a large CSV file without loading the entire dataset into the browser.

When the user pans or zooms the map, the frontend sends the visible bounds and zoom level to the backend:

```text
GET /stores?neLat=&neLng=&swLat=&swLng=&zoom=
```

The backend returns different data depending on zoom:

- Low zoom: state-level aggregates
- Mid zoom: clustered points using `supercluster`
- High zoom: individual store locations

## Tech Stack

- Frontend: React + Vite + JavaScript
- Backend: Node.js + Express
- Map library: `@react-google-maps/api`
- Clustering: `supercluster`
- Data source: CSV loaded into backend memory

## Project Structure

```text
.
|-- backend
|   |-- data
|   |   `-- stores.sample.csv
|   |-- src
|   |   |-- index.js
|   |   |-- stateMetadata.js
|   |   `-- storeRepository.js
|   |-- .env.example
|   |-- package-lock.json
|   `-- package.json
|-- frontend
|   |-- src
|   |   |-- api.js
|   |   |-- App.jsx
|   |   |-- brandLogos.js
|   |   |-- main.jsx
|   |   `-- styles.css
|   |-- .env.example
|   |-- index.html
|   |-- package-lock.json
|   |-- package.json
|   `-- vite.config.js
|-- .gitignore
|-- package.json
`-- README.md
```

## Features

- Google Maps API key loaded from environment variables
- Viewport-based API fetching on pan and zoom
- Debounced frontend requests to reduce API spam
- Simple client-side viewport cache keyed by rounded bounds
- Zoom-tier rendering for performance
- In-memory backend filtering for a fast demo setup
- CSV loader that supports both comma-separated and tab-separated files

## Zoom Behavior

### 1. Low Zoom

The backend returns one aggregated marker per visible state.

- Marker positions use fixed state centroid metadata
- Labels use state abbreviations and formatted counts

Example marker label:

```text
TX 11220
```

This does not mean there are only a few stores. It means many stores are grouped into one state-level marker.

### 2. Mid Zoom

The backend returns clusters from `supercluster`.

- Cluster markers show how many stores are grouped together
- Clicking a cluster zooms in further
- Some individual points may appear if they do not belong to a larger cluster

### 3. High Zoom

The backend returns individual store locations.

Each store marker can show:

- brand initial
- city
- state
- status
- zipcode
- type
- channel

Brand logo lookup is supported with a simple frontend mapping and a badge-icon fallback when an asset is missing.

## How Data Fetching Works

The frontend listens to Google Maps `onIdle`, which runs after the map stops moving.

Flow:

1. User pans or zooms the map
2. Frontend reads northeast and southwest bounds
3. Frontend reads the current zoom
4. Frontend calls `GET /stores`
5. Backend filters only locations inside the viewport
6. Backend returns state aggregates, clusters, or store points depending on zoom

## API

### `GET /health`

Simple health endpoint.

Example response:

```json
{
  "ok": true,
  "storesLoaded": 134436
}
```

### `GET /stores`

Query params:

- `neLat`
- `neLng`
- `swLat`
- `swLng`
- `zoom`

Example request:

```text
http://localhost:4000/stores?neLat=41.2&neLng=-72.5&swLat=39.8&swLng=-75.1&zoom=8
```

Example responses:

Low zoom:

```json
{
  "mode": "state",
  "data": [
    {
      "state": "TX",
      "count": 11220,
      "latitude": 31.0,
      "longitude": -99.0
    }
  ]
}
```

Mid zoom:

```json
{
  "mode": "cluster",
  "data": [
    {
      "kind": "cluster",
      "clusterId": 123,
      "count": 64,
      "latitude": 41.88,
      "longitude": -87.63
    }
  ]
}
```

High zoom:

```json
{
  "mode": "store",
  "data": [
    {
      "id": "store-1",
      "brandInitial": "DG",
      "city": "Chicago",
      "state": "illinois",
      "status": "Active",
      "latitude": 41.88,
      "longitude": -87.63
    }
  ]
}
```

## Environment Variables

### Backend

Create `backend/.env`

```env
PORT=4000
```

### Frontend

Create `frontend/.env`

```env
VITE_GOOGLE_MAPS_API_KEY=your_google_maps_api_key
```

Important:

- Do not put the real key only in `.env.example`
- Restart the Vite dev server after changing `.env`
- Vite only exposes frontend environment variables that start with `VITE_`

## CSV Format

Put your main dataset here:

```text
backend/data/stores.csv
```

If that file is not present, the app uses:

```text
backend/data/stores.sample.csv
```

Supported columns:

- `id` or `store_id`
- `brand_initial` or `brand_name`
- `city`
- `state`
- `status`
- `zipcode` or `zip`
- `type`
- `channel`
- `latitude`
- `longitude`

Supported separators:

- comma-separated CSV
- tab-separated CSV

## Brand Logo Assets

Brand logos are optional.

The app first checks a simple mapping in:

```text
frontend/src/brandLogos.js
```

If a matching PNG is configured there, it uses the file from:

```text
frontend/public/brand-logos/
```

You only need to create that folder if you want to use custom logo PNGs.

For example:

```text
DG -> /brand-logos/dg.png
FD -> /brand-logos/fd.png
```

If a logo is not configured or the file is missing, the app falls back to a generated badge marker built from the brand initial.

## Setup

### 1. Install backend dependencies

```bash
cd backend
npm install
```

### 2. Install frontend dependencies

```bash
cd frontend
npm install
```

### 3. Add env files

Create:

- `backend/.env`
- `frontend/.env`

Use the examples shown above.

### 4. Start the backend

```bash
cd backend
npm run dev
```

Backend runs on:

```text
http://localhost:4000
```

### 5. Start the frontend

```bash
cd frontend
npm run dev
```

Frontend usually runs on:

```text
http://localhost:5173
```

## How To Verify It Works

1. Open the app in the browser
2. Open DevTools Network tab
3. Move or zoom the map
4. Look for requests to `/stores`
5. Check the response `mode`

Expected behavior:

- zoomed out -> `mode: "state"`
- mid zoom -> `mode: "cluster"`
- deep zoom -> `mode: "store"`

## Performance Notes

- The browser never fetches the full dataset
- The backend filters data only inside the current viewport
- Frontend requests are debounced by 250ms
- A simple client-side cache avoids some repeated viewport requests
- `supercluster` is preloaded in memory for mid-zoom queries
- This approach is good for a demo and moderate production traffic

## Trade-Offs

- In-memory storage is simple and fast for a demo, but not ideal for very large datasets or horizontal scaling
- State centroids are approximate fixed metadata values rather than official GIS polygons
- Brand logo rendering depends on available local assets; missing logos fall back to generated badge icons
- There is no database, caching layer, auth, or analytics in this version

## Future Improvements

- Switch API routes to `/api/stores` and `/api/health`
- Add server-side caching for repeated viewport requests
- Add precomputed summaries for state-level performance
- Move to PostGIS or another spatial database for larger scale
