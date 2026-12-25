// Makes android/private/catalogue.json from TMDB: well rated, widely watched movies and series, and which are alike.
// Run it before a build to refresh the app's titles:  TMDB_TOKEN=... node tools/catalogue.js
// The token is TMDB's "API Read Access Token". It is used only here and never goes into the app.
const fs = require("fs"), path = require("path");
const API = "https://api.themoviedb.org/3", OUT = path.join(__dirname, "../android/private/catalogue.json");
const SKIP_TV = [10763, 10764, 10766, 10767]; // news, reality, soap, talk
const headers = process.env.TMDB_TOKEN ? { Authorization: "Bearer " + process.env.TMDB_TOKEN } : {};
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function get(where, params = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${API}${where}?${new URLSearchParams({ language: "en-US", ...params })}`, { headers, signal: AbortSignal.timeout(20000) });
      if (res.ok) return res.json();
      if (res.status === 404) return null;
      if (res.status !== 429 && res.status < 500) throw Object.assign(new Error(`TMDB answered ${res.status} for ${where}`), { final: true });
    } catch (e) { if (e.final || attempt > 4) throw e; }
    if (attempt > 4) throw new Error("TMDB keeps failing for " + where);
    await wait(1000 * 2 ** attempt);
  }
}
async function each(list, n, work) {
  const queue = [...list.entries()];
  await Promise.all(Array.from({ length: n }, async () => { for (let x; (x = queue.shift()); ) await work(x[1], x[0]); }));
}
function short(s, max = 340) {
  s = String(s || "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 120 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(" ")) + "…";
}

async function shelf(kind, pages) {
  const date = kind === "movie" ? "primary_release_date" : "first_air_date";
  const recent = new Date(Date.now() - 550 * 864e5).toISOString().slice(0, 10), now = new Date().toISOString().slice(0, 10);
  const asks = [
    ...Array.from({ length: pages }, (_, i) => ({ sort_by: "vote_count.desc", "vote_average.gte": 6.4, include_adult: false, page: i + 1 })),
    ...Array.from({ length: 8 }, (_, i) => ({ sort_by: "popularity.desc", "vote_average.gte": 6.8, "vote_count.gte": 120, include_adult: false, [date + ".gte"]: recent, [date + ".lte"]: now, page: i + 1 })),
  ];
  const got = [];
  await each(asks, 12, async (q, i) => { got[i] = (await get(`/discover/${kind}`, q))?.results || []; });
  const seen = new Map();
  for (const r of got.flat()) {
    const ids = r.genre_ids || [], title = r.title || r.name;
    if (!title || !r.overview || !ids.length || seen.has(r.id) || r.adult) continue;
    // Japanese animated series are the anime tab's job.
    if (kind === "tv" && (ids.some((g) => SKIP_TV.includes(g)) || (ids.includes(16) && r.original_language === "ja"))) continue;
    seen.set(r.id, r);
  }
  const all = [...seen.values()].sort((a, b) => b.vote_count - a.vote_count), place = new Map(all.map((r, i) => [r.id, i]));
  const rows = [];
  await each(all, 24, async (r, i) => {
    const like = ((await get(`/${kind}/${r.id}/recommendations`))?.results || []).map((x) => place.get(x.id)).filter((x) => x !== undefined && x !== i);
    const title = r.title || r.name, original = r.original_title || r.original_name;
    rows[i] = [r.id, title, original !== title && /^[\p{Script=Latin}\P{L}]+$/u.test(original || "") ? original : "", (r.release_date || r.first_air_date || "").slice(0, 4), r.genre_ids, Math.round(r.vote_average * 10) / 10, short(r.overview), r.poster_path || "", like.slice(0, 14)];
  });
  return rows;
}

if (require.main === module) (async () => {
  const [Movie, Series] = await Promise.all([shelf("movie", 90), shelf("tv", 60)]);
  if (Movie.length < 500 || Series.length < 300) throw new Error(`Too few titles: ${Movie.length} movies, ${Series.length} series`);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ made: new Date().toISOString().slice(0, 10), Movie, Series }));
  console.log(`${Movie.length} movies, ${Series.length} series, ${Math.round(fs.statSync(OUT).size / 1024)} KB`);
})().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { short };
