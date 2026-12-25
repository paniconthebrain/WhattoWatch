{
  const SERVER = "Google Sheets", TOOL = "get_values";
  const WEEK = 7 * 24 * 3600e3;
  const sheetId = window.WATCH_CONFIG?.sheetId || "";
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  const tabs = Picker.TABS.map((t) => ({ ...t, rows: null, error: null, at: 0, retried: false }));
  const seen = new Set();
  let mcp = null, current = null, turning = 0, loading = false;

  // ---- What this phone remembers: the filters, and today's pick
  const today = () => new Date().toLocaleDateString("en-CA");
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("wtw")) || {}; } catch {}
  let type = ["All", ...Picker.TABS.map((t) => t.type)].includes(saved.type) ? saved.type : "All";
  let mood = Picker.MOODS.some((m) => m.id === saved.mood) ? saved.mood : "any";
  const remember = () => {
    try { localStorage.setItem("wtw", JSON.stringify({ type, mood, pick: current?.key, day: today() })); } catch {}
  };

  // ---- Board
  function show(title, genre = "", kind = "", note = "") {
    $("title").textContent = title;
    const longest = Math.max(...title.split(/\s+/).map((w) => w.length));
    const size = Math.min(title.length > 42 ? 36 : title.length > 22 ? 44 : 60, 600 / longest);
    $("title").style.setProperty("--size", Math.max(24, size) + "px");
    $("genre").textContent = genre;
    $("kind").textContent = kind;
    $("kind").hidden = !kind;
    $("note").textContent = note;
    $("note").hidden = !note;
    $("fix").hidden = true;
    Art.paint(kind ? title : "", kind ? (mood === "any" ? Picker.moodOf(current) : mood) : "quiet");
  }
  function offer(label, action) {
    $("fix").textContent = label;
    $("fix").onclick = action;
    $("fix").hidden = false;
  }
  function showTitle(t) {
    const status = t.status.toLowerCase();
    const extra = status === "watching" ? "Already started" : status === "rewatch" ? "Rewatch" : "";
    show(t.title, t.genre, [t.type, t.year, extra].filter(Boolean).join(" · "), t.note);
  }

  // ---- Choosing
  const titles = () => tabs.flatMap((t) => t.rows || []);
  const fits = () => Picker.pool(titles(), type, mood);
  const settled = () => tabs.every((t) => t.rows || t.error);

  function spin() {
    current = Picker.pick(fits(), seen, current?.key);
    remember();
    // On a phone the filters can be scrolled past the screen: bring the pick back into view.
    if (scrollY > 0) scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" });
    if (!current || calm.matches) return draw();
    clearTimeout(turning);
    document.body.classList.add("turning");
    turning = setTimeout(draw, 280);
  }

  function draw() {
    clearTimeout(turning);
    document.body.classList.remove("turning");
    const failed = tabs.filter((t) => t.error);
    const pool = fits();
    $("spin").disabled = pool.length < 2;
    $("reload").disabled = !mcp || loading;
    if (!settled()) return;

    if (failed.length === tabs.length) {
      const [title, text, button] = explain(failed[0].error);
      show(title, text);
      if (button) offer(button, reload);
      $("status").textContent = "";
    } else {
      if (current) showTitle(current);
      else {
        show("Nothing fits", "No title left to watch matches this type and mood.");
        if (type !== "All" || mood !== "any") offer("Clear filters", () => { type = "All"; mood = "any"; drawFilters(); spin(); });
      }
      const oldest = Math.min(...tabs.filter((t) => t.rows).map((t) => t.at));
      const d = new Date(oldest), time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      const when = d.toDateString() === new Date().toDateString() ? time : d.toLocaleDateString([], { day: "numeric", month: "short" }) + ", " + time;
      $("status").textContent = (mood === "any" ? `${pool.length} ${pool.length === 1 ? "title" : "titles"}` : `${pool.length} in ${Picker.MOODS.find((m) => m.id === mood).says}`) + `. Read at ${when}.` +
        (failed.length ? ` Couldn't read ${failed.map((t) => t.tab).join(" or ")}, so ${failed.length > 1 ? "those are" : "it is"} left out or out of date.` : "");
    }
    $("board").setAttribute("aria-busy", "false");
  }

  // ---- Reading the sheet
  function explain({ code, message }) {
    switch (code) {
      case "needs_reauth": return ["Reconnect Google Sheets", "Your sign-in has expired. Reconnect it in Claude under Settings, Connectors.", "Try again"];
      case "server_not_connected": case "server_not_found": case "selection_required":
        return ["Connect Google Sheets", "Turn on the Google Sheets connector in Claude under Settings, Connectors.", "Try again"];
      case "approval_required": case "consent_required": case "not_in_manifest":
        return ["Allow access", "This app needs your permission to read the sheet.", "Allow reading the sheet"];
      case "blocked_by_policy": return ["Sheet unavailable", "Google Sheets can't be read from this view.", "Try again"];
      case "tool_error": return ["Couldn't read the sheet", message || "Check that the sheet still exists and its tabs have the same names.", "Try again"];
      case "bad_shape": return ["Columns not found", "Each tab needs Title and Status headings in its first row.", "Try again"];
      case "no_config": return ["No sheet set", "Copy config.example.js to config.js and add your sheet ID."];
      case "no_claude": return ["Open this in Claude", "The list is read through your Google Sheets connector, so the app only works from its claude.ai link while you're signed in."];
      default: return ["Sheet didn't answer", "Google Sheets may be busy. Try again in a moment.", "Try again"];
    }
  }

  const input = (tab) => ({ spreadsheetId: sheetId, range: tab.tab + "!A:F" });

  function receive(tab, ev) {
    if (ev.type === "data") {
      try {
        const p = ev.result.payload;
        const values = p?.values || p?.content?.values;
        if (!Array.isArray(values)) throw new Error("No values");
        tab.rows = Picker.parse(values, tab.type);
        tab.error = null;
        tab.at = ev.result.cache?.storedAt || Date.now();
      } catch {
        tab.rows = null;
        tab.error = { code: "bad_shape" };
      }
    } else {
      tab.error = ev.error;
      const denied = ["needs_reauth", "server_not_connected", "blocked_by_policy", "approval_required", "consent_required", "not_in_manifest"];
      if (denied.includes(tab.error.code)) tab.rows = null;
      if (tab.error.retryable && !tab.retried) {
        tab.retried = true;
        setTimeout(() => read(tab), (tab.error.retryAfterMs || 1500) + Math.random() * 1000);
      }
    }
    update();
  }

  // After new data: keep the pick on screen unless the sheet now rules it out.
  function update() {
    if (!settled()) return draw();
    const pool = fits();
    const key = current?.key || (saved.day === today() ? saved.pick : null);
    const same = pool.find((t) => t.key === key);
    if (same) { current = same; seen.add(same.key); draw(); }
    else if (pool.length) spin();
    else { current = null; draw(); }
  }

  const read = (tab) => mcp.callTool(SERVER, TOOL, input(tab), { cache: { refresh: true, gcTime: WEEK } })
    .then((result) => receive(tab, { type: "data", result }), (error) => receive(tab, { type: "error", error }));

  async function reload() {
    if (loading) return;
    loading = true;
    $("reload").disabled = $("fix").disabled = true;
    $("reload").textContent = "Reloading";
    for (const tab of tabs) { tab.retried = false; await read(tab); }
    loading = false;
    $("fix").disabled = false;
    $("reload").textContent = "Reload from sheet";
    draw();
  }

  // One tab after another, so the first visit asks for permission only once.
  // Shows the last copy at once, then refreshes it, also on coming back to the page.
  function watch(i) {
    const tab = tabs[i];
    if (!tab) return;
    let first = true;
    mcp.watchTool(SERVER, TOOL, input(tab), (ev) => {
      receive(tab, ev);
      if (first) { first = false; watch(i + 1); }
    }, { cache: { staleTime: 60e3, gcTime: WEEK }, refetchInterval: 600e3 });
  }

  // ---- Filters
  function radios(box, name, options, change) {
    for (const [id, label] of options) {
      const l = document.createElement("label"), r = document.createElement("input"), s = document.createElement("span");
      Object.assign(r, { type: "radio", name, id: name + "-" + id, value: id });
      r.onchange = () => { change(id); drawFilters(); remember(); if (settled() && titles().length) spin(); };
      s.textContent = label;
      l.append(r, s);
      box.append(l);
    }
  }
  function drawFilters() {
    $("type-" + type).checked = true;
    $("mood-" + mood).checked = true;
  }
  radios($("types"), "type", [["All", "All"], ["Movie", "Movies"], ["Series", "Series"], ["Anime", "Anime"]], (v) => (type = v));
  radios($("moods"), "mood", Picker.MOODS.map((m) => [m.id, m.label]), (v) => (mood = v));
  drawFilters();

  $("spin").onclick = spin;
  $("reload").onclick = reload;
  if (sheetId) $("sheet").href = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/edit`;

  (async () => {
    const stop = (code) => { tabs.forEach((t) => (t.error = { code })); draw(); };
    if (!sheetId) return stop("no_config");
    mcp = (await window.claude?.use?.("mcp")) || null;
    if (!mcp) return stop("no_claude");
    watch(0);
  })();
}
