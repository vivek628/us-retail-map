const API_BASE_URL = "http://localhost:4000";

export async function fetchStores(bounds) {
  const searchParams = new URLSearchParams({
    neLat: String(bounds.neLat),
    neLng: String(bounds.neLng),
    swLat: String(bounds.swLat),
    swLng: String(bounds.swLng),
    zoom: String(bounds.zoom),
  });

  const response = await fetch(`${API_BASE_URL}/stores?${searchParams.toString()}`);
  if (!response.ok) {
    throw new Error(`Failed to fetch stores: ${response.status}`);
  }

  return response.json();
}

export function buildViewportCacheKey(bounds) {
  return [
    roundForCache(bounds.neLat),
    roundForCache(bounds.neLng),
    roundForCache(bounds.swLat),
    roundForCache(bounds.swLng),
    Math.round(bounds.zoom),
  ].join(":");
}

function roundForCache(value) {
  return Number(value).toFixed(2);
}
