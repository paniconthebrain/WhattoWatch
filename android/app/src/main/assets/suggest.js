// "Something new": titles like the ones you watched. Movies and series come from a catalogue packed
// with the app (made from TMDB by tools/catalogue.js), anime live from AniList. Neither needs a key.
const Suggest = (() => {
  const ANILIST = "https://graphql.anilist.co";
  const GENRES = {
    Movie: { 28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime", 99: "Documentary", 18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History", 27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance", 878: "Sci-Fi", 53: "Thriller", 10752: "War", 37: "Western" },
    Series: { 10759: "Action", 16: "Animation", 35: "Comedy", 80: "Crime", 99: "Documentary", 18: "Drama", 10751: "Family", 10762: "Kids", 9648: "Mystery", 10765: "Sci-Fi", 10768: "War", 37: "Western" },
  };
  const ANIME = { thriller: ["Thriller", "Mystery", "Psychological"], chill: ["Comedy", "Romance", "Slice of Life"], action: ["Action", "Sci-Fi", "Adventure"], drama: ["Drama"] };
  const MEDIA = "id title{romaji english} synonyms format countryOfOrigin startDate{year} genres averageScore popularity description(asHtml:false) coverImage{extraLarge} isAdult relations{edges{relationType node{type}}}";

  const plain = (s) => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^the /, "");
  const DARK = /^(Crime|Thriller|Horror)$/;
  // Dark genres first, so the same mood rules work here as in the list.
  const inOrder = (genres) => [...genres.filter((g) => DARK.test(g)), ...genres.filter((g) => !DARK.test(g))];

  let library = [], shown = new Set(), queues = {}, tried = {}, onShown = () => {};
  let shelves = { Movie: null, Series: null }; // from the catalogue, most voted first

  class Problem extends Error { constructor(code) { super(code); this.code = code; } }

  async function anilist(query, variables) {
    let res;
    try {
      res = await fetch(ANILIST, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout?.(15000) });
    } catch { throw new Problem("offline"); }
    if (res.status === 429) throw new Problem("busy");
    // It answers 404 with the rest of the data when one of several searches finds nothing.
    const body = await res.json().catch(() => null);
    if (!body?.data) throw new Problem("service");
    return body.data;
  }

  // ---- One shape for both sources
  function make(type, id, title, others, year, genres, rating, about, poster) {
    const all = inOrder(genres);
    return { type, key: id, title, names: [title, ...others].filter(Boolean).map(plain), year: String(year || ""), genre: all.join(" / "), short: all.slice(0, 2).join(" / "),
      rating, about: about || "", poster: String(poster).startsWith("https://") ? poster : "", why: "", note: "", status: "" };
  }
  // Rows are [id, title, original title or "", year, genre ids, rating, overview, poster path, places of similar titles].
  function stock(catalogue) {
    for (const type of ["Movie", "Series"]) {
      const rows = catalogue?.[type];
      shelves[type] = rows?.length ? rows.map((r) => ({
        ...make(type, (type === "Movie" ? "m" : "s") + r[0], r[1], [r[2]], r[3], r[4].map((g) => GENRES[type][g]).filter(Boolean), r[5], r[6], r[7] ? "https://image.tmdb.org/t/p/w500" + r[7] : ""),
        like: r[8] || [],
      })) : null;
    }
    queues = {};
  }
  function fromAnilist(m, any) {
    if (!m || m.isAdult || !m.title) return null;
    if (!any) {
      if (m.countryOfOrigin !== "JP" || !["TV", "MOVIE", "ONA", "OVA", "TV_SHORT"].includes(m.format) || (m.averageScore || 0) < 68 || (m.popularity || 0) < 5000) return null;
      // A later season or a sequel film makes no sense before the first one.
      if (m.relations?.edges?.some((e) => e.relationType === "PREQUEL" && e.node?.type === "ANIME")) return null;
    }
    const text = String(m.description || "").replace(/<[^>]*>/g, " ").replace(/\(Source:[^)]*\)/gi, "").replace(/\s+/g, " ").trim();
    return make("Anime", "a" + m.id, m.title.english || m.title.romaji, [m.title.romaji, ...(m.synonyms || [])], m.startDate?.year, m.genres || [], (m.averageScore || 0) / 10, text, m.coverImage?.extraLarge || "");
  }

  // ---- What you already have, and what you liked
  function isMine(c) {
    return library.some((t) => {
      if (t.type !== c.type) return false;
      const mine = plain(t.title);
      if (c.type !== "Anime") return c.names.includes(mine) && !(t.year && c.year && Math.abs(t.year - c.year) > 2);
      // Later seasons of an anime you have aren't new: "Attack on Titan Season 2".
      return c.names.some((n) => n === mine || (mine.length > 3 && n.startsWith(mine + " ")) || (mine.length > 9 && n.endsWith(" " + mine)));
    });
  }
  function liked(type, moodId) {
    const mood = Picker.MOODS.find((m) => m.id === moodId), weight = { "Loved it": 6, Rewatch: 2, Watched: 1 };
    return library.filter((t) => t.type === type && weight[t.status] && !/(did ?n.?t|not) like|dislike|boring|dropped|hated/i.test(t.note) && mood.test(t))
      .map((t) => ({ t, w: /favou?rite|loved/i.test(t.note) && t.status === "Rewatch" ? 6 : weight[t.status] }));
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

  // ---- Finding titles
  function similarShelf(type, seeds) {
    const shelf = shelves[type];
    return seeds.flatMap((s) => {
      const name = plain(s.title), same = shelf.filter((c) => c.names.includes(name));
      const hit = same.find((c) => Math.abs(c.year - s.year) <= 1) || (!s.year && same[0]);
      return hit ? hit.like.map((i) => shelf[i] && { ...shelf[i], why: s.title }) : [];
    });
  }
  async function similarAnime(seeds) {
    const vars = Object.fromEntries(seeds.map((s, i) => ["s" + i, s.title]));
    const data = await anilist(`query(${seeds.map((_, i) => `$s${i}:String`)}){${seeds.map((_, i) => `m${i}:Media(search:$s${i},type:ANIME){recommendations(sort:RATING_DESC,perPage:15){nodes{mediaRecommendation{${MEDIA}}}}}`).join(" ")}}`, vars);
    return seeds.flatMap((s, i) => (data["m" + i]?.recommendations?.nodes || []).map((n) => { const c = fromAnilist(n.mediaRecommendation); return c && { ...c, why: s.title }; }));
  }
  async function browse(type, moodId) {
    if (type !== "Anime") return shelves[type].filter((c) => c.rating >= 7);
    const by = ANIME[moodId], p = 1 + Math.floor(Math.random() * 5);
    const data = await anilist(`query($p:Int${by ? ",$g:[String]" : ""}){Page(page:$p,perPage:40){media(type:ANIME,isAdult:false,sort:POPULARITY_DESC${by ? ",genre_in:$g" : ""}){${MEDIA}}}}`, by ? { p, g: by } : { p });
    return (data.Page?.media || []).map((m) => fromAnilist(m));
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
    const used = (tried[id] ||= new Set()), rounds = type === "Anime" ? 3 : 12;
    let found = [], out = [];
    for (let round = 0; round < rounds && out.length < 4; round++) {
      const from = liked(type, moodId).filter((x) => !used.has(x.t.key));
      if (!from.length) break;
      const seeds = draw(from, 3);
      seeds.forEach((s) => used.add(s.key));
      found.push(...(type === "Anime" ? await similarAnime(seeds) : similarShelf(type, seeds)));
      out = good(found);
    }
    for (let i = 0; i < (type === "Anime" ? 3 : 1) && !out.length; i++) out = good(await browse(type, moodId));
    // Better rated and more often recommended titles come earlier, with some luck.
    queues[id] = draw(out.map((t) => ({ t, w: (t.rating - 5) ** 2 * t.times })), 12);
  }

  const types = (type) => (type === "All" ? ["Movie", "Series", "Anime"] : [type]).filter((t) => t === "Anime" || shelves[t]);

  async function next(type, moodId) {
    let failed = null;
    // With All, start from a random type and try the others if it has nothing.
    for (const t of types(type).sort(() => Math.random() - 0.5)) {
      const id = t + "|" + moodId, fresh = () => (queues[id] = (queues[id] || []).filter((c) => !shown.has(c.key) && !isMine(c)));
      try {
        if (!fresh().length) await fill(t, moodId);
        const c = queues[id].shift();
        if (c) { shown.add(c.key); onShown([...shown]); return c; }
      } catch (e) { failed = e; }
    }
    throw failed || new Problem("empty");
  }

  // Titles to add by name.
  function searchShelves(text) {
    const q = plain(text);
    if (q.length < 2) return [];
    const rank = (c) => (c.names.includes(q) ? 0 : c.names.some((n) => n.startsWith(q)) ? 1 : 2);
    return ["Movie", "Series"].flatMap((t) => shelves[t] || []).filter((c) => c.names.some((n) => n.includes(q)) && !isMine(c))
      .sort((a, b) => rank(a) - rank(b)).slice(0, 8);
  }
  async function searchAnime(text) {
    const data = await anilist(`query($s:String){Page(perPage:6){media(search:$s,type:ANIME,isAdult:false,sort:SEARCH_MATCH){${MEDIA}}}}`, { s: text });
    return (data.Page?.media || []).map((m) => fromAnilist(m, true)).filter((c) => c && !library.some((t) => t.type === "Anime" && c.names.includes(plain(t.title))));
  }

  return {
    setup(o) {
      if (o.library) library = o.library;
      if (o.shown) shown = new Set(o.shown);
      if (o.onShown) onShown = o.onShown;
    },
    // After you mark something as watched, the next suggestions can start from it.
    learn() { queues = {}; tried = {}; },
    stock, next, types, searchShelves, searchAnime, plain,
    forget() { shown.clear(); tried = {}; onShown([]); },
    _: { liked, isMine },
  };
})();
if (typeof module !== "undefined") module.exports = Suggest;
