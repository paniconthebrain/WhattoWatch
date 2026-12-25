// "Something new": titles like the ones you watched. Movies and series come from a catalogue packed
// with the app (made by tools/catalogue.js), anime live from AniList. Neither needs an account or a key.
const Suggest = (() => {
  const ANILIST = "https://graphql.anilist.co";
  const ANIME = { thriller: ["Thriller", "Mystery", "Psychological"], chill: ["Comedy", "Romance", "Slice of Life"], action: ["Action", "Sci-Fi", "Adventure"], drama: ["Drama"] };
  const MEDIA = "id title{romaji english} synonyms format countryOfOrigin startDate{year} genres averageScore popularity description(asHtml:false) coverImage{extraLarge} isAdult relations{edges{relationType node{type}}}";

  const plain = (s) => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^the /, "");
  const DARK = /^(Crime|Thriller|Horror)$/;
  // Dark genres first, so the same mood rules work here as in the list.
  const inOrder = (genres) => [...genres.filter((g) => DARK.test(g)), ...genres.filter((g) => !DARK.test(g))];

  const plains = new WeakMap(), nameOf = (t) => plains.get(t) || (plains.set(t, plain(t.title)), plains.get(t));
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
  function make(type, key, title, names, year, genre, rating, score, about, poster, source) {
    return { type, key, title, names: [plain(title), ...names], year: String(year || ""), genre, short: genre.split(" / ").slice(0, 2).join(" / "),
      rating, score, about: about || "", poster: poster || "", source, why: "", note: "", status: "" };
  }
  // Rows are [title, other names (already plain), year, genre, rating, score in words, about, poster, page, places of similar titles, place of the one it follows].
  function stock(catalogue) {
    for (const type of ["Movie", "Series"]) {
      const rows = catalogue?.[type], movie = type === "Movie";
      shelves[type] = rows?.length ? rows.map((r) => ({
        ...make(type, (movie ? "m:" : "s:") + r[8], r[0], r[1] || [], r[2], r[3], r[4], r[5], r[6], r[7] && "https://static.tvmaze.com/uploads/images/original_untouched/" + r[7],
          typeof r[8] === "string" ? ["Wikipedia", "https://en.wikipedia.org/wiki/" + encodeURIComponent(r[8].replace(/ /g, "_"))] : ["TVmaze", "https://www.tvmaze.com/shows/" + r[8]]),
        like: r[9] || [], after: r[10] ?? -1,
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
    const rating = (m.averageScore || 0) / 10, poster = m.coverImage?.extraLarge || "";
    return make("Anime", "a" + m.id, m.title.english || m.title.romaji, [m.title.romaji, ...(m.synonyms || [])].filter(Boolean).map(plain), m.startDate?.year, inOrder(m.genres || []).join(" / "), rating,
      rating ? `${rating.toFixed(1)} out of 10` : "", text, poster.startsWith("https://") ? poster : "", ["AniList", "https://anilist.co/anime/" + m.id]);
  }

  // ---- What you already have, and what you liked
  const WATCHED = /^(Watched|Loved it|Rewatch)$/;
  // An anime film may be in the list as a movie, so other types count too when the year agrees.
  const same = (t, c) => c.names.includes(nameOf(t)) && (t.type === c.type ? !t.year || !c.year || Math.abs(t.year - c.year) <= 2 : !!t.year && Math.abs(t.year - c.year) <= 1);
  // A sequel makes no sense before the one it follows. -1: it follows nothing, -2: something the catalogue doesn't have.
  const early = (c) => c.after < -1 || (c.after >= 0 && !library.some((t) => WATCHED.test(t.status) && same(t, shelves[c.type][c.after])));
  function isMine(c) {
    return library.some((t) => {
      if (same(t, c)) return true;
      if (c.type !== "Anime" || t.type !== "Anime") return false;
      const mine = nameOf(t);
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
      const hits = shelf.filter((c) => same(s, c)), off = (c) => Math.abs(c.year - s.year);
      const hit = s.year ? hits.sort((a, b) => off(a) - off(b))[0] : hits[0];
      return hit ? hit.like.map((i, n) => shelf[i] && { ...shelf[i], why: s.title, near: 1.5 - n / 14 }) : [];
    });
  }
  async function similarAnime(seeds) {
    const vars = Object.fromEntries(seeds.map((s, i) => ["s" + i, s.title]));
    const data = await anilist(`query(${seeds.map((_, i) => `$s${i}:String`)}){${seeds.map((_, i) => `m${i}:Media(search:$s${i},type:ANIME){recommendations(sort:RATING_DESC,perPage:15){nodes{mediaRecommendation{${MEDIA}}}}}`).join(" ")}}`, vars);
    return seeds.flatMap((s, i) => (data["m" + i]?.recommendations?.nodes || []).map((n) => { const c = fromAnilist(n.mediaRecommendation); return c && { ...c, why: s.title }; }));
  }
  async function browse(type, moodId) {
    // The catalogue starts with the best known titles.
    if (type !== "Anime") return shelves[type].map((c, i) => ({ ...c, near: 1 / (1 + i / 300) })).filter((c) => c.rating >= 7);
    const by = ANIME[moodId], p = 1 + Math.floor(Math.random() * 5);
    const data = await anilist(`query($p:Int${by ? ",$g:[String]" : ""}){Page(page:$p,perPage:40){media(type:ANIME,isAdult:false,sort:POPULARITY_DESC${by ? ",genre_in:$g" : ""}){${MEDIA}}}}`, by ? { p, g: by } : { p });
    return (data.Page?.media || []).map((m) => fromAnilist(m));
  }

  async function fill(type, moodId) {
    const id = type + "|" + moodId, mood = Picker.MOODS.find((m) => m.id === moodId);
    // Nobody asks to be cheered up by a war romance.
    const sad = (c) => moodId === "chill" && /drama|\bwar\b|history/i.test(c.genre) && !/comedy|family|slice of life/i.test(c.genre);
    const good = (list) => {
      const byKey = new Map();
      for (const c of list) if (c && !shown.has(c.key) && mood.test(c) && !sad(c) && !isMine(c) && !early(c)) {
        const had = byKey.get(c.key);
        had ? (had.times += c.near || 1) : byKey.set(c.key, { ...c, times: c.near || 1 });
      }
      return [...byKey.values()];
    };
    const used = tried[id] || (tried[id] = new Set()), rounds = type === "Anime" ? 3 : 12;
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
    // Better rated, closer, newer and more often recommended titles come earlier, with some luck.
    const age = (t) => (t.year >= 1990 ? 1 : t.year >= 1970 ? 0.6 : 0.3);
    queues[id] = draw(out.map((t) => ({ t, w: Math.max(0.5, (t.rating || 6.5) - 5) ** 2 * t.times * age(t) })), 12);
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
