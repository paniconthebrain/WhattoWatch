// "Something new": titles like the ones you watched, from TMDB (movies, series) and AniList (anime).
const Suggest = (() => {
  const TMDB = "https://api.themoviedb.org/3", ANILIST = "https://graphql.anilist.co";
  const MOVIE = { 28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime", 99: "Documentary", 18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History", 27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance", 878: "Sci-Fi", 53: "Thriller", 10752: "War", 37: "Western" };
  const TV = { 10759: "Action", 16: "Animation", 35: "Comedy", 80: "Crime", 99: "Documentary", 18: "Drama", 10751: "Family", 10762: "Kids", 9648: "Mystery", 10765: "Sci-Fi", 10768: "War", 37: "Western" };
  const SKIP_TV = [10763, 10764, 10766, 10767]; // news, reality, soap, talk
  // Genres to browse by when nothing watched points to a title.
  const BROWSE = {
    Movie: { thriller: "53|80|9648", chill: "35|10749", action: "28|878|12", drama: "18", animation: "16" },
    Series: { thriller: "80|9648", chill: "35", action: "10759|10765", drama: "18", animation: "16" },
    Anime: { thriller: ["Thriller", "Mystery", "Psychological"], chill: ["Comedy", "Romance", "Slice of Life"], action: ["Action", "Sci-Fi", "Adventure"], drama: ["Drama"] },
  };
  const MEDIA = "id title{romaji english} synonyms format countryOfOrigin startDate{year} genres averageScore popularity description(asHtml:false) coverImage{extraLarge} isAdult relations{edges{relationType node{type}}}";

  const plain = (s) => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^the /, "");
  const DARK = /^(Crime|Thriller|Horror)$/;
  // Dark genres first, so the same mood rules work here as in the sheet.
  const inOrder = (genres) => [...genres.filter((g) => DARK.test(g)), ...genres.filter((g) => !DARK.test(g))];

  let key = "", library = [], shown = new Set(), queues = {}, tried = {}, onShown = () => {};

  class Problem extends Error { constructor(code) { super(code); this.code = code; } }

  async function get(url, options) {
    let res;
    try { res = await fetch(url, { ...options, signal: AbortSignal.timeout?.(15000) }); } catch { throw new Problem("offline"); }
    if (res.status === 401) throw new Problem("key");
    if (res.status === 429) throw new Problem("busy");
    const body = await res.json().catch(() => null);
    // AniList answers 404 with the rest of the data when one of several searches finds nothing.
    if (!body || (!res.ok && !body.data)) throw new Problem("service");
    return body;
  }
  function tmdb(path, params = {}) {
    const q = new URLSearchParams({ language: "en-US", include_adult: "false", ...params });
    const token = key.length > 60; // the long "read access token", not the short key
    if (!token) q.set("api_key", key);
    return get(`${TMDB}${path}?${q}`, token ? { headers: { Authorization: "Bearer " + key } } : {});
  }
  const anilist = (query, variables) => get(ANILIST, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables }) });

  // ---- One shape for every service
  function fromTmdb(type, r, why) {
    const names = type === "Movie" ? MOVIE : TV, ids = r.genre_ids || [];
    if (type === "Series" && (ids.some((g) => SKIP_TV.includes(g)) || (ids.includes(16) && r.original_language === "ja"))) return null;
    if ((r.vote_count || 0) < 100 || (r.vote_average || 0) < 6.4) return null;
    const title = r.title || r.name;
    return title && make(type, "t" + r.id, title, [r.original_title || r.original_name], (r.release_date || r.first_air_date || "").slice(0, 4),
      ids.map((g) => names[g]).filter(Boolean), r.vote_average, r.overview, r.poster_path ? "https://image.tmdb.org/t/p/w500" + r.poster_path : "", why);
  }
  function fromAnilist(m, why) {
    if (!m || m.isAdult || m.countryOfOrigin !== "JP" || !["TV", "MOVIE", "ONA", "OVA", "TV_SHORT"].includes(m.format) || (m.averageScore || 0) < 68 || (m.popularity || 0) < 5000) return null;
    // A later season or a sequel film makes no sense before the first one.
    if (m.relations?.edges?.some((e) => e.relationType === "PREQUEL" && e.node?.type === "ANIME")) return null;
    const text = String(m.description || "").replace(/<[^>]*>/g, " ").replace(/\(Source:[^)]*\)/gi, "").replace(/\s+/g, " ").trim();
    return make("Anime", "a" + m.id, m.title.english || m.title.romaji, [m.title.romaji, ...(m.synonyms || [])], String(m.startDate?.year || ""),
      m.genres || [], m.averageScore / 10, text, m.coverImage?.extraLarge || "", why);
  }
  function make(type, id, title, others, year, genres, rating, about, poster, why) {
    const all = inOrder(genres);
    return { type, key: id, title, names: [title, ...others].filter(Boolean).map(plain), year, genre: all.join(" / "), short: all.slice(0, 2).join(" / "),
      rating, about: about || "", poster: poster.startsWith("https://") ? poster : "", why, note: "", status: "" };
  }

  // ---- What you already have, and what you liked
  function isMine(c) {
    return library.some((t) => {
      if (t.type !== c.type) return false;
      const mine = plain(t.title);
      // Sequels and later seasons of an anime you have aren't new: "Attack on Titan Season 2".
      return c.names.some((n) => n === mine || (c.type === "Anime" && ((mine.length > 3 && n.startsWith(mine + " ")) || (mine.length > 9 && n.endsWith(" " + mine)))));
    });
  }
  // Watched titles, with favourites and rewatches counting for more and disliked ones left out.
  function liked(type, moodId) {
    const mood = Picker.MOODS.find((m) => m.id === moodId);
    return library.filter((t) => t.type === type && /^(watched|rewatch)$/i.test(t.status) && !/(did ?n.?t|not) like|dislike|boring|dropped|hated/i.test(t.note) && mood.test(t))
      .map((t) => ({ t, w: /favou?rite|loved?\b/i.test(t.note) ? 6 : /rewatch/i.test(t.status + t.note) ? 2 : 1 }));
  }
  function draw(weighted, n) {
    const left = [...weighted], out = [];
    while (left.length && out.length < n) {
      let r = Math.random() * left.reduce((s, x) => s + x.w, 0), i = 0;
      while (i < left.length - 1 && (r -= left[i].w) > 0) i++;
      out.push(left.splice(i, 1)[0].t);
    }
    return out;
  }

  // ---- Asking the services
  async function similarTmdb(type, seed) {
    const kind = type === "Movie" ? "movie" : "tv";
    const found = (await tmdb(`/search/${kind}`, { query: seed.title })).results || [];
    const year = (r) => +(r.release_date || r.first_air_date || "0").slice(0, 4);
    const same = found.filter((r) => [r.title, r.name, r.original_title, r.original_name].some((n) => n && plain(n) === plain(seed.title)));
    const near = (list) => list.find((r) => Math.abs(year(r) - seed.year) <= 1);
    const hit = near(same) || near(found) || same[0];
    if (!hit) return [];
    const r = await tmdb(`/${kind}/${hit.id}/recommendations`);
    return (r.results || []).map((x) => fromTmdb(type, x, seed.title));
  }
  async function similarAnime(seeds) {
    const vars = Object.fromEntries(seeds.map((s, i) => ["s" + i, s.title]));
    const query = `query(${seeds.map((_, i) => `$s${i}:String`)}){${seeds.map((_, i) => `m${i}:Media(search:$s${i},type:ANIME){recommendations(sort:RATING_DESC,perPage:15){nodes{mediaRecommendation{${MEDIA}}}}}`).join(" ")}}`;
    const { data } = await anilist(query, vars);
    return seeds.flatMap((s, i) => (data?.["m" + i]?.recommendations?.nodes || []).map((n) => fromAnilist(n.mediaRecommendation, s.title)));
  }
  async function browse(type, moodId) {
    const by = BROWSE[type][moodId], page = 1 + Math.floor(Math.random() * 5);
    if (type === "Anime") {
      const { data } = await anilist(`query($p:Int,$g:[String]){Page(page:$p,perPage:40){media(type:ANIME,isAdult:false,sort:POPULARITY_DESC${by ? ",genre_in:$g" : ""}){${MEDIA}}}}`.replace("($p:Int,$g:[String])", by ? "($p:Int,$g:[String])" : "($p:Int)"), by ? { p: page, g: by } : { p: page });
      return (data?.Page?.media || []).map((m) => fromAnilist(m, ""));
    }
    const r = await tmdb(`/discover/${type === "Movie" ? "movie" : "tv"}`, { sort_by: "vote_count.desc", "vote_average.gte": "7", "vote_count.gte": "300", page, ...(by && { with_genres: by }) });
    return (r.results || []).map((x) => fromTmdb(type, x, ""));
  }

  async function fill(type, moodId) {
    const id = type + "|" + moodId, mood = Picker.MOODS.find((m) => m.id === moodId);
    const good = (list) => {
      const byKey = new Map();
      for (const c of list) if (c && !shown.has(c.key) && !isMine(c) && mood.test(c)) {
        const had = byKey.get(c.key);
        had ? had.times++ : byKey.set(c.key, { ...c, times: 1 });
      }
      return [...byKey.values()];
    };
    const used = (tried[id] ||= new Set());
    let out = [];
    for (let round = 0; round < 3 && out.length < 4; round++) {
      let from = liked(type, moodId).filter((x) => !used.has(x.t.key));
      if (!from.length) break;
      const seeds = draw(from, 3);
      seeds.forEach((s) => used.add(s.key));
      const list = type === "Anime" ? await similarAnime(seeds) : (await Promise.all(seeds.map((s) => similarTmdb(type, s)))).flat();
      out = good([...out, ...list]);
    }
    for (let i = 0; i < 3 && !out.length; i++) out = good(await browse(type, moodId));
    // Better rated and more often recommended titles come earlier, with some luck.
    queues[id] = draw(out.map((t) => ({ t, w: (t.rating - 5) ** 2 * t.times })), 12);
  }

  const types = (type) => (type === "All" ? Picker.TABS.map((t) => t.type) : [type]).filter((t) => t === "Anime" || key);

  async function next(type, moodId) {
    const able = types(type);
    if (!able.length) throw new Problem("nokey");
    let failed = null;
    // With All, start from a random type and try the others if it has nothing.
    for (const t of able.sort(() => Math.random() - 0.5)) {
      const id = t + "|" + moodId, fresh = () => (queues[id] = (queues[id] || []).filter((c) => !shown.has(c.key) && !isMine(c)));
      try {
        if (!fresh().length) await fill(t, moodId);
        const c = queues[id].shift();
        if (c) { shown.add(c.key); onShown([...shown]); return c; }
      } catch (e) { failed = e; }
    }
    throw failed || new Problem("empty");
  }

  return {
    setup(o) {
      if ("key" in o) key = String(o.key || "").trim();
      if (o.library) library = o.library;
      if (o.shown) shown = new Set(o.shown);
      if (o.onShown) onShown = o.onShown;
      if ("key" in o || o.library) { queues = {}; tried = {}; }
    },
    next, types, forget() { shown.clear(); tried = {}; onShown([]); },
    checkKey: () => tmdb("/configuration"),
    _: { plain, liked, isMine, fromTmdb, fromAnilist },
  };
})();
if (typeof module !== "undefined") module.exports = Suggest;
