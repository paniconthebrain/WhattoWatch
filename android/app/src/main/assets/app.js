{
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const load = (k, other) => { try { return JSON.parse(localStorage.getItem(k)) ?? other; } catch { return other; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const today = () => new Date().toLocaleDateString("en-CA");

  // ---- What the phone remembers
  let config = load("config", null);          // { link, key }
  let sheet = load("sheet", null);            // { at, tabs }: the last copy, so the app opens at once and offline
  const saved = load("state", {});
  let source = saved.source === "new" ? "new" : "mine";
  let type = ["All", ...Picker.TABS.map((t) => t.type)].includes(saved.type) ? saved.type : "All";
  let mood = null, current = null, library = [], problem = "", loading = false, turning = 0, asked = 0;
  const seen = new Set();
  const remember = () => store("state", { source, type, mood, pick: current, day: today() });

  const mine = () => library.filter(Picker.left);
  const fits = (id = mood) => Picker.pool(mine(), type, id);
  const feeling = (id) => Picker.MOODS.find((m) => m.id === id);

  function takeSheet() {
    library = Picker.TABS.flatMap((t) => (sheet?.tabs?.[t.tab]?.length ? Picker.rows(sheet.tabs[t.tab], t.type) : []));
    Suggest.setup({ library });
  }

  // ---- Home
  const bands = {};
  for (const m of Picker.MOODS) {
    const b = document.createElement("button"), name = document.createElement("span"), more = document.createElement("small"), n = document.createElement("b");
    b.type = "button"; b.className = "band"; b.id = "feel-" + m.id; b.dataset.mood = m.id;
    name.className = "name"; name.textContent = m.feel;
    more.append(m.genres, n);
    b.append(name, more);
    b.onclick = () => choose(m.id);
    $("bands").append(b);
    bands[m.id] = { b, n };
  }
  function radios(box, name, options, value, change) {
    for (const [id, label] of options) {
      const l = document.createElement("label"), r = document.createElement("input"), s = document.createElement("span");
      Object.assign(r, { type: "radio", name, id: name + "-" + id, value: id, checked: id === value });
      r.onchange = () => { change(id); remember(); drawHome(); };
      s.textContent = label;
      l.append(r, s);
      $(box).append(l);
    }
  }
  radios("sources", "source", [["mine", "My list"], ["new", "Something new"]], source, (v) => (source = v));
  radios("types", "type", [["All", "All"], ["Movie", "Movies"], ["Series", "Series"], ["Anime", "Anime"]], type, (v) => (type = v));

  function drawHome() {
    const list = source === "mine";
    for (const m of Picker.MOODS) {
      const n = list ? fits(m.id).length : 0;
      bands[m.id].b.disabled = list ? !n : !Suggest.types(type).length;
      bands[m.id].n.textContent = !list || !library.length ? "" : n ? `${n} ${n === 1 ? "title" : "titles"}` : "none left";
    }
    let text;
    if (list && !config?.link) text = "Connect your sheet in Settings to pick from your own list.";
    else if (!list && !Suggest.types(type).length) text = "New movies and series need a free TMDB key. Add it in Settings.";
    else if (!list) text = (library.length ? "Picked from what you've watched, and not in your list yet." : "Popular and well rated. Connect your sheet for picks that suit you.") + (type === "All" && !config?.key ? " Anime only until you add a TMDB key." : "");
    else if (sheet) {
      const d = new Date(sheet.at), time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      text = (problem ? problem + " Showing the copy from " : "Sheet read at ") + (d.toDateString() === new Date().toDateString() ? time : d.toLocaleDateString([], { day: "numeric", month: "short" }) + ", " + time) + ".";
    } else text = problem || "Opening your list";
    $("status").textContent = text;
    $("reload").hidden = !config?.link;
    $("reload").disabled = loading;
    $("reload").textContent = loading ? "Reloading" : "Reload my list";
  }

  // ---- The pick
  function words({ kind = "", title, genre = "", why = "", note = "", label = "", poster = "" }) {
    clearTimeout(turning);
    document.body.classList.remove("turning");
    $("feel").textContent = feeling(mood).feel + (source === "new" ? " · Something new" : "");
    $("kind").textContent = kind;
    $("title").textContent = title;
    const longest = Math.max(...title.split(/\s+/).map((w) => w.length)), max = title.length > 42 ? 34 : title.length > 20 ? 46 : poster ? 54 : 72;
    $("title").style.setProperty("--size", Math.max(22, Math.min(max, 530 / longest)) + "px");
    $("genre").textContent = genre;
    $("why").textContent = why;
    $("why").hidden = !why;
    $("note").firstElementChild.textContent = label;
    $("note").lastElementChild.textContent = note;
    $("note").hidden = !note;
    $("note").classList.toggle("clip", source === "new");
    $("card").classList.toggle("found", !!poster);
    $("poster").hidden = true;
    if (poster) { $("poster").src = poster; $("poster").hidden = false; } else $("poster").removeAttribute("src");
  }
  $("poster").onerror = () => ($("poster").hidden = true);
  $("note").onclick = () => $("note").classList.remove("clip");

  function drawPick() {
    const t = current, status = (t.status || "").toLowerCase();
    if (source === "mine") {
      const extra = status === "watching" ? "Already started" : status === "rewatch" ? "Rewatch" : "";
      words({ kind: [t.type, t.year, extra].filter(Boolean).join(" · "), title: t.title, genre: t.genre, note: t.note, label: "Your note" });
      const only = fits().length < 2;
      $("spin").disabled = only;
      $("spin").textContent = only ? "Only this one fits" : "Spin again";
      $("add").hidden = true;
    } else {
      words({ kind: [t.type, t.year].filter(Boolean).join(" · "), title: t.title, genre: `${t.short} · ${t.rating.toFixed(1)} out of 10`, poster: t.poster,
        why: t.why ? `Because you watched ${t.why}` : "Popular and well rated", note: t.about, label: "What it's about" });
      $("spin").disabled = false;
      $("spin").textContent = "Spin again";
      $("add").hidden = !config?.link;
      $("add").disabled = !!t.added;
      $("add").textContent = t.added ? "In your list" : "Add to my list";
    }
    ground(mood === "any" ? Picker.moodOf(t) : mood);
  }

  function trouble(e) {
    const say = {
      offline: navigator.onLine === false ? ["You're offline", "Connect to the internet, then try again."] : ["Can't reach the service", "Check your connection. If other sites work, your internet provider may be blocking it."],
      key: ["TMDB refused the key", "Check it in Settings."],
      nokey: ["Add a TMDB key", "New movies and series need a free key, in Settings."],
      busy: ["Too many spins", "The free service needs a minute. Then try again."],
      empty: ["Nothing new here", "You've seen every suggestion for this feeling. Try another one."],
    }[e.code] || ["The service didn't answer", "Try again in a moment."];
    words({ title: say[0], note: say[1], label: "" });
    if (e.code === "empty") Suggest.forget();
    $("add").hidden = true;
    $("spin").disabled = false;
    $("spin").textContent = "Try again";
  }

  // Picks the next title: at once from the list, or from the free services with a short wait.
  async function turn(first) {
    const ask = ++asked, wait = calm.matches || first ? 0 : 210;
    if (!first) { document.body.classList.add("turning"); $("pick").scrollTo({ top: 0 }); }
    if (source === "mine") {
      current = Picker.pick(fits(), seen, first ? null : current?.key);
      remember();
      clearTimeout(turning);
      if (wait) turning = setTimeout(drawPick, wait); else drawPick();
      return;
    }
    $("spin").disabled = true;
    $("add").hidden = true;
    const slow = setTimeout(() => { if (ask === asked) words({ title: "Finding something for you" }); }, first ? 0 : 500);
    const [r] = await Promise.all([Suggest.next(type, mood).then((c) => ({ c }), (e) => ({ e })), new Promise((ok) => setTimeout(ok, wait))]);
    clearTimeout(slow);
    if (ask !== asked || !mood) return;
    if (r.e) { current = null; return trouble(r.e); }
    current = r.c;
    remember();
    drawPick();
  }

  function ground(id) {
    $("pick").dataset.mood = id;
    window.Native?.bars(!["thriller", "any"].includes(id));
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

  function choose(id) {
    mood = id;
    current = null;
    ground(id);
    turn(true);
    $("pick").hidden = false;
    $("pick").scrollTop = 0;
    $("home").inert = true;
    $("title").focus({ preventScroll: true });
    grow(id);
  }

  async function home() {
    const id = mood;
    if (!id) return;
    asked++;
    clearTimeout(turning);
    document.body.classList.remove("turning");
    mood = current = null;
    remember();
    drawHome();
    window.Native?.bars(true);
    $("home").inert = false;
    bands[id].b.focus({ preventScroll: true });
    await grow(id, true);
    if (!mood) $("pick").hidden = true;
  }

  // ---- The sheet, through its own Apps Script link
  async function talk(link, body) {
    let res;
    // A plain-text body keeps this a simple request, which is all Apps Script answers.
    try { res = await fetch(link, { ...(body && { method: "POST", body: JSON.stringify(body) }), signal: AbortSignal.timeout?.(25000) }); }
    catch { throw new Error(navigator.onLine === false ? "You're offline." : "Couldn't reach your sheet. Its link must allow access for Anyone."); }
    const d = await res.json().catch(() => null);
    if (!d) throw new Error("That link didn't answer with a list. Use the web app link that ends in /exec.");
    if (!d.ok) throw new Error(d.error || "Your sheet reported a problem.");
    return d;
  }
  async function readSheet(link) {
    const d = await talk(link);
    if (!d.tabs) throw new Error("That link isn't your watchlist.");
    for (const t of Picker.TABS) Picker.rows(d.tabs[t.tab] || [], t.type); // throws if a tab lost its headings
    sheet = { at: Date.now(), tabs: d.tabs };
    store("sheet", sheet);
    takeSheet();
  }
  async function reload() {
    if (loading || !config?.link) return;
    loading = true;
    drawHome();
    try { await readSheet(config.link); problem = ""; } catch (e) { problem = e.message; }
    loading = false;
    drawHome();
    // Keep the pick on screen unless the sheet now rules it out.
    if (source !== "mine" || !mood || !current) return;
    const same = fits().find((t) => t.key === current.key);
    if (same) { current = same; if (!document.body.classList.contains("turning")) drawPick(); }
    else if (fits().length) turn();
    else home();
  }

  $("add").onclick = async () => {
    const t = current;
    $("add").disabled = true;
    $("add").textContent = "Adding";
    try {
      await talk(config.link, { action: "add", type: t.type, title: t.title, year: t.year, genre: t.short, note: t.why ? `Suggested: like ${t.why}` : "Suggested by the app" });
      t.added = true;
      remember();
      reload();
    } catch (e) {
      if (current !== t) return;
      $("add").disabled = false;
      $("add").textContent = "Couldn't add. Try again";
      return;
    }
    if (current === t) drawPick();
  };

  // ---- Settings
  function openSetup() {
    $("link").value = config?.link || "";
    $("key").value = config?.key || "";
    $("result").textContent = "";
    $("later").textContent = config ? "Close" : "Not now";
    $("setup").hidden = false;
    $("setup").scrollTop = 0;
    $("home").inert = true;
  }
  function closeSetup() {
    if ($("setup").hidden) return false;
    if (!config) { config = { link: "", key: "" }; store("config", config); if (!library.length) { source = "new"; $("source-new").checked = true; } }
    $("setup").hidden = true;
    $("home").inert = false;
    document.activeElement?.blur();
    drawHome();
    return true;
  }
  $("settings").onclick = openSetup;
  $("later").onclick = closeSetup;
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const link = $("link").value.trim(), key = $("key").value.trim(), bad = [];
    $("save").disabled = true;
    $("save").textContent = "Checking";
    $("result").textContent = "";
    if (link && !/^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/exec$/.test(link)) bad.push("The sheet link should start with https://script.google.com/macros/s/ and end in /exec.");
    else if (link) await readSheet(link).catch((x) => bad.push(x.message));
    Suggest.setup({ key });
    if (key) await Suggest.checkKey().catch((x) => bad.push(x.code === "key" ? "TMDB doesn't accept that key." : "Couldn't reach TMDB to check the key. Try again."));
    $("save").disabled = false;
    $("save").textContent = "Save and check";
    if (bad.length) { Suggest.setup({ key: config?.key || "" }); $("result").textContent = bad.join("\n"); return; }
    config = { link, key };
    store("config", config);
    if (!link) { sheet = null; localStorage.removeItem("sheet"); takeSheet(); }
    else if (!saved.source) { source = "mine"; $("source-mine").checked = true; }
    problem = "";
    remember();
    closeSetup();
  };

  $("spin").onclick = () => turn();
  $("back").onclick = home;
  $("reload").onclick = reload;
  // Android's Back: true when there was something to close.
  window.onBack = () => { if (closeSetup()) return true; if (!mood) return false; home(); return true; };
  addEventListener("keydown", (e) => { if (e.key === "Escape") window.onBack(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && sheet && Date.now() - sheet.at > 600e3) reload(); });

  // ---- Start
  Suggest.setup({ key: config?.key || "", shown: load("shown", []), onShown: (list) => store("shown", list.slice(-400)) });
  takeSheet();
  drawHome();
  window.Native?.bars(true);
  if (!config) openSetup();
  else {
    const old = saved.day === today() && saved.pick && feeling(saved.mood);
    const pick = old && (source === "new" ? saved.pick : Picker.pool(mine(), type, saved.mood).find((t) => t.key === saved.pick.key));
    if (pick) {
      mood = saved.mood; current = pick; seen.add(pick.key);
      drawPick();
      $("pick").hidden = false;
      $("home").inert = true;
    }
    reload();
  }
}
