import { useEffect, useMemo, useRef, useState } from "react";
import {
  GoogleMap,
  InfoWindowF,
  MarkerF,
  useJsApiLoader,
} from "@react-google-maps/api";
import { buildViewportCacheKey, fetchStores } from "./api";
import { getBrandLogoUrl } from "./brandLogos";

const mapContainerStyle = {
  width: "100%",
  height: "100%",
};

const initialCenter = {
  lat: 39.8283,
  lng: -98.5795,
};

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

export default function App() {
  const { isLoaded, loadError } = useJsApiLoader({
    id: "google-map-script",
    googleMapsApiKey: GOOGLE_MAPS_API_KEY ?? "",
  });

  const mapRef = useRef(null);
  const requestTimerRef = useRef(null);
  const viewportCacheRef = useRef(new Map());

  const [mode, setMode] = useState("state");
  const [markers, setMarkers] = useState([]);
  const [selectedStore, setSelectedStore] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const mapOptions = useMemo(
    () => ({
      fullscreenControl: false,
      mapTypeControl: false,
      streetViewControl: false,
      clickableIcons: false,
      minZoom: 3,
      gestureHandling: "greedy",
    }),
    [],
  );

  useEffect(() => {
    return () => {
      if (requestTimerRef.current !== null) {
        window.clearTimeout(requestTimerRef.current);
      }
    };
  }, []);

  const handleMapLoad = (map) => {
    mapRef.current = map;
    queueFetch();
  };

  const handleMapUnmount = () => {
    mapRef.current = null;
  };

  const queueFetch = () => {
    if (!mapRef.current) {
      return;
    }

    if (requestTimerRef.current !== null) {
      window.clearTimeout(requestTimerRef.current);
    }

    requestTimerRef.current = window.setTimeout(() => {
      void loadStores();
    }, 250);
  };

  const loadStores = async () => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const bounds = map.getBounds();
    const zoom = map.getZoom();

    if (!bounds || typeof zoom !== "number") {
      return;
    }

    const northEast = bounds.getNorthEast();
    const southWest = bounds.getSouthWest();

    const request = {
      neLat: northEast.lat(),
      neLng: northEast.lng(),
      swLat: southWest.lat(),
      swLng: southWest.lng(),
      zoom,
    };

    setLoading(true);
    setError(null);

    try {
      const cacheKey = buildViewportCacheKey(request);
      const cachedResponse = viewportCacheRef.current.get(cacheKey);
      const response = cachedResponse ?? (await fetchStores(request));

      if (!cachedResponse) {
        viewportCacheRef.current.set(cacheKey, response);
      }

      setMode(response.mode);
      setMarkers(response.data);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load stores for current viewport.",
      );
    } finally {
      setLoading(false);
    }
  };

  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <div className="app-shell">
        <div className="panel">
          <h1>US Retail Map</h1>
          <p>Add `VITE_GOOGLE_MAPS_API_KEY` to `frontend/.env` to load the map.</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="app-shell">
        <div className="panel">
          <h1>US Retail Map</h1>
          <p>Google Maps failed to load.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className="panel">
        <h1>US Retail Map</h1>
        <p>Viewport-based map rendering for a large retail dataset.</p>
        <p className="hint">
          Zoom out for state counts, zoom in for clusters, then zoom deeper for
          individual stores.
        </p>
        <p className="meta">
          Current stage: <strong>{getModeLabel(mode)}</strong>
        </p>
        {loading ? <p className="meta">Loading viewport data...</p> : null}
        {error ? <p className="error">{error}</p> : null}
      </aside>

      <main className="map-frame">
        {isLoaded ? (
          <GoogleMap
            mapContainerStyle={mapContainerStyle}
            center={initialCenter}
            zoom={4}
            onLoad={handleMapLoad}
            onUnmount={handleMapUnmount}
            onIdle={queueFetch}
            options={mapOptions}
          >
            {mode === "state" &&
              markers.map((marker) => (
                <MarkerF
                  key={`state-${marker.state}`}
                  position={{ lat: marker.latitude, lng: marker.longitude }}
                  label={{
                    text: `${marker.state} ${formatCount(marker.count)}`,
                    fontWeight: "700",
                    color: "#12263a",
                  }}
                  icon={buildCircleIcon("#dbeafe", "#2563eb", 20)}
                />
              ))}

            {mode === "cluster" &&
              markers.map((marker) =>
                marker.kind === "cluster" ? (
                  <MarkerF
                    key={`cluster-${marker.clusterId}`}
                    position={{ lat: marker.latitude, lng: marker.longitude }}
                    label={{
                      text: `${marker.count}`,
                      fontWeight: "700",
                      color: "#ffffff",
                    }}
                    icon={buildCircleIcon("#1d4ed8", "#1e3a8a", 28)}
                    onClick={() => {
                      const map = mapRef.current;
                      if (!map) {
                        return;
                      }

                      map.panTo({ lat: marker.latitude, lng: marker.longitude });
                      map.setZoom(Math.min((map.getZoom() ?? 4) + 2, 14));
                    }}
                  />
                ) : (
                  <MarkerF
                    key={`cluster-point-${marker.id}`}
                    position={{ lat: marker.latitude, lng: marker.longitude }}
                    icon={buildBadgeIcon(marker.brandInitial, false)}
                    onClick={() => setSelectedStore(marker)}
                  />
                ),
              )}

            {mode === "store" &&
              markers.map((marker) => (
                marker.kind === "group" ? (
                  <MarkerF
                    key={marker.id}
                    position={{ lat: marker.latitude, lng: marker.longitude }}
                    label={{
                      text: `${marker.count}`,
                      fontWeight: "700",
                      color: "#ffffff",
                    }}
                    icon={buildCircleIcon("#0f172a", "#1e293b", 20)}
                    onClick={() => setSelectedStore(marker)}
                    onMouseOver={() => setSelectedStore(marker)}
                  />
                ) : (
                  <MarkerF
                    key={marker.id}
                    position={{ lat: marker.latitude, lng: marker.longitude }}
                    icon={buildStoreIcon(marker.brandInitial, true)}
                    onClick={() => setSelectedStore(marker)}
                    onMouseOver={() => setSelectedStore(marker)}
                  />
                )
              ))}

            {selectedStore ? (
              <InfoWindowF
                position={{ lat: selectedStore.latitude, lng: selectedStore.longitude }}
                onCloseClick={() => setSelectedStore(null)}
              >
                <>
                  {selectedStore.kind === "group" ? (
                    <div className="info-card">
                      <strong>{selectedStore.count} nearby stores</strong>
                      {selectedStore.stores.slice(0, 6).map((store) => (
                        <span key={store.id}>
                          {store.brandInitial} - {store.city}, {store.state} - {store.status}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="info-card">
                      <strong>{selectedStore.brandInitial}</strong>
                      <span>
                        {selectedStore.city}, {selectedStore.state}
                      </span>
                      <span>Status: {selectedStore.status}</span>
                      <span>Zip: {selectedStore.zipcode || "N/A"}</span>
                      <span>Type: {selectedStore.type || "N/A"}</span>
                      <span>Channel: {selectedStore.channel || "N/A"}</span>
                    </div>
                  )}
                </>
              </InfoWindowF>
            ) : null}
          </GoogleMap>
        ) : (
          <div className="map-loading">Loading map...</div>
        )}
      </main>
    </div>
  );
}

function buildCircleIcon(fillColor, strokeColor, scale) {
  return {
    path: window.google.maps.SymbolPath.CIRCLE,
    fillColor,
    fillOpacity: 0.95,
    strokeColor,
    strokeWeight: 2,
    scale,
  };
}

function buildBadgeIcon(brandInitial, emphasized) {
  const size = emphasized ? 42 : 30;
  const textY = emphasized ? 28 : 20;
  const fill = emphasized ? "#111827" : "#334155";
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 2}" fill="${fill}" stroke="#f8fafc" stroke-width="2" />
      <text x="50%" y="${textY}" font-size="${emphasized ? 18 : 14}" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-weight="700">${brandInitial}</text>
    </svg>
  `;

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new window.google.maps.Size(size, size),
  };
}

function buildStoreIcon(brandInitial, emphasized) {
  const logoUrl = getBrandLogoUrl(brandInitial);

  if (logoUrl) {
    const size = emphasized ? 34 : 26;

    return {
      url: logoUrl,
      scaledSize: new window.google.maps.Size(size, size),
    };
  }

  return buildBadgeIcon(brandInitial, emphasized);
}

function formatCount(count) {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k`;
  }

  return String(count);
}

function getModeLabel(mode) {
  if (mode === "state") {
    return "State";
  }

  if (mode === "cluster") {
    return "Cluster";
  }

  if (mode === "store") {
    return "Individual Store";
  }

  return mode;
}
