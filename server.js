
const { addonBuilder, serveHTTP } = require("stremio-addon-sdk");

const PORT = Number(process.env.PORT || 7000);
const API = "https://api.tenrai.org/v1";

const manifest = {
  id: "gr.animehub.catalog",
  version: "1.0.2",
  name: "Anime Hub GR",
  description: "Ελληνικός κατάλογος anime με αναζήτηση.",
  resources: ["catalog", "meta"],
  types: ["series"],
  catalogs: [{
    type: "series",
    id: "animehub_search",
    name: "Anime Hub GR",
    extra: [{ name: "search", isRequired: false }]
  }],
  idPrefixes: ["animehubgr:"]
};

const builder = new addonBuilder(manifest);
const cache = new Map();
const TTL = 5 * 60 * 1000;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function jikan(path) {
  const cached = cache.get(path);

  if (cached && Date.now() - cached.at < TTL) {
    return cached.value;
  }

  let lastError;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(API + path, {
        headers: {
          "Accept": "application/json",
          "User-Agent": "AnimeHubGR/1.0"
        },
        signal: AbortSignal.timeout(15000)
      });

      if (response.status === 429 || response.status >= 500) {
        throw new Error("Jikan HTTP " + response.status);
      }

      if (!response.ok) {
        throw new Error("Jikan HTTP " + response.status);
      }

      const json = await response.json();

      cache.set(path, {
        at: Date.now(),
        value: json
      });

      return json;

    } catch (error) {
      lastError = error;
      console.error(`Jikan attempt ${attempt}:`, error.message);

      if (attempt < 3) {
        await sleep(attempt * 2000);
      }
    }
  }

  throw lastError;
}

function toPreview(a) {
  return {
    id: `animehubgr:${a.mal_id}`,
    type: "series",
    name: a.title_english || a.title,
    poster:
      a.images?.jpg?.large_image_url ||
      a.images?.jpg?.image_url,
    posterShape: "poster",
    description: (a.synopsis || "Anime information").slice(0, 900),
    releaseInfo: a.year ? String(a.year) : "",
    genres: (a.genres || []).map(g => g.name).slice(0, 8)
  };
}

builder.defineCatalogHandler(async ({ extra = {} }) => {
  try {
    const q = String(extra.search || "").trim();

    const params = new URLSearchParams({
      limit: "20",
      order_by: "popularity",
      sort: "asc"
    });

    const path = q
      ? `/anime?q=${encodeURIComponent(q)}&${params}`
      : `/seasons/now?limit=20`;

    console.log("Catalog request:", path);

    const result = await jikan(path);
    const metas = (result.data || []).map(toPreview);

    console.log("Anime results:", metas.length);

    return { metas };

  } catch (error) {
    console.error("CATALOG ERROR:", error);
    return { metas: [] };
  }
});

builder.defineMetaHandler(async ({ id }) => {
  try {
    const malId = String(id).split(":").pop();

    if (!/^\d+$/.test(malId)) {
      return { meta: null };
    }

    const result = await jikan(`/anime/${malId}/full`);
    const a = result.data;

    return {
      meta: {
        id,
        type: "series",
        name: a.title_english || a.title,
        poster: a.images?.jpg?.large_image_url,
        background: a.images?.jpg?.large_image_url,
        description: a.synopsis || "",
        releaseInfo: a.year ? String(a.year) : "",
        runtime: a.duration || undefined,
        genres: (a.genres || []).map(g => g.name),
        website: a.url,
        videos: []
      }
    };

  } catch (error) {
    console.error("META ERROR:", error);
    return { meta: null };
  }
});

serveHTTP(builder.getInterface(), { port: PORT });

console.log(`Anime Hub GR running on port ${PORT}`);
