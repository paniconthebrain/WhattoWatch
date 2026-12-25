// Downloads what tools/catalogue.js needs, from open sources only, so nobody needs an account or a key:
//   Wikidata (CC0)          which movies are well known, their people, genres and review scores
//   Wikipedia (CC BY-SA)    what they are about, and categories, which say a lot about what is alike
//   TVmaze (CC BY-SA)       series, with ratings and posters
// Each stage is kept in android/private/raw/, so an interrupted run picks up where it stopped.
// Delete that folder to fetch everything again. It takes about half an hour, mostly waiting for Wikipedia.
const fs = require("fs"), path = require("path");
const RAW = path.join(__dirname, "../android/private/raw"), FILMS = 5000;

// ---- Fetching, politely: when a service says it is busy, wait as long as it asks
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function get(url, options = {}, missing = undefined) {
  const host = new URL(url).host;
  for (let failed = 0, busy = 0; ; ) {
    let why, pause;
    try {
      const res = await fetch(url, { ...options, headers: { "User-Agent": "catalogue-builder/1.0", Accept: "application/json", ...options.headers }, signal: AbortSignal.timeout(70000) });
      if (res.ok) return await res.json();
      if (res.status === 404 && missing !== undefined) return missing;
      why = `${res.status} ${(await res.text()).replace(/\s+/g, " ").slice(0, 120)}`;
      if (res.status === 429) pause = 1000 * Math.max(Number(res.headers.get("retry-after")) || 0, Math.min(30, 1.5 ** Math.min(busy, 8)));
      else if (res.status < 500) throw Object.assign(new Error(why), { final: true });
    } catch (e) {
      if (e.final) throw new Error(`${host}: ${e.message}`);
      why = e.message;
    }
    if (pause ? ++busy > 40 : ++failed > 5) throw new Error(`${host} keeps failing: ${why}`);
    await wait(pause || 1000 * 2 ** failed);
  }
}
async function each(list, workers, work) {
  const queue = [...list.entries()];
  await Promise.all(Array.from({ length: workers }, async () => { for (let x; (x = queue.shift()); ) await work(x[1], x[0]); }));
}
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

async function sparql(query) {
  const d = await get("https://query.wikidata.org/sparql", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/sparql-results+json" }, body: new URLSearchParams({ query }).toString() });
  return d.results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value.replace("http://www.wikidata.org/entity/", "")])));
}

// ---- What to collect
// Film, animated film, animated feature, anime film, 3D film, television film, live-action animated film
const KINDS = "wd:Q11424 wd:Q202866 wd:Q29168811 wd:Q20650540 wd:Q229390 wd:Q506240 wd:Q25533274";
// Hindi, Tamil, Telugu, Malayalam, Bengali, Nepali and Korean movies have fewer articles about them than they deserve.
const CLOSER = "wd:Q1568 wd:Q5885 wd:Q8097 wd:Q36236 wd:Q9610 wd:Q33823 wd:Q9176";
async function films() {
  const list = async (least, where = "") => (await sparql(`SELECT ?f (MAX(?n) AS ?links) WHERE { VALUES ?k { ${KINDS} } ${where} ?f wdt:P31 ?k ; wikibase:sitelinks ?n . FILTER(?n >= ${least}) } GROUP BY ?f`)).map((r) => ({ id: r.f, links: +r.links })).sort((a, b) => b.links - a.links);
  const all = [...(await list(23)).slice(0, FILMS), ...(await list(13, `VALUES ?l { ${CLOSER} } ?f wdt:P364 ?l .`))];
  return [...new Map(all.map((f) => [f.id, f])).values()];
}
// TVmaze's weight is how much a show is looked at, from 0 to 100. Shows in other languages get there
// less easily, and shows from South Asia hardly at all.
const SOUTH_ASIAN = "wd:Q1568 wd:Q5885 wd:Q8097 wd:Q36236 wd:Q9610 wd:Q33823 wd:Q1617 wd:Q1571 wd:Q33673 wd:Q58635";
const SOUTH_ASIA = /^(Hindi|Tamil|Telugu|Malayalam|Kannada|Marathi|Bengali|Punjabi|Panjabi|Urdu|Nepali)$/;
const wanted = (s) => s.weight >= (s.language === "English" ? 90 : SOUTH_ASIA.test(s.language) ? 12 : 48) && s.rating >= 6.5;
async function shows() {
  const all = [];
  let page = 0, end = false;
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (!end) {
      const list = await get(`https://api.tvmaze.com/shows?page=${page++}`, {}, null);
      if (!list) { end = true; break; }
      for (const s of list) {
        if (!["Scripted", "Animation", "Documentary"].includes(s.type) || !s.summary || !s.premiered || s.rating?.average < 6.5 || s.weight < (SOUTH_ASIA.test(s.language) ? 12 : 40)) continue;
        // Japanese animation is the anime tab's job.
        if (s.genres.includes("Anime") || (s.type === "Animation" && s.language === "Japanese")) continue;
        all.push({ maze: s.id, title: s.name, year: s.premiered.slice(0, 4), kind: s.type, genres: s.genres, rating: s.rating?.average || 0, weight: s.weight, language: s.language, imdb: s.externals?.imdb || "", summary: s.summary, poster: s.image?.original || s.image?.medium || "" });
      }
      await wait(1200); // it allows 20 calls in 10 seconds
    }
  }));
  return all.sort((a, b) => b.weight - a.weight || b.rating - a.rating);
}
// TVmaze has few series from South Asia, so those with an article on Wikipedia are added from there.
async function nearby() {
  const list = await sparql(`SELECT ?f (MAX(?n) AS ?links) WHERE { VALUES ?l { ${SOUTH_ASIAN} } VALUES ?k { wd:Q5398426 wd:Q526877 wd:Q1259759 } ?f wdt:P364 ?l ; wdt:P31 ?k ; wikibase:sitelinks ?n . FILTER(?n >= 2) ?page schema:about ?f ; schema:isPartOf <https://en.wikipedia.org/> } GROUP BY ?f`);
  return list.map((r) => ({ id: r.f, links: +r.links })).sort((a, b) => b.links - a.links);
}
const FACTS = { P136: "genre", P57: "director", P58: "writer", P170: "creator", P161: "cast", P921: "subject", P144: "from", P179: "series", P8345: "series", P155: "after", P364: "language" };
async function facts(ids) {
  const out = {};
  await each(chunks(ids, 200), 3, async (some) => {
    const values = some.map((id) => "wd:" + id).join(" ");
    const [links, scores, base, other] = [
      await sparql(`SELECT ?f ?p ?v WHERE { VALUES ?f { ${values} } VALUES ?p { ${Object.keys(FACTS).map((p) => "wdt:" + p).join(" ")} } ?f ?p ?v }`),
      await sparql(`SELECT ?f ?score ?by ?how WHERE { VALUES ?f { ${values} } VALUES ?by { wd:Q105584 wd:Q150248 } ?f p:P444 ?s . ?s ps:P444 ?score ; pq:P447 ?by . OPTIONAL { ?s pq:P459 ?how } }`),
      await sparql(`SELECT ?f ?page (MIN(?d) AS ?date) (SAMPLE(?en) AS ?name) (SAMPLE(?t) AS ?original) WHERE { VALUES ?f { ${values} } ?page schema:about ?f ; schema:isPartOf <https://en.wikipedia.org/> . OPTIONAL { ?f wdt:P577|wdt:P580 ?d } OPTIONAL { ?f rdfs:label ?en FILTER(lang(?en) = "en") } OPTIONAL { ?f wdt:P1476 ?t } } GROUP BY ?f ?page`),
      await sparql(`SELECT ?f ?alt WHERE { VALUES ?f { ${values} } ?f skos:altLabel ?alt FILTER(lang(?alt) IN ("en", "mul")) }`),
    ];
    for (const r of base) out[r.f] = { page: decodeURIComponent(r.page.split("/wiki/")[1]).replace(/_/g, " "), year: (r.date || "").slice(0, 4), name: r.name || "", original: r.original || "", other: [], scores: [] };
    for (const r of links) { const k = FACTS[r.p.split("/").pop()], o = out[r.f]; if (o) (o[k] ||= []).push(r.v); }
    for (const r of scores) out[r.f]?.scores.push([r.score, r.by, r.how || ""]);
    for (const r of other) out[r.f]?.other.push(r.alt);
  });
  return out;
}
const names = async (ids) => {
  const out = {};
  for (const some of chunks(ids, 400)) for (const r of await sparql(`SELECT ?v ?vLabel WHERE { VALUES ?v { ${some.map((id) => "wd:" + id).join(" ")} } SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". } }`)) out[r.v] = r.vLabel;
  return out;
};
async function byImdb(ids) {
  const out = {};
  for (const some of chunks(ids, 400)) for (const r of await sparql(`SELECT ?f ?i WHERE { VALUES ?i { ${some.map((i) => JSON.stringify(i)).join(" ")} } ?f wdt:P345 ?i }`)) out[r.i] ||= r.f;
  return out;
}
// Wikipedia allows strangers only a few requests a minute, so each one asks for 50 whole articles.
// From each we keep the introduction, the beginning of the plot and the categories.
async function articles(pages) {
  const file = path.join(RAW, "articles.part.json"), out = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  const jobs = chunks(pages.filter((p) => !out[p]), 50), keep = () => fs.writeFileSync(file, JSON.stringify(out));
  for (const [i, some] of jobs.entries()) {
    const got = Object.fromEntries(some.map((p) => [p, { intro: "", plot: "", categories: [] }]));
    for (let more = {}; more; ) {
      const d = await get("https://en.wikipedia.org/w/api.php", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ action: "query", format: "json", formatversion: 2, prop: "revisions", rvprop: "content", rvslots: "main", titles: some.join("|"), ...more }).toString() });
      if (d.error) throw new Error("Wikipedia: " + d.error.info);
      for (const p of d.query?.pages || []) if (p.revisions && got[p.title]) got[p.title] = article(p.revisions[0].slots.main.content || "");
      more = d.continue;
    }
    Object.assign(out, got);
    if (i % 5 === 4) { keep(); console.log(`articles: ${Object.keys(out).length} of ${pages.length}`); }
    await wait(1000);
  }
  keep();
  return out;
}

// ---- Reading an article's source text
function prose(s) {
  const template = (t) => {
    const [name, ...args] = t.split("|").map((x) => x.trim());
    if (/^(nowrap|nobr|small|abbr|vanchor)$/i.test(name)) return args[0] || "";
    if (/^(lang|transliteration|transl)$/i.test(name)) return args.at(-1) || "";
    return /^(ndash|spnd|snd|en dash|spaced ndash|–)$/i.test(name) ? " – " : "";
  };
  const link = (t) => (/^\s*(file|image|category):/i.test(t) ? "" : t.slice(t.lastIndexOf("|") + 1));
  s = s.replace(/<!--[\s\S]*?-->/g, "").replace(/<ref\b[^>]*\/>/gi, "").replace(/<ref\b[\s\S]*?<\/ref>/gi, "");
  // Both kinds of brackets nest, so take the innermost first.
  for (let last; last !== s; ) { last = s; s = s.replace(/\{\{([^{}]*)\}\}/g, (_, t) => template(t)).replace(/\[\[([^[\]]*)\]\]/g, (_, t) => link(t)); }
  return s.replace(/\{\|[\s\S]*?\|\}/g, "").replace(/\[https?:\S+ ?([^\]]*)\]/g, "$1").replace(/<[^>]+>/g, "").replace(/'{2,}/g, "")
    .replace(/&nbsp;|&thinsp;/g, " ").replace(/&[mn]dash;/g, "–").replace(/&amp;/g, "&")
    .replace(/\([\s;,:–]*\)/g, "").replace(/\(\s*[;,:]\s*/g, "(").replace(/[;,:]\s*\)/g, ")").replace(/[ \t]+/g, " ").replace(/ ([,.;:)])/g, "$1").replace(/\n\s*\n+/g, "\n").trim();
}
function article(text) {
  const parts = text.split(/\n(?===[^=])/), plot = parts.find((p) => /^==\s*(plot|synopsis|premise|overview|story|series overview|plot summary|plot synopsis|summary|content)\b[^=]*==/i.test(p)) || "";
  return {
    intro: prose(parts[0]).slice(0, 2500),
    plot: prose(plot.replace(/^==.*==\s*$/gm, "").replace(/^===.*===\s*$/gm, "")).slice(0, 3000),
    categories: [...text.matchAll(/\[\[\s*Category\s*:\s*([^\]|]+)/gi)].map((m) => m[1].trim()),
  };
}

async function stage(name, work) {
  const file = path.join(RAW, name + ".json");
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const start = Date.now(), data = await work();
  fs.mkdirSync(RAW, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
  console.log(`${name}: ${Object.keys(data).length} in ${Math.round((Date.now() - start) / 1000)} s`);
  return data;
}
async function collect() {
  const [film, near, all] = await Promise.all([stage("films", films), stage("nearby", nearby), stage("shows", shows)]), show = all.filter(wanted);
  const ids = await stage("ids", () => byImdb(show.map((s) => s.imdb).filter(Boolean)));
  const about = await stage("facts", () => facts([...new Set([...film, ...near].map((f) => f.id).concat(Object.values(ids)))]));
  const genres = await stage("genres", () => names([...new Set(Object.values(about).flatMap((a) => a.genre || []))]));
  const pages = (list) => [...new Set(list.map((id) => about[id]?.page).filter(Boolean))];
  const wiki = await stage("articles", () => articles([...new Set([...pages([...film, ...near].map((f) => f.id)), ...pages(show.map((s) => ids[s.imdb]))])]));
  return { film, show, near, ids, about, genres, wiki };
}

module.exports = { collect, shows, wanted, prose, article };
