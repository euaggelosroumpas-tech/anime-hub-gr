const { addonBuilder, serveHTTP } = require("stremio-addon-sdk");

const PORT = Number(process.env.PORT || 7000);
const AN1ME_HOME = "https://an1me.to/";
const AN1ME_EXAMPLE = "https://an1me.to/watch/one-piece-episode-1180/";
const SICK_PROJECT = "https://sickfansubs.com/projects/904944d801099a29452e66e3e690d886";

const manifest = {
  id: "gr.animehub.catalog",
  version: "1.0.0",
  name: "Anime Hub GR",
  description: "Ελληνικός κατάλογος anime με αναζήτηση και συνδέσμους προς An1me και Sick-Fansubs.",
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

async function jikan(path) {
  const cached = cache.get(path);
  if (cached && Date.now() - cached.at < TTL) return cached.value;
  const response = await fetch("https://api.jikan.moe/v4" + path, {
    headers: { "User-Agent": "AnimeHubGR/1.0 (catalog addon)" }
  });
  if (!response.ok) throw new Error("Anime catalog API returned " + response.status);
  const json = await response.json();
  cache.set(path, { at: Date.now(), value: json });
  return json;
}

function toPreview(a) {
  const image = a.images?.jpg?.large_image_url || a.images?.jpg?.image_url;
  return {
    id: `animehubgr:${a.mal_id}`,
    type: "series",
    name: a.title_english || a.title || "Unknown anime",
    poster: image,
    posterShape: "poster",
    description: (a.synopsis || "Πληροφορίες anime από δημόσιο κατάλογο.").slice(0, 900),
    releaseInfo: a.year ? String(a.year) : (a.aired?.prop?.from?.year ? String(a.aired.prop.from.year) : ""),
    genres: (a.genres || []).map(g => g.name).slice(0, 8)
  };
}

builder.defineCatalogHandler(async ({ extra = {} }) => {
  try {
    const q = (extra.search || "").trim();
    const path = q
      ? `/anime?q=${encodeURIComponent(q)}&limit=20&order_by=popularity&sort=asc`
      : `/seasons/now?limit=20`;
    const result = await jikan(path);
    return { metas: (result.data || []).map(toPreview) };
  } catch (error) {
    console.error("Catalog error:", error.message);
    return { metas: [] };
  }
});

builder.defineMetaHandler(async ({ id }) => {
  const malId = String(id || "").split(":").pop();
  if (!/^\d+$/.test(malId)) return { meta: null };
  try {
    const result = await jikan(`/anime/${malId}/full`);
    const a = result.data;
    const sourceLinks = [
      `An1me: ${AN1ME_HOME}`,
      `Παράδειγμα επεισοδίου An1me (One Piece 1180): ${AN1ME_EXAMPLE}`,
      `Sick-Fansubs project: ${SICK_PROJECT}`
    ].join("\n");
    return {
      meta: {
        id,
        type: "series",
        name: a.title_english || a.title,
        poster: a.images?.jpg?.large_image_url,
        background: a.images?.jpg?.large_image_url,
        description: `${a.synopsis || ""}\n\n--- Anime Hub GR / Πηγές ---\n${sourceLinks}`,
        releaseInfo: a.year ? String(a.year) : "",
        runtime: a.duration || undefined,
        genres: (a.genres || []).map(g => g.name),
        website: a.url,
        videos: []
      }
    };
  } catch (error) {
    console.error("Metadata error:", error.message);
    return { meta: null };
  }
});

serveHTTP(builder.getInterface(), { port: PORT });
console.log(`Anime Hub GR listening on http://127.0.0.1:${PORT}/manifest.json`);
