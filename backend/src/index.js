import "dotenv/config";
import cors from "cors";
import express from "express";
import { StoreRepository } from "./storeRepository.js";

const PORT = Number(process.env.PORT ?? 4000);

const app = express();
const storeRepository = new StoreRepository();

app.use(cors());
app.use(express.json());

app.get("/health", (_request, response) => {
  response.json({ ok: true, storesLoaded: storeRepository.getStoreCount() });
});

app.get("/stores", (request, response) => {
  const parsed = parseBoundsQuery(request.query);

  if (!parsed) {
    response.status(400).json({
      error:
        "Missing or invalid query params. Expected neLat, neLng, swLat, swLng, zoom.",
    });
    return;
  }

  const payload = storeRepository.query(parsed);
  response.json(payload);
});

async function start() {
  await storeRepository.load();

  app.listen(PORT, () => {
    console.log(
      `Retail map backend listening on http://localhost:${PORT} with ${storeRepository.getStoreCount()} stores`,
    );
  });
}

start().catch((error) => {
  console.error("Failed to start backend", error);
  process.exit(1);
});

function parseBoundsQuery(query) {
  const neLat = Number(query.neLat);
  const neLng = Number(query.neLng);
  const swLat = Number(query.swLat);
  const swLng = Number(query.swLng);
  const zoom = Number(query.zoom);

  const values = [neLat, neLng, swLat, swLng, zoom];
  if (values.some((value) => !Number.isFinite(value))) {
    return null;
  }

  return {
    neLat,
    neLng,
    swLat,
    swLng,
    zoom,
  };
}
