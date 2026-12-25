// Pure logic: turning sheet rows into titles, and choosing one. No page code here.
const Picker = (() => {
  const TABS = [
    { type: "Movie", tab: "MovieWatchlist" },
    { type: "Series", tab: "SeriesWatchlist" },
    { type: "Anime", tab: "AnimeWatchlist" },
  ];

  // Anything else (Watched, Not interested, blank, a typo) is skipped.
  const ELIGIBLE = new Set(["not watched", "to watch", "rewatch", "watching"]);

  const DARK_LEAD = /^(crime|(psychological )?thriller|horror|spy)\b/i;
  // "Crime / Drama" is a crime show, not an emotional drama: when the first genre
  // is a dark one, the title doesn't count as chill or drama.
  const MOODS = [
    { id: "thriller", feel: "Gripped", genres: "thriller, crime", test: (t) => /crime|thriller|mystery|horror|\bspy\b|psychological/i.test(t.genre) },
    { id: "chill", feel: "Cheered up", genres: "comedy, romance", test: (t) => /comedy|romance|sitcom|slice of life|family/i.test(t.genre) && !DARK_LEAD.test(t.genre) },
    { id: "action", feel: "Fired up", genres: "action, sci-fi", test: (t) => /action|sci-?fi|adventure|superhero|mecha|martial arts/i.test(t.genre) },
    { id: "drama", feel: "Moved", genres: "emotional drama", test: (t) => /drama|\bwar\b/i.test(t.genre) && !DARK_LEAD.test(t.genre) },
    // The anime tab never says "Animation" in its genre, but all of it is.
    { id: "animation", feel: "Enchanted", genres: "animation", test: (t) => t.type === "Anime" || /animation|anime/i.test(t.genre) },
    { id: "any", feel: "Surprise me", genres: "any mood", test: () => true },
  ];

  const clean = (v) => String(v ?? "").trim().replace(/\s+/g, " ");

  // Columns are found by header name, so reordering them in the sheet is safe.
  function rows(values, type) {
    const head = (values[0] || []).map((h) => clean(h).toLowerCase());
    const col = (name) => head.indexOf(name);
    const at = { title: col("title"), year: col("year"), genre: col("genre"), status: col("status"), note: col("notes") };
    if (at.title < 0 || at.status < 0) throw new Error("Title or Status column not found");
    return values.slice(1).map((row) => {
      const t = { type };
      for (const k in at) t[k] = at[k] < 0 ? "" : clean(row[at[k]]);
      t.key = [type, t.title, t.year].join("|");
      return t;
    }).filter((t) => t.title);
  }
  const left = (t) => ELIGIBLE.has(t.status.toLowerCase());
  const parse = (values, type) => rows(values, type).filter(left);

  function pool(titles, type, moodId) {
    const mood = MOODS.find((m) => m.id === moodId);
    return titles.filter((t) => (type === "All" || t.type === type) && mood.test(t));
  }

  // The first mood a title belongs to, for its colour. "any" is last and always matches.
  const moodOf = (t) => MOODS.find((m) => m.test(t)).id;

  // No repeats until everything that fits has come up once.
  function pick(fits, seen, current, random = Math.random) {
    if (!fits.length) return null;
    let left = fits.filter((t) => !seen.has(t.key));
    if (!left.length) {
      fits.forEach((t) => seen.delete(t.key));
      left = fits.length > 1 ? fits.filter((t) => t.key !== current) : fits;
    }
    const t = left[Math.floor(random() * left.length)];
    seen.add(t.key);
    return t;
  }

  return { TABS, MOODS, rows, left, parse, pool, moodOf, pick };
})();
if (typeof module !== "undefined") module.exports = Picker;
