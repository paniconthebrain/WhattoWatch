{
  const SERVER = "Google Sheets", TOOL = "get_values";
  const WEEK = 7 * 24 * 3600e3;
  const sheetId = window.WATCH_CONFIG?.sheetId || "";
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  const tabs = Picker.TABS.map((t) => ({ ...t, rows: null, error: null, at: 0, retried: false }));
  const seen = new Set();
  let mcp = null, current = null, turning = 0, loading = false;

  // ---- What this phone remembers: the type, and today's pick with its feeling
  const today = () => new Date().toLocaleDateString("en-CA");
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("wtw")) || {}; } catch {}
  let type = ["All", ...Picker.TABS.map((t) => t.type)].includes(saved.type) ? saved.type : "All";
  let mood = null; // null while the feelings are on screen
  let resume = saved.day === today() && saved.pick && Picker.MOODS.some((m) => m.id === saved.mood) ? saved : null;
  const remember = () => {
    try { localStorage.setItem("wtw", JSON.stringify({ type, mood, pick: current?.key, day: today() })); } catch {}
  };

  const titles = () => tabs.flatMap((t) => t.rows || []);
  const fits = (id = mood) => Picker.pool(titles(), type, id);
  const settled = () => tabs.every((t) => t.rows || t.error);
  const feeling = (id) => Picker.MOODS.find((m) => m.id === id);

  // ---- Home: the feelings
  const bands = {};
  for (const m of Picker.MOODS) {
    const b = document.createElement("button"), name = document.createElement("span"), more = document.createElement("small"), n = document.createElement("b");
    b.type = "button"; b.className = "band"; b.id = "feel-" + m.id; b.dataset.mood = m.id; b.disabled = true;
    name.className = "name"; name.textContent = m.feel;
    more.append(m.genres, n);
    b.append(name, more);
    b.onclick = () => choose(m.id);
    $("bands").append(b);
    bands[m.id] = { b, n };
  }
  for (const [id, label] of [["All", "All"], ["Movie", "Movies"], ["Series", "Series"], ["Anime", "Anime"]]) {
    const l = document.createElement("label"), r = document.createElement("input"), s = document.createElement("span");
    Object.assign(r, { type: "radio", name: "type", id: "type-" + id, value: id, checked: id === type });
    r.onchange = () => { type = id; remember(); drawHome(); };
    s.textContent = label;
    l.append(r, s);
    $("types").append(l);
  }

  function drawHome() {
    const failed = tabs.filter((t) => t.error), broken = failed.length === tabs.length;
    $("reload").disabled = !mcp || loading;
    $("bands").hidden = broken;
    $("types").hidden = broken;
    $("message").hidden = !broken;
    if (!settled()) return;
    if (broken) {
      const [problem, advice, button] = explain(failed[0].error);
      $("problem").textContent = problem;
      $("advice").textContent = advice;
      $("fix").hidden = !button;
      $("fix").textContent = button || "";
      $("status").textContent = "";
      return;
    }
    for (const m of Picker.MOODS) {
      const n = fits(m.id).length;
      bands[m.id].b.disabled = !n;
      bands[m.id].n.textContent = n ? `${n} ${n === 1 ? "title" : "titles"}` : "none left";
    }
    const d = new Date(Math.min(...tabs.filter((t) => t.rows).map((t) => t.at)));
    const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const when = d.toDateString() === new Date().toDateString() ? time : d.toLocaleDateString([], { day: "numeric", month: "short" }) + ", " + time;
    $("status").textContent = `Sheet read at ${when}.` +
      (failed.length ? ` Couldn't read ${failed.map((t) => t.tab).join(" or ")}, so ${failed.length > 1 ? "those are" : "it is"} left out or out of date.` : "");
  }

  // ---- The pick
  function drawPick() {
    const t = current, status = t.status.toLowerCase();
    const extra = status === "watching" ? "Already started" : status === "rewatch" ? "Rewatch" : "";
    clearTimeout(turning);
    document.body.classList.remove("turning");
    $("feel").textContent = feeling(mood).feel;
    $("kind").textContent = [t.type, t.year, extra].filter(Boolean).join(" · ");
    $("title").textContent = t.title;
    const longest = Math.max(...t.title.split(/\s+/).map((w) => w.length));
    const size = Math.min(t.title.length > 42 ? 38 : t.title.length > 20 ? 50 : 72, 540 / longest);
    $("title").style.setProperty("--size", Math.max(24, size) + "px");
    $("genre").textContent = t.genre;
    $("note").lastElementChild.textContent = t.note;
    $("note").hidden = !t.note;
    $("pick").dataset.mood = mood === "any" ? Picker.moodOf(t) : mood;
    const only = fits().length < 2;
    $("spin").disabled = only;
    $("spin").textContent = only ? "Only this one fits" : "Spin again";
  }

  function spin() {
    current = Picker.pick(fits(), seen, current?.key);
    remember();
    if (calm.matches) return drawPick();
    clearTimeout(turning);
    document.body.classList.add("turning");
    turning = setTimeout(drawPick, 210);
    $("pick").scrollTo({ top: 0 });
  }

  // The band you tap grows until it is the whole screen, and shrinks back when you leave.
  function grow(id, back) {
    if (calm.matches) return Promise.resolve();
    const r = bands[id].b.getBoundingClientRect();
    const small = { clipPath: `inset(${Math.max(0, r.top)}px 0px ${Math.max(0, innerHeight - r.bottom)}px 0px round 30px)` };
    const full = { clipPath: "inset(0px 0px 0px 0px round 0px)" };
    return $("pick").animate(back ? [full, small] : [small, full], { duration: back ? 300 : 440, easing: "cubic-bezier(.3,.8,.3,1)", fill: "both" })
      .finished.then((a) => a.cancel(), () => {});
  }

  async function choose(id) {
    mood = id;
    current = Picker.pick(fits(), seen, null);
    remember();
    drawPick();
    const colour = $("pick").dataset.mood;
    $("pick").dataset.mood = id;
    $("pick").hidden = false;
    $("pick").scrollTop = 0;
    $("home").inert = true;
    $("title").focus({ preventScroll: true });
    await grow(id);
    if (mood === id && id === "any") $("pick").dataset.mood = colour === "any" ? id : Picker.moodOf(current);
  }

  async function home() {
    const id = mood;
    if (!id) return;
    clearTimeout(turning);
    mood = current = null;
    remember();
    drawHome();
    $("pick").dataset.mood = id;
    $("home").inert = false;
    bands[id].b.focus({ preventScroll: true });
    if (!$("bands").hidden) await grow(id, true);
    if (!mood) $("pick").hidden = true;
  }

  // ---- Reading the sheet
  function explain({ code, message }) {
    switch (code) {
      case "needs_reauth": return ["Reconnect Google Sheets", "Your sign-in has expired. Reconnect it in Claude under Settings, Connectors.", "Try again"];
      case "server_not_connected": case "server_not_found": case "selection_required":
        return ["Connect Google Sheets", "Turn on the Google Sheets connector in Claude under Settings, Connectors.", "Try again"];
      case "approval_required": case "consent_required": case "not_in_manifest":
        return ["Allow access to your list", "This app needs your permission to read the sheet.", "Allow reading the sheet"];
      case "blocked_by_policy": return ["Your sheet is unavailable", "Google Sheets can't be read from this view.", "Try again"];
      case "tool_error": return ["Couldn't read the sheet", message || "Check that the sheet still exists and its tabs have the same names.", "Try again"];
      case "bad_shape": return ["Columns not found", "Each tab needs Title and Status headings in its first row.", "Try again"];
      case "no_config": return ["No sheet set", "Copy config.example.js to config.js and add your sheet ID."];
      case "no_claude": return ["Open this in Claude", "The list is read through your Google Sheets connector, so the app only works from its claude.ai link while you're signed in."];
      default: return ["The sheet didn't answer", "Google Sheets may be busy. Try again in a moment.", "Try again"];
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
    drawHome();
    if (!settled()) return;
    if (resume && !mood) {
      const t = fits(resume.mood).find((x) => x.key === resume.pick);
      if (t) {
        mood = resume.mood;
        current = t;
        seen.add(t.key);
        drawPick();
        $("pick").hidden = false;
        $("home").inert = true;
      }
    }
    resume = null;
    if (!mood) return;
    const pool = fits(), same = pool.find((t) => t.key === current.key);
    if (same) { current = same; if (!document.body.classList.contains("turning")) drawPick(); }
    else if (pool.length) spin();
    else home();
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
    drawHome();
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

  $("spin").onclick = spin;
  $("back").onclick = home;
  $("reload").onclick = $("fix").onclick = reload;
  addEventListener("keydown", (e) => { if (e.key === "Escape") home(); });
  if (sheetId) $("sheet").href = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/edit`;

  (async () => {
    const stop = (code) => { tabs.forEach((t) => (t.error = { code })); drawHome(); };
    if (!sheetId) return stop("no_config");
    mcp = (await window.claude?.use?.("mcp")) || null;
    if (!mcp) return stop("no_claude");
    watch(0);
  })();
}
