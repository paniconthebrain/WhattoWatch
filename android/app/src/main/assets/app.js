{
  const $ = (id) => document.getElementById(id);
  const make = (tag, props, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const load = (k, other) => { try { return JSON.parse(localStorage.getItem(k)) ?? other; } catch { return other; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const today = () => new Date().toLocaleDateString("en-CA");
  const line = (...parts) => parts.filter(Boolean).join(" · ");

  // ---- What the phone remembers. The list has a file of its own, which Android backs up.
  const saved = load("state", {});
  let stored = null;
  try { stored = JSON.parse(window.Native?.load ? Native.load() : localStorage.getItem("list")); } catch {}
  List.open(stored, (all) => { const text = JSON.stringify(all); if (window.Native?.save) Native.save(text); else localStorage.setItem("list", text); });

  let source = saved.source || (List.all().length ? "mine" : "new");
  let type = ["All", ...Picker.TABS.map((t) => t.type)].includes(saved.type) ? saved.type : "All";
  let mood = null, current = null, turning = 0, asked = 0, stocked = false, old = false;
  const seen = new Set();
  const remember = () => store("state", { source, type, mood, pick: current, day: today() });

  const fits = (id = mood) => Picker.pool(List.all().filter(Picker.left), type, id);
  const feeling = (id) => Picker.MOODS.find((m) => m.id === id);

  // ---- Home
  const bands = {};
  for (const m of Picker.MOODS) {
    const n = make("b"), b = make("button", { type: "button", className: "band", id: "feel-" + m.id, onclick: () => choose(m.id) },
      make("span", { className: "name", textContent: m.feel }), make("small", {}, m.genres, n));
    b.dataset.mood = m.id;
    $("bands").append(b);
    bands[m.id] = { b, n };
  }
  function radios(box, name, options, value, change) {
    for (const [id, label] of options) {
      const r = make("input", { type: "radio", name, id: name + "-" + id, value: id, checked: id === value, onchange: () => { change(id); remember(); drawHome(); } });
      $(box).append(make("label", {}, r, make("span", { textContent: label })));
    }
  }
  radios("sources", "source", [["mine", "My list"], ["new", "Something new"]], source, (v) => (source = v));
  radios("types", "type", [["All", "All"], ["Movie", "Movies"], ["Series", "Series"], ["Anime", "Anime"]], type, (v) => (type = v));

  function drawHome() {
    const mine = source === "mine", all = List.all(), can = !stocked || Suggest.types(type).length;
    for (const m of Picker.MOODS) {
      const n = mine ? fits(m.id).length : 0;
      bands[m.id].b.disabled = mine ? !n : !can;
      bands[m.id].n.textContent = !mine || !all.length ? "" : n ? `${n} ${n === 1 ? "title" : "titles"}` : "none left";
    }
    $("status").textContent = mine
      ? (all.length ? `${all.filter(Picker.left).length} left to watch, out of ${all.length} titles.` : "Your list is empty. Add titles you want to watch, or start with Something new.")
      : !can ? "This copy of the app came without movies and series."
      : old ? "The movies and series here are over six months old. It's time to update the app."
      : all.some((t) => /^(Watched|Loved it|Rewatch)$/.test(t.status)) ? "Picked from what you've watched, and not in your list yet."
      : "Popular and well rated. Mark a few titles you loved, and the picks will suit you.";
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

  // The list's own copy of what's on screen, when it has one.
  const kept = () => current && List.find(current.kept || current.key);
  function drawPick() {
    const mine = source === "mine", have = kept(), t = mine ? have || current : current;
    if (mine) {
      const extra = { Watching: "Already started", "To watch": "" }[t.status] ?? t.status;
      words({ kind: line(t.type, t.year, extra), title: t.title, genre: t.genre, note: t.note, label: "Your note" });
      const others = fits().some((x) => x.key !== t.key);
      $("spin").disabled = !others;
      $("spin").textContent = others ? "Spin again" : have && Picker.left(have) ? "Only this one fits" : "None left";
      $("add").textContent = "I watched it";
      $("add").disabled = false;
      $("add").hidden = !have || !Picker.left(have);
      $("seen").hidden = true;
    } else {
      words({ kind: line(t.type, t.year), title: t.title, genre: line(t.short, `${t.rating.toFixed(1)} out of 10`), poster: t.poster,
        why: t.why ? `Because you watched ${t.why}` : "Popular and well rated", note: t.about, label: "What it's about" });
      $("spin").disabled = false;
      $("spin").textContent = "Spin again";
      $("add").hidden = false;
      $("add").disabled = !!have;
      $("add").textContent = have ? "In your list" : "Add to my list";
      $("seen").hidden = !!have;
    }
    ground(mood === "any" ? Picker.moodOf(t) : mood);
  }

  function trouble(e) {
    const say = {
      offline: navigator.onLine === false ? ["You're offline", "New anime needs the internet. Movies and series don't."] : ["Can't reach the service", "New anime comes from AniList, which didn't answer. Check your connection, then try again."],
      busy: ["Too many spins", "The free anime service needs a minute. Then try again."],
      empty: ["Nothing new here", "You've seen every suggestion for this feeling. Try again to start over, or pick another feeling."],
    }[e.code] || ["The service didn't answer", "Try again in a moment."];
    words({ title: say[0], note: say[1] });
    if (e.code === "empty") Suggest.forget();
    $("add").hidden = $("seen").hidden = true;
    $("spin").disabled = false;
    $("spin").textContent = "Try again";
  }

  // Picks the next title: at once from the list, or with a short wait when it is something new.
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
    $("add").hidden = $("seen").hidden = true;
    const slow = setTimeout(() => { if (ask === asked) words({ title: "Finding something for you" }); }, first ? 0 : 500);
    const [r] = await Promise.all([ready.then(() => Suggest.next(type, mood)).then((c) => ({ c }), (e) => ({ e })), new Promise((ok) => setTimeout(ok, wait))]);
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

  // ---- Changing the list. Every change also changes what gets suggested.
  function changed() {
    Suggest.setup({ library: List.all() });
    Suggest.learn();
    if (mood && current) drawPick();
    if (!$("list").hidden) drawList();
    drawHome();
  }
  const note = (c) => (c.why ? `Suggested: like ${c.why}` : "");
  function take(c, status) {
    const t = List.add({ type: c.type, title: c.title, year: c.year, genre: c.short || "", status, note: note(c) });
    if (current && c.key === current.key) { current.kept = t.key; remember(); }
    changed();
    return t;
  }

  // Asks how it stands with a title: one from the list, or a suggestion you already know.
  let subject = null;
  function ask(t) {
    subject = t;
    const have = List.find(t.kept || t.key);
    $("ask-title").textContent = t.title;
    $("ask-kind").textContent = line(t.type, t.year, have ? t.genre : t.short) + (have?.note ? `\n${have.note}` : "");
    $("choices").replaceChildren(...List.STATUSES.map((s) => {
      const b = make("button", { type: "button", textContent: s, onclick: () => {
        if (have) { List.set(have.key, { status: s }); changed(); } else take(subject, s);
        $("ask").close();
      } });
      b.setAttribute("aria-pressed", String(have?.status === s));
      return b;
    }));
    $("remove").hidden = !have;
    $("ask").showModal();
  }
  $("remove").onclick = () => {
    const t = subject;
    $("ask").close();
    List.remove(t.key);
    if (mood && source === "mine" && current?.key === t.key) { if (fits().length) turn(); else home(); }
    changed();
  };
  $("never").onclick = () => $("ask").close();
  $("ask").onclick = (e) => { if (e.target === $("ask")) $("ask").close(); };
  $("add").onclick = () => { if (source === "mine") ask(kept()); else take(current, "To watch"); };
  $("seen").onclick = () => ask(current);

  // ---- The list screen
  const open = new Set(["To watch"]);
  let anime = { text: "", found: [] }, waiting = 0;
  const row = (t, label, tap) => make("button", { type: "button", className: "row", onclick: tap },
    make("span", {}, t.title, make("small", { textContent: line(t.type, t.year, t.short || t.genre) })), make("b", { textContent: label }));

  function drawList() {
    const text = $("find").value.trim(), q = Suggest.plain(text), all = [...List.all()].sort((a, b) => a.title.localeCompare(b.title));
    if (!q) {
      $("groups").replaceChildren(...List.STATUSES.flatMap((s) => {
        const of = all.filter((t) => t.status === s);
        if (!of.length) return [];
        const box = make("details", { open: open.has(s) }, make("summary", {}, s, make("span", { textContent: of.length })));
        const fill = () => { if (box.open && box.childElementCount === 1) box.append(...of.map((t) => row(t, "Change", () => ask(t)))); };
        box.ontoggle = () => { if (box.open) open.add(s); else open.delete(s); fill(); };
        fill();
        return [box];
      }), ...(all.length ? [] : [make("p", { className: "quiet", textContent: "Nothing here yet. Type a title above to add it." })]));
      return;
    }
    const mine = all.filter((t) => Suggest.plain(t.title).includes(q)).slice(0, 30);
    const add = (c) => () => { take(c, "To watch"); };
    const fresh = [...Suggest.searchShelves(text), ...(anime.text === q ? anime.found.filter((c) => !List.all().some((t) => t.type === "Anime" && c.names.includes(Suggest.plain(t.title)))) : [])];
    const own = make("div", {}, ...[["Movie", "Movie"], ["Series", "Series"], ["Anime", "Anime"]].map(([t, label]) =>
      make("button", { type: "button", textContent: label, onclick: () => { take({ type: t, title: text, year: "" }, "To watch"); } })));
    const exact = mine.some((t) => Suggest.plain(t.title) === q);
    $("groups").replaceChildren(
      ...(mine.length ? [make("p", { className: "head" }, "In your list", make("span", { textContent: mine.length })), ...mine.map((t) => row(t, t.status, () => ask(t)))] : []),
      ...(fresh.length ? [make("p", { className: "head", textContent: "Not in your list yet" }), ...fresh.map((c) => row(c, "Add", add(c)))] : []),
      ...(exact ? [] : [make("div", { className: "own" }, `Not there? Add “${text}” yourself as a`, own)]));
  }
  $("find").oninput = () => {
    drawList();
    clearTimeout(waiting);
    const text = $("find").value.trim(), q = Suggest.plain(text);
    // Anime is looked up online, so wait until the typing stops. Without a connection it just isn't listed.
    if (q.length > 2) waiting = setTimeout(() => Suggest.searchAnime(text).then((found) => { anime = { text: q, found }; if (Suggest.plain($("find").value) === q && !$("list").hidden) drawList(); }, () => {}), 500);
  };
  $("find").onkeydown = (e) => { if (e.key === "Enter") $("find").blur(); };
  function openList() {
    $("find").value = "";
    $("list").hidden = false;
    $("list").scrollTop = 0;
    $("home").inert = true;
    drawList();
  }
  function closeList() {
    $("list").hidden = true;
    $("home").inert = false;
    drawHome();
    $("open").focus({ preventScroll: true });
  }
  $("open").onclick = openList;
  $("close").onclick = closeList;
  $("copy").onclick = () => { if (window.Native?.share) Native.share(List.text()); else navigator.clipboard?.writeText(List.text()); };

  $("spin").onclick = () => turn();
  $("back").onclick = home;
  // Android's Back: true when there was something to close.
  window.onBack = () => {
    if ($("ask").open) $("ask").close();
    else if (!$("list").hidden) { if ($("find").value) { $("find").value = ""; drawList(); } else closeList(); }
    else if (mood) home();
    else return false;
    return true;
  };
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("ask").open) window.onBack(); });

  // ---- Start
  ["config", "sheet"].forEach((k) => localStorage.removeItem(k)); // left by version 1.0, which needed a link and a key
  Suggest.setup({ library: List.all(), shown: load("shown", []), onShown: (list) => store("shown", list.slice(-400)) });
  const packed = (file) => fetch(file).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const mine = packed("titles.json").then((titles) => {
    if (titles && List.bring(titles)) {
      Suggest.setup({ library: List.all() });
      if (!saved.source) { source = "mine"; $("source-mine").checked = true; }
    }
    drawHome();
  });
  const ready = Promise.all([mine, packed("catalogue.json").then((c) => { Suggest.stock(c); old = !!c && Date.now() - Date.parse(c.made) > 180 * 864e5; })]).then(() => { stocked = true; drawHome(); });
  drawHome();
  window.Native?.bars(true);

  const pick = saved.day === today() && saved.pick && feeling(saved.mood)
    && (source === "new" ? saved.pick.rating && saved.pick : Picker.pool(List.all().filter(Picker.left), type, saved.mood).find((t) => t.key === saved.pick.key));
  if (pick) {
    mood = saved.mood; current = pick; seen.add(pick.key);
    drawPick();
    $("pick").hidden = false;
    $("home").inert = true;
  }
}
