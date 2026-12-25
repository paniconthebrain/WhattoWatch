// The watchlist, kept on the phone.
const List = (() => {
  const STATUSES = ["To watch", "Watching", "Rewatch", "Watched", "Loved it", "Not interested"];
  let items = [], imported = new Set(), save = () => {};

  const keyOf = (t) => [t.type, t.title, t.year].join("|");
  function tidy(t) {
    const s = String(t.status || "").trim().toLowerCase(), note = String(t.note || "");
    let status = STATUSES.find((x) => x.toLowerCase() === s) || (s === "not watched" || !s ? "To watch" : "Not interested");
    if (status === "Watched" && /favou?rite|loved/i.test(note)) status = "Loved it";
    const o = { type: t.type, title: String(t.title).trim(), year: String(t.year || ""), genre: t.genre || "", status, note };
    o.key = keyOf(o);
    return o;
  }
  const find = (key) => items.find((t) => t.key === key);
  const commit = () => save({ items, imported: [...imported] });

  return {
    STATUSES, find,
    all: () => items,
    open(stored, saver) {
      items = stored?.items || [];
      imported = new Set(stored?.imported || []);
      save = saver;
    },
    // Titles packed with the app. Each is taken once, so one you removed stays removed after an update.
    bring(titles) {
      let n = 0;
      for (const t of titles.map(tidy)) {
        if (imported.has(t.key)) continue;
        imported.add(t.key);
        if (!find(t.key)) { items.push(t); n++; }
      }
      if (n) commit();
      return n;
    },
    add(t) { const o = tidy(t); if (!find(o.key)) items.push(o); commit(); return find(o.key); },
    set(key, change) { const t = find(key); if (t) { Object.assign(t, change); commit(); } return t; },
    remove(key) { items = items.filter((t) => t.key !== key); commit(); },
    // Tab-separated, so it pastes into any spreadsheet as columns.
    text: () => [["Type", "Title", "Year", "Genre", "Status", "Notes"], ...items.map((t) => [t.type, t.title, t.year, t.genre, t.status, t.note])]
      .map((r) => r.map((v) => String(v).replace(/\s+/g, " ")).join("\t")).join("\n"),
  };
})();
if (typeof module !== "undefined") module.exports = List;
