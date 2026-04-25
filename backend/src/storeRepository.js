import fs from "node:fs";
import path from "node:path";
import csv from "csv-parser";
import Supercluster from "supercluster";
import { STATE_METADATA } from "./stateMetadata.js";

const LOW_ZOOM_MAX = 5;
const MID_ZOOM_MAX = 9;
const DEFAULT_RADIUS = 60;
const DEFAULT_MAX_ZOOM = 16;

export class StoreRepository {
  constructor() {
    this.stores = [];
    this.stateSummaries = new Map();
    this.clusterIndex = new Supercluster({
      radius: DEFAULT_RADIUS,
      maxZoom: DEFAULT_MAX_ZOOM,
    });
  }

  async load() {
    const csvPath = this.resolveCsvPath();
    this.stores = await this.loadCsv(csvPath);
    this.stateSummaries = buildStateSummaries(this.stores);
    this.clusterIndex.load(
      this.stores.map((store) => ({
        type: "Feature",
        properties: {
          cluster: false,
          storeId: store.id,
          brandInitial: store.brandInitial,
          city: store.city,
          state: store.state,
          status: store.status,
          zipcode: store.zipcode,
          type: store.type,
          channel: store.channel,
        },
        geometry: {
          type: "Point",
          coordinates: [store.longitude, store.latitude],
        },
      })),
    );
  }

  getStoreCount() {
    return this.stores.length;
  }

  getMode(zoom) {
    if (zoom <= LOW_ZOOM_MAX) {
      return "state";
    }

    if (zoom <= MID_ZOOM_MAX) {
      return "cluster";
    }

    return "store";
  }

  query(bounds) {
    const mode = this.getMode(bounds.zoom);

    if (mode === "state") {
      return {
        mode,
        data: this.aggregateStates(bounds),
      };
    }

    if (mode === "cluster") {
      return {
        mode,
        data: this.getClusters(bounds),
      };
    }

    return {
      mode,
      data: this.getStores(bounds),
    };
  }

  resolveCsvPath() {
    const customPath = path.resolve(process.cwd(), "data", "stores.csv");
    if (fs.existsSync(customPath)) {
      return customPath;
    }

    return path.resolve(process.cwd(), "data", "stores.sample.csv");
  }

  loadCsv(filePath) {
    return new Promise((resolve, reject) => {
      const rows = [];
      const separator = detectSeparator(filePath);

      fs.createReadStream(filePath)
        .pipe(csv({ separator }))
        .on("data", (row) => {
          const latitude = Number(row.latitude);
          const longitude = Number(row.longitude);

          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
            return;
          }

          rows.push({
            id: String(row.store_id ?? row.id ?? rows.length + 1),
            brandInitial:
              String(row.brand_initial ?? row.brand_name ?? "").trim() || "?",
            city: String(row.city ?? "").trim(),
            state: String(row.state ?? "").trim(),
            status: String(row.status ?? "").trim() || "UNKNOWN",
            zipcode: String(row.zipcode ?? row.zip ?? "").trim(),
            type: String(row.type ?? "").trim(),
            channel: String(row.channel ?? "").trim(),
            latitude,
            longitude,
          });
        })
        .on("end", () => resolve(rows))
        .on("error", reject);
    });
  }

  filterStores(bounds) {
    return this.stores.filter(
      (store) =>
        store.latitude <= bounds.neLat &&
        store.latitude >= bounds.swLat &&
        isLongitudeInBounds(store.longitude, bounds.swLng, bounds.neLng),
    );
  }

  aggregateStates(bounds) {
    return [...this.stateSummaries.values()]
      .filter((summary) =>
        isPointInBounds(summary.latitude, summary.longitude, bounds),
      )
      .map((summary) => ({
        state: summary.code,
        count: summary.count,
        latitude: summary.latitude,
        longitude: summary.longitude,
      }))
      .sort((left, right) => right.count - left.count);
  }

  getClusters(bounds) {
    const clusters = this.clusterIndex.getClusters(
      normalizeBbox(bounds.swLng, bounds.swLat, bounds.neLng, bounds.neLat),
      Math.round(bounds.zoom),
    );

    return clusters.map((feature) => {
      const [longitude, latitude] = feature.geometry.coordinates;

      if (feature.properties.cluster) {
        return {
          kind: "cluster",
          clusterId: feature.properties.cluster_id ?? 0,
          count: feature.properties.point_count ?? 0,
          latitude,
          longitude,
        };
      }

      return {
        kind: "point",
        id: feature.properties.storeId ?? "",
        brandInitial: feature.properties.brandInitial ?? "?",
        city: feature.properties.city ?? "",
        state: feature.properties.state ?? "",
        status: feature.properties.status ?? "UNKNOWN",
        zipcode: feature.properties.zipcode ?? "",
        type: feature.properties.type ?? "",
        channel: feature.properties.channel ?? "",
        latitude,
        longitude,
      };
    });
  }

  getStores(bounds) {
    const grouped = new Map();

    for (const store of this.filterStores(bounds)) {
      const key = buildStoreGroupingKey(store.latitude, store.longitude);
      const current = grouped.get(key) ?? [];
      current.push({
        id: store.id,
        brandInitial: store.brandInitial,
        city: store.city,
        state: store.state,
        status: store.status,
        zipcode: store.zipcode,
        type: store.type,
        channel: store.channel,
        latitude: store.latitude,
        longitude: store.longitude,
      });
      grouped.set(key, current);
    }

    return [...grouped.values()].map((storesAtPoint) => {
      if (storesAtPoint.length === 1) {
        return storesAtPoint[0];
      }

      return {
        kind: "group",
        id: `group-${buildStoreGroupingKey(
          storesAtPoint[0].latitude,
          storesAtPoint[0].longitude,
        )}`,
        count: storesAtPoint.length,
        latitude: storesAtPoint[0].latitude,
        longitude: storesAtPoint[0].longitude,
        stores: storesAtPoint,
      };
    });
  }
}

function isLongitudeInBounds(longitude, west, east) {
  if (west <= east) {
    return longitude >= west && longitude <= east;
  }

  return longitude >= west || longitude <= east;
}

function normalizeBbox(west, south, east, north) {
  if (west <= east) {
    return [west, south, east, north];
  }

  return [-180, south, 180, north];
}

function detectSeparator(filePath) {
  const firstLine = fs.readFileSync(filePath, "utf8").split(/\r?\n/, 1)[0] ?? "";

  if (firstLine.includes("\t")) {
    return "\t";
  }

  return ",";
}

function buildStoreGroupingKey(latitude, longitude) {
  // Group very close points so overlapping deep-zoom markers remain clickable.
  return `${latitude.toFixed(4)}:${longitude.toFixed(4)}`;
}

function isPointInBounds(latitude, longitude, bounds) {
  return (
    latitude <= bounds.neLat &&
    latitude >= bounds.swLat &&
    isLongitudeInBounds(longitude, bounds.swLng, bounds.neLng)
  );
}

function buildStateSummaries(stores) {
  const summaries = new Map();

  for (const store of stores) {
    const key = normalizeStateName(store.state);
    const metadata = STATE_METADATA[key];
    const existing = summaries.get(key) ?? {
      state: key,
      code: metadata?.code ?? toStateCodeFallback(store.state),
      latitude: metadata?.latitude ?? store.latitude,
      longitude: metadata?.longitude ?? store.longitude,
      count: 0,
    };

    existing.count += 1;
    summaries.set(key, existing);
  }

  return summaries;
}

function normalizeStateName(state) {
  return String(state ?? "").trim().toLowerCase();
}

function toStateCodeFallback(state) {
  return String(state ?? "")
    .trim()
    .split(/\s+/)
    .map((part) => part[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}
