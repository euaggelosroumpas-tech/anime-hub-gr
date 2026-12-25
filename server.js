const { addonBuilder, getRouter } = require("stremio-addon-sdk");
const http = require("http");

const PREFIX_SICK = "sick:";
const PREFIX_AN1ME = "an1me:";
const ALLOWED_PREFIXES = [PREFIX_SICK, PREFIX_AN1ME];
const DEFAULT_FETCH_TIMEOUT_MS = Number(process.env.FETCH_TIMEOUT_MS || 8000);

const manifest = {
  id: "org.mygreek.dual-anime",
  version: "1.0.0",
  name: "GR Dub Anime (Dual Source)",
  description: "Ένωση δύο πηγών (sick: και an1me:) σε catalog, meta και stream",
  resources: ["catalog", "meta", "stream"],
  types: ["series", "movie"],
  idPrefixes: ALLOWED_PREFIXES,
  catalogs: [
    { type: "series", id: "gr_anime_combined", name: "GR Anime (Όλα)" },
    { type: "series", id: "gr_anime_sick", name: "SickFansubs" },
    { type: "series", id: "gr_anime_an1me", name: "An1me" }
  ]
};

const builder = new addonBuilder(manifest);

// --- 1. FETCH WITH TIMEOUT ---
async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} από ${url}`);
    }
    return res;
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`Timeout (${timeoutMs}ms) στο fetch: ${url}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    console.debug(`[fetch] ${url} (${Date.now() - startedAt}ms)`);
  }
}

// --- 2. VALIDATION & SANITIZATION ---
function isValidHttpUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function hasAllowedPrefix(id) {
  return typeof id === "string" && ALLOWED_PREFIXES.some((p) => id.startsWith(p));
}

function parsePrefixedId(rawId) {
  if (typeof rawId !== "string") return { source: null, rest: "" };
  for (const prefix of ALLOWED_PREFIXES) {
    if (rawId.startsWith(prefix)) {
      return {
        source: prefix.slice(0, -1),
        prefix,
        rest: rawId.slice(prefix.length)
      };
    }
  }
  return { source: null, prefix: null, rest: rawId };
}

function validateMeta(meta) {
  if (!meta || typeof meta !== "object") return null;
  if (!hasAllowedPrefix(meta.id)) return null;
  if (typeof meta.name !== "string" || !meta.name.trim()) return null;
  if (meta.type !== "series" && meta.type !== "movie") return null;

  const clean = {
    id: meta.id.trim(),
    type: meta.type,
    name: meta.name.trim()
  };

  if (isValidHttpUrl(meta.poster)) clean.poster = meta.poster.trim();
  if (isValidHttpUrl(meta.background)) clean.background = meta.background.trim();
  if (typeof meta.description === "string" && meta.description.trim()) {
    clean.description = meta.description.trim();
  }

  if (Array.isArray(meta.videos)) {
    clean.videos = validateVideos(meta.videos, clean.id);
  }

  return clean;
}

function validateMetas(metas) {
  if (!Array.isArray(metas)) return [];
  const valid = [];
  let dropped = 0;

  for (const item of metas) {
    const checked = validateMeta(item);
    if (checked) {
      valid.push(checked);
    } else {
      dropped++;
    }
  }

  if (dropped > 0) {
    console.warn(`[validate] Απορρίφθηκαν ${dropped} άκυρα meta αντικείμενα`);
  }
  return valid;
}

function validateVideos(videos, expectedSeriesPrefix) {
  const valid = [];
  let dropped = 0;

  for (const v of videos) {
    if (!v || typeof v !== "object") {
      dropped++;
      continue;
    }
    if (!hasAllowedPrefix(v.id)) {
      dropped++;
      continue;
    }
    if (expectedSeriesPrefix && !v.id.startsWith(expectedSeriesPrefix.split(":")[0] + ":")) {
      dropped++;
      continue;
    }
    if (typeof v.title !== "string" || !v.title.trim()) {
      dropped++;
      continue;
    }

    const video = {
      id: v.id.trim(),
      title: v.title.trim()
    };

    if (Number.isInteger(v.season) && v.season >= 0) video.season = v.season;
    if (Number.isInteger(v.episode) && v.episode >= 0) video.episode = v.episode;
    if (typeof v.released === "string" && v.released.trim()) video.released = v.released.trim();

    valid.push(video);
  }

  if (dropped > 0) {
    console.warn(`[validate] Απορρίφθηκαν ${dropped} άκυρα video αντικείμενα`);
  }
  return valid;
}

function validateStreams(streams) {
  if (!Array.isArray(streams)) return [];
  const valid = [];
  let dropped = 0;

  for (const s of streams) {
    if (!s || typeof s !== "object") {
      dropped++;
      continue;
    }

    const hasUrl = isValidHttpUrl(s.url);
    const hasInfoHash = typeof s.infoHash === "string" && /^[a-fA-F0-9]{40}$/.test(s.infoHash.trim());

    if (!hasUrl && !hasInfoHash) {
      dropped++;
      continue;
    }

    const clean = {};
    if (hasUrl) clean.url = s.url.trim();
    if (hasInfoHash) clean.infoHash = s.infoHash.trim().toLowerCase();
    if (typeof s.name === "string" && s.name.trim()) clean.name = s.name.trim();
    if (typeof s.title === "string" && s.title.trim()) clean.title = s.title.trim();
    if (Number.isInteger(s.fileIdx) && s.fileIdx >= 0) clean.fileIdx = s.fileIdx;

    valid.push(clean);
  }

  if (dropped > 0) {
    console.warn(`[validate] Απορρίφθηκαν ${dropped} άκυρα stream αντικείμενα`);
  }
  return valid;
}

// --- ADAPTERS (placeholders για σύνδεση με τις πηγές σου) ---
async function fetchSickCatalog(type) {
  // Παράδειγμα χρήσης fetchWithTimeout:
  // const res = await fetchWithTimeout("https://sickfansubs.com/api/projects");
  return [
    {
      id: `${PREFIX_SICK}904944d801099a29452e66e3e690d886`,
      type,
      name: "Project (SickFansubs)"
    }
  ];
}

async function fetchSickMeta(type, projectId) {
  return {
    id: `${PREFIX_SICK}${projectId}`,
    type,
    name: `Project ${projectId.slice(0, 8)}`,
    videos: [
      { id: `${PREFIX_SICK}${projectId}:1:1`, title: "Επεισόδιο 1", season: 1, episode: 1 }
    ]
  };
}

async function fetchSickStreams(_type, videoId) {
  return [
    {
      name: "Sick",
      title: `Stream για ${videoId}`,
      url: "https://example.com/sick-video.m3u8"
    }
  ];
}

async function fetchAn1meCatalog(type) {
  return [
    {
      id: `${PREFIX_AN1ME}one-piece`,
      type,
      name: "One Piece (an1me)"
    }
  ];
}

async function fetchAn1meMeta(type, slug) {
  return {
    id: `${PREFIX_AN1ME}${slug}`,
    type,
    name: slug,
    videos: [
      { id: `${PREFIX_AN1ME}${slug}:1:1180`, title: "Episode 1180", season: 1, episode: 1180 }
    ]
  };
}

async function fetchAn1meStreams(_type, videoId) {
  return [
    {
      name: "an1me",
      title: `Stream για ${videoId}`,
      url: "https://example.com/an1me-video.m3u8"
    }
  ];
}

// --- HANDLERS ---
builder.defineCatalogHandler(async ({ type, id }) => {
  const startedAt = Date.now();
  let rawMetas = [];

  if (id === "gr_anime_sick") {
    rawMetas = await fetchSickCatalog(type);
  } else if (id === "gr_anime_an1me") {
    rawMetas = await fetchAn1meCatalog(type);
  } else if (id === "gr_anime_combined") {
    const results = await Promise.allSettled([
      fetchSickCatalog(type),
      fetchAn1meCatalog(type)
    ]);

    results.forEach((r, idx) => {
      if (r.status === "rejected") {
        const sourceName = idx === 0 ? "sick" : "an1me";
        console.error(`[catalog:${sourceName}] απέτυχε:`, r.reason?.message || r.reason);
      } else {
        rawMetas.push(...r.value);
      }
    });
  }

  const metas = validateMetas(rawMetas);
  console.log(`[handler:catalog] id=${id} type=${type} valid=${metas.length} (${Date.now() - startedAt}ms)`);
  return { metas };
});

builder.defineMetaHandler(async ({ type, id }) => {
  const startedAt = Date.now();
  const { source, rest } = parsePrefixedId(id);
  const seriesId = rest.split(":")[0];

  let rawMeta = null;
  if (source === "sick") {
    rawMeta = await fetchSickMeta(type, seriesId);
  } else if (source === "an1me") {
    rawMeta = await fetchAn1meMeta(type, seriesId);
  }

  const meta = validateMeta(rawMeta);
  console.log(
    `[handler:meta] id=${id} source=${source || "none"} ok=${Boolean(meta)} videos=${meta?.videos?.length || 0} (${Date.now() - startedAt}ms)`
  );
  return { meta };
});

builder.defineStreamHandler(async ({ type, id }) => {
  const startedAt = Date.now();
  const { source, rest } = parsePrefixedId(id);

  let rawStreams = [];
  if (source === "sick") {
    
